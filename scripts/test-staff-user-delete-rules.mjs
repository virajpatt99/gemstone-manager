/**
 * Staff deletion permission rules (mirrors users route assertStaffDeletionAllowed).
 */
function assertStaffDeletionAllowed(actorRole, targetRole) {
  if (targetRole === "owner") return "Cannot delete the owner account";
  if (actorRole === "manager") {
    if (targetRole !== "worker") return "Managers can only remove worker accounts";
  }
  return null;
}

const cases = [
  ["owner", "worker", null],
  ["owner", "manager", null],
  ["owner", "owner", "Cannot delete the owner account"],
  ["manager", "worker", null],
  ["manager", "manager", "Managers can only remove worker accounts"],
  ["manager", "owner", "Cannot delete the owner account"],
];

let failed = 0;
for (const [actor, target, expected] of cases) {
  const got = assertStaffDeletionAllowed(actor, target);
  if (got !== expected) {
    console.error(`FAIL actor=${actor} target=${target}: expected ${JSON.stringify(expected)} got ${JSON.stringify(got)}`);
    failed += 1;
  }
}

if (failed) {
  process.exit(1);
}
console.log("PASS test-staff-user-delete-rules");
