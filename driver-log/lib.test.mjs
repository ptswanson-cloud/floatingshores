import test from "node:test";
import assert from "node:assert/strict";
import {
  BOONE,
  sunTimes,
  splitDayNight,
  haversineMeters,
  trackMiles,
  classifyRoute,
  osmClass,
  speedClass,
  valhallaClass,
  applyValhalla,
  displayRoads,
  iowaProgress,
  prepareDrive,
  mergeById,
  drivesToCsv,
  escapeHtml,
  newId,
} from "./lib.js";

const DEC12 = Date.UTC(2026, 11, 12, 18, 0, 0);

test("Boone sunset and sunrise on 12 Dec 2026 match published times", () => {
  const times = sunTimes(new Date(DEC12), BOONE.lat, BOONE.lng);
  const riseMin = (times.sunrise - Date.UTC(2026, 11, 12, 13, 35, 0)) / 60000;
  const setMin = (times.sunset - Date.UTC(2026, 11, 12, 22, 43, 0)) / 60000;
  assert.ok(Math.abs(riseMin) < 4, `sunrise off by ${riseMin} min`);
  assert.ok(Math.abs(setMin) < 4, `sunset off by ${setMin} min`);
});

test("a drive crossing sunset splits night from day", () => {
  const times = sunTimes(new Date(DEC12), BOONE.lat, BOONE.lng);
  const start = times.sunset - 43 * 60000;
  const end = times.sunset + 47 * 60000;
  const split = splitDayNight(start, end, BOONE.lat, BOONE.lng);
  assert.ok(Math.abs(split.nightSeconds - 47 * 60) < 90);
  assert.ok(Math.abs(split.daySeconds - 43 * 60) < 90);
  assert.ok(Math.abs(split.daySeconds + split.nightSeconds - 90 * 60) < 1);
});

test("daytime and nighttime drives are not mixed", () => {
  const times = sunTimes(new Date(DEC12), BOONE.lat, BOONE.lng);
  const day = splitDayNight(times.sunrise + 3600e3, times.sunrise + 7200e3, BOONE.lat, BOONE.lng);
  assert.equal(Math.round(day.nightSeconds), 0);
  const night = splitDayNight(times.sunset + 3600e3, times.sunset + 7200e3, BOONE.lat, BOONE.lng);
  assert.ok(night.nightSeconds > 3500);
  assert.ok(night.daySeconds < 60);
});

test("one degree of latitude is about 69 miles", () => {
  const meters = haversineMeters(42, -93, 43, -93);
  assert.ok(meters / 1609.344 > 68.5 && meters / 1609.344 < 69.5);
});

test("a simplified straight route still keeps its miles", () => {
  const t = Date.UTC(2026, 6, 1, 18, 0, 0);
  const points = Array.from({ length: 20 }, (_, i) => [42.06 + i * 0.0025, -93.88, t + i * 20000, 8]);
  const drive = prepareDrive({
    id: newId(),
    driver_id: newId(),
    license_stage: "permit",
    started_at: new Date(t).toISOString(),
    ended_at: new Date(t + 20 * 60000).toISOString(),
    night_mode: "auto",
    miles_source: "gps",
    gps: 1,
    route: points,
    created_at: new Date(t).toISOString(),
    updated_at: new Date(t).toISOString(),
  });
  assert.ok(drive.miles > 3 && drive.miles < 3.6, `miles ${drive.miles}`);
  assert.ok(drive.route.length < points.length);
  const roadMiles = Object.values(drive.roads).reduce((sum, row) => sum + row.miles, 0);
  assert.ok(roadMiles > 3);
});

test("GPS spikes do not inflate miles", () => {
  const t = Date.UTC(2026, 6, 1, 18, 0, 0);
  const points = [
    [42.06, -93.88, t, 10],
    [42.061, -93.88, t + 30000, 10],
    [43.06, -93.88, t + 40000, 10],
    [42.062, -93.88, t + 60000, 10],
  ];
  const miles = trackMiles(points);
  assert.ok(miles < 0.3, `miles ${miles}`);
});

test("speed classes follow the Iowa-oriented thresholds", () => {
  assert.equal(speedClass(70), "highway");
  assert.equal(speedClass(50), "rural");
  assert.equal(speedClass(30), "city");
  assert.equal(speedClass(15), "residential");
});

test("OSM tags override speed, including gravel and a slow interstate", () => {
  assert.equal(osmClass({ highway: "motorway" }, 12), "highway");
  assert.equal(osmClass({ highway: "residential" }, 40), "residential");
  assert.equal(osmClass({ highway: "unclassified", surface: "gravel" }, 45), "gravel");
  assert.equal(osmClass({ highway: "track" }, 20), "gravel");
  assert.equal(osmClass({ highway: "primary" }, 60), "highway");
  assert.equal(osmClass({ highway: "primary" }, 30), "city");
  assert.equal(osmClass({ highway: "secondary" }, 50), "rural");
  assert.equal(osmClass({ highway: "tertiary" }, 30), "city");
});

