import { randomBytes, randomUUID } from "node:crypto";
import type { Sql } from "../../src/db/client";

export type TempAuthUser = { id: string; email: string; password: string };

/**
 * Creates a confirmed email + password Supabase auth user directly in the database, so a test can
 * sign in as a brand-new person through POST /auth/password without sending any email.
 * Delete it with deleteTempAuthUser: the Mnemo profile and all of its data cascade.
 */
export async function createTempAuthUser(sql: Sql, fullName = "Temp Tester"): Promise<TempAuthUser> {
  const id = randomUUID();
  const email = `e2e-${Date.now()}-${randomBytes(3).toString("hex")}@example.test`;
  const password = `pw-${randomBytes(12).toString("hex")}`;
  await sql`
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            -- Supabase Auth can't read NULLs in these token columns: use empty strings.
                            confirmation_token, recovery_token, email_change, email_change_token_new,
                            email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values (${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${email},
            extensions.crypt(${password}, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', ${sql.json({ full_name: fullName })}, now(), now(),
            '', '', '', '', '', '', '', '')`;
  await sql`
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
    values (${randomUUID()}, ${id}, ${id}, 'email', ${sql.json({ sub: id, email, email_verified: true })}, now(), now())`;
  return { id, email, password };
}

/** Gives a temp auth user an onboarded Mnemo profile and settings (as if they had joined). */
export async function createTempMember(
  sql: Sql,
  opts: { fullName?: string; preferredLanguage?: "cpp" | "python" } = {},
): Promise<TempAuthUser & { username: string }> {
  const user = await createTempAuthUser(sql, opts.fullName);
  const username = `e2e_${randomBytes(4).toString("hex")}`;
  await sql`
    insert into profiles (user_id, username, display_name, onboarded)
    values (${user.id}, ${username}, ${opts.fullName ?? "Temp Tester"}, true)`;
  await sql`
    insert into user_settings (user_id, preferred_language)
    values (${user.id}, ${opts.preferredLanguage ?? "cpp"})`;
  return { ...user, username };
}

export async function deleteTempAuthUser(sql: Sql, id: string): Promise<void> {
  await sql`delete from auth.users where id = ${id}`;
}
