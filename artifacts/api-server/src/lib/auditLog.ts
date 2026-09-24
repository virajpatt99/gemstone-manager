import { auditLogsTable } from "@workspace/db";

type DbExecutor = {
  insert: typeof import("@workspace/db").db.insert;
};

export async function insertAuditLog(
  dbOrTx: DbExecutor,
  userId: number | null,
  userName: string | null,
  action: string,
  entity: string,
  entityId: number | null,
  details?: unknown,
) {
  await dbOrTx.insert(auditLogsTable).values({
    userId: userId ?? undefined,
    userName: userName ?? undefined,
    action,
    entity,
    entityId: entityId ?? undefined,
    details: details ?? null,
  });
}
