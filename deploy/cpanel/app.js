/**
 * cPanel "Setup Node.js App" startup file for Elite Sales Network.
 *
 * Application startup file: app.js
 * Node.js version: 20 or newer
 *
 * Settings are read from the .env file next to this file (values set in the
 * cPanel Node.js app screen take priority). The compiled website lives in ./standalone.
 */
const fs = require("fs");
const path = require("path");

const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) {
  for (const raw of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

process.env.NODE_ENV = "production";
// Uploaded files live outside the code folder so they survive updates.
if (!process.env.UPLOAD_DIR) process.env.UPLOAD_DIR = path.join(__dirname, "uploads");
if (!process.env.PORT) process.env.PORT = "3000";
// cPanel often sets HOSTNAME to the server name; the web server (Passenger) handles the public side.
process.env.HOSTNAME = process.env.APP_HOST || "127.0.0.1";

require("./standalone/server.js");
