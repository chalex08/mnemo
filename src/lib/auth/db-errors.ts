/**
 * True if `err` (or its `cause`, as wrapped by Drizzle) is a Postgres
 * unique-constraint violation (SQLSTATE 23505), optionally on `constraint`.
 */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  let current: unknown = err;
  for (let depth = 0; current && depth < 4; depth++) {
    const e = current as { code?: unknown; constraint_name?: unknown; constraint?: unknown; cause?: unknown };
    if (e.code === "23505") {
      if (!constraint) return true;
      const name = e.constraint_name ?? e.constraint;
      return typeof name !== "string" || name === constraint;
    }
    current = e.cause;
  }
  return false;
}
