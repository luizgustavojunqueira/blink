import type { GetItemResponse } from "../../types/backend";

export const CHUNK_ROWS = 100;
export const EAGER_CHUNKS = 4;
export const CHUNKS_PER_IDLE = 4;

export function nextChunks(total: number, around: number, mounted: ReadonlySet<number>, count: number) {
  const picked: number[] = [];
  for (let d = 0; picked.length < count && (around - d >= 0 || around + d < total); d++) {
    if (around + d < total && !mounted.has(around + d)) picked.push(around + d);
    if (d > 0 && around - d >= 0 && !mounted.has(around - d) && picked.length < count) picked.push(around - d);
  }
  return picked;
}

export const chunksOf = (items: GetItemResponse[], previous: GetItemResponse[][] | undefined) => {
  const chunks: GetItemResponse[][] = [];
  for (let start = 0, n = 0; start < items.length; start += CHUNK_ROWS, n++) {
    const rows = items.slice(start, start + CHUNK_ROWS);
    const old = previous?.[n];
    chunks.push(old && old.length === rows.length && old.every((item, i) => item === rows[i]) ? old : rows);
  }
  return chunks;
};
