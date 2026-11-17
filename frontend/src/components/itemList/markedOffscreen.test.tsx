import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRootPane } from "../../lib/pane/factories";
import { useUiStore } from "../../stores/ui";
import { CHUNK_ROWS } from "./chunks";
import MarkedOffscreen from "./markedOffscreen";

const ROW = 10;
const VIEW = 100;
let scrollTop = 0;

const rect = (el: Element, top: number, height: number) => {
  el.getBoundingClientRect = () => {
    const y = top - scrollTop;
    return { top: y, bottom: y + height, left: 0, right: 0, width: 0, height, x: 0, y, toJSON: () => ({}) } as DOMRect;
  };
};

function buildList(total: number, mountedChunks: number[]) {
  const container = document.createElement("div");
  rect(container, 0, VIEW);
  container.getBoundingClientRect = () => ({ top: 0, bottom: VIEW }) as DOMRect;
  const list = document.createElement("ul");
  container.appendChild(list);

  const guids = Array.from({ length: total }, (_, i) => `r${i}`);
  for (let c = 0; c * CHUNK_ROWS < total; c++) {
    const chunk = document.createElement("ul");
    const rows = Math.min(CHUNK_ROWS, total - c * CHUNK_ROWS);
    rect(chunk, c * CHUNK_ROWS * ROW, rows * ROW);
    if (mountedChunks.includes(c)) {
      for (let r = 0; r < rows; r++) {
        const li = document.createElement("li");
        const i = c * CHUNK_ROWS + r;
        li.dataset.itemGuid = guids[i];
        rect(li, i * ROW, ROW);
        chunk.appendChild(li);
      }
    }
    list.appendChild(chunk);
  }
  document.body.appendChild(container);
  return { container, list, guids };
}

function setup(total: number, marked: number[], mountedChunks = [0, 1, 2]) {
  const { container, list, guids } = buildList(total, mountedChunks);
  const root = { ...createRootPane(), renderedGuids: guids, markedGuids: new Set(marked.map((i) => guids[i])) };
  useUiStore.setState({ panes: [root], activePaneId: root.id });
  render(<MarkedOffscreen paneId={root.id} listRef={{ current: list }} />);
  return container;
}

const scrollTo = (container: HTMLElement, top: number) =>
  act(() => {
    scrollTop = top;
    fireEvent.scroll(container);
  });

beforeEach(() => {
  scrollTop = 0;
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("MarkedOffscreen", () => {
  it("shows nothing when every marked row is on screen", () => {
    setup(30, [1, 5]);
    expect(screen.queryByText(/[↑↓]/)).toBeNull();
  });

  it("counts marked rows above and below the view and follows the scroll", () => {
    const container = setup(30, [2, 15, 25]);
    expect(screen.getByText("↓2")).toBeTruthy();

    scrollTo(container, 100);
    expect(screen.getByText("↑1 ↓1")).toBeTruthy();

    scrollTo(container, 200);
    expect(screen.getByText("↑2")).toBeTruthy();
  });

  it("counts marked rows in chunks that are not mounted yet", () => {
    const container = setup(CHUNK_ROWS * 3, [3, CHUNK_ROWS + 5, CHUNK_ROWS * 2 + 7], [0]);
    expect(screen.getByText("↓2")).toBeTruthy();

    scrollTo(container, CHUNK_ROWS * ROW + 50);
    expect(screen.getByText("↑1 ↓2")).toBeTruthy();
  });
});
