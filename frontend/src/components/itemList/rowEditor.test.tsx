import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTags, updateItem } from "../../api/items";
import { useKeyMap } from "../../hooks/useKeyMap";
import { useItems } from "../../hooks/useItems";
import { getAppContext } from "../../lib/appContext";
import { createRootPane } from "../../lib/pane/factories";
import { toISODate } from "../../lib/dates/due";
import { queryClient } from "../../lib/queryClient";
import { useUiStore } from "../../stores/ui";
import type { GetItemResponse, UpdateItemRequest } from "../../types/backend";
import Item from "./item";

vi.mock("../../api/items", () => ({
  getItems: vi.fn(),
  getTags: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  bulkUpdateItem: vi.fn(),
  deleteItems: vi.fn(),
  restoreItems: vi.fn(),
}));

const ITEMS: GetItemResponse[] = [
  { guid: "a", title: "pay rent", type: "TASK", status: "TODO", priority: "NORMAL", tags: ["home"], due_date: "2026-12-30" },
  { guid: "b", title: "call bank", type: "TASK", status: "DONE", priority: "HIGH", tags: [] },
];

const state = () => useUiStore.getState();
const editor = () => document.querySelector("li [data-row-editor]");
const input = () => document.querySelector<HTMLTextAreaElement>("li [data-row-editor] textarea")!;
const activeField = () =>
  document.querySelector("li [data-row-field][data-active]")?.getAttribute("data-row-field");
const sent = () =>
  vi.mocked(updateItem).mock.calls.map(([{ guid, ...patch }]) => [guid, patch] as const);
const cached = (guid: string) =>
  queryClient.getQueryData<GetItemResponse[]>(["items", {}])?.find((i) => i.guid === guid);

const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });
const type = (value: string) => fireEvent.change(input(), { target: { value } });

function List() {
  useKeyMap(getAppContext());
  const { data = [] } = useItems({});
  return (
    <ul>
      {data.map((item) => (
        <Item key={item.guid} item={item} paneId="root" />
      ))}
    </ul>
  );
}

beforeEach(() => {
  vi.mocked(updateItem).mockReset();
  vi.mocked(updateItem).mockImplementation(async (req: UpdateItemRequest) => ({
    ...ITEMS.find((i) => i.guid === req.guid)!,
    ...(req as Partial<GetItemResponse>),
  }));
  vi.mocked(getTags).mockResolvedValue({ tags: ["home", "work"] });
  queryClient.clear();
  queryClient.setQueryData(["items", {}], ITEMS);

  const root = createRootPane();
  useUiStore.setState({ mode: "normal", panes: [root], activePaneId: root.id, rowEdit: null, fieldStates: {} });
  state().setRendered("root", ["a", "b"], { a: "TASK", b: "TASK" });
  state().select("root", "a");

  render(
    <QueryClientProvider client={queryClient}>
      <List />
    </QueryClientProvider>,
  );
});

afterEach(cleanup);

