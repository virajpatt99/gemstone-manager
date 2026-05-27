import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import productsRouter from "./products";
import customersRouter from "./customers";
import salesRouter from "./sales";
import usersRouter from "./users";
import dashboardRouter from "./dashboard";
import storageRouter from "./storage";
import billsRouter from "./bills";
import attendanceRouter from "./attendance";
import reportsRouter from "./reports";
import uploadRouter from "./upload";
import purchaseBillsRouter from "./purchase-bills";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(uploadRouter);
router.use(productsRouter);
router.use(customersRouter);
router.use(salesRouter);
router.use(usersRouter);
router.use(dashboardRouter);
router.use(storageRouter);
router.use(billsRouter);
router.use(attendanceRouter);
router.use(reportsRouter);
router.use(purchaseBillsRouter);

export default router;
