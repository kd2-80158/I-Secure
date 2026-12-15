import { compare } from "./studio.mjs";
export const localEngine =
  typeof document !== "undefined" &&
  document.querySelector('meta[name="engine"]')?.content === "java";
export async function validate(expected, actual, exact) {
  if (!localEngine) return compare(expected, actual, exact);
  const res = await fetch("/api/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expected, actual, exact }),
  });
  if (!res.ok)
    throw Error("Local contract check failed (HTTP " + res.status + ").");
  return (await res.json()).issues;
}
export function summary(rows) {
  const received = rows.filter((x) => x.code !== null);
  const times = received.map((r) => r.ms).sort((a, b) => a - b);
  const n = times.length;
  return {
    received: n,
    errors: rows.length - n,
    passed: received.filter((r) => r.checks.every((c) => c[1])).length,
    average: n ? Math.round(times.reduce((a, b) => a + b, 0) / n) : null,
    p95: n ? times[Math.ceil(0.95 * n) - 1] : null,
    sla: n
      ? Math.round((100 * received.filter((x) => x.ms <= x.sla).length) / n)
      : null,
  };
}
