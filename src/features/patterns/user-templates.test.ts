import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const auth = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => {
    if (!auth.userId) throw new Error("NEXT_REDIRECT /login");
    return { id: auth.userId, email: null, isAdmin: false, profile: {} };
  }),
}));

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { patterns, userTemplates } from "@/db/schema";
import { getDrillPatterns } from "@/features/drills/queries";
import { createTestPattern, createTestUser, resetDb } from "@/test/db";
import { resetCustomTemplateAction, saveCustomTemplateAction } from "./actions";
import { deleteCustomTemplate, getCustomTemplates, saveCustomTemplate } from "./user-templates";
import { customFlags, effectiveTemplates, USER_TEMPLATE_MAX } from "./user-templates-core";

beforeEach(async () => {
  await resetDb(db);
  auth.userId = "";
});

async function patternWithTemplates() {
  const p = await createTestPattern(db);
  await db
    .update(patterns)
    .set({ templateCpp: "// ref cpp", templatePython: "# ref py3", templatePython2: "# ref py2" })
    .where(eq(patterns.id, p.id));
  return p;
}

describe("effectiveTemplates", () => {
  const reference = { cpp: "ref cpp", python: "ref py3", python2: "ref py2" };

  it("uses the reference when the user has no own template", () => {
    expect(effectiveTemplates(reference, {})).toEqual(reference);
    expect(customFlags({})).toEqual({ cpp: false, python: false, python2: false });
  });

  it("replaces only the languages the user wrote", () => {
    expect(effectiveTemplates(reference, { python2: "mine" })).toEqual({ ...reference, python2: "mine" });
    expect(customFlags({ python2: "mine" })).toEqual({ cpp: false, python: false, python2: true });
  });
});

describe("custom template storage", () => {
  it("saves, replaces and deletes one row per (user, pattern, language)", async () => {
    const user = await createTestUser(db);
    const p = await patternWithTemplates();

    await saveCustomTemplate(user.userId, { patternId: p.id, language: "cpp", code: "v1" });
    await saveCustomTemplate(user.userId, { patternId: p.id, language: "cpp", code: "v2" });
    await saveCustomTemplate(user.userId, { patternId: p.id, language: "python2", code: "py2" });
    expect((await getCustomTemplates(user.userId)).get(p.id)).toEqual({ cpp: "v2", python2: "py2" });
    expect(await db.select().from(userTemplates)).toHaveLength(2);

    expect(await deleteCustomTemplate(user.userId, p.id, "cpp")).toBe(true);
    expect(await deleteCustomTemplate(user.userId, p.id, "cpp")).toBe(false);
    expect((await getCustomTemplates(user.userId, [p.id])).get(p.id)).toEqual({ python2: "py2" });
  });

  it("keeps every user's templates separate", async () => {
    const [a, b] = [await createTestUser(db), await createTestUser(db)];
    const p = await patternWithTemplates();
    await saveCustomTemplate(a.userId, { patternId: p.id, language: "python", code: "a's" });
    expect((await getCustomTemplates(b.userId)).size).toBe(0);
    expect(await deleteCustomTemplate(b.userId, p.id, "python")).toBe(false);
    expect((await getCustomTemplates(a.userId)).get(p.id)).toEqual({ python: "a's" });
  });
});

describe("custom template actions", () => {
  it("validates input and saves for the signed-in user only", async () => {
    const user = await createTestUser(db);
    const p = await patternWithTemplates();
    auth.userId = user.userId;

    expect(await saveCustomTemplateAction({ patternId: p.id, language: "cpp", code: "   " })).toMatchObject({ ok: false });
    expect(
      await saveCustomTemplateAction({ patternId: p.id, language: "cpp", code: "x".repeat(USER_TEMPLATE_MAX + 1) }),
    ).toMatchObject({ ok: false });
    expect(
      await saveCustomTemplateAction({ patternId: crypto.randomUUID(), language: "cpp", code: "x" }),
    ).toEqual({ ok: false, error: "That pattern wasn't found." });

    expect(await saveCustomTemplateAction({ patternId: p.id, language: "cpp", code: "int mine;" })).toEqual({ ok: true });
    const rows = await db.select().from(userTemplates);
    expect(rows).toMatchObject([{ userId: user.userId, patternId: p.id, language: "cpp", code: "int mine;" }]);

    expect(await resetCustomTemplateAction({ patternId: p.id, language: "cpp" })).toEqual({ ok: true });
    expect(await db.select().from(userTemplates)).toHaveLength(0);
  });

  it("requires a signed-in user", async () => {
    const p = await patternWithTemplates();
    await expect(saveCustomTemplateAction({ patternId: p.id, language: "cpp", code: "x" })).rejects.toThrow(/login/);
  });
});

describe("getDrillPatterns", () => {
  it("drills the user's own template where they have one and the reference otherwise", async () => {
    const [me, other] = [await createTestUser(db), await createTestUser(db)];
    const p = await patternWithTemplates();
    await saveCustomTemplate(me.userId, { patternId: p.id, language: "python", code: "# my py3" });

    const [mine] = await getDrillPatterns(me.userId);
    expect(mine.templates).toEqual({ cpp: "// ref cpp", python: "# my py3", python2: "# ref py2" });
    expect(mine.custom).toEqual({ cpp: false, python: true, python2: false });

    const [theirs] = await getDrillPatterns(other.userId);
    expect(theirs.templates.python).toBe("# ref py3");
    expect(theirs.custom.python).toBe(false);
  });

  it("makes a pattern drillable with only the user's own template", async () => {
    const user = await createTestUser(db);
    const p = await createTestPattern(db); // no reference templates
    expect(await getDrillPatterns(user.userId)).toEqual([]);
    await saveCustomTemplate(user.userId, { patternId: p.id, language: "cpp", code: "int x;" });
    expect((await getDrillPatterns(user.userId)).map((d) => d.id)).toEqual([p.id]);
  });
});
