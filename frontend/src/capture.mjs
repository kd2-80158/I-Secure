import { passiveReview } from "./testlab.mjs";
export function readHar(doc) {
  if (!Array.isArray(doc?.log?.entries))
    throw Error("Choose a HAR JSON file with log.entries.");
  if (doc.log.entries.length > 500)
    throw Error("Import at most 500 captured exchanges.");
  return doc.log.entries.map((entry, i) => {
    const request = entry?.request || {},
      response = entry?.response || {};
    let path = "";
    try {
      path = new URL(request.url).pathname;
    } catch {}
    const headers = Object.fromEntries(
      (response.headers || [])
        .filter((h) => h && typeof h.name === "string")
        .map((h) => [h.name, String(h.value ?? "")]),
    );
    const status = Number(response.status) || 0;
    const body =
      typeof response.content?.text === "string"
        ? response.content.text.slice(0, 10000)
        : "";
    return {
      name: `Exchange ${i + 1}`,
      method: request.method || "—",
      path,
      status,
      duration: Math.max(0, Math.round(Number(entry.time) || 0)),
      checks: passiveReview({ status, headers, body, path }),
    };
  });
}
