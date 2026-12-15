import React, { useState } from "react";
import { validate } from "./results.mjs";
import { findChats, scenarios } from "./studio.mjs";

export default function Studio({ tab, chats, setChats }) {
  const [q, query] = useState(""),
    [message, say] = useState("");
  const [expected, expect] = useState(""),
    [actual, receive] = useState(""),
    [exact, mode] = useState(false),
    [diff, check] = useState(null);
  const [runs, batchResults] = useState([]);
  async function batchCheck(e) {
    const files = Array.from(e.target.files);
    e.target.value = "";
    const rows = [];
    let model;
    try {
      model = JSON.parse(expected);
    } catch {
      check(["Fix the expected JSON before loading files."]);
      return;
    }
    for (const f of files) {
      try {
        if (f.size > 5000000 || !f.size) throw Error();
        const value = JSON.parse((await f.text()).replace(/^\uFEFF/, ""));
        rows.push({
          name: f.name,
          issues: await validate(model, value, exact),
        });
      } catch {
        rows.push({ name: f.name, issues: ["Invalid, empty or over 5 MB"] });
      }
    }
    batchResults(rows);
  }
  const match = (s) =>
    q
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((w) => s.toLowerCase().includes(w));
  const hits = scenarios.filter((r) => match(r.join(" ")));
  const history = chats.filter((r) => match(r.title + " " + r.body));
  async function files(e) {
    const batch = [...e.target.files];
    e.target.value = "";
    if (!batch.length) return;
    try {
      const all = [];
      for (const file of batch) {
        if (file.size > 80000000)
          throw Error("Each JSON file must be under 80 MB.");
        const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
        all.push(...findChats(data));
      }
      if (!all.length) throw Error("No matching records in the selected file.");
      setChats(all);
      query("");
      say(all.length + " records loaded in this tab.");
    } catch (err) {
      say(err instanceof SyntaxError ? "Select valid JSON." : err.message);
    }
  }
  function download() {
    const header =
      "Test Case ID|Test Case|Modules/Endpoints|Precondition|Test Data|Test Steps|Expected Result|Actual Result|Retesting|Status|Bug Id|Bug Description|Type|Remarks|is Automate?|is Retesting done?".split(
        "|",
      );
    const lines = hits.map((r) => [
      "QA_" + (scenarios.indexOf(r) + 1),
      r[1],
      r[0],
      "Test environment ready",
      "Synthetic fixtures",
      r[2],
      r[3],
      "",
      "",
      "",
      "",
      "",
      r[4],
      "Draft for review",
      "",
      "",
    ]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          "\ufeff" +
            [header, ...lines]
              .map((row) => row.map((x) => JSON.stringify(x)).join(","))
              .join("\r\n"),
        ],
        { type: "text/csv" },
      ),
    );
    a.download = "QA-playbooks.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="studio">
      {tab === 2 && (
        <section className="drop">
          <b>Search your own exported testing conversations</b>
          <p>
            Select conversations.json. The index stays in this tab until cleared
            or reloaded. It does not train a model.
          </p>
          <input type="file" accept=".json" multiple onChange={files} />
          <p>{message}</p>
          <button
            onClick={() => {
              setChats([]);
              say("");
            }}
          >
            Clear history
          </button>
        </section>
      )}
      {tab !== 1 && (
        <input
          placeholder={
            tab === 0
              ? "Search OCR, KYC, BVA, IPO…"
              : "Search imported testing chats"
          }
          value={q}
          onChange={(e) => query(e.target.value)}
        />
      )}
      {tab === 0 && (
        <>
          <div className="row">
            <b>{hits.length} draft cases</b>
            <div className="grow" />
            <button onClick={download}>Export 16-column CSV</button>
          </div>
          {hits.map(([mod, title, step, want, kind]) => (
            <details key={title}>
              <summary>
                {title}
                <small>
                  {mod} · {kind}
                </small>
              </summary>
              <h4>Steps</h4>
              {step}
              <h4>Expected result</h4>
              {want}
            </details>
          ))}
        </>
      )}
      {tab === 1 && (
        <>
          <p>
            Compare a redacted response with your expected JSON. All sample keys
            are required. The top-level success value must match. Extra keys are
            allowed. A single array item describes every item in the actual
            array.
          </p>
          <label>
            Expected example
            <textarea
              spellCheck={false}
              value={expected}
              onChange={(e) => {
                expect(e.target.value);
                check(null);
                batchResults([]);
              }}
            />
          </label>
          <label>
            Actual response
            <textarea
              spellCheck={false}
              value={actual}
              onChange={(e) => {
                receive(e.target.value);
                check(null);
              }}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={exact}
              onChange={(e) => {
                mode(e.target.checked);
                check(null);
                batchResults([]);
              }}
            />{" "}
            Also compare literal values
          </label>
          <button
            className="primary"
            onClick={async () => {
              try {
                check(
                  await validate(
                    JSON.parse(expected),
                    JSON.parse(actual),
                    exact,
                  ),
                );
              } catch (e) {
                check([
                  e instanceof SyntaxError
                    ? "Invalid JSON. Check both inputs."
                    : e.message,
                ]);
              }
            }}
          >
            Compare responses
          </button>
          <div className="drop">
            <b>Data provider · compare multiple responses</b>
            <p>
              Choose saved JSON responses to check against the same expected
              example. Each file gets an independent result. No network calls.
            </p>
            <input type="file" multiple accept=".json" onChange={batchCheck} />
            {runs.length > 0 && (
              <>
                <h3>
                  {runs.filter((x) => !x.issues.length).length} / {runs.length}{" "}
                  files passed
                </h3>
                {runs.map((r, i) => (
                  <details key={i}>
                    <summary>
                      {r.issues.length ? "Fail" : "Pass"} · {r.name}
                    </summary>
                    <pre>{r.issues.join("\n") || "Matched"}</pre>
                  </details>
                ))}
              </>
            )}
          </div>
          {diff && (
            <pre role="status">
              {diff.length
                ? diff.join("\n")
                : "Passed · all requested checks matched."}
            </pre>
          )}
        </>
      )}
      {tab === 2 && (
        <>
          <p>{history.length} matching conversations</p>
          {history.slice(0, 50).map((r, i) => (
            <details key={i + r.title}>
              <summary>{r.title}</summary>
              <pre>{r.body}</pre>
            </details>
          ))}
          {history.length > 50 && (
            <p>Showing the first 50. Refine your search.</p>
          )}
        </>
      )}
    </div>
  );
}
