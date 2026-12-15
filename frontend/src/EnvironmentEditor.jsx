import React, { useEffect, useRef, useState } from "react";
import { readEnvironment, restricted } from "./environment.mjs";
const blank = (key = "") => ({
  key,
  value: "",
  type: "default",
  enabled: true,
});
export default function EnvironmentEditor({ env, missing, apply, cancel }) {
  const dialog = useRef(null);
  const [name, setName] = useState(env?.name || "My environment");
  const [rows, setRows] = useState(() =>
    env
      ? env.rows.slice()
      : missing.length
        ? missing.filter((k) => !restricted(blank(k))).map((k) => blank(k))
        : [blank()],
  );
  const [query, search] = useState(""),
    [visible, reveal] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    const el = dialog.current;
    if (el.showModal) el.showModal();
    else el.open = true;
    return () => el.close?.();
  }, []);
  function patch(i, next) {
    setRows(rows.map((r, n) => (i === n ? { ...r, ...next } : r)));
    fail("");
  }
  function build() {
    if (!name.trim()) throw Error("Enter an environment name.");
    const seen = new Set();
    for (const row of rows) {
      const k = row.key.trim();
      if (!k || /[{}\r\n]/.test(k))
        throw Error("Enter a variable name without braces for each row.");
      if (row.type !== "secret" && restricted(row))
        throw Error(
          "Remove credentials and secret-like variables before saving.",
        );
      if (row.enabled && row.type !== "secret" && seen.has(k))
        throw Error(
          "Duplicate enabled name: " + k + ". Rename or disable one copy.",
        );
      if (row.enabled && row.type !== "secret") seen.add(k);
    }
    return readEnvironment({ name: name.trim(), values: rows });
  }
  function download() {
    try {
      const next = build();
      const data = {
        name: next.name,
        _postman_variable_scope: "environment",
        values: next.rows.filter((r) => r.type !== "secret"),
      };
      const file = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      if (file.size > 2000000)
        throw Error("Reduce the file to 2 MB before downloading.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download =
        next.name.replace(/[^a-z0-9_-]/gi, "_") + ".postman_environment.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      fail("");
    } catch (e) {
      fail(e.message);
    }
  }
  const filtered = rows
    .map((r, i) => ({ ...r, i }))
    .filter((r) => r.key.toLowerCase().includes(query.toLowerCase()));
  return (
    <dialog
      ref={dialog}
      className="envEditor"
      aria-labelledby="envTitle"
      onCancel={cancel}
    >
      <div className="row">
        <h2 id="envTitle">{env ? "Edit environment" : "New environment"}</h2>
        <div className="grow" />
        <button className="link" onClick={cancel}>
          Cancel
        </button>
      </div>
      <label>
        Environment name
        <input
          aria-label="Environment name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="row">
        <input
          type="search"
          aria-label="Search variables"
          placeholder="Search variables"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <button onClick={() => reveal(!visible)}>
          {visible ? "Hide values" : "Show values"}
        </button>
        <button
          className="link"
          onClick={() => {
            search("");
            setRows([blank(), ...rows]);
            dialog.current.querySelector(".envList").scrollTop = 0;
          }}
        >
          + Add variable
        </button>
      </div>
      <small>
        {filtered.length} of {rows.length} variables · Uncheck to disable.
        Secret-marked and credential-like entries are excluded. Use sanitized
        test data only.
      </small>
      <div className="envList">
        <div className="envItem envHead">
          <span>Use</span>
          <span>Variable</span>
          <span>Value</span>
          <span />
        </div>
        {filtered.map(({ key, value, type, enabled, i }) => {
          const locked = type === "secret";
          return (
            <div className="envItem" key={i}>
              <input
                type="checkbox"
                aria-label={"Enable " + key}
                disabled={locked}
                checked={enabled && !locked}
                onChange={(e) => patch(i, { enabled: e.target.checked })}
              />
              <input
                aria-label={"Variable " + (i + 1)}
                placeholder="baseUrl"
                spellCheck={false}
                disabled={locked}
                value={key}
                onChange={(e) => patch(i, { key: e.target.value })}
              />
              <input
                aria-label={"Value for " + key}
                autoComplete="off"
                spellCheck={false}
                disabled={locked}
                placeholder={locked ? "Excluded" : "Enter value"}
                type={visible ? "text" : "password"}
                value={value}
                onChange={(e) => patch(i, { value: e.target.value })}
              />
              <button
                aria-label={"Remove " + key}
                onClick={() => setRows(rows.filter((_, n) => n !== i))}
              >
                Remove
              </button>
            </div>
          );
        })}
        {!filtered.length && <p>No matching variables.</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      <small>
        Apply changes updates this tab. Download JSON saves an edited copy with
        unmasked values. Your original file stays unchanged.
      </small>
      <div className="row">
        <button className="link" onClick={download}>
          Download JSON
        </button>
        <div className="grow" />
        <button
          className="primary"
          onClick={() => {
            try {
              apply(build());
            } catch (e) {
              fail(e.message);
            }
          }}
        >
          Apply changes
        </button>
      </div>
    </dialog>
  );
}
