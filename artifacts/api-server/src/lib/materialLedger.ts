import { materialLotMovementsTable } from "@workspace/db";
import { roundWeight3, weightToDbString } from "./weightMath";

type DbExecutor = {
  insert: typeof import("@workspace/db").db.insert;
};

export type MaterialMovementType =
  | "purchase_material"
  | "refinement_input"
  | "refinement_output"
  | "finished_product_consumption"
  | "material_opening_stock"
  | "material_adjustment";

export async function insertMaterialLotMovement(
  dbOrTx: DbExecutor,
  params: {
    movementType: MaterialMovementType;
    entityType: string;
    entityId: number;
    materialLotId: number;
    weightDelta: number;
    weightBefore: number;
    weightAfter: number;
    pcsDelta?: number | null;
    reference?: string | null;
    userId?: number | null;
    userName?: string | null;
    reason?: string | null;
    metadata?: unknown;
  },
) {
  const weightBefore = roundWeight3(params.weightBefore);
  const weightDelta = roundWeight3(params.weightDelta);
  const weightAfter = roundWeight3(params.weightAfter);
  if (roundWeight3(weightBefore + weightDelta) !== weightAfter) {
    throw new Error("MATERIAL_LEDGER_INTEGRITY");
  }

  await dbOrTx.insert(materialLotMovementsTable).values({
    movementType: params.movementType,
    entityType: params.entityType,
    entityId: params.entityId,
    materialLotId: params.materialLotId,
    weightDelta: weightToDbString(weightDelta),
    weightBefore: weightToDbString(weightBefore),
    weightAfter: weightToDbString(weightAfter),
    pcsDelta: params.pcsDelta ?? null,
    reference: params.reference ?? null,
    userId: params.userId ?? undefined,
    userName: params.userName ?? undefined,
    reason: params.reason ?? null,
    metadata: params.metadata ?? null,
  });
}
