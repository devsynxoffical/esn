import { q, type Db } from "./db";

type FieldType = "text" | "number" | "bool" | "select" | "list" | "textarea";
export type SettingDef = {
  label: string;
  group: string;
  type: FieldType;
  help?: string;
  options?: { value: string; label: string }[];
};

/**
 * Every system-wide rule lives here with its default. Admin can change all of them
 * from Admin → Settings. Per-plan money values (price, pair bonuses, caps, salary)
 * live on the plans table; rank rewards live on the ranks table.
 */
export const DEFAULTS = {
  // Company / website
  site_name: "Elite Sale Network",
  site_short: "ESN",
  site_tagline: "Original Handsfree & Smart Watches, Delivered Across Pakistan",
  site_domain: "elitesalenetwork.com",
  currency: "Rs.",
  support_phone: "+92 300 0000000",
  support_whatsapp: "+92 300 0000000",
  support_email: "support@elitesalenetwork.com",
  office_address: "Head Office, Pakistan",
  hero_title: "Premium Handsfree & Smart Watches",
  hero_subtitle: "Buy original gadgets at one fair price and start your own sales business with ESN.",

  // Registration & placement
  allow_registration: true,
  require_sponsor: false,
  default_sponsor_code: "",
  spillover_mode: "extreme",
  email_verification: true,
  unique_email: true,
  unique_cnic: true,
  unique_phone: true,
  require_cnic: true,

  // Binary engine
  first_pair_requires_direct: true,
  pair_credit_mode: "closing",
  closing_timezone: "Asia/Karachi",
  carry_forward_days: 0,
  rank_mode: "fresh",
  normalization_enabled: false,
  normalization_percent: 50,

  // Wallets & withdrawals
  withdrawals_enabled: true,
  withdrawal_fee_percent: 5,
  withdrawal_min: 500,
  withdrawal_max: 0,
  withdrawal_methods: ["JazzCash", "EasyPaisa", "Bank Account"],
  unique_payout_account: true,
  allow_earning_to_epin: true,
  earning_to_epin_fee_percent: 0,
  allow_member_pin_transfer: true,

  // Distributor & Manager
  distributor_platform_fee_percent: 15,
  manager_pool_percent: 2,

  // Support & password reset
  password_reset_enabled: true,
  password_reset_fee: 50,
  password_reset_valid_days: 7,
  payment_accounts:
    "JazzCash: 0300 0000000 (Account title: Elite Sale Network)\nEasyPaisa: 0300 0000000 (Account title: Elite Sale Network)\nBank: Your Bank Name, IBAN PK00 XXXX 0000 0000 0000 0000",
  support_hours: "Monday to Saturday, 10 AM to 6 PM",

  // Emails to members (sent only when email is set up and the member has an email address)
  email_welcome: true,
  email_payment: true,
  email_activation: true,
  email_withdrawal: true,
  email_password_reset: true,
  email_support_reply: true,
  email_order: true,
  email_rank: true,
  admin_alert_email: "",
};

export type Settings = typeof DEFAULTS;
export type SettingKey = keyof Settings;

