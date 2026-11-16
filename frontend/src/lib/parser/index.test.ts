import { describe, expect, it } from "vitest";
import { parse } from ".";
import { COMMAND_PREFIX } from "../commands/registry";

describe("parse()", () => {
  it("resolves to the filter command by default", () => {
    const result = parse("build blink");
    expect(result).toEqual({ id: "filter", rawArgs: "build blink" });
  });

  it("returns the filter command with empty rawArgs when input is empty", () => {
    const result = parse("");
    expect(result).toEqual({ id: "filter", rawArgs: "" });
  });

  it("resolves a registered command", () => {
    const result = parse(`${COMMAND_PREFIX}theme dark`);
    expect(result).toEqual({ id: "theme", rawArgs: "dark" });
  });

  it("resolves a registered command with no args", () => {
    const result = parse(`${COMMAND_PREFIX}theme`);
    expect(result).toEqual({ id: "theme", rawArgs: "" });
  });

  it("falls back to the filter command for an unknown command", () => {
    const raw = `${COMMAND_PREFIX}doesnotexist foo`;
    const result = parse(raw);
    expect(result).toEqual({ id: "filter", rawArgs: raw });
  });

  it("matches the command name whatever its case", () => {
    expect(parse(`${COMMAND_PREFIX}CREATE buy milk`)).toEqual({ id: "create", rawArgs: "buy milk" });
  });

  it("ignores whitespace around the input", () => {
    expect(parse(`   ${COMMAND_PREFIX}theme dark  `)).toEqual({ id: "theme", rawArgs: "dark" });
    expect(parse("   milk  ")).toEqual({ id: "filter", rawArgs: "milk" });
  });

  it("needs the whole name, so a prefix or a longer word is not a command", () => {
    expect(parse(`${COMMAND_PREFIX}them dark`).id).toBe("filter");
    expect(parse(`${COMMAND_PREFIX}themes dark`).id).toBe("filter");
  });

  it("ends the command name at a newline as well as a space", () => {
    expect(parse(`${COMMAND_PREFIX}create\nbuy milk`)).toEqual({ id: "create", rawArgs: "buy milk" });
  });

  it("keeps the spacing inside the arguments", () => {
    expect(parse(`${COMMAND_PREFIX}create buy  milk #home`).rawArgs).toBe("buy  milk #home");
  });
});
