# Elite Sale Network (ESN)

E-commerce store + binary network platform for **elitesalenetwork.com**.

- **Store front**: Handsfree & Watch products, product pages, Buy & Join, distributor products (Cash on Delivery).
- **Member portal**: E-Pin activation, Left/Right referral links, binary tree, earning & E-Pin wallets, E-Pins, withdrawals
  (JazzCash / EasyPaisa / Bank), rank rewards (gift or cash), training academy, orders & invoices, Distributor and Manager portals.
- **Super admin panel**: finance dashboard, master settings, plans, ranks, products, members, company top IDs, E-Pins &
  fund transfer, withdrawals (CSV), orders & dispatch (labels), invoices, daily closing, company ledger, training,
  announcements, managers payroll, admins, audit log.

**Everything is editable from the admin panel**: package price (investment), direct & indirect pair bonus, direct
referral bonus, daily capping (pairs and amount), withdrawal fee %, minimum withdrawal, payment methods, rank targets
and rewards, spillover mode, credit mode, carry-forward expiry, payout normalization, anti-fraud locks, distributor fee
and manager pool %.

## Default plan (change any of it in Admin → Plans / Ranks / Master Settings)

| Rule | Default |
|---|---|
| Plans | Networker / Sales Consultant, Distributor, Manager |
| Package price | Rs. 900 (Handsfree or Watch) |
| First pair (direct pair) | Rs. 400: needs 1 Left + 1 Right **own direct** referrals (upline spillover does not unlock it) |
| Indirect pair | Rs. 200 per 1:1 match, unlimited depth, after the first pair |
| Carry forward | Unmatched members on the power leg stay and match later (never expires by default) |
| Daily capping | 20 pairs / Rs. 4,000 per day |
| Midnight closing | 12:00 AM Asia/Karachi: pays up to the cap, flushes the rest to the company ledger |
| Withdrawal | Min Rs. 500, 5% admin fee deducted automatically, admin sees the 95% to pay |
| Spillover | Extreme Left / Right (or "balanced" level-by-level) |
| Ranks (fresh pairs) | 25, 100, 500, 2,000, 5,000, 15,000, 50,000 pairs with gift-or-cash rewards |

The engine is checked by automated tests, including the 100-member reference tree from the project document
(49 direct + 170 indirect pairs = Rs. 53,600).

## Tech

Next.js 16 (App Router, server actions) · MySQL 8+ or MariaDB 10.3+ · TypeScript · Tailwind CSS 4. No other services needed.

## Run locally

```bash
npm install
cp .env.example .env.local     # set DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, CRON_SECRET, ADMIN_PHONE, ADMIN_PASSWORD
npm run db:setup               # creates tables + default plans/ranks/products + admin + company top ID
npm run dev                    # http://localhost:3100
npm test                       # engine tests (TEST_DATABASE_URL, default mysql://esn:esn@localhost:3306/esn_test)
```

Login at `/login` with Member ID `ADMIN` (or `ADMIN_PHONE`) and `ADMIN_PASSWORD` → you land on `/admin`.
**Change the admin password** in Admin → Admins & Password.

## Deploy on Railway

1. New Project → **Deploy from GitHub repo** → pick this repo.
2. In the same project: **+ New → Database → MySQL**.
3. Open the web service → **Variables** and add:
   - `MYSQL_URL` = `${{MySQL.MYSQL_URL}}` (reference to the MySQL service)
   - `ADMIN_PHONE`, `ADMIN_PASSWORD` (8+ characters): the first admin login
   - `CRON_SECRET`: any long random text
   - `UPLOAD_DIR` = `/data/uploads` and attach a **Volume** mounted at `/data` so uploaded images survive redeploys
4. **Settings → Networking → Generate Domain** (or add `elitesalenetwork.com` as a custom domain).
5. Deploy. Tables, plans, ranks, products, the admin and the company ID are created on the first start.
6. Midnight closing: add a cron (e.g. cron-job.org, daily 00:00 Asia/Karachi) calling
   `https://your-domain/api/cron/closing` with header `Authorization: Bearer <CRON_SECRET>`. Missed days also close
   automatically the next time someone opens a dashboard.

Build and start commands come from `railway.json` (`npm run build`, `npm start`).

### Email codes at sign-up

New members get a 6-digit code by email; the account is created only after they enter it. Until email is set up,
members register without a code.

- **Resend, from the admin panel (easiest):** Admin → Testing Tools → Email settings. Paste the Resend API key and
  the From address (default `Elite Sale Network <no-reply@elitesalenetwork.com>`), then click **Save & check**. The key
  is checked with Resend (valid key, sender domain verified) before it is saved, and it is never shown again. No restart
  needed. A key saved here takes priority over environment variables.
