import React from "react";
import { inspect } from "./contracts.mjs";
import { summary } from "./results.mjs";
import { examples } from "./Review";
const keys = ["Pass", "Fail", "Review", "Pending", "Observed"];
const areas = {
  request: "Request",
  requestHeaders: "Request headers",
  query: "Query",
  response: "Response",
  responseHeaders: "Response headers",
  limits: "Limits",
};
const colors = ["#149571", "#d14761", "#d38617", "#6954db", "#8793b0"];
export default function Dashboard({
  entries,
  history,
  go,
  sample,
  open,
  icon: I,
}) {
  const totals = keys.map(() => 0),
    groups = {},
    problems = [];
  let negatives = 0;
  entries.forEach((entry, i) => {
    const { checks, negative } = inspect(entry, entry.rules);
    negatives += negative.length;
    for (const c of checks) {
      const j = keys.indexOf(c.result);
      if (j < 0) continue;
      totals[j]++;
      (groups[c.scope] ??= keys.map(() => 0))[j]++;
      if (j === 1 || j === 2) problems.push({ ...c, i });
    }
  });
  problems.sort((a, b) => a.result.localeCompare(b.result));
  const total = totals.reduce((n, x) => n + x, 0);
  const m = summary(history);
  let end = 0;
  const ring = total
    ? "conic-gradient(" +
      totals
        .map(
          (x, i) =>
            colors[i] + " " + end + "% " + (end += (x * 100) / total) + "%",
        )
        .join(",") +
      ")"
    : "#ebeef6";
  return (
    <div className="homeQA">
      <article className="row introQA">
        <div>
          <b>I Secure · API quality</b>
          <p>
            {entries.length
              ? "Evaluate functional behavior, response times, security posture and API descriptions in one workspace."
              : "Import a collection to run assertions, measure response times and review captured traffic."}
          </p>
        </div>
        <div className="grow" />
        {!entries.length && (
          <button className="link" onClick={() => sample(examples())}>
            Load sample data
          </button>
        )}
        <button className="primary" onClick={() => go(4)}>
          <I n="layers" />
          {entries.length ? "Review collection" : "Import collection.json"}
        </button>
      </article>
      <div className="pillarsQA">
        {[
          [
            "01",
            "Functional",
            "Execute selected requests and compare response rules.",
          ],
          [
            "02",
            "Performance",
            "Measure repeated GET response times and latency budgets.",
          ],
          ["03", "Security", "Review captured headers and error details."],
          ["04", "Standards", "Compare requests with an OpenAPI description."],
        ].map(([number, title, detail]) => (
          <button key={title} onClick={() => go(6)}>
            <small>{number} / TEST LAB</small>
            <strong>{title}</strong>
            <span>{detail}</span>
            <em aria-hidden="true">↗</em>
          </button>
        ))}
      </div>
      <div className="tilesQA">
        {[
          ["Examples", entries.length, "layers", 4],
          ["Failed checks", totals[1], "alert", 4],
          ["Negative cases", negatives, "list", 4],
          ["Requests sent", history.length, "pulse", 3],
          ["Within SLA", m.sla === null ? "—" : m.sla + "%", "clock", 3],
        ].map(([label, value, icon, tab]) => (
          <article key={label}>
            <div>
              <button onClick={() => go(tab)}>
                <I n={icon} />
                {label}
              </button>
              <strong>{value}</strong>
            </div>
          </article>
        ))}
      </div>
      <div className="panelsQA">
        <article>
          <h3>Check distribution</h3>
          <div className="chartQA">
            <div style={{ background: ring }}>
              <b>
                {total}
                <small>Checks</small>
              </b>
            </div>
            <section>
              {keys.map((k, i) => (
                <div key={k}>
                  <i style={{ background: colors[i] }} />
                  {k}
                  <b>{totals[i]}</b>
                </div>
              ))}
            </section>
          </div>
        </article>
        <article>
          <h3>Checks by area</h3>
          <div className="matrixQA">
            <table>
              <thead>
                <tr>
                  <th>Area</th>
                  {keys.map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(areas)
                  .filter(([k]) => k !== "limits" || groups[k])
                  .map(([k, name]) => (
                    <tr key={k}>
                      <th>{name}</th>
                      {keys.map((key, j) => (
                        <td
                          key={key}
                          style={{
                            background: groups[k]?.[j]
                              ? colors[j] + "1f"
                              : "#f6f7fb",
                          }}
                        >
                          {groups[k]?.[j] || "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </article>
        <article>
          <div className="row">
            <h3>Checks needing attention</h3>
            <div className="grow" />
            <button className="link" onClick={() => go(4)}>
              Validation →
            </button>
          </div>
          {!problems.length && (
            <p>
              {entries.length
                ? "No failed or review checks. Pending and observed items are counted separately."
                : "Import a collection to see failed checks and review items."}
            </p>
          )}
          {problems.slice(0, 5).map((p, i) => (
            <div key={i}>
              <button className="problemQA" onClick={() => open(p.i, p.result)}>
                <b>{p.result}</b>
                <span>
                  #{p.i + 1} · {p.path}
                  <small>{p.detail}</small>
                </span>
                <I n="arrow" />
              </button>
            </div>
          ))}
        </article>
        <article>
          <h3>Reports</h3>
          <p>
            Run metrics cover the latest 15 attempts in this tab. Collection
            checks use saved examples.
          </p>
          <div className="actionsQA">
            <button onClick={() => go(3)}>
              <I n="bars" />
              Run results · CSV / JSON
            </button>
            <button onClick={() => go(4)}>
              <I n="file" />
              Collection · Text / JSON
            </button>
            <button
              disabled={!total && !history.length}
              onClick={() => window.print()}
            >
              <I n="export" />
              Print overview / Save PDF
            </button>
          </div>
          <p>
            {m.received} responses · {m.errors} without a response · p95{" "}
            {m.p95 === null ? "—" : m.p95 + " ms"}
          </p>
        </article>
      </div>
    </div>
  );
}
