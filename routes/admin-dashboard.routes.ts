import { Router } from "express";
import { getAdminDashboardStats } from "../controllers/admin-dashboard.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";

const router = Router();

router.use(requireAuth, authorizeRoles("admin"));

router.get("/", getAdminDashboardStats);
router.get("/stats", getAdminDashboardStats);

export default router;
