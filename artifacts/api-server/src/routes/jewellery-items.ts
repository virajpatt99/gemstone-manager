import { Router } from "express";
import { JEWELLERY_ITEM_TYPES, listItemTypes } from "@workspace/jewellery-items";
import { requireStaff } from "../middlewares/auth";

const router = Router();

router.get("/jewellery-item-types", requireStaff, (req, res) => {
  const { metal, search } = req.query as Record<string, string>;
  const metalFilter = metal === "gold" || metal === "silver" ? metal : undefined;
  if (search?.trim() || metalFilter) {
    res.json(listItemTypes({ metal: metalFilter, query: search }));
    return;
  }
  res.json(JEWELLERY_ITEM_TYPES);
});

export default router;
