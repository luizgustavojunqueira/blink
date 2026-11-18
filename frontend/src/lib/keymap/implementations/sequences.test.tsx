import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useKeyMap } from "../../../hooks/useKeyMap";
import { useUiStore } from "../../../stores/ui";
import { createRootPane } from "../../pane/factories";
import type { DetailPane, ListPane } from "../../pane/types";
import type { AppContext } from "../../types";
import { Group, Task } from "../../../types/backend";
import { useToastStore } from "../../toast";

const state = () => useUiStore.getState();
const list = (i = 0) => state().panes[i] as ListPane;

function press(key: string, init: KeyboardEventInit = {}) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true, ...init }));
  });
}

function keys(sequence: string) {
  for (const key of sequence.split(" ")) press(key === "space" ? " " : key);
}

function mount(guids = ["a", "b", "c", "g"]) {
  const root = createRootPane();
  root.renderedGuids = guids;
  root.renderedTypes = Object.fromEntries(guids.map((g) => [g, g === "g" ? Group : Task]));
  root.selectedGuid = guids[0];
  useUiStore.setState({ mode: "normal", panes: [root], activePaneId: root.id, currentKeySeq: "", notice: null });

  const items = {
    findItem: vi.fn((guid: string) => ({ guid, title: guid, type: guid === "g" ? Group : Task, status: "TODO", priority: "NORMAL", tags: [] })),
    setField: vi.fn(),
    setFields: vi.fn(),
    bulkSetFields: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn().mockResolvedValue(undefined),
    undo: vi.fn().mockResolvedValue(1),
  };
  const app = { ui: state(), setTheme: vi.fn(), config: {}, items } as unknown as AppContext;
  renderHook(() => useKeyMap(app));
  return items;
}

describe("key sequences against the real store", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("moves with j and k and jumps with G and g g", () => {
    mount();

    keys("j j");
    expect(list().selectedGuid).toBe("c");
    keys("k");
    expect(list().selectedGuid).toBe("b");
    keys("G");
    expect(list().selectedGuid).toBe("g");
    keys("g g");
    expect(list().selectedGuid).toBe("a");
  });

  it("marks with space and marks a range with v, j and escape", () => {
    mount();

    keys("space");
    expect([...list().markedGuids]).toEqual(["a"]);

    keys("j v j escape");
    expect([...list().markedGuids].sort()).toEqual(["a", "b", "c"]);
    expect(state().mode).toBe("normal");
  });

  it("sets the status of the selected row with a number", () => {
    const items = mount();

    keys("3");

    expect(items.setField).toHaveBeenCalledWith("a", "status", "DONE");
  });

  it("sets the status of every marked row and keeps the cursor row out of it", () => {
    const items = mount();
    keys("space j space j");

    keys("2");

    expect(items.bulkSetFields).toHaveBeenCalledWith(expect.arrayContaining(["a", "b"]), { status: "IN_PROGRESS" });
    expect(items.bulkSetFields.mock.calls[0][0]).toHaveLength(2);
  });

  it("deletes with d d and restores with u", async () => {
    const items = mount();

    keys("d d");
    await act(async () => {});
    expect(items.remove).toHaveBeenCalledWith(["a"]);
    expect(useToastStore.getState().text).toBe("1 item deleted · u undoes");

    keys("u");
    await act(async () => {});
    expect(items.undo).toHaveBeenCalled();
  });

  it("opens the prompt with ^ from the dead key on an ABNT2 keyboard", () => {
    mount();

    press("Dead", { code: "Quote", shiftKey: true });

    expect(state().mode).toBe("insert");
    expect(list().prompt).toBe("^");
  });

  it("opens a group as a list with l and goes back with h", () => {
    mount();
    keys("G");

    keys("l");
    expect(state().panes).toHaveLength(2);
    expect(list(1).parentGuid).toBe("g");
    expect(state().activePaneId).toBe(state().panes[1].id);

    keys("h");
    expect(state().activePaneId).toBe("root");
  });

  it("opens a task's detail with enter and walks its fields with j", () => {
    mount();

    keys("Enter");
    const detail = state().panes[1] as DetailPane;
    expect(detail).toMatchObject({ type: "detail", itemGuid: "a" });

    keys("j");
    expect((state().panes[1] as DetailPane).selectedField).not.toBeNull();
  });
});
