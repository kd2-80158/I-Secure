import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { readEnvironment, resolveRequests } from "./environment.mjs";
import { collection, curlEntry, toDraft, inspect } from "./contracts.mjs";
const data = {
  name: "Demo UAT",
  values: [
    { key: "base", value: "https://example.invalid" },
    { key: "api", value: "{{base}}/v1" },
    { key: "q", value: "A&B" },
    { key: "qty", value: 3 },
    { key: "flag", value: false },
    { key: "off", enabled: false, value: "ignored" },
    { key: "api_key", value: "ignored" },
    { key: "hidden", type: "secret", value: "ignored" },
  ],
};
const env = readEnvironment(data);
const input = {
  item: [
    {
      name: "Orders",
      request: {
        method: "POST",
        url: {
          raw: "{{api}}/orders?q={{q}}",
          query: [{ key: "q", value: "{{q}}" }],
        },
        header: [
          { key: "Content-Type", value: "application/json" },
          { key: "X-Value", value: "{{q}}" },
        ],
        body: { mode: "raw", raw: '{"qty":{{qty}},"flag":{{flag}}}' },
      },
    },
  ],
};
test("environment applies to query, headers, typed JSON and nested variables without changing templates", () => {
  const source = collection(input);
  const [r] = resolveRequests(source, env);
  assert.equal(toDraft(r).url, "https://example.invalid/v1/orders?q=A%26B");
  assert.equal(r.headers[1].value, "A&B");
  assert.equal(r.query[0].value, "A&B");
  assert.deepEqual(JSON.parse(r.body.raw), { qty: 3, flag: false });
  assert.equal(env.values.size, 5);
  assert.ok(!JSON.stringify(inspect(r)).includes("example.invalid"));
  const [clear] = resolveRequests([{ ...r, rules: { status: 201 } }], null);
  assert.equal(clear.url, source[0].url);
  assert.equal(clear.rules.status, 201);
  assert.equal(clear.body.raw, source[0].body.raw);
});
test("templated cURL and form support, cycle detection and skipped values", () => {
  const row = curlEntry("curl '{{api}}/orders' -F 'qty={{qty}}'");
  assert.equal(toDraft(resolveRequests([row], env)[0]).payload, "qty=3");
  const cycle = readEnvironment({
    values: [{ key: "loop", value: "{{loop}}" }],
  });
  const [r] = resolveRequests(
    [{ url: "{{loop}}/{{off}}/{{hidden}}/{{api_key}}" }],
    cycle,
  );
  assert.equal(r.missing.length, 4);
  assert.throws(() => readEnvironment(input));
});
test("browser imports collection first, replaces and clears environment offline", async () => {
  const dom = new JSDOM(readFileSync("I-Secure.html", "utf8"), {
    runScripts: "dangerously",
    url: "https://example.invalid/I-Secure/",
  });
  const w = dom.window,
    d = w.document,
    tick = () => new Promise((r) => setTimeout(r, 80));
  let calls = 0;
  w.fetch = () => {
    calls++;
    throw Error();
  };
  const click = async (label) => {
    [...d.querySelectorAll("button")]
      .find((b) => b.textContent.trim() === label)
      .click();
    await tick();
  };
  const upload = async (label, doc) => {
    const el = d.querySelector('[aria-label="' + label + '"]');
    Object.defineProperty(el, "files", {
      configurable: true,
      value: [{ size: 500, text: async () => JSON.stringify(doc) }],
    });
    el.dispatchEvent(new w.Event("change", { bubbles: true }));
    await tick();
  };
  await tick();
  await click("Validation");
  await upload("Collection JSON", input);
  assert.match(d.body.textContent, /unresolved variables/);
  await upload("Postman environment JSON", data);
  assert.match(d.body.textContent, /example.invalid\/v1\/orders/);
  await upload("Postman environment JSON", {
    ...data,
    values: [...data.values, { key: "base", value: "https://new.invalid" }],
  });
  assert.match(d.body.textContent, /new.invalid\/v1\/orders/);
  await click("Open in request builder →");
  assert.match(
    d.querySelector('[aria-label="Request URL"]').value,
    /new.invalid/,
  );
  await click("Clear environment");
  assert.equal(d.querySelector('[aria-label="Request URL"]').value, "");
  await click("Validation");
  assert.match(d.body.textContent, /unresolved variables/);
  assert.equal(calls, 0);
  dom.window.close();
});
test("edit, disable, remove, cancel, apply and export an environment without sending requests", async () => {
  const dom = new JSDOM(readFileSync("I-Secure.html", "utf8"), {
    runScripts: "dangerously",
    url: "https://example.invalid/",
  });
  const w = dom.window,
    d = w.document,
    tick = () => new Promise((r) => setTimeout(r, 55));
  let file,
    calls = 0;
  w.fetch = () => {
    calls++;
  };
  w.Blob = Blob;
  w.URL.createObjectURL = (b) => {
    file = b;
    return "blob:sample";
  };
  w.HTMLAnchorElement.prototype.click = () => {};
  const click = async (label) => {
    const el = [...d.querySelectorAll("button")].find(
      (b) =>
        b.textContent.trim() === label ||
        b.getAttribute("aria-label") === label,
    );
    assert.ok(el, label);
    el.click();
    await tick();
  };
  const set = async (label, value) => {
    const el = d.querySelector('[aria-label="' + label + '"]');
    assert.ok(el, label);
    Object.getOwnPropertyDescriptor(
      w.HTMLInputElement.prototype,
      "value",
    ).set.call(el, value);
    el.dispatchEvent(new w.Event("input", { bubbles: true }));
    await tick();
  };
  await tick();
  await click("New environment");
  await set("Variable 1", "region");
  await set("Value for region", "IN");
  await click("Apply changes");
  await click("Edit environment");
  await set("Value for region", "UK");
  await click("Cancel");
  await click("Edit environment");
  assert.equal(d.querySelector('[aria-label="Value for region"]').value, "IN");
  await click("+ Add variable");
  await set("Variable 1", "newKey");
  await click("Remove newKey");
  await d.querySelector('[aria-label="Enable region"]').click();
  await tick();
  await click("Download JSON");
  const exported = JSON.parse(await file.text());
  assert.equal(exported.values.length, 1);
  assert.equal(exported.values[0].enabled, false);
  assert.equal(readEnvironment(exported).values.size, 0);
  await click("Apply changes");
  assert.match(d.body.textContent, /0 of 1 available/);
  assert.equal(calls, 0);
  dom.window.close();
});
