const template = Symbol("original request");
const sensitive =
  /token|secret|password|passwd|passphrase|api[-_ ]?key|authorization|credential|cookie|signature|private[-_ ]?key|access[-_ ]?key|session[-_ ]?id|^key$|^auth$|^otp$/i;
export function restricted(row) {
  return (
    /secret|sensitive/i.test(row.type) ||
    sensitive.test(row.key.trim()) ||
    /^(Bearer |Basic |-----BEGIN )/i.test(String(row.value).trim())
  );
}
export function readEnvironment(doc) {
  if (
    !Array.isArray(doc?.values) ||
    (doc._postman_variable_scope &&
      doc._postman_variable_scope !== "environment")
  )
    throw Error("Choose a Postman environment JSON file with a values array.");
  const values = new Map(),
    rows = [];
  for (const row of doc.values) {
    if (!row || typeof row.key !== "string")
      throw Error("Each variable needs a text key.");
    const k = row.key.trim();
    const blocked = restricted(row);
    rows.push({
      key: k,
      value:
        blocked || !["number", "boolean", "string"].includes(typeof row.value)
          ? ""
          : String(row.value),
      enabled: row.enabled !== false && row.disabled !== true,
      type: blocked ? "secret" : "default",
    });
    if (!k || row.enabled === false || row.disabled === true) continue;
    if (
      blocked ||
      row.value == null ||
      !["string", "number", "boolean"].includes(typeof row.value) ||
      !String(row.value).trim()
    ) {
      values.delete(k);
      continue;
    }
    values.set(k, String(row.value));
  }
  return {
    name: String(doc.name || "Postman environment"),
    values,
    total: doc.values.length,
    rows,
  };
}
export function resolveRequests(rows, env) {
  let budget = 12000000;
  return rows.map((entry) => {
    const { url, query, headers, body } = entry[template] || entry;
    const missing = new Set(),
      used = new Set();
    function expand(s, stack = [], encode = false) {
      if (typeof s !== "string" || !s.includes("{{")) return s;
      return s.replace(/\{\{([^{}]+)\}\}/g, (match, raw) => {
        const key = raw.trim();
        if (
          !env?.values.has(key) ||
          stack.includes(key) ||
          stack.length >= 12
        ) {
          missing.add(key);
          return match;
        }
        const value = env.values.get(key);
        budget -= value.length + 1;
        if (budget < 0)
          throw Error(
            "Environment expansion is too large. Use a smaller collection.",
          );
        used.add(key);
        const result = expand(value, [...stack, key]);
        return encode && !result.includes("{{")
          ? encodeURIComponent(result)
          : result;
      });
    }
    function fields(list) {
      return Array.isArray(list)
        ? list.map((x) =>
            !x || x.disabled || x.type === "file" || sensitive.test(x.key)
              ? x
              : { ...x, value: expand(x.value) },
          )
        : list;
    }
    let resolvedBody = body;
    if (body?.mode === "raw") resolvedBody = { ...body, raw: expand(body.raw) };
    if (["formdata", "urlencoded"].includes(body?.mode))
      resolvedBody = { ...body, [body.mode]: fields(body[body.mode]) };
    const split = typeof url === "string" ? url.indexOf("?") : -1;
    let address =
      split < 0
        ? expand(url)
        : expand(url.slice(0, split + 1)) +
          url
            .slice(split + 1)
            .split("&")
            .map((pair) => {
              const eq = pair.indexOf("=");
              if (eq < 0) return expand(pair, [], true);
              const name = pair.slice(0, eq);
              return sensitive.test(name)
                ? pair
                : name + "=" + expand(pair.slice(eq + 1), [], true);
            })
            .join("&");
    const params = fields(query);
    if (
      params?.length &&
      typeof address === "string" &&
      !address.includes("?")
    ) {
      const pairs = params
        .filter((x) => x && !x.disabled && x.key)
        .map(
          (x) =>
            encodeURIComponent(x.key) +
            "=" +
            (String(x.value).includes("{{")
              ? x.value
              : encodeURIComponent(x.value ?? "")),
        );
      if (pairs.length) address = address.split("#")[0] + "?" + pairs.join("&");
    }
    return {
      ...entry,
      [template]: { url, query, headers, body },
      url: address,
      query: params,
      headers: fields(headers),
      body: resolvedBody,
      missing: [...missing],
      used: [...used],
    };
  });
}
