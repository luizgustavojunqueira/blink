import type { QueryClient } from "@tanstack/react-query";
import { clientId } from "../api/client";
import { invalidateHistory, invalidateLists } from "./invalidate";

export interface ItemsEvent {
  origin: string;
  guids: string[];
  parents: string[] | null;
}

export function applyEvent(client: QueryClient, event: ItemsEvent) {
  if (event.origin === clientId) return;

  invalidateLists(client, { guids: event.guids, parents: event.parents ?? [] });
  void client.invalidateQueries({ queryKey: ["groups"] });
  void client.invalidateQueries({ queryKey: ["tags"] });
  invalidateHistory(client, event.guids);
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
