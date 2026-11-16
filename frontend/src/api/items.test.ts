import { afterEach, describe, expect, it, vi } from "vitest";
import { getItems } from "./items";

const requested = () => new URL(vi.mocked(fetch).mock.calls[0][0] as string, "http://blink.test");

describe("getItems", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the filter as the query the backend parses, repeating list values", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("[]", { status: 200 })));

    await getItems({
      parent_id: "g1",
      recursive: true,
      title: "milk",
      status: ["TODO", "DONE"],
      tags: ["home", "bills"],
      order: ["-due", "title"],
      due_from: "2026-01-01",
    });

    const url = requested();
    expect(url.pathname).toBe("/api/items");
    expect(url.searchParams.get("parent_id")).toBe("g1");
    expect(url.searchParams.get("recursive")).toBe("true");
    expect(url.searchParams.get("title")).toBe("milk");
    expect(url.searchParams.getAll("status")).toEqual(["TODO", "DONE"]);
    expect(url.searchParams.getAll("tags")).toEqual(["home", "bills"]);
    expect(url.searchParams.getAll("order")).toEqual(["-due", "title"]);
    expect(url.searchParams.get("due_from")).toBe("2026-01-01");
  });

  it("leaves out fields that are not set, so the top level asks for no parent", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("[]", { status: 200 })));

    await getItems({ parent_id: undefined, title: undefined });

    expect(requested().search).toBe("");
  });
});
