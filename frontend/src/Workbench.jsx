import TestLab from "./TestLab";
import EnvironmentEditor from "./EnvironmentEditor";
import { readEnvironment, resolveRequests } from "./environment.mjs";
import Dashboard from "./Dashboard";
import { Validation } from "./Validation";
import { curlEntry, inspect, toDraft } from "./contracts.mjs";
import React, { useState, useRef } from "react";
import { parse } from "./request.mjs";
import { validate, localEngine } from "./results.mjs";
import Results from "./Results";
import Studio from "./Studio";
const pretty = (x) => JSON.stringify(x, null, 2);
const initial = {
  method: "GET",
  url: localEngine ? location.origin + "/api/playbooks?module=OCR" : "",
  payload: "",
  mime: "application/json",
  fileKey: "file",
  expected: localEngine
    ? '{"count":1,"cases":[{"title":"","steps":"","expected":""}]}'
    : "",
  code: 200,
  sla: 1500,
  exact: false,
};
const types = [
  "application/json",
  "application/x-www-form-urlencoded",
  "multipart/form-data",
  "text/plain",
  "application/xml",
];
export default function Workbench({ tab, switchTo, icon: I }) {
  const [d, set] = useState(initial),
    [view, show] = useState("Body"),
    [curl, paste] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [result, display] = useState(null),
    [history, log] = useState([]),
    [chats, save] = useState([]),
    [file, attach] = useState(null),
    [importing, toggle] = useState(false),
    [answer, change] = useState("Assertions");
  const [entries, replace] = useState([]),
    [index, select] = useState(0);
  const [focusCheck, focus] = useState(null);
  const [linked, link] = useState(null);
  const [env, setEnv] = useState(null),
    [envError, setEnvError] = useState(""),
    [reading, read] = useState(false);
  const [editingEnv, editEnv] = useState(false);
  const envDraft = useRef(false);
  function changeEnvironment(next) {
    const rows = resolveRequests(entries, next);
    if (envDraft.current) {
      set(initial);
      attach(null);
      display(null);
      fail("Environment changed. Reopen the example from Validation.");
      envDraft.current = false;
    }
    setEnv(next);
    replace(rows);
    link(null);
    setEnvError("");
  }
  async function importEnvironment(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    read(true);
    try {
      if (file.size > 2000000) throw Error("Select an environment under 2 MB.");
      changeEnvironment(
        readEnvironment(JSON.parse((await file.text()).replace(/^\uFEFF/, ""))),
      );
    } catch (err) {
      setEnvError(
        err instanceof SyntaxError ? "Invalid environment JSON." : err.message,
      );
    } finally {
      read(false);
    }
  }
  const unresolvedNames = [...new Set(entries.flatMap((x) => x.missing || []))];
  const usedNames = new Set(entries.flatMap((x) => x.used || []));
  function openRequest(entry) {
    const draft = toDraft(entry);
    envDraft.current = !!entry.used?.length;
    if (!types.includes(draft.mime))
      throw Error("This media type is only available for inspection.");
    set({
      ...initial,
      ...draft,
      expected: "",
      code: entry.rules?.status || 200,
    });
    attach(null);
    show("Body");
    display(null);
    toggle(false);
    link(entry);
    switchTo(-1);
    fail(
      "Review the URL and body before sending. Custom headers and credentials are excluded.",
    );
  }
  const controller = useRef(null);
  const update = (patch) => {
    if (
      ["method", "payload", "url", "mime"].some((k) => Object.hasOwn(patch, k))
    )
      link(null);
    set({ ...d, ...patch });
    fail("");
  };
  function load() {
    try {
      const [imported] = resolveRequests([curlEntry(curl)], env);
      replace([imported]);
      select(0);
      link(null);
      if (curl.includes("{{")) {
        openRequest(imported);
        paste("");
        return;
      }
      envDraft.current = false;
      const draft = {},
        t = parse(curl, draft);
      if (!["GET", "POST"].includes(t.method))
        throw Error("Use a GET or POST request for this functional workspace.");
      const mime = t.headers["content-type"] || "application/json";
      if (!types.includes(mime)) throw Error("Unsupported body format.");
      set({
        ...initial,
        ...draft,
        method: t.method,
        mime,
        fileKey: draft.fileKey || "file",
        requiresFile: !!draft.fileKey,
        expected: "",
      });
      link(imported);
      attach(null);
      paste("");
      toggle(false);
      show("Body");
      display(null);
      fail(
        Object.keys(t.headers).some((k) => k !== "content-type") ||
          t.auth !== "None"
          ? "Imported method, URL and body. Custom headers and credentials were excluded."
          : "",
      );
    } catch (e) {
      fail(e.message);
    }
  }
  async function record(value, code, ms, headers) {
    let data = value,
      valid = true;
    try {
      data = JSON.parse(value);
    } catch {
      valid = false;
    }
    const checks = [
      ["HTTP status " + d.code, code === Number(d.code)],
      ["Latency ≤ " + d.sla + " ms", ms <= Number(d.sla)],
    ];
    if (d.expected.trim()) {
      const issues = valid
        ? await validate(JSON.parse(d.expected), data, d.exact).catch((e) => [
            "Contract check unavailable · " + e.message,
          ])
        : ["Expected a JSON response"];
      if (issues.length) checks.push(...issues.map((x) => [x, false]));
      else checks.push(["JSON contract matched", true]);
    }
    if (linked) {
      const captured = {
        ...linked,
        response: {
          code,
          body: value,
          header: Object.entries(headers).map(([key, value]) => ({
            key,
            value,
          })),
        },
      };
      const audit = inspect(captured, captured.rules);
      const checksForResponse = audit.checks.filter(
        (x) =>
          x.scope.startsWith("response") && ["Pass", "Fail"].includes(x.result),
      );
      for (const x of checksForResponse)
        checks.push([
          x.scope + " · " + x.path + " · " + x.detail,
          x.result === "Pass",
        ]);
      replace((prev) => prev.map((x) => (x === linked ? captured : x)));
      link((prev) => (prev === linked ? captured : prev));
    }
    const item = {
      method: d.method,
      url: d.url,
      code,
      ms,
      checks,
      headers,
      body: valid ? pretty(data) : value,
      sla: Number(d.sla),
      at: new Date().toLocaleTimeString(),
    };
    display(item);
    log((prev) => [item, ...prev].slice(0, 15));
    change("Assertions");
  }
  async function send() {
    fail("");
    wait(true);
    display(null);
    let timer, start;
    try {
      if (d.expected.trim()) JSON.parse(d.expected);
      if (!(d.sla > 0 && d.code >= 100 && d.code < 600))
        throw Error("Set a valid HTTP status and a positive latency budget.");
      if (/\{\{[^{}]+\}\}/.test(d.url + " " + d.payload))
        throw Error("Resolve variables before sending.");
      const url = new URL(d.url);
      if (
        (!(
          localEngine &&
          url.origin === location.origin &&
          url.pathname === "/api/playbooks" &&
          d.method === "GET"
        ) &&
          url.protocol !== "https:") ||
        url.username ||
        url.password ||
        [...url.searchParams.keys()].some((k) =>
          /token|secret|key|password|signature|auth/i.test(k),
        )
      )
        throw Error("Use an HTTPS test URL without credentials.");
      let body,
        headers = { Accept: "application/json" };
      if (d.method === "POST") {
        if (d.mime === "multipart/form-data") {
          body = new FormData();
          for (const [k, v] of new URLSearchParams(d.payload))
            body.append(k, v);
          if (!file && d.requiresFile)
            throw Error("Choose the file for the imported field.");
          if (file) {
            if (!file.size) throw Error("Select a nonempty test file.");
            body.append(d.fileKey, file);
          }
        } else {
          if (d.mime === "application/json" && d.payload) JSON.parse(d.payload);
          body = d.payload;
          headers["Content-Type"] = d.mime;
        }
      }
      controller.current = new AbortController();
      timer = setTimeout(() => controller.current.abort(), 30000);
      start = performance.now();
      const res = await fetch(url.href, {
        method: d.method,
        headers,
        body,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: controller.current.signal,
        cache: "no-store",
      });
      const text = await res.text();
      await record(
        text,
        res.status,
        Math.round(performance.now() - start),
        Object.fromEntries(res.headers),
      );
    } catch (e) {
      if (start !== undefined) {
        const failed = {
          url: d.url,
          method: d.method,
          at: new Date().toLocaleTimeString(),
          code: null,
          ms: Math.round(performance.now() - start),
          sla: Number(d.sla),
          headers: {},
          body: "No readable response",
          checks: [
            [
              e.name === "AbortError"
                ? "Cancelled or timed out"
                : "No readable response",
              false,
            ],
          ],
        };
        display(failed);
        log((prev) => [failed, ...prev].slice(0, 15));
        change("Assertions");
      }
      fail(
        e instanceof SyntaxError
          ? "Check the JSON syntax in your request and assertions."
          : e.name === "AbortError"
            ? "Request cancelled or timed out."
            : e instanceof TypeError
              ? "No readable response. Verify the HTTPS URL, connection and browser CORS permissions. The request may already have reached the server."
              : e.message,
      );
    } finally {
      clearTimeout(timer);
      wait(false);
    }
  }
  const input = (name, label, type = "text") => (
    <label>
      {label}
      <input
        type={type}
        value={d[name]}
        onChange={(e) => update({ [name]: e.target.value })}
      />
    </label>
  );
  const passed = result?.checks.filter((c) => c[1]).length;
  return (
    <main className="bench">
      <div className="row title">
        <h1>API quality platform</h1>
        <div className="grow" />
        <span className="engineBadge">
          {localEngine ? "Local Java engine" : "Browser engine"}
        </span>
      </div>
      <div className="workspaceTabs">
        <button aria-pressed={tab === 6} onClick={() => switchTo(6)}>
          Test lab
        </button>
        <button aria-pressed={tab === 5} onClick={() => switchTo(5)}>
          Dashboard
        </button>
        {[
          "Request",
          "QA playbooks",
          "Check JSON",
          "Chat history",
          "Run results",
          "Validation",
        ].map((x, i) => (
          <button
            key={x}
            aria-pressed={i === tab + 1}
            onClick={() => switchTo(i - 1)}
          >
            {x}
          </button>
        ))}
      </div>
      {[5, 4, -1].includes(tab) && (
        <div className="envBar">
          <div className="row">
            <I n="layers" />
            <b>{env ? env.name : "Postman environment"}</b>
            {env && (
              <span>
                {env.values.size} of {env.total} available · {usedNames.size}{" "}
                matched
              </span>
            )}
            <div className="grow" />
            <button
              className="link"
              disabled={busy || reading}
              onClick={() => editEnv(true)}
            >
              {env ? "Edit environment" : "New environment"}
            </button>
            <label className="envPicker">
              {env ? "Replace environment" : "Upload environment"}
              <input
                type="file"
                aria-label="Postman environment JSON"
                disabled={busy || reading}
                accept=".json,application/json"
                onChange={importEnvironment}
              />
            </label>
            {env && (
              <button
                className="link"
                disabled={busy || reading}
                onClick={() => changeEnvironment(null)}
              >
                Clear environment
              </button>
            )}
          </div>
          <small>
            Use a sanitized .postman_environment.json file. Values stay in this
            tab until you send a request. Review the URL and body before
            sending. Changing environments resets linked drafts.
          </small>
          {unresolvedNames.length > 0 && (
            <details>
              <summary>{unresolvedNames.length} unresolved variables</summary>
              {unresolvedNames.map((k) => "{{" + k + "}}").join(", ")}
            </details>
          )}
          {editingEnv && (
            <EnvironmentEditor
              env={env}
              missing={unresolvedNames}
              cancel={() => editEnv(false)}
              apply={(next) => {
                changeEnvironment(next);
                editEnv(false);
              }}
            />
          )}
          {envError && <p role="alert">{envError}</p>}
        </div>
      )}
      {tab === 6 ? (
        <TestLab entries={entries} goValidation={() => switchTo(4)} />
      ) : tab === 5 ? (
        <Dashboard
          entries={entries}
          history={history}
          icon={I}
          go={switchTo}
          sample={(rows) => {
            replace(rows);
            link(null);
            select(0);
          }}
          open={(i, k) => {
            select(i);
            focus(k);
            switchTo(4);
          }}
        />
      ) : tab === 4 ? (
        <Validation
          environment={env}
          initialFilter={focusCheck}
          clearFocus={focus}
          entries={entries}
          index={index}
          select={select}
          replace={(next) => {
            const previous = entries.indexOf(linked);
            link(
              previous >= 0 &&
                next[previous]?.body === linked.body &&
                next[previous]?.headers === linked.headers
                ? next[previous]
                : null,
            );
            replace(next);
          }}
          openRequest={openRequest}
        />
      ) : tab === 3 ? (
        <Results
          history={history}
          inspect={(item) => {
            display(item);
            change("Assertions");
            switchTo(-1);
          }}
        />
      ) : tab !== -1 ? (
        <article>
          <Studio tab={tab} chats={chats} setChats={save} />
        </article>
      ) : (
        <>
          <article className="composer">
            <div className="row">
              <b>Request builder</b>
              <button className="link" onClick={() => switchTo(4)}>
                Import collection.json
              </button>
              <div className="grow" />
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  toggle(!importing);
                  fail("");
                }}
              >
                <I n="code" />
                {importing ? "Close import" : "Import cURL"}
              </button>
            </div>
            {importing && (
              <div className="drop">
                <textarea
                  placeholder="Paste a sanitized cURL command"
                  value={curl}
                  onChange={(e) => paste(e.target.value)}
                />
                <button
                  className="link"
                  onClick={() => {
                    try {
                      replace(resolveRequests([curlEntry(curl)], env));
                      select(0);
                      link(null);
                      paste("");
                      toggle(false);
                      switchTo(4);
                    } catch (e) {
                      fail(e.message);
                    }
                  }}
                >
                  Validate locally
                </button>
                <button className="primary" onClick={load}>
                  Load request
                </button>
              </div>
            )}
            <fieldset disabled={busy}>
              <div className="row address">
                <select
                  aria-label="HTTP method"
                  value={d.method}
                  onChange={(e) => {
                    update({ method: e.target.value, expected: "" });
                    show("Body");
                  }}
                >
                  <option>GET</option>
                  <option>POST</option>
                </select>
                <input
                  placeholder="Enter your HTTPS API URL"
                  aria-label="Request URL"
                  value={d.url}
                  onChange={(e) =>
                    update({
                      url: e.target.value,
                      expected:
                        d.expected === initial.expected ? "" : d.expected,
                    })
                  }
                />
                <button className="primary" onClick={send}>
                  Send request <I n="arrow" />
                </button>
              </div>
            </fieldset>
            <div className="row">
              <small>
                One browser request to the displayed URL. Use authorized test
                data only. Cookies and credentials are excluded.{" "}
                {localEngine &&
                  "JSON comparison runs on your local Java server."}
              </small>
              {busy && (
                <button onClick={() => controller.current?.abort()}>
                  Cancel
                </button>
              )}
            </div>
            {error && <p role="alert">{error}</p>}
            {linked && (
              <button
                className="link"
                onClick={() => {
                  select(entries.indexOf(linked));
                  switchTo(4);
                }}
              >
                View imported field checks and negative cases →
              </button>
            )}
          </article>
          <div className="workgrid">
            <article>
              <div className="tabrow">
                {["Body", "Headers", "Assertions"].map((k) => (
                  <button
                    key={k}
                    aria-pressed={k === view}
                    onClick={() => show(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <fieldset disabled={busy}>
                {view === "Body" ? (
                  d.method === "GET" ? (
                    <>
                      <h3>Query parameters</h3>
                      <p>
                        Edit the query string in the URL. Parameters are decoded
                        below.
                      </p>
                      <pre>
                        {[
                          ...new URLSearchParams(
                            d.url.split("?").slice(1).join("?").split("#")[0],
                          ),
                        ]
                          .map(([k, v]) => k + " = " + v)
                          .join("\n") || "No query parameters"}
                      </pre>
                    </>
                  ) : (
                    <>
                      <label>
                        Content type
                        <select
                          value={d.mime}
                          onChange={(e) => update({ mime: e.target.value })}
                        >
                          {types.map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                      </label>
                      <textarea
                        aria-label="Request body"
                        value={d.payload}
                        onChange={(e) => update({ payload: e.target.value })}
                        placeholder={
                          d.mime.includes("form")
                            ? "name=value&other=value"
                            : "Request body"
                        }
                      />
                      {d.mime === "multipart/form-data" && (
                        <>
                          {input("fileKey", "File field")}
                          <input
                            type="file"
                            onChange={(e) => attach(e.target.files[0])}
                          />
                          <small>{file?.name || "No file selected"}</small>
                        </>
                      )}
                    </>
                  )
                ) : view === "Headers" ? (
                  <>
                    <h3>Request headers</h3>
                    <pre>
                      Accept: application/json
                      {d.method === "POST" ? "\nContent-Type: " + d.mime : ""}
                    </pre>
                    <p>
                      Choose the content type under Body. The browser supplies
                      multipart boundaries.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="row">
                      {input("code", "Expected HTTP status", "number")}
                      {input("sla", "SLA (ms)", "number")}
                    </div>
                    <label>
                      Expected JSON example
                      <textarea
                        value={d.expected}
                        placeholder="Leave empty to skip schema checks"
                        onChange={(e) => update({ expected: e.target.value })}
                      />
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={d.exact}
                        onChange={(e) => update({ exact: e.target.checked })}
                      />{" "}
                      Match literal values
                    </label>
                    <p>
                      Required keys, types and the top-level success value are
                      checked together. Extra keys are allowed.
                    </p>
                  </>
                )}
              </fieldset>
              <div className="budget">
                <b>Active assertions</b>
                <p>
                  HTTP {d.code}　·　≤ {d.sla} ms　
                  {d.expected.trim() ? "·　JSON contract" : ""}
                </p>
                <button className="link" onClick={() => show("Assertions")}>
                  Edit assertions →
                </button>
              </div>
            </article>
            <article>
              <div className="row">
                <b>Response</b>
                <div className="grow" />
                {result && (
                  <span className="engineBadge">
                    {result.code === null
                      ? "No response"
                      : "HTTP " + result.code}
                    · {result.ms} ms
                  </span>
                )}
              </div>
              {!result ? (
                <div className="nothing">
                  <I n="pulse" s={36} />
                  <h3>{busy ? "Waiting for response…" : "Ready to test"}</h3>
                  <p>
                    Send a request to see the response, timing and assertion
                    results. You can also check saved response files under Check
                    JSON.
                  </p>{" "}
                </div>
              ) : (
                <>
                  <p>
                    {result.url} · {result.at}
                  </p>
                  <div className="tabrow">
                    {["Assertions", "Body", "Headers"].map((k) => (
                      <button
                        key={k}
                        aria-pressed={answer === k}
                        onClick={() => change(k)}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                  {answer === "Assertions" ? (
                    <>
                      <h3>
                        {passed} / {result.checks.length} passed
                      </h3>
                      {result.checks.map(([name, ok], i) => (
                        <div className="line" key={i}>
                          <b className={ok ? "Passed" : "Failed"}>
                            {ok ? "Pass" : "Fail"}
                          </b>{" "}
                          {name}
                        </div>
                      ))}
                    </>
                  ) : (
                    <pre>
                      {answer === "Body" ? result.body : pretty(result.headers)}
                    </pre>
                  )}
                  <button
                    onClick={() => {
                      const a = document.createElement("a");
                      a.href = URL.createObjectURL(
                        new Blob(
                          [
                            pretty({
                              at: result.at,
                              method: result.method,
                              status: result.code,
                              latency: result.ms,
                              checks: result.checks,
                            }),
                          ],
                          { type: "application/json" },
                        ),
                      );
                      a.download = "assertions.json";
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                    }}
                  >
                    Export assertions
                  </button>
                </>
              )}
            </article>
          </div>
          <article>
            <div className="row">
              <b>Run history · {history.length}</b>
              <div className="grow" />
              <button
                className="link"
                onClick={() => {
                  log([]);
                  display(null);
                }}
              >
                Clear history
              </button>
            </div>
            {!history.length && (
              <p>
                The last 15 responses stay in this tab until cleared or
                reloaded.
              </p>
            )}
            {history.map((x, i) => (
              <button
                className="historyLine"
                key={i}
                onClick={() => {
                  display(x);
                  change("Assertions");
                }}
              >
                {x.at}　{x.method}　{x.url}　·　{x.code ?? "No response"}　·　
                {x.ms} ms
              </button>
            ))}
          </article>
        </>
      )}
    </main>
  );
}
