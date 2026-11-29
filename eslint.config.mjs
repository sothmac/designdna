import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
  ...next,
  globalIgnores([".next/**", "node_modules/**", "data/**", "tests/fixtures/**", "next-env.d.ts"]),
  { rules: { "@next/next/no-img-element": "off" } },
]);
