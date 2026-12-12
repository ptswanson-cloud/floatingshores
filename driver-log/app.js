import * as lib from "./lib.js";

const app = document.querySelector("#app");
const state = {
  drivers: [],
  drives: [],
  driverId: "",
  auth: false,
  syncLabel: "",
  active: null,
  draft: null,
  watchId: null,
  wakeLock: null,
  wakeNote: "",
  timer: null,
  syncing: null,
  saveError: "",
};

let dbPromise = null;
let deferredPrompt = null;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open("fs-driver-log", 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains("drivers")) database.createObjectStore("drivers", { keyPath: "id" });
        if (!database.objectStoreNames.contains("drives")) database.createObjectStore("drives", { keyPath: "id" });
        if (!database.objectStoreNames.contains("kv")) database.createObjectStore("kv", { keyPath: "k" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function kvGet(key) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const req = database.transaction("kv").objectStore("kv").get(key);
    req.onsuccess = () => resolve(req.result ? req.result.v : null);
    req.onerror = () => reject(req.error);
  });
}

async function kvSet(key, value) {
  const database = await db();
  const tx = database.transaction("kv", "readwrite");
  tx.objectStore("kv").put({ k: key, v: value });
  await txDone(tx);
}

async function loadLocal() {
  const database = await db();
  const read = (store) =>
    new Promise((resolve, reject) => {
      const req = database.transaction(store).objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  state.drivers = await read("drivers");
  state.drives = await read("drives");
  state.driverId = (await kvGet("driverId")) || "";
  state.active = await kvGet("active");
  state.draft = await kvGet("draft");
  state.auth = !!(await kvGet("auth"));
}

async function persist() {
  const database = await db();
  const tx = database.transaction(["drivers", "drives"], "readwrite");
  tx.objectStore("drivers").clear();
  tx.objectStore("drives").clear();
  for (const row of state.drivers) tx.objectStore("drivers").put(row);
  for (const row of state.drives) tx.objectStore("drives").put(row);
  await txDone(tx);
}

async function clearLocal() {
  const database = await db();
  const tx = database.transaction(["drivers", "drives", "kv"], "readwrite");
  tx.objectStore("drivers").clear();
  tx.objectStore("drives").clear();
  tx.objectStore("kv").clear();
  await txDone(tx);
  state.drivers = [];
  state.drives = [];
  state.driverId = "";
  state.active = null;
  state.draft = null;
  state.auth = false;
}

function route() {
  const parts = (location.hash || "#/").replace(/^#\/?/, "").split("/").filter(Boolean);
  return { name: parts[0] || "home", id: parts[1] || "" };
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function drivers() {
  return state.drivers.filter((d) => !d.deleted_at).sort((a, b) => a.name.localeCompare(b.name));
}

function currentDriver() {
  const list = drivers();
  return list.find((d) => d.id === state.driverId) || list[0] || null;
}

function driverDrives(driverId) {
  return state.drives
    .filter((d) => d.driver_id === driverId && !d.deleted_at)
    .sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
}

function esc(value) {
  return lib.escapeHtml(value);
}

function whenLabel(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function localInput(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

async function api(path, body) {
  const res = await fetch(`/api/driver-log/${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "login") {
    state.auth = false;
    await kvSet("auth", false);
    render();
    const err = new Error(data.error || "Sign in again");
    err.status = 401;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(data.error || "Request failed");
    err.status = res.status;
    throw err;
  }
  return data;
}

function strip(row) {
  const copy = { ...row };
  delete copy.dirty;
  delete copy.rawPoints;
  return copy;
}

async function syncNow() {
  if (!state.auth || !navigator.onLine) {
    state.syncLabel = state.auth ? "Saved on this phone" : "";
    paintStatus();
    return;
  }
  if (state.syncing) return state.syncing;
  state.syncing = doSync().finally(() => {
    state.syncing = null;
  });
  return state.syncing;
}

async function doSync() {
  state.syncLabel = "Syncing…";
  paintStatus();
  try {
    const since = (await kvGet("since")) || "";
    const dirtyDrivers = state.drivers.filter((d) => d.dirty).map(strip);
    const dirtyDrives = state.drives.filter((d) => d.dirty).map(strip);
    const sentDrivers = new Set(dirtyDrivers.map((d) => d.id));
    const sentDrives = new Set(dirtyDrives.map((d) => d.id));
    const data = await api("sync", { since, drivers: dirtyDrivers, drives: dirtyDrives });
    state.drivers = lib.mergeById(state.drivers, data.drivers);
    state.drives = lib.mergeById(state.drives, data.drives);
    takeServer(state.drivers, data.drivers, sentDrivers);
    takeServer(state.drives, data.drives, sentDrives);
    await persist();
    await kvSet("since", data.serverTime);
    const pending = state.drives
      .filter((d) => !d.deleted_at && d.classification === "speed" && d.route && d.route.length > 1 && !d.dirty)
      .slice(0, 3);
    if (pending.length) {
      const classified = await api("classify", { ids: pending.map((d) => d.id) });
      for (const row of classified.drives || []) {
        const local = state.drives.find((d) => d.id === row.id);
        if (!local || local.dirty) continue;
        local.roads = row.roads;
        local.classification = row.classification;
        local.updated_at = row.updated_at;
      }
      if (classified.drives?.length) await persist();
    }
    state.syncLabel = "Synced";
  } catch (err) {
    if (err.status !== 401) state.syncLabel = "Saved on this phone. Will sync when online.";
  }
  paintStatus();
  const name = route().name;
  if (name === "home" || name === "report" || name === "drive" || name === "drivers") render();
}

function takeServer(local, remote, sentIds) {
  const byId = new Map((remote || []).map((row) => [row.id, row]));
  for (const row of local) {
    if (sentIds.has(row.id) && byId.has(row.id)) Object.assign(row, byId.get(row.id), { dirty: false });
  }
}

function paintStatus() {
  const el = document.querySelector("#sync-status");
  if (el) el.textContent = state.syncLabel;
}

async function selectDriver(id) {
  state.driverId = id;
  await kvSet("driverId", id);
  render();
}

async function startDrive() {
  if (state.active) {
    go("#/record");
    return;
  }
  const driver = currentDriver();
  if (!driver) {
    go("#/driver/new");
    return;
  }
  state.active = {
    id: crypto.randomUUID(),
    driverId: driver.id,
    license_stage: driver.stage || "permit",
    startedAt: new Date().toISOString(),
    gpsEnabled: true,
    points: [],
    lastMoveAt: Date.now(),
    gpsDenied: false,
    gpsMessage: "",
  };
  await kvSet("active", state.active);
  if (navigator.vibrate) navigator.vibrate(15);
  go("#/record");
}

function stopWatch() {
  if (state.watchId != null && navigator.geolocation) {
    navigator.geolocation.clearWatch(state.watchId);
  }
  state.watchId = null;
}

function startGps() {
  const active = state.active;
  if (!active?.gpsEnabled) return;
  if (!navigator.geolocation) {
    active.gpsMessage = "This browser has no location service. Time still counts.";
    updateLive();
    return;
  }
  stopWatch();
  state.watchId = navigator.geolocation.watchPosition(onPosition, onGpsError, {
    enableHighAccuracy: true,
    maximumAge: 2000,
    timeout: 20000,
  });
}

function onPosition(pos) {
  const active = state.active;
  if (!active?.gpsEnabled) return;
  const point = [
    pos.coords.latitude,
    pos.coords.longitude,
    pos.timestamp || Date.now(),
    Math.round(pos.coords.accuracy || 0),
  ];
  const prev = active.points[active.points.length - 1];
  if (prev) {
    const moved = lib.haversineMeters(prev[0], prev[1], point[0], point[1]);
    const dt = (point[2] - prev[2]) / 1000;
    if (moved >= 15) active.lastMoveAt = point[2];
    if (moved < 8 && dt < 5) {
      updateLive();
      return;
    }
  } else {
    active.lastMoveAt = point[2];
  }
  active.points.push(point);
  active.gpsDenied = false;
  active.gpsMessage = "";
  scheduleActiveSave();
  updateLive();
}

function onGpsError(err) {
  const active = state.active;
  if (!active) return;
  if (err.code === 1) {
    active.gpsDenied = true;
    active.gpsMessage = "Location permission denied. Time still counts. You can enter miles by hand.";
    stopWatch();
  } else {
    active.gpsMessage = "Waiting for a GPS fix. Time is still counting.";
  }
  updateLive();
}

let saveTimer = null;
function scheduleActiveSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushActive();
  }, 1000);
}

async function flushActive() {
  if (state.active) await kvSet("active", state.active);
}

async function releaseWake() {
  try {
    await state.wakeLock?.release();
  } catch {
    /* already released */
  }
  state.wakeLock = null;
}

async function acquireWake() {
  if (!state.active) return;
  if (!("wakeLock" in navigator)) {
    state.wakeNote =
      "This browser cannot keep the screen on. Leave the screen on — on Android, GPS pauses when the screen turns off.";
    updateLive();
    return;
  }
  try {
    state.wakeLock = await navigator.wakeLock.request("screen");
    state.wakeNote =
      "The screen stays on while this drive is recording. On Android, the browser pauses GPS when the screen turns off. Plug in if you'll be out a while.";
  } catch {
    state.wakeNote =
      "The screen could not be kept on. Leave it on so GPS keeps recording. Android pauses location when the screen turns off.";
  }
  updateLive();
}

async function toggleGps() {
  if (!state.active) return;
  state.active.gpsEnabled = !state.active.gpsEnabled;
  if (state.active.gpsEnabled) {
    state.active.gpsDenied = false;
    state.active.gpsMessage = "";
    startGps();
  } else {
    stopWatch();
    state.active.gpsMessage = "GPS is off for this drive. Day and night use sunset in Boone, Iowa.";
  }
  await flushActive();
  render();
}

async function stopDrive() {
  const active = state.active;
  if (!active) return;
  stopWatch();
  await releaseWake();
  const ended = new Date().toISOString();
  const route = active.points.slice();
  const miles = lib.roundMiles(lib.trackMiles(route));
  const mid = route[Math.floor(route.length / 2)];
  const lat = mid ? mid[0] : null;
  const lng = mid ? mid[1] : null;
  const split = lib.splitDayNight(
    Date.parse(active.startedAt),
    Date.parse(ended),
    lat ?? lib.BOONE.lat,
    lng ?? lib.BOONE.lng,
  );
  const classified =
    route.length >= 2
      ? lib.classifyRoute(route, Date.parse(active.startedAt), Date.parse(ended), null)
      : { roads: lib.emptyRoads(), classification: "none" };
  state.draft = {
    id: active.id,
    driver_id: active.driverId,
    license_stage: active.license_stage,
    started_at: active.startedAt,
    ended_at: ended,
    day_seconds: Math.round(split.daySeconds),
    night_seconds: Math.round(split.nightSeconds),
    night_mode: "auto",
    supervisor: "",
    supervisor_role: "",
    weather: "",
    traffic: "",
    skills: [],
    notes: "",
    odometer_start: null,
    odometer_end: null,
    miles: route.length ? miles : null,
    miles_source: route.length ? "gps" : "",
    gps: route.length ? 1 : 0,
    route: route.length ? route : null,
    rawPoints: active.points,
    lat,
    lng,
    road_override: "",
    roads: classified.roads,
    classification: classified.classification,
    created_at: active.startedAt,
    updated_at: ended,
    deleted_at: "",
  };
  state.active = null;
  await kvSet("active", null);
  await kvSet("draft", state.draft);
  if (navigator.vibrate) navigator.vibrate(20);
  go("#/review");
}

async function resumeDraft() {
  const draft = state.draft;
  if (!draft) return;
  state.active = {
    id: draft.id,
    driverId: draft.driver_id,
    license_stage: draft.license_stage,
    startedAt: draft.started_at,
    gpsEnabled: true,
    points: draft.rawPoints || draft.route || [],
    lastMoveAt: Date.now(),
    gpsDenied: false,
    gpsMessage: "",
  };
  state.draft = null;
  await kvSet("draft", null);
  await kvSet("active", state.active);
  go("#/record");
}

async function discardDraft() {
  if (!confirm("Discard this drive?")) return;
  state.draft = null;
  await kvSet("draft", null);
  go("#/");
}

function upsertLocal(list, row) {
  const idx = list.findIndex((item) => item.id === row.id);
  if (idx >= 0) list[idx] = row;
  else list.push(row);
}

async function saveDrive(drive) {
  drive.dirty = true;
  drive.updated_at = new Date().toISOString();
  if (!drive.created_at) drive.created_at = drive.updated_at;
  delete drive.rawPoints;
  upsertLocal(state.drives, drive);
  state.draft = null;
  await kvSet("draft", null);
  await persist();
  state.syncLabel = navigator.onLine ? "Syncing…" : "Saved on this phone. Will sync when online.";
  go(`#/drive/${drive.id}`);
  syncNow();
}

function readDriveForm(form, base) {
  const data = new FormData(form);
  const milesRaw = String(data.get("miles") ?? "").trim();
  const miles = milesRaw === "" ? null : Number(milesRaw);
  let milesSource = base.miles_source || "";
  if (miles != null && Math.abs((Number(base.miles) || 0) - miles) > 0.05) milesSource = "manual";
  const odoStart = String(data.get("odometer_start") ?? "");
  const odoEnd = String(data.get("odometer_end") ?? "");
  if (!base.route && odoStart !== "" && odoEnd !== "" && milesSource !== "manual") milesSource = "odometer";
  const drop = data.get("drop_route") === "yes";
  const draft = {
    ...base,
    license_stage: String(data.get("license_stage") || base.license_stage || "permit"),
    started_at: new Date(String(data.get("started_at"))).toISOString(),
    ended_at: new Date(String(data.get("ended_at"))).toISOString(),
    night_mode: String(data.get("night_mode") || "auto"),
    supervisor: String(data.get("supervisor") || ""),
    supervisor_role: String(data.get("supervisor_role") || ""),
    weather: String(data.get("weather") || ""),
    traffic: String(data.get("traffic") || ""),
    skills: data.getAll("skill").map(String),
    notes: String(data.get("notes") || ""),
    odometer_start: odoStart === "" ? null : Number(odoStart),
    odometer_end: odoEnd === "" ? null : Number(odoEnd),
    miles,
    miles_source: milesSource,
    road_override: String(data.get("road_override") || ""),
    route: drop ? null : base.route || null,
    gps: drop ? 0 : base.gps ? 1 : 0,
    lat: drop ? null : base.lat,
    lng: drop ? null : base.lng,
    classification: drop ? "none" : base.classification,
    roads: drop ? lib.emptyRoads() : base.roads,
    deleted_at: "",
  };
  return lib.prepareDrive(draft);
}

async function saveDriver(form, existing) {
  const data = new FormData(form);
  const now = new Date().toISOString();
  const driver = {
    id: existing?.id || crypto.randomUUID(),
    name: String(data.get("name") || ""),
    birth_date: String(data.get("birth_date") || ""),
    permit_date: String(data.get("permit_date") || ""),
    intermediate_date: String(data.get("intermediate_date") || ""),
    school_license_date: String(data.get("school_license_date") || ""),
    stage: String(data.get("stage") || "permit"),
    driver_ed: data.get("driver_ed") === "on" ? 1 : 0,
    parent_taught: data.get("parent_taught") === "on" ? 1 : 0,
    clean_since: String(data.get("clean_since") || ""),
    created_at: existing?.created_at || now,
    updated_at: now,
    deleted_at: "",
    dirty: true,
  };
  const clean = lib.sanitizeDriver(driver);
  clean.dirty = true;
  upsertLocal(state.drivers, clean);
  state.driverId = clean.id;
  await kvSet("driverId", clean.id);
  await persist();
  go("#/");
  syncNow();
}

async function deleteDriver(driver) {
  if (!confirm(`Remove ${driver.name} and their drives from this log?`)) return;
  const now = new Date().toISOString();
  upsertLocal(state.drivers, { ...driver, deleted_at: now, updated_at: now, dirty: true });
  for (const drive of state.drives.filter((d) => d.driver_id === driver.id && !d.deleted_at)) {
    upsertLocal(state.drives, { ...drive, deleted_at: now, updated_at: now, dirty: true });
  }
  if (state.driverId === driver.id) state.driverId = "";
  await persist();
  go("#/drivers");
  syncNow();
}

async function deleteDrive(drive) {
  if (!confirm("Delete this drive?")) return;
  const now = new Date().toISOString();
  upsertLocal(state.drives, { ...drive, deleted_at: now, updated_at: now, dirty: true });
  await persist();
  go("#/");
  syncNow();
}

function recordingBanner() {
  if (!state.active || route().name === "record") return "";
  const elapsed = lib.formatHours((Date.now() - Date.parse(state.active.startedAt)) / 1000);
  return `<a class="banner" href="#/record">Drive in progress · ${esc(elapsed)} · tap to return</a>`;
}

function topbar(title, back) {
  return `<div class="top noprint">
    ${back ? `<a href="${back}">Back</a>` : `<a href="#/">Driver Log</a>`}
    <strong>${esc(title)}</strong>
    <a href="#/settings">Settings</a>
  </div>
  <p id="sync-status" class="status noprint">${esc(state.syncLabel)}</p>
  ${recordingBanner()}`;
}

function peoplePicker() {
  const list = drivers();
  const current = currentDriver();
  if (!list.length) return "";
  return `<div class="people noprint">${list
    .map(
      (d) =>
        `<button type="button" class="${d.id === current?.id ? "on" : ""}" data-act="pick" data-id="${d.id}">${esc(d.name)}</button>`,
    )
    .join("")}<a href="#/driver/new">Add</a></div>`;
}

function bars(milestone) {
  if (!milestone?.hours) return "";
  const totalNeed = milestone.hours.needSeconds / 3600;
  const nightNeed = milestone.night.needSeconds / 3600;
  return `<div class="bar-block">
    <div class="bar-label"><span>Total hours</span><span>${esc(lib.formatHours(milestone.hours.seconds))} of ${totalNeed}h</span></div>
    <div class="track" aria-hidden="true"><div class="fill" style="width:${milestone.hours.pct}%"></div></div>
    <p class="fine">Night hours are part of the total, not extra. Iowa counts time after sunset and before sunrise.</p>
    <div class="bar-label"><span>Night</span><span>${esc(lib.formatHours(milestone.night.seconds))} of ${nightNeed}h</span></div>
    <div class="track night" aria-hidden="true"><div class="fill" style="width:${milestone.night.pct}%"></div></div>
  </div>`;
}

function checks(list) {
  return `<ul class="checks">${list
    .map(
      (item) =>
        `<li class="${item.done ? "ok" : ""}"><span aria-hidden="true">${item.done ? "✓" : "○"}</span><span><b>${esc(item.label)}</b><small>${esc(item.detail)}</small></span></li>`,
    )
    .join("")}</ul>`;
}

function roadList(roads) {
  const items = lib.ROAD_TYPES.map((type) => {
    const row = roads[type];
    if (!row || (row.seconds < 30 && row.miles < 0.05)) return "";
    return `<li><span>${lib.ROAD_LABELS[type]}</span><span>${esc(lib.formatHours(row.seconds))}</span><span>${esc(lib.formatMiles(row.miles))}</span></li>`;
  }).join("");
  if (!items) return `<p class="muted">No road-type split yet.</p>`;
  return `<ul class="roads">${items}</ul>`;
}

function driveLink(drive) {
  const roads = lib.displayRoads(drive);
  const total = (drive.day_seconds || 0) + (drive.night_seconds || 0);
  const bits = [lib.formatHours(total), `night ${lib.formatHours(drive.night_seconds || 0)}`];
  if (drive.miles) bits.push(lib.formatMiles(drive.miles));
  return `<a href="#/drive/${drive.id}">
    <b>${esc(whenLabel(drive.started_at))}</b>
    <span>${esc(bits.join(" · "))}</span>
    <small>${esc(lib.roadSummary(roads) || "No road split")}${drive.dirty ? " · not synced" : ""}</small>
  </a>`;
}

function optionList(list, selected, blank) {
  const head = blank ? `<option value="">${esc(blank)}</option>` : "";
  return (
    head +
    list
      .map(([id, label]) => `<option value="${esc(id)}"${id === selected ? " selected" : ""}>${esc(label)}</option>`)
      .join("")
  );
}

function chipRadios(name, list, selected) {
  return `<div class="chips">${list
    .map(
      ([id, label]) =>
        `<label><input type="radio" name="${name}" value="${esc(id)}"${id === selected ? " checked" : ""}> ${esc(label)}</label>`,
    )
    .join("")}</div>`;
}

function driveForm(drive, heading) {
  const names = [...new Set(state.drives.map((d) => d.supervisor).filter(Boolean))];
  const sun = drive.route?.length >= 2
    ? "Day and night use sunset and sunrise along this route."
    : "No GPS fix, so day and night use sunset and sunrise for Boone, Iowa.";
  const auto = lib.roadSummary(drive.roads || lib.emptyRoads());
  return `<form id="drive-form">
    <h2>${esc(heading)}</h2>
    <p class="fine">${esc(sun)} ${drive.classification === "osm" ? "Road types were matched to the map." : drive.route?.length ? "Road types are from speed until the map check syncs." : ""}</p>
    <label>License stage during this drive</label>
    <select name="license_stage">${optionList(lib.STAGES, drive.license_stage)}</select>
    <div class="row">
      <div><label>Start</label><input name="started_at" type="datetime-local" step="1" required value="${esc(localInput(drive.started_at))}"></div>
      <div><label>End</label><input name="ended_at" type="datetime-local" step="1" required value="${esc(localInput(drive.ended_at))}"></div>
    </div>
    <p><b>${esc(lib.formatHours((drive.day_seconds || 0) + (drive.night_seconds || 0)))}</b> total · <b>${esc(lib.formatHours(drive.night_seconds || 0))}</b> night</p>
    <label>Day or night</label>
    ${chipRadios("night_mode", [["auto", "Auto"], ["day", "All day"], ["night", "All night"]], drive.night_mode || "auto")}
    <label>Miles</label>
    <input name="miles" type="number" min="0" step="0.1" inputmode="decimal" value="${drive.miles ?? ""}" placeholder="Optional">
    <div class="row">
      <div><label>Odometer start</label><input name="odometer_start" type="number" min="0" step="0.1" inputmode="decimal" value="${drive.odometer_start ?? ""}"></div>
      <div><label>Odometer end</label><input name="odometer_end" type="number" min="0" step="0.1" inputmode="decimal" value="${drive.odometer_end ?? ""}"></div>
    </div>
    <label>Supervisor</label>
    <input name="supervisor" type="text" list="supervisors" value="${esc(drive.supervisor || "")}">
    <datalist id="supervisors">${names.map((name) => `<option value="${esc(name)}">`).join("")}</datalist>
    <label>Who was supervising</label>
    <select name="supervisor_role">${optionList(lib.ROLES, drive.supervisor_role, "Not set")}</select>
    <label>Weather</label>
    ${chipRadios("weather", lib.WEATHER, drive.weather || "")}
    <label>Traffic</label>
    ${chipRadios("traffic", lib.TRAFFIC, drive.traffic || "")}
    <label>Road types</label>
    <p class="fine">${auto ? `Auto: ${esc(auto)}` : "No automatic split."} Choose a type below only if you want the whole drive counted as that type.</p>
    <select name="road_override">
      <option value=""${!drive.road_override ? " selected" : ""}>Use the automatic split</option>
      ${optionList(lib.ROAD_TYPES.map((type) => [type, lib.ROAD_LABELS[type]]), drive.road_override)}
    </select>
    <label>Skills practiced</label>
    <div class="chips">${lib.SKILLS.map(
      ([id, label]) =>
        `<label class="checkline"><input type="checkbox" name="skill" value="${esc(id)}"${(drive.skills || []).includes(id) ? " checked" : ""}> ${esc(label)}</label>`,
    ).join("")}</div>
    <label>Notes — skills, deficiencies, improvements</label>
    <textarea name="notes">${esc(drive.notes || "")}</textarea>
    ${drive.route?.length ? `<label class="checkline"><input type="checkbox" name="drop_route" value="yes"> Drop the GPS route</label>` : ""}
    <p class="error" id="form-error"></p>
    <div class="dock"><button class="big" type="submit">Save drive</button></div>
  </form>`;
}

function homeHtml() {
  const driver = currentDriver();
  if (!driver) {
    return `${topbar("Driver Log")}
      <div class="card"><h1>Add a driver</h1><p>Names stay on the family log. Nothing is written into the website code.</p>
      <a class="big" href="#/driver/new" style="display:grid;place-items:center;text-decoration:none">Add a driver</a></div>`;
  }
  const progress = lib.iowaProgress(driver, state.drives);
  const focus = progress.focus === "full" ? progress.full : progress.intermediate;
  const recent = driverDrives(driver.id).slice(0, 8);
  return `${topbar(driver.name)}
    ${peoplePicker()}
    <section class="card">
      <h1>${esc(focus.title)}</h1>
      <p class="fine">${esc(focus.statute)}</p>
      ${bars(focus)}
      ${checks(focus.checks)}
      ${progress.adult ? `<p class="note">${esc(progress.adult)}</p>` : ""}
      ${progress.parentTaught ? `<h2>${esc(progress.parentTaught.title)}</h2><p class="fine">${esc(progress.parentTaught.statute)}. Twenty of these thirty hours can also satisfy the intermediate-license affidavit.</p>${bars(progress.parentTaught)}` : ""}
      ${driver.stage === "permit" || driver.stage === "school" ? `<h2>${esc(progress.school.title)}</h2><p class="fine">Optional. No extra hour minimum. The affidavit is form 430021, and form 430022 stays in the car.</p>${checks(progress.school.checks)}` : ""}
    </section>
    <section class="card">
      <h2>Road types</h2>
      <p class="fine">${esc(lib.formatMiles(focus.miles) || "0.0 mi")} on drives that count toward this step. Iowa certifies hours, not miles.</p>
      ${roadList(focus.roads)}
    </section>
    <section class="card">
      <h2>Recent drives</h2>
      ${recent.length ? `<div class="drives">${recent.map(driveLink).join("")}</div>` : `<p class="muted">No drives yet.</p>`}
      <p><a href="#/report/${driver.id}">Printable report and CSV</a></p>
    </section>
    <div class="dock noprint">
      <button class="big" type="button" data-act="start">Start drive</button>
      <button class="ghost" type="button" data-act="manual">Add a past drive</button>
    </div>`;
}

function recordHtml() {
  const active = state.active;
  const driver = state.drivers.find((d) => d.id === active.driverId);
  return `${topbar(driver?.name || "Drive", "#/")}
    <p class="timer" id="clock">0m</p>
    <p class="center"><span class="badge" id="daynight">Day</span></p>
    <p class="center" id="miles" style="font-size:1.4rem;font-weight:750">0.0 mi</p>
    <p class="center muted" id="sun-source"></p>
    <button class="ghost toggle" type="button" id="gps-toggle" data-act="gps">${active.gpsEnabled ? "GPS on" : "GPS off"}</button>
    <p id="gps-status" class="note">${esc(active.gpsMessage || "")}</p>
    <p id="wake-note" class="note">${esc(state.wakeNote)}</p>
    <p id="still" class="banner" hidden>No movement for 5 minutes. Still driving? The timer is still running.</p>
    <div class="dock"><button class="stop" type="button" data-act="stop">Stop</button></div>`;
}

function reviewHtml() {
  return `${topbar("Review", "#/record")}
    <div class="card">
      ${driveForm(state.draft, "Save this drive")}
      <button class="ghost" type="button" data-act="resume">Resume timing</button>
      <button class="ghost" type="button" data-act="discard">Discard</button>
    </div>`;
}

function detailHtml(id) {
  const drive = state.drives.find((d) => d.id === id && !d.deleted_at);
  if (!drive) return `${topbar("Drive", "#/")}<p>That drive isn't on this phone.</p>`;
  const driver = state.drivers.find((d) => d.id === drive.driver_id);
  const roads = lib.displayRoads(drive);
  const total = (drive.day_seconds || 0) + (drive.night_seconds || 0);
  return `${topbar(driver?.name || "Drive", "#/")}
    <div class="card">
      <h1>${esc(whenLabel(drive.started_at))}</h1>
      <p>${esc(lib.formatHours(total))} total · night ${esc(lib.formatHours(drive.night_seconds || 0))}${drive.miles != null ? ` · ${esc(lib.formatMiles(drive.miles))}` : ""}</p>
      <p class="fine">${esc(lib.labelOf(lib.STAGES, drive.license_stage))} · ${drive.gps ? "GPS" : "No GPS"}${drive.dirty ? " · not synced" : ""}</p>
      <div id="map" class="map" data-route="${esc(JSON.stringify(drive.route || []))}"></div>
      <h2>Road types</h2>
      ${drive.road_override ? `<p class="fine">Counted entirely as ${esc(lib.ROAD_LABELS[drive.road_override])}.</p>` : ""}
      ${roadList(roads)}
      <p>${esc(drive.supervisor || "No supervisor")}${drive.supervisor_role ? ` · ${esc(lib.labelOf(lib.ROLES, drive.supervisor_role))}` : ""}</p>
      <p>${[drive.weather, drive.traffic].filter(Boolean).map((id) => lib.labelOf([...lib.WEATHER, ...lib.TRAFFIC], id)).join(" · ")}</p>
      <p>${esc((drive.skills || []).map((id) => lib.labelOf(lib.SKILLS, id)).filter(Boolean).join(", "))}</p>
      <p>${esc(drive.notes || "")}</p>
      <a class="ghost" style="display:grid;place-items:center;text-decoration:none" href="#/edit/${drive.id}">Edit</a>
      <button class="ghost" type="button" data-act="delete-drive" data-id="${drive.id}">Delete</button>
    </div>`;
}

function editHtml(id) {
  const drive = id ? state.drives.find((d) => d.id === id && !d.deleted_at) : null;
  const driver = currentDriver();
  if (id && !drive) return `${topbar("Edit", "#/")}<p>That drive isn't on this phone.</p>`;
  if (!id && !driver) return `${topbar("New drive", "#/")}<p>Add a driver first.</p>`;
  const base =
    drive || {
      id: crypto.randomUUID(),
      driver_id: driver.id,
      license_stage: driver.stage,
      started_at: new Date(Date.now() - 3600000).toISOString(),
      ended_at: new Date().toISOString(),
      day_seconds: 0,
      night_seconds: 0,
      night_mode: "auto",
      supervisor: "",
      supervisor_role: "",
      weather: "",
      traffic: "",
      skills: [],
      notes: "",
      miles: null,
      miles_source: "",
      gps: 0,
      route: null,
      road_override: "",
      roads: lib.emptyRoads(),
      classification: "none",
      created_at: new Date().toISOString(),
    };
  return `${topbar(drive ? "Edit drive" : "Add a past drive", drive ? `#/drive/${drive.id}` : "#/")}
    <div class="card">${driveForm(base, drive ? "Edit drive" : "Add a past drive")}</div>`;
}

function driversHtml() {
  const list = drivers();
  return `${topbar("Drivers", "#/")}
    <div class="card">${list.length ? list.map((d) => `<p><a href="#/driver/${d.id}"><b>${esc(d.name)}</b></a><br><span class="muted">${esc(lib.labelOf(lib.STAGES, d.stage))}</span></p>`).join("") : "<p>No drivers yet.</p>"}
    <a class="big" href="#/driver/new" style="display:grid;place-items:center;text-decoration:none">Add a driver</a></div>`;
}

function driverFormHtml(id) {
  const driver = id ? state.drivers.find((d) => d.id === id && !d.deleted_at) : null;
  if (id && !driver) return `${topbar("Driver", "#/drivers")}<p>That driver isn't on this phone.</p>`;
  const d = driver || { stage: "permit", driver_ed: 0, parent_taught: 0 };
  return `${topbar(driver ? driver.name : "New driver", "#/drivers")}
    <form id="driver-form" class="card">
      <label>Name</label>
      <input name="name" type="text" required maxlength="80" value="${esc(d.name || "")}">
      <label>Birth date</label>
      <input name="birth_date" type="date" value="${esc(d.birth_date || "")}">
      <label>Instruction permit date</label>
      <input name="permit_date" type="date" value="${esc(d.permit_date || "")}">
      <label>License stage</label>
      <select name="stage">${optionList(lib.STAGES, d.stage || "permit")}</select>
      <label>School license date, if they have one</label>
      <input name="school_license_date" type="date" value="${esc(d.school_license_date || "")}">
      <label>Intermediate license date, if they have one</label>
      <input name="intermediate_date" type="date" value="${esc(d.intermediate_date || "")}">
      <label class="checkline"><input type="checkbox" name="driver_ed"${d.driver_ed ? " checked" : ""}> Driver education complete</label>
      <label class="checkline"><input type="checkbox" name="parent_taught"${d.parent_taught ? " checked" : ""}> Parent-taught driver education (30 hours, 3 at night)</label>
      <label>Clean record since</label>
      <input name="clean_since" type="date" value="${esc(d.clean_since || "")}">
      <p class="fine">Set this to the day the six-month or twelve-month clean-record clock started. A conviction, a crash, or a restriction violation means you pick a new date. The app cannot see the driving record.</p>
      <p class="error" id="form-error"></p>
      <button class="big" type="submit">Save driver</button>
      ${driver ? `<button class="ghost" type="button" data-act="delete-driver" data-id="${driver.id}">Remove driver</button>` : ""}
    </form>`;
}

function reportHtml(id) {
  const driver = state.drivers.find((d) => d.id === id && !d.deleted_at) || currentDriver();
  if (!driver) return `${topbar("Report", "#/")}<p>Add a driver first.</p>`;
  const progress = lib.iowaProgress(driver, state.drives);
  const drives = driverDrives(driver.id).slice().reverse();
  const blocks = drives
    .map((drive) => {
      const roads = lib.displayRoads(drive);
      const total = (drive.day_seconds || 0) + (drive.night_seconds || 0);
      const skills = (drive.skills || []).map((skill) => lib.labelOf(lib.SKILLS, skill)).filter(Boolean).join(", ");
      return `<article class="card">
        <b>${esc(whenLabel(drive.started_at))} – ${esc(new Date(drive.ended_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))}</b>
        <p>${esc(lib.formatHours(total))} total · night ${esc(lib.formatHours(drive.night_seconds || 0))}${drive.miles != null ? ` · ${esc(lib.formatMiles(drive.miles))}` : ""} · ${esc(lib.labelOf(lib.STAGES, drive.license_stage))}</p>
        <p>${esc(drive.supervisor || "Supervisor not named")}${drive.supervisor_role ? ` (${esc(lib.labelOf(lib.ROLES, drive.supervisor_role))})` : ""}</p>
        <p>${esc(lib.roadSummary(roads) || "Road type not set")}</p>
        ${skills ? `<p>Skills: ${esc(skills)}</p>` : ""}
        ${drive.notes ? `<p>${esc(drive.notes)}</p>` : ""}
      </article>`;
    })
    .join("");
  return `${topbar("Report", "#/")}
    <div class="noprint dock" style="position:static">
      <button class="big" type="button" data-act="print">Print or save PDF</button>
      <button class="ghost" type="button" data-act="csv" data-id="${driver.id}">Download CSV</button>
    </div>
    <article class="card">
      <h1>Supervised driving log</h1>
      <p>${esc(driver.name)}</p>
      <p class="fine">Birth date ${esc(driver.birth_date || "—")} · Instruction permit ${esc(driver.permit_date || "—")} · Stage ${esc(lib.labelOf(lib.STAGES, driver.stage))}</p>
      <p>This log is the record behind the hours a parent, guardian, or custodian certifies on Iowa DOT form 430018. It is not the official form. Bring form 430018 to the driver's license station.</p>
      <h2>Toward an intermediate license</h2>
      ${bars(progress.intermediate)}
      ${checks(progress.intermediate.checks)}
      <h2>Toward a full license</h2>
      ${bars(progress.full)}
      ${checks(progress.full.checks)}
      ${progress.parentTaught ? `<h2>Parent-taught course</h2><p class="fine">Iowa Code §321.178A asks for a log of dates, times, duration, and notes on deficiencies and improvements. Form 431228 is the DOT's parent-taught log. Twenty of the thirty hours may satisfy the intermediate-license affidavit.</p>${bars(progress.parentTaught)}` : ""}
      <h2>All road types</h2>
      <p class="fine">${esc(lib.formatMiles(progress.all.miles) || "0.0 mi")} logged.</p>
      ${roadList(progress.all.roads)}
      ${progress.adult ? `<p>${esc(progress.adult)}</p>` : ""}
      <div class="sig">
        <p>I certify that this log supports the supervised-driving statement on form 430018: twenty hours for an intermediate license, two of them between sunset and sunrise; and ten hours for a full license, two of them between sunset and sunrise, while holding the intermediate license.</p>
        <p>Signature</p><div class="line"></div>
        <p>Printed name</p><div class="line"></div>
        <p>Date</p><div class="line"></div>
      </div>
      <p class="fine">Statute: Iowa Code §321.180B. Consent form 430018. School license forms 430021 and 430022. Official pages are on iowadot.gov under Under 18 permit, license, or ID.</p>
    </article>
    ${blocks}`;
}

function settingsHtml() {
  return `${topbar("Settings", "#/")}
    <div class="card">
      <h1>Family passcode</h1>
      <p>Every phone uses the same passcode. This device stays signed in for a year. Changing the passcode signs out the other devices.</p>
      <form id="passcode-form">
        <label>Current passcode</label>
        <input name="current" type="password" autocomplete="current-password" required>
        <label>New passcode</label>
        <input name="next" type="password" autocomplete="new-password" required minlength="8">
        <p class="error" id="form-error"></p>
        <button class="big" type="submit">Change passcode</button>
      </form>
    </div>
    <div class="card">
      <h2>On this phone</h2>
      <button class="ghost" type="button" data-act="install">Install the app</button>
      <p class="fine">On Android, the browser can also Add to Home screen. GPS keeps working with the screen on, including offline. Routes sync when the phone is online again.</p>
      <button class="ghost" type="button" data-act="logout">Sign out of this device</button>
    </div>
    <div class="card">
      <h2>What Iowa wants on the log</h2>
      <p>Hours of street or highway driving, with the part after sunset and before sunrise counted separately. The parent guide also asks for start and end times, skills, and notes on what to improve. Miles and road types are extra. They are not on the affidavit.</p>
      <p><a href="#/drivers">Drivers</a></p>
    </div>`;
}

function loginHtml() {
  const offline = !navigator.onLine && !state.auth;
  return `<main class="wrap"><h1>Driver Log</h1>
    <p class="muted">One family passcode. This phone stays signed in.</p>
    ${offline ? `<p class="note">Connect once to sign in. After that, logging works with no signal.</p>` : ""}
    <form id="login-form" class="card">
      <label>Passcode</label>
      <input name="passcode" type="password" autocomplete="current-password" required>
      <p class="error" id="form-error"></p>
      <button class="big" type="submit">Sign in</button>
    </form></main>`;
}

function render() {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  if (!state.auth) {
    app.innerHTML = loginHtml();
    return;
  }
  const { name, id } = route();
  if (name === "record") {
    if (!state.active) {
      app.innerHTML = state.draft ? reviewHtml() : homeHtml();
    } else {
      app.innerHTML = `<main class="wrap">${recordHtml()}</main>`;
      acquireWake();
      startGps();
      updateLive();
      state.timer = setInterval(updateLive, 1000);
    }
    return;
  }
  const body =
    name === "review"
      ? state.draft
        ? reviewHtml()
        : homeHtml()
      : name === "drive"
        ? detailHtml(id)
        : name === "edit"
          ? editHtml(id)
          : name === "new"
            ? editHtml("")
            : name === "drivers"
              ? driversHtml()
              : name === "driver"
                ? driverFormHtml(id === "new" ? "" : id)
                : name === "report"
                  ? reportHtml(id)
                  : name === "settings"
                    ? settingsHtml()
                    : homeHtml();
  app.innerHTML = `<main class="wrap">${body}</main>`;
  const map = document.querySelector("#map");
  if (map) mountMap(map, JSON.parse(map.dataset.route || "[]"));
}

function updateLive() {
  const active = state.active;
  const clock = document.querySelector("#clock");
  if (!active || !clock) return;
  const now = Date.now();
  const start = Date.parse(active.startedAt);
  clock.textContent = lib.formatClock((now - start) / 1000);
  const last = active.points[active.points.length - 1];
  const lat = last ? last[0] : lib.BOONE.lat;
  const lng = last ? last[1] : lib.BOONE.lng;
  const badge = document.querySelector("#daynight");
  const probe = lib.splitDayNight(now - 60000, now, lat, lng);
  const currentlyNight = probe.nightSeconds > 30;
  badge.textContent = currentlyNight ? "Night" : "Day";
  badge.className = currentlyNight ? "badge night" : "badge";
  const miles = document.querySelector("#miles");
  if (miles) miles.textContent = lib.formatMiles(lib.trackMiles(active.points)) || "0.0 mi";
  const sun = document.querySelector("#sun-source");
  if (sun) {
    sun.textContent = last
      ? "Sunset time is using this phone's location."
      : active.gpsEnabled
        ? "Waiting for a location fix. Until then, sunset uses Boone, Iowa."
        : "GPS is off. Sunset uses Boone, Iowa.";
  }
  const status = document.querySelector("#gps-status");
  if (status) status.textContent = active.gpsMessage || (active.gpsEnabled ? "Tracking the route." : "");
  const wake = document.querySelector("#wake-note");
  if (wake && state.wakeNote) wake.textContent = state.wakeNote;
  const toggle = document.querySelector("#gps-toggle");
  if (toggle) toggle.textContent = active.gpsEnabled ? "GPS on" : "GPS off";
  const still = document.querySelector("#still");
  if (still) {
    const quiet = active.gpsEnabled && active.points.length > 0 && now - (active.lastMoveAt || start) > 5 * 60 * 1000;
    still.hidden = !quiet;
  }
}

function mountMap(el, route) {
  if (!route || route.length < 2) {
    el.textContent = "No GPS route for this drive.";
    return;
  }
  if (!window.L) {
    drawCanvas(el, route);
    return;
  }
  const map = window.L.map(el);
  window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap",
  }).addTo(map);
  const latlngs = route.map((p) => [p[0], p[1]]);
  const line = window.L.polyline(latlngs, { color: "#2F6B6B", weight: 5 }).addTo(map);
  window.L.circleMarker(latlngs[0], { radius: 7, color: "#2F6B6B", fillColor: "#d7a13a", fillOpacity: 1 }).addTo(map);
  window.L.circleMarker(latlngs.at(-1), { radius: 7, color: "#2F6B6B", fillColor: "#9c2f2f", fillOpacity: 1 }).addTo(map);
  map.fitBounds(line.getBounds().pad(0.2));
  setTimeout(() => map.invalidateSize(), 60);
}

function drawCanvas(el, route) {
  const canvas = document.createElement("canvas");
  canvas.width = el.clientWidth || 320;
  canvas.height = 280;
  el.replaceChildren(canvas);
  const ctx = canvas.getContext("2d");
  const lats = route.map((p) => p[0]);
  const lngs = route.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const dx = maxLng - minLng || 0.01;
  const dy = maxLat - minLat || 0.01;
  ctx.fillStyle = "#d9d4cb";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#2F6B6B";
  ctx.lineWidth = 4;
  ctx.beginPath();
  route.forEach((p, i) => {
    const x = ((p[1] - minLng) / dx) * (canvas.width - 24) + 12;
    const y = (1 - (p[0] - minLat) / dy) * (canvas.height - 24) + 12;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function showFormError(message) {
  const el = document.querySelector("#form-error");
  if (el) el.textContent = message;
}

document.body.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-act]");
  if (!button) return;
  const act = button.dataset.act;
  try {
    if (act === "pick") return selectDriver(button.dataset.id);
    if (act === "start") return startDrive();
    if (act === "manual") return go("#/new");
    if (act === "stop") return stopDrive();
    if (act === "gps") return toggleGps();
    if (act === "resume") return resumeDraft();
    if (act === "discard") return discardDraft();
    if (act === "delete-drive") {
      const drive = state.drives.find((d) => d.id === button.dataset.id);
      if (drive) return deleteDrive(drive);
    }
    if (act === "delete-driver") {
      const driver = state.drivers.find((d) => d.id === button.dataset.id);
      if (driver) return deleteDriver(driver);
    }
    if (act === "print") return window.print();
    if (act === "csv") {
      const driver = state.drivers.find((d) => d.id === button.dataset.id) || currentDriver();
      if (!driver) return;
      const blob = new Blob([lib.drivesToCsv(driver, state.drives)], { type: "text/csv" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "driving-log.csv";
      link.click();
      return;
    }
    if (act === "install") {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt = null;
      } else {
        alert("In the browser menu, choose Install app or Add to Home screen.");
      }
      return;
    }
    if (act === "logout") {
      stopWatch();
      await releaseWake();
      try {
        await api("logout", {});
      } catch {
        /* still clear this phone */
      }
      await clearLocal();
      render();
    }
  } catch (err) {
    showFormError(err.message || "Something went wrong");
  }
});

document.body.addEventListener("submit", async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  try {
    if (form.id === "login-form") {
      await api("login", { passcode: new FormData(form).get("passcode") });
      state.auth = true;
      await kvSet("auth", true);
      await kvSet("since", "");
      render();
      await syncNow();
      return;
    }
    if (form.id === "passcode-form") {
      const data = new FormData(form);
      await api("passcode", { current: data.get("current"), next: data.get("next") });
      form.reset();
      showFormError("");
      alert("Passcode changed. Other devices will need the new one.");
      return;
    }
    if (form.id === "driver-form") {
      const id = route().id;
      const existing = id && id !== "new" ? state.drivers.find((d) => d.id === id) : null;
      await saveDriver(form, existing);
      return;
    }
    if (form.id === "drive-form") {
      const { name, id } = route();
      const base = name === "review" ? state.draft : name === "edit" ? state.drives.find((d) => d.id === id) : null;
      const seed =
        base || {
          id: crypto.randomUUID(),
          driver_id: currentDriver().id,
          created_at: new Date().toISOString(),
          gps: 0,
          route: null,
          classification: "none",
          roads: lib.emptyRoads(),
        };
      await saveDrive(readDriveForm(form, seed));
    }
  } catch (err) {
    showFormError(err.message || "Couldn't save");
  }
});

window.addEventListener("hashchange", render);
window.addEventListener("online", syncNow);
window.addEventListener("offline", () => {
  state.syncLabel = "Offline. Drives stay on this phone.";
  paintStatus();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushActive();
  if (document.visibilityState === "visible" && state.active) {
    acquireWake();
    if (state.active.gpsEnabled) startGps();
    updateLive();
  }
  if (document.visibilityState === "visible") syncNow();
});
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredPrompt = event;
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/driver-log/sw.js").catch(() => {});
}

loadLocal()
  .then(async () => {
    if (navigator.onLine) {
      try {
        await api("session");
        state.auth = true;
        await kvSet("auth", true);
      } catch {
        /* offline cache or signed out */
      }
    }
    if (state.active?.gpsEnabled) startGps();
    if (state.active) acquireWake();
    render();
    if (state.auth) syncNow();
  })
  .catch((err) => {
    app.textContent = err.message || "Couldn't open the log.";
  });