test("Valhalla road classes map onto the log categories", () => {
  assert.equal(valhallaClass("motorway", "paved_smooth", 20), "highway");
  assert.equal(valhallaClass("secondary", "paved_smooth", 30), "city");
  assert.equal(valhallaClass("secondary", "paved_smooth", 55), "rural");
  assert.equal(valhallaClass("residential", "paved", 25), "residential");
  assert.equal(valhallaClass("unclassified", "gravel", 40), "gravel");
});

test("a Valhalla trace replaces the speed split", () => {
  const t = Date.UTC(2026, 6, 1, 18, 0, 0);
  const points = [
    [42.06, -93.88, t, 8],
    [42.07, -93.88, t + 180000, 8],
    [42.08, -93.88, t + 360000, 8],
  ];
  const applied = applyValhalla(points, t, t + 360000, {
    edges: [
      { road_class: "residential", surface: "paved", speed: 30, length: 1.1, begin_shape_index: 0, end_shape_index: 1 },
      { road_class: "motorway", surface: "paved_smooth", speed: 100, length: 1.1, begin_shape_index: 1, end_shape_index: 2 },
    ],
  });
  assert.equal(applied.classification, "osm");
  assert.ok(applied.roads.residential.seconds > 60);
  assert.ok(applied.roads.highway.seconds > 60);
  assert.ok(applied.roads.highway.miles > 0.4);
});

test("map matching classifies a route segment", () => {
  const t = Date.UTC(2026, 6, 1, 18, 0, 0);
  const points = [
    [42.06, -93.88, t, 5],
    [42.07, -93.88, t + 120000, 5],
  ];
  const ways = [
    {
      tags: { highway: "motorway", surface: "asphalt" },
      coords: [
        [42.05, -93.88],
        [42.08, -93.88],
      ],
    },
  ];
  const matched = classifyRoute(points, t, t + 120000, ways);
  assert.equal(matched.classification, "osm");
  assert.ok(matched.roads.highway.miles > 0.5);
  assert.equal(matched.roads.residential.miles, 0);
  const speedOnly = classifyRoute(points, t, t + 120000, null);
  assert.equal(speedOnly.classification, "speed");
});

test("a manual road override replaces the auto mix", () => {
  const roads = displayRoads({
    day_seconds: 3600,
    night_seconds: 0,
    miles: 12,
    road_override: "gravel",
    roads: { highway: { miles: 12, seconds: 3600 } },
  });
  assert.equal(roads.gravel.miles, 12);
  assert.equal(roads.gravel.seconds, 3600);
  assert.equal(roads.highway.miles, 0);
});

test("intermediate progress uses permit and school drives only", () => {
  const driver = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Driver",
    birth_date: "2010-03-01",
    permit_date: "2025-01-15",
    intermediate_date: "",
    stage: "permit",
    driver_ed: 1,
    parent_taught: 0,
    clean_since: "2025-12-01",
  };
  const permitDrive = fakeDrive(driver.id, "permit", 18 * 3600, 1.5 * 3600);
  const schoolDrive = fakeDrive(driver.id, "school", 2 * 3600, 0.5 * 3600);
  const later = fakeDrive(driver.id, "intermediate", 10 * 3600, 2 * 3600);
  const progress = iowaProgress(driver, [permitDrive, schoolDrive, later], new Date("2026-06-01T18:00:00Z"));
  assert.equal(progress.focus, "intermediate");
  assert.ok(progress.intermediate.checks.every((c) => c.done), JSON.stringify(progress.intermediate.checks));
  const hourDetail = progress.intermediate.checks.find((c) => c.label.startsWith("20 supervised")).detail;
  assert.equal(hourDetail, "22h 00m of 20h");
  assert.equal(progress.full.checks.find((c) => c.label.startsWith("10 supervised")).detail, "12h 00m of 10h");
});

test("full-license hours come only from intermediate-stage drives", () => {
  const driver = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Driver",
    birth_date: "2009-01-01",
    permit_date: "2024-01-01",
    intermediate_date: "2025-02-01",
    stage: "intermediate",
    driver_ed: 1,
    parent_taught: 0,
    clean_since: "2025-02-01",
  };
  const drive = fakeDrive(driver.id, "intermediate", 10 * 3600, 2 * 3600);
  const progress = iowaProgress(driver, [drive], new Date("2026-06-01T18:00:00Z"));
  assert.equal(progress.focus, "full");
  assert.ok(progress.full.checks.every((c) => c.done), JSON.stringify(progress.full.checks));
});

