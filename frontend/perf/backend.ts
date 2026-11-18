import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const BACKEND = resolve(import.meta.dir, "../../backend");
const RESULTS = resolve(import.meta.dir, "results");
const REGRESSION_FACTOR = 2;
const REGRESSION_MIN_MS = 0.5;

const { values: args } = parseArgs({
  options: {
    bench: { type: "string", default: "." },
    count: { type: "string", default: "3" },
    "save-baseline": { type: "boolean", default: false },
    "no-fail": { type: "boolean", default: false },
  },
});

type Result = { msPerOp: number; bytesPerOp: number; allocsPerOp: number };
type Report = { date: string; results: Record<string, Result> };

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const proc = Bun.spawn(
  ["go", "test", "-run", "^$", "-bench", args.bench, "-benchmem", "-count", args.count, "./internal/api/"],
  { cwd: BACKEND, stdout: "pipe", stderr: "inherit" },
);
const output = await new Response(proc.stdout).text();
if ((await proc.exited) !== 0) {
  console.error(output);
  process.exit(1);
}

const runs: Record<string, Result[]> = {};
for (const line of output.split("\n")) {
  const match = /^(Benchmark\S+?)(?:-\d+)?\s+\d+\s+([\d.]+) ns\/op\s+(\d+) B\/op\s+(\d+) allocs\/op/.exec(line);
  if (!match) continue;
  (runs[match[1]] ??= []).push({
    msPerOp: Number(match[2]) / 1e6,
    bytesPerOp: Number(match[3]),
    allocsPerOp: Number(match[4]),
  });
}

const results: Record<string, Result> = Object.fromEntries(
  Object.entries(runs).map(([name, all]) => [
    name,
    {
      msPerOp: Math.round(median(all.map((r) => r.msPerOp)) * 1000) / 1000,
      bytesPerOp: median(all.map((r) => r.bytesPerOp)),
      allocsPerOp: median(all.map((r) => r.allocsPerOp)),
    },
  ]),
);

const baselinePath = join(RESULTS, "backend-baseline.json");
const baseline: Report | undefined = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, "utf8")) : undefined;
const failures: string[] = [];

console.log(`\nBlink backend benchmarks · median of ${args.count} · ms/op [change vs baseline], ▲ = over ${REGRESSION_FACTOR}×\n`);
for (const [name, result] of Object.entries(results)) {
  const before = baseline?.results[name]?.msPerOp;
  const regressed =
    before !== undefined && result.msPerOp > before * REGRESSION_FACTOR && result.msPerOp - before >= REGRESSION_MIN_MS;
  if (regressed) failures.push(`${name}: ${result.msPerOp} ms, baseline ${before} ms`);
  const delta = before ? ` [${result.msPerOp >= before ? "+" : ""}${Math.round(((result.msPerOp - before) / before) * 100)}%${regressed ? "▲" : ""}]` : "";
  console.log(`${name.padEnd(56)}${`${result.msPerOp}${delta}`.padStart(24)}${`${result.allocsPerOp} allocs`.padStart(16)}`);
}

const report: Report = { date: new Date().toISOString(), results };
mkdirSync(RESULTS, { recursive: true });
writeFileSync(join(RESULTS, "backend-latest.json"), JSON.stringify(report, null, 2));
if (args["save-baseline"]) {
  writeFileSync(baselinePath, JSON.stringify(report, null, 2));
  console.log(`\nbaseline saved to ${baselinePath}`);
} else if (!baseline) {
  console.log(`\nno baseline to compare with; run again with --save-baseline to keep this one`);
}

if (failures.length > 0) {
  console.log(`\n${failures.length} regressed:\n  ${failures.join("\n  ")}`);
  if (!args["no-fail"]) process.exit(1);
} else if (baseline) {
  console.log("\nno regressions");
}
