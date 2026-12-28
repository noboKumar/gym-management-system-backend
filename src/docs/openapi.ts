export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "IRON HOUSE FITNESS — Gym SaaS API",
    version: "1.0.0",
    description:
      "Multi-tenant, session-authenticated REST API for IRON HOUSE FITNESS (Bangladesh Gym Management SaaS).",
  },
  servers: [{ url: "/api/v1", description: "API v1" }],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "ihf_session",
      },
      bearerAuth: {
        type: "http",
        scheme: "bearer",
      },
      terminalKey: {
        type: "apiKey",
        in: "header",
        name: "X-Terminal-Key",
      },
    },
  },
  paths: {
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Login with email or BD mobile number",
        responses: { "200": { description: "Authenticated; sets HttpOnly session cookie" } },
      },
    },
    "/auth/register": {
      post: { tags: ["Auth"], summary: "Register a new USER account", responses: { "201": { description: "Created" } } },
    },
    "/auth/logout": {
      post: { tags: ["Auth"], security: [{ cookieAuth: [] }], summary: "Revoke active session", responses: { "200": { description: "Logged out" } } },
    },
    "/auth/me": {
      get: { tags: ["Auth"], security: [{ cookieAuth: [] }], summary: "Get current authenticated user & tenant", responses: { "200": { description: "Current user" } } },
    },
    "/gym/branding": {
      get: { tags: ["Gym"], summary: "Public gym branding for frontend", responses: { "200": { description: "Branding info" } } },
    },
    "/gym/settings": {
      get: { tags: ["Gym"], security: [{ cookieAuth: [] }], summary: "Get gym settings", responses: { "200": { description: "Gym settings" } } },
      patch: { tags: ["Gym"], security: [{ cookieAuth: [] }], summary: "Update gym settings (ADMIN)", responses: { "200": { description: "Updated" } } },
    },
    "/members": {
      get: { tags: ["Members"], security: [{ cookieAuth: [] }], summary: "List members (tenant-scoped)", responses: { "200": { description: "Paginated members" } } },
      post: { tags: ["Members"], security: [{ cookieAuth: [] }], summary: "Register walk-in member (ADMIN)", responses: { "201": { description: "Created" } } },
    },
    "/memberships": {
      get: { tags: ["Memberships"], security: [{ cookieAuth: [] }], summary: "List memberships with expiry/due buckets", responses: { "200": { description: "Paginated memberships" } } },
      post: { tags: ["Memberships"], security: [{ cookieAuth: [] }], summary: "Create membership", responses: { "201": { description: "Created" } } },
    },
    "/membership-cards/me": {
      get: { tags: ["Membership Cards"], security: [{ cookieAuth: [] }], summary: "Get member self-service digital QR card", responses: { "200": { description: "Card data" } } },
    },
    "/attendance/scan": {
      post: { tags: ["Attendance"], security: [{ terminalKey: [] }, { cookieAuth: [] }], summary: "QR scanner check-in/check-out", responses: { "200": { description: "Scan processed" } } },
    },
    "/attendance/check-in": {
      post: { tags: ["Attendance"], security: [{ cookieAuth: [] }], summary: "Self-service or admin check-in", responses: { "201": { description: "Checked in" } } },
    },
    "/attendance/check-out": {
      post: { tags: ["Attendance"], security: [{ cookieAuth: [] }], summary: "Self-service or admin check-out", responses: { "200": { description: "Checked out" } } },
    },
    "/attendance/live": {
      get: { tags: ["Attendance"], security: [{ cookieAuth: [] }], summary: "Currently inside members", responses: { "200": { description: "Live sessions" } } },
    },
    "/personal-training/packages": {
      get: { tags: ["Personal Training"], security: [{ cookieAuth: [] }], summary: "List PT packages", responses: { "200": { description: "PT packages" } } },
      post: { tags: ["Personal Training"], security: [{ cookieAuth: [] }], summary: "Create PT package (ADMIN)", responses: { "201": { description: "Created" } } },
    },
    "/payments": {
      get: { tags: ["Payments"], security: [{ cookieAuth: [] }], summary: "List payments", responses: { "200": { description: "Paginated payments" } } },
      post: { tags: ["Payments"], security: [{ cookieAuth: [] }], summary: "Record Cash/MFS/Card payment", responses: { "201": { description: "Created" } } },
    },
    "/workout-plans/{memberId}": {
      get: { tags: ["Workout Plans"], security: [{ cookieAuth: [] }], summary: "List workout plans for member", responses: { "200": { description: "Workout plans" } } },
    },
    "/diet-plans/{memberId}": {
      get: { tags: ["Diet Plans"], security: [{ cookieAuth: [] }], summary: "List diet plans for member", responses: { "200": { description: "Diet plans" } } },
    },
    "/expenses": {
      get: { tags: ["Expenses"], security: [{ cookieAuth: [] }], summary: "List BDT expenses", responses: { "200": { description: "Paginated expenses" } } },
      post: { tags: ["Expenses"], security: [{ cookieAuth: [] }], summary: "Record expense", responses: { "201": { description: "Created" } } },
    },
    "/dashboard/admin": {
      get: { tags: ["Dashboard"], security: [{ cookieAuth: [] }], summary: "Admin KPI aggregations", responses: { "200": { description: "Admin dashboard" } } },
    },
    "/dashboard/trainer": {
      get: { tags: ["Dashboard"], security: [{ cookieAuth: [] }], summary: "Trainer dashboard", responses: { "200": { description: "Trainer dashboard" } } },
    },
    "/dashboard/member": {
      get: { tags: ["Dashboard"], security: [{ cookieAuth: [] }], summary: "Member dashboard", responses: { "200": { description: "Member dashboard" } } },
    },
  },
};
