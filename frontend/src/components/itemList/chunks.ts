import type { GetItemResponse } from "../../types/backend";

export const CHUNK_ROWS = 100;

export const chunksOf = (items: GetItemResponse[], previous: GetItemResponse[][] | undefined) => {
  const chunks: GetItemResponse[][] = [];
  for (let start = 0, n = 0; start < items.length; start += CHUNK_ROWS, n++) {
    const rows = items.slice(start, start + CHUNK_ROWS);
    const old = previous?.[n];
    chunks.push(old && old.length === rows.length && old.every((item, i) => item === rows[i]) ? old : rows);
  }
  return chunks;
};
