import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUiStore } from "../../../stores/ui";
import { createRootPane } from "../../pane/factories";
import type { ListPane } from "../../pane/types";
import type { AppContext } from "../../types";
import { bulkUpdateStatusBindings } from "./update";
import { deleteBindings } from "./delete";

const pane = () => useUiStore.getState().panes[0] as ListPane;

function seed(marked: string[]) {
  const root = createRootPane();
  root.renderedGuids = ["a", "b", "c"];
  root.selectedGuid = "a";
  root.markedGuids = new Set(marked);
  useUiStore.setState({ mode: "normal", panes: [root], activePaneId: root.id, notice: null });
}

function appWith(items: Partial<AppContext["items"]>): AppContext {
  return { ui: useUiStore.getState(), items } as unknown as AppContext;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

const binding = (id: string) => [...bulkUpdateStatusBindings, ...deleteBindings].find((b) => b.id === id)!;

describe("key bindings", () => {
  beforeEach(() => seed(["a", "b"]));

  it("clears the marks once a bulk status change succeeds", async () => {
    const bulkSetFields = vi.fn().mockResolvedValue(["a", "b"]);
    binding("bulkUpdateTo:DONE").run({ app: appWith({ bulkSetFields }), pane: pane() } as never);
    await flush();

    expect(bulkSetFields).toHaveBeenCalledWith(["a", "b"], { status: "DONE" });
    expect(pane().markedGuids.size).toBe(0);
  });

  it("keeps the marks and says why when a bulk status change fails", async () => {
    const bulkSetFields = vi.fn().mockRejectedValue(new Error("server down"));
    binding("bulkUpdateTo:DONE").run({ app: appWith({ bulkSetFields }), pane: pane() } as never);
    await flush();

    expect(pane().markedGuids.size).toBe(2);
    expect(useUiStore.getState().notice).toEqual({ paneId: "root", text: "server down" });
  });

  it("says so when undo fails instead of rejecting silently", async () => {
    const undo = vi.fn().mockRejectedValue(new Error("restore failed"));
    binding("undo").run({ app: appWith({ undo }), pane: pane() } as never);
    await flush();

    expect(useUiStore.getState().notice?.text).toBe("restore failed");
  });

  it("says so when a delete fails", async () => {
    const remove = vi.fn().mockRejectedValue(new Error("nope"));
    binding("delete").run({ app: appWith({ remove }), pane: pane() } as never);
    await flush();

    expect(useUiStore.getState().notice?.text).toBe("nope");
  });
});
