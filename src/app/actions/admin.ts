"use server";

import { one, q, tx, fail, pool, insert, run } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { handle, str, numv, bool } from "@/lib/action";
import { activate, audit, credit, nextMemberCode, runDueClosings } from "@/lib/engine";
import { SETTING_DEFS, DEFAULTS, saveSetting, type SettingKey } from "@/lib/settings";
import {
  generatePins,
  formatPin,
  transferPin,
  processWithdrawal,
  settleStoreOrder,
  runManagerPayout,
} from "@/lib/ops";
import { hashPassword, verifyPassword } from "@/lib/password";
import { saveUpload } from "@/lib/upload";
import { normPhone, normCnic, isPhone } from "@/lib/validate";
import { notify, notifyNewRanks } from "@/lib/notify";
import { welcome } from "@/lib/registration";
import { approveEpinRequest, rejectEpinRequest } from "@/lib/epin-requests";

const back = (fd: FormData, def: string) => {
  const b = str(fd, "_back");
  return b.startsWith("/admin") ? b : def;
};
const money2 = (n: number) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN);
const posNum = (fd: FormData, k: string, label: string) => {
  const v = numv(fd, k);
  if (!Number.isFinite(v) || v < 0) fail(`${label} must be a number (0 or more).`);
  return money2(v);
};

// ---------------------------------------------------------------- settings
export async function saveSettingsAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/settings", async () => {
    const changed: Record<string, unknown> = {};
    for (const key of Object.keys(SETTING_DEFS) as SettingKey[]) {
      const def = SETTING_DEFS[key];
      if (!fd.has(`present_${key}`)) continue;
      let v: unknown;
      if (def.type === "bool") v = bool(fd, key);
      else if (def.type === "number") {
        v = numv(fd, key);
        if (!Number.isFinite(v as number) || (v as number) < 0) fail(`${def.label}: enter a valid number.`);
      } else if (def.type === "list")
        v = str(fd, key)
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean);
      else if (def.type === "select") {
        v = str(fd, key);
        if (!def.options!.some((o) => o.value === v)) fail(`${def.label}: invalid option.`);
      } else v = str(fd, key);
      if (key === "withdrawal_methods" && !(v as string[]).length) fail("Add at least one payment method.");
      if (key === "closing_timezone") {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v as string });
        } catch {
          fail("Invalid timezone, e.g. Asia/Karachi");
        }
      }
      await saveSetting(key, v);
      changed[key] = v;
    }
    await audit(pool(), admin.id, "settings.update", changed);
    return "Settings saved. Changes apply immediately.";
  });
}

export async function resetSettingAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/settings", async () => {
    const key = str(fd, "key") as SettingKey;
    if (!(key in DEFAULTS)) fail("Unknown setting.");
    await q("DELETE FROM settings WHERE `key` = $1", [key]);
    await audit(pool(), admin.id, "settings.reset", { key });
    return "Setting reset to default.";
  });
}

// ---------------------------------------------------------------- plans
export async function savePlanAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/plans", async () => {
    const id = numv(fd, "id");
    const name = str(fd, "name");
    if (name.length < 2) fail("Plan name is required.");
    const vals = [
      name,
      str(fd, "description"),
      posNum(fd, "price", "Price"),
      posNum(fd, "direct_pair_bonus", "Direct pair bonus"),
      posNum(fd, "indirect_pair_bonus", "Indirect pair bonus"),
      posNum(fd, "direct_referral_bonus", "Direct referral bonus"),
      Math.floor(posNum(fd, "daily_cap_pairs", "Daily cap pairs")),
      posNum(fd, "daily_cap_amount", "Daily cap amount"),
      posNum(fd, "monthly_salary", "Monthly salary"),
      bool(fd, "is_distributor"),
      bool(fd, "is_manager"),
      bool(fd, "public"),
      bool(fd, "active"),
      Math.floor(numv(fd, "sort") || 0),
    ];
    if (id > 0) {
      const before = await one("SELECT * FROM plans WHERE id = $1", [id]);
      await q(
        `UPDATE plans SET name=$1, description=$2, price=$3, direct_pair_bonus=$4, indirect_pair_bonus=$5,
           direct_referral_bonus=$6, daily_cap_pairs=$7, daily_cap_amount=$8, monthly_salary=$9,
           is_distributor=$10, is_manager=$11, public=$12, active=$13, sort=$14 WHERE id=$15`,
        [...vals, id],
      );
      await audit(pool(), admin.id, "plan.update", { before, after: vals });
      return `Plan "${name}" saved.`;
    }
    const code =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || `plan-${Date.now()}`;
    await q(
      `INSERT INTO plans (name, description, price, direct_pair_bonus, indirect_pair_bonus, direct_referral_bonus,
         daily_cap_pairs, daily_cap_amount, monthly_salary, is_distributor, is_manager, public, active, sort, code)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [...vals, code],
    );
    await audit(pool(), admin.id, "plan.create", { name });
    return `Plan "${name}" created.`;
  });
}

// ---------------------------------------------------------------- ranks
export async function saveRankAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/ranks", async () => {
    const id = numv(fd, "id");
    const level = Math.floor(numv(fd, "level"));
    const name = str(fd, "name");
    const pairs = Math.floor(numv(fd, "pairs_required"));
    if (!(level > 0) || !name || !(pairs > 0)) fail("Level, name and pairs required are needed.");
    const capP = str(fd, "daily_cap_pairs") === "" ? null : Math.floor(numv(fd, "daily_cap_pairs"));
    const capA = str(fd, "daily_cap_amount") === "" ? null : posNum(fd, "daily_cap_amount", "Cap amount");
    const vals = [
      level,
      name,
      pairs,
      str(fd, "reward_item"),
      posNum(fd, "reward_cash", "Reward cash"),
      capP,
      capA,
      bool(fd, "unlocks_distributor"),
      bool(fd, "unlocks_manager"),
      bool(fd, "active"),
    ];
    if (id > 0) {
      await q(
        `UPDATE ranks SET level=$1, name=$2, pairs_required=$3, reward_item=$4, reward_cash=$5, daily_cap_pairs=$6,
           daily_cap_amount=$7, unlocks_distributor=$8, unlocks_manager=$9, active=$10 WHERE id=$11`,
        [...vals, id],
      );
    } else {
      await q(
        `INSERT INTO ranks (level, name, pairs_required, reward_item, reward_cash, daily_cap_pairs, daily_cap_amount,
           unlocks_distributor, unlocks_manager, active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        vals,
      );
    }
    await audit(pool(), admin.id, id > 0 ? "rank.update" : "rank.create", { level, name, pairs });
    return `Rank "${name}" saved.`;
  });
}

