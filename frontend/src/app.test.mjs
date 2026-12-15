import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync as read } from "node:fs";
import { execFileSync } from "node:child_process";
import { JSDOM } from "jsdom";
import { parse, sample } from "./request.mjs";
test("parse and mask", () => {
  const t = parse(
    "curl --url 'https://test.example/orders/12?q=hidden' -H 'Authorization: Bearer hidden' -H 'X-Other: hidden' -d 'foo=hidden'",
  );
  assert.equal(t.method, "POST");
  assert.equal(t.auth, "Bearer");
  assert.equal(t.path[0], 2);
  assert.ok(!JSON.stringify(t).includes("hidden"));
  assert.equal(
    parse("curl https://example.org -F 'file=@test.pdf'").body.file,
    "[file]",
  );
  assert.throws(() => parse("curl https://example.org -d @data"));
  assert.equal(parse(sample).fields.length, 6);
  assert.equal(
    parse("curl -XPUT https://example.org --json '{\"a\":4}'").method,
    "PUT",
  );
  assert.throws(() => parse("curl 'https://example.org"));
});
import { compare, findChats } from "./studio.mjs";
test("collect contract mismatches for every field without stopping at first failure", () => {
  assert.equal(
    compare(
      { success: true, values: [{ id: 1 }], name: "" },
      { success: false, values: [{ id: 1 }, { id: "x" }] },
    ).length,
    3,
  );
  assert.deepEqual(compare({ x: 5 }, { x: 7 }), []);
  assert.equal(compare({ x: 5 }, { x: 7 }, true).length, 1);
});
test("filter exported conversations by QA text", () => {
  assert.equal(
    findChats([{ title: "testing notes" }, { title: "shopping" }]).length,
    1,
  );
});
test("import a functional draft without copying auth headers", () => {
  const x = {};
  const t = parse(
    "curl -XPOST https://api.example.com/v1 -H 'Authorization: Bearer private' --json '{\"qty\":4}'",
    x,
  );
  assert.equal(t.method, "POST");
  assert.equal(JSON.parse(x.payload).qty, 4);
  assert.equal(JSON.stringify(x).includes("private"), false);
});
import { summary } from "./results.mjs";
test("dashboard excludes transport failures from SLA", () => {
  assert.equal(summary([]).average, null);
  const runs = [100, 300, 500].map((ms) => ({
    code: 200,
    ms,
    sla: 350,
    checks: [["SLA", ms <= 350]],
  }));
  runs.push({ code: null, ms: 9999 });
  assert.deepEqual(summary(runs), {
    received: 3,
    errors: 1,
    passed: 2,
    average: 300,
    p95: 500,
    sla: 67,
  });
});
for (const local of [true, false])
  test(
    local ? "React with Java assertions" : "Standalone browser assertions",
    async () => {
      const dom = new JSDOM(
        read(local ? "index.html" : "I-Secure.html", "utf8"),
        { runScripts: "dangerously", url: "http://127.0.0.1:8765" },
      );
      const w = dom.window,
        d = w.document;
      let calls = 0;
      w.fetch = async (url, opts) => {
        if (url === "/api/check") {
          const report = execFileSync(
            "java",
            ["-jar", "../backend/target/isecure.jar", "--stdio"],
            { input: opts.body },
          );
          return new Response(report);
        }
        calls++;
        if (calls > 1) throw TypeError("No response");
        return new Response(
          '{"count":2,"cases":[{"title":"abc","steps":"x","expected":"ok"}]}',
        );
      };
      if (local) w.eval(read("dist/app.js", "utf8"));
      const tick = () => new Promise((resolve) => setTimeout(resolve, 90));
      const click = async (name) => {
        const btn = [...d.querySelectorAll("button")].find(
          (x) => x.textContent.trim() === name,
        );
        assert.ok(btn, name);
        btn.click();
        await tick();
      };
      await tick();
      assert.match(d.body.textContent, /I Secure · API quality/);
      await click("Load sample data");
      assert.match(d.querySelector(".problemQA").textContent, /quantity/);
      assert.equal(d.querySelector(".tilesQA strong").textContent, "3");
      let printed = false;
      w.print = () => {
        printed = true;
      };
      await click("Print overview / Save PDF");
      assert.ok(printed);
      d.querySelector(".problemQA").click();
      await tick();
      assert.equal(
        d.querySelector('[aria-label="Imported request"]').value,
        "1",
      );
      assert.equal(
        d.querySelector(".checkLine code").textContent,
        "$.quantity",
      );
      await click("Clear import");
      assert.equal(calls, 0);
      await click("Run results");
      assert.match(d.body.textContent, /No matching runs/);
      await click("Request");
      if (!local) {
        const el = d.querySelector('[aria-label="Request URL"]');
        Object.getOwnPropertyDescriptor(
          w.HTMLInputElement.prototype,
          "value",
        ).set.call(el, "https://api.example.com/items");
        el.dispatchEvent(new w.Event("input", { bubbles: true }));
        await tick();
      }
      await click("Send request");
      await tick();
      assert.match(
        d.body.textContent,
        local ? /3 \/ 3 passed/ : /2 \/ 2 passed/,
      );
      await click("Send request");
      await click("Run results");
      assert.equal(d.querySelectorAll(".resultLine").length, 2);
      await click("No response");
      assert.equal(d.querySelectorAll(".resultLine").length, 1);
      await click("QA playbooks");
      assert.equal(d.querySelectorAll(".studio details").length, 24);
      await click("Validation");
      await click("Try sample collection");
      assert.match(d.body.textContent, /2 of 3 examples have responses/);
      const first = d.querySelector(".queueItem");
      assert.match(first.textContent, /Update quantity/);
      first.click();
      await tick();
      assert.equal(
        d.querySelector(".checkLine code").textContent,
        "$.quantity",
      );
      let report;
      w.Blob = Blob;
      w.URL.createObjectURL = (b) => {
        report = b;
        return "blob:test";
      };
      w.HTMLAnchorElement.prototype.click = () => {};
      await click("Export summary ↓");
      assert.match(await report.text(), /Fail 1/);
      assert.doesNotMatch(await report.text(), /example.invalid|"quantity":/);
      assert.equal(calls, 2);
      await click("Clear import");
      await click("OWASP assistant");
      assert.ok(d.querySelector("#peekobot"));
      dom.window.close();
    },
  );
