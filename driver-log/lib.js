/**
 * Shared driving-log math for the browser and the Pages Function.
 *
 * Iowa rules encoded here (verified December 2026):
 * - Iowa Code §321.180B: intermediate license needs 20 supervised street/highway
 *   hours including 2 after sunset and before sunrise, a permit held 12 months,
 *   and a clean record for 6 months. A full license at 17 needs 10 more
 *   supervised hours on the intermediate license including 2 at night, the
 *   intermediate held 12 months, and a clean record for 12 months.
 * - Iowa Code §321.178A: parent-taught driver education is a separate 30 hours
 *   including 3 at night. Twenty of those thirty may satisfy the §321.180B(2)
 *   intermediate-hour affidavit.
 * - Night means after sunset and before sunrise, not twilight.
 *
 * Sunrise and sunset use the SunCalc formulas by Vladimir Agafonkin (BSD-2-Clause):
 * https://github.com/mourner/suncalc — sun calculations from
 * http://aa.quae.nl/en/reken/zonpositie.html
 */

export const BOONE = { lat: 42.0601, lng: -93.8802, label: "Boone, Iowa" };

export const ROAD_TYPES = ["residential", "city", "rural", "highway", "gravel"];

export const ROAD_LABELS = {
  residential: "Residential",
  city: "City",
  rural: "Rural",
  highway: "Highway",
  gravel: "Gravel",
};

export const SKILLS = [
  ["start-stop", "Starting, stopping, and smooth turns"],
  ["backing", "Backing up"],
  ["parking", "Parking (angle, perpendicular, parallel)"],
  ["quiet", "Quiet street driving"],
  ["position", "Vehicle position and following distance"],
  ["hazards", "Looking ahead and spotting hazards"],
  ["turns", "Turning the car around"],
  ["rural", "Rural and gravel roads"],
  ["city", "City driving"],
  ["multilane", "Multi-lane roads"],
  ["interstate", "Interstate driving"],
  ["roundabout", "Roundabouts"],
  ["share", "Sharing the road"],
  ["night", "Night driving"],
];

export const WEATHER = [
  ["clear", "Clear"],
  ["cloudy", "Cloudy"],
  ["rain", "Rain"],
  ["snow", "Snow"],
  ["fog", "Fog"],
  ["wind", "Wind"],
  ["ice", "Ice"],
];

export const TRAFFIC = [
  ["light", "Light"],
  ["moderate", "Moderate"],
  ["heavy", "Heavy"],
];

export const ROLES = [
  ["parent", "Parent"],
  ["guardian", "Guardian"],
  ["custodian", "Custodian"],
  ["family21", "Immediate family, 21 or older"],
  ["instructor", "Driver education instructor"],
  ["certified", "Person certified by the Iowa DOT"],
  ["adult25", "Adult 25 or older, with written permission"],
];

export const STAGES = [
  ["permit", "Instruction permit"],
  ["school", "School license"],
  ["intermediate", "Intermediate license"],
  ["full", "Full license"],
];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const M_PER_DEG_LAT = 111195;

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
  });
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  if (h > 0) return `${h}:${pad(m)}:${pad(sec)}`;
  return `${m}:${pad(sec)}`;
}

