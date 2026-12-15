export function compare(a, b, exact = false) {
  const issues = [],
    type = (x) => (x === null ? "null" : Array.isArray(x) ? "array" : typeof x);
  function visit(a, b, path) {
    if (type(a) !== type(b))
      issues.push(path + " · expected " + type(a) + ", received " + type(b));
    else if (Array.isArray(a)) {
      if (a.length === 1 && b.length)
        b.forEach((x, i) => visit(a[0], x, path + "[" + i + "]"));
      else if (a.length !== b.length)
        issues.push(path + " · array length differs");
      else a.forEach((v, i) => visit(v, b[i], path + "[" + i + "]"));
    } else if (a && typeof a === "object") {
      for (const [key, v] of Object.entries(a))
        if (!Object.hasOwn(b, key))
          issues.push(path + "." + key + " · missing");
        else visit(v, b[key], path + "." + key);
    } else if ((exact || path === "$.success") && a !== b)
      issues.push(path + " · value differs");
  }
  visit(a, b, "$");
  return issues;
}
export function findChats(data) {
  if (!Array.isArray(data))
    throw Error("Expected an array of exported conversations.");
  return data
    .map((c) => ({
      title: String(c?.title || "Untitled"),
      body: Object.values(c?.mapping || {})
        .map((x) => x?.message)
        .filter((m) => ["assistant", "user"].includes(m?.author?.role))
        .flatMap((m) => m.content?.parts || [])
        .filter((p) => typeof p === "string")
        .join("\n\n"),
    }))
    .filter((r) =>
      /\b(qa|testing|testng|tests?|testcases?|assertions?|regression|playwright|restassured|selenium|bug|defect|bva|ocr|retesting|postman|appium)\b/i.test(
        r.title + " " + r.body,
      ),
    );
}
export { default as scenarios } from "../../backend/src/main/resources/playbooks.json" with { type: "json" };
