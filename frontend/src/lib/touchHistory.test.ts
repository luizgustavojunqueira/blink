import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDetailPane, createListPane, createRootPane } from "./pane/factories";
import { startTouchHistory } from "./touchHistory";
import { useUiStore } from "../stores/ui";

const state = () => useUiStore.getState();
const depth = () => window.history.state?.blinkDepth;

let stop: () => void;

beforeEach(() => {
  stop?.();
  window.history.replaceState(null, "");
  const root = createRootPane();
  useUiStore.setState({ mode: "normal", panes: [root], activePaneId: root.id });
  stop = startTouchHistory();
});

describe("touch history", () => {
  it("adds one entry per pane and closes the top one on back", async () => {
    state().pushPane(createListPane("l", "g"));
    await vi.waitFor(() => expect(depth()).toBe(1));
    state().pushPane(createDetailPane("d", "a"));
    await vi.waitFor(() => expect(depth()).toBe(2));

    window.history.back();
    await vi.waitFor(() => expect(state().panes).toHaveLength(2));
    expect(depth()).toBe(1);
  });

  it("follows panes closed from the interface, however many at once", async () => {
    state().pushPane(createListPane("l", "g"));
    state().pushPane(createDetailPane("d", "a"));
    await vi.waitFor(() => expect(depth()).toBe(2));

    state().popPane();
    state().popPane();

    await vi.waitFor(() => expect(depth()).toBe(0));
    expect(state().panes).toHaveLength(1);
  });

  it("clears the marks on back before closing the pane", async () => {
    state().pushPane(createListPane("l", "g"));
    await vi.waitFor(() => expect(depth()).toBe(1));
    state().toggleMarked("l", "a");
    await vi.waitFor(() => expect(depth()).toBe(2));

    window.history.back();
    await vi.waitFor(() => expect(state().panes[1]).toMatchObject({ markedGuids: new Set() }));
    expect(state().panes).toHaveLength(2);
    expect(depth()).toBe(1);
  });

  it("clears what was typed in the prompt when coming back to the list", async () => {
    state().setPrompt("rent");
    state().pushPane(createDetailPane("d", "a"));
    await vi.waitFor(() => expect(depth()).toBe(1));

    window.history.back();
    await vi.waitFor(() => expect(state().panes).toHaveLength(1));
    expect(state().panes[0]).toMatchObject({ prompt: "", filter: {} });
  });
});
