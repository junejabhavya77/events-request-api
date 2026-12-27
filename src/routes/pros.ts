import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/errors";
import { validate } from "../middleware/validate";
import { authenticate, requireRole } from "../middleware/auth";

export const prosRouter = Router();

const createProProfileSchema = z.object({
  services: z
    .array(z.string().trim().min(1, "Service name cannot be empty"))
    .min(1, "At least one service is required"),
  hourlyRate: z
    .number()
    .int("Hourly rate must be a whole number")
    .positive("Hourly rate must be greater than 0"),
  city: z.string().trim().min(1, "City is required").max(100),
});

const updateProProfileSchema = createProProfileSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update",
  });

const listProsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  city: z.string().trim().min(1).optional(),
  service: z.string().trim().min(1).optional(),
});

const idParamSchema = z.object({
  id: z.string().trim().min(1),
});

const proInclude = {
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  },
};

// POST /pros — Create profile (PRO only)
prosRouter.post(
  "/",
  authenticate,
  requireRole("PRO"),
  validate({ body: createProProfileSchema }),
  asyncHandler(async (req, res) => {
    const { services, hourlyRate, city } = req.body as z.infer<
      typeof createProProfileSchema
    >;

    const existing = await prisma.proProfile.findUnique({
      where: { userId: req.user!.userId },
    });
    if (existing) {
      throw new AppError(
        409,
        "PRO_PROFILE_EXISTS",
        "Pro profile already exists for this user"
      );
    }

    const profile = await prisma.proProfile.create({
      data: {
        userId: req.user!.userId,
        services,
        hourlyRate,
        city,
      },
      include: proInclude,
    });

    res.status(201).json({ data: profile });
  })
);

// PATCH /pros/me — Update own profile (PRO only)
prosRouter.patch(
  "/me",
  authenticate,
  requireRole("PRO"),
  validate({ body: updateProProfileSchema }),
  asyncHandler(async (req, res) => {
    const updates = req.body as z.infer<typeof updateProProfileSchema>;

    const existing = await prisma.proProfile.findUnique({
      where: { userId: req.user!.userId },
    });
    if (!existing) {
      throw new AppError(
        404,
        "PRO_PROFILE_NOT_FOUND",
        "Pro profile not found. Create one first with POST /pros"
      );
    }

    const profile = await prisma.proProfile.update({
      where: { userId: req.user!.userId },
      data: updates,
      include: proInclude,
    });

    res.status(200).json({ data: profile });
  })
);

// GET /pros — List pros with pagination & optional city/service filters
prosRouter.get(
  "/",
  authenticate,
  validate({ query: listProsQuerySchema }),
  asyncHandler(async (req, res) => {
    const { page, limit, city, service } = req.query as unknown as z.infer<
      typeof listProsQuerySchema
    >;

    const where: Prisma.ProProfileWhereInput = {};
    if (city) {
      where.city = { equals: city, mode: "insensitive" };
    }
    if (service) {
      where.services = { has: service };
    }

    const skip = (page - 1) * limit;

    const [pros, total] = await Promise.all([
      prisma.proProfile.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: proInclude,
      }),
      prisma.proProfile.count({ where }),
    ]);

    res.status(200).json({
      data: pros,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  })
);

// GET /pros/:id — Get single pro profile
prosRouter.get(
  "/:id",
  authenticate,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const profile = await prisma.proProfile.findUnique({
      where: { id },
      include: proInclude,
    });

    if (!profile) {
      throw new AppError(404, "PRO_PROFILE_NOT_FOUND", "Pro profile not found");
    }

    res.status(200).json({ data: profile });
  })
);
