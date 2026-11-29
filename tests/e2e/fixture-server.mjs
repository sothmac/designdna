// Serves the deterministic fixture pages for E2E / manual verification. Usage: node tests/e2e/fixture-server.mjs [port]
import http from "node:http";
import { COMPONENTS_PAGE, DARK_PAGE, JS_RENDERED_PAGE, LIGHT_PAGE, TAILWIND_V4_PAGE } from "../fixtures/pages.ts";
import { COMPOSITION_PAGE } from "../fixtures/semantic.ts";

const routes = { "/light": LIGHT_PAGE, "/components": COMPONENTS_PAGE, "/dark": DARK_PAGE, "/js": JS_RENDERED_PAGE, "/tw": TAILWIND_V4_PAGE, "/landing": COMPOSITION_PAGE };
const port = Number(process.argv[2] ?? 4567);
http.createServer((req, res) => {
  const p = (req.url ?? "/").split("?")[0];
  if (p === "/slow") return void setTimeout(() => { res.writeHead(200, { "content-type": "text/html" }); res.end("<title>slow</title>late"); }, 60000);
  const body = routes[p];
  res.writeHead(body ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
  res.end(body ?? "not found");
}).listen(port, "127.0.0.1", () => console.log(`fixtures on http://127.0.0.1:${port}`));
