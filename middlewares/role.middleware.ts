
import { Request, Response, NextFunction } from "express";
import { AuthenticatedRequest } from "./auth.middleware.js";

export type UserRole = "customer" | "seller" | "admin";

const getAuthenticatedUser = (
  req: Request,
  res: Response
): AuthenticatedRequest["user"] | null => {
  const user = (req as AuthenticatedRequest).user;

  if (!user) {
    res.status(401).json({
      success: false,
      message: "Authentication required",
    });
    return null;
  }

  return user;
};

export const authorizeRoles = (...allowedRoles: UserRole[]) => {
  return (
    req: Request,
    res: Response,
    next: NextFunction
  ): void => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;

    if (!allowedRoles.includes(user.role as UserRole)) {
      res.status(403).json({
        success: false,
        message: "You are not authorized to access this resource",
      });
      return;
    }

    next();
  };
};
