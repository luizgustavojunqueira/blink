import type { QueryClient } from "@tanstack/react-query";
import type { GetItemRequest, GetItemResponse } from "../types/backend";

export function invalidateLists(
  client: QueryClient,
  { guids = [], parents = [] }: { guids?: Iterable<string>; parents?: Iterable<string | null | undefined> },
) {
  const touched = new Set(guids);
  const parentIds = new Set([...parents].map((p) => p ?? ""));

  for (const query of client.getQueryCache().findAll({ queryKey: ["items"] })) {
    const filter = (query.queryKey[1] ?? {}) as GetItemRequest;
    const list = query.state.data as GetItemResponse[] | undefined;
    const affected =
      filter.recursive ||
      parentIds.has(filter.parent_id ?? "") ||
      (touched.size > 0 && (list?.some((item) => touched.has(item.guid)) ?? false));
    if (affected) void client.invalidateQueries({ queryKey: query.queryKey, exact: true });
  }
}

export function invalidateHistory(client: QueryClient, guids: Iterable<string>) {
  const wanted = new Set(guids);
  if (wanted.size === 0) return;
  void client.invalidateQueries({
    queryKey: ["history"],
    predicate: (query) => wanted.has(query.queryKey[1] as string),
  });
}
