import React, { useState } from "react";
import { summary } from "./results.mjs";
const outcome = (r) =>
  r.code === null
    ? "No response"
    : r.checks.every((c) => c[1])
      ? "Passed"
      : "Failed";
export default function Results({ history, inspect }) {
  const [filter, set] = useState("All");
  const rows = history.filter((r) => filter === "All" || filter === outcome(r));
  const m = summary(rows);
  function download(format) {
    const data = rows.map(({ at, method, code, ms, sla, checks }, i) => ({
      time: at,
      method,
      status: code,
      elapsedMs: ms,
      slaMs: sla,
      result: outcome(rows[i]),
      checks,
    }));
    const csv = [
      "Time,Method,HTTP,Elapsed ms,SLA ms,Result,Passed checks,Total checks",
      ...data.map((r) =>
        [
          r.time,
          r.method,
          r.status,
          r.elapsedMs,
          r.slaMs,
          r.result,
          r.checks.filter((c) => c[1]).length,
          r.checks.length,
        ].join(","),
      ),
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([format === "csv" ? csv : JSON.stringify(data, null, 2)], {
        type: format === "csv" ? "text/csv" : "application/json",
      }),
    );
    a.download = "I-Secure-results." + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="actual">
      <div className="row title">
        <h3>Run results</h3>
        <div className="grow" />
        {["csv", "json"].map((f) => (
          <button key={f} disabled={!rows.length} onClick={() => download(f)}>
            {f.toUpperCase()}
          </button>
        ))}
      </div>
      <div className="tabrow">
        {["All", "Passed", "Failed", "No response"].map((k) => (
          <button key={k} aria-pressed={filter === k} onClick={() => set(k)}>
            {k}
          </button>
        ))}
      </div>
      <div className="metrics">
        {[
          ["Responses", m.received],
          ["Passed", m.passed],
          ["Failed", m.received - m.passed],
          ["No response", m.errors],
          ["Avg latency", m.average, " ms"],
          ["p95 latency", m.p95, " ms"],
          ["Within SLA", m.sla, "%"],
        ].map(([k, v, u]) => (
          <article key={k}>
            <small>{k}</small>
            <strong>{v === null ? "—" : v + (u || "")}</strong>
          </article>
        ))}
      </div>
      <article>
        <b>Response times</b>
        <p>
          Newest first · Select a row to inspect its assertions. Timing includes
          reading the response body. Requests without a response are excluded
          from latency and SLA calculations.
        </p>
        {!rows.length && <p>No matching runs yet.</p>}
        {rows.map((r, i) => (
          <button className="resultLine" key={i} onClick={() => inspect(r)}>
            <span>
              {r.method} {r.url}
              <small>
                {r.at} · {r.code === null ? "No HTTP status" : "HTTP " + r.code}
              </small>
            </span>
            <div className="track">
              <i
                style={{
                  background:
                    r.code === null
                      ? "transparent"
                      : r.ms <= r.sla
                        ? "#6b53e5"
                        : "#e28b1d",
                  width:
                    (100 * r.ms) / Math.max(1, ...rows.map((x) => x.ms)) + "%",
                }}
              />
            </div>
            <span>{r.code === null ? "—" : r.ms + " ms"}</span>
            <b>{outcome(r)}</b>
          </button>
        ))}
      </article>
    </div>
  );
}
