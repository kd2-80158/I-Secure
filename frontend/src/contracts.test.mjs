import test from "node:test";
import assert from "node:assert/strict";
import {
  collection,
  inspect,
  rulesFrom,
  curlEntry,
  toDraft,
} from "./contracts.mjs";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
const raw = `curl 'https://example.com/orders?currency=INR' -H 'Content-Type: application/json' -H 'X-Client: demo' -d '{"order":{"qty":5,"label":"test"}}'`;
const rules = rulesFrom(
  JSON.stringify({
    query: { "$.currency": { type: "string", enum: ["INR"] } },
    request: { "$.order.qty": { type: "integer", min: 1, max: 10 } },
    requestHeaders: { "x-client": true },
    responseHeaders: { "Content-Type": true },
    response: { "$.success": { type: "boolean", enum: [true] } },
    status: 201,
  }),
);
test("nested fields and local negative variants", () => {
  const { checks, negative } = inspect(curlEntry(raw), rules);
  assert.equal(checks.filter((x) => x.result === "Fail").length, 0);
  assert.ok(checks.some((x) => x.result === "Pending"));
  const rows = negative.filter((x) => x.path === "$.order.qty");
  for (const name of [
    "Special characters",
    "Numeric string",
    "Alphabetic string",
    "Missing",
    "Below minimum",
    "Above maximum",
    "Fraction",
  ])
    assert.ok(
      rows.some((x) => x.label === name),
      name,
    );
  assert.equal(
    inspect(curlEntry(raw.replace('qty":5', 'qty":"x"')), rules).checks.find(
      (x) => x.path === "$.order.qty",
    ).result,
    "Fail",
  );
});
test("collection nested folders and separate responses; no values in report", () => {
  const header = [
    { key: "content-type", value: "application/json" },
    { key: "X-Client", value: "PRIVATE" },
  ];
  const rows = collection({
    item: [
      {
        name: "Orders",
        item: [
          {
            name: "Create",
            request: {
              method: "POST",
              header,
              url: { raw: "https://example.com/orders?currency=INR" },
              body: { mode: "raw", raw: '{"order":{"qty":4}}' },
            },
            response: [
              { code: 201, header, body: '{"success":true}' },
              { code: 400, header: [], body: '{"success":false}' },
            ],
          },
        ],
      },
    ],
  });
  assert.equal(rows.length, 2);
  const result = inspect(rows[0], rules);
  assert.ok(!JSON.stringify(result).includes("PRIVATE"));
  assert.ok(!result.checks.some((x) => x.result === "Fail"));
  assert.equal(
    inspect(rows[1], rules).checks.filter((x) => x.result === "Fail").length,
    3,
  );
});
test("disabled headers, required fields, parser errors and POST drafts", () => {
  const e = curlEntry(raw);
  e.headers[1].disabled = true;
  assert.equal(
    inspect(e, rules).checks.find((x) => x.path === "x-client").result,
    "Fail",
  );
  assert.equal(toDraft(e).payload, '{"order":{"qty":5,"label":"test"}}');
  assert.ok(
    inspect(curlEntry(raw.replace('{"order"', '{"order'))).checks.some(
      (x) => x.detail === "Invalid JSON syntax",
    ),
  );
  assert.throws(() => rulesFrom('{"request":{"$.x":{"type":"invalid"}}}'));
  assert.throws(() => collection({ item: [] }));
});
test("form fields and variables are reviewed without execution", () => {
  const e = curlEntry(
    "curl https://example.org -F 'file=@document.pdf' -F 'name=test'",
  );
  assert.equal(toDraft(e).requiresFile, true);
  assert.ok(inspect(e).checks.some((x) => x.path === "$.name"));
  const variable = collection({
    item: [{ request: { method: "GET", url: "{{baseUrl}}/v1" } }],
  })[0];
  assert.ok(inspect(variable).checks.some((x) => x.result === "Review"));
  assert.throws(() => toDraft(variable));
});
test("validate pasted input, apply rules and attach a captured response offline", async () => {
  const dom = new JSDOM(readFileSync("I-Secure.html", "utf8"), {
    runScripts: "dangerously",
    url: "http://localhost",
  });
  const w = dom.window,
    d = w.document,
    tick = () => new Promise((r) => setTimeout(r, 50));
  let calls = 0;
  w.fetch = () => {
    calls++;
    throw Error();
  };
  const click = async (text) => {
    const b = [...d.querySelectorAll("button")].find((x) =>
      x.textContent.trim().startsWith(text),
    );
    assert.ok(b, text);
    b.click();
    await tick();
  };
  const set = async (label, value) => {
    const input = d.querySelector('[aria-label="' + label + '"]');
    Object.getOwnPropertyDescriptor(
      w.HTMLTextAreaElement.prototype,
      "value",
    ).set.call(input, value);
    input.dispatchEvent(new w.Event("input", { bubbles: true }));
    await tick();
  };
  await tick();
  await click("Import collection.json");
  await set("Validation cURL", raw);
  await click("Validate cURL");
  assert.match(d.body.textContent, /1 responses pending/);
  await set("Contract rules", JSON.stringify(rules));
  await click("Apply rules");
  await set(
    "Captured response",
    '{"status":201,"headers":{"content-type":"application/json"},"body":{"success":false}}',
  );
  await click("Validate response");
  assert.match(d.body.textContent, /1 failed checks/);
  await click("Negative cases");
  assert.match(d.body.textContent, /Special characters/);
  assert.equal(calls, 0);
  dom.window.close();
});
test("invalid imports report format problems and multiline headers are checked", () => {
  assert.throws(() => collection({ item: [null] }));
  assert.throws(() =>
    collection({ item: [{ request: { header: [{ key: "a", value: {} }] } }] }),
  );
  const [row] = collection({
    item: [
      {
        request: {
          method: "GET",
          url: "https://example.com",
          header: "Accept: application/json\nAccept: text/plain",
        },
      },
    ],
  });
  assert.ok(inspect(row).checks.some((x) => x.detail === "Repeated header"));
});

test("exact and substring contract assertions", () => {
  const example = curlEntry(
    "curl https://example.invalid/data -H 'Content-Type: application/json' -d '{\"state\":\"ready\"}'",
  );
  const rules = rulesFrom(
    JSON.stringify({
      request: {
        "$.state": { type: "string", equals: "ready", contains: "ead" },
      },
    }),
  );
  assert.ok(
    inspect(example, rules).checks.some(
      (x) => x.path === "$.state" && x.result === "Pass",
    ),
  );
  assert.ok(
    inspect(example, {
      request: { "$.state": { type: "string", equals: "closed" } },
    }).checks.some((x) => x.path === "$.state" && x.result === "Fail"),
  );
  assert.throws(() =>
    rulesFrom(
      JSON.stringify({
        request: { "$.state": { type: "number", contains: "x" } },
      }),
    ),
  );
});
