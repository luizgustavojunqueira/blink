import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { clientId } from "../api/client";
import type { GetItemResponse } from "../types/backend";
import { applyEvent } from "./liveUpdates";

const row = (guid: string): GetItemResponse =>
  ({ guid, title: guid, type: "TASK", status: "TODO", priority: "NORMAL", tags: [], }) as GetItemResponse;

function seeded() {
  const client = new QueryClient();
  client.setQueryData(["items", {}], [row("root-task")]);
  client.setQueryData(["items", { parent_id: "p1" }], [row("a"), row("b")]);
  client.setQueryData(["items", { parent_id: "p2" }], [row("c")]);
  client.setQueryData(["items", { recursive: true, due_to: "2026-12-31" }], [row("d")]);
  client.setQueryData(["history", "a"], []);
  client.setQueryData(["history", "c"], []);
  return client;
}

const stale = (client: QueryClient, key: unknown[]) => client.getQueryState(key)?.isInvalidated ?? false;

describe("applyEvent", () => {
  it("invalidates only the lists an agent's change touches", () => {
    const client = seeded();

    applyEvent(client, { origin: "agent:claude", guids: ["a"], parents: ["p2"] });

    expect(stale(client, ["items", { parent_id: "p1" }])).toBe(true);
    expect(stale(client, ["items", { parent_id: "p2" }])).toBe(true);
    expect(stale(client, ["items", { recursive: true, due_to: "2026-12-31" }])).toBe(true);
    expect(stale(client, ["items", {}])).toBe(false);
    expect(stale(client, ["history", "a"])).toBe(true);
    expect(stale(client, ["history", "c"])).toBe(false);
  });

  it("maps the root parent to the root list", () => {
    const client = seeded();

    applyEvent(client, { origin: "other-tab", guids: ["new"], parents: [""] });

    expect(stale(client, ["items", {}])).toBe(true);
    expect(stale(client, ["items", { parent_id: "p1" }])).toBe(false);
  });

  it("ignores this tab's own writes", () => {
    const client = seeded();

    applyEvent(client, { origin: clientId, guids: ["a"], parents: ["p1"] });

    expect(stale(client, ["items", { parent_id: "p1" }])).toBe(false);
  });
});
