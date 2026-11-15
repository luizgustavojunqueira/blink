import { describe, expect, it, vi } from "vitest";
import { deleteItems } from "../../../api/items";

vi.mock("../../../api/items", () => ({ deleteItems: vi.fn().mockResolvedValue(undefined) }));
import { useUiStore } from "../../../stores/ui";
import { createListPane, createRootPane } from "../../pane/factories";
import type { AppContext } from "../../types";
import { groupCommand } from "./group";
import type { ListPane } from "../../pane/types";

function fakeApp(
  create = vi.fn().mockResolvedValue({ guid: "new-group-id" }),
  bulkSetFields = vi.fn().mockResolvedValue(undefined),
): AppContext {
  return {
    ui: useUiStore.getState(),
    setTheme: vi.fn(),
    config: {} as AppContext["config"],
    items: {
      findItem: vi.fn(),
      setField: vi.fn(),
      setFields: vi.fn(),
      bulkSetFields,
      create,
      update: vi.fn(),
      remove: vi.fn(),
      undo: vi.fn(),
    },
  };
}

describe("groupCommand", () => {
  it("rejects when no items are marked", async () => {
    const create = vi.fn();
    const bulkSetFields = vi.fn();
    const root = createRootPane();
    useUiStore.setState({ panes: [root], activePaneId: root.id });

    const result = await groupCommand.execute!({
      rawArgs: "My Group",
      app: fakeApp(create, bulkSetFields),
    });

    expect(result).toEqual({ message: "Mark at least one item" });
    expect(create).not.toHaveBeenCalled();
    expect(bulkSetFields).not.toHaveBeenCalled();
  });

  it("rejects when title is missing", async () => {
    const create = vi.fn();
    const pane = createListPane("p1", null);
    pane.markedGuids = new Set(["item-1"]);
    useUiStore.setState({ panes: [pane], activePaneId: pane.id });

    const result = await groupCommand.execute!({
      rawArgs: "",
      app: fakeApp(create),
    });

    expect(result).toMatchObject({
      message: expect.stringMatching(/title is required/i),
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("creates a group and bulk-reparents marked items", async () => {
    const createdGroup = { guid: "group-123", title: "Squad" };
    const create = vi.fn().mockResolvedValue(createdGroup);
    const bulkSetFields = vi.fn().mockResolvedValue(undefined);

    const pane = createListPane("p1", "parent-folder");
    pane.markedGuids = new Set(["item-1", "item-2"]);
    useUiStore.setState({ panes: [pane], activePaneId: pane.id });

    const result = await groupCommand.execute!({
      rawArgs: "Squad",
      app: fakeApp(create, bulkSetFields),
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Squad",
        type: "GROUP",
        parent_guid: "parent-folder",
      }),
    );

    expect(bulkSetFields).toHaveBeenCalledWith(expect.arrayContaining(["item-1", "item-2"]), {
      parent_guid: "group-123",
    });

    const updatedPane = useUiStore.getState().panes.find((p) => p.id === "p1") as ListPane;
    expect(updatedPane?.markedGuids.size).toBe(0);
    expect(updatedPane?.selectedGuid).toBe("group-123");

    expect(result).toEqual({ shouldClearPrompt: true });
  });

  it("removes the new group and says so when moving the items fails", async () => {
    const root = createRootPane();
    root.markedGuids = new Set(["a", "b"]);
    useUiStore.setState({ panes: [root], activePaneId: root.id });
    const bulkSetFields = vi.fn().mockRejectedValue(new Error("server down"));

    const result = await groupCommand.execute!({ rawArgs: "Trip", app: fakeApp(undefined, bulkSetFields) });

    expect(deleteItems).toHaveBeenCalledWith({ guids: ["new-group-id"] });
    expect(result?.message).toContain("server down");
    expect((useUiStore.getState().panes[0] as ListPane).markedGuids.size).toBe(2);
  });
});
