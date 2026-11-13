import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bulkUpdateItem, deleteItems, updateItem } from "../../api/items";
import { useKeyMap } from "../../hooks/useKeyMap";
import { useItems } from "../../hooks/useItems";
import { getAppContext } from "../../lib/appContext";
import { createRootPane } from "../../lib/pane/factories";
import { queryClient } from "../../lib/queryClient";
import { useUiStore } from "../../stores/ui";
import type { GetItemResponse, UpdateItemRequest } from "../../types/backend";
import Item from "../itemList/item";
import TouchBar from "./touchBar";

vi.mock("../../lib/touch", async (original) => ({
  ...(await original<typeof import("../../lib/touch")>()),
  isTouch: () => true,
}));

vi.mock("../../api/items", () => ({
  getItems: vi.fn(),
  getTags: vi.fn(async () => ({ tags: [] })),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  bulkUpdateItem: vi.fn(),
  deleteItems: vi.fn(async () => undefined),
  restoreItems: vi.fn(async () => []),
}));

const ITEMS: GetItemResponse[] = [
  { guid: "a", title: "pay rent", type: "TASK", status: "TODO", priority: "NORMAL", tags: [] },
  { guid: "g", title: "market", type: "GROUP", status: "DONE", priority: "NORMAL", tags: [] },
];

const state = () => useUiStore.getState();
const top = () => state().panes[state().panes.length - 1];
const tap = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));

function Shell() {
  useKeyMap(getAppContext());
  const { data = [] } = useItems({});
  return (
    <>
      <ul>
        {data.map((item) => (
          <Item key={item.guid} item={item} paneId="root" />
        ))}
      </ul>
      <textarea data-testid="field" />
      <TouchBar />
    </>
  );
}

beforeEach(() => {
  vi.mocked(updateItem).mockReset();
  vi.mocked(updateItem).mockImplementation(async (req: UpdateItemRequest) => ({
    ...ITEMS[0],
    ...(req as Partial<GetItemResponse>),
  }));
  vi.mocked(deleteItems).mockClear();
  queryClient.clear();
  queryClient.setQueryData(["items", {}], ITEMS);

  const root = createRootPane();
  useUiStore.setState({ mode: "normal", panes: [root], activePaneId: root.id, rowEdit: null, fieldStates: {} });
  state().setRendered("root", ["a", "g"], { a: "TASK", g: "GROUP" });

  render(
    <QueryClientProvider client={queryClient}>
      <Shell />
    </QueryClientProvider>,
  );
});

afterEach(cleanup);

describe("touch", () => {
  it("opens a task's details with one tap, and a group's list", () => {
    fireEvent.click(screen.getByText("pay rent"));
    expect(top()).toMatchObject({ type: "detail", itemGuid: "a" });

    tap("back");
    expect(state().panes).toHaveLength(1);

    fireEvent.click(screen.getByText("market"));
    expect(top()).toMatchObject({ type: "list", parentGuid: "g" });
  });

  it("opens the highlighted item for reading even while the prompt is being typed in", () => {
    act(() => state().select("root", "a"));
    act(() => state().enterInsert());
    fireEvent.click(screen.getByText("pay rent"));

    expect(top()).toMatchObject({ type: "detail", itemGuid: "a" });
    expect(state().mode).toBe("normal");
  });

  it("cycles the status when the status is tapped", async () => {
    await act(async () => void fireEvent.click(screen.getByText("TODO")));
    expect(vi.mocked(updateItem).mock.calls[0][0]).toEqual({ guid: "a", status: "IN_PROGRESS" });
    expect(state().panes).toHaveLength(1);
  });

  it("starts a new item from the bar and drops it on cancel", () => {
    tap("new item");
    expect(state().mode).toBe("insert");
    expect(top()).toMatchObject({ prompt: ":create " });

    tap("cancel");
    expect(state().mode).toBe("normal");
    expect(top()).toMatchObject({ prompt: "" });
  });

  it("deletes a group opened from inside itself and returns to its parent", async () => {
    fireEvent.click(screen.getByText("market"));
    tap("details");
    expect(top()).toMatchObject({ type: "detail", itemGuid: "g" });

    await act(async () => tap("delete"));

    expect(deleteItems).toHaveBeenCalledWith({ guids: ["g"] });
    expect(state().panes).toHaveLength(1);
    expect(screen.getByRole("button", { name: "undo" })).toBeInTheDocument();
  });

  it("marks more rows by tapping while something is marked, and acts on all of them", async () => {
    act(() => state().toggleMarked("root", "a"));
    fireEvent.click(screen.getByText("market"));
    expect(state().panes).toHaveLength(1);
    expect([...(top() as { markedGuids: Set<string> }).markedGuids]).toEqual(["a", "g"]);

    vi.mocked(bulkUpdateItem).mockResolvedValue([]);
    tap("status");
    await act(async () => tap("CANC"));
    expect(vi.mocked(bulkUpdateItem).mock.calls[0][0]).toMatchObject({ guids: ["a", "g"], status: "CANCELED" });
    expect(top()).toMatchObject({ markedGuids: new Set() });
  });

  it("deletes the marked rows and offers undo", async () => {
    act(() => state().toggleMarked("root", "a"));
    await act(async () => tap("delete"));

    expect(deleteItems).toHaveBeenCalledWith({ guids: ["a"] });
    expect(screen.getByRole("button", { name: "undo" })).toBeInTheDocument();
  });

  it("never runs a shortcut for a key typed in a text field", () => {
    act(() => state().select("root", "a"));
    const field = screen.getByTestId("field");
    for (const key of ["d", "d", "3", "e", "v"]) fireEvent.keyDown(field, { key });

    expect(deleteItems).not.toHaveBeenCalled();
    expect(updateItem).not.toHaveBeenCalled();
    expect(state().mode).toBe("normal");
  });
});
