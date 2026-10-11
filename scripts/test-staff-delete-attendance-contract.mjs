/**
 * Staff delete must clear attendance before users row (attendance FK lacks ON DELETE CASCADE).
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

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const deleteHandler = usersRoute.slice(usersRoute.indexOf('router.delete("/users/:id"'));
check(
  "delete_route_deletes_attendance_first",
  /DELETE FROM attendance WHERE user_id/.test(deleteHandler) &&
    deleteHandler.indexOf("DELETE FROM attendance") < deleteHandler.indexOf("tx.delete(usersTable)"),
);
check("delete_route_invalidates_sessions", /invalidateUserSessions/.test(usersRoute));
check("delete_uses_require_management", /requireManagement/.test(usersRoute));
check("delete_blocks_self", /Cannot delete your own account/.test(usersRoute));
check("manager_worker_only_rule", /Managers can only remove worker accounts/.test(usersRoute));

const schema = fs.readFileSync(path.join(root, "supabase-schema.sql"), "utf8");
check(
  "schema_attendance_fk_no_cascade",
  /attendance[\s\S]*REFERENCES public\.users\(id\)(?!.*ON DELETE CASCADE)/.test(schema) ||
    schema.includes("user_id INTEGER NOT NULL REFERENCES public.users(id)") &&
      !schema.match(/CREATE TABLE IF NOT EXISTS public\.attendance[\s\S]*ON DELETE CASCADE/s),
);

if (failed) process.exit(1);
console.log("\nStaff delete attendance contract checks passed");
