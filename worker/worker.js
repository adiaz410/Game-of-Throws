// Cloudflare worker that stores the league data (KV binding: REALM_KV).
// This file is a copy for reference: the live code is pasted into the Cloudflare dashboard.
//
// - GET  /       anyone can read the data
// - PUT  /       saves the data, only with the admin password (Authorization: Bearer <password>)
// - POST /auth   checks a password: 200 if right, 401 if wrong
//
// The password is the encrypted variable (secret) ADMIN_PASSWORD, set in the Cloudflare dashboard.
// It is never in this file or in the website's code.
// Every save first copies the previous data to a backup key "realm_backup_<time>", kept for 60 days.

const STORAGE_KEY = "realm_data_main";
const BACKUP_PREFIX = "realm_backup_";
const BACKUP_DAYS = 60;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}

// Compares the given password to ADMIN_PASSWORD without leaking timing information.
async function isAdmin(request, env) {
  const expected = env.ADMIN_PASSWORD;
  if (!expected) return false; // no password set up: refuse all saves
  const header = request.headers.get("Authorization") || "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// Slows down password guessing.
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";

    try {
      if (!env.ADMIN_PASSWORD && request.method !== "GET") {
        return json({ error: "ADMIN_PASSWORD is not set up on the worker" }, 500);
      }

      // Password check for the website's unlock box
      if (path === "/auth" && request.method === "POST") {
        if (await isAdmin(request, env)) return json({ success: true });
        await pause(1000);
        return json({ error: "Wrong password" }, 401);
      }

      if (path === "/" && request.method === "PUT") {
        if (!(await isAdmin(request, env))) {
          await pause(1000);
          return json({ error: "Wrong or missing password" }, 401);
        }

        const updatedData = await request.json();
        // Refuse saves that would wipe the league data
        if (!updatedData || typeof updatedData !== "object" || Array.isArray(updatedData) || Object.keys(updatedData).length === 0) {
          return json({ error: "Refusing to save empty or invalid data" }, 400);
        }

        // Back up what's there now before overwriting it
        const previous = await env.REALM_KV.get(STORAGE_KEY);
        if (previous) {
          await env.REALM_KV.put(BACKUP_PREFIX + new Date().toISOString(), previous, {
            expirationTtl: BACKUP_DAYS * 24 * 60 * 60,
          });
        }

        await env.REALM_KV.put(STORAGE_KEY, JSON.stringify(updatedData));
        return json({ success: true });
      }

      if (path === "/" && request.method === "GET") {
        const rawData = await env.REALM_KV.get(STORAGE_KEY);
        return json(rawData ? JSON.parse(rawData) : {});
      }

      return json({ error: "Not found" }, 404);
    } catch (err) {
      return json({ error: err.message }, 500);
    }
  },
};
