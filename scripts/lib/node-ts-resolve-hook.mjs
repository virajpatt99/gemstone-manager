/**
 * Tiny Node ESM resolve hook for local .mjs tests that import app .ts sources.
 * Appends `.ts` to extensionless relative specifiers when that file exists.
 * Does not change application runtime or Vite bundling.
 *
 * Usage:
 *   node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-gst-invoice-template.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { register } from "node:module";

register("./node-ts-resolve-hook-impl.mjs", import.meta.url);
