import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRootPane } from "../lib/pane/factories";
import { useUiStore } from "../stores/ui";
import { useLongPressMark } from "./useLongPress";

let touch = true;
vi.mock("../lib/touch", async (original) => ({
  ...(await original<typeof import("../lib/touch")>()),
  isTouch: () => touch,
}));

const onClick = vi.fn();

function Row() {
  const press = useLongPressMark("root");
  return (
    <ul {...press}>
      <li data-item-guid="a" onClick={onClick}>
        <span>pay rent</span>
      </li>
    </ul>
  );
}

const marked = () => {
  const pane = useUiStore.getState().panes[0];
  return pane.type === "list" ? [...pane.markedGuids] : [];
};

const row = () => screen.getByText("pay rent");
const down = (x = 0, y = 0) => fireEvent.pointerDown(row(), { isPrimary: true, clientX: x, clientY: y });

beforeEach(() => {
  vi.useFakeTimers();
  touch = true;
  onClick.mockReset();
  const root = { ...createRootPane(), renderedGuids: ["a"], selectedGuid: "a" };
  useUiStore.setState({ panes: [root], activePaneId: root.id, mode: "normal" });
  render(<Row />);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useLongPressMark", () => {
  it("marks the row after a long press and swallows the click that follows", () => {
    down();
    vi.advanceTimersByTime(450);
    expect(marked()).toEqual(["a"]);

    fireEvent.pointerUp(row());
    fireEvent.click(row());
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.click(row());
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not mark on a short tap", () => {
    down();
    vi.advanceTimersByTime(200);
    fireEvent.pointerUp(row());
    vi.advanceTimersByTime(500);
    fireEvent.click(row());
    expect(marked()).toEqual([]);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("gives up when the finger moves, so scrolling never marks", () => {
    down(0, 0);
    fireEvent.pointerMove(row(), { clientX: 0, clientY: 30 });
    vi.advanceTimersByTime(500);
    expect(marked()).toEqual([]);
  });

  it("does nothing with a mouse", () => {
    touch = false;
    down();
    vi.advanceTimersByTime(500);
    expect(marked()).toEqual([]);
  });
});