export async function deleteRankAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/ranks", async () => {
    const r = await one("SELECT * FROM ranks WHERE id = $1", [numv(fd, "id")]);
    if (!r) fail("Rank not found.");
    const used = await one("SELECT 1 FROM rank_achievements WHERE rank_level = $1 LIMIT 1", [r!.level]);
    if (used) fail("Members already achieved this rank. Deactivate it instead of deleting.");
    await q("DELETE FROM ranks WHERE id = $1", [r!.id]);
    await audit(pool(), admin.id, "rank.delete", { name: r!.name });
    return "Rank deleted.";
  });
}

export async function rewardDeliveredAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/rewards", async () => {
    const id = numv(fd, "id");
    await q("UPDATE rank_achievements SET status = 'gift_delivered', updated_at = now() WHERE id = $1 AND status = 'gift_pending'", [id]);
    await audit(pool(), admin.id, "reward.delivered", { id });
    return "Gift marked as delivered.";
  });
}

// ---------------------------------------------------------------- products
// ---------------------------------------------------------------- email test
export async function testEmailAction(fd: FormData) {
  await requireAdmin();
  await handle("/admin/tools", async () => {
    const to = str(fd, "to");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) fail("Enter a valid email address.");
    const { sendMail, codeEmail } = await import("@/lib/mailer");
    const { siteUrl } = await import("@/lib/site-url");
    const m = codeEmail({
      site: (await (await import("@/lib/settings")).getSettings()).site_name,
      name: "Admin",
      code: "123456",
      minutes: 15,
      purpose: "This is a test email. Sign-up codes will look like this:",
      baseUrl: await siteUrl(),
    });
    try {
      await sendMail({ ...m, to, subject: "Test email from your ESN website" });
    } catch (e) {
      fail(`Sending failed: ${e instanceof Error ? e.message.slice(0, 200) : "unknown error"}`);
    }
    return `Test email sent to ${to}. Check the inbox and spam folder.`;
  });
}

export async function saveEmailSettingsAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/tools", async () => {
    const { EMAIL_KEYS, mailerConfig, checkResend, DEFAULT_FROM } = await import("@/lib/mailer");
    const upsert = (k: string, v: string) =>
      q(
        `INSERT INTO settings (\`key\`, value, updated_at) VALUES ($1, $2, now())
         ON DUPLICATE KEY UPDATE value = $2, updated_at = now()`,
        [k, JSON.stringify(v)],
      );
    if (str(fd, "do") === "remove") {
      await q("DELETE FROM settings WHERE `key` = $1", [EMAIL_KEYS.resendKey]);
      await audit(pool(), admin.id, "email.settings", { resend_key: "removed" });
      return "Resend API key removed from the admin settings.";
    }
    const key = str(fd, "resend_key").replace(/\s+/g, "");
    const from = str(fd, "from").replace(/\s+/g, " ").trim();
    if (key && !/^re_[A-Za-z0-9_-]{10,}$/.test(key)) fail("That does not look like a Resend API key. It starts with re_");
    if (from && !/^([^<>@]*<)?\s*[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}\s*>?$/.test(from))
      fail("From must be an email address, e.g. Elite Sale Network <no-reply@elitesalenetwork.com>");
    const cur = await mailerConfig();
    const useKey = key || (cur.kind === "resend" ? cur.resendKey : "");
    const useFrom = from || cur.from || DEFAULT_FROM;
    if (!useKey) fail("Paste your Resend API key.");
    const problem = await checkResend(useKey, useFrom);
    if (problem) fail(problem);
    if (key) await upsert(EMAIL_KEYS.resendKey, key);
    if (from) await upsert(EMAIL_KEYS.from, from);
    await audit(pool(), admin.id, "email.settings", { resend_key: key ? "updated" : "unchanged", from: useFrom });
    return `Email is active. Codes are sent from ${useFrom}. Send a test below to confirm.`;
  });
}

