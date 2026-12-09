import { Router } from "express";
import { getSellerDashboardStats } from "../controllers/seller-dashboard.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";

const router = Router();

router.use(requireAuth, authorizeRoles("seller"));

router.get("/", getSellerDashboardStats);
router.get("/stats", getSellerDashboardStats);

export default router;
