/**
 * Staff removal archives the user (soft-delete) and preserves attendance history.
 * Pure contract test — no database I/O.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const usersRoute = fs.readFileSync(
  path.join(root, "artifacts/api-server/src/routes/users.ts"),
  "utf8",
);
const authRoute = fs.readFileSync(
  path.join(root, "artifacts/api-server/src/routes/auth.ts"),
  "utf8",
);
const schemaUsers = fs.readFileSync(
  path.join(root, "lib/db/src/schema/users.ts"),
  "utf8",
);

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const deleteHandler = usersRoute.slice(usersRoute.indexOf('router.delete("/users/:id"'));
check(
  "delete_route_archives_not_hard_deletes",
  /status:\s*"archived"/.test(deleteHandler) &&
    /archivedAt/.test(deleteHandler) &&
    !/tx\.delete\(usersTable\)/.test(deleteHandler),
);
check(
  "delete_route_preserves_attendance",
  !/DELETE FROM attendance WHERE user_id/.test(deleteHandler),
);
check("delete_route_invalidates_sessions", /invalidateUserSessions/.test(deleteHandler));
check("delete_uses_require_management", /requireManagement/.test(usersRoute));
check("delete_blocks_self", /Cannot delete your own account/.test(usersRoute));
check("delete_blocks_already_archived", /already archived/.test(deleteHandler));
check("manager_worker_only_rule", /Managers can only remove worker accounts/.test(usersRoute));
check("list_supports_archived_only", /archivedOnly/.test(usersRoute));
check(
  "login_blocks_archived",
  /status === "archived"/.test(authRoute) || /user\.status === "archived"/.test(authRoute),
);
check("schema_has_archived_at", /archivedAt|archived_at/.test(schemaUsers));

if (failed) process.exit(1);
console.log("\nStaff archive attendance contract checks passed");