export function formatHours(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function formatMiles(miles) {
  if (miles == null || !Number.isFinite(Number(miles))) return "";
  return `${(Math.round(Number(miles) * 10) / 10).toFixed(1)} mi`;
}

export function roundMiles(miles) {
  if (!Number.isFinite(miles)) return 0;
  return Math.round(miles * 1000) / 1000;
}

export function labelOf(list, id) {
  const row = list.find((item) => item[0] === id);
  return row ? row[1] : "";
}

export function emptyRoads() {
  return {
    residential: { miles: 0, seconds: 0 },
    city: { miles: 0, seconds: 0 },
    rural: { miles: 0, seconds: 0 },
    highway: { miles: 0, seconds: 0 },
    gravel: { miles: 0, seconds: 0 },
  };
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function pointToSegmentMeters(lat, lng, a, b) {
  const lat0 = (lat * Math.PI) / 180;
  const mLng = M_PER_DEG_LAT * Math.cos(lat0);
  const x = (lng - a[1]) * mLng;
  const y = (lat - a[0]) * M_PER_DEG_LAT;
  const bx = (b[1] - a[1]) * mLng;
  const by = (b[0] - a[0]) * M_PER_DEG_LAT;
  const len2 = bx * bx + by * by;
  let t = len2 === 0 ? 0 : (x * bx + y * by) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - t * bx, y - t * by);
}

/** Keep points that are not GPS spikes. Each point is [lat, lng, tMs, accM?]. */
export function cleanTrack(points) {
  const sorted = (points || [])
    .filter(
      (p) =>
        Array.isArray(p) &&
        Number.isFinite(p[0]) &&
        Number.isFinite(p[1]) &&
        Number.isFinite(p[2]) &&
        Math.abs(p[0]) <= 90 &&
        Math.abs(p[1]) <= 180,
    )
    .sort((a, b) => a[2] - b[2]);
  const kept = [];
  for (const p of sorted) {
    const acc = Number.isFinite(p[3]) ? p[3] : 30;
    if (acc > 100) continue;
    const prev = kept[kept.length - 1];
    if (!prev) {
      kept.push(p);
      continue;
    }
    const dt = (p[2] - prev[2]) / 1000;
    if (dt <= 0) continue;
    const meters = haversineMeters(prev[0], prev[1], p[0], p[1]);
    if (dt <= 120) {
      const mph = meters / 1609.344 / (dt / 3600);
      if (mph > 100) continue;
    }
    kept.push(p);
  }
  return kept;
}

export function trackMiles(points) {
  const kept = cleanTrack(points);
  let meters = 0;
  for (let i = 1; i < kept.length; i++) {
    const a = kept[i - 1];
    const b = kept[i];
    const dt = (b[2] - a[2]) / 1000;
    if (dt <= 0) continue;
    const step = haversineMeters(a[0], a[1], b[0], b[1]);
    if (step < 8) continue;
    const mph = step / 1609.344 / (dt / 3600);
    if (mph > 100) continue;
    meters += step;
  }
  return meters / 1609.344;
}

export function simplifyRoute(points, epsilonMeters = 15, maxPoints = 1200) {
  let pts = cleanTrack(points);
  if (pts.length > 800) {
    const step = Math.ceil(pts.length / 800);
    const strided = [];
    for (let i = 0; i < pts.length; i += step) strided.push(pts[i]);
    const last = pts[pts.length - 1];
    if (strided[strided.length - 1] !== last) strided.push(last);
    pts = strided;
  }
  if (pts.length <= 2) return pts;
  const simplified = douglasPeucker(pts, epsilonMeters);
  if (simplified.length <= maxPoints) return simplified;
  const step = Math.ceil(simplified.length / maxPoints);
  const out = [];
  for (let i = 0; i < simplified.length; i += step) out.push(simplified[i]);
  const last = simplified[simplified.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

function douglasPeucker(points, epsilon) {
  if (points.length <= 2) return points.slice();
  let maxD = 0;
  let idx = 0;
  const a = points[0];
  const b = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegmentMeters(points[i][0], points[i][1], a, b);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD > epsilon) {
    const left = douglasPeucker(points.slice(0, idx + 1), epsilon);
    const right = douglasPeucker(points.slice(idx), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [a, b];
}

export function sampleForMatch(points, max = 24) {
  const pts = cleanTrack(points);
  if (pts.length <= max) return pts;
  const out = [];
  const step = (pts.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(pts[Math.round(i * step)]);
  return out;
}

export function overpassQuery(samples) {
  const lines = samples.map(
    (p) => `way(around:55,${Number(p[0]).toFixed(5)},${Number(p[1]).toFixed(5)})["highway"];`,
  );
  return `[out:json][timeout:15];(\n${lines.join("\n")}\n);\nout tags geom;`;
}

export function waysFromOverpass(json) {
  const elements = Array.isArray(json?.elements) ? json.elements : [];
  const ways = [];
  for (const el of elements) {
    if (el.type !== "way" || !el.tags?.highway || !Array.isArray(el.geometry)) continue;
    const coords = [];
    for (const g of el.geometry) {
      if (Number.isFinite(g.lat) && Number.isFinite(g.lon)) coords.push([g.lat, g.lon]);
    }
    if (coords.length >= 2) {
      ways.push({
        tags: { highway: String(el.tags.highway), surface: String(el.tags.surface || "") },
        coords,
      });
    }
  }
  return ways;
}

/**
 * Speed fallback, in mph, used when the map is unavailable.
 * Chosen around Iowa limits: residential 25, city streets about 25–35,
 * rural two-lanes 55, interstate 65–70. Gravel cannot be seen from speed.
 */
export function speedClass(mph) {
  if (mph >= 60) return "highway";
  if (mph >= 40) return "rural";
  if (mph >= 25) return "city";
  return "residential";
}

const UNPAVED = new Set([
  "unpaved",
  "gravel",
  "fine_gravel",
  "pebblestone",
  "dirt",
  "ground",
  "earth",
  "mud",
  "sand",
  "grass",
  "compacted",
]);

/** Valhalla road_class values follow OpenStreetMap highway tags. Speed is mph. */
export function valhallaClass(roadClass, surface, mph) {
  const hw = String(roadClass || "");
  const surfaceName = String(surface || "").toLowerCase();
  const unpaved = ["gravel", "dirt", "unpaved", "path", "ground", "compacted"].some((name) =>
    surfaceName.includes(name),
  );
  if (unpaved && hw !== "motorway" && hw !== "trunk") return "gravel";
  if (hw === "motorway" || hw === "trunk") return "highway";
  if (hw === "primary") return mph >= 55 ? "highway" : "city";
  if (hw === "secondary" || hw === "tertiary") return mph >= 45 ? "rural" : "city";
  if (hw === "residential" || hw === "service_other" || hw === "service") return "residential";
  if (hw === "unclassified") return "rural";
  return speedClass(mph || 0);
}

/**
 * Turn a Valhalla trace_attributes payload into road totals.
 * Edge shape indexes point into Valhalla's matched geometry, not the GPS
 * samples, so time is split by each edge's length and typical speed.
 */
export function roadsFromValhalla(payload) {
  const edges = Array.isArray(payload?.edges) ? payload.edges : [];
  if (!edges.length) return null;
  const parts = [];
  let weight = 0;
  for (const edge of edges) {
    const km = Number(edge.length) || 0;
    if (km <= 0) continue;
    const kph = Number(edge.speed) > 0 ? Number(edge.speed) : 40;
    const hours = km / kph;
    const mph = kph / 1.609344;
    parts.push({ type: valhallaClass(edge.road_class, edge.surface, mph), km, hours });
    weight += hours;
  }
  if (!parts.length || weight <= 0) return null;
  const roads = emptyRoads();
  for (const part of parts) {
    roads[part.type].miles += part.km / 1.609344;
    roads[part.type].seconds += part.hours / weight;
  }
  for (const type of ROAD_TYPES) roads[type].miles = roundMiles(roads[type].miles);
  const matchedMiles = roundMiles(ROAD_TYPES.reduce((sum, type) => sum + roads[type].miles, 0));
  return { roads, matchedMiles, weight };
}

export function applyValhalla(points, startMs, endMs, payload) {
  const matched = roadsFromValhalla(payload);
  if (!matched) return null;
  const gpsMiles = trackMiles(points);
  if (gpsMiles > 0.4 && matched.matchedMiles < gpsMiles * 0.35) return null;
  const driveSeconds = Math.max(0, (endMs - startMs) / 1000);
  const roads = emptyRoads();
  for (const type of ROAD_TYPES) {
    roads[type].miles = matched.roads[type].miles;
    roads[type].seconds = matched.roads[type].seconds * driveSeconds;
  }
  return { roads, classification: "osm" };
}

export function osmClass(tags, mph) {
  if (!tags?.highway) return null;
  const hw = tags.highway;
  const surface = String(tags.surface || "").toLowerCase();
  const unpaved = UNPAVED.has(surface);
  if (hw === "track") return "gravel";
  if (
    unpaved &&
    hw !== "motorway" &&
    hw !== "motorway_link" &&
    hw !== "trunk" &&
    hw !== "trunk_link"
  ) {
    return "gravel";
  }
  if (hw === "motorway" || hw === "motorway_link" || hw === "trunk" || hw === "trunk_link") {
    return "highway";
  }
  if (hw === "primary" || hw === "primary_link") return mph >= 55 ? "highway" : "city";
  if (
    hw === "secondary" ||
    hw === "secondary_link" ||
    hw === "tertiary" ||
    hw === "tertiary_link"
  ) {
    return mph >= 45 ? "rural" : "city";
  }
  if (hw === "residential" || hw === "living_street" || hw === "service") return "residential";
  if (hw === "unclassified") return "rural";
  return null;
}

function nearestWay(ways, lat, lng) {
  let best = null;
  let bestD = 46;
  for (const way of ways) {
    const coords = way.coords;
    for (let i = 1; i < coords.length; i++) {
      const d = pointToSegmentMeters(lat, lng, coords[i - 1], coords[i]);
      if (d < bestD) {
        bestD = d;
        best = way;
        if (d < 8) return { tags: way.tags, dist: d };
      }
    }
  }
  return best ? { tags: best.tags, dist: bestD } : null;
}

/**
 * Split a route into road-type totals.
 * `ways === null` means the map was not consulted (speed only).
 * `ways` as an array means OpenStreetMap was consulted.
 */
export function classifyRoute(points, startMs, endMs, ways) {
  const roads = emptyRoads();
  const kept = cleanTrack(points);
  const consulted = Array.isArray(ways);
  if (kept.length < 2 || !(endMs > startMs)) {
    return { roads, classification: consulted ? "osm" : "none", miles: 0 };
  }
  let lastMoving = "residential";
  for (let i = 1; i < kept.length; i++) {
    const a = kept[i - 1];
    const b = kept[i];
    const dt = (b[2] - a[2]) / 1000;
    if (dt <= 0) continue;
    const meters = haversineMeters(a[0], a[1], b[0], b[1]);
    const mph = dt > 0 ? meters / 1609.344 / (dt / 3600) : 0;
    const glitch = mph > 100;
    let type = mph < 4 ? lastMoving : speedClass(mph);
    if (mph >= 4 && !glitch) lastMoving = type;
    if (consulted && !glitch) {
      const midLat = (a[0] + b[0]) / 2;
      const midLng = (a[1] + b[1]) / 2;
      const hit = nearestWay(ways, midLat, midLng);
      const mapped = hit ? osmClass(hit.tags, mph) : null;
      if (mapped) type = mapped;
    }
    const addMiles = !glitch && meters >= 8 ? meters / 1609.344 : 0;
    const addSeconds = glitch ? Math.min(dt, 30) : dt;
    roads[type].miles += addMiles;
    roads[type].seconds += addSeconds;
  }
  let classified = 0;
  for (const type of ROAD_TYPES) classified += roads[type].seconds;
  const driveSeconds = (endMs - startMs) / 1000;
  if (classified > 0 && driveSeconds > 0 && Math.abs(classified - driveSeconds) > 1) {
    const scale = driveSeconds / classified;
    for (const type of ROAD_TYPES) roads[type].seconds *= scale;
  } else if (classified === 0 && driveSeconds > 0) {
    roads.residential.seconds = driveSeconds;
  }
  for (const type of ROAD_TYPES) {
    roads[type].miles = roundMiles(roads[type].miles);
    roads[type].seconds = Math.max(0, roads[type].seconds);
  }
  return {
    roads,
    classification: consulted ? "osm" : "speed",
    miles: roundMiles(trackMiles(kept)),
  };
}

export function displayRoads(drive) {
  const seconds = (Number(drive.day_seconds) || 0) + (Number(drive.night_seconds) || 0);
  const miles = Number(drive.miles) || 0;
  if (drive.road_override && ROAD_TYPES.includes(drive.road_override)) {
    const roads = emptyRoads();
    roads[drive.road_override] = { miles: roundMiles(miles), seconds };
    return roads;
  }
  const roads = emptyRoads();
  const src = drive.roads || {};
  for (const type of ROAD_TYPES) {
    const row = src[type] || {};
    roads[type] = {
      miles: roundMiles(Number(row.miles) || 0),
      seconds: Math.max(0, Number(row.seconds) || 0),
    };
  }
  return roads;
}

export function roadSummary(roads) {
  const parts = [];
  for (const type of ROAD_TYPES) {
    const row = roads[type];
    if (!row || (row.seconds < 30 && row.miles < 0.05)) continue;
    parts.push(`${ROAD_LABELS[type]} ${formatHours(row.seconds)} · ${formatMiles(row.miles)}`);
  }
  return parts.join("; ");
}

export function addRoads(target, extra) {
  for (const type of ROAD_TYPES) {
    target[type].miles = roundMiles(target[type].miles + (extra[type]?.miles || 0));
    target[type].seconds += extra[type]?.seconds || 0;
  }
  return target;
}

/* ---- sunrise / sunset (SunCalc, BSD-2-Clause) ---- */

const PI = Math.PI;
const sin = Math.sin;
const cos = Math.cos;
const rad = PI / 180;
const dayMs = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;
const e = rad * 23.4397;
const J0 = 0.0009;

function toJulian(date) {
  return date.valueOf() / dayMs - 0.5 + J1970;
}
function fromJulian(j) {
  return (j + 0.5 - J1970) * dayMs;
}
function toDays(date) {
  return toJulian(date) - J2000;
}
function rightAscension(l, b) {
  return Math.atan2(sin(l) * cos(e) - Math.tan(b) * sin(e), cos(l));
}
function declination(l, b) {
  return Math.asin(sin(b) * cos(e) + cos(b) * sin(e) * sin(l));
}
function solarMeanAnomaly(d) {
  return rad * (357.5291 + 0.98560028 * d);
}
function eclipticLongitude(M) {
  const C = rad * (1.9148 * sin(M) + 0.02 * sin(2 * M) + 0.0003 * sin(3 * M));
  const P = rad * 102.9372;
  return M + C + P + PI;
}
function julianCycle(d, lw) {
  return Math.round(d - J0 - lw / (2 * PI));
}
function approxTransit(Ht, lw, n) {
  return J0 + (Ht + lw) / (2 * PI) + n;
}
function solarTransitJ(ds, M, L) {
  return J2000 + ds + 0.0053 * sin(M) - 0.0069 * sin(2 * L);
}
function hourAngle(h, phi, dec) {
  return Math.acos((sin(h) - sin(phi) * sin(dec)) / (cos(phi) * cos(dec)));
}

/** Sunrise and sunset instants (ms) for the solar day containing `date`. */
export function sunTimes(date, lat, lng) {
  const lw = rad * -lng;
  const phi = rad * lat;
  const d = toDays(date);
  const n = julianCycle(d, lw);
  const ds = approxTransit(0, lw, n);
  const M = solarMeanAnomaly(ds);
  const L = eclipticLongitude(M);
  const dec = declination(L, 0);
  const Jnoon = solarTransitJ(ds, M, L);
  const h0 = -0.833 * rad;
  const w = hourAngle(h0, phi, dec);
  if (!Number.isFinite(w)) return { sunrise: null, sunset: null };
  const a = approxTransit(w, lw, n);
  const Jset = solarTransitJ(a, M, L);
  const Jrise = Jnoon - (Jset - Jnoon);
  return { sunrise: fromJulian(Jrise), sunset: fromJulian(Jset) };
}

export function splitDayNight(startMs, endMs, lat, lng) {
  const total = (endMs - startMs) / 1000;
  if (!(total > 0) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { daySeconds: Math.max(0, total || 0), nightSeconds: 0 };
  }
  const events = [];
  for (let t = startMs - 36 * 3600e3; t <= endMs + 36 * 3600e3; t += 12 * 3600e3) {
    const times = sunTimes(new Date(t), lat, lng);
    if (Number.isFinite(times.sunrise)) events.push({ t: times.sunrise, kind: "rise" });
    if (Number.isFinite(times.sunset)) events.push({ t: times.sunset, kind: "set" });
  }
  events.sort((a, b) => a.t - b.t);
  const uniq = [];
  for (const ev of events) {
    const prev = uniq[uniq.length - 1];
    if (prev && prev.kind === ev.kind && Math.abs(prev.t - ev.t) < 60e3) continue;
    uniq.push(ev);
  }
  let isNight = false;
  for (let i = uniq.length - 1; i >= 0; i--) {
    if (uniq[i].t <= startMs) {
      isNight = uniq[i].kind === "set";
      break;
    }
  }
  let night = 0;
  let cursor = startMs;
  for (const ev of uniq) {
    if (ev.t <= startMs) continue;
    if (ev.t >= endMs) break;
    if (isNight) night += (ev.t - cursor) / 1000;
    cursor = ev.t;
    isNight = ev.kind === "set";
  }
  if (isNight) night += (endMs - cursor) / 1000;
  night = Math.max(0, Math.min(total, night));
  return { daySeconds: total - night, nightSeconds: night };
}

/* ---- calendar, in America/Chicago ---- */

export function chicagoParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: pick("year"), month: pick("month"), day: pick("day") };
}

export function chicagoToday(now = new Date()) {
  const p = chicagoParts(now);
  return Date.UTC(p.year, p.month - 1, p.day);
}

export function parseDateOnly(value) {
  if (!DATE_RE.test(value || "")) return null;
  const [y, m, d] = value.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, m - 1, d);
}

export function formatDateOnly(ms) {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

export function addMonthsUTC(ms, months) {
  const d = new Date(ms);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}

function calendarSpan(fromMs, toMs) {
  let y1 = new Date(fromMs).getUTCFullYear();
  let m1 = new Date(fromMs).getUTCMonth();
  let d1 = new Date(fromMs).getUTCDate();
  const y2 = new Date(toMs).getUTCFullYear();
  const m2 = new Date(toMs).getUTCMonth();
  const d2 = new Date(toMs).getUTCDate();
  let months = (y2 - y1) * 12 + (m2 - m1);
  let days = d2 - d1;
  if (days < 0) {
    months -= 1;
    const prevLast = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
    days += prevLast;
  }
  if (months < 0) return { months: 0, days: 0 };
  return { months, days };
}

function dateCheck(startMs, monthsNeeded, today, label, missing) {
  if (!Number.isFinite(startMs)) {
    return { label, done: false, detail: missing };
  }
  const due = addMonthsUTC(startMs, monthsNeeded);
  const span = calendarSpan(startMs, today);
  const detail = `${span.months} mo ${span.days} d of ${monthsNeeded} months · ${
    today >= due ? "met" : `eligible ${formatDateOnly(due)}`
  }`;
  return { label, done: today >= due, detail };
}

function ageCheck(birthMs, years, today, label) {
  if (!Number.isFinite(birthMs)) {
    return { label, done: false, detail: "Add a birth date" };
  }
  const whole = Math.floor(years);
  const extraMonths = Math.round((years - whole) * 12);
  const due = addMonthsUTC(birthMs, whole * 12 + extraMonths);
  return {
    label,
    done: today >= due,
    detail: today >= due ? "Met" : `Eligible ${formatDateOnly(due)}`,
  };
}

function hourBar(seconds, needHours) {
  const needSeconds = needHours * 3600;
  return {
    seconds,
    needSeconds,
    done: seconds >= needSeconds - 0.5,
    pct: needSeconds === 0 ? 0 : Math.max(0, Math.min(100, (seconds / needSeconds) * 100)),
  };
}

export function sumDrives(drives) {
  let day = 0;
  let night = 0;
  let miles = 0;
  const roads = emptyRoads();
  for (const drive of drives) {
    if (drive.deleted_at) continue;
    day += Number(drive.day_seconds) || 0;
    night += Number(drive.night_seconds) || 0;
    miles += Number(drive.miles) || 0;
    addRoads(roads, displayRoads(drive));
  }
  return { day, night, seconds: day + night, miles: roundMiles(miles), roads };
}

export function iowaProgress(driver, drives, now = new Date()) {
  const today = chicagoToday(now);
  const mine = (drives || []).filter((d) => d.driver_id === driver.id && !d.deleted_at);
  const pre = mine.filter((d) => d.license_stage === "permit" || d.license_stage === "school");
  const mid = mine.filter((d) => d.license_stage === "intermediate");
  const preSum = sumDrives(pre);
  const midSum = sumDrives(mid);
  const allSum = sumDrives(mine);
  const birth = parseDateOnly(driver.birth_date);
  const permit = parseDateOnly(driver.permit_date);
  const intermediate = parseDateOnly(driver.intermediate_date);
  const clean = parseDateOnly(driver.clean_since);

  const intermediateMilestone = {
    id: "intermediate",
    title: "Intermediate license",
    statute: "Iowa Code §321.180B(2)",
    hours: hourBar(preSum.seconds, 20),
    night: hourBar(preSum.night, 2),
    miles: preSum.miles,
    roads: preSum.roads,
    checks: [
      ageCheck(birth, 16, today, "Age 16"),
      {
        label: "Iowa-approved driver education",
        done: !!driver.driver_ed || !!driver.parent_taught,
        detail: driver.parent_taught
          ? "Parent-taught course selected"
          : driver.driver_ed
            ? "Marked complete"
            : "Not marked complete",
      },
      dateCheck(permit, 12, today, "Instruction permit held 12 months", "Add the permit issue date"),
      {
        label: "20 supervised hours on the permit or school license",
        done: preSum.seconds >= 20 * 3600 - 0.5,
        detail: `${formatHours(preSum.seconds)} of 20h`,
      },
      {
        label: "2 of those hours after sunset and before sunrise",
        done: preSum.night >= 2 * 3600 - 0.5,
        detail: `${formatHours(preSum.night)} of 2h`,
      },
      dateCheck(clean, 6, today, "Clean record for 6 months", "Set the clean-record start date"),
    ],
  };

  const fullMilestone = {
    id: "full",
    title: "Full license",
    statute: "Iowa Code §321.180B(4)",
    hours: hourBar(midSum.seconds, 10),
    night: hourBar(midSum.night, 2),
    miles: midSum.miles,
    roads: midSum.roads,
    checks: [
      ageCheck(birth, 17, today, "Age 17"),
      dateCheck(
        intermediate,
        12,
        today,
        "Intermediate license held 12 months",
        "Add the intermediate issue date",
      ),
      {
        label: "10 supervised hours while holding the intermediate license",
        done: midSum.seconds >= 10 * 3600 - 0.5,
        detail: `${formatHours(midSum.seconds)} of 10h`,
      },
      {
        label: "2 of those hours after sunset and before sunrise",
        done: midSum.night >= 2 * 3600 - 0.5,
        detail: `${formatHours(midSum.night)} of 2h`,
      },
      dateCheck(clean, 12, today, "Clean record for 12 months", "Set the clean-record start date"),
    ],
  };

  const school = {
    id: "school",
    title: "School license (optional)",
    statute: "Special minor's restricted license",
    hours: null,
    night: null,
    checks: [
      ageCheck(birth, 14.5, today, "Age 14 years 6 months"),
      {
        label: "Iowa-approved driver education",
        done: !!driver.driver_ed || !!driver.parent_taught,
        detail: driver.driver_ed || driver.parent_taught ? "Marked complete" : "Not marked complete",
      },
      dateCheck(
        permit,
        6,
        today,
        "Instruction permit and clean record for 6 months",
        "Add the permit issue date",
      ),
    ],
  };

  const parentTaught = driver.parent_taught
    ? {
        id: "parent",
        title: "Parent-taught driver education",
        statute: "Iowa Code §321.178A",
        hours: hourBar(preSum.seconds, 30),
        night: hourBar(preSum.night, 3),
        miles: preSum.miles,
        roads: preSum.roads,
        checks: [
          {
            label: "30 hours of street or highway driving with the teaching parent",
            done: preSum.seconds >= 30 * 3600 - 0.5,
            detail: `${formatHours(preSum.seconds)} of 30h`,
          },
          {
            label: "3 of those hours after sunset and before sunrise",
            done: preSum.night >= 3 * 3600 - 0.5,
            detail: `${formatHours(preSum.night)} of 3h`,
          },
        ],
      }
    : null;

  let focus = "intermediate";
  if (driver.stage === "intermediate" || driver.stage === "full") focus = "full";

  return {
    focus,
    intermediate: intermediateMilestone,
    full: fullMilestone,
    school,
    parentTaught,
    all: allSum,
    adult:
      Number.isFinite(birth) && today >= addMonthsUTC(birth, 18 * 12)
        ? "At 18, Iowa allows a full license without this supervised-hour affidavit."
        : "",
  };
}

/* ---- sanitize + prepare ---- */

function bad(message) {
  const err = new Error(message);
  err.status = 400;
  throw err;
}

export function requireUuid(value, label) {
  const id = String(value || "");
  if (!UUID_RE.test(id)) bad(`${label} is not a valid id`);
  return id.toLowerCase();
}

function clip(value, max, label) {
  const s = String(value ?? "");
  if (s.length > max) bad(`${label} is too long`);
  return s.trim();
}

function optDate(value, label) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  if (!parseDateOnly(s)) bad(`${label} must be YYYY-MM-DD`);
  return s;
}

function optIso(value) {
  if (!value) return "";
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) bad("A timestamp is not valid");
  return new Date(ms).toISOString();
}

export function sanitizeDriver(raw) {
  const id = requireUuid(raw.id, "Driver id");
  const now = new Date().toISOString();
  if (raw.deleted_at) {
    return {
      id,
      name: "",
      birth_date: "",
      permit_date: "",
      intermediate_date: "",
      school_license_date: "",
      stage: "permit",
      driver_ed: 0,
      parent_taught: 0,
      clean_since: "",
      created_at: optIso(raw.created_at) || now,
      updated_at: optIso(raw.updated_at) || now,
      deleted_at: optIso(raw.deleted_at),
    };
  }
  const stage = String(raw.stage || "permit");
  if (!STAGES.some((s) => s[0] === stage)) bad("Unknown license stage");
  const name = clip(raw.name, 80, "Name");
  if (!name) bad("A driver needs a name");
  return {
    id,
    name,
    birth_date: optDate(raw.birth_date, "Birth date"),
    permit_date: optDate(raw.permit_date, "Permit date"),
    intermediate_date: optDate(raw.intermediate_date, "Intermediate date"),
    school_license_date: optDate(raw.school_license_date, "School license date"),
    stage,
    driver_ed: raw.driver_ed ? 1 : 0,
    parent_taught: raw.parent_taught ? 1 : 0,
    clean_since: optDate(raw.clean_since, "Clean-record date"),
    created_at: optIso(raw.created_at) || now,
    updated_at: optIso(raw.updated_at) || now,
    deleted_at: "",
  };
}

function finiteOrNull(value, label, min, max) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) bad(`${label} is out of range`);
  return n;
}

