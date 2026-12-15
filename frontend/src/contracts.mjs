import { parse } from "./request.mjs";
const own = (o, k) => Object.hasOwn(o, k);
const kind = (v) =>
  v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
const active = (rows) =>
  Array.isArray(rows) ? rows.filter((r) => r && !r.disabled) : [];
const unresolved = (s) => /\{\{[^{}]+\}\}/.test(String(s));
const jsonMime = (s) => /[/+]json$/i.test(s);
const token = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const types = [
  "number",
  "integer",
  "boolean",
  "string",
  "object",
  "array",
  "null",
];
const allowed = [
  "type",
  "required",
  "min",
  "max",
  "enum",
  "nullable",
  "equals",
  "contains",
];
export function rulesFrom(text) {
  const rules = JSON.parse(text);
  if (kind(rules) !== "object") throw Error("Use a JSON object for the rules.");
  for (const [section, entries] of Object.entries(rules)) {
    if (section === "status") {
      if (!Number.isInteger(entries) || entries < 100 || entries > 599)
        throw Error("Expected an HTTP status from 100 to 599.");
      continue;
    }
    if (
      ![
        "request",
        "response",
        "requestHeaders",
        "responseHeaders",
        "query",
      ].includes(section) ||
      kind(entries) !== "object"
    )
      throw Error("Unknown or invalid rule section.");
    for (const [name, r] of Object.entries(entries)) {
      if (section.endsWith("Headers")) {
        if (
          !token.test(name) ||
          !(r === true || (typeof r === "string" && r.length))
        )
          throw Error(
            "Header rules need a valid name and either true or an expected string.",
          );
      } else if (
        !name.startsWith("$") ||
        kind(r) !== "object" ||
        !types.includes(r.type) ||
        Object.keys(r).some((k) => !allowed.includes(k)) ||
        ["required", "nullable"].some(
          (k) => own(r, k) && typeof r[k] !== "boolean",
        ) ||
        ["min", "max"].some(
          (k) =>
            own(r, k) &&
            (!Number.isFinite(r[k]) ||
              !["string", "number", "integer", "array"].includes(r.type)),
        ) ||
        r.min > r.max ||
        (own(r, "contains") &&
          (r.type !== "string" ||
            typeof r.contains !== "string" ||
            !r.contains.length)) ||
        (own(r, "equals") &&
          (r.equals === undefined ||
            (r.type === "integer"
              ? !Number.isInteger(r.equals)
              : kind(r.equals) !== r.type))) ||
        (own(r, "enum") && (!Array.isArray(r.enum) || !r.enum.length))
      )
        throw Error("Invalid field rule for " + name);
    }
  }
  return rules;
}
function issue(v, r) {
  if (v === undefined)
    return r.required === false ? "" : "Missing required field";
  if (v === null && r.nullable) return "";
  if (r.type === "integer" ? !Number.isInteger(v) : kind(v) !== r.type)
    return "Expected " + r.type + ", received " + kind(v);
  if (r.enum && !r.enum.includes(v)) return "Outside allowed values";
  if (own(r, "equals") && JSON.stringify(v) !== JSON.stringify(r.equals))
    return "Value differs";
  if (own(r, "contains") && !v.includes(r.contains))
    return "Required text absent";
  const n = typeof v === "number" ? v : v?.length;
  if (n < r.min) return "Below minimum " + r.min;
  if (n > r.max) return "Above maximum " + r.max;
  return "";
}
function variations(rule) {
  const values = [
    ["Missing", undefined],
    ["Null", null],
    ["Empty string", ""],
  ];
  if (["number", "integer"].includes(rule.type)) {
    values.push(
      ["Alphabetic string", "abc"],
      ["Numeric string", "123"],
      ["Special characters", "@#!"],
      ["Boolean", true],
    );
    if (rule.type === "integer") values.push(["Fraction", 1.5]);
    if (rule.min !== undefined) values.push(["Below minimum", rule.min - 1]);
    if (rule.max !== undefined) values.push(["Above maximum", rule.max + 1]);
  } else values.push(["Wrong type", rule.type === "boolean" ? "true" : 42]);
  return values.flatMap(([label, value]) => {
    const reason = issue(value, rule);
    return reason
      ? [
          {
            label,
            value: value === undefined ? "(omitted)" : JSON.stringify(value),
            reason,
          },
        ]
      : [];
  });
}
export function inspect(entry, rules = {}) {
  const checks = [],
    negative = [],
    fields = { request: {}, response: {}, query: {} };
  let limited = false;
  function add(scope, path, result, detail) {
    if (checks.length >= 1500) {
      limited = true;
      return;
    }
    checks.push({ scope, path, result, detail });
  }
  function headers(scope, list, expected = {}) {
    const seen = new Map();
    for (const row of active(list)) {
      const k = String(row.key ?? "")
          .trim()
          .toLowerCase(),
        v = String(row.value ?? "");
      const bad = !token.test(k) || /[\r\n]/.test(v) || !v.trim();
      const duplicate = seen.has(k) && k !== "set-cookie";
      add(
        scope,
        token.test(k) ? k : "(invalid name)",
        bad ? "Fail" : duplicate || unresolved(v) ? "Review" : "Pass",
        bad
          ? "Invalid name, empty value or line break"
          : duplicate
            ? "Repeated header"
            : unresolved(v)
              ? "Contains unresolved variable"
              : "Valid header syntax",
      );
      seen.set(k, v.trim());
    }
    for (const [key, v] of Object.entries(expected)) {
      const actual = seen.get(key.toLowerCase());
      const ok = !!actual && (v === true || actual === v);
      add(
        scope,
        key,
        unresolved(actual) ? "Review" : ok ? "Pass" : "Fail",
        !actual
          ? "Required header missing"
          : v === true
            ? "Required header present"
            : ok
              ? "Value matched"
              : "Value differs",
      );
    }
    const mime = seen.get("content-type")?.split(";")[0].trim() || "";
    if (
      mime &&
      !unresolved(mime) &&
      !(
        mime.split("/").length === 2 &&
        mime.split("/").every((s) => token.test(s))
      )
    )
      add(scope, "content-type", "Fail", "Malformed media type");
    return mime;
  }
  function validate(scope, value, infer = false) {
    const declared = rules[scope] || {},
      visited = new Set();
    function visit(v, path, depth) {
      if (depth > 35 || checks.length >= 1500) {
        limited = true;
        return;
      }
      visited.add(path);
      const t = kind(v),
        explicit = own(declared, path),
        rule = explicit ? declared[path] : { type: t };
      const variable = typeof v === "string" && unresolved(v);
      const error = explicit ? issue(v, rule) : "";
      add(
        scope,
        path,
        variable ? "Review" : error ? "Fail" : explicit ? "Pass" : "Observed",
        variable
          ? "Unresolved variable"
          : error || t + (explicit ? " · rule matched" : " · inferred"),
      );
      fields[scope][path] = rule;
      if (
        infer &&
        !variable &&
        !["object", "array", "null"].includes(rule.type) &&
        negative.length < 500
      ) {
        for (const test of variations(rule))
          negative.push({
            path,
            ...test,
            source: explicit ? "Declared" : "Inferred",
          });
      }
      if (t === "array" || t === "object") {
        for (const [key, x] of Object.entries(v)) {
          if (checks.length >= 1500) {
            limited = true;
            break;
          }
          const suffix =
            t === "array"
              ? "[" + key + "]"
              : /^[\w-]+$/.test(key)
                ? "." + key
                : "[" + JSON.stringify(key) + "]";
          visit(x, path + suffix, depth + 1);
        }
      }
    }
    if (value !== undefined) visit(value, "$", 0);
    for (const [path, r] of Object.entries(declared))
      if (!visited.has(path))
        add(
          scope,
          path,
          r.required === false ? "Observed" : "Fail",
          r.required === false
            ? "Optional field absent"
            : "Missing required field",
        );
  }
  function body(scope, payload, mime, mode = "raw") {
    const request = scope === "request";
    if (payload === undefined || payload === "" || payload === null) {
      if (request && ["POST", "PUT", "PATCH"].includes(entry.method))
        add(scope, "Body", "Review", "No request body");
      validate(scope, undefined);
      return;
    }
    if (!mime) add(scope, "Content-Type", "Review", "Missing media type");
    if (["formdata", "urlencoded"].includes(mode)) {
      const expected =
        mode === "formdata"
          ? "multipart/form-data"
          : "application/x-www-form-urlencoded";
      if (mime && mime.toLowerCase() !== expected)
        add(scope, "Content-Type", "Fail", "Expected " + expected);
      const pairs = active(payload);
      for (const row of pairs)
        if (!row.key || (row.type === "file" && !row.src))
          add(scope, "Form", "Review", "Missing field name or file reference");
      validate(
        scope,
        Object.fromEntries(
          pairs.map((r) => [r.key, r.type === "file" ? "[file]" : r.value]),
        ),
        false,
      );
      return;
    }
    if (mode !== "raw") {
      add(scope, "Body", "Review", "Unsupported body mode");
      return;
    }
    const s = String(payload).trim();
    if (jsonMime(mime) || /^[\[{]/.test(s)) {
      let parsed;
      try {
        parsed = JSON.parse(s);
      } catch {
        add(
          scope,
          "Body",
          unresolved(s) ? "Review" : "Fail",
          unresolved(s)
            ? "Resolve variables before JSON validation"
            : "Invalid JSON syntax",
        );
        return;
      }
      if (mime && !jsonMime(mime))
        add(
          scope,
          "Content-Type",
          "Review",
          "JSON body with non-JSON media type",
        );
      validate(scope, parsed, request);
    } else if (mime.toLowerCase() === "application/x-www-form-urlencoded") {
      validate(scope, Object.fromEntries(new URLSearchParams(s)));
    } else validate(scope, String(payload), request);
  }
  const method = entry.method;
  add(
    "request",
    "Method",
    /^(GET|POST|PUT|HEAD|PATCH|OPTIONS|DELETE)$/.test(method)
      ? "Pass"
      : "Review",
    method || "Missing method",
  );
  let query = {};
  try {
    const url = new URL(entry.url);
    if (!["https:", "http:"].includes(url.protocol)) throw Error();
    query = Object.fromEntries(url.searchParams);
    add(
      "request",
      "URL",
      unresolved(entry.url) ? "Review" : "Pass",
      unresolved(entry.url) ? "Unresolved variables" : "HTTP URL parsed",
    );
  } catch {
    add(
      "request",
      "URL",
      unresolved(entry.url) ? "Review" : "Fail",
      unresolved(entry.url) ? "Unresolved variable" : "Invalid HTTP URL",
    );
  }
  if (entry.query)
    query = Object.fromEntries(
      active(entry.query).map((r) => [r.key, r.value ?? ""]),
    );
  if (Object.keys(query).length || rules.query) validate("query", query);
  const mime = headers("requestHeaders", entry.headers, rules.requestHeaders);
  if (["GET", "HEAD"].includes(method) && entry.body?.mode)
    add("request", "Body", "Review", "Body on GET or HEAD");
  body("request", entry.body?.[entry.body?.mode], mime, entry.body?.mode);
  const response = entry.response;
  if (!response)
    add("response", "Response", "Pending", "No saved or captured response");
  else {
    const valid =
      Number.isInteger(response.code) &&
      response.code >= 100 &&
      response.code <= 599;
    add(
      "response",
      "HTTP status",
      !valid || (rules.status && response.code !== rules.status)
        ? "Fail"
        : rules.status
          ? "Pass"
          : "Observed",
      valid
        ? "HTTP " +
            response.code +
            (rules.status ? " · expected " + rules.status : "")
        : "Invalid or missing status",
    );
    const content = headers(
      "responseHeaders",
      response.header,
      rules.responseHeaders,
    );
    if ([204, 304].includes(response.code) && response.body)
      add("response", "Body", "Fail", "Expected no body");
    body("response", response.body, content);
  }
  if (limited || negative.length >= 500)
    add(
      "limits",
      "Large input",
      "Review",
      "Some checks or negative cases were truncated",
    );
  if (limited && checks.length === 1500)
    checks.push({
      scope: "limits",
      path: "Large input",
      result: "Review",
      detail: "Checks truncated",
    });
  return { checks, negative, fields };
}
export function curlEntry(raw) {
  return { name: "Imported cURL", ...parse(raw, undefined, { headers: [] }) };
}
function headerRows(h) {
  if (h == null) return [];
  if (typeof h === "string")
    return h
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const i = line.indexOf(":");
        return i < 1
          ? { key: "", value: "" }
          : { key: line.slice(0, i), value: line.slice(i + 1).trim() };
      });
  if (
    !Array.isArray(h) ||
    h.some(
      (x) =>
        !x ||
        typeof x.key !== "string" ||
        (x.value != null && typeof x.value !== "string"),
    )
  )
    throw Error("Malformed Postman headers. Expected name and value pairs.");
  return h;
}
export function collection(doc) {
  if (!Array.isArray(doc?.item))
    throw Error("Select a Postman v2 collection with an item array.");
  const entries = [];
  let bytes = 0;
  function walk(items, path) {
    if (path.length > 32) throw Error("Too many nested folders.");
    for (const item of items) {
      if (
        !item ||
        typeof item !== "object" ||
        (!item.request && !Array.isArray(item.item))
      )
        throw Error("A collection item is missing its request or folder.");
      const name = [...path, item?.name || "Unnamed"].join(" / ");
      if (Array.isArray(item?.item)) {
        walk(item.item, [...path, item.name || "Folder"]);
        continue;
      }
      const r =
        typeof item?.request === "string"
          ? { url: item.request, method: "GET" }
          : item?.request || {};
      const u = r.url;
      if (u?.query && !Array.isArray(u.query))
        throw Error("Invalid query parameter list.");
      if (r.body?.mode === "raw" && typeof r.body.raw !== "string")
        throw Error("Raw bodies must be strings.");
      if (item.response != null && !Array.isArray(item.response))
        throw Error("Expected an array of saved responses.");
      const requestHeaders = headerRows(r.header);
      const url =
        typeof u === "string"
          ? u
          : u?.raw ||
            (u?.protocol || "https") +
              "://" +
              [u?.host].flat().join(".") +
              "/" +
              [u?.path].flat().join("/");
      const responses =
        Array.isArray(item?.response) && item.response.length
          ? item.response
          : [undefined];
      for (const response of responses) {
        bytes += JSON.stringify(r).length;
        if (bytes > 20000000)
          throw Error("Split this collection into smaller groups of examples.");
        if (entries.length >= 1000)
          throw Error("Maximum 1,000 request and response pairs per import.");
        if (
          response &&
          response.body != null &&
          typeof response.body !== "string"
        )
          throw Error("Expected the saved response body as text.");
        entries.push({
          name:
            name +
            (response
              ? " · " + (response.name || response.code || "Example")
              : ""),
          method: String(r.method || "").toUpperCase(),
          url,
          query: u?.query,
          headers: requestHeaders,
          body: r.body,
          response: response
            ? {
                code: response.code,
                header: headerRows(response.header),
                body: response.body,
              }
            : undefined,
        });
      }
    }
  }
  walk(doc.item, []);
  if (!entries.length) throw Error("No requests in this collection.");
  return entries;
}

