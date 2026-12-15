# I Secure — API quality platform

One Git repository contains both parts of I Secure. Run the commands below from the repository root.

- `frontend/` contains the React source, browser tests, HTML entry point, npm lockfile and standalone bundler.
- `backend/` contains the Java 17 server, Maven build, contract runner, tests and shared QA playbooks.

Build the frontend first. Maven packages its assets in the same JAR as the backend. In Eclipse, import `backend/pom.xml` as an existing Maven project.

## Start

The release ZIP contains a prebuilt Java 17 JAR and a standalone browser client.
From the extracted isecure folder use:

```sh
java -jar backend/target/isecure.jar
```

On Mac you can also run `zsh Start-I-Secure.command`. Open http://127.0.0.1:8765 and press **Send request**. The initial GET reads the local QA playbook API, filters its records by module, and checks the returned HTTP status, elapsed time and nested case fields. This endpoint serves the project’s own playbooks. No external API is called until you choose one. Stop with Control-C. An optional port number can follow the JAR name.

Alternatively open frontend/I-Secure.html in a browser. It starts with a blank URL and checks JSON in JavaScript. The Java server is unnecessary for this mode.

## From a fresh Git checkout

Use JDK 17+, Maven 3.9+, and Node 22.13+ or 24 with npm.

```sh
./build.sh
```

React assets must be built before Maven packaging. The Java tests exercise the contract runner and case library. The UI tests use jsdom, controlled HTTP responses and the packaged Java assertion engine. They do not verify remote availability.

## Test a request

* Add request tabs or paste a cURL command. Edit GET, HEAD, POST, PUT, PATCH, DELETE or OPTIONS, URL query parameters, body and custom headers. Review the destination and inputs before sending. Mutating methods can change records.
* Browser execution sends one request at a time over HTTPS. It supports JSON, text, XML, URL-encoded bodies and one multipart file. Choose files locally after import. Custom headers, including authorization headers that you enter or import, are sent. Browser cookies are omitted. Browser CORS and forbidden header rules apply; a missing readable response does not establish that the server did not process the request.
* Under Assertions choose a status, SLA in ms, response header presence or exact value, and an optional JSON example. All supplied keys are required. Extra keys are allowed. One array element describes every element of a nonempty returned array. Other arrays require matching lengths. Root success must match. Exact mode also checks literal values. Use strings for identifiers that exceed JavaScript integer precision.
* In Java mode the browser passes expected and actual JSON to the local /api/check service. Elapsed time covers the HTTP response through body read, excluding contract validation. The server does not proxy external requests.
* Run results uses the latest 15 attempts in the current tab. Select a row for details. No-response attempts are excluded from latency, nearest-rank p95 and SLA. Export the filtered selection as JSON or CSV. Clear history in Request. The app does not assign security ratings or generate test outcomes.
* Check JSON compares one or multiple saved response files against a shared example. The browser batch input allows 5 MB per response. Java HTTP comparison requests have a 12 MiB total limit.
* QA playbooks contains 24 draft cases with a 16-column CSV export. Chat history searches matching testing conversations in an exported conversations.json in browser memory. Reload to discard them. This does not train a model.

## Run file-based regression checks

Use a shared expected JSON file or a folder containing one expected file per actual filename. The CLI makes no network requests. For example:

```sh
java -jar backend/target/isecure.jar --check expected.json actual/*.json
java -jar backend/target/isecure.jar --check --exact expected/ actual/*.json > checks.json
```

Each file gets a separate result. Missing or invalid inputs fail their case. The runner continues after a failure and returns 0 for an all-pass run, 1 for failed checks or 2 for missing arguments. Keep expected and actual files separate. For long numeric IDs the Java CLI compares JSON numbers using decimal arithmetic in exact mode.

## Credits

