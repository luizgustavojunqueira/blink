import type { QueryClient } from "@tanstack/react-query";
import { createAgent, deleteAgent } from "../api/agents";
import { useAgentsStore } from "./config/agents";
import { bulkUpdateItem, createItem, deleteItems, restoreItems, updateItem } from "../api/items";
import { useUiStore } from "../stores/ui";
import { queryClient } from "./queryClient";
import { useConfigStore } from "./config/store";
import { configRows } from "./config/rows";
import type { AppContext, ItemPatch } from "./types";
import {
  Group,
  type CreateItemRequest,
  type GetAgentResponse,
  type GetItemResponse,
  type UpdateItemRequest,
} from "../types/backend";
import { t } from "./i18n";
import { useUndoStore } from "./undo";

function sameValue(current: unknown, next: unknown): boolean {
  if (next === "" && (current === undefined || current === null || current === "")) return true;
  if (Array.isArray(current) && Array.isArray(next)) {
    if (current.length !== next.length) return false;
    const a = [...current].sort();
    const b = [...next].sort();
    return a.every((value, i) => value === b[i]);
  }

  return current === next;
}

type Flight = { original: unknown; done: Promise<unknown> };

export function createItemActions(client: QueryClient): AppContext["items"] {
  const flights = new Map<string, Flight>();
  const removed: string[][] = [];
  const pendingDeletes = new Map<string[], Promise<boolean>>();

  const findItem = (guid: string) => {
    for (const [, list] of client.getQueriesData<GetItemResponse[]>({
      queryKey: ["items"],
    })) {
      const hit = list?.find((i) => i.guid === guid);
      if (hit) return hit;
    }
  };

  const findItems = (guids: string[]) => {
    const allItems: GetItemResponse[] = [];
    for (const [, list] of client.getQueriesData<GetItemResponse[]>({
      queryKey: ["items"],
    })) {
      if (list) allItems.push(...list);
    }
    const wanted = new Set(guids);
    return allItems.filter((i) => wanted.has(i.guid));
  };

  const patchItem = (guid: string, patch: Partial<GetItemResponse>) =>
    client.setQueriesData<GetItemResponse[]>({ queryKey: ["items"] }, (old) =>
      old?.map((i) => (i.guid === guid ? { ...i, ...patch } : i)),
    );

  const create = async (req: CreateItemRequest) => {
    const created = await createItem(req);

    client.invalidateQueries({ queryKey: ["items"] });
    client.invalidateQueries({ queryKey: ["tags"] });
    if (req.type === Group) client.invalidateQueries({ queryKey: ["groups"] });

    return created;
  };

  const update = async (req: UpdateItemRequest, isCurrent: () => boolean = () => true) => {
    const updated = await updateItem(req);
    if (!isCurrent()) return updated;

    const fields = Object.keys(req).filter((k) => k !== "guid") as (keyof GetItemResponse)[];
    const differs = (i: GetItemResponse) => fields.some((k) => !sameValue(i[k], updated[k] ?? ""));

    client.setQueriesData<GetItemResponse[]>({ queryKey: ["items"] }, (old) => {
      const at = old?.findIndex((i) => i.guid === updated.guid) ?? -1;
      if (!old || at === -1 || !differs(old[at])) return old;
      const next = old.slice();
      next[at] = { ...old[at], ...Object.fromEntries(fields.map((k) => [k, updated[k]])) };
      return next;
    });

    client.invalidateQueries({ queryKey: ["history", updated.guid] });
    if (req.tags !== undefined) client.invalidateQueries({ queryKey: ["tags"] });
    if (req.title !== undefined && updated.type === Group) {
      client.invalidateQueries({ queryKey: ["groups"] });
    }

    return updated;
  };

  const bulkUpdate = async (guids: string[], patch: ItemPatch) => {
    const updated = await bulkUpdateItem({ guids, ...patch });
    const byGuid = new Map(updated.map((u) => [u.guid, u]));

    client.setQueriesData<GetItemResponse[]>({ queryKey: ["items"] }, (old) =>
      old?.map((oldItem) => byGuid.get(oldItem.guid) ?? oldItem),
    );

    client.invalidateQueries({ queryKey: ["history"] });
    client.invalidateQueries({ queryKey: ["tags"] });
    if (patch.parent_guid !== undefined) client.invalidateQueries({ queryKey: ["groups"] });

    return guids;
  };

  const setField = (guid: string, key: keyof UpdateItemRequest, value: string | string[]) => {
    const current = findItem(guid);
    if (current && sameValue(current[key], value)) return;
    const stateKey = `${guid}:${key}`;
    const previous = flights.get(stateKey);
    const isCurrent = () => flights.get(stateKey) === flight;
    const flight: Flight = {
      original: previous ? previous.original : current?.[key as keyof GetItemResponse],
      done: previous
        ? previous.done.catch(() => {}).then(() => update({ guid, [key]: value }, isCurrent))
        : update({ guid, [key]: value }, isCurrent),
    };
    flights.set(stateKey, flight);

    patchItem(guid, { [key]: value } as Partial<GetItemResponse>);
    useUiStore.getState().setFieldState(stateKey, { status: "saving" });

    return flight.done.then(
      () => {
        if (flights.get(stateKey) !== flight) return;
        flights.delete(stateKey);
        useUiStore.getState().setFieldState(stateKey, null);
      },
      (err: unknown) => {
        if (flights.get(stateKey) !== flight) return;
        flights.delete(stateKey);
        patchItem(guid, { [key]: flight.original } as Partial<GetItemResponse>);
        useUiStore.getState().setFieldState(stateKey, {
          status: "error",
          message: err instanceof Error ? err.message : t("common.saveFailed"),
        });
      },
    );
  };

  const bulkSetFields = async (guids: string[], patch: ItemPatch) => {
    const entries = Object.entries(patch).filter(([, value]) => value !== undefined);
    if (entries.length === 0) return [];

    const updateableGuids = findItems(guids)
      .filter((item) =>
        entries.some(([key, value]) => !sameValue(item[key as keyof GetItemResponse], value)),
      )
      .map((i) => i.guid);

    if (updateableGuids.length === 0) return [];

    return bulkUpdate(updateableGuids, patch);
  };

  const syncUndo = () => useUndoStore.setState({ removals: removed.length });

  const remove = async (guids: string[]) => {
    if (guids.length === 0) return;

    const gone = new Set(guids);
    client.setQueriesData<GetItemResponse[]>({ queryKey: ["items"] }, (old) =>
      old?.filter((i) => !gone.has(i.guid)),
    );
    removed.push(guids);
    syncUndo();

    const request = deleteItems({ guids });
    pendingDeletes.set(
      guids,
      request.then(
        () => true,
        () => false,
      ),
    );

    try {
      await request;
    } catch (err) {
      const at = removed.lastIndexOf(guids);
      if (at !== -1) removed.splice(at, 1);
      syncUndo();
      client.invalidateQueries({ queryKey: ["items"] });
      throw err;
    } finally {
      pendingDeletes.delete(guids);
    }

    client.invalidateQueries({ queryKey: ["history"] });
    client.invalidateQueries({ queryKey: ["tags"] });
    client.invalidateQueries({ queryKey: ["groups"] });
  };

  const undo = async () => {
    const guids = removed.pop();
    if (!guids) return 0;
    syncUndo();

    if (!(await (pendingDeletes.get(guids) ?? true))) return 0;

    try {
      const restored = await restoreItems({ guids });
      client.invalidateQueries({ queryKey: ["items"] });
      client.invalidateQueries({ queryKey: ["history"] });
      client.invalidateQueries({ queryKey: ["tags"] });
      client.invalidateQueries({ queryKey: ["groups"] });
      return restored.length;
    } catch (err) {
      removed.push(guids);
      syncUndo();
      throw err;
    }
  };

  return { findItem, setField, create, update: (req) => update(req), bulkSetFields, remove, undo };
}