export const SETTING_DEFS: Record<SettingKey, SettingDef> = {
  site_name: { label: "Website name", group: "Company & Website", type: "text" },
  site_short: { label: "Short name / logo text", group: "Company & Website", type: "text" },
  site_tagline: { label: "Tagline", group: "Company & Website", type: "text" },
  site_domain: { label: "Domain (used in referral links)", group: "Company & Website", type: "text" },
  currency: { label: "Currency symbol", group: "Company & Website", type: "text" },
  support_phone: { label: "Support phone", group: "Company & Website", type: "text" },
  support_whatsapp: { label: "WhatsApp number", group: "Company & Website", type: "text" },
  support_email: { label: "Support email", group: "Company & Website", type: "text" },
  office_address: { label: "Office address (shown on invoices)", group: "Company & Website", type: "textarea" },
  hero_title: { label: "Store hero title", group: "Company & Website", type: "text" },
  hero_subtitle: { label: "Store hero subtitle", group: "Company & Website", type: "textarea" },

  allow_registration: { label: "Allow public registration", group: "Registration & Placement", type: "bool" },
  require_sponsor: { label: "Sponsor ID required to register", group: "Registration & Placement", type: "bool" },
  default_sponsor_code: {
    label: "Default sponsor ID (when none given)",
    group: "Registration & Placement",
    type: "text",
    help: "Leave empty to use the company top ID.",
  },
  spillover_mode: {
    label: "Auto-spillover mode",
    group: "Registration & Placement",
    type: "select",
    options: [
      { value: "extreme", label: "Extreme: last empty spot at the outer edge of the chosen leg" },
      { value: "balanced", label: "Balanced: first empty spot level by level in the chosen leg" },
    ],
  },
  email_verification: {
    label: "Verify email with a 6-digit code before the account is created",
    group: "Registration & Placement",
    type: "bool",
    help: "Works when email sending is set up in Admin > Testing Tools > Email settings (Resend API key). The same page has a test button.",
  },
  unique_email: { label: "One email = one account", group: "Registration & Placement", type: "bool" },
  unique_cnic: { label: "One CNIC = one account", group: "Registration & Placement", type: "bool" },
  unique_phone: { label: "One mobile number = one account", group: "Registration & Placement", type: "bool" },
  require_cnic: { label: "CNIC required at registration", group: "Registration & Placement", type: "bool" },

  first_pair_requires_direct: {
    label: "First pair must be 1 Left + 1 Right own direct referrals",
    group: "Binary Commission Engine",
    type: "bool",
    help: "When on, spillover from upline cannot unlock the first (direct) pair.",
  },
  pair_credit_mode: {
    label: "When indirect pair income is credited",
    group: "Binary Commission Engine",
    type: "select",
    options: [
      { value: "closing", label: "At midnight closing (cap applied, extra pairs flushed)" },
      { value: "instant", label: "Instantly (cap checked live, extra pairs flushed)" },
    ],
  },
  closing_timezone: { label: "Closing timezone (midnight cut-off)", group: "Binary Commission Engine", type: "text" },
  carry_forward_days: {
    label: "Carry forward expiry (days)",
    group: "Binary Commission Engine",
    type: "number",
    help: "0 = carry forward never expires.",
  },
  rank_mode: {
    label: "Rank pair counting",
    group: "Binary Commission Engine",
    type: "select",
    options: [
      { value: "fresh", label: "Fresh pairs: each rank counts new pairs after the previous rank" },
      { value: "cumulative", label: "Cumulative: total matched pairs since joining" },
    ],
  },
  normalization_enabled: {
    label: "Payout normalization (budget lock)",
    group: "Binary Commission Engine",
    type: "bool",
    help: "If a day's binary payout is more than X% of that day's collection, pair values are scaled down.",
  },
  normalization_percent: { label: "Normalization budget % of daily collection", group: "Binary Commission Engine", type: "number" },

  withdrawals_enabled: { label: "Withdrawals open", group: "Wallets & Withdrawals", type: "bool" },
  withdrawal_fee_percent: { label: "Withdrawal admin/service fee %", group: "Wallets & Withdrawals", type: "number" },
  withdrawal_min: { label: "Minimum withdrawal", group: "Wallets & Withdrawals", type: "number" },
  withdrawal_max: { label: "Maximum per request (0 = no limit)", group: "Wallets & Withdrawals", type: "number" },
  withdrawal_methods: {
    label: "Payment methods (one per line)",
    group: "Wallets & Withdrawals",
    type: "list",
  },
  unique_payout_account: {
    label: "Block same JazzCash/EasyPaisa/IBAN on two accounts",
    group: "Wallets & Withdrawals",
    type: "bool",
  },
  allow_earning_to_epin: { label: "Members can move Earning → E-Pin wallet", group: "Wallets & Withdrawals", type: "bool" },
  earning_to_epin_fee_percent: { label: "Earning → E-Pin conversion fee %", group: "Wallets & Withdrawals", type: "number" },
  allow_member_pin_transfer: { label: "Members can transfer E-Pins to others", group: "Wallets & Withdrawals", type: "bool" },

  distributor_platform_fee_percent: {
    label: "Distributor product platform fee %",
    group: "Distributor & Manager",
    type: "number",
    help: "Company keeps this % of each distributor product sale.",
  },
  manager_pool_percent: {
    label: "Manager turnover pool % (of monthly collection)",
    group: "Distributor & Manager",
    type: "number",
  },

  password_reset_enabled: {
    label: "Members can request a password reset online",
    group: "Support & Password Reset",
    type: "bool",
    help: "When off, the Forgot password link tells members to contact the office.",
  },
  password_reset_fee: {
    label: "Password reset fee",
    group: "Support & Password Reset",
    type: "number",
    help: "Members pay this to the company and attach a screenshot. 0 = free.",
  },
  password_reset_valid_days: {
    label: "Days a member has to set the new password after approval",
    group: "Support & Password Reset",
    type: "number",
  },
  payment_accounts: {
    label: "Fallback payment details (shown only when no Payment Method is added; one per line)",
    group: "Support & Password Reset",
    type: "textarea",
  },
  support_hours: { label: "Support hours (shown on support pages)", group: "Support & Password Reset", type: "text" },

  email_welcome: { label: "Welcome email when an account is created", group: "Email Notifications", type: "bool" },
  email_payment: {
    label: "Payment emails: proof received, approved (with the E-Pin), rejected",
    group: "Email Notifications",
    type: "bool",
    help: "The E-Pin is also shown on the member's Activate page after approval.",
  },
  email_activation: { label: "ID activated email", group: "Email Notifications", type: "bool" },
  email_withdrawal: { label: "Withdrawal emails: requested, paid, rejected", group: "Email Notifications", type: "bool" },
  email_password_reset: { label: "Password reset emails: request received, approved, rejected", group: "Email Notifications", type: "bool" },
  email_support_reply: { label: "Email the member when the office replies to a ticket", group: "Email Notifications", type: "bool" },
  email_order: { label: "Order dispatched / delivered emails (with tracking)", group: "Email Notifications", type: "bool" },
  email_rank: { label: "New rank achieved email", group: "Email Notifications", type: "bool" },
  admin_alert_email: {
    label: "Admin alert email (new payment proof, withdrawal request, support ticket)",
    group: "Email Notifications",
    type: "text",
    help: "Leave empty for no admin alerts. Separate several addresses with commas.",
  },
};

export async function getSettings(db?: Db): Promise<Settings> {
  const rows = await q<{ key: string; value: string }>("SELECT `key`, value FROM settings", [], db);
  const out = { ...DEFAULTS } as Record<string, unknown>;
  for (const r of rows) {
    if (!(r.key in DEFAULTS)) continue;
    try {
      out[r.key] = JSON.parse(r.value);
    } catch {
      out[r.key] = r.value;
    }
  }
  return out as Settings;
}

export async function saveSetting(key: SettingKey, value: unknown, db?: Db) {
  await q(
    `INSERT INTO settings (\`key\`, value, updated_at) VALUES ($1, $2, now())
     ON DUPLICATE KEY UPDATE value = $2, updated_at = now()`,
    [key, JSON.stringify(value)],
    db,
  );
}
