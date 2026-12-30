/** Book-faithful catalog and hull math for the Dawn Treader explorer. */

export const SHIP = {
  hullLength: 16,
  halfLength: 8,
  beam: 4.7,
  halfBeam: 2.35,
  draft: 1.48,
  deckY: 1.38,
  rowY: 0.22,
  keelY: -1.48,
  forecastleY: 2.62,
  poopY: 2.78
};

export const VIEW_IDS = ["outside", "lucy", "rowing", "hold", "deck"];

export const VIEWS = {
  outside: {
    id: "outside",
    label: "Outside",
    position: [17.4, 6.4, 7.4],
    target: [0, 2.1, 0.5],
    cutaway: false,
    hideMainDeck: false,
    hidePoop: false,
    hideForecastle: false
  },
  lucy: {
    id: "lucy",
    label: "Lucy's cabin",
    position: [0.15, 2.12, -5.35],
    target: [0.85, 1.98, -6.35],
    cutaway: true,
    hideMainDeck: false,
    hidePoop: true,
    hideForecastle: false,
    openCabins: true
  },
  rowing: {
    id: "rowing",
    label: "Rowing deck",
    position: [0.35, 1.15, 2.6],
    target: [0, 0.4, -1.2],
    cutaway: true,
    hideMainDeck: true,
    hidePoop: false,
    hideForecastle: false
  },
  hold: {
    id: "hold",
    label: "Hold",
    position: [0.15, 3.6, 2.1],
    target: [0, -0.65, -0.2],
    cutaway: true,
    hideMainDeck: true,
    hidePoop: false,
    hideForecastle: false
  },
  deck: {
    id: "deck",
    label: "Deck",
    position: [5.2, 5.4, 4.2],
    target: [0, 1.8, 0.3],
    cutaway: false,
    hideMainDeck: false,
    hidePoop: false,
    hideForecastle: false
  }
};

export const HOTSPOTS = [
  {
    id: "prow",
    name: "Dragon prow",
    description:
      "The prow is gilded and shaped like a dragon's head with a wide-open mouth. A look-out can stand on a little shelf inside the neck and peer out through that mouth."
  },
  {
    id: "wings",
    name: "Gilded wings",
    description:
      "Gilded dragon wings run back from the head along the bow. The green sides of the ship show only after those wings end."
  },
  {
    id: "sides",
    name: "Green sides",
    description:
      "The sides of the ship are green. From the water they tower above anyone swimming, with people looking down from the deck."
  },
  {
    id: "sail",
    name: "Purple sail",
    description:
      "She has only one mast and one large square sail, a rich purple. In a storm the crew reef that sail from the yard."
  },
  {
    id: "mast",
    name: "Mast and fighting top",
    description:
      "One mast carries the square sail. High on it is a fighting top, alarming at first because the deck looks small and far below."
  },
  {
    id: "tail",
    name: "Dragon tail",
    description:
      "Behind the poop the dragon's tail rises up, covered with gilding. A little bench runs round inside it, where Lucy liked to sit and play chess."
  },
  {
    id: "poop",
    name: "Poop deck",
    description:
      "The raised stern deck holds the great tiller. In the storm the poop and forecastle looked like two islands with a fierce sea between them."
  },
  {
    id: "tiller",
    name: "Great tiller",
    description:
      "Rhince and another man worked the great tiller on the poop. In the hurricane it took three men to keep any kind of course."
  },
  {
    id: "stern-cabin",
    name: "Stern cabin",
    description:
      "Caspian gave Lucy his stern cabin. It has three square windows looking astern, cushioned benches around a table, a swinging silver lamp of Dwarf work, and a flat gold image of Aslan above the door."
  },
  {
    id: "lucy-room",
    name: "Lucy's room",
    description:
      "Off the starboard side of the stern cabin is Lucy's tiny room, bright with painted panels of birds, beasts, crimson dragons, and vines, and spotlessly clean."
  },
  {
    id: "port-cabin",
    name: "Port cabin",
    description:
      "Caspian gave the port cabin above to Drinian and Rhince, because the captain and mate sail the ship and keep the hard night watches."
  },
  {
    id: "boys-cabin",
    name: "Cabin under the poop",
    description:
      "Edmund, Caspian, and Eustace lodge in a low cabin filling the stern under the deck cabins. It is cramped, with sloping sides and thick glass windows that sit under water."
  },
  {
    id: "rowing",
    name: "Rowing benches",
    description:
      "Below deck, benches for rowing run from side to side, and light comes in through the oar-holes. Oars are used only when the wind fails or for harbour work. This is not a slave galley."
  },
  {
    id: "hold",
    name: "Hold",
    description:
      "Down the centre a pit goes to the keel, filled with flour, water, beer, pork, honey, wine, and other stores. Hams and strings of onions hang from the underside of the deck, and off-duty men sleep in hammocks."
  },
  {
    id: "hatches",
    name: "Deck hatches",
    description:
      "Two large long hatches, fore and aft of the mast, stay open in fair weather to let light and air into the belly of the ship. In a storm they are battened down."
  },
  {
    id: "forecastle",
    name: "Forecastle",
    description:
      "The raised deck at the bow. Inside it are the galley and quarters for the boatswain, carpenter, cook, and master-archer."
  },
  {
    id: "galley",
    name: "Galley",
    description:
      "The ship's kitchen sits forward in the forecastle. On a sailing ship the wind comes from behind, so anything smelly is put as far forward as possible."
  },
  {
    id: "boat",
    name: "Ship's boat",
    description:
      "Forward of the mast there is hardly any deck room between the central hatch, the ship's boat on one side, and the hen-coop on the other."
  },
  {
    id: "hens",
    name: "Hen-coop",
    description:
      "The hen-coop stands opposite the ship's boat. Lucy fed the hens. In the great storm the poultry were washed overboard."
  },
  {
    id: "lantern-stern",
    name: "Stern lantern",
    description:
      "The ship carries three lanterns, at the stern, the prow, and the masthead. In the Dark Island the stern lantern was the only thing that showed where the ship ended."
  },
  {
    id: "lantern-prow",
    name: "Prow lantern",
    description:
      "A lantern at the prow is one of the three lights ordered when the ship needed them, along with the stern and masthead lanterns."
  },
  {
    id: "lantern-mast",
    name: "Masthead lantern",
    description:
      "The masthead lantern hangs just above the fighting top, so that platform can become a little lighted world of its own."
  },
  {
    id: "bulwarks",
    name: "Bulwarks",
    description:
      "The bulwarks run along the ship's sides. Reepicheep liked to sit on them far forward beside the dragon's head, looking east."
  },
  {
    id: "name",
    name: "Dawn Treader",
    description:
      "The ship is the Dawn Treader, a small vessel compared with the great ships Narnia once owned. Caspian counted her the finest ship he had built yet."
  }
];

