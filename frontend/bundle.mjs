import { readFileSync, writeFileSync } from "node:fs";
const read = (name) =>
  readFileSync("dist/" + name, "utf8");
const html = readFileSync("index.html", "utf8")
  .replace('<meta name="engine" content="java">', "")
  .replace(
    '<link rel="stylesheet" href="/app.css">',
    () => "<style>" + read("app.css") + "</style>",
  )
  .replace(
    '<script src="/app.js"></script>',
    () =>
      "<script>" +
      read("app.js").replace(/<\/script/gi, "<\\/script") +
      "</script>",
  );
const licenses = [
  "src/vendor/LICENSE",
  "node_modules/react/LICENSE",
  "node_modules/react-dom/LICENSE",
  "node_modules/scheduler/LICENSE",
]
  .map((file) => file + "\n" + readFileSync(file, "utf8"))
  .join("\n");
writeFileSync("I-Secure.html", html + "\n<!--\n" + licenses + "\n-->");
