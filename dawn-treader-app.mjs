import * as THREE from "three";
import { OrbitControls } from "./dawn-treader/vendor/OrbitControls.js";
import { VIEWS, hotspotById, viewById } from "./dawn-treader.mjs";
import { buildShip, buildSeaAndSky, updateWater } from "./dawn-treader-scene.mjs";

const canvas = document.getElementById("stage");
const info = document.getElementById("info");
const infoName = document.getElementById("info-name");
const infoText = document.getElementById("info-text");
const status = document.getElementById("status");

const state = {
  view: "outside",
  cutaway: false,
  hideMainDeck: false,
  hidePoop: false,
  hideForecastle: false,
  hullClear: false,
  openCabins: false
};

function setPressed(selector, value) {
  document.querySelectorAll(selector).forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.value === value || btn.dataset.flag === value));
  });
}

function showHotspot(id) {
  const spot = hotspotById(id);
  if (!spot) return;
  info.hidden = false;
  infoName.textContent = spot.name;
  infoText.textContent = spot.description;
}

function hideHotspot() {
  info.hidden = true;
}

function applyVisibility(parts, water) {
  parts.mainDeck.visible = !state.hideMainDeck;
  parts.poopDeck.visible = !state.hidePoop;
  parts.forecastleDeck.visible = !state.hideForecastle;
  const opacity = state.hullClear ? 0.22 : 1;
  for (const material of parts.hullMats) {
    material.transparent = state.hullClear;
    material.opacity = opacity;
    material.depthWrite = !state.hullClear;
    material.needsUpdate = true;
  }
  parts.portHull.visible = !state.cutaway;
  parts.cabinShell.visible = !state.openCabins;
  parts.lucyRoom.visible = true;
  if (water) water.visible = !(state.cutaway || state.hideMainDeck || state.openCabins);
  document.getElementById("cutaway").setAttribute("aria-pressed", String(state.cutaway));
  document.getElementById("hull-clear").setAttribute("aria-pressed", String(state.hullClear));
  document.getElementById("hide-main").setAttribute("aria-pressed", String(state.hideMainDeck));
  document.getElementById("hide-poop").setAttribute("aria-pressed", String(state.hidePoop));
  document.getElementById("hide-fore").setAttribute("aria-pressed", String(state.hideForecastle));
  document.getElementById("hide-main").textContent = state.hideMainDeck ? "Show main deck" : "Hide main deck";
  document.getElementById("hide-poop").textContent = state.hidePoop ? "Show poop" : "Hide poop";
  document.getElementById("hide-fore").textContent = state.hideForecastle ? "Show forecastle" : "Hide forecastle";
}

function flyTo(camera, controls, view, instant) {
  const endPos = new THREE.Vector3(...view.position);
  const endTarget = new THREE.Vector3(...view.target);
  if (instant) {
    camera.position.copy(endPos);
    controls.target.copy(endTarget);
    controls.update();
    return;
  }
  const startPos = camera.position.clone();
  const startTarget = controls.target.clone();
  const started = performance.now();
  const duration = 700;
  function step(now) {
    const t = Math.min(1, (now - started) / duration);
    const e = t * t * (3 - 2 * t);
    camera.position.lerpVectors(startPos, endPos, e);
    controls.target.lerpVectors(startTarget, endTarget, e);
    controls.update();
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function framedView(view, camera) {
  if (camera.aspect >= 0.75 || (view.id !== "outside" && view.id !== "deck")) return view;
  const scale = view.id === "outside" ? 1.72 : 1.45;
  return {
    ...view,
    position: [view.position[0] * scale, view.position[1] * 1.2, view.position[2] * scale]
  };
}

function applyView(camera, controls, parts, water, id, instant) {
  const view = framedView(viewById(id) || VIEWS.outside, camera);
  state.view = view.id;
  state.cutaway = view.cutaway;
  state.hideMainDeck = view.hideMainDeck;
  state.hidePoop = view.hidePoop;
  state.hideForecastle = view.hideForecastle;
  state.openCabins = Boolean(view.openCabins);
  applyVisibility(parts, water);
  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.view === view.id));
  });
  flyTo(camera, controls, view, instant);
}

