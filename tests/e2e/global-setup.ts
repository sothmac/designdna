import fs from "node:fs";
import path from "node:path";

export default function globalSetup() {
  // Fresh data dir for every run so the empty states are real. (The server starts after this hook.)
  fs.rmSync(path.resolve("test-results/e2e-data"), { recursive: true, force: true });
  fs.mkdirSync(path.resolve("test-results/e2e-data"), { recursive: true });
}