export function sanitizeDrive(raw) {
  const id = requireUuid(raw.id, "Drive id");
  const driver_id = requireUuid(raw.driver_id, "Driver id");
  const now = new Date().toISOString();
  if (raw.deleted_at) {
    const deleted = optIso(raw.deleted_at);
    return {
      id,
      driver_id,
      license_stage: "permit",
      started_at: deleted,
      ended_at: deleted,
      day_seconds: 0,
      night_seconds: 0,
      night_mode: "auto",
      supervisor: "",
      supervisor_role: "",
      weather: "",
      traffic: "",
      skills: [],
      notes: "",
      odometer_start: null,
      odometer_end: null,
      miles: null,
      miles_source: "",
      gps: 0,
      route: null,
      lat: null,
      lng: null,
      road_override: "",
      roads: emptyRoads(),
      classification: "none",
      created_at: optIso(raw.created_at) || deleted,
      updated_at: optIso(raw.updated_at) || deleted,
      deleted_at: deleted,
    };
  }
  const stage = String(raw.license_stage || "permit");
  if (!STAGES.some((s) => s[0] === stage)) bad("Unknown license stage");
  const started_at = optIso(raw.started_at);
  const ended_at = optIso(raw.ended_at);
  if (!started_at || !ended_at) bad("A drive needs a start and an end");
  const duration = (Date.parse(ended_at) - Date.parse(started_at)) / 1000;
  if (duration <= 0) bad("The drive end must be after the start");
  if (duration > 16 * 3600) bad("A single drive can't be longer than 16 hours");
  const night_mode = ["auto", "day", "night"].includes(raw.night_mode) ? raw.night_mode : "auto";
  const role = String(raw.supervisor_role || "");
  if (role && !ROLES.some((r) => r[0] === role)) bad("Unknown supervisor role");
  const weather = String(raw.weather || "");
  if (weather && !WEATHER.some((w) => w[0] === weather)) bad("Unknown weather");
  const traffic = String(raw.traffic || "");
  if (traffic && !TRAFFIC.some((w) => w[0] === traffic)) bad("Unknown traffic");
  const skillsIn = Array.isArray(raw.skills) ? raw.skills : [];
  if (skillsIn.length > 30) bad("Too many skills");
  const skills = skillsIn.map((s) => clip(s, 60, "Skill")).filter(Boolean);
  let route = null;
  if (Array.isArray(raw.route) && raw.route.length) {
    if (raw.route.length > 4000) bad("That route has too many points");
    route = raw.route.map((p) => {
      if (!Array.isArray(p) || p.length < 3) bad("A route point is malformed");
      const lat = Number(p[0]);
      const lng = Number(p[1]);
      const t = Number(p[2]);
      const acc = p.length > 3 && p[3] != null && p[3] !== "" ? Number(p[3]) : null;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(t)) bad("A route point is malformed");
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) bad("A route point is off the map");
      return acc == null || !Number.isFinite(acc) ? [lat, lng, t] : [lat, lng, t, acc];
    });
  }
  const road_override = String(raw.road_override || "");
  if (road_override && !ROAD_TYPES.includes(road_override)) bad("Unknown road type");
  const miles_source = ["", "gps", "odometer", "manual"].includes(raw.miles_source)
    ? raw.miles_source
    : "";
  const classification = ["none", "speed", "osm", "manual"].includes(raw.classification)
    ? raw.classification
    : "none";
  return {
    id,
    driver_id,
    license_stage: stage,
    started_at,
    ended_at,
    day_seconds: Math.max(0, Math.round(Number(raw.day_seconds) || 0)),
    night_seconds: Math.max(0, Math.round(Number(raw.night_seconds) || 0)),
    night_mode,
    supervisor: clip(raw.supervisor, 80, "Supervisor"),
    supervisor_role: role,
    weather,
    traffic,
    skills,
    notes: clip(raw.notes, 4000, "Notes"),
    odometer_start: finiteOrNull(raw.odometer_start, "Odometer", 0, 2000000),
    odometer_end: finiteOrNull(raw.odometer_end, "Odometer", 0, 2000000),
    miles: finiteOrNull(raw.miles, "Miles", 0, 2000),
    miles_source,
    gps: raw.gps ? 1 : 0,
    route,
    lat: finiteOrNull(raw.lat, "Latitude", -90, 90),
    lng: finiteOrNull(raw.lng, "Longitude", -180, 180),
    road_override,
    roads: normalizeRoads(raw.roads),
    classification,
    created_at: optIso(raw.created_at) || now,
    updated_at: optIso(raw.updated_at) || now,
    deleted_at: "",
  };
}

