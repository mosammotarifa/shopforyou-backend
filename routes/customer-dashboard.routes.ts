import { Router } from "express";
import { getCustomerDashboardStats } from "../controllers/customer-dashboard.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";

const router = Router();

router.use(requireAuth, authorizeRoles("customer"));

router.get("/", getCustomerDashboardStats);
router.get("/stats", getCustomerDashboardStats);

export default router;