The assistant uses an adapted copy of [Peekobot](https://github.com/Peekobot/peekobot), MIT license in frontend/src/vendor/LICENSE. Changes include React lifecycle handling, plain text rendering and scoped topic choices.

The category notes and quiz in frontend/src/Coach.jsx are adapted from [OWASP Top 10:2025](https://top10.owasp.org/2025/) by OWASP contributors under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Each category links to its source. The guide is educational.

## Collection and cURL validation

Choose Validation to load a Postman v2 collection JSON file or paste a sanitized cURL command. Collection inspection is local. Disabled entries are ignored. No Postman scripts, credentials, auth helpers or environment lookups run. Review unresolved variables before using the request builder. Files are limited to 10 MB and 1,000 request/response pairs. Split large collections if the UI reports truncation.

Each saved response is paired with the parent request. If no response exists the result is Pending. Attach a captured response as an object with numeric status, headers and body, or open a supported request in the builder, review it and send once. The browser exposes only a subset of response headers under CORS. The builder sends enabled custom headers, including an imported authorization header. It omits browser cookies. Editing the URL, method, body or media type detaches the request from its original checks.

Use Edit contract to set explicit rules per selected example. For instance:

```json
{
  "request": {"$.quantity": {"type":"integer","min":1,"max":100}},
  "query": {"$.currency": {"type":"string","enum":["INR","USD"]}},
  "requestHeaders": {"Content-Type": true},
  "response": {"$.success": {"type":"boolean","enum":[true]}},
  "responseHeaders": {"Content-Type":true},
  "status": 201
}
```

Header names are case-insensitive. The value true requires a nonempty header and a string compares its trimmed value. Fields are required by default. Use required=false for optional fields and nullable=true for nullable values. Paths use explicit indexes such as $.items[0].quantity. Query values are strings. Observed fields have no approved contract yet.

Negative cases are local rule evaluations for JSON scalar fields. They do not establish how the endpoint handles invalid input. Rules and imports last for the current tab. Export all checks saves a JSON report with pair numbers, field paths and outcomes. It excludes original header values and bodies. No automated security probes are performed.

## Collection overview

Open Validation and choose Try sample collection before importing data. The synthetic orders include a quantity below the declared minimum and one missing response. Clear the sample to import your own collection. Review runs locally as examples or rules change. Select a count to filter by check outcome, then open a row to inspect the matching checks. The queue ranks failures first, followed by items needing review, missing responses, inferred fields and passes. Counts describe checks, not unique requests.

Export summary saves a text report with totals and up to 20 issues per example. Export all checks saves the detailed JSON. Review field names before sharing either file. Neither report certifies security or compliance.

## Dashboard

The app opens on Dashboard. Load sample data for a local walkthrough or import a collection. Check distribution and the area table cover the current collection. The attention list shows the first five failed or review checks. Select an issue to open its example and filter, or open Validation for the full queue. The reports section links to collection and run exports. Print overview opens the browser print dialog where supported. Review field names before sharing. Run totals include only the last 15 attempts in this tab. Reloading clears all session data.

The navigation and reporting workflow took inspiration from the public HEAVEN project overview (https://github.com/nishu2402/HEAVEN-Autonomous-Penetration-Testing). The dashboard uses I Secure's own local contract engine and React components.

## Postman environments

Choose Upload environment on Dashboard, Request or Validation. Select a sanitized Postman environment JSON (up to 2 MB) before or after importing a collection. Use Validation for templated cURL. Names are case-sensitive. For example, an enabled variable named baseUrl with value https://example.invalid resolves {{baseUrl}}/orders. Use quotes around string placeholders in JSON and leave numeric placeholders unquoted for numeric fields.

The browser applies enabled nonempty values to imported URLs, query parameters, ordinary header values for local checks, raw bodies and text form fields. It skips secret-marked variables and common credential names. Filtering cannot identify every sensitive value. No environment file is uploaded to GitHub. Inspect Preview resolved request before opening the builder. Send request sends the displayed URL, body and enabled custom headers to the selected destination. Saved responses are not rewritten. Keep secrets in local input only and inspect reports before sharing.

Replace environment to reapply the original templates. Clear environment to remove the active mapping and restore placeholders. Previously recorded runs and captured responses can retain data in memory. Reload the tab to discard all session data.

Use Edit environment to search, rename, add, disable or remove variables. New environment creates one from scratch. Choose Apply changes to recheck imported requests in this tab. Download JSON saves a separate Postman-compatible copy of the current edits, including disabled values in plain text. Excluded entries are omitted. Keep that file private.

## Product direction and current test lab

I Secure evaluates API quality across functional behavior, performance, security posture and conformance to an API description. Open **Test lab** after importing a Postman collection and optionally a local environment. Functional runs execute selected examples sequentially and compare actual responses to the rules saved in Validation, including status, headers, JSON field types, required fields, bounds and latency. The browser sends at most 20 selected GET or POST examples per run, with a one second pause. A POST may change data. Review destinations and payloads before pressing Run.

Performance repeats one GET up to five times, sequentially, with a one second pause and reports median and p95 of received responses. This is a response time sampling tool. It does not generate concurrency or serve as a capacity test. Browser CORS controls which external responses can be read. No credentials or custom authorization headers are sent by this runner.

Security reviews captured responses or an imported HAR file locally for content type, cache policy, content sniffing, CORS configuration, cookie attributes and visible server traces. This is a passive review of evidence, not a proxy or vulnerability scan. The HAR importer keeps the request method, URL path, status, duration and review results in memory. It excludes query values, request headers and body from the imported summary. Avoid exporting sensitive test data.

Standards accepts OpenAPI 3.x JSON and compares request method and path, required query parameters and saved response status. It flags missing operation IDs and response descriptions. This is a focused subset of OpenAPI conformance and does not yet validate the full schema dialect or references.

The longer-term design includes a server-side runner for concurrent load tests, richer assertion authoring, test data and sequencing, OpenAPI schema validation, authenticated sessions under explicit user control, and an intercepting security review workflow. Those capabilities are not present in this release.
