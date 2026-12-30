import * as THREE from "three";
import { SHIP, hullStations, sectionPoint, HOTSPOTS } from "./dawn-treader.mjs";

const GOLD = 0xe0b84a;
const GREEN = 0x1f8a52;
const GREEN_DARK = 0x14663c;
const WOOD = 0x8a5a32;
const WOOD_DARK = 0x5c3a20;
const DECK = 0xc49658;
const PURPLE = 0x6d2f96;

function mat(color, extras = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: extras.roughness ?? 0.58,
    metalness: extras.metalness ?? 0.06,
    side: extras.side ?? THREE.FrontSide,
    transparent: extras.transparent ?? false,
    opacity: extras.opacity ?? 1,
    emissive: extras.emissive ?? 0x000000,
    emissiveIntensity: extras.emissiveIntensity ?? 0,
    map: extras.map ?? null
  });
}

function goldMat() {
  return mat(GOLD, { metalness: 0.45, roughness: 0.32, emissive: 0x6a4a12, emissiveIntensity: 0.12 });
}

function woodMat(color = WOOD) {
  return mat(color, { roughness: 0.72 });
}

function mark(mesh, id) {
  mesh.userData.hotspotId = id;
  mesh.traverse((child) => {
    if (child.isMesh) child.userData.hotspotId = id;
  });
  return mesh;
}