// ---------------------------------------------------------------- social links
export async function saveSocialLinkAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/social-links", async () => {
    const { PLATFORMS, normalizeSocialUrl } = await import("@/lib/social");
    const id = numv(fd, "id");
    const platform = str(fd, "platform");
    if (!PLATFORMS[platform]) fail("Choose a platform.");
    const url = normalizeSocialUrl(platform, str(fd, "url"));
    if (!url) fail("Enter a valid link (https://…), @handle, or WhatsApp number.");
    const label = str(fd, "label").slice(0, 120);
    if (id > 0) {
      await q("UPDATE social_links SET platform=$1, url=$2, label=$3, active=$4 WHERE id=$5", [platform, url, label, bool(fd, "active"), id]);
    } else {
      const next = await one<{ n: number }>("SELECT coalesce(max(sort), 0) + 1 AS n FROM social_links");
      await q("INSERT INTO social_links (platform, url, label, active, sort) VALUES ($1,$2,$3,$4,$5)", [
        platform, url, label, bool(fd, "active"), Number(next?.n ?? 1),
      ]);
    }
    await audit(pool(), admin.id, id > 0 ? "social.update" : "social.create", { platform, url });
    return `${PLATFORMS[platform].name} link saved. It now shows on the website.`;
  });
}

export async function deleteSocialLinkAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/social-links", async () => {
    const l = await one("SELECT platform, url FROM social_links WHERE id = $1", [numv(fd, "id")]);
    if (!l) fail("Link not found.");
    await q("DELETE FROM social_links WHERE id = $1", [numv(fd, "id")]);
    await audit(pool(), admin.id, "social.delete", { platform: l!.platform, url: l!.url });
    return "Link deleted.";
  });
}

export async function moveSocialLinkAction(fd: FormData) {
  await requireAdmin();
  await handle("/admin/social-links", async () => {
    const rows = await q<{ id: number }>("SELECT id FROM social_links ORDER BY sort, id");
    const i = rows.findIndex((r) => r.id === numv(fd, "id"));
    const j = str(fd, "dir") === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= rows.length) return "Order unchanged.";
    [rows[i], rows[j]] = [rows[j], rows[i]];
    await tx(async (c) => {
      for (let k = 0; k < rows.length; k++) await q("UPDATE social_links SET sort = $2 WHERE id = $1", [rows[k].id, k + 1], c);
    });
    return "Order updated.";
  });
}

