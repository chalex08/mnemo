import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const signInWithPassword = vi.hoisted(() =>
  vi.fn(async () => ({ data: { user: { id: "u1", email: "a@example.com", user_metadata: {} } }, error: null as unknown })),
);
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithPassword, signOut: async () => {} } }),
}));
// The membership decision is tested with the invite flow; here it just returns a path.
const completeSignIn = vi.hoisted(() => vi.fn(async () => "/today"));
vi.mock("@/lib/auth/sign-in", () => ({ completeSignIn }));

import { POST } from "./route";

const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/auth/password", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
  );

describe("POST /auth/password", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    signInWithPassword.mockClear();
  });

  it("404s in production without touching Supabase", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await post({ email: "a@example.com", password: "x" });
    expect(res.status).toBe(404);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("signs in outside production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const res = await post({ email: " A@Example.com ", password: "x" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, redirectTo: "/today" });
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "a@example.com", password: "x" });
    expect(completeSignIn).toHaveBeenCalledWith(expect.anything(), { id: "u1", email: "a@example.com", metadata: {} });
  });

  it("rejects bad input and bad credentials", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect((await post({ email: "nope" })).status).toBe(400);
    signInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { message: "Invalid login credentials" } } as never);
    expect((await post({ email: "a@example.com", password: "wrong" })).status).toBe(401);
  });

  it("reports Supabase rate limiting as 429, not as bad credentials", async () => {
    vi.stubEnv("NODE_ENV", "development");
    signInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { status: 429, message: "rate limit" } } as never);
    expect((await post({ email: "a@example.com", password: "x" })).status).toBe(429);
  });
});
