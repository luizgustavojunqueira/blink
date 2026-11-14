import type { QueryClient } from "@tanstack/react-query";
import { clientId } from "../api/client";
import type { GetItemRequest, GetItemResponse } from "../types/backend";

export interface ItemsEvent {
  origin: string;
  guids: string[];
  parents: string[] | null;
}

export function applyEvent(client: QueryClient, event: ItemsEvent) {
  if (event.origin === clientId) return;

  const guids = new Set(event.guids);
  const parents = new Set(event.parents ?? []);

  for (const query of client.getQueryCache().findAll({ queryKey: ["items"] })) {
    const filter = (query.queryKey[1] ?? {}) as GetItemRequest;
    const list = query.state.data as GetItemResponse[] | undefined;
    const affected =
      filter.recursive ||
      parents.has(filter.parent_id ?? "") ||
      (list?.some((item) => guids.has(item.guid)) ?? false);
    if (affected) void client.invalidateQueries({ queryKey: query.queryKey, exact: true });
  }

  void client.invalidateQueries({ queryKey: ["groups"] });
  void client.invalidateQueries({ queryKey: ["tags"] });
  for (const guid of guids) void client.invalidateQueries({ queryKey: ["history", guid] });
}

function refreshAll(client: QueryClient) {
  void client.invalidateQueries({ queryKey: ["items"] });
  void client.invalidateQueries({ queryKey: ["groups"] });
  void client.invalidateQueries({ queryKey: ["tags"] });
  void client.invalidateQueries({ queryKey: ["history"] });
}

export function startLiveUpdates(client: QueryClient, url = "/api/events"): () => void {
  if (typeof EventSource === "undefined") return () => {};

  let source: EventSource | null = null;
  let missed = false;

  const open = () => {
    if (source) return;
    source = new EventSource(url);
    source.onopen = () => {
      if (missed) refreshAll(client);
      missed = false;
    };
    source.onerror = () => {
      missed = true;
    };
    source.onmessage = (message) => {
      try {
        applyEvent(client, JSON.parse(message.data) as ItemsEvent);
      } catch {
        refreshAll(client);
      }
    };
  };

  const close = () => {
    source?.close();
    source = null;
    missed = true;
  };

  const onVisibility = () => (document.hidden ? close() : open());

  if (!document.hidden) open();
  else missed = true;
  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    source?.close();
    source = null;
  };
}
