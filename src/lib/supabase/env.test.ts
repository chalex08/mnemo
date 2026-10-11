import { describe, expect, it } from "vitest";
import { normalizeSupabaseUrl } from "./env";

describe("normalizeSupabaseUrl", () => {
  it("keeps a plain project URL", () => {
    expect(normalizeSupabaseUrl("https://abc.supabase.co")).toBe("https://abc.supabase.co");
  });
  it("strips trailing slashes and the REST path", () => {
    expect(normalizeSupabaseUrl("https://abc.supabase.co/")).toBe("https://abc.supabase.co");
    expect(normalizeSupabaseUrl("https://abc.supabase.co/rest/v1/")).toBe("https://abc.supabase.co");
    expect(normalizeSupabaseUrl(" http://127.0.0.1:54321/rest/v1 ")).toBe("http://127.0.0.1:54321");
  });
  it("rejects garbage", () => {
    expect(() => normalizeSupabaseUrl("abc.supabase.co")).toThrow(/not a valid URL/);
  });
});
