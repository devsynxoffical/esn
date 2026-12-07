// Database schema for MySQL 8+ / MariaDB 10.3+ (idempotent).
// Applied automatically on first start and by `npm run db:migrate`.
// All times are stored in UTC.

const T = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
const MONEY = "DECIMAL(14,2)";
const NOW = "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP";

export const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS settings (
    \`key\`     VARCHAR(100) PRIMARY KEY,
    value       MEDIUMTEXT NOT NULL,
    updated_at  ${NOW}
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS counters (
    name   VARCHAR(50) PRIMARY KEY,
    value  BIGINT NOT NULL
  ) ${T}`,

  // The 3 plan models (Networker / Distributor / Manager). Every money value is editable.
  `CREATE TABLE IF NOT EXISTS plans (
    id                    INT AUTO_INCREMENT PRIMARY KEY,
    code                  VARCHAR(60) NOT NULL UNIQUE,
    name                  VARCHAR(150) NOT NULL,
    description           TEXT NOT NULL DEFAULT (''),
    price                 ${MONEY} NOT NULL DEFAULT 0,
    direct_pair_bonus     ${MONEY} NOT NULL DEFAULT 0,
    indirect_pair_bonus   ${MONEY} NOT NULL DEFAULT 0,
    direct_referral_bonus ${MONEY} NOT NULL DEFAULT 0,
    daily_cap_pairs       INT NOT NULL DEFAULT 0,
    daily_cap_amount      ${MONEY} NOT NULL DEFAULT 0,
    monthly_salary        ${MONEY} NOT NULL DEFAULT 0,
    is_distributor        BOOLEAN NOT NULL DEFAULT FALSE,
    is_manager            BOOLEAN NOT NULL DEFAULT FALSE,
    public                BOOLEAN NOT NULL DEFAULT TRUE,
    active                BOOLEAN NOT NULL DEFAULT TRUE,
    sort                  INT NOT NULL DEFAULT 0
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS ranks (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    level               INT NOT NULL UNIQUE,
    name                VARCHAR(100) NOT NULL,
    pairs_required      INT NOT NULL,
    reward_item         VARCHAR(255) NOT NULL DEFAULT '',
    reward_cash         ${MONEY} NOT NULL DEFAULT 0,
    daily_cap_pairs     INT NULL,
    daily_cap_amount    ${MONEY} NULL,
    unlocks_distributor BOOLEAN NOT NULL DEFAULT FALSE,
    unlocks_manager     BOOLEAN NOT NULL DEFAULT FALSE,
    active              BOOLEAN NOT NULL DEFAULT TRUE
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS products (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    slug         VARCHAR(191) NOT NULL UNIQUE,
    name         VARCHAR(255) NOT NULL,
    category     VARCHAR(100) NOT NULL DEFAULT 'General',
    description  TEXT NOT NULL DEFAULT (''),
    specs        TEXT NOT NULL DEFAULT (''),
    price        ${MONEY} NOT NULL DEFAULT 0,
    image_url    VARCHAR(1000) NOT NULL DEFAULT '',
    is_package   BOOLEAN NOT NULL DEFAULT FALSE,
    vendor_id    INT NULL,
    status       VARCHAR(20) NOT NULL DEFAULT 'approved',
    admin_note   TEXT NULL,
    active       BOOLEAN NOT NULL DEFAULT TRUE,
    sort         INT NOT NULL DEFAULT 0,
    created_at   ${NOW},
    KEY products_vendor_idx (vendor_id)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS users (
    id                INT AUTO_INCREMENT PRIMARY KEY,
    code              VARCHAR(40) NOT NULL UNIQUE,
    name              VARCHAR(150) NOT NULL,
    phone             VARCHAR(40) NOT NULL,
    email             VARCHAR(191) NULL,
    cnic              VARCHAR(40) NULL,
    city              VARCHAR(100) NULL,
    address           VARCHAR(500) NULL,
    password_hash     VARCHAR(255) NOT NULL,
    role              VARCHAR(10) NOT NULL DEFAULT 'member',
    status            VARCHAR(10) NOT NULL DEFAULT 'inactive',
    is_company        BOOLEAN NOT NULL DEFAULT FALSE,
    plan_id           INT NULL,
    product_id        INT NULL,
    sponsor_id        INT NULL,
    preferred_leg     CHAR(1) NULL,
    parent_id         INT NULL,
    position          CHAR(1) NULL,
    depth             INT NULL,
    activated_at      DATETIME NULL,
    created_at        ${NOW},
    left_count        INT NOT NULL DEFAULT 0,
    right_count       INT NOT NULL DEFAULT 0,
    left_carry        INT NOT NULL DEFAULT 0,
    right_carry       INT NOT NULL DEFAULT 0,
    carry_updated_at  DATETIME NULL,
    direct_left       INT NOT NULL DEFAULT 0,
    direct_right      INT NOT NULL DEFAULT 0,
    first_pair_done   BOOLEAN NOT NULL DEFAULT FALSE,
    total_pairs       INT NOT NULL DEFAULT 0,
    rank_level        INT NOT NULL DEFAULT 0,
    rank_base_pairs   INT NOT NULL DEFAULT 0,
    earning_balance   ${MONEY} NOT NULL DEFAULT 0,
    epin_balance      ${MONEY} NOT NULL DEFAULT 0,
    total_earned      ${MONEY} NOT NULL DEFAULT 0,
    payout_method     VARCHAR(50) NULL,
    payout_title      VARCHAR(150) NULL,
    payout_account    VARCHAR(100) NULL,
    payout_bank       VARCHAR(150) NULL,
    distributor_override BOOLEAN NOT NULL DEFAULT FALSE,
    manager_override     BOOLEAN NOT NULL DEFAULT FALSE,
    brand_name        VARCHAR(150) NULL,
    brand_logo_url    VARCHAR(1000) NULL,
    brand_description TEXT NULL,
    UNIQUE KEY users_slot_unique (parent_id, position),
    KEY users_sponsor_idx (sponsor_id),
    KEY users_phone_idx (phone),
    KEY users_cnic_idx (cnic),
    KEY users_status_idx (status, role),
    CONSTRAINT users_plan_fk FOREIGN KEY (plan_id) REFERENCES plans(id),
    CONSTRAINT users_sponsor_fk FOREIGN KEY (sponsor_id) REFERENCES users(id),
    CONSTRAINT users_parent_fk FOREIGN KEY (parent_id) REFERENCES users(id)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash  CHAR(64) PRIMARY KEY,
    user_id     INT NOT NULL,
    expires_at  DATETIME NOT NULL,
    created_at  ${NOW},
    KEY sessions_user_idx (user_id),
    CONSTRAINT sessions_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS login_attempts (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    identifier  VARCHAR(191) NOT NULL,
    ip          VARCHAR(100) NULL,
    success     BOOLEAN NOT NULL,
    created_at  ${NOW},
    KEY login_attempts_idx (identifier, created_at)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS epins (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    code        VARCHAR(32) NOT NULL UNIQUE,
    plan_id     INT NOT NULL,
    status      VARCHAR(10) NOT NULL DEFAULT 'unused',
    source      VARCHAR(10) NOT NULL DEFAULT 'admin',
    batch       VARCHAR(40) NULL,
    owner_id    INT NULL,
    created_by  INT NULL,
    used_by     INT NULL,
    used_at     DATETIME NULL,
    created_at  ${NOW},
    KEY epins_owner_idx (owner_id, status),
    KEY epins_batch_idx (batch),
    CONSTRAINT epins_plan_fk FOREIGN KEY (plan_id) REFERENCES plans(id)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS activations (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    user_id      INT NOT NULL UNIQUE,
    plan_id      INT NOT NULL,
    method       VARCHAR(10) NOT NULL,
    epin_id      INT NULL,
    activated_by INT NULL,
    amount       ${MONEY} NOT NULL,
    cash_in      BOOLEAN NOT NULL DEFAULT TRUE,
    day          DATE NOT NULL,
    created_at   ${NOW},
    KEY activations_day_idx (day),
    CONSTRAINT activations_user_fk FOREIGN KEY (user_id) REFERENCES users(id)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS invoices (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    number        VARCHAR(40) NOT NULL UNIQUE,
    user_id       INT NOT NULL,
    activation_id INT NULL,
    order_id      INT NULL,
    product_name  VARCHAR(255) NOT NULL,
    plan_name     VARCHAR(150) NOT NULL,
    amount        ${MONEY} NOT NULL,
    created_at    ${NOW},
    KEY invoices_user_idx (user_id)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS orders (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    kind           VARCHAR(10) NOT NULL,
    user_id        INT NULL,
    product_id     INT NULL,
    product_name   VARCHAR(255) NOT NULL,
    vendor_id      INT NULL,
    qty            INT NOT NULL DEFAULT 1,
    amount         ${MONEY} NOT NULL DEFAULT 0,
    customer_name  VARCHAR(150) NULL,
    phone          VARCHAR(40) NULL,
    address        VARCHAR(500) NULL,
    city           VARCHAR(100) NULL,
    status         VARCHAR(12) NOT NULL DEFAULT 'pending',
    courier        VARCHAR(100) NULL,
    tracking_id    VARCHAR(100) NULL,
    vendor_profit  ${MONEY} NOT NULL DEFAULT 0,
    platform_fee   ${MONEY} NOT NULL DEFAULT 0,
    settled        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     ${NOW},
    updated_at     ${NOW},
    KEY orders_status_idx (status),
    KEY orders_user_idx (user_id),
    KEY orders_vendor_idx (vendor_id)
  ) ${T}`,

  // Wallet ledger: every balance change is one row.
  `CREATE TABLE IF NOT EXISTS transactions (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT NOT NULL,
    wallet        VARCHAR(10) NOT NULL,
    type          VARCHAR(40) NOT NULL,
    amount        ${MONEY} NOT NULL,
    balance_after ${MONEY} NOT NULL,
    note          VARCHAR(500) NULL,
    ref_type      VARCHAR(20) NULL,
    ref_id        BIGINT NULL,
    created_at    ${NOW},
    KEY transactions_user_idx (user_id, created_at),
    KEY transactions_type_idx (type, created_at)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS pairs (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NOT NULL,
    day         DATE NOT NULL,
    kind        VARCHAR(10) NOT NULL,
    amount      ${MONEY} NOT NULL,
    paid_amount ${MONEY} NOT NULL DEFAULT 0,
    status      VARCHAR(10) NOT NULL,
    closing_id  INT NULL,
    created_at  ${NOW},
    KEY pairs_user_day_idx (user_id, day),
    KEY pairs_status_idx (status, day)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS closings (
    id                   INT AUTO_INCREMENT PRIMARY KEY,
    day                  DATE NOT NULL UNIQUE,
    users_paid           INT NOT NULL DEFAULT 0,
    pairs_paid           INT NOT NULL DEFAULT 0,
    pairs_flushed        INT NOT NULL DEFAULT 0,
    amount_paid          ${MONEY} NOT NULL DEFAULT 0,
    amount_flushed       ${MONEY} NOT NULL DEFAULT 0,
    normalization_factor DECIMAL(8,6) NOT NULL DEFAULT 1,
    carry_expired        INT NOT NULL DEFAULT 0,
    run_at               ${NOW}
  ) ${T}`,

  // Company-side ledger: flush-out profit, withdrawal fees, platform fees, expired carry.
  `CREATE TABLE IF NOT EXISTS company_ledger (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    kind        VARCHAR(30) NOT NULL,
    amount      ${MONEY} NOT NULL,
    user_id     INT NULL,
    note        VARCHAR(500) NULL,
    ref_id      BIGINT NULL,
    created_at  ${NOW},
    KEY company_ledger_kind_idx (kind)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS withdrawals (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT NOT NULL,
    amount          ${MONEY} NOT NULL,
    fee_percent     DECIMAL(6,2) NOT NULL,
    fee             ${MONEY} NOT NULL,
    net             ${MONEY} NOT NULL,
    method          VARCHAR(50) NOT NULL,
    account_title   VARCHAR(150) NOT NULL,
    account_number  VARCHAR(100) NOT NULL,
    bank_name       VARCHAR(150) NULL,
    status          VARCHAR(10) NOT NULL DEFAULT 'pending',
    admin_note      VARCHAR(500) NULL,
    processed_by    INT NULL,
    processed_at    DATETIME NULL,
    created_at      ${NOW},
    KEY withdrawals_status_idx (status),
    KEY withdrawals_account_idx (account_number),
    KEY withdrawals_user_idx (user_id)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS rank_achievements (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NOT NULL,
    rank_level  INT NOT NULL,
    rank_name   VARCHAR(100) NOT NULL,
    reward_item VARCHAR(255) NOT NULL DEFAULT '',
    reward_cash ${MONEY} NOT NULL DEFAULT 0,
    status      VARCHAR(20) NOT NULL DEFAULT 'choose',
    created_at  ${NOW},
    updated_at  ${NOW},
    UNIQUE KEY rank_achievements_unique (user_id, rank_level)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS training (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    kind        VARCHAR(10) NOT NULL,
    title       VARCHAR(255) NOT NULL,
    description TEXT NOT NULL DEFAULT (''),
    url         VARCHAR(1000) NOT NULL,
    category    VARCHAR(100) NOT NULL DEFAULT 'General',
    sort        INT NOT NULL DEFAULT 0,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  ${NOW}
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS announcements (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    title       VARCHAR(255) NOT NULL,
    body        TEXT NOT NULL DEFAULT (''),
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  ${NOW}
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS manager_runs (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    kind        VARCHAR(10) NOT NULL,
    month       VARCHAR(7) NOT NULL,
    recipients  INT NOT NULL,
    total       ${MONEY} NOT NULL,
    created_by  INT NULL,
    created_at  ${NOW},
    UNIQUE KEY manager_runs_unique (kind, month)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    actor_id    INT NULL,
    action      VARCHAR(100) NOT NULL,
    details     TEXT NULL,
    created_at  ${NOW},
    KEY audit_logs_created_idx (created_at)
  ) ${T}`,

  // Support desk: password reset requests (paid) and member help tickets
  `CREATE TABLE IF NOT EXISTS support_tickets (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    number          VARCHAR(20) NOT NULL UNIQUE,
    kind            VARCHAR(20) NOT NULL,
    category        VARCHAR(40) NOT NULL DEFAULT 'other',
    subject         VARCHAR(255) NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'open',
    user_id         INT NULL,
    member_code     VARCHAR(60) NULL,
    contact_name    VARCHAR(150) NULL,
    phone           VARCHAR(40) NULL,
    fee             ${MONEY} NOT NULL DEFAULT 0,
    payment_method  VARCHAR(50) NULL,
    payment_ref     VARCHAR(100) NULL,
    payment_proof   VARCHAR(1000) NULL,
    access_hash     CHAR(64) NULL,
    reset_expires   DATETIME NULL,
    reset_used_at   DATETIME NULL,
    admin_note      VARCHAR(500) NULL,
    handled_by      INT NULL,
    needs_admin     BOOLEAN NOT NULL DEFAULT TRUE,
    needs_member    BOOLEAN NOT NULL DEFAULT FALSE,
    ip              VARCHAR(100) NULL,
    created_at      ${NOW},
    updated_at      ${NOW},
    KEY support_status_idx (status, needs_admin),
    KEY support_user_idx (user_id),
    KEY support_phone_idx (phone)
  ) ${T}`,

  `CREATE TABLE IF NOT EXISTS support_messages (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    ticket_id       INT NOT NULL,
    sender          VARCHAR(10) NOT NULL,
    user_id         INT NULL,
    body            TEXT NOT NULL,
    attachment_url  VARCHAR(1000) NULL,
    created_at      ${NOW},
    KEY support_messages_ticket_idx (ticket_id)
  ) ${T}`,

  // Sign-ups waiting for the email code. The account is created only after the code is entered.
  `CREATE TABLE IF NOT EXISTS registration_pending (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    token_hash      CHAR(64) NOT NULL UNIQUE,
    email           VARCHAR(191) NOT NULL,
    phone           VARCHAR(40) NOT NULL,
    payload         TEXT NOT NULL,
    code_hash       CHAR(64) NOT NULL,
    expires_at      DATETIME NOT NULL,
    attempts        INT NOT NULL DEFAULT 0,
    sends           INT NOT NULL DEFAULT 1,
    last_sent_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ip              VARCHAR(100) NULL,
    created_at      ${NOW},
    KEY registration_pending_email_idx (email),
    KEY registration_pending_created_idx (created_at)
  ) ${T}`,

  // Social media links shown in the footer and the member area
  `CREATE TABLE IF NOT EXISTS social_links (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    platform    VARCHAR(30) NOT NULL,
    url         VARCHAR(500) NOT NULL,
    label       VARCHAR(120) NOT NULL DEFAULT '',
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    sort        INT NOT NULL DEFAULT 0,
    created_at  ${NOW}
  ) ${T}`,

  // Company payment methods shown to members (with optional QR code to scan and pay)
  `CREATE TABLE IF NOT EXISTS payment_methods (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    name            VARCHAR(100) NOT NULL,
    account_title   VARCHAR(150) NOT NULL DEFAULT '',
    account_number  VARCHAR(100) NOT NULL DEFAULT '',
    bank_name       VARCHAR(150) NOT NULL DEFAULT '',
    qr_url          VARCHAR(1000) NOT NULL DEFAULT '',
    instructions    VARCHAR(500) NOT NULL DEFAULT '',
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    sort            INT NOT NULL DEFAULT 0,
    created_at      ${NOW}
  ) ${T}`,

  // Online payments for an E-Pin: the member uploads proof, the admin approves and the E-Pin is emailed.
  `CREATE TABLE IF NOT EXISTS epin_requests (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    number          VARCHAR(20) NOT NULL UNIQUE,
    user_id         INT NOT NULL,
    plan_id         INT NOT NULL,
    amount          ${MONEY} NOT NULL DEFAULT 0,
    payment_method  VARCHAR(100) NOT NULL DEFAULT '',
    payment_ref     VARCHAR(100) NOT NULL DEFAULT '',
    payment_proof   VARCHAR(1000) NULL,
    note            VARCHAR(500) NULL,
    status          VARCHAR(12) NOT NULL DEFAULT 'pending',
    epin_id         INT NULL,
    admin_note      VARCHAR(500) NULL,
    handled_by      INT NULL,
    handled_at      DATETIME NULL,
    created_at      ${NOW},
    KEY epin_requests_user_idx (user_id, status),
    KEY epin_requests_status_idx (status, id),
    KEY epin_requests_ref_idx (payment_ref)
  ) ${T}`,

  // Every email the site tried to send (for the admin to check delivery problems)
  `CREATE TABLE IF NOT EXISTS email_log (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NULL,
    to_email    VARCHAR(191) NOT NULL,
    kind        VARCHAR(40) NOT NULL,
    subject     VARCHAR(255) NOT NULL,
    status      VARCHAR(10) NOT NULL,
    error       VARCHAR(500) NULL,
    created_at  ${NOW},
    KEY email_log_created_idx (created_at)
  ) ${T}`,

  `INSERT IGNORE INTO counters (name, value) VALUES ('member_code', 10000), ('invoice', 0), ('ticket', 0), ('payreq', 0)`,
  `INSERT IGNORE INTO counters (name, value) SELECT 'rank_mail', COALESCE(MAX(id), 0) FROM rank_achievements`,
];

/** Columns added after the first release: [table, column, definition]. Added on start when missing. */
export const ADDED_COLUMNS: [string, string, string][] = [["users", "email_verified_at", "DATETIME NULL"]];
