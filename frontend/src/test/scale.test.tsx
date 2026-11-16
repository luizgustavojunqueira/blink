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

const SMALL = 12_500;
const LARGE = 50_000;

const growth = async (measure: (n: number) => Promise<number>) => {
  await measure(SMALL);
  const small = await measure(SMALL);
  const large = await measure(LARGE);
  return { ratio: large / Math.max(small, 1), large };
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
    vi.mocked(bulkUpdateItem).mockImplementation(async ({ guids: sent }) =>
      sent.map((g) => ({ ...item(g), status: Done })),
    );
    let client = new QueryClient();

    const { ratio, large } = await growth((n) => {
      const guids = guidsOf(n);
      client = new QueryClient();
      client.setQueryData(["items", {}], guids.map(item));
      const actions = createItemActions(client);
      return timed(() => actions.bulkSetFields(guids, { status: Done }));
    });

    expect(vi.mocked(bulkUpdateItem).mock.lastCall?.[0].guids).toHaveLength(LARGE);
    expect(client.getQueryData<GetItemResponse[]>(["items", {}])?.every((i) => i.status === Done)).toBe(true);
    expect(ratio).toBeLessThan(9);
    expect(large).toBeLessThan(500);
  });
});

describe("scale: archive", () => {
  it("finds the done rows of a 50k list without scanning the cache per row", async () => {
    const bulkSetFields = vi.fn().mockResolvedValue([]);

    const { ratio, large } = await growth((n) => {
      const guids = guidsOf(n);
      const client = new QueryClient();
      client.setQueryData(["items", {}], guids.map((g, i) => ({ ...item(g), status: i % 2 ? Done : ToDo })));
      showList(guids);
      const items = createItemActions(client);
      return timed(() =>
        archiveCommand.execute!({ rawArgs: "", app: { items: { ...items, bulkSetFields } } as unknown as AppContext }),
      );
    });

    expect(bulkSetFields.mock.lastCall?.[0]).toHaveLength(LARGE / 2);
    expect(ratio).toBeLessThan(9);
    expect(large).toBeLessThan(500);
  });
});

describe("scale: list navigation in the store", () => {
  it("selects and marks 50k rows in visual mode quickly", async () => {
    let paneId = "";
    const { ratio, large } = await growth((n) => {
      const guids = guidsOf(n);
      paneId = showList(guids);
      return timed(() => {
        state().toggleVisual(guids[0]);
        state().moveDown(guids.length);
        state().escape();
      });
    });

    const pane = state().panes.find((p) => p.id === paneId);
    expect(pane?.type === "list" && pane.markedGuids.size).toBe(LARGE);
    expect(ratio).toBeLessThan(9);
    expect(large).toBeLessThan(500);
  });

  it("moves the cursor 1000 times in the same time whatever the list size", async () => {
    const { ratio, large } = await growth((n) => {
      showList(guidsOf(n));
      return timed(() => {
        for (let i = 0; i < 1000; i++) state().moveDown(1);
      });
    });

    expect(ratio).toBeLessThan(9);
    expect(large).toBeLessThan(500);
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
