import {
  applyValhalla,
  classifyRoute,
  prepareDrive,
  sampleForMatch,
  sanitizeDriver,
  overpassQuery,
  waysFromOverpass,
} from "../../../driver-log/lib.js";

const YEAR = 60 * 60 * 24 * 365;
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip TEXT NOT NULL,
    at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS drivers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    birth_date TEXT NOT NULL DEFAULT '',
    permit_date TEXT NOT NULL DEFAULT '',
    intermediate_date TEXT NOT NULL DEFAULT '',
    school_license_date TEXT NOT NULL DEFAULT '',
    stage TEXT NOT NULL DEFAULT 'permit',
    driver_ed INTEGER NOT NULL DEFAULT 0,
    parent_taught INTEGER NOT NULL DEFAULT 0,
    clean_since TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS drives (
    id TEXT PRIMARY KEY,
    driver_id TEXT NOT NULL,
    license_stage TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT NOT NULL,
    day_seconds INTEGER NOT NULL DEFAULT 0,
    night_seconds INTEGER NOT NULL DEFAULT 0,
    night_mode TEXT NOT NULL DEFAULT 'auto',
    supervisor TEXT NOT NULL DEFAULT '',
    supervisor_role TEXT NOT NULL DEFAULT '',
    weather TEXT NOT NULL DEFAULT '',
    traffic TEXT NOT NULL DEFAULT '',
    skills_json TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '',
    odometer_start REAL,
    odometer_end REAL,
    miles REAL,
    miles_source TEXT NOT NULL DEFAULT '',
    gps INTEGER NOT NULL DEFAULT 0,
    route_json TEXT,
    lat REAL,
    lng REAL,
    road_override TEXT NOT NULL DEFAULT '',
    road_json TEXT NOT NULL DEFAULT '{}',
    classification TEXT NOT NULL DEFAULT 'none',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS drivers_updated ON drivers(updated_at)`,
  `CREATE INDEX IF NOT EXISTS drives_updated ON drives(updated_at)`,
  `CREATE INDEX IF NOT EXISTS drives_driver ON drives(driver_id)`,
];

let schemaReady = null;

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  try {
    if (!env.DB) return json({ error: "Database is not connected" }, 500);
    await ensureSchema(env.DB);
    const route = url.pathname.replace(/^\/api\/driver-log\/?/, "").replace(/\/$/, "");
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    if (request.method === "GET" && route === "health") {
      await env.DB.prepare("SELECT 1 AS ok").first();
      return json({ ok: true });
    }
    if (!sameOrigin(request, url)) return json({ error: "Blocked" }, 403);
    if (request.method === "POST" && route === "login") return await login(request, env, url);
    if (request.method === "POST" && route === "logout") return await logout(request, env, url);
    const session = await readSession(request, env.DB);
    if (!session) return json({ error: "Sign in again" }, 401);
    if (request.method === "GET" && route === "session") return json({ ok: true });
    if (request.method === "POST" && route === "passcode") {
      return await changePasscode(request, env, url, session);
    }
    if (request.method === "POST" && route === "sync") return await sync(request, env);
    if (request.method === "POST" && route === "classify") return await classify(request, env);
    return json({ error: "Not found" }, 404);
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    return json({ error: status === 500 ? "Something went wrong" : err.message }, status);
  }
}

async function ensureSchema(db) {
  if (!schemaReady) {
    schemaReady = db.batch(SCHEMA.map((sql) => db.prepare(sql))).catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

function sameOrigin(request, url) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return origin === url.origin;
}

function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || "local";
}

function readCookie(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

function sessionCookie(token, url, maxAge) {
  const parts = [`fs_drive=${token}`, "HttpOnly", "Path=/", "SameSite=Lax", `Max-Age=${maxAge}`];
  if (url.protocol === "https:") parts.push("Secure");
  return parts.join("; ");
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function safeEqual(a, b) {
  const ha = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(a))));
  const hb = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(b))));
  let out = 0;
  for (let i = 0; i < ha.length; i++) out |= ha[i] ^ hb[i];
  return out === 0;
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPasscode(passcode, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passcode),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    key,
    256,
  );
  return bytesToHex(bits);
}

async function storePasscode(db, passcode) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashPasscode(passcode, salt);
  const value = `pbkdf2$100000$${bytesToHex(salt)}$${hash}`;
  await db
    .prepare(
      "INSERT INTO settings (key, value) VALUES ('passcode', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .bind(value)
    .run();
}

async function passcodeMatches(db, env, passcode) {
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'passcode'").first();
  if (row?.value) {
    const parts = String(row.value).split("$");
    if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
    const salt = hexToBytes(parts[2]);
    const got = await hashPasscode(passcode, salt);
    return safeEqual(got, parts[3]);
  }
  const bootstrap = env.FAMILY_PASSCODE;
  if (!bootstrap) {
    const err = new Error("The family passcode is not set on the server yet.");
    err.status = 503;
    throw err;
  }
  const ok = await safeEqual(passcode, bootstrap);
  if (ok) await storePasscode(db, passcode);
  return ok;
}

async function login(request, env, url) {
  const body = await readJson(request);
  const passcode = String(body.passcode || "");
  const ip = clientIp(request);
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const count = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND at > ?",
  )
    .bind(ip, since)
    .first();
  if ((count?.n || 0) >= 8) return json({ error: "Too many tries. Wait a few minutes." }, 429);
  const ok = await passcodeMatches(env.DB, env, passcode);
  if (!ok) {
    await env.DB.prepare("INSERT INTO login_attempts (ip, at) VALUES (?, ?)").bind(ip, new Date().toISOString()).run();
    return json({ error: "That passcode didn't match." }, 401);
  }
  await env.DB.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(ip).run();
  const token = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256(token);
  const now = new Date();
  const exp = new Date(now.getTime() + YEAR * 1000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)")
    .bind(tokenHash, now.toISOString(), exp)
    .run();
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, url, YEAR) });
}

async function logout(request, env, url) {
  const token = readCookie(request, "fs_drive");
  if (token) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  }
  return json({ ok: true }, 200, { "set-cookie": sessionCookie("", url, 0) });
}

async function readSession(request, db) {
  const token = readCookie(request, "fs_drive");
  if (!token) return null;
  const row = await db.prepare("SELECT token_hash, expires_at FROM sessions WHERE token_hash = ?")
    .bind(await sha256(token))
    .first();
  if (!row) return null;
  if (row.expires_at < new Date().toISOString()) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(row.token_hash).run();
    return null;
  }
  return row;
}

async function changePasscode(request, env, url, session) {
  const body = await readJson(request);
  const current = String(body.current || "");
  const next = String(body.next || "");
  if (next.length < 8) {
    const err = new Error("Use at least 8 characters.");
    err.status = 400;
    throw err;
  }
  if (!(await passcodeMatches(env.DB, env, current))) {
    return json({ error: "The current passcode didn't match." }, 401);
  }
  await storePasscode(env.DB, next);
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash != ?").bind(session.token_hash).run();
  return json({ ok: true });
}

async function readJson(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > 1_500_000) fail(413, "That upload is too large");
  const text = await request.text();
  if (text.length > 1_500_000) fail(413, "That upload is too large");
  try {
    return JSON.parse(text || "{}");
  } catch {
    fail(400, "The request was not valid JSON");
  }
}

function fail(status, message) {
  const err = new Error(message);
  err.status = status;
  throw err;
}

async function sync(request, env) {
  const body = await readJson(request);
  const driversIn = Array.isArray(body.drivers) ? body.drivers : [];
  const drivesIn = Array.isArray(body.drives) ? body.drives : [];
  if (driversIn.length + drivesIn.length > 200) fail(400, "Too many records in one sync");
  const now = new Date().toISOString();
  const savedDrivers = [];
  for (const raw of driversIn) {
    const driver = sanitizeDriver(raw);
    driver.updated_at = now;
    await upsertDriver(env.DB, driver);
    savedDrivers.push(driver);
  }
  const savedDrives = [];
  for (const raw of drivesIn) {
    const drive = prepareDrive(raw);
    drive.updated_at = now;
    await upsertDrive(env.DB, drive);
    savedDrives.push(publicDrive(drive));
  }
  const since = String(body.since || "");
  const drivers = mergeRows(await pullDrivers(env.DB, since), savedDrivers);
  const drives = mergeRows(await pullDrives(env.DB, since), savedDrives);
  return json({ serverTime: now, drivers, drives });
}

async function classify(request, env) {
  const body = await readJson(request);
  const ids = Array.isArray(body.ids) ? body.ids.slice(0, 3) : [];
  const drives = [];
  for (const id of ids) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) continue;
    const row = await env.DB.prepare("SELECT * FROM drives WHERE id = ?").bind(id).first();
    if (!row || row.deleted_at || row.classification === "osm" || !row.route_json) continue;
    const drive = rowToDrive(row);
    if (!drive.route || drive.route.length < 2) continue;
    const result = await classifyOnline(drive);
    if (!result) continue;
    const now = new Date().toISOString();
    await env.DB.prepare(
      "UPDATE drives SET road_json = ?, classification = ?, updated_at = ? WHERE id = ? AND classification != 'osm'",
    )
      .bind(JSON.stringify(result.roads), "osm", now, drive.id)
      .run();
    drive.roads = result.roads;
    drive.classification = "osm";
    drive.updated_at = now;
    drives.push(publicDrive(drive));
  }
  return json({ drives });
}

async function classifyOnline(drive) {
  const start = Date.parse(drive.started_at);
  const end = Date.parse(drive.ended_at);
  const valhalla = await matchValhalla(drive.route);
  const fromValhalla = valhalla ? applyValhalla(drive.route, start, end, valhalla) : null;
  if (fromValhalla) return fromValhalla;
  const ways = await fetchWays(drive.route);
  if (!ways) return null;
  return classifyRoute(drive.route, start, end, ways);
}

async function matchValhalla(route) {
  const samples = sampleForMatch(route, 80);
  if (samples.length < 2) return null;
  try {
    const res = await fetch("https://valhalla1.openstreetmap.de/trace_attributes", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "FloatingShoresDriverLog/1.0 (family supervised driving log)",
      },
      body: JSON.stringify({
        shape: samples.map((point) => ({ lat: point[0], lon: point[1] })),
        costing: "auto",
        shape_match: "map_snap",
        filters: {
          attributes: [
            "edge.road_class",
            "edge.length",
            "edge.speed",
            "edge.surface",
            "edge.begin_shape_index",
            "edge.end_shape_index",
          ],
          action: "include",
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchWays(route) {
  const samples = sampleForMatch(route, 20);
  if (!samples.length) return null;
  const query = overpassQuery(samples);
  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
          "user-agent": "FloatingShoresDriverLog/1.0 (family supervised driving log)",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) continue;
      return waysFromOverpass(await res.json());
    } catch {
      /* try the next public Overpass instance */
    }
  }
  return null;
}

async function pullDrivers(db, since) {
  const rows = await db
    .prepare("SELECT * FROM drivers WHERE updated_at > ? ORDER BY updated_at LIMIT 2000")
    .bind(since)
    .all();
  return (rows.results || []).map(rowToDriver);
}

async function pullDrives(db, since) {
  const rows = await db
    .prepare("SELECT * FROM drives WHERE updated_at > ? ORDER BY updated_at LIMIT 2000")
    .bind(since)
    .all();
  return (rows.results || []).map((row) => publicDrive(rowToDrive(row)));
}

function mergeRows(pulled, saved) {
  const map = new Map(pulled.map((row) => [row.id, row]));
  for (const row of saved) map.set(row.id, row);
  return [...map.values()];
}

async function upsertDriver(db, driver) {
  await db
    .prepare(
      `INSERT INTO drivers (
        id, name, birth_date, permit_date, intermediate_date, school_license_date,
        stage, driver_ed, parent_taught, clean_since, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        birth_date = excluded.birth_date,
        permit_date = excluded.permit_date,
        intermediate_date = excluded.intermediate_date,
        school_license_date = excluded.school_license_date,
        stage = excluded.stage,
        driver_ed = excluded.driver_ed,
        parent_taught = excluded.parent_taught,
        clean_since = excluded.clean_since,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at`,
    )
    .bind(
      driver.id,
      driver.name,
      driver.birth_date,
      driver.permit_date,
      driver.intermediate_date,
      driver.school_license_date,
      driver.stage,
      driver.driver_ed,
      driver.parent_taught,
      driver.clean_since,
      driver.created_at,
      driver.updated_at,
      driver.deleted_at || null,
    )
    .run();
}

async function upsertDrive(db, drive) {
  await db
    .prepare(
      `INSERT INTO drives (
        id, driver_id, license_stage, started_at, ended_at, day_seconds, night_seconds,
        night_mode, supervisor, supervisor_role, weather, traffic, skills_json, notes,
        odometer_start, odometer_end, miles, miles_source, gps, route_json, lat, lng,
        road_override, road_json, classification, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        driver_id = excluded.driver_id,
        license_stage = excluded.license_stage,
        started_at = excluded.started_at,
        ended_at = excluded.ended_at,
        day_seconds = excluded.day_seconds,
        night_seconds = excluded.night_seconds,
        night_mode = excluded.night_mode,
        supervisor = excluded.supervisor,
        supervisor_role = excluded.supervisor_role,
        weather = excluded.weather,
        traffic = excluded.traffic,
        skills_json = excluded.skills_json,
        notes = excluded.notes,
        odometer_start = excluded.odometer_start,
        odometer_end = excluded.odometer_end,
        miles = excluded.miles,
        miles_source = excluded.miles_source,
        gps = excluded.gps,
        route_json = excluded.route_json,
        lat = excluded.lat,
        lng = excluded.lng,
        road_override = excluded.road_override,
        road_json = excluded.road_json,
        classification = excluded.classification,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at`,
    )
    .bind(
      drive.id,
      drive.driver_id,
      drive.license_stage,
      drive.started_at,
      drive.ended_at,
      drive.day_seconds,
      drive.night_seconds,
      drive.night_mode,
      drive.supervisor,
      drive.supervisor_role,
      drive.weather,
      drive.traffic,
      JSON.stringify(drive.skills || []),
      drive.notes,
      drive.odometer_start,
      drive.odometer_end,
      drive.miles,
      drive.miles_source || "",
      drive.gps ? 1 : 0,
      drive.route ? JSON.stringify(drive.route) : null,
      drive.lat,
      drive.lng,
      drive.road_override || "",
      JSON.stringify(drive.roads || {}),
      drive.classification || "none",
      drive.created_at,
      drive.updated_at,
      drive.deleted_at || null,
    )
    .run();
}

function rowToDriver(row) {
  return {
    id: row.id,
    name: row.name,
    birth_date: row.birth_date || "",
    permit_date: row.permit_date || "",
    intermediate_date: row.intermediate_date || "",
    school_license_date: row.school_license_date || "",
    stage: row.stage,
    driver_ed: row.driver_ed ? 1 : 0,
    parent_taught: row.parent_taught ? 1 : 0,
    clean_since: row.clean_since || "",
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at || "",
  };
}

function rowToDrive(row) {
  let skills = [];
  let route = null;
  let roads = {};
  try {
    skills = JSON.parse(row.skills_json || "[]");
  } catch {
    skills = [];
  }
  try {
    route = row.route_json ? JSON.parse(row.route_json) : null;
  } catch {
    route = null;
  }
  try {
    roads = JSON.parse(row.road_json || "{}");
  } catch {
    roads = {};
  }
  return {
    id: row.id,
    driver_id: row.driver_id,
    license_stage: row.license_stage,
    started_at: row.started_at,
    ended_at: row.ended_at,
    day_seconds: row.day_seconds,
    night_seconds: row.night_seconds,
    night_mode: row.night_mode,
    supervisor: row.supervisor || "",
    supervisor_role: row.supervisor_role || "",
    weather: row.weather || "",
    traffic: row.traffic || "",
    skills,
    notes: row.notes || "",
    odometer_start: row.odometer_start,
    odometer_end: row.odometer_end,
    miles: row.miles,
    miles_source: row.miles_source || "",
    gps: row.gps ? 1 : 0,
    route,
    lat: row.lat,
    lng: row.lng,
    road_override: row.road_override || "",
    roads,
    classification: row.classification || "none",
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at || "",
  };
}

function publicDrive(drive) {
  return { ...drive, deleted_at: drive.deleted_at || "" };
}
