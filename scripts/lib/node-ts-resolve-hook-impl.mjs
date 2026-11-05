import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

function tryTs(parentURL, specifier) {
  if (!specifier.startsWith(".") || path.extname(specifier)) return null;
  if (!parentURL?.startsWith("file:")) return null;
  const parentPath = fileURLToPath(parentURL);
  const resolved = path.resolve(path.dirname(parentPath), specifier + ".ts");
  if (fs.existsSync(resolved)) return pathToFileURL(resolved).href;
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  const asTs = tryTs(context.parentURL, specifier);
  if (asTs) {
    return nextResolve(asTs, context);
  }
  return nextResolve(specifier, context);
}