function addShadow(mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function hullTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1f8a52";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? "#187644" : "#24965a";
    ctx.fillRect(0, y, 256, 14);
    ctx.fillStyle = "rgba(20,70,40,.35)";
    ctx.fillRect(0, y + 14, 256, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 3);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function loftHull(stations, { inset = 0, side = 0, segs = 12 } = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const rows = stations.length;
  const cols = segs + 1;

  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      let u = j / segs;
      if (side < 0) u *= 0.5;
      if (side > 0) u = 0.5 + u * 0.5;
      const p = sectionPoint(stations[i], u, inset);
      positions.push(p.x, p.y, p.z);
      uvs.push(i / (rows - 1), j / segs);
    }
  }

  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + cols;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, c, b, c, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function deckPlate(stations, yLift, holes = []) {
  const shapeStations = stations.filter((s) => s.halfBeam > 0.35);
  const positions = [];
  const uvs = [];
  const indices = [];
  const cols = 8;

  for (let i = 0; i < shapeStations.length; i++) {
    const s = shapeStations[i];
    for (let j = 0; j < cols; j++) {
      const t = j / (cols - 1);
      const x = THREE.MathUtils.lerp(-s.halfBeam + 0.1, s.halfBeam - 0.1, t);
      positions.push(x, s.deckY + yLift, s.z);
      uvs.push(t, i / (shapeStations.length - 1));
    }
  }

  function inHole(x, z) {
    return holes.some((h) => Math.abs(x) < h.halfW && z > h.z0 && z < h.z1);
  }

  for (let i = 0; i < shapeStations.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + cols;
      const c = a + 1;
      const d = b + 1;
      const mx = (positions[a * 3] + positions[b * 3] + positions[c * 3]) / 3;
      const mz = (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2]) / 3;
      if (inHole(mx, mz)) continue;
      indices.push(a, b, c, c, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function paintedPanelsTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f4e4b8";
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "#c9a15a";
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 488);

  function vine(x, y, flip) {
    ctx.strokeStyle = "#2f7a3a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < 8; i++) {
      ctx.quadraticCurveTo(x + (flip ? -28 : 28), y + 18 + i * 22, x, y + 36 + i * 22);
    }
    ctx.stroke();
  }
  function bird(x, y, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, 18, 9, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 14, y - 2);
    ctx.lineTo(x + 30, y - 8);
    ctx.lineTo(x + 16, y + 4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 2, y - 2);
    ctx.quadraticCurveTo(x - 8, y - 22, x + 16, y - 6);
    ctx.quadraticCurveTo(x + 4, y - 4, x - 2, y - 2);
    ctx.fill();
    ctx.fillStyle = "#1d1b18";
    ctx.beginPath();
    ctx.arc(x + 10, y - 3, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  function beast(x, y) {
    ctx.fillStyle = "#8a4b22";
    ctx.beginPath();
    ctx.ellipse(x, y, 26, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 22, y - 10, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x - 18, y + 8, 5, 14);
    ctx.fillRect(x - 6, y + 8, 5, 14);
    ctx.fillRect(x + 8, y + 8, 5, 14);
    ctx.beginPath();
    ctx.moveTo(x - 24, y - 2);
    ctx.quadraticCurveTo(x - 38, y - 16, x - 22, y + 4);
    ctx.fill();
  }
  function dragon(x, y) {
    ctx.fillStyle = "#b4232a";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 28, y - 26, x + 62, y - 6);
    ctx.quadraticCurveTo(x + 40, y + 10, x + 8, y + 12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 54, y - 10);
    ctx.lineTo(x + 78, y - 22);
    ctx.lineTo(x + 58, y - 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 18, y - 8);
    ctx.lineTo(x + 8, y - 28);
    ctx.lineTo(x + 30, y - 12);
    ctx.fill();
    ctx.fillStyle = "#f0d36a";
    ctx.beginPath();
    ctx.arc(x + 64, y - 12, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  vine(40, 40, false);
  vine(472, 40, true);
  bird(140, 90, "#2b5ea8");
  bird(250, 150, "#d9a441");
  bird(360, 80, "#3d8f6a");
  beast(150, 250);
  beast(340, 300);
  dragon(120, 400);
  dragon(280, 430);
  bird(400, 380, "#7a3ea8");

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function lionPlaqueTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#d4af37";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#f6e08a";
  ctx.beginPath();
  ctx.ellipse(128, 138, 62, 48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(128, 92, 40, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeDragonHead() {
  const group = new THREE.Group();
  const gold = goldMat();
  const dark = mat(0x2a1a0c, { roughness: 0.85 });
  const eye = mat(0xf6e08a, { metalness: 0.3, roughness: 0.2, emissive: 0xaa7a18, emissiveIntensity: 0.35 });

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 2.05, 7.35),
    new THREE.Vector3(0, 2.45, 8.05),
    new THREE.Vector3(0, 3.05, 8.55),
    new THREE.Vector3(0, 3.55, 8.95)
  ]);
  group.add(addShadow(new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 28, 0.38, 14, false), gold)));

  const skull = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.58, 22, 16), gold));
  skull.scale.set(0.92, 0.78, 1.05);
  skull.position.set(0, 3.82, 9.22);
  group.add(skull);

  const snout = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.32, 1.35, 14), gold));
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 3.68, 10.05);
  group.add(snout);

  const upperJaw = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), gold));
  upperJaw.scale.set(1.15, 0.38, 1.7);
  upperJaw.position.set(0, 3.62, 10.42);
  group.add(upperJaw);

  const lowerJaw = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), gold));
  lowerJaw.scale.set(1.05, 0.32, 1.65);
  lowerJaw.position.set(0, 3.22, 10.32);
  lowerJaw.rotation.x = 0.5;
  group.add(lowerJaw);

  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), dark);
  mouth.scale.set(1.05, 0.7, 1.5);
  mouth.position.set(0, 3.42, 10.32);
  group.add(mouth);

  for (let i = -2; i <= 2; i++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 6), mat(0xf7f1e4, { roughness: 0.35 }));
    tooth.position.set(i * 0.08, 3.5, 10.68);
    tooth.rotation.x = Math.PI;
    group.add(tooth);
    const low = tooth.clone();
    low.position.set(i * 0.07, 3.24, 10.58);
    low.rotation.x = 0.2;
    group.add(low);
  }

  for (const side of [-1, 1]) {
    const brow = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), gold));
    brow.scale.set(1.15, 0.55, 0.8);
    brow.position.set(side * 0.36, 4.05, 9.38);
    group.add(brow);
    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), eye);
    eyeball.position.set(side * 0.38, 3.88, 9.52);
    group.add(eyeball);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), mat(0x1a1208, { roughness: 0.3 }));
    pupil.position.set(side * 0.44, 3.88, 9.6);
    group.add(pupil);

    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.16, 4.18, 9.0),
      new THREE.Vector3(side * 0.34, 4.68, 8.55),
      new THREE.Vector3(side * 0.22, 5.02, 8.08)
    ]);
    group.add(addShadow(new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 12, 0.055, 8, false), gold)));
  }

  const shelf = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.38), woodMat(WOOD_DARK)));
  shelf.position.set(0, 3.22, 8.95);
  group.add(shelf);
  return mark(group, "prow");
}