// ---------------------------------------------------------------- payment methods
export async function savePaymentMethodAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/payment-methods", async () => {
    const id = numv(fd, "id");
    const name = str(fd, "name");
    if (name.length < 2) fail("Enter the method name (e.g. JazzCash).");
    const upload = await saveUpload(fd.get("qr"), ["image"]);
    let qr = upload || str(fd, "qr_url");
    if (bool(fd, "remove_qr")) qr = "";
    if (qr && !/^(\/uploads\/|https?:\/\/|\/)/.test(qr)) fail("QR link must start with https:// or be an uploaded image.");
    const vals = [
      name.slice(0, 100),
      str(fd, "account_title").slice(0, 150),
      str(fd, "account_number").slice(0, 100),
      str(fd, "bank_name").slice(0, 150),
      qr.slice(0, 1000),
      str(fd, "instructions").slice(0, 480),
      bool(fd, "active"),
      Math.floor(numv(fd, "sort") || 0),
    ];
    if (id > 0) {
      await q(
        `UPDATE payment_methods SET name=$1, account_title=$2, account_number=$3, bank_name=$4, qr_url=$5, instructions=$6,
           active=$7, sort=$8 WHERE id=$9`,
        [...vals, id],
      );
    } else {
      await q(
        `INSERT INTO payment_methods (name, account_title, account_number, bank_name, qr_url, instructions, active, sort)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        vals,
      );
    }
    await audit(pool(), admin.id, id > 0 ? "payment_method.update" : "payment_method.create", { name });
    return `Payment method "${name}" saved.`;
  });
}

export async function deletePaymentMethodAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/payment-methods", async () => {
    const m = await one("SELECT name FROM payment_methods WHERE id = $1", [numv(fd, "id")]);
    if (!m) fail("Payment method not found.");
    await q("DELETE FROM payment_methods WHERE id = $1", [numv(fd, "id")]);
    await audit(pool(), admin.id, "payment_method.delete", { name: m!.name });
    return `Payment method "${m!.name}" deleted.`;
  });
}

/** Quick price update for company products and joining plans (Admin → Products → Prices). */
export async function quickPricesAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/products", async () => {
    const changes: string[] = [];
    await tx(async (c) => {
      for (const [key, raw] of fd.entries()) {
        const m = /^(product|plan)_(\d+)$/.exec(key);
        if (!m) continue;
        const price = money2(Number(String(raw).replace(/,/g, "")));
        if (!Number.isFinite(price) || price < 0) fail("Prices must be numbers (0 or more).");
        const table = m[1] === "product" ? "products" : "plans";
        const row = await one(`SELECT name, price FROM ${table} WHERE id = $1`, [Number(m[2])], c);
        if (!row || Number(row.price) === price) continue;
        await q(`UPDATE ${table} SET price = $2 WHERE id = $1`, [Number(m[2]), price], c);
        changes.push(`${row.name}: ${row.price} → ${price}`);
      }
      if (changes.length) await audit(c, admin.id, "prices.update", { changes });
    });
    return changes.length ? `Prices updated (${changes.length}). Every page now shows the new prices.` : "No price changed.";
  });
}

export async function saveProductAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle(back(fd, "/admin/products"), async () => {
    const id = numv(fd, "id");
    const name = str(fd, "name");
    if (name.length < 2) fail("Product name is required.");
    const upload = await saveUpload(fd.get("image"), ["image"]);
    const image = upload || str(fd, "image_url");
    const slug =
      str(fd, "slug") ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    const vals = [
      slug,
      name,
      str(fd, "category") || "General",
      str(fd, "description"),
      str(fd, "specs"),
      posNum(fd, "price", "Price"),
      image,
      bool(fd, "is_package"),
      bool(fd, "active"),
      Math.floor(numv(fd, "sort") || 0),
    ];
    if (id > 0) {
      await q(
        `UPDATE products SET slug=$1, name=$2, category=$3, description=$4, specs=$5, price=$6, image_url=$7,
           is_package=$8, active=$9, sort=$10 WHERE id=$11`,
        [...vals, id],
      );
    } else {
      await q(
        `INSERT INTO products (slug, name, category, description, specs, price, image_url, is_package, active, sort, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'approved')`,
        vals,
      );
    }
    await audit(pool(), admin.id, id > 0 ? "product.update" : "product.create", { name });
    return `Product "${name}" saved.`;
  });
}

export async function reviewProductAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/products?tab=vendor", async () => {
    const status = str(fd, "status") === "approved" ? "approved" : "rejected";
    await q("UPDATE products SET status = $2, admin_note = $3 WHERE id = $1 AND vendor_id IS NOT NULL", [
      numv(fd, "id"),
      status,
      str(fd, "note") || null,
    ]);
    await audit(pool(), admin.id, `product.${status}`, { id: numv(fd, "id") });
    return `Product ${status}.`;
  });
}

// ---------------------------------------------------------------- members
export async function createMemberAction(fd: FormData) {
  const admin = await requireAdmin();
  let code = "";
  await handle(
    "/admin/members/new",
    async () => {
      const name = str(fd, "name");
      const phone = normPhone(str(fd, "phone"));
      const cnic = str(fd, "cnic") ? normCnic(str(fd, "cnic")) : "";
      const password = String(fd.get("password") ?? "");
      const isCompany = bool(fd, "is_company");
      if (name.length < 2) fail("Name is required.");
      if (!isCompany && !isPhone(phone)) fail("Enter a valid mobile number.");
      if (str(fd, "cnic") && !cnic) fail("CNIC must be 13 digits.");
      if (password.length < 8) fail("Password must be at least 8 characters.");
      if (!isCompany && (await one("SELECT 1 FROM users WHERE phone = $1", [phone]))) fail("Mobile number already registered.");
      if (cnic && (await one("SELECT 1 FROM users WHERE cnic = $1", [cnic]))) fail("CNIC already registered.");
      const email = str(fd, "email").toLowerCase();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail("Enter a valid email address or leave it empty.");
      const plan = await one("SELECT id FROM plans WHERE id = $1", [numv(fd, "plan_id")]);
      if (!plan) fail("Choose a plan.");
      const leg = str(fd, "leg") === "R" ? "R" : "L";
      const sponsorCode = str(fd, "sponsor").toUpperCase();
      const sponsor = sponsorCode ? await one("SELECT id FROM users WHERE upper(code) = $1 AND role='member'", [sponsorCode]) : null;
      if (sponsorCode && !sponsor) fail("Sponsor ID not found.");
      const parentCode = str(fd, "parent").toUpperCase();
      const activation = str(fd, "activation"); // none | cash | company

      let newId = 0;
      const done: { act: { planName: string; invoiceNumber: string | null } | null } = { act: null };
      code = await tx(async (c) => {
        const newCode = await nextMemberCode(c);
        const u = { id: 0 };
        u.id = await insert(
          `INSERT INTO users (code, name, phone, cnic, city, address, password_hash, sponsor_id, preferred_leg, plan_id, product_id, is_company, email)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            newCode, name, phone || `company-${newCode}`, cnic || null, str(fd, "city") || null, str(fd, "address") || null,
            hashPassword(password), sponsor?.id ?? null, leg, plan!.id, numv(fd, "product_id") || null, isCompany, email || null,
          ],
          c,
        );
        if (activation === "cash" || activation === "company") {
          let placement: { parentId: number | null; position: "L" | "R" | null } | undefined;
          if (parentCode === "TOP") placement = { parentId: null, position: null };
          else if (parentCode) {
            const p = await one("SELECT id FROM users WHERE upper(code) = $1", [parentCode], c);
            if (!p) fail("Placement parent ID not found.");
            placement = { parentId: p!.id, position: leg };
          }
          done.act = await activate(c, { userId: u!.id, method: activation === "company" ? "company" : "admin", actorId: admin.id, placement });
        }
        newId = u.id;
        await audit(c, admin.id, "member.create", { code: newCode, activation, isCompany });
        return newCode;
      });
      if (!isCompany) {
        await welcome(newId, plan!.id);
        if (done.act) await notify("activated", newId, { plan: done.act.planName, invoice: done.act.invoiceNumber });
      }
      await notifyNewRanks();
      return `Member ${code} created${activation !== "none" ? " and activated" : ""}.`;
    },
    () => `/admin/members/${code}`,
  );
}

