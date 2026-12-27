import "dotenv/config";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";

async function signupUser(params: {
  email: string;
  password?: string;
  name: string;
  role: "CUSTOMER" | "PRO";
}) {
  const res = await request(app)
    .post("/auth/signup")
    .send({
      email: params.email,
      password: params.password ?? "secret123",
      name: params.name,
      role: params.role,
    });
  return res;
}

describe("Event Requests API", () => {
  beforeEach(async () => {
    await prisma.eventRequest.deleteMany();
    await prisma.proProfile.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.eventRequest.deleteMany();
    await prisma.proProfile.deleteMany();
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it("1. GET /health returns 200 ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("2. POST /auth/signup creates a user (201) with JWT and hides passwordHash", async () => {
    const res = await signupUser({
      email: "customer@example.com",
      name: "Alice Customer",
      role: "CUSTOMER",
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe("customer@example.com");
    expect(res.body.user.role).toBe("CUSTOMER");
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it("3. POST /auth/signup returns 400 with consistent error format on invalid Zod input", async () => {
    const res = await request(app).post("/auth/signup").send({
      email: "not-an-email",
      password: "123",
      name: "",
      role: "ADMIN",
    });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      code: "VALIDATION_ERROR",
      message: expect.any(String),
      details: expect.any(Array),
    });
  });

  it("4. POST /auth/login succeeds with valid credentials (200) and fails with wrong password (401)", async () => {
    await signupUser({
      email: "bob@example.com",
      password: "mypassword",
      name: "Bob Pro",
      role: "PRO",
    });

    const okRes = await request(app).post("/auth/login").send({
      email: "bob@example.com",
      password: "mypassword",
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.token).toBeDefined();

    const badRes = await request(app).post("/auth/login").send({
      email: "bob@example.com",
      password: "wrongpassword",
    });
    expect(badRes.status).toBe(401);
    expect(badRes.body.code).toBe("INVALID_CREDENTIALS");
  });

  it("5. Protected routes return 401 when token is missing or invalid", async () => {
    const noTokenRes = await request(app).get("/event-requests");
    expect(noTokenRes.status).toBe(401);
    expect(noTokenRes.body.code).toBe("UNAUTHORIZED");

    const badTokenRes = await request(app)
      .get("/event-requests")
      .set("Authorization", "Bearer invalid.jwt.token");
    expect(badTokenRes.status).toBe(401);
    expect(badTokenRes.body.code).toBe("INVALID_TOKEN");
  });

  it("6. Role guard: only PRO can create a pro profile (201 for PRO, 403 for CUSTOMER)", async () => {
    const customer = await signupUser({
      email: "cust@example.com",
      name: "Cust",
      role: "CUSTOMER",
    });
    const pro = await signupUser({
      email: "pro@example.com",
      name: "Pro",
      role: "PRO",
    });

    const forbiddenRes = await request(app)
      .post("/pros")
      .set("Authorization", `Bearer ${customer.body.token}`)
      .send({
        services: ["Photography"],
        hourlyRate: 1500,
        city: "Surat",
      });
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.code).toBe("FORBIDDEN");

    const createdRes = await request(app)
      .post("/pros")
      .set("Authorization", `Bearer ${pro.body.token}`)
      .send({
        services: ["Photography", "Videography"],
        hourlyRate: 1500,
        city: "Surat",
      });
    expect(createdRes.status).toBe(201);
    expect(createdRes.body.data.city).toBe("Surat");
    expect(createdRes.body.data.hourlyRate).toBe(1500);
  });

  it("7. Role guard: only CUSTOMER can create an event request (201 for CUSTOMER, 403 for PRO)", async () => {
    const customer = await signupUser({
      email: "cust2@example.com",
      name: "Cust 2",
      role: "CUSTOMER",
    });
    const pro = await signupUser({
      email: "pro2@example.com",
      name: "Pro 2",
      role: "PRO",
    });

    const payload = {
      title: "Birthday Photography",
      description: "Need a photographer for a 3-hour evening party",
      service: "Photography",
      city: "Surat",
      eventDate: "2027-02-15T18:00:00.000Z",
    };

    const forbiddenRes = await request(app)
      .post("/event-requests")
      .set("Authorization", `Bearer ${pro.body.token}`)
      .send(payload);
    expect(forbiddenRes.status).toBe(403);

    const createdRes = await request(app)
      .post("/event-requests")
      .set("Authorization", `Bearer ${customer.body.token}`)
      .send(payload);
    expect(createdRes.status).toBe(201);
    expect(createdRes.body.data.status).toBe("OPEN");
  });

  it("8. GET /event-requests supports pagination (page, limit, total, totalPages)", async () => {
    const customer = await signupUser({
      email: "pager@example.com",
      name: "Pager",
      role: "CUSTOMER",
    });

    for (let i = 1; i <= 3; i++) {
      await request(app)
        .post("/event-requests")
        .set("Authorization", `Bearer ${customer.body.token}`)
        .send({
          title: `Event Request ${i}`,
          description: "Detailed event description here",
          service: "DJ",
          city: "Surat",
          eventDate: "2027-03-01T18:00:00.000Z",
        });
    }

    const page1 = await request(app)
      .get("/event-requests?page=1&limit=2")
      .set("Authorization", `Bearer ${customer.body.token}`);

    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });

    const page2 = await request(app)
      .get("/event-requests?page=2&limit=2")
      .set("Authorization", `Bearer ${customer.body.token}`);

    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(1);
  });

  it("9. GET /event-requests/:id returns 404 when the request does not exist", async () => {
    const customer = await signupUser({
      email: "missing@example.com",
      name: "Missing",
      role: "CUSTOMER",
    });

    const res = await request(app)
      .get("/event-requests/nonexistent-id-123")
      .set("Authorization", `Bearer ${customer.body.token}`);

    expect(res.status).toBe(404);
    expect(res.body.code).toBe("EVENT_REQUEST_NOT_FOUND");
  });

  it("10. Double accept: first PRO accepts (200), second PRO gets 409 Conflict, CUSTOMER gets 403", async () => {
    const customer = await signupUser({
      email: "host@example.com",
      name: "Host",
      role: "CUSTOMER",
    });
    const pro1 = await signupUser({
      email: "pro1@example.com",
      name: "Pro One",
      role: "PRO",
    });
    const pro2 = await signupUser({
      email: "pro2@example.com",
      name: "Pro Two",
      role: "PRO",
    });

    const created = await request(app)
      .post("/event-requests")
      .set("Authorization", `Bearer ${customer.body.token}`)
      .send({
        title: "Wedding Catering",
        description: "Catering service for 150 guests",
        service: "Catering",
        city: "Surat",
        eventDate: "2027-04-10T12:00:00.000Z",
      });
    const requestId = created.body.data.id;

    // Customer cannot accept
    const custAccept = await request(app)
      .post(`/event-requests/${requestId}/accept`)
      .set("Authorization", `Bearer ${customer.body.token}`);
    expect(custAccept.status).toBe(403);

    // First Pro accepts -> 200
    const firstAccept = await request(app)
      .post(`/event-requests/${requestId}/accept`)
      .set("Authorization", `Bearer ${pro1.body.token}`);
    expect(firstAccept.status).toBe(200);
    expect(firstAccept.body.data.status).toBe("ACCEPTED");
    expect(firstAccept.body.data.acceptedByProId).toBe(pro1.body.user.id);

    // Second Pro tries to accept -> 409
    const secondAccept = await request(app)
      .post(`/event-requests/${requestId}/accept`)
      .set("Authorization", `Bearer ${pro2.body.token}`);
    expect(secondAccept.status).toBe(409);
    expect(secondAccept.body.code).toBe("ALREADY_ACCEPTED");
  });

  it("11. Concurrent double accept: two PROs hitting accept simultaneously yield one 200 and one 409", async () => {
    const customer = await signupUser({
      email: "racehost@example.com",
      name: "Race Host",
      role: "CUSTOMER",
    });
    const proA = await signupUser({
      email: "proa@example.com",
      name: "Pro A",
      role: "PRO",
    });
    const proB = await signupUser({
      email: "prob@example.com",
      name: "Pro B",
      role: "PRO",
    });

    const created = await request(app)
      .post("/event-requests")
      .set("Authorization", `Bearer ${customer.body.token}`)
      .send({
        title: "Live Band Needed",
        description: "Acoustic band for college fest night",
        service: "Music",
        city: "Surat",
        eventDate: "2027-05-20T19:00:00.000Z",
      });
    const requestId = created.body.data.id;

    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/event-requests/${requestId}/accept`)
        .set("Authorization", `Bearer ${proA.body.token}`),
      request(app)
        .post(`/event-requests/${requestId}/accept`)
        .set("Authorization", `Bearer ${proB.body.token}`),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);
  });
});
