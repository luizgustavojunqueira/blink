import { applyLanguage } from "../../lib/i18n";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HistoryPane from "./historyPane";
import { useUiStore } from "../../stores/ui";
import { useKeyMap } from "../../hooks/useKeyMap";
import { getAppContext } from "../../lib/appContext";
import { queryClient } from "../../lib/queryClient";
import { createHistoryPane, createRootPane } from "../../lib/pane/factories";
import type { HistoryPane as HistoryPaneState } from "../../lib/pane/types";
import { applyKeymap } from "../../lib/keymap/registry";
import type { ItemHistoryEntry } from "../../types/backend";

const getItemHistory = vi.fn();
const getItems = vi.fn();

vi.mock("../../api/items", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/items")>()),
  getItemHistory: (...args: unknown[]) => getItemHistory(...args),
  getItems: (...args: unknown[]) => getItems(...args),
}));

const selectedRow = () => (useUiStore.getState().panes[1] as HistoryPaneState).selectedRow;

const entries: ItemHistoryEntry[] = [
  { id: 40, at: "2026-10-26T12:30:00Z", actor: "alice", agent: null, field: "status", old_value: "TODO", new_value: "DONE" },
  { id: 30, at: "2026-10-26T12:00:00Z", actor: null, agent: null, field: "title", old_value: "a", new_value: "b" },
  { id: 20, at: "2026-10-26T11:00:00Z", actor: "alice", agent: "claude", field: "created", old_value: null, new_value: "first" },
];

function press(key: string) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true }));
  });
}

function setup() {
  const pane = createHistoryPane("history", "item-1");
  useUiStore.setState({ mode: "normal", panes: [createRootPane(), pane], activePaneId: pane.id });

  renderHook(() => useKeyMap(getAppContext()));
  render(
    <QueryClientProvider client={queryClient}>
      <HistoryPane paneId="history" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  queryClient.clear();
  getItemHistory.mockReset().mockResolvedValue(entries);
  getItems.mockReset();
});

afterEach(() => {
  applyKeymap({});
});

describe("HistoryPane", () => {
  it("names the groups of a move instead of showing their guids", async () => {
    getItemHistory.mockResolvedValue([
      { id: 50, at: "2026-10-26T12:30:00Z", actor: "alice", agent: null, field: "parent", old_value: null, new_value: "g1" },
    ]);
    getItems.mockResolvedValue([{ guid: "g1", title: "Trip", type: "GROUP" }]);
    setup();

    expect(await screen.findByText("none → Trip")).toBeInTheDocument();
    expect(screen.getByText("parent")).toBeInTheDocument();
  });

  it("writes due date changes the way the chosen language does", async () => {
    getItemHistory.mockResolvedValue([
      { id: 60, at: "2026-10-26T12:30:00Z", actor: "alice", agent: null, field: "due", old_value: "2026-11-05", new_value: null },
    ]);
    applyLanguage("pt");
    try {
      setup();
      expect(await screen.findByText("05/11/2026 → nenhum")).toBeInTheDocument();
    } finally {
      applyLanguage("en");
    }
  });

  it("does not load groups when nothing was moved", async () => {
    setup();

    await screen.findByText("TODO → DONE");
    expect(getItems).not.toHaveBeenCalled();
  });

  it("lists who changed what", async () => {
    setup();

    expect(await screen.findByText("TODO → DONE")).toBeInTheDocument();
    expect(screen.getByText("a → b")).toBeInTheDocument();
    expect(screen.getByText("first")).toBeInTheDocument();
    expect(screen.getAllByText("alice")).toHaveLength(1);
    expect(screen.getByText("claude (agent)")).toBeInTheDocument();
    expect(screen.getByText("removed user")).toBeInTheDocument();
    expect(getItemHistory).toHaveBeenCalledWith("item-1");
  });

  it("says so when there are no changes", async () => {
    getItemHistory.mockResolvedValue([]);
    setup();

    expect(await screen.findByText("no changes yet")).toBeInTheDocument();
  });

  it("moves through the entries with j and k", async () => {
    setup();
    await screen.findByText("TODO → DONE");

    press("j");
    await waitFor(() => expect(selectedRow()).toBe("40"));
    press("j");
    await waitFor(() => expect(selectedRow()).toBe("30"));
    press("k");
    await waitFor(() => expect(selectedRow()).toBe("40"));
  });

  it("keeps the selected entry when a newer one arrives", async () => {
    setup();
    await screen.findByText("TODO → DONE");

    press("j");
    press("j");
    await waitFor(() => expect(selectedRow()).toBe("30"));

    const newer: ItemHistoryEntry = { id: 50, at: "2026-10-26T13:00:00Z", actor: "alice", agent: null, field: "priority", old_value: "LOW", new_value: "HIGH" };
    act(() => {
      queryClient.setQueryData(["history", "item-1"], [newer, ...entries]);
    });
    expect(await screen.findByText("LOW → HIGH")).toBeInTheDocument();

    press("j");
    await waitFor(() => expect(selectedRow()).toBe("20"));
  });
});
