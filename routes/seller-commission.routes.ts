import { Router } from "express";
import { getMyCommissions } from "../controllers/seller-commission.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { sellerCommissionQuerySchema } from "../validators/admin-commission.validator.js";

const router = Router();

router.use(requireAuth, authorizeRoles("seller"));

router.get("/", validate(sellerCommissionQuerySchema), getMyCommissions);

export default router;
