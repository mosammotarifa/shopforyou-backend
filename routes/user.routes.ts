import { Router } from "express";
import { getProfile, updateProfile } from "../controllers/user.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { updateProfileSchema } from "../validators/user.validator.js";

const router = Router();

router.get("/profile", requireAuth, getProfile);
router.patch(
  "/profile",
  requireAuth,
  validate(updateProfileSchema),
  updateProfile
);

export default router;
