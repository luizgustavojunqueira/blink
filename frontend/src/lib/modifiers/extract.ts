export function extractDelimited(
  raw: string,
  delimiter: string,
  validSet?: string[],
): { values: string[]; invalid: string[]; remaining: string } {
  const regex = new RegExp(`(?<!\\S)\\${delimiter}(\\S+)`, "g");
  const found = [...raw.matchAll(regex)].map((m) => m[1].toLowerCase());

  const accepted = (v: string) => validSet === undefined || validSet.includes(v);

  const remaining = raw.replace(regex, "").replace(/\s+/g, " ").trim();

  return {
    values: found.filter(accepted),
    invalid: found.filter((v) => !accepted(v)),
    remaining,
  };
}

export function extractRest(
  raw: string,
  delimiter: string,
): { values: string[]; invalid: string[]; remaining: string } {
  const match = new RegExp(`(?<!\\S)\\${delimiter}`).exec(raw);
  if (!match) return { values: [], invalid: [], remaining: raw };
  const index = match.index;

  const value = raw.slice(index + delimiter.length).trim();

  return {
    values: value ? [value] : [],
    invalid: [],
    remaining: raw.slice(0, index).trim(),
  };
}
