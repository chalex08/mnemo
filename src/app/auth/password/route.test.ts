import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const signInWithPassword = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithPassword } }),
}));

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
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "a@example.com", password: "x" });
  });

  it("rejects bad input and bad credentials", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect((await post({ email: "nope" })).status).toBe(400);
    signInWithPassword.mockResolvedValueOnce({ error: { message: "Invalid login credentials" } } as never);
    expect((await post({ email: "a@example.com", password: "wrong" })).status).toBe(401);
  });
});
