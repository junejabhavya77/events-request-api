import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/errors";
import { validate } from "../middleware/validate";
import { authenticate, requireRole } from "../middleware/auth";

export const eventRequestsRouter = Router();

const createEventRequestSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(150),
  description: z
    .string()
    .trim()
    .min(5, "Description must be at least 5 characters")
    .max(2000),
  service: z.string().trim().min(1, "Service is required").max(100),
  city: z.string().trim().min(1, "City is required").max(100),
  eventDate: z
    .string()
    .datetime({ message: "eventDate must be a valid ISO 8601 datetime string" }),
});

const listEventRequestsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(["OPEN", "ACCEPTED"]).optional(),
  city: z.string().trim().min(1).optional(),
  service: z.string().trim().min(1).optional(),
});

const idParamSchema = z.object({
  id: z.string().trim().min(1),
});

const eventRequestInclude = {
  customer: {
    select: { id: true, name: true, email: true, role: true },
  },
  acceptedByPro: {
    select: { id: true, name: true, email: true, role: true },
  },
};

// POST /event-requests — Create event request (CUSTOMER only)
eventRequestsRouter.post(
  "/",
  authenticate,
  requireRole("CUSTOMER"),
  validate({ body: createEventRequestSchema }),
  asyncHandler(async (req, res) => {
    const { title, description, service, city, eventDate } = req.body as z.infer<
      typeof createEventRequestSchema
    >;

    const eventRequest = await prisma.eventRequest.create({
      data: {
        title,
        description,
        service,
        city,
        eventDate: new Date(eventDate),
        customerId: req.user!.userId,
      },
      include: eventRequestInclude,
    });

    res.status(201).json({ data: eventRequest });
  })
);

// GET /event-requests — List event requests with pagination & optional filters
eventRequestsRouter.get(
  "/",
  authenticate,
  validate({ query: listEventRequestsQuerySchema }),
  asyncHandler(async (req, res) => {
    const { page, limit, status, city, service } = req.query as unknown as z.infer<
      typeof listEventRequestsQuerySchema
    >;

    const where: Prisma.EventRequestWhereInput = {};
    if (status) {
      where.status = status;
    }
    if (city) {
      where.city = { equals: city, mode: "insensitive" };
    }
    if (service) {
      where.service = { equals: service, mode: "insensitive" };
    }

    const skip = (page - 1) * limit;

    const [requests, total] = await Promise.all([
      prisma.eventRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: eventRequestInclude,
      }),
      prisma.eventRequest.count({ where }),
    ]);

    res.status(200).json({
      data: requests,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  })
);

// GET /event-requests/:id — Get single event request
eventRequestsRouter.get(
  "/:id",
  authenticate,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const eventRequest = await prisma.eventRequest.findUnique({
      where: { id },
      include: eventRequestInclude,
    });

    if (!eventRequest) {
      throw new AppError(
        404,
        "EVENT_REQUEST_NOT_FOUND",
        "Event request not found"
      );
    }

    res.status(200).json({ data: eventRequest });
  })
);

// POST /event-requests/:id/accept — Atomically accept an OPEN request (PRO only)
eventRequestsRouter.post(
  "/:id/accept",
  authenticate,
  requireRole("PRO"),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    // Single atomic conditional UPDATE in PostgreSQL prevents race conditions
    const result = await prisma.eventRequest.updateMany({
      where: {
        id,
        status: "OPEN",
      },
      data: {
        status: "ACCEPTED",
        acceptedByProId: req.user!.userId,
        acceptedAt: new Date(),
      },
    });

    if (result.count === 0) {
      const existing = await prisma.eventRequest.findUnique({
        where: { id },
        select: { id: true },
      });

      if (!existing) {
        throw new AppError(
          404,
          "EVENT_REQUEST_NOT_FOUND",
          "Event request not found"
        );
      }

      throw new AppError(
        409,
        "ALREADY_ACCEPTED",
        "This event request has already been accepted"
      );
    }

    const updated = await prisma.eventRequest.findUnique({
      where: { id },
      include: eventRequestInclude,
    });

    res.status(200).json({ data: updated });
  })
);

