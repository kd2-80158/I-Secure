import { resolveRequests } from "./environment.mjs";
import React, { useState, useMemo } from "react";
import { inspect, collection, curlEntry, rulesFrom } from "./contracts.mjs";
import { Review, examples } from "./Review.jsx";
const fmt = (v) => JSON.stringify(v, null, 2);
const label = {
  request: "Request",
  response: "Response",
  query: "Query",
  requestHeaders: "Request headers",
  responseHeaders: "Response headers",
};
const count = (rows, k) => rows.filter((x) => x.result === k).length;
export function Validation({
  environment,
  initialFilter,
  clearFocus,
  entries,
  replace,
  index,
  select,
  openRequest,
}) {
  const [raw, setRaw] = useState(""),
    [error, fail] = useState(""),
    [filter, setFilter] = useState(initialFilter || "All"),
    [page, setPage] = useState(0);
  React.useEffect(() => {
    if (initialFilter) {
      document.getElementById("pairChecks")?.focus();
      clearFocus(null);
    }
  }, [initialFilter, clearFocus]);
  const entry = entries[index];
  const report = useMemo(
    () => (entry ? inspect(entry, entry.rules) : null),
    [entry],
  );
  const [text, edit] = useState(null);
  const [capture, write] = useState("");
  function load(rows) {
    replace(resolveRequests(rows, environment));
    select(0);
    setRaw("");
    edit(null);
    write("");
    setFilter("All");
    setPage(0);
    fail("");
  }
  async function upload(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 10000000) throw Error("Select a collection under 10 MB.");
      load(collection(JSON.parse((await file.text()).replace(/^\uFEFF/, ""))));
    } catch (e) {
      fail(e instanceof SyntaxError ? "Invalid JSON file." : e.message);
    }
  }
  function update(patch) {
    replace(entries.map((r, i) => (i === index ? { ...r, ...patch } : r)));
    fail("");
    setPage(0);
    setFilter("All");
  }
  function saveRules() {
    try {
      update({ rules: rulesFrom(text ?? fmt(entry.rules || {})) });
      edit(null);
    } catch (e) {
      fail(e instanceof SyntaxError ? "Invalid rule JSON." : e.message);
    }
  }
  function addResponse() {
    try {
      const c = JSON.parse(capture);
      if (
        !Number.isInteger(c.status) ||
        !c.headers ||
        typeof c.headers !== "object" ||
        Array.isArray(c.headers)
      )
        throw Error();
      update({
        response: {
          code: c.status,
          header: Object.entries(c.headers).map(([key, value]) => ({
            key,
            value,
          })),
          body:
            c.body === undefined
              ? ""
              : typeof c.body === "string"
                ? c.body
                : JSON.stringify(c.body),
        },
      });
      write("");
    } catch {
      fail(
        "Supply JSON with a numeric status, headers object and optional body.",
      );
    }
  }
  const totals = useMemo(
    () =>
      entries.map((e) => {
        const { checks, negative } = inspect(e, e.rules);
        return {
          ...Object.fromEntries(
            ["Pass", "Observed", "Review", "Pending", "Fail"].map((k) => [
              k,
              count(checks, k),
            ]),
          ),
          issues: checks
            .filter((c) => ["Fail", "Review", "Pending"].includes(c.result))
            .sort(
              (a, b) =>
                Number(b.result === "Fail") - Number(a.result === "Fail"),
            )
            .slice(0, 20),
          failed: count(checks, "Fail"),
          review: count(checks, "Review"),
          pending: count(checks, "Pending"),
          negative: negative.length,
        };
      }),
    [entries],
  );
  const rows = !entry
    ? []
    : filter === "Negative cases"
      ? report.negative
      : report.checks.filter((c) => filter === "All" || c.result === filter);
  function exportReport() {
    const data = entries.map((e, i) => {
      const { checks, negative } = inspect(e, e.rules);
      return { item: i + 1, method: e.method, checks, negative };
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([fmt(data)], { type: "application/json" }),
    );
    a.download = "I-Secure-validation.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }
  return (
    <div className="audit">
      <article>
        <div className="row">
          <b>Validate API contracts</b>
          <div className="grow" />
          {!entry && (
            <button className="link" onClick={() => load(examples())}>
              Try sample collection
            </button>
          )}
          {entry && (
            <button className="link" onClick={() => load([])}>
              Clear import
            </button>
          )}
        </div>
        <p>
          Drop a Postman v2 collection here or paste a sanitized cURL command.
          Checks run locally. Scripts and requests are never executed on import.
        </p>
        <div
          className="importer"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            upload({ target: { files: e.dataTransfer.files } });
          }}
        >
          <label>
            Collection JSON
            <input
              type="file"
              aria-label="Collection JSON"
              accept=".json,application/json"
              onChange={upload}
            />
          </label>
          <textarea
            aria-label="Validation cURL"
            placeholder="curl -X POST https://api.example.com/orders …"
            spellCheck={false}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
          <button
            className="primary"
            disabled={!raw.trim()}
            onClick={() => {
              try {
                load([curlEntry(raw)]);
              } catch (e) {
                fail(e.message);
              }
            }}
          >
            Validate cURL
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </article>
      {entry && (
        <>
          <Review
            entries={entries}
            totals={totals}
            jump={(i, k) => {
              if (index !== i) {
                edit(null);
                write("");
                fail("");
              }
              select(i);
              setPage(0);
              setFilter(k);
              document.getElementById("pairChecks")?.focus();
            }}
          />
          <article id="pairChecks" tabIndex={-1}>
            <div className="row">
              <b>{entries.length} request / response pairs</b>
              <div className="grow" />
              <button className="link" onClick={exportReport}>
                Export all checks
              </button>
            </div>
            <p>
              {totals.reduce((n, x) => n + x.failed, 0)} failed checks ·{" "}
              {totals.reduce((n, x) => n + x.review, 0)} to review ·{" "}
              {totals.reduce((n, x) => n + x.pending, 0)} responses pending
            </p>
            <select
              aria-label="Imported request"
              value={index}
              onChange={(e) => {
                select(+e.target.value);
                edit(null);
                setPage(0);
                setFilter("All");
                write("");
                fail("");
              }}
            >
              {entries.map((r, i) => (
                <option key={i} value={i}>
                  {i + 1}. {r.method} · {r.name} · {totals[i].failed} failed ·{" "}
                  {totals[i].review} review{" "}
                  {totals[i].pending ? "· pending" : ""}
                </option>
              ))}
            </select>
            <div className="row">
              <b>Validation rules</b>
              <div className="grow" />
              {["GET", "POST"].includes(entry.method) && (
                <button
                  className="link"
                  onClick={() => {
                    try {
                      openRequest(entry);
                    } catch (e) {
                      fail(e.message);
                    }
                  }}
                >
                  Open in request builder →
                </button>
              )}
            </div>
            <p>
              Observed fields come from the input. Confirm your contract below
              to check types and required fields. Each saved example has its own
              rules.
            </p>
            {!!entry.used?.length && (
              <details>
                <summary>
                  Preview resolved request ({entry.used.length} variables)
                </summary>
                <p>
                  Review locally before sharing your screen. Custom headers are
                  excluded from sends.
                </p>
                <pre>
                  {entry.method} {entry.url}
                  {"\n"}
                  {entry.body?.mode === "raw"
                    ? entry.body.raw
                    : fmt(entry.body?.[entry.body?.mode])}
                </pre>
              </details>
            )}
            <details>
              <summary>Edit contract</summary>
              <p>
                Use true for a required header or a string for its exact value.
                Field paths start at $. Rules support type, required, nullable,
                min, max, enum, equals and contains. Bounds apply to numbers or
                lengths. Query values are strings.
              </p>
              <pre>
                {fmt({
                  request: {
                    "$.quantity": { type: "integer", min: 1, max: 100 },
                  },
                  requestHeaders: { "Content-Type": true },
                  response: { "$.success": { type: "boolean", enum: [true] } },
                  responseHeaders: { "Content-Type": true },
                  status: 200,
                })}
              </pre>
              <textarea
                aria-label="Contract rules"
                value={text ?? fmt(entry.rules || {})}
                onChange={(e) => edit(e.target.value)}
                spellCheck={false}
              />
              <div className="row">
                <button
                  className="link"
                  onClick={() =>
                    edit(fmt({ ...report.fields, ...entry.rules }))
                  }
                >
                  Use observed types
                </button>
                <div className="grow" />
                <button className="primary" onClick={saveRules}>
                  Apply rules
                </button>
              </div>
            </details>
            <details>
              <summary>Attach a captured response</summary>
              <p>
                Paste a redacted response using this format. Attaching a
                response replaces the selected example in this tab.
              </p>
              <textarea
                aria-label="Captured response"
                value={capture}
                onChange={(e) => write(e.target.value)}
                placeholder='{"status":200,"headers":{"Content-Type":"application/json"},"body":{"success":true}}'
              />
              <button className="primary" onClick={addResponse}>
                Validate response
              </button>
            </details>
            <div className="tabrow">
              {[
                "All",
                "Fail",
                "Review",
                "Pending",
                "Pass",
                "Observed",
                "Negative cases",
              ].map((k) => (
                <button
                  key={k}
                  aria-pressed={filter === k}
                  onClick={() => {
                    setFilter(k);
                    setPage(0);
                  }}
                >
                  {k}{" "}
                  {k === "All"
                    ? report.checks.length
                    : k === "Negative cases"
                      ? report.negative.length
                      : count(report.checks, k)}
                </button>
              ))}
            </div>
            {filter === "Negative cases" && (
              <p>
                Local field checks only. The listed alternative values were
                rejected by the declared or inferred type rules. No modified
                requests were sent. Inferred rules assume fields are required.
              </p>
            )}
            {!rows.length && <p>No matching checks.</p>}
            {rows.slice(page * 50, page * 50 + 50).map((r, i) => (
              <div className="checkLine" key={i}>
                <span>{label[r.scope] || r.source || "Review"}</span>
                <code>{r.path}</code>
                <b
                  className={
                    r.result === "Fail"
                      ? "Failed"
                      : r.result === "Pass"
                        ? "Passed"
                        : ""
                  }
                >
                  {r.result || r.label}
                </b>
                <span>{r.detail || r.value + " · " + r.reason}</span>
              </div>
            ))}
            {rows.length > 50 && (
              <div className="row">
                <button disabled={!page} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                {page + 1} / {Math.ceil(rows.length / 50)}
                <button
                  disabled={(page + 1) * 50 >= rows.length}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </article>
        </>
      )}
    </div>
  );
}
