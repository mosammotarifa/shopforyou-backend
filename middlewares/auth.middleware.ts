
import { Request, Response, NextFunction } from "express";
import { Document, WithId } from "mongodb";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../config/auth.js";

export interface AuthenticatedRequest extends Request {
  user: typeof auth.$Infer.Session.user;
  session: typeof auth.$Infer.Session.session;
  store?: WithId<Document>;
}

export const requireAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    (req as AuthenticatedRequest).user = session.user;
    (req as AuthenticatedRequest).session = session.session;

    next();
  } catch (error) {
    next(error);
  }
};
