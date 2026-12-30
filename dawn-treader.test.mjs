import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  HOTSPOTS,
  REQUIRED_HOTSPOT_IDS,
  SHIP,
  VIEW_IDS,
  VIEWS,
  hotspotById,
  hullStations,
  isShortDescription,
  sectionPoint,
  stationAt,
  viewById
} from "./dawn-treader.mjs";

const html = fs.readFileSync(new URL("./dawn-treader.html", import.meta.url), "utf8");
const index = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("./dawn-treader-app.mjs", import.meta.url), "utf8");

test("catalog has the required views and book hotspots", () => {
  assert.deepEqual(VIEW_IDS, ["outside", "lucy", "rowing", "hold", "deck"]);
  for (const id of VIEW_IDS) {
    const view = viewById(id);
    assert.equal(view.id, id);
    assert.equal(view.position.length, 3);
    assert.equal(view.target.length, 3);
  }
  for (const id of REQUIRED_HOTSPOT_IDS) {
    const spot = hotspotById(id);
    assert.ok(spot, id);
    assert.ok(isShortDescription(spot.description), id);
  }
  const ids = HOTSPOTS.map((spot) => spot.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("descriptions stay short and paraphrased", () => {
  const banned = [
    "Her prow was gilded and shaped like the head of a dragon",
    "one large, square sail which was a rich purple",
    "painted panels (all birds and beasts and crimson dragons and vines)"
  ];
  for (const spot of HOTSPOTS) {
    assert.ok(isShortDescription(spot.description), spot.id);
    for (const phrase of banned) {
      assert.equal(spot.description.includes(phrase), false, spot.id);
    }
  }
});

test("hull is widest amidships and tapered at the ends", () => {
  const stations = hullStations(25);
  assert.equal(stations.length, 25);
  const mid = stationAt(0);
  const bow = stationAt(SHIP.halfLength);
  const stern = stationAt(-SHIP.halfLength);
  assert.ok(mid.halfBeam > bow.halfBeam);
  assert.ok(mid.halfBeam > stern.halfBeam);
  assert.ok(bow.halfBeam < SHIP.halfBeam * 0.4);
  const keel = sectionPoint(mid, 0.5);
  const port = sectionPoint(mid, 0);
  const starboard = sectionPoint(mid, 1);
  assert.ok(keel.y < port.y);
  assert.ok(Math.abs(port.x + starboard.x) < 1e-9);
  assert.ok(starboard.x > 1.5);
});

test("page and hub follow the site conventions", () => {
  assert.match(html, /<title>Dawn Treader<\/title>/);
  assert.match(html, /id="stage"/);
  assert.match(html, /data-view="lucy"/);
  assert.match(html, /data-view="rowing"/);
  assert.match(html, /data-view="hold"/);
  assert.match(html, /id="cutaway"/);
  assert.match(html, /touch-action:none/);
  assert.match(html, /dawn-treader-app\.mjs/);
  assert.match(app, /OrbitControls/);
  assert.match(app, /TOUCH\.DOLLY_PAN/);
  assert.match(index, /href="\/dawn-treader"/);
  assert.match(index, /logos\/dawn-treader\.svg/);
  assert.match(index, /group-reading/);
  assert.equal(fs.existsSync(new URL("./logos/dawn-treader.svg", import.meta.url)), true);
  assert.equal(fs.existsSync(new URL("./dawn-treader/vendor/three.module.js", import.meta.url)), true);
  assert.equal(fs.existsSync(new URL("./dawn-treader/vendor/OrbitControls.js", import.meta.url)), true);
});

test("interior views open the ship", () => {
  assert.equal(VIEWS.lucy.cutaway, true);
  assert.equal(VIEWS.lucy.hidePoop, true);
  assert.equal(VIEWS.rowing.hideMainDeck, true);
  assert.equal(VIEWS.hold.hideMainDeck, true);
  assert.equal(VIEWS.outside.cutaway, false);
});