function normalizeRoads(raw) {
  const roads = emptyRoads();
  if (!raw || typeof raw !== "object") return roads;
  for (const type of ROAD_TYPES) {
    const row = raw[type] || {};
    roads[type] = {
      miles: roundMiles(Math.max(0, Number(row.miles) || 0)),
      seconds: Math.max(0, Number(row.seconds) || 0),
    };
  }
  return roads;
}

export function prepareDrive(raw) {
  const drive = sanitizeDrive(raw);
  if (drive.deleted_at) return drive;
  if (drive.route && drive.route.length >= 2) {
    const full = drive.route;
    const gpsMiles = roundMiles(trackMiles(full));
    if (drive.classification !== "osm") {
      const classified = classifyRoute(
        full,
        Date.parse(drive.started_at),
        Date.parse(drive.ended_at),
        null,
      );
      drive.roads = classified.roads;
      drive.classification = "speed";
    }
    const stored = simplifyRoute(full);
    const mid = stored[Math.floor(stored.length / 2)] || full[Math.floor(full.length / 2)];
    drive.route = stored;
    drive.lat = mid[0];
    drive.lng = mid[1];
    drive.gps = 1;
    if (drive.miles_source !== "manual" && drive.miles_source !== "odometer") {
      drive.miles = gpsMiles;
      drive.miles_source = "gps";
    }
  } else if (drive.road_override) {
    drive.classification = "manual";
  }
  const lat = Number.isFinite(drive.lat) ? drive.lat : BOONE.lat;
  const lng = Number.isFinite(drive.lng) ? drive.lng : BOONE.lng;
  const start = Date.parse(drive.started_at);
  const end = Date.parse(drive.ended_at);
  if (drive.night_mode === "day") {
    drive.day_seconds = Math.round((end - start) / 1000);
    drive.night_seconds = 0;
  } else if (drive.night_mode === "night") {
    drive.day_seconds = 0;
    drive.night_seconds = Math.round((end - start) / 1000);
  } else {
    const split = splitDayNight(start, end, lat, lng);
    drive.day_seconds = Math.round(split.daySeconds);
    drive.night_seconds = Math.round(split.nightSeconds);
    drive.night_mode = "auto";
  }
  if (
    drive.miles_source === "odometer" &&
    drive.odometer_start != null &&
    drive.odometer_end != null &&
    drive.odometer_end >= drive.odometer_start
  ) {
    drive.miles = roundMiles(drive.odometer_end - drive.odometer_start);
  }
  return drive;
}

