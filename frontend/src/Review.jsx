import React, { useState } from "react";
import { curlEntry } from "./contracts.mjs";
export function examples() {
  return ["Create order", "Update quantity", "Confirm order"].map(
    (name, i) => ({
      ...curlEntry(
        `curl -X POST https://example.invalid/orders -H 'Content-Type: application/json' -d '{"quantity":${i === 1 ? 0 : 2}}'`,
      ),
      name: "Sample · " + name,
      rules: {
        request: { "$.quantity": { type: "integer", min: 1 } },
        response: { "$.success": { type: "boolean" } },
        status: 201,
      },
      response:
        i === 2
          ? undefined
          : {
              code: 201,
              header: [{ key: "Content-Type", value: "application/json" }],
              body: '{"success":true}',
            },
    }),
  );
}
const stages = ["Fail", "Review", "Pending", "Observed", "Pass"];
const tips = [
  "Compare the failed field with its contract.",
  "Check unresolved values and input formats.",
  "Attach a saved response.",
  "Confirm the inferred types in Edit contract.",
  "All recorded checks passed.",
];
export function Review({ entries, totals, jump }) {
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("");
  const [limit, more] = useState(6);
  const ranked = totals
    .map((t, i) => ({ ...t, i, priority: stages.findIndex((s) => t[s] > 0) }))
    .sort((a, b) => a.priority - b.priority || b.Fail - a.Fail);
  const sum = (k) => totals.reduce((n, t) => n + t[k], 0);
  const saved = entries.filter((e) => e.response).length;
  const visible = ranked.filter(
    (t) =>
      (!stage || t[stage]) &&
      (entries[t.i].method + " " + entries[t.i].name)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  function download() {
    const lines = [
      "I Secure | API contract review",
      new Date().toISOString(),
      saved + " of " + entries.length + " examples have responses",
      stages.map((k) => k + " " + sum(k)).join(" / "),
      sum("negative") + " local negative cases",
      "Figures count checks. Observed fields have no confirmed rule. No requests sent by this review.",
    ];
    for (const t of ranked) {
      lines.push(
        "",
        "Example #" +
          (t.i + 1) +
          " | " +
          stages.map((k) => k + " " + t[k]).join(" / "),
        tips[t.priority],
      );
      for (const r of t.issues)
        lines.push(
          [r.result, r.scope, r.path, r.detail]
            .join(" | ")
            .replace(/[\r\n\t]/g, " "),
        );
      if (t.issues.length < t.Fail + t.Review + t.Pending)
        lines.push("First 20 issues shown. See JSON for all checks.");
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([lines.join("\n")], { type: "text/plain" }),
    );
    a.download = "I-Secure-review.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }
  return (
    <article className="reviewBox">
      <div className="overview">
        <div className="row">
          <b>Collection overview</b>
          <div className="grow" />
          <button onClick={download}>Export summary ↓</button>
        </div>
        <div className="stats">
          {stages.map((k) => (
            <button
              key={k}
              aria-pressed={stage === k}
              onClick={() => {
                setStage(stage === k ? "" : k);
                more(6);
              }}
            >
              <strong>{sum(k)}</strong>
              {k}
            </button>
          ))}
        </div>
        <div className="coverage">
          <span style={{ width: (100 * saved) / entries.length + "%" }} />
        </div>
        {saved} of {entries.length} examples have responses · {sum("negative")}{" "}
        local negative cases
      </div>
      <div className="row">
        <b>Review queue ({visible.length})</b>
        <div className="grow" />
        <input
          type="search"
          aria-label="Search examples"
          placeholder="Search name or method"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            more(6);
          }}
        />
      </div>
      <p>
        Choose a check count to filter examples. Open a row to see its checks
        below.
      </p>
      {visible.slice(0, limit).map((t) => {
        const k = stage || stages[t.priority];
        return (
          <button key={t.i} className="queueItem" onClick={() => jump(t.i, k)}>
            <b>
              #{t.i + 1} {entries[t.i].method}
            </b>
            <span>
              {entries[t.i].name}
              <small>{tips[stages.indexOf(k)]}</small>
            </span>
            <strong data-state={k}>
              {k} · {t[k]} →
            </strong>
          </button>
        );
      })}
      {!visible.length && <p>No matching examples.</p>}
      {visible.length > limit && (
        <button className="link" onClick={() => more(limit + 10)}>
          Show more examples
        </button>
      )}
    </article>
  );
}
