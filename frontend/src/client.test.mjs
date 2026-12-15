import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { editQuery, queryRows, requestHeaders } from "./client_helpers.mjs";
import { curlEntry, toDraft } from "./contracts.mjs";

test("query editor preserves duplicate keys and request headers", () => {
  const url = "https://example.invalid/search?tag=a&tag=b";
  assert.deepEqual(queryRows(editQuery(url, 1, { value: "c" })), [
    { key: "tag", value: "a" },
    { key: "tag", value: "c" },
  ]);
  assert.equal(queryRows(editQuery(url, 0, null)).length, 1);
  assert.deepEqual(
    requestHeaders(
      [
        { key: "X-Trace", value: "abc", enabled: true },
        { key: "X-Disabled", value: "no", enabled: false },
      ],
      "application/json",
      true,
    ),
    {
      Accept: "application/json",
      "X-Trace": "abc",
      "Content-Type": "application/json",
    },
  );
  assert.throws(() =>
    requestHeaders([{ key: "Bad Name", value: "x" }], "text/plain", false),
  );
});

test("cURL requests with custom headers and PUT bodies open as editable drafts", () => {
  const entry = curlEntry(
    "curl -X PUT https://example.invalid/orders/12 -H 'X-Test: demo' -H 'Content-Type: application/json' -d '{\"qty\":3}'",
  );
  assert.equal(toDraft(entry).method, "PUT");
  assert.equal(toDraft(entry).payload, '{"qty":3}');
  assert.equal(entry.headers.find((h) => h.key === "x-test").value, "demo");
  assert.equal(
    toDraft(curlEntry("curl -X DELETE https://example.invalid/orders/12"))
      .method,
    "DELETE",
  );
});

test("imported cURL sends the selected method, body and custom header", async () => {
  const dom = new JSDOM(readFileSync("I-Secure.html", "utf8"), {
    runScripts: "dangerously",
    url: "http://127.0.0.1:8765",
  });
  const { window: w } = dom;
  const d = w.document;
  let sent;
  w.fetch = async (url, options) => {
    sent = { url, options };
    return new Response('{"ok":true}', {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 80));
  const click = async (label) => {
    const button = [...d.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );
    assert.ok(button, label);
    button.click();
    await tick();
  };
  const input = (el, value) => {
    Object.getOwnPropertyDescriptor(
      w.HTMLTextAreaElement.prototype,
      "value",
    ).set.call(el, value);
    el.dispatchEvent(new w.Event("input", { bubbles: true }));
  };
  try {
    await tick();
    await click("Request");
    await click("Import cURL");
    input(
      d.querySelector(".drop textarea"),
      "curl -X PUT https://example.invalid/orders/12 -H 'X-Test: demo' -H 'Content-Type: application/json' -d '{\"qty\":3}'",
    );
    await tick();
    await click("Load request");
    assert.equal(d.querySelector('[aria-label="HTTP method"]').value, "PUT");
    await click("Headers");
    assert.equal(
      d.querySelector('[aria-label="Header value 0"]').value,
      "demo",
    );
    await click("Send request");
    assert.equal(sent.url, "https://example.invalid/orders/12");
    assert.equal(sent.options.method, "PUT");
    assert.equal(sent.options.body, '{"qty":3}');
    assert.equal(sent.options.headers["x-test"], "demo");
    assert.equal(sent.options.credentials, "omit");
    await click("+ New request");
    assert.equal(d.querySelectorAll(".requestTabs button").length, 3);
  } finally {
    w.close();
  }
});