export async function activateMemberAdminAction(fd: FormData) {
  const admin = await requireAdmin();
  const code = str(fd, "code");
  await handle(back(fd, `/admin/members/${code}`), async () => {
    const u = await one("SELECT id FROM users WHERE upper(code) = upper($1)", [code]);
    if (!u) fail("Member not found.");
    const planId = numv(fd, "plan_id");
    if (planId > 0) await q("UPDATE users SET plan_id = $2 WHERE id = $1 AND status = 'inactive'", [u!.id, planId]);
    const method = str(fd, "method");
    const r = await tx((c) =>
      method === "epin"
        ? activate(c, { userId: u!.id, method: "epin", epinCode: str(fd, "pin"), actorId: admin.id })
        : activate(c, { userId: u!.id, method: "admin", actorId: admin.id }),
    );
    await notify("activated", u!.id, { plan: r.planName, invoice: r.invoiceNumber });
    await notifyNewRanks();
    return `${r.code} activated. Invoice ${r.invoiceNumber}.`;
  });
}

export async function updateMemberAction(fd: FormData) {
  const admin = await requireAdmin();
  const code = str(fd, "code");
  await handle(`/admin/members/${code}`, async () => {
    const u = await one("SELECT * FROM users WHERE code = $1", [code]);
    if (!u) fail("Member not found.");
    const phone = normPhone(str(fd, "phone"));
    const cnic = str(fd, "cnic") ? normCnic(str(fd, "cnic")) : null;
    if (!u!.is_company && !isPhone(phone)) fail("Enter a valid mobile number.");
    if (str(fd, "cnic") && !cnic) fail("CNIC must be 13 digits.");
    await q(
      `UPDATE users SET name=$2, phone=$3, cnic=$4, email=$5, city=$6, address=$7,
         distributor_override=$8, manager_override=$9, plan_id = CASE WHEN status='inactive' AND $10 > 0 THEN $10 ELSE plan_id END,
         payout_method=$11, payout_title=$12, payout_account=$13, payout_bank=$14
       WHERE id=$1`,
      [
        u!.id, str(fd, "name"), u!.is_company ? u!.phone : phone, cnic, str(fd, "email") || null, str(fd, "city") || null,
        str(fd, "address") || null, bool(fd, "distributor_override"), bool(fd, "manager_override"), numv(fd, "plan_id") || 0,
        str(fd, "payout_method") || null, str(fd, "payout_title") || null, str(fd, "payout_account") || null,
        str(fd, "payout_bank") || null,
      ],
    );
    await audit(pool(), admin.id, "member.update", { code });
    return "Member updated.";
  });
}

export async function memberStatusAction(fd: FormData) {
  const admin = await requireAdmin();
  const code = str(fd, "code");
  await handle(`/admin/members/${code}`, async () => {
    const u = await one("SELECT id, status, activated_at FROM users WHERE code = $1 AND role = 'member'", [code]);
    if (!u) fail("Member not found.");
    const block = str(fd, "do") === "block";
    const status = block ? "blocked" : u!.activated_at ? "active" : "inactive";
    await q("UPDATE users SET status = $2 WHERE id = $1", [u!.id, status]);
    if (block) await q("DELETE FROM sessions WHERE user_id = $1", [u!.id]);
    await audit(pool(), admin.id, block ? "member.block" : "member.unblock", { code });
    return block ? "Member blocked (pair income is flushed while blocked)." : "Member unblocked.";
  });
}