function createConfigActions(client: QueryClient): AppContext["config"] {
  const store = () => useConfigStore.getState();

  return {
    get: store,
    rows: () => configRows(store(), client.getQueryData<GetAgentResponse[]>(["agents"])),
    createAgent: async (name) => {
      const { token, ...agent } = await createAgent(name);

      useAgentsStore.getState().reveal(agent.guid, token);
      client.setQueryData<GetAgentResponse[]>(["agents"], (old) => [...(old ?? []), agent]);
      client.invalidateQueries({ queryKey: ["agents"] });

      return agent;
    },
    removeAgent: async (guid) => {
      await deleteAgent(guid);

      if (useAgentsStore.getState().revealed?.guid === guid) useAgentsStore.getState().hide();
      client.setQueryData<GetAgentResponse[]>(["agents"], (old) =>
        old?.filter((a) => a.guid !== guid),
      );
      client.invalidateQueries({ queryKey: ["agents"] });
    },
    setTheme: (name) => store().setTheme(name),
    setAnimations: (value) => store().setAnimations(value),
    setLanguage: (value) => store().setLanguage(value),
    setKeys: (bindingId, input) => store().setKeys(bindingId, input),
    resetKeys: (bindingId) => store().resetKeys(bindingId),
    duplicateTheme: (from) => store().duplicateTheme(from),
    renameTheme: (from, input) => store().renameTheme(from, input),
    deleteTheme: (name) => store().deleteTheme(name),
    setThemeColor: (name, token, input) => store().setThemeColor(name, token, input),
  };
}

export function createAppContext(client: QueryClient): AppContext {
  return {
    ui: useUiStore.getState(),
    setTheme: (theme) => {
      useConfigStore.getState().setTheme(theme);
    },
    config: createConfigActions(client),
    items: createItemActions(client),
  };
}

const appContext = createAppContext(queryClient);

export function getAppContext(): AppContext {
  return appContext;
}

export function getItemActions(): AppContext["items"] {
  return appContext.items;
}
