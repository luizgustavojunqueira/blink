import { describe, expect, it } from "vitest";
import { en } from "./en";
import { pt } from "./pt";
import { getAllCommands } from "../commands/registry";
import { getAllModifiers } from "../modifiers/registry";
import { keyBindings } from "../keymap/registry";

const sources = import.meta.glob(["/src/**/*.{ts,tsx}", "!/src/**/*.test.{ts,tsx}", "!/src/test/**", "!/src/lib/i18n/**"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const code = Object.values(sources).join("\n");
const keys = Object.keys(en);
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const COMPOSED = /^(pane|hint|field|order|settings\.(auto|on|off)$|command\.(today|week|month)$|keymap\.(status|priority|bulk))\b/;

describe("dictionaries", () => {
  it("have the same keys", () => {
    expect(Object.keys(pt).filter((k) => !k.startsWith("api.")).sort()).toEqual([...keys].sort());
  });

  it("have the same placeholders", () => {
    const broken = Object.entries(en).filter(
      ([key, text]) => placeholders(text).join() !== placeholders(pt[key as keyof typeof en]).join(),
    );
    expect(broken).toEqual([]);
  });

  it("have no key the interface does not use", () => {
    expect(keys.filter((k) => !COMPOSED.test(k) && !code.includes(`"${k}"`))).toEqual([]);
  });

  it("cover every command, modifier and key binding", () => {
    const used = [
      ...getAllCommands().map((c) => c.description),
      ...getAllModifiers().flatMap((m) => [m.description, m.fieldLabel ?? m.description]),
      ...keyBindings.flatMap((b) => [b.description, `pane.${b.scope}`, `hint.${b.hint?.group ?? "misc"}`]),
    ];
    expect(used.filter((k) => !(k in en))).toEqual([]);
  });

  it("cover every option of the prompt helper", () => {
    const shown = getAllModifiers().flatMap((m) => m.getOptions?.("") ?? []).map((o) => o.description);
    expect(shown.filter((text) => /^[a-z]+\.\w+$/.test(text))).toEqual([]);
  });
});
