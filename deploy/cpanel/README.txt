ELITE SALES NETWORK: INSTALL ON CPANEL
=======================================

Needs: cPanel with "Setup Node.js App", Node.js 20 or newer, MySQL 8+ or MariaDB 10.3+.


1) DATABASE (already done if you created devsynxc_ESN)
   cPanel > MySQL Databases
   - Create the database and the user.
   - "Add User To Database" and tick ALL PRIVILEGES.
   The tables are created automatically on the first start. Do not import anything.


2) UPLOAD THE FILES
   cPanel > File Manager > your home folder (e.g. /home/devsynxc)
   - Upload esn-cpanel.zip and Extract it. You get a folder "esn-cpanel".
   - Do NOT put it inside public_html.


3) SETTINGS FILE
   Inside esn-cpanel, copy ".env.example" to ".env" and edit it:
   - DB_NAME, DB_USER, DB_PASSWORD: your database details
   - ADMIN_PHONE, ADMIN_PASSWORD: your first admin login
   - CRON_SECRET: any long random text
   (Turn on "Show Hidden Files" in File Manager settings to see .env files.)


4) CREATE THE NODE.JS APP
   cPanel > Setup Node.js App > Create Application
   - Node.js version:          20 or 22 (highest offered)
   - Application mode:         Production
   - Application root:         esn-cpanel
   - Application URL:          your domain (e.g. elitesalesnetwork.com)
   - Application startup file: app.js
   Click Create, then Start / Restart.
   Do NOT click "Run NPM Install". Everything needed is already included.

   Open the domain. The first visit can take 10 to 20 seconds while the tables
   are created. Then log in at /login with Member ID: ADMIN and your ADMIN_PASSWORD.
   Change the admin password from Admin > Admins.


5) MIDNIGHT CLOSING (daily pair payout)
   cPanel > Cron Jobs > Add New Cron Job
   - Common setting: Once Per Day. Set Minute 0, Hour 0 if your server clock is
     Pakistan time, or Minute 0, Hour 19 if it is UTC.
   - Command (one line, use your domain and CRON_SECRET):
     curl -s -H "Authorization: Bearer YOUR_CRON_SECRET" https://yourdomain.com/api/cron/closing >/dev/null
   The system also closes any missed day automatically when someone opens the
   dashboard, so payouts are never lost if a cron run is missed.


6) HTTPS
   cPanel > SSL/TLS Status > Run AutoSSL for the domain.


UPDATING TO A NEW VERSION
   Stop the app, replace the "standalone" folder and "app.js" with the new ones,
   keep your ".env" and "uploads" folder, then Restart the app.


TROUBLESHOOTING
   - "Website setup needed" page: the message on that page says what is wrong
     (usually a wrong DB_PASSWORD or the user not added to the database).
   - App does not start: cPanel > Setup Node.js App > check the Node.js version
     is 20+. Logs are in esn-cpanel/stderr.log (or the log path shown in cPanel).
   - "node_modules" error from cPanel: make sure there is no folder named
     node_modules directly inside esn-cpanel (only inside esn-cpanel/standalone).
