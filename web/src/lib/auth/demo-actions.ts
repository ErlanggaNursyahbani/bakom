"use server";

// Public server action endpoint: refuses unless local demo mode is on (lib/auth/demo.ts).

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { sql } from "../db";
import { requestIp, writeAudit } from "../audit";
import { demoNoLogin } from "./demo";
import { hashPassword } from "./password";
import { createSession } from "./session";

/** The "user" button signs in as this account, created on first use (random, unknown password). */
const DEMO_USER_EMAIL = "user@bakom.test";

const roleSchema = z.enum(["admin", "user"]);

async function demoAccountId(role: "admin" | "user"): Promise<string | null> {
  if (role === "admin") {
    const [admin] = await sql<{ id: string }[]>`
      select id from users where email = ${process.env.BAKOM_ADMIN_EMAIL ?? ""} and role = 'admin' and active`;
    return admin?.id ?? null;
  }
  const hash = await hashPassword(randomBytes(32).toString("base64url"));
  const [user] = await sql<{ id: string }[]>`
    insert into users (email, name, role, password_hash)
    values (${DEMO_USER_EMAIL}, 'User Demo', 'user', ${hash})
    on conflict (email) do update set email = excluded.email
    returning id`;
  return user?.id ?? null;
}

/** "Masuk sebagai Admin / User" on the demo login page. */
export async function demoLoginAction(form: FormData): Promise<void> {
  if (!demoNoLogin()) notFound();
  const role = roleSchema.parse(form.get("role"));
  const id = await demoAccountId(role);
  if (!id) notFound();
  const ip = await requestIp();
  await createSession(id, true, { ip, userAgent: (await headers()).get("user-agent") });
  await writeAudit({ actorId: id, action: "auth.login", meta: { demo: true, role }, ip });
  redirect("/");
}
