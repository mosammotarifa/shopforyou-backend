
import { Request, Response, NextFunction } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../config/auth.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { sendResponse } from "../utils/api-response.js";

export const getProfile = (
  req: Request,
  res: Response
): Response => {
  const user = (req as AuthenticatedRequest).user;

  return sendResponse(res, 200, {
    success: true,
    message: "Profile fetched successfully",
    data: user,
  });
};

export const updateProfile = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { name, image, phone } = req.body;

    const updatedUser = await auth.api.updateUser({
      headers: fromNodeHeaders(req.headers),
      body: {
        ...(name !== undefined && { name }),
        ...(image !== undefined && { image }),
        ...(phone !== undefined && { phone }),
      },
    });

    sendResponse(res, 200, {
      success: true,
      message: "Profile updated successfully",
      data: updatedUser,
    });
  } catch (error) {
    next(error);
  }
};
