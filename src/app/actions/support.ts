"use server";

import { redirect } from "next/navigation";
import { tx, one, q, fail, pool } from "@/lib/db";
import { requireAdmin, requireMember, clientIp } from "@/lib/auth";
import { handle, str } from "@/lib/action";
import { saveUpload } from "@/lib/upload";
import { normPhone, isPhone } from "@/lib/validate";
import { audit } from "@/lib/engine";
import {
  createResetRequest,
  createTicket,
  addMessage,
  approveReset,
  rejectReset,
  completeReset,
  ticketByAccess,
} from "@/lib/support";

const statusUrl = (number: string, code: string) =>
  `/support/status?t=${encodeURIComponent(number)}&c=${encodeURIComponent(code)}`;

// ------------------------------------------------------------------ public (not logged in)

export async function submitResetAction(fd: FormData) {
  let dest = "/forgot-password";
  await handle(
    "/forgot-password",
    async () => {
      const phone = normPhone(str(fd, "phone"));
      const name = str(fd, "name");
      if (name.length < 3) fail("Enter your full name.");
      if (!isPhone(phone)) fail("Enter a valid mobile number (03xxxxxxxxx) so the office can contact you.");
      const proof = await saveUpload(fd.get("screenshot"), ["image"], { private: true });
      const ip = await clientIp();
      const r = await tx((c) =>
        createResetRequest(c, {
          member: str(fd, "member"),
          name,
          phone,
          method: str(fd, "method"),
          ref: str(fd, "ref").slice(0, 100),
          proof: proof ?? "",
          note: str(fd, "note").slice(0, 1000),
          ip,
        }),
      );
      dest = `${statusUrl(r.number, r.code)}&new=1`;
      return `Request ${r.number} sent. Save your ticket number and tracking code.`;
    },
    () => dest,
  );
}

export async function publicReplyAction(fd: FormData) {
  const number = str(fd, "t");
  const code = str(fd, "c");
  await handle(statusUrl(number, code), async () => {
    const t = await ticketByAccess(number, code);
    if (!t) return redirect("/support/status?err=Ticket+not+found.+Check+the+number+and+tracking+code.");
    if (["completed", "closed"].includes(t.status)) fail("This request is closed. Submit a new one if you need help.");
    const file = await saveUpload(fd.get("file"), ["image", "pdf"], { private: true });
    await tx((c) => addMessage(c, t.id, "member", null, str(fd, "body"), file));
    return "Message sent. The office will reply here.";
  });
}

export async function publicSetPasswordAction(fd: FormData) {
  const number = str(fd, "t");
  const code = str(fd, "c");
  await handle(
    statusUrl(number, code),
    async () => {
      const t = await ticketByAccess(number, code);
      if (!t) return redirect("/support/status?err=Ticket+not+found.");
      await tx(async (c) => {
        const fresh = await one("SELECT * FROM support_tickets WHERE id = $1 FOR UPDATE", [t.id], c);
        await completeReset(c, fresh!, String(fd.get("password") ?? ""), String(fd.get("confirm") ?? ""));
      });
      return "Password changed. Log in with your new password.";
    },
    "/login",
  );
}

// ------------------------------------------------------------------ members

export async function memberCreateTicketAction(fd: FormData) {
  const me = await requireMember();
  let dest = "/dashboard/support";
  await handle(
    "/dashboard/support",
    async () => {
      const file = await saveUpload(fd.get("file"), ["image", "pdf"], { private: true });
      const number = await tx((c) =>
        createTicket(c, me, { category: str(fd, "category"), subject: str(fd, "subject"), body: str(fd, "body"), attachment: file }),
      );
      dest = `/dashboard/support/${number}`;
      return `Ticket ${number} created. We will reply here.`;
    },
    () => dest,
  );
}

export async function memberReplyAction(fd: FormData) {
  const me = await requireMember();
  const number = str(fd, "number");
  await handle(`/dashboard/support/${number}`, async () => {
    const t = await one("SELECT * FROM support_tickets WHERE number = $1 AND user_id = $2", [number, me.id]);
    if (!t) return redirect("/dashboard/support?err=Ticket+not+found.");
    if (["completed", "closed"].includes(t.status)) return redirect(`/dashboard/support/${number}?err=This+ticket+is+closed.`);
    const file = await saveUpload(fd.get("file"), ["image", "pdf"], { private: true });
    await tx((c) => addMessage(c, t.id, "member", me.id, str(fd, "body"), file));
    return "Message sent.";
  });
}

export async function memberCloseAction(fd: FormData) {
  const me = await requireMember();
  const number = str(fd, "number");
  await handle(`/dashboard/support/${number}`, async () => {
    await q(
      `UPDATE support_tickets SET status = 'closed', needs_admin = FALSE, updated_at = now()
       WHERE number = $1 AND user_id = $2 AND kind = 'general'`,
      [number, me.id],
    );
    return "Ticket closed. Thank you!";
  });
}

// ------------------------------------------------------------------ admin

export async function adminReplyAction(fd: FormData) {
  const admin = await requireAdmin();
  const number = str(fd, "number");
  await handle(`/admin/support/${number}`, async () => {
    const t = await one("SELECT id FROM support_tickets WHERE number = $1", [number]);
    if (!t) return redirect("/admin/support?err=Ticket+not+found.");
    const file = await saveUpload(fd.get("file"), ["image", "pdf"], { private: true });
    await tx((c) => addMessage(c, t.id, "admin", admin.id, str(fd, "body"), file));
    return "Reply sent.";
  });
}

export async function adminApproveResetAction(fd: FormData) {
  const admin = await requireAdmin();
  const number = str(fd, "number");
  await handle(`/admin/support/${number}`, async () => {
    const t = await one("SELECT id FROM support_tickets WHERE number = $1", [number]);
    if (!t) return redirect("/admin/support?err=Ticket+not+found.");
    await tx((c) => approveReset(c, t.id, admin.id, str(fd, "note")));
    return "Payment approved. The member can now set a new password from the status page.";
  });
}

export async function adminRejectResetAction(fd: FormData) {
  const admin = await requireAdmin();
  const number = str(fd, "number");
  await handle(`/admin/support/${number}`, async () => {
    const t = await one("SELECT id FROM support_tickets WHERE number = $1", [number]);
    if (!t) return redirect("/admin/support?err=Ticket+not+found.");
    await tx((c) => rejectReset(c, t.id, admin.id, str(fd, "reason")));
    return "Request rejected. The member sees your reason.";
  });
}

export async function adminTicketStatusAction(fd: FormData) {
  const admin = await requireAdmin();
  const number = str(fd, "number");
  const to = str(fd, "to");
  await handle(`/admin/support/${number}`, async () => {
    if (!["closed", "open"].includes(to)) fail("Unknown status.");
    const t = await one("SELECT id, kind, status FROM support_tickets WHERE number = $1", [number]);
    if (!t) return redirect("/admin/support?err=Ticket+not+found.");
    if (t.kind !== "general") return redirect(`/admin/support/${number}?err=Use+Approve+or+Reject+for+password+requests.`);
    await q(
      `UPDATE support_tickets SET status = $2, needs_admin = $3, handled_by = $4, updated_at = now() WHERE id = $1`,
      [t.id, to, to === "open", admin.id],
    );
    await audit(pool(), admin.id, `support.${to}`, { number });
    return to === "closed" ? "Ticket closed." : "Ticket reopened.";
  });
}