function makeWing(side) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.1);
  shape.bezierCurveTo(0.5, 0.7, 1.5, 0.95, 2.35, 0.28);
  shape.bezierCurveTo(1.8, 0.02, 1.05, -0.18, 0.2, -0.12);
  shape.lineTo(0, 0.1);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  const mesh = addShadow(new THREE.Mesh(geo, goldMat()));
  mesh.position.set(side * 0.42, 2.28, 6.85);
  mesh.rotation.y = side * 0.12;
  mesh.scale.x = side;
  return mark(mesh, "wings");
}

function makeTail() {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.9, -7.7),
    new THREE.Vector3(0, 2.7, -8.35),
    new THREE.Vector3(0, 3.7, -8.55),
    new THREE.Vector3(0, 4.45, -8.05),
    new THREE.Vector3(0, 4.55, -7.25)
  ]);
  group.add(addShadow(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.24, 12, false), goldMat())));
  const fin = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 10), goldMat()));
  fin.scale.set(0.16, 0.95, 1.2);
  fin.position.set(0, 4.55, -6.95);
  group.add(fin);
  const bench = addShadow(new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.08, 8, 22, Math.PI), woodMat()));
  bench.rotation.x = Math.PI / 2;
  bench.rotation.z = Math.PI;
  bench.position.set(0, 2.95, -7.7);
  group.add(bench);
  return mark(group, "tail");
}

function makeSail() {
  const geo = new THREE.PlaneGeometry(5.5, 4.7, 20, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const billow = Math.cos((x / 5.5) * Math.PI) * Math.cos((y / 4.7) * Math.PI * 0.65);
    pos.setZ(i, 0.85 * Math.max(0.05, billow));
  }
  geo.computeVertexNormals();
  const sail = addShadow(new THREE.Mesh(geo, mat(PURPLE, { roughness: 0.74, side: THREE.DoubleSide })));
  sail.position.set(0, 5.15, 0.62);
  return mark(sail, "sail");
}

function makeLantern(id) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.28, 8), mat(0x2a2118, { metalness: 0.35, roughness: 0.4 })));
  group.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), mat(0xffd27a, { emissive: 0xffb347, emissiveIntensity: 1.5, roughness: 0.3 })));
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.1, 8), goldMat());
  cap.position.y = 0.18;
  group.add(cap);
  group.add(new THREE.PointLight(0xffc978, 0.7, 7, 2));
  return mark(group, id);
}

function makeBarrel(color = 0x6b4226) {
  const group = new THREE.Group();
  group.add(addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.42, 12), woodMat(color))));
  for (const y of [-0.12, 0.12]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.015, 6, 14), mat(0x4a4a4a, { metalness: 0.55, roughness: 0.4 }));
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y;
    group.add(hoop);
  }
  return group;
}

function makeSack() {
  const sack = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), mat(0xcbb892, { roughness: 0.9 })));
  sack.scale.set(1, 0.75, 1.15);
  return sack;
}