function boot() {
  if (!canvas) return;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch (err) {
    status.hidden = false;
    status.textContent = "This browser cannot show the 3D ship.";
    return;
  }

  const mobile = Math.min(window.innerWidth, window.innerHeight) < 720;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc9dce8, 28, 90);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.HemisphereLight(0xdcefff, 0x3d6a4a, 1));
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;

  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 220);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = true;
  controls.enableZoom = true;
  controls.enableRotate = true;
  controls.minDistance = 0.55;
  controls.maxDistance = 36;
  controls.maxPolarAngle = Math.PI * 0.62;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };

  const hemi = new THREE.HemisphereLight(0xdcefff, 0x3d6a4a, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d0, 1.35);
  sun.position.set(10, 16, 8);
  sun.castShadow = !mobile;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9ec4e0, 0.35);
  fill.position.set(-8, 6, -6);
  scene.add(fill);
  const cabinLight = new THREE.PointLight(0xffe2b0, 1.4, 8, 2);
  cabinLight.position.set(0.2, 2.3, -6.2);
  scene.add(cabinLight);
  const holdLight = new THREE.PointLight(0xffd7a1, 1.6, 10, 2);
  holdLight.intensity = 2.4;
  holdLight.position.set(0, 1.4, 0);
  scene.add(holdLight);

  const { water, waterGeo } = buildSeaAndSky(scene);
  const { ship, parts } = buildShip();
  scene.add(ship);

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.fov = camera.aspect < 0.75 ? 74 : 50;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);

  applyView(camera, controls, parts, water, "outside", true);

  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => applyView(camera, controls, parts, water, btn.dataset.view, false));
  });
  document.getElementById("cutaway").addEventListener("click", () => {
    state.cutaway = !state.cutaway;
    applyVisibility(parts, water);
  });
  document.getElementById("hull-clear").addEventListener("click", () => {
    state.hullClear = !state.hullClear;
    applyVisibility(parts, water);
  });
  document.getElementById("hide-main").addEventListener("click", () => {
    state.hideMainDeck = !state.hideMainDeck;
    applyVisibility(parts, water);
  });
  document.getElementById("hide-poop").addEventListener("click", () => {
    state.hidePoop = !state.hidePoop;
    applyVisibility(parts, water);
  });
  document.getElementById("hide-fore").addEventListener("click", () => {
    state.hideForecastle = !state.hideForecastle;
    applyVisibility(parts, water);
  });
  document.getElementById("info-close").addEventListener("click", hideHotspot);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  canvas.addEventListener("pointerdown", (event) => {
    downX = event.clientX;
    downY = event.clientY;
  });
  canvas.addEventListener("pointerup", (event) => {
    const dx = event.clientX - downX;
    const dy = event.clientY - downY;
    if (dx * dx + dy * dy > 36) return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(ship, true);
    const hit = hits.find((item) => item.object.userData.hotspotId);
    if (hit) showHotspot(hit.object.userData.hotspotId);
    else hideHotspot();
  });

  const clock = new THREE.Clock();
  function frame() {
    const t = clock.getElapsedTime();
    updateWater(waterGeo, t);
    ship.position.y = Math.sin(t * 0.8) * 0.08;
    ship.rotation.z = Math.sin(t * 0.55) * 0.025;
    ship.rotation.x = Math.sin(t * 0.4) * 0.015;
    parts.sail.rotation.y = Math.sin(t * 0.7) * 0.03;
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  status.hidden = true;
  if (new URLSearchParams(location.search).has("shot")) {
    const view = new URLSearchParams(location.search).get("view");
    if (view) applyView(camera, controls, parts, water, view, true);
    renderer.render(scene, camera);
    return;
  }
  frame();
}

boot();
