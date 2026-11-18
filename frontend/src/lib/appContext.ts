import { showToast } from "./toast";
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
import { findCachedItem, findCachedItems } from "./itemIndex";
import { invalidateHistory, invalidateLists } from "./invalidate";

const hasTags = (items: GetItemResponse[]) => items.some((i) => i.tags.length > 0);
const hasGroups = (items: GetItemResponse[]) => items.some((i) => i.type === Group);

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

type Flight = { originals: Record<string, unknown>; done: Promise<unknown> };

export function createItemActions(client: QueryClient): AppContext["items"] {
  const flights = new Map<string, Flight>();
  const removed: string[][] = [];
  const pendingDeletes = new Map<string[], Promise<boolean>>();

  const findItem = (guid: string) => findCachedItem(client, guid);

  const findItems = (guids: string[]) => findCachedItems(client, guids);

  const patchItem = (guid: string, patch: Partial<GetItemResponse>) =>
    client.setQueriesData<GetItemResponse[]>({ queryKey: ["items"] }, (old) =>
      old?.map((i) => (i.guid === guid ? { ...i, ...patch } : i)),
    );

  const create = async (req: CreateItemRequest) => {
    const created = await createItem(req);

    invalidateLists(client, { parents: [req.parent_guid] });
    if (req.tags?.length) client.invalidateQueries({ queryKey: ["tags"] });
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
    const moving = patch.parent_guid !== undefined ? findItems(guids) : [];
    const updated = await bulkUpdateItem({ guids, ...patch });
    const byGuid = new Map(updated.map((u) => [u.guid, u]));

    client.setQueriesData<GetItemResponse[]>({ queryKey: ["items"] }, (old) =>
      old?.map((oldItem) => byGuid.get(oldItem.guid) ?? oldItem),
    );

    invalidateHistory(client, guids);
    if (patch.tags !== undefined) client.invalidateQueries({ queryKey: ["tags"] });
    if (patch.parent_guid !== undefined) {
      invalidateLists(client, { parents: [patch.parent_guid, ...moving.map((i) => i.parent_guid)] });
      if (hasGroups(moving)) client.invalidateQueries({ queryKey: ["groups"] });
    }

    return updated.map((u) => u.guid);
  };

  const setFields = (guid: string, patch: Partial<Record<keyof UpdateItemRequest, string | string[]>>) => {
    const current = findItem(guid);
    const keys = (Object.keys(patch) as (keyof UpdateItemRequest)[]).filter(
      (key) => key !== "guid" && !(current && sameValue(current[key as keyof GetItemResponse], patch[key])),
    );
    if (keys.length === 0) return;

    const changes = Object.fromEntries(keys.map((key) => [key, patch[key]])) as Partial<UpdateItemRequest>;
    const stateKeys = keys.map((key) => `${guid}:${key}`);
    const previous = [...new Set(stateKeys.map((k) => flights.get(k)).filter((f) => f !== undefined))];
    const isCurrent = () => stateKeys.every((k) => flights.get(k) === flight);
    const send = () => update({ guid, ...changes }, isCurrent);
    const flight: Flight = {
      originals: Object.fromEntries(
        keys.map((key, i) => [
          key,
          flights.has(stateKeys[i])
            ? flights.get(stateKeys[i])!.originals[key]
            : current?.[key as keyof GetItemResponse],
        ]),
      ),
      done: previous.length > 0 ? Promise.allSettled(previous.map((f) => f.done)).then(send) : send(),
    };
    for (const k of stateKeys) flights.set(k, flight);

    patchItem(guid, changes as Partial<GetItemResponse>);
    const ui = useUiStore.getState();
    for (const k of stateKeys) ui.setFieldState(k, { status: "saving" });

    const settle = (onKey: (key: keyof UpdateItemRequest, stateKey: string) => void) =>
      keys.forEach((key, i) => {
        if (flights.get(stateKeys[i]) !== flight) return;
        flights.delete(stateKeys[i]);
        onKey(key, stateKeys[i]);
      });

    return flight.done.then(
      () => settle((_, stateKey) => useUiStore.getState().setFieldState(stateKey, null)),
      (err: unknown) =>
        settle((key, stateKey) => {
          patchItem(guid, { [key]: flight.originals[key] } as Partial<GetItemResponse>);
          useUiStore.getState().setFieldState(stateKey, {
            status: "error",
            message: err instanceof Error ? err.message : t("common.saveFailed"),
          });
        }),
    );
  };

  const setField = (guid: string, key: keyof UpdateItemRequest, value: string | string[]) =>
    setFields(guid, { [key]: value });

  const bulkSetFields = async (guids: string[], patch: ItemPatch) => {
    const entries = Object.entries(patch).filter(([, value]) => value !== undefined);
    if (entries.length === 0) return [];

    const updateableGuids = findItems(guids)
      .filter((item) =>
        entries.some(([key, value]) => !sameValue(item[key as keyof GetItemResponse], value)),
      )
      .map((i) => i.guid);

    if (updateableGuids.length === 0) return [];

    const updated = await bulkUpdate(updateableGuids, patch);
    if (updated.length > 1) {
      showToast(t(patch.parent_guid !== undefined ? "toast.moved" : "toast.updated", { count: updated.length }));
    }
    return updated;
  };

  const syncUndo = () => useUndoStore.setState({ removals: removed.length });

  const remove = async (guids: string[]) => {
    if (guids.length === 0) return;

    const gone = new Set(guids);
    const removing = findItems(guids);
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
      invalidateLists(client, { guids, parents: removing.map((i) => i.parent_guid) });
      throw err;
    } finally {
      pendingDeletes.delete(guids);
    }

    invalidateHistory(client, guids);
    if (hasTags(removing)) client.invalidateQueries({ queryKey: ["tags"] });
    if (hasGroups(removing)) client.invalidateQueries({ queryKey: ["groups"] });
  };

  const undo = async () => {
    const guids = removed.pop();
    if (!guids) return 0;
    syncUndo();

    if (!(await (pendingDeletes.get(guids) ?? true))) return 0;

    try {
      const restored = await restoreItems({ guids });
      invalidateLists(client, { parents: restored.map((i) => i.parent_guid) });
      invalidateHistory(client, guids);
      if (hasTags(restored)) client.invalidateQueries({ queryKey: ["tags"] });
      if (hasGroups(restored)) client.invalidateQueries({ queryKey: ["groups"] });
      showToast(restored.length === 1 ? t("toast.restoredOne") : t("toast.restored", { count: restored.length }));
      return restored.length;
    } catch (err) {
      removed.push(guids);
      syncUndo();
      throw err;
    }
  };

  return { findItem, setField, setFields, create, update: (req) => update(req), bulkSetFields, remove, undo };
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