export function buildShip() {
  const ship = new THREE.Group();
  ship.name = "dawn-treader";
  const stations = hullStations(32);
  const hullMap = hullTexture();
  const hullGreen = mat(0xffffff, { roughness: 0.52, map: hullMap, side: THREE.DoubleSide });
  const innerWood = woodMat(0x6e4728);
  innerWood.side = THREE.BackSide;
  const clipMats = [hullGreen];

  const starboard = addShadow(new THREE.Mesh(loftHull(stations, { side: 1, segs: 14 }), hullGreen));
  const port = addShadow(new THREE.Mesh(loftHull(stations, { side: -1, segs: 14 }), hullGreen));
  mark(starboard, "sides");
  mark(port, "sides");
  ship.add(starboard, port);
  ship.add(addShadow(new THREE.Mesh(loftHull(stations, { inset: 0.14, segs: 18 }), innerWood)));

  const keel = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 15.1), woodMat(WOOD_DARK)));
  keel.position.y = SHIP.keelY + 0.04;
  ship.add(keel);

  for (const side of [-1, 1]) {
    const pts = stations
      .filter((s) => s.halfBeam > 0.4)
      .map((s) => new THREE.Vector3(side * (s.halfBeam + 0.03), s.deckY - 0.18, s.z));
    const strake = addShadow(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.045, 8, false), goldMat()));
    ship.add(strake);
  }

  const hatchHoles = [
    { halfW: 0.72, z0: 1.15, z1: 3.55 },
    { halfW: 0.72, z0: -3.35, z1: -1.05 }
  ];
  const mainDeck = addShadow(new THREE.Mesh(deckPlate(stations, 0.05, hatchHoles), woodMat(DECK)));
  mark(mainDeck, "hatches");
  ship.add(mainDeck);

  const rowFloorStations = stations.map((s) => ({ ...s, deckY: SHIP.rowY, halfBeam: s.halfBeam * 0.9 }));
  ship.add(addShadow(new THREE.Mesh(deckPlate(rowFloorStations, 0, [{ halfW: 0.55, z0: -3.6, z1: 3.6 }]), woodMat(0x7a4e2c))));

  const forecastleDeck = new THREE.Group();
  const fDeck = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.78, 0.12, 20, 1, false, 0, Math.PI), woodMat(DECK)));
  fDeck.rotation.y = Math.PI;
  fDeck.position.set(0, SHIP.forecastleY, 6.45);
  forecastleDeck.add(fDeck);
  const fWall = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.85, 1.15, 20, 1, true, 0, Math.PI), mat(GREEN_DARK, { side: THREE.DoubleSide })));
  fWall.rotation.y = Math.PI;
  fWall.position.set(0, 2.05, 6.45);
  forecastleDeck.add(fWall);
  mark(forecastleDeck, "forecastle");
  ship.add(forecastleDeck);

  const poopDeck = new THREE.Group();
  const pDeck = addShadow(new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.1, 2.55), woodMat(DECK)));
  pDeck.position.set(0, SHIP.poopY, -6.28);
  poopDeck.add(pDeck);
  mark(poopDeck, "poop");
  ship.add(poopDeck);

  const bulwarkMat = mat(GREEN_DARK, { roughness: 0.55 });
  clipMats.push(bulwarkMat);
  for (const side of [-1, 1]) {
    const rail = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.46, 13.4), bulwarkMat));
    rail.position.set(side * 2.2, 1.74, 0.05);
    mark(rail, "bulwarks");
    ship.add(rail);
    const cap = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 13.4), goldMat()));
    cap.position.set(side * 2.2, 1.98, 0.05);
    ship.add(cap);
  }

  const mast = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 8.5, 12), woodMat(0x6a4324)));
  mast.position.set(0, 5.45, 0.35);
  mark(mast, "mast");
  ship.add(mast);

  const yard = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5.8, 10), woodMat()));
  yard.rotation.z = Math.PI / 2;
  yard.position.set(0, 7.4, 0.55);
  ship.add(yard);
  const sail = makeSail();
  ship.add(sail);

  const top = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.8, 0.08, 16), woodMat(DECK)));
  top.position.set(0, 6.58, 0.35);
  mark(top, "mast");
  ship.add(top);
  const topRail = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.035, 8, 20), woodMat(WOOD_DARK));
  topRail.rotation.x = Math.PI / 2;
  topRail.position.set(0, 6.82, 0.35);
  ship.add(topRail);

  ship.add(makeDragonHead());
  ship.add(makeWing(1));
  ship.add(makeWing(-1));
  ship.add(makeTail());

  const boat = new THREE.Group();
  const boatHull = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.58, 16, 12, 0, Math.PI * 2, 0, Math.PI / 1.65), woodMat(0x7a4a28)));
  boatHull.scale.set(0.72, 0.42, 1.6);
  boatHull.rotation.x = Math.PI;
  boat.add(boatHull);
  boat.position.set(-1.15, 1.64, 2.35);
  mark(boat, "boat");
  ship.add(boat);

  const coop = new THREE.Group();
  coop.add(addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.44, 0.88), woodMat(0x9a6a38))));
  for (let i = 0; i < 3; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.03, 0.03), woodMat(WOOD_DARK));
    bar.position.set(0, -0.08 + i * 0.12, 0.45);
    coop.add(bar);
  }
  coop.position.set(1.2, 1.7, 2.35);
  mark(coop, "hens");
  ship.add(coop);

  const sternCabin = new THREE.Group();
  const cabinShell = new THREE.Group();
  const cabinBack = addShadow(new THREE.Mesh(new THREE.BoxGeometry(3.05, 1.28, 0.1), woodMat(0x7a4c2a)));
  cabinBack.position.set(0, 2.08, -7.38);
  const cabinFront = addShadow(new THREE.Mesh(new THREE.BoxGeometry(3.05, 1.28, 0.1), woodMat(0x7a4c2a)));
  cabinFront.position.set(0, 2.08, -5.18);
  const cabinPort = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.28, 2.25), woodMat(0x7a4c2a)));
  cabinPort.position.set(-1.48, 2.08, -6.28);
  const cabinStarboard = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.28, 2.25), woodMat(0x7a4c2a)));
  cabinStarboard.position.set(1.48, 2.08, -6.28);
  cabinShell.add(cabinBack, cabinFront, cabinPort, cabinStarboard);
  sternCabin.add(cabinShell);
  const table = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 16), woodMat()));
  table.position.set(0, 1.62, -6.28);
  sternCabin.add(table);
  for (const [x, z, sx, sz] of [[0, -7.05, 1.55, 0.28], [-1.12, -6.28, 0.28, 1.25], [1.12, -6.28, 0.28, 1.25]]) {
    const bench = addShadow(new THREE.Mesh(new THREE.BoxGeometry(sx, 0.08, sz), woodMat()));
    bench.position.set(x, 1.58, z);
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(sx * 0.92, 0.08, sz * 0.9), mat(0x7a2f4a, { roughness: 0.85 }));
    cushion.position.set(x, 1.66, z);
    sternCabin.add(bench, cushion);
  }
  for (const x of [-0.7, 0, 0.7]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.06), mat(0x9fd4ee, { roughness: 0.12, transparent: true, opacity: 0.62 }));
    win.position.set(x, 2.16, -7.42);
    sternCabin.add(win);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), mat(0xe4e8f0, { metalness: 0.7, roughness: 0.22, emissive: 0x99aabb, emissiveIntensity: 0.3 }));
  lamp.position.set(0, 2.5, -6.28);
  sternCabin.add(lamp);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshStandardMaterial({ map: lionPlaqueTexture(), roughness: 0.4, metalness: 0.35 }));
  plaque.position.set(0, 2.28, -5.14);
  sternCabin.add(plaque);
  mark(sternCabin, "stern-cabin");
  ship.add(sternCabin);

  const lucyRoom = new THREE.Group();
  const painted = new THREE.MeshStandardMaterial({ map: paintedPanelsTexture(), roughness: 0.75, side: THREE.DoubleSide });
  const roomBack = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.02), painted);
  roomBack.position.set(1.15, 2.04, -6.72);
  const roomSide = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.02), painted);
  roomSide.rotation.y = Math.PI / 2;
  roomSide.position.set(1.68, 2.04, -6.12);
  const roomFront = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.02), painted);
  roomFront.position.set(1.15, 2.04, -5.52);
  lucyRoom.add(roomBack, roomSide, roomFront);
  const locker = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.36, 0.3), woodMat()));
  locker.position.set(1.18, 1.62, -6.52);
  lucyRoom.add(locker);
  mark(lucyRoom, "lucy-room");
  ship.add(lucyRoom);

  const portCabin = new THREE.Group();
  const portRoom = addShadow(new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.08, 1.32), woodMat(0x6e4528)));
  portRoom.position.set(-1.18, 2.04, -6.12);
  portCabin.add(portRoom);
  mark(portCabin, "port-cabin");
  ship.add(portCabin);

  const boys = new THREE.Group();
  const boysFloor = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.08, 2.05), woodMat(0x5a3820));
  boysFloor.position.set(0, 0.42, -6.12);
  boys.add(boysFloor);
  const bunk = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 1.5), woodMat()));
  bunk.position.set(0.7, 0.62, -6.12);
  boys.add(bunk);
  for (const x of [-0.45, 0.15]) {
    const hammock = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), mat(0xcfc3a4, { roughness: 0.9 }));
    hammock.scale.set(1.3, 0.28, 0.7);
    hammock.position.set(x, 0.96, -6.12);
    boys.add(hammock);
  }
  mark(boys, "boys-cabin");
  ship.add(boys);

  const rowing = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const z = -3.1 + i * 0.85;
    const bench = addShadow(new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.08, 0.28), woodMat()));
    bench.position.set(0, 0.42, z);
    rowing.add(bench);
    for (const side of [-1, 1]) {
      const oar = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 2.7, 8), woodMat(0x9a7040)));
      oar.rotation.z = Math.PI / 2;
      oar.position.set(side * 1.75, 0.5, z);
      rowing.add(oar);
    }
  }
  mark(rowing, "rowing");
  ship.add(rowing);

  const hold = new THREE.Group();
  const pit = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 6.4), woodMat(0x4a2e18));
  pit.position.set(0, -1.12, 0);
  hold.add(pit);
  const holdFloor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 11.2), woodMat(0x5a3820));
  holdFloor.position.set(0, -1.22, 0);
  hold.add(holdFloor);
  const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.08, 2.1), woodMat(DECK));
  cabinFloor.position.set(0, 1.48, -6.28);
  ship.add(cabinFloor);
  [[-0.2, -0.85, -2.2, "barrel"], [0.22, -0.85, -1.5, "barrel"], [-0.18, -0.85, -0.7, "sack"], [0.2, -0.85, 0.1, "sack"], [-0.15, -0.85, 0.9, "barrel"], [0.18, -0.85, 1.7, "sack"], [0, -0.85, 2.4, "barrel"]].forEach(([x, y, z, kind]) => {
    const item = kind === "barrel" ? makeBarrel() : makeSack();
    item.position.set(x, y, z);
    hold.add(item);
  });
  for (let i = 0; i < 5; i++) {
    const ham = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), mat(0x8a3a32, { roughness: 0.7 }));
    ham.scale.set(0.7, 1.2, 0.7);
    ham.position.set(-0.7, 1.05, -1.6 + i * 0.7);
    hold.add(ham);
  }
  mark(hold, "hold");
  ship.add(hold);

  const galley = new THREE.Group();
  const hearth = addShadow(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.55), mat(0x4a4038, { roughness: 0.85 })));
  hearth.position.set(0, 1.85, 6.45);
  galley.add(hearth);
  const fire = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), mat(0xff7a2a, { emissive: 0xff5a10, emissiveIntensity: 1.1 }));
  fire.position.set(0, 2.05, 6.45);
  galley.add(fire);
  mark(galley, "galley");
  ship.add(galley);

  const tiller = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.5, 8), woodMat(WOOD_DARK)));
  tiller.rotation.x = 0.7;
  tiller.position.set(0, 3.15, -6.85);
  mark(tiller, "tiller");
  ship.add(tiller);

  const sternLantern = makeLantern("lantern-stern");
  sternLantern.position.set(0, 3.2, -7.45);
  ship.add(sternLantern);
  const prowLantern = makeLantern("lantern-prow");
  prowLantern.position.set(0, 2.9, 7.45);
  ship.add(prowLantern);
  const mastLantern = makeLantern("lantern-mast");
  mastLantern.position.set(0, 7.1, 0.35);
  ship.add(mastLantern);

  const nameBoard = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 0.06), goldMat());
  nameBoard.position.set(0, 1.58, -7.62);
  mark(nameBoard, "name");
  ship.add(nameBoard);

  const markers = new THREE.Group();
  const markerPositions = {
    prow: [0, 4.2, 9.7],
    wings: [1.55, 2.7, 6.9],
    sides: [2.35, 0.55, 0.3],
    sail: [0, 5.3, 1.15],
    mast: [0, 6.95, 0.35],
    tail: [0, 4.5, -7.4],
    poop: [0, 3.05, -6.15],
    tiller: [0, 3.35, -6.65],
    "stern-cabin": [0, 2.25, -6.2],
    "lucy-room": [1.25, 2.15, -6.05],
    "port-cabin": [-1.25, 2.15, -6.05],
    "boys-cabin": [0, 0.98, -6.05],
    rowing: [0, 0.7, -0.4],
    hold: [0, -0.35, 0.2],
    hatches: [0, 1.58, 2.3],
    forecastle: [0, 2.9, 6.4],
    galley: [0, 2.2, 6.4],
    boat: [-1.15, 1.95, 2.35],
    hens: [1.2, 2.05, 2.35],
    "lantern-stern": [0, 3.35, -7.45],
    "lantern-prow": [0, 3.05, 7.45],
    "lantern-mast": [0, 7.25, 0.35],
    bulwarks: [-2.25, 1.95, 1.1],
    name: [0, 1.72, -7.7]
  };
  for (const spot of HOTSPOTS) {
    const pos = markerPositions[spot.id];
    if (!pos) continue;
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 10, 8),
      mat(0xf0d36a, { emissive: 0xc9a227, emissiveIntensity: 0.6, roughness: 0.35 })
    );
    marker.position.set(...pos);
    marker.userData.hotspotId = spot.id;
    marker.userData.isMarker = true;
    markers.add(marker);
  }
  ship.add(markers);

  return {
    ship,
    parts: { mainDeck, poopDeck, forecastleDeck, sail, markers, hullMats: clipMats, portHull: port, starboardHull: starboard, cabinShell, lucyRoom }
  };
}

export function buildSeaAndSky(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(160, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(0x5aa7dc) },
        horizon: { value: new THREE.Color(0xf3d7a4) },
        bottom: { value: new THREE.Color(0x6aa8c4) }
      },
      vertexShader: `varying vec3 vPos; void main(){ vPos=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vPos; uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; void main(){ float h=normalize(vPos).y; vec3 col=mix(horizon, top, smoothstep(0.0,0.55,h)); col=mix(bottom, col, smoothstep(-0.25,0.05,h)); gl_FragColor=vec4(col,1.0); }`
    })
  );
  scene.add(sky);

  const waterGeo = new THREE.PlaneGeometry(280, 280, 72, 72);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(
    waterGeo,
    new THREE.MeshStandardMaterial({ color: 0x1b78a8, roughness: 0.22, metalness: 0.16, transparent: true, opacity: 0.94 })
  );
  water.receiveShadow = true;
  scene.add(water);
  return { sky, water, waterGeo };
}

export function updateWater(waterGeo, time) {
  const pos = waterGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, Math.sin(x * 0.08 + time * 0.9) * 0.18 + Math.cos(z * 0.06 + time * 0.7) * 0.14);
  }
  pos.needsUpdate = true;
  waterGeo.computeVertexNormals();
}
