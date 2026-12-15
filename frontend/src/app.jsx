import Workbench from "./Workbench";

import React, { useState as state, useEffect } from "react";
import { createRoot } from "react-dom/client";
import Coach from "./Coach";

import "./style.css";
const paths = {
  shield: "M12 2 3 6v6q1 7 9 10 8-3 9-10V6Z M8 12l3 3 5-6",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  list: "M9 5h12M9 12h12M9 19h12M3 4l1 1 2-2M3 11l1 1 2-2M3 18l1 1 2-2",
  pulse: "M2 12h5l3-9 4 18 3-9h5",
  file: "M5 3h9l5 5v13H5z M14 3v6h5M9 13h6M9 17h5",
  bot: "M4 8h16v12H4z M12 8V4M10 4h4M2 12v4M22 12v4M9 13v2M15 13v2",
  plus: "M12 5v14M5 12h14",
  close: "M5 5l14 14M5 19 19 5",
  down: "M6 9l6 6 6-6",
  export: "M12 3v12M7 10l5 5 5-5M4 16v4h16v-4",
  arrow: "M9 6l6 6-6 6",
  filter: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
  bars: "M4 20v-7M10 20V4M16 20v-9M22 20V7",
  target: "M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l9-9M17 3v4h4",
  code: "M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16",
  clock: "M12 3a9 9 0 1 0 .1 0M12 7v5l3 2",
  alert: "M12 3 2 21h20z M12 10v4m0 3v.2",
  copy: "M9 8h11v13H9z M15 5V3H4v13h2",
  layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
};
function I({ n, s = 17 }) {
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[n]} />
    </svg>
  );
}

function App() {
  const [coach, open] = state(false);
  const [tab, go] = state(5);
  useEffect(() => {
    function close(e) {
      if (e.key === "Escape") open(false);
    }
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  return (
    <>
      <header>
        <button className="brand" onClick={() => go(5)}>
          <span>
            <I n="shield" s={28} />
          </span>
          I Secure
        </button>
        <div className="grow" />
        <button className="assistant" onClick={() => open(true)}>
          <I n="bot" />
          OWASP assistant
        </button>
        <button className="primary" onClick={() => go(3)}>
          <I n="bars" />
          Run results
        </button>
      </header>
      <nav>
        {[
          ["grid", "Dashboard", 5],
          ["pulse", "Test lab", 6],
          ["code", "Request", -1],
          ["target", "Validation", 4],
          ["list", "QA playbooks", 0],
          ["layers", "Check JSON", 1],
          ["file", "Chat history", 2],
          ["bars", "Run results", 3],
        ].map(([n, title, k]) => (
          <button
            aria-label={title}
            title={title}
            key={k}
            onClick={() => go(k)}
            className={tab === k ? "active" : ""}
          >
            <I n={n} s={21} />
          </button>
        ))}
        <button aria-label="Open OWASP guide" onClick={() => open(true)}>
          <I n="bot" s={21} />
        </button>
      </nav>
      <Workbench tab={tab} switchTo={go} icon={I} />
      {coach && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open(false);
          }}
        >
          <aside role="dialog" aria-label="OWASP assistant">
            <div className="row drawerTitle">
              <h2>OWASP assistant</h2>
              <div className="grow" />
              <button aria-label="Close" onClick={() => open(false)}>
                <I n="close" />
              </button>
            </div>
            <Coach initial={0} />
          </aside>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
