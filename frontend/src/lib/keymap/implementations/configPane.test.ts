import { describe, expect, it, vi } from "vitest";
import { configPaneBindings } from "./configPane";
import type { AppContext } from "../../types";
import type { Pane } from "../../pane/types";

const rows = Array.from({ length: 12 }, (_, i) => ({ id: `row${i}` }));

function run(id: string, selectedRow: string | null) {
  const selectRow = vi.fn();
  const app = { ui: { selectRow }, config: { rows: () => rows } } as unknown as AppContext;
  const pane = { id: "settings", type: "settings", selectedRow } as unknown as Pane;
  configPaneBindings.find((b) => b.id === id)!.run({ app, pane } as never);
  return selectRow.mock.calls[0]?.[1];
}

describe("settings pane paging", () => {
  it("starts page down at the first row and page up at the last when nothing is selected", () => {
    expect(run("config:pagedown", null)).toBe("row0");
    expect(run("config:pageup", null)).toBe("row11");
  });

  it("pages by five and stops at the ends", () => {
    expect(run("config:pagedown", "row2")).toBe("row7");
    expect(run("config:pagedown", "row9")).toBe("row11");
    expect(run("config:pageup", "row3")).toBe("row0");
  });
});