test("parent-taught course tracks 30 hours and 3 night hours", () => {
  const driver = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Driver",
    birth_date: "2010-01-01",
    permit_date: "2025-01-01",
    stage: "permit",
    driver_ed: 0,
    parent_taught: 1,
    clean_since: "2025-06-01",
  };
  const short = fakeDrive(driver.id, "permit", 20 * 3600, 2 * 3600);
  const now = new Date("2026-06-01T18:00:00Z");
  let progress = iowaProgress(driver, [short], now);
  assert.equal(progress.intermediate.checks.find((c) => c.label.startsWith("20 supervised")).done, true);
  assert.equal(progress.parentTaught.checks[0].done, false);
  const enough = fakeDrive(driver.id, "permit", 10 * 3600, 1 * 3600);
  progress = iowaProgress(driver, [short, enough], now);
  assert.ok(progress.parentTaught.checks.every((c) => c.done));
});

test("school license has no hour minimum and needs age 14.5", () => {
  const driver = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Driver",
    birth_date: "2011-06-01",
    permit_date: "2025-06-01",
    stage: "permit",
    driver_ed: 1,
    parent_taught: 0,
    clean_since: "2025-06-01",
  };
  const progress = iowaProgress(driver, [], new Date("2026-01-15T18:00:00Z"));
  assert.equal(progress.school.checks[0].done, true);
  assert.equal(progress.intermediate.checks[0].done, false);
  assert.equal(progress.school.hours, null);
});

test("prepareDrive recomputes Boone night hours and keeps a manual override", () => {
  const id = newId();
  const driverId = newId();
  const times = sunTimes(new Date(DEC12), BOONE.lat, BOONE.lng);
  const drive = prepareDrive({
    id,
    driver_id: driverId,
    license_stage: "permit",
    started_at: new Date(times.sunset - 30 * 60000).toISOString(),
    ended_at: new Date(times.sunset + 30 * 60000).toISOString(),
    night_mode: "auto",
    road_override: "rural",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  assert.ok(Math.abs(drive.night_seconds - 30 * 60) < 90);
  assert.ok(Math.abs(drive.day_seconds - 30 * 60) < 90);
  const shown = displayRoads(drive);
  assert.equal(shown.rural.seconds, drive.day_seconds + drive.night_seconds);
});

test("sync merge is idempotent and keeps a newer unsynced edit", () => {
  const id = newId();
  const local = [{ id, name: "A", updated_at: "2026-01-02T00:00:00.000Z", dirty: true }];
  const remote = [{ id, name: "B", updated_at: "2026-01-01T00:00:00.000Z" }];
  const merged = mergeById(local, remote);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, "A");
  const again = mergeById(merged, remote);
  assert.equal(again.length, 1);
  const taken = mergeById(
    [{ id, name: "A", updated_at: "2026-01-01T00:00:00.000Z", dirty: false }],
    [{ id, name: "B", updated_at: "2026-01-03T00:00:00.000Z" }],
  );
  assert.equal(taken[0].name, "B");
  assert.equal(taken[0].dirty, false);
});

test("csv includes miles and road minutes", () => {
  const driver = { id: newId(), name: "Driver" };
  const drive = fakeDrive(driver.id, "permit", 3600, 0);
  drive.miles = 10;
  drive.road_override = "highway";
  drive.notes = 'said "hi"';
  const csv = drivesToCsv(driver, [drive]);
  assert.match(csv, /highway_miles/);
  assert.match(csv, /10/);
  assert.match(csv, /"said ""hi"""/);
});

test("html escape covers notes", () => {
  assert.equal(escapeHtml(`<b>"&"</b>`), "&lt;b&gt;&quot;&amp;&quot;&lt;/b&gt;");
});

function fakeDrive(driverId, stage, daySeconds, nightSeconds) {
  return {
    id: newId(),
    driver_id: driverId,
    license_stage: stage,
    deleted_at: "",
    started_at: "2026-03-14T20:00:00.000Z",
    ended_at: "2026-03-14T21:00:00.000Z",
    day_seconds: daySeconds,
    night_seconds: nightSeconds,
    miles: 0,
    roads: emptyish(),
    road_override: "",
    skills: [],
    notes: "",
  };
}

function emptyish() {
  return {
    residential: { miles: 0, seconds: 0 },
    city: { miles: 0, seconds: 0 },
    rural: { miles: 0, seconds: 0 },
    highway: { miles: 0, seconds: 0 },
    gravel: { miles: 0, seconds: 0 },
  };
}
