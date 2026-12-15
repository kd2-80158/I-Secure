export function parseOpenApi(doc) {
  if (
    !doc ||
    typeof doc !== "object" ||
    !/^3\./.test(doc.openapi) ||
    !doc.paths ||
    typeof doc.paths !== "object" ||
    Array.isArray(doc.paths)
  )
    throw Error("Select an OpenAPI 3.x JSON document with paths.");
  return doc;
}
const methods = new Set([
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "options",
]);
function matchPath(pattern, path) {
  const parts = pattern.split("/"),
    actual = path.split("/");
  return (
    parts.length === actual.length &&
    parts.every((part, i) => /^\{[^{}]+\}$/.test(part) || part === actual[i])
  );
}
export function checkOpenApi(spec, entries) {
  const issues = [];
  let mapped = 0;
  for (const [path, item] of Object.entries(spec.paths)) {
    if (!path.startsWith("/"))
      issues.push({
        kind: "Description",
        path,
        detail: "Path must start with /",
      });
    for (const [method, operation] of Object.entries(item || {})) {
      if (!methods.has(method)) continue;
      if (!operation.responses || !Object.keys(operation.responses).length)
        issues.push({
          kind: "Description",
          path: `${method.toUpperCase()} ${path}`,
          detail: "No responses declared",
        });
      if (!operation.operationId)
        issues.push({
          kind: "Review",
          path: `${method.toUpperCase()} ${path}`,
          detail: "Operation has no operationId",
        });
    }
  }
  for (const e of entries) {
    let url;
    try {
      url = new URL(e.url);
    } catch {
      issues.push({
        kind: "Request",
        path: e.name,
        detail: "Resolve the URL to compare it",
      });
      continue;
    }
    const operationPath = Object.keys(spec.paths).find(
      (p) =>
        matchPath(p, url.pathname) && spec.paths[p]?.[e.method.toLowerCase()],
    );
    if (!operationPath) {
      issues.push({
        kind: "Request",
        path: e.name,
        detail: `${e.method} ${url.pathname} is absent from the description`,
      });
      continue;
    }
    mapped++;
    const op = spec.paths[operationPath][e.method.toLowerCase()];
    const required = [
      ...(spec.paths[operationPath].parameters || []),
      ...(op.parameters || []),
    ].filter((p) => p?.required && !p.$ref);
    for (const p of required) {
      if (p.in === "query" && !url.searchParams.has(p.name))
        issues.push({
          kind: "Parameter",
          path: e.name,
          detail: `Required query parameter ${p.name} is absent`,
        });
    }
    if (e.response) {
      const code = String(e.response.code),
        responses = op.responses || {};
      if (!responses[code] && !responses.default)
        issues.push({
          kind: "Response",
          path: e.name,
          detail: `HTTP ${code} is not declared`,
        });
    }
  }
  return { mapped, total: entries.length, issues: issues.slice(0, 500) };
}