export function mergeById(local, incoming) {
  const map = new Map((local || []).map((row) => [row.id, row]));
  for (const row of incoming || []) {
    const cur = map.get(row.id);
    if (!cur) {
      map.set(row.id, row);
      continue;
    }
    if (cur.dirty && String(cur.updated_at || "") > String(row.updated_at || "")) continue;
    map.set(row.id, { ...row, dirty: false });
  }
  return [...map.values()];
}

export function drivesToCsv(driver, drives) {
  const header = [
    "driver",
    "license_stage",
    "date",
    "start",
    "end",
    "total_hours",
    "day_hours",
    "night_hours",
    "night_mode",
    "miles",
    "miles_source",
    "supervisor",
    "supervisor_role",
    "weather",
    "traffic",
    "road_override",
    "classification",
    "residential_miles",
    "residential_minutes",
    "city_miles",
    "city_minutes",
    "rural_miles",
    "rural_minutes",
    "highway_miles",
    "highway_minutes",
    "gravel_miles",
    "gravel_minutes",
    "skills",
    "notes",
    "odometer_start",
    "odometer_end",
    "gps",
  ];
  const rows = [header];
  const list = (drives || [])
    .filter((d) => d.driver_id === driver.id && !d.deleted_at)
    .sort((a, b) => String(a.started_at).localeCompare(String(b.started_at)));
  for (const drive of list) {
    const roads = displayRoads(drive);
    const start = new Date(drive.started_at);
    const end = new Date(drive.ended_at);
    const cell = (type, field) =>
      field === "miles"
        ? String(Math.round(roads[type].miles * 1000) / 1000)
        : String(Math.round(roads[type].seconds / 60));
    rows.push([
      driver.name,
      drive.license_stage,
      chicagoDateString(start),
      drive.started_at,
      drive.ended_at,
      ((drive.day_seconds + drive.night_seconds) / 3600).toFixed(3),
      (drive.day_seconds / 3600).toFixed(3),
      (drive.night_seconds / 3600).toFixed(3),
      drive.night_mode,
      drive.miles == null ? "" : String(drive.miles),
      drive.miles_source || "",
      drive.supervisor || "",
      drive.supervisor_role || "",
      drive.weather || "",
      drive.traffic || "",
      drive.road_override || "",
      drive.classification || "",
      cell("residential", "miles"),
      cell("residential", "minutes"),
      cell("city", "miles"),
      cell("city", "minutes"),
      cell("rural", "miles"),
      cell("rural", "minutes"),
      cell("highway", "miles"),
      cell("highway", "minutes"),
      cell("gravel", "miles"),
      cell("gravel", "minutes"),
      (drive.skills || []).join("|"),
      drive.notes || "",
      drive.odometer_start ?? "",
      drive.odometer_end ?? "",
      drive.gps ? "yes" : "no",
    ]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

function chicagoDateString(date) {
  const p = chicagoParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

function csvCell(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function newId() {
  return crypto.randomUUID();
}