export function toDraft(entry) {
  if (
    !["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].includes(
      entry.method,
    )
  )
    throw Error("This HTTP method is unavailable in the request builder.");
  if (unresolved(entry.url) || unresolved(JSON.stringify(entry.body || {})))
    throw Error("Resolve request variables before opening the builder.");
  const url = new URL(entry.url);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    [...url.searchParams.keys()].some((k) =>
      /token|secret|key|password|signature|auth/i.test(k),
    )
  )
    throw Error("Choose an HTTPS URL without credentials.");
  const mode = entry.body?.mode;
  if (mode && !["raw", "formdata", "urlencoded"].includes(mode))
    throw Error("This body mode is only available for inspection.");
  if (!["POST", "PUT", "PATCH"].includes(entry.method) && mode)
    throw Error("This request body cannot be opened with the selected method.");
  const fields = active(entry.body?.[mode]);
  const file = fields.filter(
    (r) => r.type === "file" || String(r.value).startsWith("@"),
  );
  if (file.length > 1) throw Error("The builder accepts one file at a time.");
  let mime = active(entry.headers)
    .find((r) => String(r.key).toLowerCase() === "content-type")
    ?.value?.split(";")[0]
    ?.trim()
    ?.toLowerCase();
  if (mode === "formdata") mime = "multipart/form-data";
  if (mode === "urlencoded") mime = "application/x-www-form-urlencoded";
  mime ||= "application/json";
  const payload =
    mode === "raw"
      ? entry.body.raw
      : new URLSearchParams(
          fields
            .filter((x) => !file.includes(x))
            .map((r) => [r.key, r.value ?? ""]),
        ).toString();
  return {
    method: entry.method,
    url: url.href,
    payload,
    mime,
    requiresFile: file.length > 0,
    fileKey: file[0]?.key || "file",
  };
}
