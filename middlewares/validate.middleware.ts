import { Request, Response, NextFunction } from "express";
import { ZodSchema } from "zod";

export const validate = (schema: ZodSchema) => {
  return (
    req: Request,
    res: Response,
    next: NextFunction
  ): void => {
    const result = schema.safeParse({
      body: req.body,
      params: req.params,
      query: req.query,
    });

    if (!result.success) {
      res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: result.error.issues,
      });
      return;
    }

    if (result.data && typeof result.data === "object") {
      res.locals.validated = result.data;

      if ("body" in result.data && result.data.body !== undefined) {
        req.body = result.data.body;
      }

      if (
        "params" in result.data &&
        result.data.params &&
        typeof result.data.params === "object"
      ) {
        Object.assign(req.params, result.data.params);
      }
    }

    next();
  };
};
