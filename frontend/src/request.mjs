export const sample = `curl -X POST 'https://api.example.com/v1/orders' \\
  -H 'Authorization: Bearer demo' \\
  -H 'Content-Type: application/json' \\
  -d '{"productId":"demo","quantity":2,"price":75,"currency":"USD","customerId":42,"region":"us"}'`;

function tokenize(raw) {
  const args = [];
  let quote = "",
    word = "",
    open = false;
  raw = raw.replace(/\\\r?\n/g, "");
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (!quote && /\s/.test(c)) {
      if (open) args.push(word);
      word = "";
      open = false;
      continue;
    }
    open = true;
    if (c === quote) {
      quote = "";
      continue;
    }
    if (!quote && ("'".includes(c) || c === '"')) {
      quote = c;
      continue;
    }
    if (
      c === "\\" &&
      quote !== "'" &&
      i + 1 < raw.length &&
      (!quote || /["\\$]/.test(raw[i + 1]))
    )
      word += raw[++i];
    else word += c;
  }
  if (quote) throw Error("Close the quoted argument.");
  if (open) args.push(word);
  return args;
}
export function parse(raw, draft, inspection) {
  const args = tokenize(raw.trim());
  if (args.shift() !== "curl") throw Error("Start the request with curl.");
  let url,
    method,
    json = false,
    form = false,
    get = false,
    auth = "None";
  const headers = new Map(),
    data = [];
  while (args.length) {
    let flag = args.shift();
    if (/^--[^=]+=/.test(flag)) {
      const i = flag.indexOf("=");
      args.unshift(flag.slice(i + 1));
      flag = flag.slice(0, i);
    }
    if (/^-[XHdFu].+/.test(flag)) {
      args.unshift(flag.slice(2));
      flag = flag.slice(0, 2);
    }
    const take = () => {
      if (!args.length) throw Error("An option needs a value.");
      return args.shift();
    };
    if (
      [
        "-s",
        "-S",
        "-sS",
        "-L",
        "--silent",
        "--location",
        "--compressed",
        "-k",
        "--insecure",
      ].includes(flag)
    )
      continue;
    if (flag === "-G" || flag === "--get") {
      get = true;
      continue;
    }
    if (["-X", "--request"].includes(flag)) {
      method = take().toUpperCase();
      continue;
    }
    if (["-u", "--user"].includes(flag)) {
      take();
      auth = "Basic";
      headers.set("authorization", "Basic [masked]");
      continue;
    }
    if (["-H", "--header"].includes(flag)) {
      const h = take(),
        i = h.indexOf(":"),
        k = h.slice(0, i).trim().toLowerCase(),
        v = h.slice(i + 1).trim();
      if (i < 1 || !/^[-a-z0-9_]+$/.test(k))
        throw Error("Use Name: value for headers.");
      if (inspection) inspection.headers.push({ key: k, value: v });
      if (k === "authorization")
        auth = /^bearer /i.test(v)
          ? "Bearer"
          : /^basic /i.test(v)
            ? "Basic"
            : "Custom";
      headers.set(
        k,
        k === "authorization"
          ? auth + " [masked]"
          : k === "content-type" && /^[\w.+-]+\/[\w.+-]+$/.test(v.split(";")[0])
            ? v.split(";")[0]
            : "[masked]",
      );
      continue;
    }
    if (
      [
        "--json",
        "-d",
        "--data",
        "--data-raw",
        "--data-binary",
        "--data-urlencode",
        "-F",
        "--form",
        "--form-string",
      ].includes(flag)
    ) {
      json ||= flag === "--json";
      form ||= ["-F", "--form", "--form-string"].includes(flag);
      const v = take();
      if (v.startsWith("@"))
        throw Error("Inline the data instead of referencing a local file.");
      data.push(v);
      continue;
    }
    if (url || (flag.startsWith("-") && flag !== "--url"))
      throw Error("Use one HTTP URL and supported cURL flags.");
    url = flag === "--url" ? take() : flag;
  }
  const templated = inspection && /\{\{[^{}]+\}\}/.test(url);
  if (!templated && !/^https?:\/\//i.test(url))
    throw Error("Provide an absolute HTTP or HTTPS URL.");
  const u = new URL(templated ? "https://example.invalid/" : url);
  if (u.username || u.password) auth = "Basic";
  method ||= get || !data.length ? "GET" : "POST";
  if (!/^(GET|HEAD|POST|PATCH|PUT|DELETE|OPTIONS)$/.test(method))
    throw Error("Unsupported HTTP method.");
  const rawBody = data.join("&");
  if (get)
    for (const [k, v] of new URLSearchParams(rawBody))
      u.searchParams.append(k, v);
  if (inspection) {
    inspection.method = method;
    inspection.url = templated
      ? url + (get && rawBody ? (url.includes("?") ? "&" : "?") + rawBody : "")
      : u.href;
    if (!get && data.length) {
      inspection.body = form
        ? {
            mode: "formdata",
            formdata: data.map((v) => ({
              key: v.split("=")[0],
              value: v.slice(v.indexOf("=") + 1),
            })),
          }
        : { mode: "raw", raw: rawBody };
      if (!headers.has("content-type"))
        inspection.headers.push({
          key: "content-type",
          value: form
            ? "multipart/form-data"
            : json
              ? "application/json"
              : "application/x-www-form-urlencoded",
        });
    }
    return inspection;
  }
  const query = [...u.searchParams.keys()].map((k) => [k, "[masked]"]);
  const path = [];
  const route = u.pathname
    .split("/")
    .map((part, i) => {
      if (/^(\d+|[\da-f-]{16,}|%7B.*%7D|:.*|.{32,})$/i.test(part)) {
        path.push(i);
        return ":param" + i;
      }
      return part;
    })
    .join("/");
  let body = null;
  if (data.length && !get) {
    const isJson =
      json ||
      headers.get("content-type")?.includes("json") ||
      /^[\[{]/.test(rawBody.trim());
    if (!headers.has("content-type"))
      headers.set(
        "content-type",
        form
          ? "multipart/form-data"
          : isJson
            ? "application/json"
            : "application/x-www-form-urlencoded",
      );
    if (form)
      body = Object.fromEntries(
        data.map((s) => {
          const i = s.indexOf("=");
          if (i < 1) throw Error("Use name=value for multipart fields.");
          return [s.slice(0, i), s[i + 1] === "@" ? "[file]" : "[masked]"];
        }),
      );
    else if (isJson) {
      try {
        body = JSON.parse(rawBody, (_, v) =>
          typeof v === "string" ? "[masked]" : typeof v === "number" ? 1 : v,
        );
      } catch {
        throw Error("Check the JSON body and its quotes.");
      }
    } else if (headers.get("content-type").includes("urlencoded"))
      body = Object.fromEntries(
        [...new URLSearchParams(rawBody).keys()].map((k) => [k, "[masked]"]),
      );
    else body = "[masked]";
  }
  if (draft) {
    if (
      u.username ||
      u.password ||
      [...u.searchParams.keys()].some((k) =>
        /token|secret|key|password|signature|auth/i.test(k),
      )
    )
      throw Error("Remove private URL values before importing.");
    draft.url = u.href;
    draft.payload = get
      ? ""
      : form
        ? data.filter((v) => !v.includes("=@")).join("&")
        : rawBody;
    draft.fileKey = form
      ? data.find((v) => v.includes("=@"))?.split("=")[0]
      : null;
  }
  const fields =
    body && typeof body === "object" && !Array.isArray(body)
      ? Object.entries(body)
          .filter(([, v]) => ["string", "number"].includes(typeof v))
          .map(([k, v]) => typeof v + ":body." + k)
      : [];
  for (const [key] of query) fields.push("string:query." + key);
  if (!fields.length) fields.push("string:fixture.value");
  const endpoint = u.origin + route;
  return {
    method,
    endpoint,
    host: u.host,
    query,
    path,
    auth,
    headers: Object.fromEntries(headers),
    body,
    fields: [...new Set(fields)].slice(0, 12),
  };
}
