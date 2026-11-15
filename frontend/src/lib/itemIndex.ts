import type { QueryClient } from "@tanstack/react-query";
import type { GetItemResponse } from "../types/backend";

const indexes = new WeakMap<readonly GetItemResponse[], Map<string, GetItemResponse>>();

const indexOf = (list: readonly GetItemResponse[]) => {
  let index = indexes.get(list);
  if (!index) {
    index = new Map(list.map((item) => [item.guid, item]));
    indexes.set(list, index);
  }
  return index;
};

export function findCachedItem(client: QueryClient, guid: string): GetItemResponse | undefined {
  if (guid === "") return undefined;
  for (const [, list] of client.getQueriesData<GetItemResponse[]>({ queryKey: ["items"] })) {
    const hit = list && indexOf(list).get(guid);
    if (hit) return hit;
  }
}

export function findCachedItems(client: QueryClient, guids: string[]): GetItemResponse[] {
  const lists = client
    .getQueriesData<GetItemResponse[]>({ queryKey: ["items"] })
    .flatMap(([, list]) => (list ? [indexOf(list)] : []));
  const found: GetItemResponse[] = [];
  for (const guid of new Set(guids)) {
    for (const index of lists) {
      const hit = index.get(guid);
      if (hit) {
        found.push(hit);
        break;
      }
    }
  }
  return found;
}