export async function resetPasswordAction(fd: FormData) {
  const admin = await requireAdmin();
  const code = str(fd, "code");
  await handle(`/admin/members/${code}`, async () => {
    const pw = String(fd.get("password") ?? "");
    if (pw.length < 8) fail("Password must be at least 8 characters.");
    const u = await one("SELECT id FROM users WHERE code = $1", [code]);
    if (u) await q("UPDATE users SET password_hash = $2 WHERE id = $1", [u.id, hashPassword(pw)]);
    if (!u) fail("Member not found.");
    await q("DELETE FROM sessions WHERE user_id = $1", [u!.id]);
    await audit(pool(), admin.id, "member.password_reset", { code });
    return "Password reset. Give the new password to the member.";
  });
}

export async function walletAdjustAction(fd: FormData) {
  const admin = await requireAdmin();
  const code = str(fd, "code");
  await handle(back(fd, `/admin/members/${code}`), async () => {
    const u = await one("SELECT id FROM users WHERE upper(code) = upper($1) AND role = 'member'", [code]);
    if (!u) fail("Member ID not found.");
    const wallet = str(fd, "wallet") === "epin" ? "epin" : "earning";
    const amount = money2(numv(fd, "amount"));
    const kind = str(fd, "kind"); // fund | adjust
    const reason = str(fd, "reason");
    if (!amount || !Number.isFinite(amount)) fail("Enter an amount (use minus for deduction).");
    if (kind !== "fund" && reason.length < 3) fail("Write a reason for the adjustment.");
    if (kind === "fund" && amount < 0) fail("Fund transfer must be positive.");
    await tx(async (c) => {
      await credit(
        c,
        u!.id,
        kind === "fund" ? "epin" : wallet,
        kind === "fund" ? "admin_fund" : "admin_adjust",
        amount,
        kind === "fund" ? `Fund transfer from company${reason ? ": " + reason : ""}` : `Admin: ${reason}`,
      );
      await audit(c, admin.id, kind === "fund" ? "wallet.fund" : "wallet.adjust", { code, wallet, amount, reason });
    });
    return kind === "fund" ? `Rs. ${amount} added to ${code}'s E-Pin wallet.` : "Wallet adjusted.";
  });
}

// ---------------------------------------------------------------- e-pins
export async function generatePinsAction(fd: FormData) {
  const admin = await requireAdmin();
  let batch = "";
  await handle(
    "/admin/epins",
    async () => {
      const ownerCode = str(fd, "owner");
      let ownerId: number | null = null;
      if (ownerCode) {
        const o = await one("SELECT id FROM users WHERE upper(code) = upper($1) AND role = 'member'", [ownerCode]);
        if (!o) fail("Owner ID not found.");
        ownerId = o!.id;
      }
      const r = await tx((c) =>
        generatePins(c, { planId: numv(fd, "plan_id"), count: Math.floor(numv(fd, "count")), ownerId, actorId: admin.id }),
      );
      batch = r.batch;
      return `${r.codes.length} E-Pins generated (batch ${r.batch}).`;
    },
    () => `/admin/epins?batch=${batch}`,
  );
}

export async function adminTransferPinAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle(back(fd, "/admin/epins"), async () => {
    const to = await tx((c) => transferPin(c, null, numv(fd, "id"), str(fd, "to"), admin.id));
    return `E-Pin assigned to ${to}.`;
  });
}

export async function revokePinAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle(back(fd, "/admin/epins"), async () => {
    const r = await one("SELECT code FROM epins WHERE id = $1 AND status = 'unused'", [numv(fd, "id")]);
    if (r && !(await run("UPDATE epins SET status = 'revoked' WHERE id = $1 AND status = 'unused'", [numv(fd, "id")])).affectedRows) fail("E-Pin changed. Refresh and try again.");
    if (!r) fail("Only unused E-Pins can be revoked.");
    await audit(pool(), admin.id, "epin.revoke", { pin: r!.code.slice(-4) });
    return "E-Pin revoked.";
  });
}

// ---------------------------------------------------------------- withdrawals
export async function withdrawalAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle(back(fd, "/admin/withdrawals"), async () => {
    const act = str(fd, "do") === "paid" ? "paid" : "rejected";
    const id = numv(fd, "id");
    await tx((c) => processWithdrawal(c, id, act, str(fd, "note"), admin.id));
    await withdrawalMail(id);
    return act === "paid" ? "Marked as paid." : "Rejected and refunded to member.";
  });
}

async function withdrawalMail(id: number) {
  const w = await one("SELECT * FROM withdrawals WHERE id = $1", [id]);
  if (!w || (w.status !== "paid" && w.status !== "rejected")) return;
  await notify(w.status === "paid" ? "withdrawal_paid" : "withdrawal_rejected", w.user_id, {
    id, amount: Number(w.amount), net: Number(w.net), method: w.method, account: w.account_number, note: w.admin_note || "",
  });
}

export async function bulkPayAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/withdrawals", async () => {
    const ids = fd.getAll("ids").map((x) => Number(x)).filter((x) => x > 0);
    if (!ids.length) fail("Select withdrawals first.");
    for (const id of ids) {
      await tx((c) => processWithdrawal(c, id, "paid", "Bulk paid", admin.id));
      await withdrawalMail(id);
    }
    return `${ids.length} withdrawal(s) marked as paid.`;
  });
}

