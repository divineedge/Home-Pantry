import { Router, type IRouter } from "express";
import healthRouter from "./health";
import accountRouter from "./account";
import placesRouter from "./places";
import itemsRouter from "./items";
import stockRouter from "./stock";
import shoppingRouter from "./shopping";
import insightsRouter from "./insights";
import storageRouter from "./storage";
import recipesRouter from "./recipes";
import publicRecipesRouter from "./publicRecipes";
import adminRouter from "./admin";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

router.use(healthRouter);
// Share-link recipe views are reachable without signing in.
router.use(publicRecipesRouter);
router.use(requireAuth);
router.use(accountRouter);
router.use(placesRouter);
router.use(itemsRouter);
router.use(stockRouter);
router.use(shoppingRouter);
router.use(insightsRouter);
router.use(storageRouter);
router.use(recipesRouter);
router.use(adminRouter);

export default router;
