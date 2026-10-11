import fs from "node:fs";

for (const file of ["package-lock.json", "yarn.lock"]) {
  try {
    fs.unlinkSync(file);
  } catch {
    // missing is fine
  }
}

const agent = process.env.npm_config_user_agent ?? "";
if (!agent.includes("pnpm")) {
  console.error("Use pnpm instead");
  process.exit(1);
}