// ---------------------------------------------------------------- online E-Pin payments
export async function paymentRequestAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle(back(fd, "/admin/payments"), async () => {
    const id = numv(fd, "id");
    if (str(fd, "do") === "approve") {
      const r = await tx((c) => approveEpinRequest(c, id, admin.id, str(fd, "note")));
      await notify("payment_approved", r.userId, { number: r.number, pin: formatPin(r.pin), plan: r.plan, amount: r.amount });
      const u = await one("SELECT code, email FROM users WHERE id = $1", [r.userId]);
      return `${r.number} approved. E-Pin created for ${u?.code}${u?.email ? ` and emailed to ${u.email}` : " (no email on file: the member sees it on the Activate page)"}.`;
    }
    const r = await tx((c) => rejectEpinRequest(c, id, admin.id, str(fd, "reason")));
    await notify("payment_rejected", r.userId, { number: r.number, reason: str(fd, "reason"), ref: r.ref });
    return `${r.number} rejected. The member was told the reason.`;
  });
}

// ---------------------------------------------------------------- orders
export async function orderUpdateAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle(back(fd, "/admin/orders"), async () => {
    const id = numv(fd, "id");
    const status = str(fd, "status");
    if (!["pending", "dispatched", "delivered", "cancelled"].includes(status)) fail("Invalid status.");
    const before = await one("SELECT status FROM orders WHERE id = $1", [id]);
    await tx(async (c) => {
      await q(`UPDATE orders SET status=$2, courier=$3, tracking_id=$4, updated_at=now() WHERE id=$1`, [
        id,
        status,
        str(fd, "courier") || null,
        str(fd, "tracking_id") || null,
      ], c);
      if (status === "delivered") await settleStoreOrder(c, id);
      await audit(c, admin.id, "order.update", { id, status });
    });
    const o = await one("SELECT * FROM orders WHERE id = $1", [id]);
    if (o?.user_id && before?.status !== status && (status === "dispatched" || status === "delivered"))
      await notify(status === "dispatched" ? "order_dispatched" : "order_delivered", o.user_id, {
        id, product: o.product_name, courier: o.courier || "", tracking: o.tracking_id || "",
      });
    return `Order #${id} updated.`;
  });
}

// ---------------------------------------------------------------- closing
export async function runClosingAction() {
  const admin = await requireAdmin();
  await handle("/admin/closings", async () => {
    const r = await runDueClosings(tx, admin.id);
    await notifyNewRanks();
    if (!r.length) return "Nothing to close. Today's pairs will close automatically at midnight.";
    return `Closed ${r.length} day(s): ${r.map((x) => `${x.day} (${x.pairsPaid} paid / ${x.pairsFlushed} flushed)`).join(", ")}.`;
  });
}

// ---------------------------------------------------------------- training & announcements
export async function saveTrainingAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/training", async () => {
    const id = numv(fd, "id");
    const kind = str(fd, "kind") === "pdf" ? "pdf" : "video";
    const upload = await saveUpload(fd.get("file"), kind === "pdf" ? ["pdf"] : ["video"]);
    const url = upload || str(fd, "url");
    const title = str(fd, "title");
    if (!title || !url) fail("Title and a link or uploaded file are required.");
    const vals = [kind, title, str(fd, "description"), url, str(fd, "category") || "General", Math.floor(numv(fd, "sort") || 0), bool(fd, "active")];
    if (id > 0)
      await q(`UPDATE training SET kind=$1, title=$2, description=$3, url=$4, category=$5, sort=$6, active=$7 WHERE id=$8`, [...vals, id]);
    else await q(`INSERT INTO training (kind, title, description, url, category, sort, active) VALUES ($1,$2,$3,$4,$5,$6,$7)`, vals);
    await audit(pool(), admin.id, "training.save", { title });
    return "Training item saved.";
  });
}

export async function deleteTrainingAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/training", async () => {
    await q("DELETE FROM training WHERE id = $1", [numv(fd, "id")]);
    await audit(pool(), admin.id, "training.delete", { id: numv(fd, "id") });
    return "Deleted.";
  });
}

export async function saveAnnouncementAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/announcements", async () => {
    const id = numv(fd, "id");
    const title = str(fd, "title");
    if (!title) fail("Title is required.");
    if (id > 0) await q("UPDATE announcements SET title=$1, body=$2, active=$3 WHERE id=$4", [title, str(fd, "body"), bool(fd, "active"), id]);
    else await q("INSERT INTO announcements (title, body, active) VALUES ($1,$2,true)", [title, str(fd, "body")]);
    await audit(pool(), admin.id, "announcement.save", { title });
    return "Announcement saved.";
  });
}

export async function deleteAnnouncementAction(fd: FormData) {
  await requireAdmin();
  await handle("/admin/announcements", async () => {
    await q("DELETE FROM announcements WHERE id = $1", [numv(fd, "id")]);
    return "Deleted.";
  });
}

