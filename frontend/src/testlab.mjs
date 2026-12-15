import { inspect, toDraft } from "./contracts.mjs";

const protectedName =
  /token|secret|password|signature|auth|key|cookie|credential/i;
export function prepare(entry) {
  const draft = toDraft(entry);
  if (draft.requiresFile)
    throw Error("This request needs a file. Open it in Request.");
  if (!["GET", "POST"].includes(draft.method))
    throw Error("Only GET and POST run in this browser.");
  if (entry.headers?.some((h) => !h.disabled && protectedName.test(h.key)))
    throw Error(
      "This request has a credential header. Remove it before a browser run.",
    );
  if (draft.payload && draft.mime === "application/json")
    JSON.parse(draft.payload);
  const headers = { Accept: "application/json" };
  if (draft.method === "POST") headers["Content-Type"] = draft.mime;
  return {
    url: draft.url,
    method: draft.method,
    headers,
    body: draft.method === "POST" ? draft.payload : undefined,
  };
}
export function responseChecks(entry, response, duration, budget) {
  const captured = {
    ...entry,
    response: {
      code: response.status,
      header: Object.entries(response.headers).map(([key, value]) => ({
        key,
        value,
      })),
      body: response.body,
    },
  };
  const checks = inspect(captured, entry.rules || {}).checks.filter(
    (x) =>
      x.scope.startsWith("response") &&
      ["Pass", "Fail", "Review"].includes(x.result),
  );
  if (!entry.rules?.status)
    checks.push({
      scope: "response",
      path: "HTTP status",
      result: response.status >= 200 && response.status < 400 ? "Pass" : "Fail",
      detail: `HTTP ${response.status} (default 2xx/3xx)`,
    });
  checks.push({
    scope: "response",
    path: "Duration",
    result: duration <= budget ? "Pass" : "Fail",
    detail: `${duration} ms, budget ${budget} ms`,
  });
  return checks;
}
export async function execute(
  entry,
  {
    signal,
    budget = 1500,
    request = fetch,
    clock = () => performance.now(),
  } = {},
) {
  const prepared = prepare(entry),
    start = clock();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    const res = await request(prepared.url, {
      method: prepared.method,
      headers: prepared.headers,
      body: prepared.body,
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: controller.signal,
    });
    const body = (await res.text()).slice(0, 1000000);
    const duration = Math.max(0, Math.round(clock() - start));
    const headers = Object.fromEntries(res.headers.entries());
    return {
      name: entry.name,
      method: prepared.method,
      path: new URL(prepared.url).pathname,
      status: res.status,
      duration,
      headers,
      body,
      checks: responseChecks(
        entry,
        { status: res.status, headers, body },
        duration,
        budget,
      ),
    };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
export function summarizeRuns(runs) {
  const durations = runs
    .filter((x) => x.status)
    .map((x) => x.duration)
    .sort((a, b) => a - b);
  const count = durations.length;
  return {
    attempts: runs.length,
    responses: count,
    failed: runs.filter(
      (x) => x.error || x.checks?.some((c) => c.result === "Fail"),
    ).length,
    min: count ? durations[0] : null,
    median: count ? durations[Math.ceil(count / 2) - 1] : null,
    p95: count ? durations[Math.ceil(count * 0.95) - 1] : null,
    max: count ? durations[count - 1] : null,
  };
}
export function passiveReview({ status, headers = {}, body = "", path = "" }) {
  const h = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]),
  );
  const checks = [];
  const add = (name, state, detail) => checks.push({ name, state, detail });
  add(
    "Content type",
    h["content-type"] ? "Present" : "Review",
    h["content-type"] || "Missing Content-Type",
  );
  add(
    "Cache policy",
    h["cache-control"] ? "Present" : "Review",
    h["cache-control"] || "Review caching for sensitive responses",
  );
  add(
    "Content sniffing",
    h["x-content-type-options"]?.toLowerCase() === "nosniff"
      ? "Present"
      : "Review",
    h["x-content-type-options"] || "No X-Content-Type-Options",
  );
  const origin = h["access-control-allow-origin"];
  if (origin === "*" && h["access-control-allow-credentials"] === "true")
    add(
      "CORS configuration",
      "Review",
      "Wildcard origin with credentials in captured headers",
    );
  else add("CORS configuration", "Info", origin || "No CORS header observed");
  if (h["set-cookie"])
    add(
      "Cookie attributes",
      /;\s*secure\b/i.test(h["set-cookie"]) &&
        /;\s*httponly\b/i.test(h["set-cookie"])
        ? "Present"
        : "Review",
      "Review Secure, HttpOnly and SameSite for each cookie",
    );
  if (status >= 500) add("Server error", "Review", `HTTP ${status}`);
  if (
    /(?:stack trace|exception in thread|traceback \(most recent call last\))/i.test(
      body.slice(0, 10000),
    )
  )
    add("Error detail", "Review", "Response appears to expose a server trace");
  return checks;
}