describe("editing a row in place", () => {
  it("opens on the title with e, without opening the detail pane", () => {
    press("e");

    expect(state().mode).toBe("edit");
    expect(state().panes).toHaveLength(1);
    expect(activeField()).toBe("title");
    expect(input()).toHaveFocus();
    expect(input()).toHaveValue("pay rent");
    expect(document.querySelectorAll("li [data-row-editor]")).toHaveLength(1);
  });

  it("keeps the other fields on the row as they were, whichever one is open", () => {
    const shown = (field: string) => document.querySelector(`li [data-row-field=${field}]`)?.textContent;
    const due = document.querySelector("li [title='2026-12-30']")?.textContent;
    press("e");
    expect(shown("tags")).toBe("#home");
    expect(shown("due_date")).toBe(due);

    press("Tab");
    press("Tab");
    expect(shown("title")).toBe("pay rent");
    expect(shown("tags")).toBe("#home");
  });

  it("does nothing when no row is selected", () => {
    act(() => state().select("root", null));
    press("e");
    expect(state().mode).toBe("normal");
  });

  it("walks the fields in the order they are on screen and wraps around", () => {
    press("e");
    const seen = [activeField()];
    for (let i = 0; i < 5; i++) {
      press("Tab");
      seen.push(activeField());
    }
    expect(seen).toEqual(["title", "tags", "due_date", "status", "priority", "title"]);

    press("Tab", { shiftKey: true });
    expect(activeField()).toBe("priority");
  });

  it("saves only what changed, at once, on enter", async () => {
    press("e");
    type("pay the rent");
    press("Tab");
    type("#home #bills");
    expect(updateItem).not.toHaveBeenCalled();

    await act(async () => void press("Enter"));

    expect(sent()).toEqual([
      ["a", { title: "pay the rent" }],
      ["a", { tags: ["home", "bills"] }],
    ]);
    expect(state().mode).toBe("normal");
    expect(editor()).toBeNull();
    expect(cached("a")).toMatchObject({ title: "pay the rent", tags: ["home", "bills"] });
  });

  it("sends nothing when nothing changed", () => {
    press("e");
    press("Enter");
    expect(state().mode).toBe("normal");
    expect(updateItem).not.toHaveBeenCalled();
  });

  it("drops every change on escape and keeps the row selected", () => {
    press("e");
    type("something else");
    press("Tab");
    press("Escape");

    expect(editor()).toBeNull();
    expect(updateItem).not.toHaveBeenCalled();
    expect(screen.getByText("pay rent")).toBeInTheDocument();
    expect(state().panes[0]).toMatchObject({ selectedGuid: "a" });
  });

  it("does not run list shortcuts while typing", () => {
    press("e");
    for (const key of ["j", "d", "d", "v", " ", "3", "h", "l", "t", "/"]) press(key);
    expect(state().mode).toBe("edit");
    expect(state().panes[0]).toMatchObject({ selectedGuid: "a" });
    expect(state().rowEdit?.draft).toEqual(state().rowEdit?.initial);
  });

  it("changes status and priority with numbers and h/l", async () => {
    press("e");
    press("Tab", { shiftKey: true });
    expect(activeField()).toBe("priority");
    press("4");
    press("Tab", { shiftKey: true });
    press("l");
    press("l");
    press("h");

    await act(async () => void press("Enter"));

    expect(sent()).toEqual([
      ["a", { status: "IN_PROGRESS" }],
      ["a", { priority: "URGENT" }],
    ]);
  });

  it("reads due dates in plain words and clears them when empty", async () => {
    press("e");
    press("Tab");
    press("Tab");
    type("today");
    await act(async () => void press("Enter"));
    expect(sent()).toEqual([["a", { due_date: toISODate(new Date()) }]]);

    press("e");
    press("Tab");
    press("Tab");
    type("");
    await act(async () => void press("Enter"));
    expect(sent()[1]).toEqual(["a", { due_date: "" }]);
  });

  it("stays on the field that can't be saved", () => {
    press("e");
    type("   ");
    press("Tab");
    press("Enter");
    expect(state().rowEdit).toMatchObject({ field: "title", invalid: "title" });

    type("ok");
    press("Tab");
    press("Tab");
    type("someday");
    press("Enter");
    expect(state().rowEdit).toMatchObject({ field: "due_date", invalid: "due_date" });
    expect(updateItem).not.toHaveBeenCalled();
  });

  it("ignores enter while an input method is composing", () => {
    press("e");
    type("ação");
    press("Enter", { isComposing: true });
    expect(state().mode).toBe("edit");
  });

  it("saves what is valid when clicking elsewhere", async () => {
    press("e");
    type("rent");
    press("Tab");
    press("Tab");
    type("someday");

    await act(async () => {
      fireEvent.pointerDown(document.body);
    });

    expect(sent()).toEqual([["a", { title: "rent" }]]);
    expect(state().mode).toBe("normal");
  });

  it("moves to the clicked field and keeps the drafts", () => {
    press("e");
    type("rent");
    const due = document.querySelector("li [data-row-field=due_date]")!;
    fireEvent.pointerDown(due);
    fireEvent.click(due);
    expect(activeField()).toBe("due_date");
    expect(state().rowEdit?.draft.title).toBe("rent");
  });

  it("completes a tag with enter and saves with the next one", async () => {
    press("e");
    press("Tab");
    await act(async () => {
      await vi.waitFor(() => expect(queryClient.getQueryData(["tags"])).toBeDefined());
    });
    fireEvent.change(input(), { target: { value: "#wo", selectionStart: 3 } });
    input().setSelectionRange(3, 3);
    expect(screen.getByText("work")).toBeInTheDocument();

    press("Enter");
    expect(state().rowEdit?.draft.tags).toBe("#work ");

    await act(async () => void press("Enter"));
    expect(sent()).toEqual([["a", { tags: ["work"] }]]);
  });

  it("puts the old value back and says so on the row when the save fails", async () => {
    vi.mocked(updateItem).mockRejectedValue(new Error("offline"));
    press("e");
    type("rent");
    await act(async () => void press("Enter"));

    expect(await screen.findByText(/offline/)).toBeInTheDocument();
    expect(screen.getByText("pay rent")).toBeInTheDocument();

    press("e");
    expect(screen.queryByText(/offline/)).not.toBeInTheDocument();
  });

  it("leaves edit mode when the row goes away", () => {
    press("e");
    act(() => state().setRendered("root", ["b"], { b: "TASK" }));
    expect(state().mode).toBe("normal");
    expect(state().rowEdit).toBeNull();
  });
});
