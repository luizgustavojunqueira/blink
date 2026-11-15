import { QueryClient } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bulkUpdateItem } from "../api/items";
import { createItemActions } from "../lib/appContext";
import { createRootPane } from "../lib/pane/factories";
import { useRowState } from "../hooks/useRowState";
import { useUiStore } from "../stores/ui";
import { archiveCommand } from "../lib/commands/implementations/archive";
import type { AppContext } from "../lib/types";
import { Done, Normal, Task, ToDo, type GetItemResponse } from "../types/backend";

vi.mock("../api/items", () => ({
  getItems: vi.fn(() => Promise.resolve([])),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  bulkUpdateItem: vi.fn(),
  deleteItems: vi.fn(),
  restoreItems: vi.fn(),
}));

const state = () => useUiStore.getState();

const guidsOf = (n: number) => Array.from({ length: n }, (_, i) => `g${i}`);

const item = (guid: string): GetItemResponse => ({
  guid,
  title: `task ${guid}`,
  type: Task,
  status: ToDo,
  priority: Normal,
  tags: [],
});

const timed = async (run: () => unknown) => {
  const start = performance.now();
  await run();
  return performance.now() - start;
};

function showList(guids: string[]) {
  const root = createRootPane();
  useUiStore.setState({ mode: "normal", panes: [root], activePaneId: root.id });
  state().setRendered(root.id, guids, Object.fromEntries(guids.map((g) => [g, Task])));
  state().select(root.id, guids[0]);
  return root.id;
}

beforeEach(() => {
  vi.mocked(bulkUpdateItem).mockReset();
});

describe("scale: bulk edit", () => {
  it("edits 50k marked items without work that grows with the square of the list", async () => {
    const guids = guidsOf(50_000);
    const client = new QueryClient();
    client.setQueryData(["items", {}], guids.map(item));
    vi.mocked(bulkUpdateItem).mockImplementation(async ({ guids: sent }) =>
      sent.map((g) => ({ ...item(g), status: Done })),
    );
    const actions = createItemActions(client);

    const ms = await timed(() => actions.bulkSetFields(guids, { status: Done }));

    expect(vi.mocked(bulkUpdateItem).mock.calls[0][0].guids).toHaveLength(50_000);
    expect(client.getQueryData<GetItemResponse[]>(["items", {}])?.every((i) => i.status === Done)).toBe(true);
    expect(ms).toBeLessThan(500);
  });
});

describe("scale: archive", () => {
  it("finds the done rows of a 50k list without scanning the cache per row", async () => {
    const guids = guidsOf(50_000);
    const client = new QueryClient();
    client.setQueryData(["items", {}], guids.map((g, i) => ({ ...item(g), status: i % 2 ? Done : ToDo })));
    showList(guids);
    const items = createItemActions(client);
    const bulkSetFields = vi.fn().mockResolvedValue([]);

    const ms = await timed(() =>
      archiveCommand.execute!({ rawArgs: "", app: { items: { ...items, bulkSetFields } } as unknown as AppContext }),
    );

    expect(bulkSetFields.mock.calls[0][0]).toHaveLength(25_000);
    expect(ms).toBeLessThan(500);
  });
});

describe("scale: list navigation in the store", () => {
  it("selects and marks 50k rows in visual mode quickly", async () => {
    const guids = guidsOf(50_000);
    const paneId = showList(guids);

    const ms = await timed(() => {
      state().toggleVisual(guids[0]);
      state().moveDown(guids.length);
      state().escape();
    });

    const pane = state().panes.find((p) => p.id === paneId);
    expect(pane?.type === "list" && pane.markedGuids.size).toBe(50_000);
    expect(ms).toBeLessThan(500);
  });

  it("moves the cursor 1000 times over 50k rows quickly", async () => {
    const guids = guidsOf(50_000);
    showList(guids);

    const ms = await timed(() => {
      for (let i = 0; i < 1000; i++) state().moveDown(1);
    });

    expect(ms).toBeLessThan(500);
  });
});

describe("scale: editing a row in place", () => {
  it("opens, types 1000 characters and leaves over 50k rows quickly", async () => {
    const guids = guidsOf(50_000);
    const paneId = showList(guids);
    const draft = { status: ToDo, priority: Normal, title: "", tags: "", due_date: "" };

    const ms = await timed(() => {
      state().startRowEdit(paneId, guids[49_999], draft);
      for (let i = 0; i < 1000; i++) state().setRowDraft("x".repeat(i % 80));
      state().escape();
    });

    expect(state().rowEdit).toBeNull();
    expect(ms).toBeLessThan(500);
  });
});

describe("scale: row re-renders", () => {
  const ROWS = 2_000;

  function renderRows(paneId: string, guids: string[]) {
    const renders = new Map<string, number>();
    function Row({ guid }: { guid: string }) {
      renders.set(guid, (renders.get(guid) ?? 0) + 1);
      useRowState(paneId, guid);
      return null;
    }
    const view = render(
      <>
        {guids.map((g) => (
          <Row key={g} guid={g} />
        ))}
      </>,
    );
    return { renders, view };
  }

  it("re-renders two rows when the cursor moves, whatever the list size", () => {
    const guids = guidsOf(ROWS);
    const paneId = showList(guids);
    const { renders, view } = renderRows(paneId, guids);
    renders.clear();

    act(() => state().moveDown(1));

    expect([...renders.keys()].sort()).toEqual(["g0", "g1"]);
    view.unmount();
  });

  it("re-renders one row per step while extending a large visual range", () => {
    const guids = guidsOf(ROWS);
    const paneId = showList(guids);
    act(() => {
      state().toggleVisual(guids[0]);
      state().moveDown(ROWS / 2);
    });
    const { renders, view } = renderRows(paneId, guids);
    renders.clear();

    act(() => state().moveDown(1));

    expect([...renders.keys()].sort()).toEqual([`g${ROWS / 2}`, `g${ROWS / 2 + 1}`]);
    view.unmount();
  });

  it("re-renders only the edited row on entering and leaving the edit, and none while typing", () => {
    const guids = guidsOf(ROWS);
    const paneId = showList(guids);
    const { renders, view } = renderRows(paneId, guids);
    const draft = { status: ToDo, priority: Normal, title: "task", tags: "", due_date: "" };
    renders.clear();

    act(() => state().startRowEdit(paneId, "g0", draft));
    expect([...renders.keys()]).toEqual(["g0"]);
    renders.clear();

    act(() => {
      for (let i = 0; i < 50; i++) state().setRowDraft(`task ${i}`);
      state().moveRowField(1);
    });
    expect(renders.size).toBe(0);

    act(() => state().escape());
    expect([...renders.keys()]).toEqual(["g0"]);
    view.unmount();
  });

  it("re-renders only the row whose save failed", () => {
    const guids = guidsOf(ROWS);
    const paneId = showList(guids);
    const { renders, view } = renderRows(paneId, guids);
    renders.clear();

    act(() => state().setFieldState("g7:title", { status: "saving" }));
    expect(renders.size).toBe(0);

    act(() => state().setFieldState("g7:title", { status: "error", message: "offline" }));
    expect([...renders.keys()]).toEqual(["g7"]);

    act(() => state().setFieldState("g7:title", null));
    view.unmount();
  });

  it("re-renders only the toggled row when marking", () => {
    const guids = guidsOf(ROWS);
    const paneId = showList(guids);
    const { renders, view } = renderRows(paneId, guids);
    renders.clear();

    act(() => state().toggleMarked(paneId, "g10"));

    expect([...renders.keys()]).toEqual(["g10"]);
    view.unmount();
  });
});
