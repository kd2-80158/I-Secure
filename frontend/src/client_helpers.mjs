export function queryRows(raw) {
  try {
    return [...new URL(raw).searchParams].map(([key, value]) => ({
      key,
      value,
    }));
  } catch {
    return [];
  }
}
export function editQuery(raw, index, patch) {
  const url = new URL(raw);
  const rows = queryRows(raw);
  if (index === rows.length) rows.push({ key: "", value: "" });
  else if (patch === null) rows.splice(index, 1);
  else rows[index] = { ...rows[index], ...patch };
  url.search = "";
  for (const row of rows)
    if (row.key) url.searchParams.append(row.key, row.value);
  return url.href;
}
export function requestHeaders(rows, mime, hasBody) {
  const result = { Accept: "application/json" };
  for (const row of rows || []) {
    if (!row || row.enabled === false || !row.key?.trim()) continue;
    const key = row.key.trim();
    if (
      !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key) ||
      /[\r\n]/.test(row.value || "")
    )
      throw Error("Invalid request header name or value.");
    result[key] = row.value ?? "";
  }
  if (
    hasBody &&
    mime !== "multipart/form-data" &&
    !Object.keys(result).some((k) => k.toLowerCase() === "content-type")
  )
    result["Content-Type"] = mime;
  return result;
}