// ---------------------------------------------------------------- managers
export async function managerRunAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/managers", async () => {
    const kind = str(fd, "kind") === "pool" ? "pool" : "salary";
    const r = await tx((c) => runManagerPayout(c, kind, str(fd, "month"), admin.id));
    return `${kind === "salary" ? "Salary" : "Pool share"} paid to ${r.recipients} manager(s): total ${r.total}.`;
  });
}

// ---------------------------------------------------------------- admins
export async function createAdminAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/admins", async () => {
    const phone = normPhone(str(fd, "phone"));
    const pw = String(fd.get("password") ?? "");
    const name = str(fd, "name");
    if (!name || !isPhone(phone) || pw.length < 8) fail("Name, valid mobile and 8+ character password required.");
    if (await one("SELECT 1 FROM users WHERE phone = $1 AND role = 'admin'", [phone])) fail("An admin with this mobile exists.");
    const n = await one<{ n: number }>("SELECT count(*) + 1 AS n FROM users WHERE role = 'admin'");
    await q(
      `INSERT INTO users (code, name, phone, password_hash, role, status, is_company) VALUES ($1,$2,$3,$4,'admin','active',true)`,
      [`ADMIN${n!.n}`, name, phone, hashPassword(pw)],
    );
    await audit(pool(), admin.id, "admin.create", { name, phone });
    return "Admin created.";
  });
}

export async function adminPasswordAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/admins", async () => {
    if (!verifyPassword(String(fd.get("current") ?? ""), admin.password_hash)) fail("Current password is wrong.");
    const pw = String(fd.get("password") ?? "");
    if (pw.length < 10) fail("Admin password must be at least 10 characters.");
    await q("UPDATE users SET password_hash = $2 WHERE id = $1", [admin.id, hashPassword(pw)]);
    await audit(pool(), admin.id, "admin.password", {});
    return "Password changed.";
  });
}

export async function removeAdminAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/admins", async () => {
    const id = numv(fd, "id");
    if (id === admin.id) fail("You cannot remove yourself.");
    await q("UPDATE users SET status = 'blocked' WHERE id = $1 AND role = 'admin'", [id]);
    await q("DELETE FROM sessions WHERE user_id = $1", [id]);
    await audit(pool(), admin.id, "admin.remove", { id });
    return "Admin access removed.";
  });
}

// ---------------------------------------------------------------- dashboard quick rules (commission engine panel)
export async function quickRulesAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin", async () => {
    const planId = numv(fd, "plan_id");
    const plan = await one("SELECT * FROM plans WHERE id = $1", [planId]);
    if (!plan) fail("Plan not found.");
    const vals = {
      direct_pair_bonus: posNum(fd, "direct_pair_bonus", "Direct pair bonus"),
      indirect_pair_bonus: posNum(fd, "indirect_pair_bonus", "Indirect pair bonus"),
      direct_referral_bonus: posNum(fd, "direct_referral_bonus", "Direct referral bonus"),
      daily_cap_pairs: Math.floor(posNum(fd, "daily_cap_pairs", "Daily cap pairs")),
      daily_cap_amount: posNum(fd, "daily_cap_amount", "Daily cap amount"),
    };
    await q(
      `UPDATE plans SET direct_pair_bonus=$2, indirect_pair_bonus=$3, direct_referral_bonus=$4, daily_cap_pairs=$5, daily_cap_amount=$6 WHERE id=$1`,
      [planId, vals.direct_pair_bonus, vals.indirect_pair_bonus, vals.direct_referral_bonus, vals.daily_cap_pairs, vals.daily_cap_amount],
    );
    await saveSetting("withdrawal_fee_percent", posNum(fd, "withdrawal_fee_percent", "Withdrawal fee"));
    await saveSetting("withdrawal_min", posNum(fd, "withdrawal_min", "Minimum withdrawal"));
    await saveSetting("first_pair_requires_direct", bool(fd, "first_pair_requires_direct"));
    await saveSetting("normalization_enabled", bool(fd, "normalization_enabled"));
    await saveSetting("carry_forward_days", bool(fd, "carry_forever") ? 0 : Math.max(1, Math.floor(numv(fd, "carry_days") || 30)));
    await audit(pool(), admin.id, "rules.quick_update", { plan: plan!.code, before: plan, after: vals });
    return `Commission rules saved for ${plan!.name}. New pairs use the new values.`;
  });
}

// ---------------------------------------------------------------- testing tools
export async function generateDemoAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/tools", async () => {
    const { generateDemo } = await import("@/lib/demo");
    const r = await generateDemo(admin.id, Math.floor(numv(fd, "count") || 60));
    return `Demo data created: ${r.members} members (${r.activeMembers} active) with pairs, closings, withdrawals, orders and E-Pins.`;
  });
}

export async function resetDataAction(fd: FormData) {
  const admin = await requireAdmin();
  await handle("/admin/tools", async () => {
    if (str(fd, "confirm") !== "RESET") fail('Type RESET in capital letters to confirm.');
    const { resetMemberData } = await import("@/lib/demo");
    await resetMemberData(admin.id);
    return "All members, wallets, pairs, E-Pins, orders and withdrawals were deleted. Settings, plans, ranks and products were kept.";
  });
}