- **Resend, with environment variables:** `RESEND_API_KEY` and `EMAIL_FROM`, then restart.
- **SMTP** (cPanel mailbox, Gmail app password, etc.): `SMTP_HOST`, `SMTP_PORT` (465 or 587), `SMTP_USER`,
  `SMTP_PASSWORD`, `EMAIL_FROM`.

The email shows the site logo from `/brand/email-logo.png`; set `APP_URL` (e.g. `https://elitesalenetwork.com`) to fix the address used for it.

Once email works, members also get: welcome (with their ID), payment received / approved (with the E-Pin) / rejected,
ID activated, withdrawal requested / paid / rejected, password reset received / approved / rejected, support replies,
order dispatched / delivered and new rank. Each type can be switched off in **Master Settings → Email Notifications**,
where you can also enter an admin address for alerts about new payments, withdrawals and tickets. The last emails and
any errors are listed under Admin → Testing Tools.

Check it in Admin → Testing Tools → Send test. Turn the code step on or off in Master Settings → Registration.

## Deploy on cPanel (Setup Node.js App)

```bash
npm run package:cpanel         # builds and creates dist/esn-cpanel.zip
```

Upload `dist/esn-cpanel.zip` to the cPanel home folder (not public_html), extract it, copy `.env.example` to `.env`
and fill in the MySQL details, then create a Node.js app with application root `esn-cpanel` and startup file
`app.js` (Node 20+). Do not run "NPM Install": everything needed is inside `esn-cpanel/standalone`. Tables and the
admin are created automatically on the first visit. Full steps, the midnight cron job and updating:
[`deploy/cpanel/README.txt`](deploy/cpanel/README.txt).

## Deploy on a VPS (Ubuntu)

1. Install Node 20+, MySQL 8 (or MariaDB), Nginx, Certbot.
2. Create the database (utf8mb4) and user, clone this repo, create `.env.local`:
   ```
   DB_HOST=localhost
   DB_NAME=esn
   DB_USER=esn
   DB_PASSWORD=STRONG_PASSWORD
   CRON_SECRET=a-long-random-string
   ADMIN_PHONE=03XXXXXXXXX
   ADMIN_PASSWORD=a-strong-password
   UPLOAD_DIR=/var/esn/uploads
   ```
3. `npm ci && npm run db:setup && npm run build`
4. Run with a process manager: `pm2 start "node .next/standalone/server.js" --name esn` (copy `.next/static` and
   `public` into `.next/standalone` first, or use `npm run package:cpanel` and run `node dist/esn-cpanel/app.js`).
5. Nginx reverse proxy `elitesalenetwork.com` → `127.0.0.1:3000` (set `client_max_body_size 50m;`), then
   `certbot --nginx -d elitesalenetwork.com -d www.elitesalenetwork.com` for SSL.
6. **Midnight closing cron**: call `GET https://elitesalenetwork.com/api/cron/closing` with header
   `Authorization: Bearer <CRON_SECRET>` daily at 00:00 Pakistan time, or `npm run closing`.
   As a backup, any missed day is closed automatically the next time an admin or member opens their dashboard.
7. Daily database backup, e.g. `0 3 * * * mysqldump esn | gzip > /backups/esn-$(date +\%F).sql.gz` and copy off-site.

## How money flows

1. Member registers (inactive) → pays online (bank / mobile wallet, Admin → Payment Methods) and uploads the screenshot
   and transaction ID on **Activate** → admin checks it in **Admin → Payment Approvals** and approves → a 16-digit
   **E-Pin** is created for the member and emailed to them (also shown on their Activate page) → member enters it.
   Admins can still create E-Pins (Admin → E-Pins), activate an ID directly (Admin → Members) or transfer **funds**.
2. Activation places the member in the tree (spillover), creates the **invoice** and the **dispatch order**, and runs
   the commission engine for every upline.
3. Direct pair is paid instantly; indirect pairs collect during the day and are paid at the midnight closing up to the
   daily cap (extra pairs are flushed to the company ledger).
4. Member requests a withdrawal → amount is locked → admin marks **Paid** (fee goes to company ledger) or **Rejects**
   (amount refunded).

## Project layout

```
src/lib/schema.ts        database schema (applied automatically on startup)
src/lib/engine.ts        placement, pair matching, capping, closing, ranks
src/lib/ops.ts           E-Pins, wallets, withdrawals, rewards, distributor orders, manager payroll
src/lib/settings.ts      every editable system rule + defaults
src/app/(store)          public store, register, login
src/app/dashboard        member portal
src/app/admin            super admin panel
tests/engine.test.mts    commission engine tests
```

## Before launch

- Have the compensation plan reviewed for legal compliance in Pakistan (e.g. SECP / Competition Commission rules on
  direct selling) and publish your final terms on `/terms` (edit `src/app/(store)/terms/page.tsx`).
- Replace the sample training links and product images in the admin panel.
