import test from "node:test";
import assert from "node:assert/strict";
import { readHar } from "./capture.mjs";
test("HAR import reviews captured headers without retaining request secrets or response body", () => {
  const data = {
    log: {
      entries: [
        {
          time: 92,
          request: {
            method: "GET",
            url: "https://example.invalid/api/items?token=private",
            headers: [{ name: "Authorization", value: "private" }],
          },
          response: {
            status: 500,
            headers: [{ name: "Content-Type", value: "application/json" }],
            content: {
              text: "Traceback (most recent call last) secret private",
            },
          },
        },
      ],
    },
  };
  const [row] = readHar(data);
  assert.equal(row.path, "/api/items");
  assert.equal(row.duration, 92);
  assert.ok(
    row.checks.some((c) => c.name === "Error detail" && c.state === "Review"),
  );
  assert.doesNotMatch(
    JSON.stringify(row),
    /token=|Authorization|secret private/,
  );
  assert.throws(() => readHar({}));
});