export const REQUIRED_HOTSPOT_IDS = [
  "prow",
  "sides",
  "sail",
  "tail",
  "poop",
  "stern-cabin",
  "lucy-room",
  "rowing",
  "hold",
  "forecastle",
  "boys-cabin",
  "lantern-stern",
  "boat"
];

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function stationAt(z, ship = SHIP) {
  const t = clamp((z + ship.halfLength) / ship.hullLength, 0, 1);
  const amid = Math.sin(Math.PI * Math.pow(t, 0.92));
  const bow = t > 0.62 ? 1 - ((t - 0.62) / 0.38) * 0.88 : 1;
  const stern = t < 0.18 ? 0.42 + (t / 0.18) * 0.58 : 1;
  const halfBeam = Math.max(0.22, ship.halfBeam * amid * bow * stern);
  const endRise = Math.pow(Math.abs(t - 0.48) * 1.55, 2);
  const deckY = ship.deckY + 0.42 * endRise;
  const bowLift = t > 0.68 ? Math.pow((t - 0.68) / 0.32, 1.35) * 0.62 : 0;
  const sternLift = t < 0.14 ? Math.pow((0.14 - t) / 0.14, 1.2) * 0.28 : 0;
  const keelY = ship.keelY + bowLift + sternLift;
  return { z, t, halfBeam, deckY, keelY };
}

export function hullStations(count = 25, ship = SHIP) {
  const stations = [];
  for (let i = 0; i < count; i++) {
    const z = -ship.halfLength + (ship.hullLength * i) / (count - 1);
    stations.push(stationAt(z, ship));
  }
  return stations;
}

export function sectionPoint(station, u, inset = 0) {
  const side = u < 0.5 ? -1 : 1;
  const k = Math.abs(u - 0.5) * 2;
  const half = Math.max(0.08, station.halfBeam - inset);
  const x = side * half * Math.pow(k, 0.72);
  const y =
    station.keelY +
    inset * 0.35 +
    (station.deckY - station.keelY - inset * 0.2) * Math.pow(k, 1.18);
  return { x, y, z: station.z };
}

export function hotspotById(id) {
  return HOTSPOTS.find((spot) => spot.id === id) || null;
}

export function viewById(id) {
  return VIEWS[id] || null;
}

export function isShortDescription(text) {
  return typeof text === "string" && text.length > 24 && text.length <= 280;
}
