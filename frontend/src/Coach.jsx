import bot from "./vendor/peekobot.js";
import React, { useState } from "react";
const sources = [
  [
    "A01",
    "Broken Access Control",
    "https://top10.owasp.org/2025/A01_2025-Broken_Access_Control/",
  ],
  [
    "A02",
    "Security Misconfiguration",
    "https://top10.owasp.org/2025/A02_2025-Security_Misconfiguration/",
  ],
  [
    "A03",
    "Software Supply Chain Failures",
    "https://top10.owasp.org/2025/A03_2025-Software_Supply_Chain_Failures/",
  ],
  [
    "A04",
    "Cryptographic Failures",
    "https://top10.owasp.org/2025/A04_2025-Cryptographic_Failures/",
  ],
  ["A05", "Injection", "https://top10.owasp.org/2025/A05_2025-Injection/"],
  [
    "A06",
    "Insecure Design",
    "https://top10.owasp.org/2025/A06_2025-Insecure_Design/",
  ],
  [
    "A07",
    "Authentication Failures",
    "https://top10.owasp.org/2025/A07_2025-Authentication_Failures/",
  ],
  [
    "A08",
    "Software or Data Integrity Failures",
    "https://top10.owasp.org/2025/A08_2025-Software_or_Data_Integrity_Failures/",
  ],
  [
    "A09",
    "Security Logging and Alerting Failures",
    "https://top10.owasp.org/2025/A09_2025-Security_Logging_and_Alerting_Failures/",
  ],
  [
    "A10",
    "Mishandling of Exceptional Conditions",
    "https://top10.owasp.org/2025/A10_2025-Mishandling_of_Exceptional_Conditions/",
  ],
];
const notes = [
  [
    "role tenant permission authorization ownership privilege",
    "Users may see or change records outside their scope.",
    "Deny access by default and enforce ownership rules on the server.",
    "Approved role and tenant permissions matrix",
  ],
  [
    "configuration headers mime nosniff frame clickjacking default debug cors",
    "Environment settings can expose unnecessary features or information.",
    "Use a repeatable configuration baseline and disable debug output in production.",
    "Reviewed deployment configuration",
  ],
  [
    "dependencies dependency sbom package maven npm patch",
    "An application inherits risks from components and the build process.",
    "Inventory direct and indirect dependencies and assign an owner for updates.",
    "Versioned component inventory and patch schedule",
  ],
  [
    "crypto key encryption tls sensitive privacy",
    "Sensitive information may lack protection in storage or transit.",
    "Classify sensitive fields, minimize retention and use managed keys and modern encryption.",
    "Data classification and key rotation policy",
  ],
  [
    "xss sql nosql database encoding input query",
    "Interpreters can treat untrusted input as instructions.",
    "Bind values in database queries and encode output for its rendering context.",
    "Documented query binding and rendering standards",
  ],
  [
    "design limits quotas rate workflow model business",
    "A workflow may omit a control even when its implementation matches the design.",
    "Define business limits, trust boundaries and safe state transitions during design.",
    "Approved threat model and workflow diagram",
  ],
  [
    "login identity mfa password jwt bearer session auth token",
    "Weak identity controls undermine trust in user accounts.",
    "Use strong authentication, MFA where appropriate, and a documented session lifecycle.",
    "Identity policy and account recovery requirements",
  ],
  [
    "signature signed trusted integrity artifact update",
    "Software or data may change between creation and use.",
    "Verify origin and integrity before accepting artifacts or updates.",
    "Signed release and provenance records",
  ],
  [
    "logs alerts events audit monitoring",
    "Missing or noisy signals can delay incident response.",
    "Record meaningful events without secrets and route actionable alerts to an owner.",
    "Redacted event example and escalation policy",
  ],
  [
    "exceptions failure errors stack trace timeout rollback recovery",
    "Unexpected conditions can leave partial changes or reveal internal details.",
    "Define rollback behavior, return safe errors and retain private diagnostic references.",
    "Failure recovery plan and error contract",
  ],
];
const topics = sources.map(([id, title, url], i) => ({
  id,
  title,
  url,
  keys: notes[i][0],
  risk: notes[i][1],
  control: notes[i][2],
  evidence: notes[i][3],
}));
const key = "isecure.training.v1";
function read() {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}
const dialog = {
  home: {
    text: "Which OWASP risk would you like to review?",
    options: topics.map((t) => ({ text: t.id + " · " + t.title, next: t.id })),
  },
};
for (const t of topics) {
  const back = [
    { text: "Read OWASP ↗", url: t.url },
    { text: "All topics", next: "home" },
  ];
  dialog[t.id] = {
    text: t.id + " · " + t.title + "\n" + t.risk,
    options: [
      { text: "Recommended control", next: t.id + "c" },
      { text: "Review evidence", next: t.id + "e" },
      ...back,
    ],
  };
  dialog[t.id + "c"] = {
    text: t.control,
    options: [{ text: "Review evidence", next: t.id + "e" }, ...back],
  };
  dialog[t.id + "e"] = {
    text: t.evidence,
    options: [{ text: "Recommended control", next: t.id + "c" }, ...back],
  };
}
function Conversation({ item }) {
  React.useEffect(() => bot(dialog, item?.id || "home"), [item]);
  return (
    <div id="peekobot-container">
      <div id="peekobot-inner">
        <div aria-live="polite" id="peekobot" />
      </div>
    </div>
  );
}
export default function Coach({ initial }) {
  const [stats, save] = useState(read),
    [input, set] = useState(""),
    [chat, update] = useState(initial ? [{ item: topics[initial - 1] }] : []),
    [quiz, Q] = useState(null),
    [stored, mark] = useState(true);
  function ask(q) {
    const words =
      q
        .toLowerCase()
        .match(/[a-z0-9]+/g)
        ?.filter((w) => w.length > 2) || [];
    const rank = topics
      .map((t) => [
        t,
        words.reduce(
          (s, w) =>
            s +
            (t.id.toLowerCase() === w
              ? 20
              : (t.title + " " + t.keys).toLowerCase().split(" ").includes(w)
                ? 1
                : 0),
          0,
        ),
      ])
      .sort((a, b) => b[1] - a[1]);
    update([{ q, item: rank[0][1] ? rank[0][0] : null }, ...chat.slice(0, 1)]);
    set("");
    Q(null);
  }
  function next() {
    const score = (t) =>
      (stats[t.id]?.correct || 0) * 2 - (stats[t.id]?.miss || 0);
    const t = [...topics]
      .filter((t) => t !== quiz?.t)
      .sort((a, b) => score(a) - score(b))[0];
    Q({
      t,
      choices: [
        t,
        ...topics
          .filter((x) => x !== t)
          .sort(() => Math.random() - 0.5)
          .slice(0, 2),
      ].sort(() => Math.random() - 0.5),
    });
  }
  function answer(choice) {
    const t = quiz.t,
      k = t === choice ? "correct" : "miss",
      old = stats[t.id] || {};
    const data = { ...stats, [t.id]: { ...old, [k]: (old[k] || 0) + 1 } };
    save(data);
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      mark(false);
    }
    Q({ ...quiz, choice });
  }
  return (
    <div className="coach">
      <p>
        Ask about an OWASP Top 10 (2025) category or choose a topic. This local
        guide matches keywords to reviewed notes. It cannot assess an endpoint.
      </p>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <input
          required
          placeholder="Ask about JWT, tenant access, A03…"
          value={input}
          onChange={(e) => set(e.target.value)}
        />
        <button className="primary">Ask</button>
      </form>
      <div className="row training">
        <button onClick={next}>Practice</button>
        <span>
          {topics.filter((t) => stats[t.id]?.correct).length} / 10 answered
          correctly
        </span>
        <button
          onClick={() => {
            save({});
            Q(null);
            try {
              localStorage.removeItem(key);
            } catch {}
          }}
        >
          Reset
        </button>
      </div>
      <small>
        Missed topics return sooner. Scores stay{" "}
        {stored ? "in this browser" : "in this tab only"}.
      </small>
      {quiz && (
        <section>
          <b>Which control fits {quiz.t.title}?</b>
          {quiz.choices.map((c) => (
            <button
              key={c.id}
              disabled={!!quiz.choice}
              onClick={() => answer(c)}
            >
              {c.control}
            </button>
          ))}
          {quiz.choice && (
            <p>
              {quiz.choice === quiz.t ? "Correct." : "Review this one."}{" "}
              {quiz.t.control}
            </p>
          )}
          <button onClick={next}>Next question →</button>
        </section>
      )}
      {chat[0]?.q && (
        <p>
          {chat[0].q}{" "}
          {!chat[0].item && " · No matching topic. Try a category below."}
        </p>
      )}
      <Conversation key={chat[0]?.q} item={chat[0]?.item} />
      <p>
        Adapted from{" "}
        <a href="https://top10.owasp.org/2025/">OWASP Top 10:2025</a> by OWASP
        contributors. Notes and practice questions are shared under{" "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">
          CC BY-SA 4.0
        </a>
        .
      </p>
    </div>
  );
}
