import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth";
import { prosRouter } from "./routes/pros";
import { eventRequestsRouter } from "./routes/eventRequests";
import { errorHandler } from "./middleware/errorHandler";
import { AppError } from "./utils/errors";

export const app = express();

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/auth", authRouter);
app.use("/pros", prosRouter);
app.use("/event-requests", eventRequestsRouter);

app.use((_req, _res, next) => {
  next(
    new AppError(404, "ROUTE_NOT_FOUND", "The requested endpoint does not exist")
  );
});

app.use(errorHandler);
