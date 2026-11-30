"use server";

import { redirect } from "next/navigation";
import { one, fail, insert } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { createSession, destroySession, tooManyAttempts, recordAttempt, clientIp } from "@/lib/auth";
import { validateSignup, createMember, verificationOn, startVerification, verifySignup, resendCode, maskEmail } from "@/lib/registration";
import { handle, str, numv } from "@/lib/action";
import { normPhone, isPhone } from "@/lib/validate";

export async function registerAction(fd: FormData) {
  const back = `/register?ref=${encodeURIComponent(str(fd, "ref"))}&leg=${str(fd, "leg") === "R" ? "R" : "L"}`;
  let dest = "/dashboard/activate";
  await handle(
    back,
    async () => {
      const verify = await verificationOn();
      const data = await validateSignup(fd, verify);
      if (verify) {
        const token = await startVerification(data, await clientIp());
        dest = `/register/verify?t=${token}`;
        return `We sent a 6-digit code to ${maskEmail(data.email!)}. Enter it below to finish.`;
      }
      const u = await createMember(data, false);
      await createSession(u.id);
      return `Welcome! Your ID is ${u.code}. Pay at the office and enter your E-Pin to activate.`;
    },
    () => dest,
  );
}

export async function verifySignupAction(fd: FormData) {
  const token = str(fd, "t");
  await handle(
    `/register/verify?t=${encodeURIComponent(token)}`,
    async () => {
      const u = await verifySignup(token, str(fd, "code"));
      await createSession(u.id);
      return `Email verified. Welcome! Your ID is ${u.code}. Pay at the office and enter your E-Pin to activate.`;
    },
    "/dashboard/activate",
  );
}

export async function resendSignupCodeAction(fd: FormData) {
  const token = str(fd, "t");
  await handle(`/register/verify?t=${encodeURIComponent(token)}`, async () => {
    await resendCode(token);
    return "A new code is on its way. Check your inbox and spam folder.";
  });
}

export async function loginAction(fd: FormData) {
  const id = str(fd, "id");
  const password = String(fd.get("password") ?? "");
  let dest = "/dashboard";
  await handle(
    "/login",
    async () => {
      if (!id || !password) fail("Enter your ID, mobile number or email and your password.");
      if (await tooManyAttempts(id)) fail("Too many failed attempts. Try again in 15 minutes.");
      const phone = normPhone(id);
      const u = await one(
        `SELECT id, role, status, password_hash FROM users
         WHERE upper(code) = upper($1) OR (phone = $2 AND $2 <> '') OR (lower(email) = lower($1) AND $1 LIKE '%@%')
         ORDER BY (role = 'admin') DESC, id LIMIT 1`,
        [id, isPhone(phone) ? phone : ""],
      );
      if (!u || !verifyPassword(password, u.password_hash)) {
        await recordAttempt(id, false);
        fail("Wrong ID, mobile number, email or password.");
      }
      if (u!.status === "blocked") fail("Your account is blocked. Contact support.");
      await recordAttempt(id, true);
      await createSession(u!.id);
      dest = u!.role === "admin" ? "/admin" : "/dashboard";
      return "Welcome back!";
    },
    () => dest,
  );
}

export async function logoutAction() {
  await destroySession();
  redirect("/login?ok=Logged+out.");
}

export async function placeOrderAction(fd: FormData) {
  const slug = str(fd, "slug");
  await handle(`/product/${slug}`, async () => {
    const p = await one(
      "SELECT * FROM products WHERE slug = $1 AND active AND status = 'approved' AND NOT is_package",
      [slug],
    );
    if (!p) fail("Product not available.");
    const qty = Math.max(1, Math.min(20, Math.floor(numv(fd, "qty") || 1)));
    const name = str(fd, "name");
    const phone = normPhone(str(fd, "phone"));
    const city = str(fd, "city");
    const address = str(fd, "address");
    if (name.length < 3 || !isPhone(phone) || address.length < 5 || !city)
      fail("Enter name, a valid mobile number, city and full address.");
    const o = { id: 0 };
    o.id = await insert(
      `INSERT INTO orders (kind, product_id, product_name, vendor_id, qty, amount, customer_name, phone, address, city)
       VALUES ('store',$1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [p!.id, p!.name, p!.vendor_id, qty, p!.price * qty, name, phone, address, city],
    );
    return `Order #${o!.id} placed! Cash on delivery. Our team will call you to confirm.`;
  });
}
