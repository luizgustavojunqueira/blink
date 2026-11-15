const indexCache = new WeakMap<readonly string[], Map<string, number>>();

export function guidIndex(guids: readonly string[], guid: string): number {
  let index = indexCache.get(guids);
  if (!index) {
    index = new Map(guids.map((g, i) => [g, i]));
    indexCache.set(guids, index);
  }
  return index.get(guid) ?? -1;
}
