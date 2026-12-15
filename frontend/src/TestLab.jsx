import { readHar } from "./capture.mjs";
import { parseOpenApi, checkOpenApi } from "./openapi.mjs";
import React, { useRef, useState } from "react";
import { execute, prepare, summarizeRuns, passiveReview } from "./testlab.mjs";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export default function TestLab({ entries, goValidation }) {
  const [mode, setMode] = useState("Functional"),
    [selected, select] = useState([]),
    [runs, setRuns] = useState([]),
    [working, setWorking] = useState(false),
    [count, setCount] = useState(3),
    [budget, setBudget] = useState(1500),
    [message, setMessage] = useState("");
  const abort = useRef(null);
  const [captures, setCaptures] = useState([]),
    [captureError, setCaptureError] = useState("");
  const [spec, setSpec] = useState(null),
    [specError, setSpecError] = useState("");
  async function uploadSpec(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 5000000)
        throw Error("Select a JSON document under 5 MB.");
      setSpec(parseOpenApi(JSON.parse(await file.text())));
      setSpecError("");
    } catch (e) {
      setSpecError(
        e instanceof SyntaxError ? "Invalid JSON document." : e.message,
      );
    }
  }
  async function uploadHar(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 5000000) throw Error("Select a HAR file under 5 MB.");
      setCaptures(readHar(JSON.parse(await file.text())));
      setCaptureError("");
    } catch (e) {
      setCaptureError(
        e instanceof SyntaxError ? "Invalid HAR JSON." : e.message,
      );
    }
  }
  const standard = spec ? checkOpenApi(spec, entries) : null;
  const available = entries.slice(0, 100).map((e, i) => {
    try {
      const p = prepare(e);
      return { i, eligible: true, method: p.method };
    } catch (x) {
      return { i, eligible: false, reason: x.message };
    }
  });
  const active = selected.filter((i) => available[i]?.eligible);
  const chosen =
    mode === "Performance"
      ? active.filter((i) => entries[i]?.method === "GET").slice(0, 1)
      : active.slice(0, 20);
  const summary = summarizeRuns(runs);
  function toggle(i) {
    select((prev) =>
      prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i],
    );
  }
  async function run() {
    if (!chosen.length) return;
    const controller = new AbortController();
    abort.current = controller;
    setWorking(true);
    setRuns([]);
    setMessage("");
    const output = [];
    const jobs =
      mode === "Performance"
        ? Array.from({ length: Number(count) }, () => chosen[0])
        : chosen;
    for (let j = 0; j < jobs.length; j++) {
      if (controller.signal.aborted) break;
      const entry = entries[jobs[j]];
      try {
        output.push(
          await execute(entry, {
            signal: controller.signal,
            budget: Number(budget),
          }),
        );
      } catch (error) {
        output.push({
          name: entry.name,
          method: entry.method,
          path: "",
          status: null,
          error:
            error.name === "AbortError"
              ? "Cancelled or timed out"
              : error.message,
          checks: [],
        });
      }
      setRuns([...output]);
      if (j < jobs.length - 1 && !controller.signal.aborted) await pause(1000);
    }
    setWorking(false);
    setMessage(
      controller.signal.aborted
        ? "Run stopped. A pending request may already have reached the server."
        : `Completed ${output.length} attempt${output.length === 1 ? "" : "s"}.`,
    );
  }
  function exportRuns() {
    const safe = runs.map(
      ({ name, method, path, status, duration, error, checks }) => ({
        name,
        method,
        path,
        status,
        duration,
        error,
        checks,
      }),
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(safe, null, 2)], { type: "application/json" }),
    );
    a.download = "I-Secure-suite-results.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="lab">
      <article>
        <h2>API test lab</h2>
        <p>
          Run selected examples, compare responses against declared rules and
          review observed behavior. Imported collection requests use the
          selected environment. Browser CORS rules apply.
        </p>
        <div className="tabrow">
          {["Functional", "Performance", "Security", "Standards"].map((x) => (
            <button
              key={x}
              aria-pressed={mode === x}
              onClick={() => setMode(x)}
            >
              {x}
            </button>
          ))}
        </div>
        {mode === "Functional" ? (
          <p>
            Run up to 20 selected GET or POST examples in order. Each is sent
            once with a one second gap. POST requests may change data.
          </p>
        ) : mode === "Performance" ? (
          <p>
            Repeat one selected GET 1–5 times, one request at a time with a one
            second gap. Response time includes reading the body.
          </p>
        ) : mode === "Security" ? (
          <p>
            Inspect response headers and error details from a run or an imported
            HAR capture. Import makes no additional requests.
          </p>
        ) : (
          <p>
            Compare imported requests and saved responses with an OpenAPI 3.x
            JSON description. No requests are sent.
          </p>
        )}
        {!entries.length && (
          <p>
            No collection imported.{" "}
            <button onClick={goValidation}>
              Import a Postman collection →
            </button>
          </p>
        )}
        {mode === "Security" && (
          <div className="standards">
            <label>
              Captured traffic (HAR){" "}
              <input
                aria-label="HAR JSON"
                type="file"
                accept=".har,.json,application/json"
                onChange={uploadHar}
              />
            </label>
            {captureError && <p role="alert">{captureError}</p>}
            {captures.length > 0 && (
              <>
                <p>{captures.length} captured exchanges reviewed locally</p>
                {captures.map((r, i) => (
                  <details className="labResult" key={i}>
                    <summary>
                      {r.method} {r.path} · HTTP {r.status}
                    </summary>
                    {r.checks.map((c, j) => (
                      <div className="checkLine" key={j}>
                        <b>{c.state}</b>
                        <span>{c.name}</span>
                        <span>{c.detail}</span>
                      </div>
                    ))}
                  </details>
                ))}
              </>
            )}
          </div>
        )}
        {mode === "Standards" && (
          <div className="standards">
            <label>
              OpenAPI JSON{" "}
              <input
                aria-label="OpenAPI JSON"
                type="file"
                accept=".json,application/json"
                onChange={uploadSpec}
              />
            </label>
            {specError && <p role="alert">{specError}</p>}
            {standard && (
              <>
                <p>
                  {standard.mapped} of {standard.total} requests mapped ·{" "}
                  {standard.issues.length} review items
                </p>
                {standard.issues.map((item, i) => (
                  <div className="checkLine" key={i}>
                    <b>{item.kind}</b>
                    <code>{item.path}</code>
                    <span>{item.detail}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
        {(mode === "Functional" || mode === "Performance") && (
          <>
            <div className="labControls">
              <label>
                Latency budget (ms){" "}
                <input
                  type="number"
                  min="1"
                  max="30000"
                  value={budget}
                  onChange={(e) =>
                    setBudget(
                      Math.max(1, Math.min(30000, Number(e.target.value) || 1)),
                    )
                  }
                />
              </label>
              {mode === "Performance" && (
                <label>
                  GET repetitions{" "}
                  <input
                    type="number"
                    min="1"
                    max="5"
                    value={count}
                    onChange={(e) =>
                      setCount(
                        Math.max(1, Math.min(5, Number(e.target.value) || 1)),
                      )
                    }
                  />
                </label>
              )}
              <button
                disabled={working || !chosen.length}
                className="primary"
                onClick={run}
              >
                Run{" "}
                {mode === "Performance" ? "GET sample" : "selected requests"}
              </button>
              <button
                disabled={!working}
                onClick={() => abort.current?.abort()}
              >
                Stop
              </button>
            </div>
            <div className="labList">
              {available.map(({ i, eligible, reason }) => (
                <label key={i}>
                  <input
                    type="checkbox"
                    checked={selected.includes(i)}
                    disabled={
                      working ||
                      !eligible ||
                      (mode === "Performance" && entries[i].method !== "GET")
                    }
                    onChange={() => toggle(i)}
                  />
                  <span>
                    <b>{entries[i].method}</b> {entries[i].name}
                    <small>
                      {eligible ? new URL(entries[i].url).pathname : reason}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            {entries.length > 100 && (
              <p>
                Showing the first 100 examples. Split larger collections for a
                run.
              </p>
            )}
          </>
        )}
      </article>
      {mode !== "Standards" && (
        <article>
          <div className="row">
            <h3>Run results</h3>
            <div className="grow" />
            <button disabled={!runs.length} onClick={exportRuns}>
              Export JSON
            </button>
          </div>
          {message && <p role="status">{message}</p>}
          <div className="metrics">
            {[
              ["Attempts", summary.attempts],
              ["Responses", summary.responses],
              ["Failed checks", summary.failed],
              ["Median", summary.median, " ms"],
              ["p95", summary.p95, " ms"],
            ].map(([title, value, unit]) => (
              <div key={title}>
                <small>{title}</small>
                <strong>
                  {value ?? "—"}
                  {value !== null && unit}
                </strong>
              </div>
            ))}
          </div>
          {runs.map((r, i) => (
            <details className="labResult" key={i}>
              <summary>
                <b>
                  {r.error
                    ? "No response"
                    : r.checks.some((c) => c.result === "Fail")
                      ? "Failed"
                      : "Passed"}
                </b>{" "}
                {r.method} {r.name} · {r.status ?? "—"} · {r.duration ?? "—"} ms
              </summary>
              {r.error ? (
                <p>{r.error}</p>
              ) : (
                <>
                  <p>Assertions</p>
                  {r.checks.map((c, j) => (
                    <div key={j} className="checkLine">
                      <b>{c.result}</b>
                      <code>{c.path}</code>
                      <span>{c.detail}</span>
                    </div>
                  ))}
                  <p>Security review</p>
                  {passiveReview(r).map((c, j) => (
                    <div key={j} className="checkLine">
                      <b>{c.state}</b>
                      <span>{c.name}</span>
                      <span>{c.detail}</span>
                    </div>
                  ))}
                </>
              )}
            </details>
          ))}
          {!runs.length && <p>No results in this tab yet.</p>}
        </article>
      )}
    </div>
  );
}
