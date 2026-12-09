import express from "express";
import cors from "cors";
import swaggerUi from 'swagger-ui-express';
import fs from "fs";
import YAML from 'yaml';
import authRouter from "./routes/authRoutes.js";
import userRouter from "./routes/users.js";
import courseRouter from "./routes/courses.js";
import sessionRouter from "./routes/sessions.js";
import locationRouter from "./routes/locations.js";
import roomRouter from "./routes/rooms.js";
import unavailabilityRouter from "./routes/unavailability.js";
import myUnavailabilityRouter from "./routes/myUnavailability.js";
import { openApiErrorHandler, openApiValidator } from "./lib/openapiValidation.js";

const app = express();

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH"].includes(req.method) &&
      (req.headers["content-length"] && req.headers["content-length"] !== "0" ||
       req.headers["transfer-encoding"]) &&
      !req.is("application/json")) {
    return res.status(400).json({
      error: { message: "Request body must use Content-Type: application/json", code: "INVALID_CONTENT_TYPE" },
    });
  }
  next();
});
app.use(express.json());
app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH"].includes(req.method) &&
      req.body !== undefined &&
      (typeof req.body !== "object" || req.body === null || Array.isArray(req.body))) {
    return res.status(400).json({
      error: { message: "Request body must be a JSON object", code: "VALIDATION_ERROR" },
    });
  }
  next();
});

const file = fs.readFileSync("./openapi.yaml", "utf8");
const swaggerDocument = YAML.parse(file);
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.use(cors());

// After cors so preflight requests are answered, before the routers so they only see valid requests.
app.use(openApiValidator(swaggerDocument));

app.use("/auth", authRouter);
// Before /users, whose /:id routes would otherwise see it first.
app.use("/users/me/unavailability", myUnavailabilityRouter);
app.use("/users", userRouter);
app.use("/courses", courseRouter);
app.use("/sessions", sessionRouter);
app.use("/locations", locationRouter);
app.use("/rooms", roomRouter);
app.use("/unavailability", unavailabilityRouter);

app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (error instanceof SyntaxError && "body" in error) {
    return res.status(400).json({
      error: { message: "Malformed JSON request body", code: "INVALID_JSON" },
    });
  }
  next(error);
});
app.use(openApiErrorHandler);

export default app;