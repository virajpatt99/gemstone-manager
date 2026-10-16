/**
 * Node test-only resolve hook: map @workspace/jewellery-items to a tiny shim so plain-node
 * unit tests do not need to load the full package barrel (extensionless internal re-exports).
 * Production/Vite resolution is unchanged.
 */
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const shim = pathToFileURL(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "jewellery-items-test-shim.mjs"),
).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@workspace/jewellery-items") {
    return { url: shim, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
