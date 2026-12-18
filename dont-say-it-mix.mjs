// Category map and fixed-order mixer for Don't Say It.
// The play order never shuffles. This module only builds that order
// and classifies targets so tests can prove topics stay interleaved.

const CATEGORIES = {
  animal: [
    "Octopus","Dog","Kangaroo","Cat","Zebra","Bird","Camel","Fish","Dolphin","Horse","Flamingo","Peacock","Cow","Hedgehog","Pig","Raccoon","Sheep","Beaver","Duck","Crocodile","Jellyfish","Chicken","Seahorse","Rabbit","Parrot","Mouse","Hamster","Frog","Cheetah","Bee","Rhino","Hippo","Butterfly","Panda","Lion","Koala","Elephant","Giraffe","Monkey","Bear","Penguin","Turtle","Snake","Whale","Shark","Owl","Deer","Squirrel","Goat","Turkey","Tiger","Fox","Wolf","Bat","Ant","Spider","Ladybug","Worm","Crab","Seal","Otter","Moose","Goose","Eagle","Robin","Donkey","Skunk","Toad","Lizard","Snail","Starfish","Goldfish","Rooster","Swan","Crow","Pigeon","Chick","Lamb","Chipmunk","Guinea pig","Gecko","Firefly","Dragonfly","Grasshopper","Pelican","Woodpecker","Hummingbird","Blue jay","Cardinal","Buffalo","Piglet","Foal","Calf","Duckling","Gosling","Beetle","Moth","Caterpillar","Jaguar","Leopard","Gorilla","Sloth","Armadillo","Porcupine","Platypus","Walrus","Narwhal","Manatee","Stingray","Toucan","Vulture","Ostrich","Iguana","Cobra","Scorpion","Tarantula","Lobster","Bison","Antelope","Hyena","Coyote","Polar bear","Alpaca","Llama","Reindeer","Wolverine","Axolotl","Squid","Shrimp","Newt","Salamander","Falcon","Macaw","Chimpanzee","Orangutan","Gazelle","Panther","Stegosaurus","Triceratops","Tyrannosaurus","Pterodactyl","Brontosaurus","Velociraptor","Ankylosaurus","Plesiosaur","Ichthyosaur","Mammoth","Saber tooth","Dodo","Ammonite","Trilobite","Chameleon",
    "Mammal","Reptile","Amphibian","Insect","Herbivore","Carnivore","Omnivore","Nocturnal","Diurnal","Warm blooded","Cold blooded","Vertebrate","Invertebrate","Predator","Prey","Metamorphosis","Exoskeleton","Gills","Blubber"
  ],
  food: [
    "Spaghetti","Taco","Pretzel","Muffin","Yogurt","Broccoli","Strawberry","Pineapple","Hamburger","Donut","Waffle","Lemonade","Peanut butter","Salad","Cupcake","Smoothie","French fries","Apple","Mac and cheese","Banana","Pizza","Bread","Milk","Cheese","Egg","Cookie","Ice cream","Carrot","Corn","Grapes","Orange","Sandwich","Soup","Cake","Pancake","Popcorn","Watermelon","Hot dog","Juice","Cereal","Rice","Butter","Jam","Salt","Sugar","Oatmeal","Bagel","Toast","Bacon","Ham","Potato","Tomato","Peas","Cucumber","Celery","Onion","Mushroom","Peach","Pear","Plum","Cherry","Lemon","Lime","Coconut","Cracker","Candy","Lollipop","Chocolate","Pudding","Pie","Brownie","Popsicle","Cocoa","Tea","Noodles","Beans","Grapefruit","Blueberry","Pickle","Grilled cheese","Scrambled eggs","Mashed potatoes","French toast","Sausage","Meatball","Granola","Cotton candy","Snow cone","Kiwi","Mango","Raisin","Peanut","Cantaloupe","Applesauce","Nachos","Burrito","Quesadilla","Hot chocolate","Water","Recipe","Ingredient","Dough","Roast"
  ],
  place: [
    "Museum","Airport","Hospital","Castle","Playground","Restaurant","Campsite","Aquarium","Bakery","Post office","Circus","School","Home","Park","Beach","Farm","Store","Zoo","Library","Kitchen","Bedroom","Garden","Stadium","Theater","Highway","Village","Lighthouse","Bathroom","Garage","Yard","Basement","Attic","Porch","Driveway","Sidewalk","Bridge","Pool","Treehouse","Classroom","Playroom","Hallway","Stairs","Greenhouse","Orchard","Planetarium","Observatory","City hall","Courtroom","University","Harbor","Tunnel","Street","Cathedral"
  ],
  nature: [
    "Island","Mountain","Desert","Forest","Volcano","Waterfall","Canyon","Valley","Glacier","Prairie","Tundra","Reef","Peninsula","Plateau","Oasis","Delta","Coast","Jungle","Swamp","Meadow","Cliff","Geyser","Rapids","Marsh","Iceberg","Tree","Flower","Grass","Leaf","Rock","Cloud","Wind","Thunder","Rainbow","Stick","Seed","Pinecone","Branch","Bush","Puddle","Hill","Cave","Nest","Mud","Sand","Snow","Rain","Tornado","Hurricane","Earthquake","Lava","Crater","Blizzard","Drought","Flood","Monsoon","Humidity","Dew","Frost","Hail","Sleet","Drizzle","Downpour","Breeze","Gale","Tsunami","Aftershock","Fault line","Tectonic plate","Magma","Ash cloud","Pumice","Obsidian","Granite","Sandstone","Limestone","Marble stone","Slate","Quartz","Diamond","Ruby","Emerald","Sapphire","Amber","Petrified wood","Fossil","Pond","Lake","River","Ocean","Avalanche"
  ],
  geography: [
    "Equator","North Pole","South Pole","Hemisphere","Latitude","Longitude","Border","Continent","Country","Capital","Compass rose","Legend map","Scale bar","Grid map","Coordinate","Cardinal direction","Intermediate direction","Political map","Physical map","Elevation","Sea level","Altitude","Summit","Ridge","Foothill","Timberline","Atlas"
  ],
  object: [
    "Telescope","Compass","Calendar","Suitcase","Flashlight","Scissors","Ladder","Mirror","Refrigerator","Ruler","Glue","Envelope","Camera","Candle","Blanket","Book","Chair","Bed","Cup","Spoon","Door","Clock","Phone","Pencil","Umbrella","Pillow","Lamp","Key","Toothbrush","Crayon","Lunchbox","Map","Globe","Plate","Bowl","Fork","Knife","Pot","Pan","Oven","Toaster","Broom","Bucket","Basket","Box","Bottle","Television","Computer","Keyboard","Remote","Fan","Vacuum","Microwave","Sink","Bathtub","Toilet","Shower","Faucet","Drawer","Shelf","Closet","Curtain","Mailbox","Doorbell","Doormat","Fence","Gate","Towel","Soap","Flag","Present","Doorknob","Pillowcase","Nightlight","Lunch tray","Crayon box","Mailbox flag","Hammer","Saw","Wrench","Screwdriver","Paintbrush","Nail","Comb","Toothpaste","Shampoo","Tissue","Bandage","Notebook","Marker","Eraser","Pen","Paper","Folder","Tape","Desk","Chalkboard","Locker","Bell","Backpack","Chalk","Swing","Slide","Seesaw","Sandbox","Sprinkler","Whistle","Scale","Card catalog","Abacus","Sundial","Hourglass","Quill","Parchment","Scroll","Inkwell","Dip pen","Spinning wheel","Window","Table","Couch","Rug","Watering can"
  ],
  clothing: [
    "Hat","Shoe","Shirt","Pants","Sock","Coat","Dress","Jacket","Boot","Mitten","Scarf","Belt","Pajamas","Slipper","Button","Zipper","Pocket","Glove","Skirt","Shorts","Sweater","Sandal","Sunglasses","Watch","Glasses","Necklace"
  ],
  job: [
    "Firefighter","Police officer","Doctor","Nurse","Farmer","Baker","Chef","Pilot","Astronaut","Dentist","Veterinarian","Mail carrier","Librarian","Mechanic","Plumber","Electrician","Carpenter","Scientist","Author","Artist","Actor","Coach","Referee","Judge","Mayor","President","Sailor","Captain","Cashier","Barber","Photographer","Reporter","Zookeeper","Architect","Engineer","Detective","Magician","Cowboy","Knight","Pharmacist","Lifeguard","Ranger","Blacksmith","Poet","Journalist","Principal","Professor","Grocer","Florist","Gardener","Paramedic","Surgeon","Translator","Sculptor","Meteorologist","Geologist","Astronomer","Biologist","Chemist","Physicist","Archeologist","Paleontologist","Botanist","Zoologist","Ecologist","Cartographer","Navigator","Interpreter","Ambassador","Senator","Governor","Teacher","Student","Lawyer","Bailiff","Gladiator","Pharaoh","Squire","Page boy"
  ],
  action: [
    "Juggle","Whisper","Paint","Build","March","Stretch","Fishing","Bake","Swim","Run","Jump","Sing","Read","Draw","Sleep","Dance","Cook","Clap","Walk","Hop","Kick","Throw","Catch","Sit","Stand","Eat","Drink","Cry","Laugh","Smile","Hug","Wave","Push","Pull","Wash","Brush","Pour","Dig","Crawl","Roll","Spin","Climb","Ride","Open","Close","Mix","Plant","Boil","Grill","Knead","Hike","Paddle","Camping","Sew","Knit","Inhale","Origami"
  ],
  body: [
    "Hand","Foot","Eye","Ear","Nose","Mouth","Tooth","Hair","Knee","Elbow","Finger","Toe","Arm","Leg","Head","Tongue","Neck","Shoulder","Thumb","Cheek","Skeleton","Muscle","Heart","Lungs","Brain"
  ],
  science: [
    "Magnet","Gravity","Electricity","Shadow","Echo","Thermometer","Microscope","Battery","Planet","Orbit","Asteroid","Comet","Constellation","Oxygen","Evaporation","Friction","Lever","Pulley","Habitat","Camouflage","Hibernation","Migration","Mineral","Crystal","Solar system","Milky Way","Galaxy","Robot","Prism","Pendulum","Barometer","Rain gauge","Balance","Lens","Laser","Password","Email","Lab report","Food chain","Food web","Erosion","Mineral vein","Geode","Stalactite","Stalagmite","Photosynthesis","Chlorophyll","Germination","Pollination","Ecosystem","Biome","Climate","Weather forecast","Diagram","Graph","Fraction","Perimeter","Angle","Triangle","Square","Circle","Rectangle","Cube","Sphere","Cylinder","Pattern","Estimate","Decimal","Hypothesis","Experiment","Invention","Moon","Star","Sun","Animal tracks","Migration route","Hibernation den","Dinosaur"
  ],
  sport: [
    "Soccer","Basketball","Baseball","Football","Tennis","Golf","Hockey","Volleyball","Gymnastics","Karate","Bowling","Surfing","Olympics","Trophy","Goal","Racket","Helmet","Uniform","Marathon","Hurdle","Archery","Wrestling","Badminton","Lacrosse","Softball","Ski","Skate","Ball"
  ],
  music: [
    "Drum","Piano","Violin","Guitar","Flute","Trumpet","Harp","Cello","Clarinet","Trombone","Xylophone","Tambourine","Orchestra","Melody","Opera","Ballet","Conductor","Note","Chorus","Saxophone","Tuba","Cymbal","Musician","Composer"
  ],
  vehicle: [
    "Car","Bicycle","Bus","Airplane","Train","Boat","Truck","Taxi","Motorcycle","Scooter","Skateboard","Tractor","Fire truck","Ambulance","Helicopter","Rocket","Canoe","Ship","Van","Submarine","Ferry","Covered wagon","Chariot","Wagon"
  ],
  toy: [
    "Kite","Yo-yo","Doll","Puzzle","Teddy bear","Balloon","Marble","Jump rope","Bubbles","Hula hoop","Frisbee","Trampoline","Dice","Domino","Blocks","Stuffed animal","Pinwheel","Jacks","Top","Chess","Toy truck"
  ],
  family: [
    "Mom","Dad","Baby","Brother","Sister","Grandma","Grandpa","Aunt","Uncle","Cousin","Friend","Neighbor"
  ],
  history: [
    "Pyramid","Mummy","Sphinx","Obelisk","Colosseum","Aqueduct","Toga","Mosaic","Fresco","Stained glass","Bell tower","Drawbridge","Moat","Portcullis","Turret","Battlement","Armor","Shield","Sword","Lance","Joust","Tournament","Banquet","Tapestry","Hieroglyph","Rosetta stone","Pioneer","Colony","Ancient","Log cabin","Pioneer trail","Colony settlement","Timeline","Century","Fable","Myth"
  ],
  civics: [
    "Constitution","Vote","Law","Citizen","Jury","Trial","Evidence","Witness","Ballot","Election","Democracy","Monarchy","Amendment","Bill of rights","Declaration","Citizen rights","Gavel","Constitutional"
  ],
  school: [
    "Paragraph","Noun","Verb","Adjective","Syllable","Rhyme","Homework","Lunch","Party"
  ]
};

const MAP = new Map();
for (const [cat, words] of Object.entries(CATEGORIES)) {
  for (const word of words) {
    if (MAP.has(word)) throw new Error("Category overlap for " + word);
    MAP.set(word, cat);
  }
}

export function categoryOf(word) {
  const cat = MAP.get(word);
  if (!cat) throw new Error("Unclassified target: " + word);
  return cat;
}

export function categories() {
  return Object.keys(CATEGORIES);
}

function stripe(cards, categoryOfWord) {
  const groups = new Map();
  for (const card of cards) {
    const cat = categoryOfWord(card.w);
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(card);
  }
  const n = cards.length;
  const slots = new Array(n).fill(null);
  const cats = [...groups.keys()].sort((a, b) => {
    return groups.get(b).length - groups.get(a).length || a.localeCompare(b);
  });
  for (const cat of cats) {
    const items = groups.get(cat);
    const k = items.length;
    for (let i = 0; i < k; i++) {
      const ideal = (i + 0.5) * (n / k) - 0.5;
      let placedAt = -1;
      for (let dist = 0; dist < n && placedAt < 0; dist++) {
        const pts = dist === 0 ? [ideal] : [ideal - dist, ideal + dist];
        for (const raw of pts) {
          const p = Math.max(0, Math.min(n - 1, Math.round(raw)));
          if (slots[p]) continue;
          if (p > 0 && slots[p - 1] && categoryOfWord(slots[p - 1].w) === cat) continue;
          if (p + 1 < n && slots[p + 1] && categoryOfWord(slots[p + 1].w) === cat) continue;
          placedAt = p;
          break;
        }
      }
      if (placedAt < 0) {
        for (let p = 0; p < n; p++) {
          if (slots[p]) continue;
          if (p > 0 && slots[p - 1] && categoryOfWord(slots[p - 1].w) === cat) continue;
          if (p + 1 < n && slots[p + 1] && categoryOfWord(slots[p + 1].w) === cat) continue;
          placedAt = p;
          break;
        }
      }
      if (placedAt < 0) {
        placedAt = slots.findIndex((slot) => !slot);
        if (placedAt < 0) throw new Error("No open slot for " + cat);
      }
      slots[placedAt] = items[i];
    }
  }
  if (slots.some((slot) => !slot)) throw new Error("Stripe left an empty slot");
  return slots;
}

function mergeStreams(easy, hard, categoryOfWord) {
  const out = [];
  let i = 0;
  let j = 0;
  const total = easy.length + hard.length;
  while (i < easy.length || j < hard.length) {
    const easyBehind = (out.length + 1) * easy.length / total - i;
    const hardBehind = (out.length + 1) * hard.length / total - j;
    const prefer = hardBehind > easyBehind ? ["h", "e"] : ["e", "h"];
    let picked = null;
    for (const which of prefer) {
      if (which === "e" && i >= easy.length) continue;
      if (which === "h" && j >= hard.length) continue;
      const card = which === "e" ? easy[i] : hard[j];
      if (out.length && categoryOfWord(out[out.length - 1].w) === categoryOfWord(card.w)) continue;
      picked = which;
      break;
    }
    if (!picked) picked = i < easy.length ? "e" : "h";
    out.push(picked === "e" ? easy[i++] : hard[j++]);
  }
  return out;
}

function clashCount(cards, categoryOfWord) {
  let n = 0;
  for (let i = 1; i < cards.length; i++) {
    if (categoryOfWord(cards[i].w) === categoryOfWord(cards[i - 1].w)) n++;
  }
  return n;
}

function subsequence(cards, difficulty) {
  return cards.filter((card) => card.d === difficulty);
}

// Swap a clashing neighbor with a later card when that swap removes clashes
// on the full list and on both difficulty filters.
function repair(cards, categoryOfWord) {
  const maxPasses = cards.length * 2;
  for (let pass = 0; pass < maxPasses; pass++) {
    let fixed = false;
    for (let i = 1; i < cards.length; i++) {
      if (categoryOfWord(cards[i].w) !== categoryOfWord(cards[i - 1].w)) continue;
      for (let j = i + 1; j < cards.length; j++) {
        const before = clashCount(cards, categoryOfWord)
          + clashCount(subsequence(cards, "easy"), categoryOfWord)
          + clashCount(subsequence(cards, "hard"), categoryOfWord);
        const tmp = cards[i];
        cards[i] = cards[j];
        cards[j] = tmp;
        const after = clashCount(cards, categoryOfWord)
          + clashCount(subsequence(cards, "easy"), categoryOfWord)
          + clashCount(subsequence(cards, "hard"), categoryOfWord);
        if (after < before) {
          fixed = true;
          break;
        }
        cards[j] = cards[i];
        cards[i] = tmp;
      }
    }
    if (!fixed) break;
    if (clashCount(cards, categoryOfWord) === 0
      && clashCount(subsequence(cards, "easy"), categoryOfWord) === 0
      && clashCount(subsequence(cards, "hard"), categoryOfWord) === 0) {
      break;
    }
  }
  return cards;
}

function circularOk(cards, categoryOfWord) {
  if (cards.length < 2) return true;
  if (categoryOfWord(cards[0].w) === categoryOfWord(cards[cards.length - 1].w)) return false;
  for (const difficulty of ["easy", "hard"]) {
    const sub = subsequence(cards, difficulty);
    if (sub.length > 1 && categoryOfWord(sub[0].w) === categoryOfWord(sub[sub.length - 1].w)) return false;
  }
  return true;
}

function fixCircular(cards, categoryOfWord) {
  if (circularOk(cards, categoryOfWord)) return cards;
  for (let j = cards.length - 2; j > cards.length / 2; j--) {
    const tmp = cards[cards.length - 1];
    cards[cards.length - 1] = cards[j];
    cards[j] = tmp;
    const fullOk = clashCount(cards, categoryOfWord) === 0
      && clashCount(subsequence(cards, "easy"), categoryOfWord) === 0
      && clashCount(subsequence(cards, "hard"), categoryOfWord) === 0
      && circularOk(cards, categoryOfWord);
    if (fullOk) return cards;
    cards[j] = cards[cards.length - 1];
    cards[cards.length - 1] = tmp;
  }
  return cards;
}

function rotate(cards, start) {
  if (!start) return cards.slice();
  return cards.slice(start).concat(cards.slice(0, start));
}

// Words from the old opening (animals through the first profession block)
// should not lead the deck. Families already played that stretch.
const EARLY_LIMIT = 229;

function vulnerablePairs(cards, categoryOfWord, difficulty) {
  const list = difficulty ? cards.filter((card) => card.d === difficulty) : cards;
  const last = new Map();
  const bad = [];
  list.forEach((card, index) => {
    const cat = categoryOfWord(card.w);
    const prev = last.get(cat);
    if (prev != null) {
      const between = list.slice(prev + 1, index);
      const fresh = between.some((item) => item._i >= EARLY_LIMIT);
      if (!fresh) bad.push({ cat, from: prev, to: index, list });
    }
    last.set(cat, index);
  });
  return bad;
}

function sequenceOk(cards, categoryOfWord) {
  return clashCount(cards, categoryOfWord) === 0
    && clashCount(subsequence(cards, "easy"), categoryOfWord) === 0
    && clashCount(subsequence(cards, "hard"), categoryOfWord) === 0
    && circularOk(cards, categoryOfWord);
}

// Keep a not-yet-played card between repeats of a topic, so a family that
// already worked through the old opening does not watch two leftovers fall
// together when those opening cards are skipped.
function shield(cards, categoryOfWord) {
  function tally() {
    return {
      all: vulnerablePairs(cards, categoryOfWord, null).length,
      easy: vulnerablePairs(cards, categoryOfWord, "easy").length,
      hard: vulnerablePairs(cards, categoryOfWord, "hard").length
    };
  }
  function attempt(difficulty) {
    const key = difficulty || "all";
    const before = tally();
    if (!before[key]) return false;
    const bad = vulnerablePairs(cards, categoryOfWord, difficulty);
    for (const pair of bad) {
      const earlySlots = [];
      for (let index = pair.from + 1; index < pair.to; index++) {
        if (pair.list[index]._i < EARLY_LIMIT) earlySlots.push(pair.list[index]);
      }
      for (const early of earlySlots) {
        const earlyAt = cards.indexOf(early);
        if (earlyAt < 48) continue;
        for (let j = 48; j < cards.length; j++) {
          const fresh = cards[j];
          if (fresh._i < EARLY_LIMIT || fresh.d !== early.d) continue;
          if (categoryOfWord(fresh.w) === pair.cat || j === earlyAt) continue;
          const tmp = cards[earlyAt];
          cards[earlyAt] = cards[j];
          cards[j] = tmp;
          const neighborOk = [earlyAt, j].every((index) => {
            const cat = categoryOfWord(cards[index].w);
            if (index > 0 && categoryOfWord(cards[index - 1].w) === cat) return false;
            if (index + 1 < cards.length && categoryOfWord(cards[index + 1].w) === cat) return false;
            return true;
          });
          if (neighborOk && sequenceOk(cards, categoryOfWord)) {
            const after = tally();
            if (after[key] < before[key] && after.all <= before.all && after.easy <= before.easy && after.hard <= before.hard) {
              return true;
            }
          }
          cards[j] = cards[earlyAt];
          cards[earlyAt] = tmp;
        }
      }
    }
    return false;
  }

  for (let guard = 0; guard < 200; guard++) {
    const before = tally();
    if (!before.all && !before.easy && !before.hard) break;
    if (attempt(null)) continue;
    if (attempt("easy")) continue;
    if (attempt("hard")) continue;
    break;
  }
  return cards;
}

function freshnessScore(cards) {
  const window = cards.slice(0, 48);
  let score = 0;
  const cats = new Set();
  window.forEach((card, index) => {
    const cat = categoryOf(card.w);
    cats.add(cat);
    const early = card._i < EARLY_LIMIT;
    if (!early) score += index < 24 ? 4 : 2;
    else score -= index < 24 ? 6 : 2;
    if ((cat === "animal" || cat === "job") && index < 30) score -= 8;
  });
  score += cats.size * 3;
  if (categoryOf(cards[0].w) === "animal" || categoryOf(cards[0].w) === "job") score -= 40;
  return score;
}

export function mixDeck(cards) {
  const tagged = cards.map((card, index) => ({ ...card, _i: card._i == null ? index : card._i }));
  const byDiff = { easy: [], hard: [] };
  for (const card of tagged) {
    if (card.d !== "easy" && card.d !== "hard") throw new Error("Bad difficulty on " + card.w);
    byDiff[card.d].push(card);
  }
  for (const difficulty of ["easy", "hard"]) {
    byDiff[difficulty].sort((a, b) => {
      const aEarly = a._i < EARLY_LIMIT ? 1 : 0;
      const bEarly = b._i < EARLY_LIMIT ? 1 : 0;
      if (aEarly !== bEarly) return aEarly - bEarly;
      return b._i - a._i;
    });
  }
  let easy = stripe(byDiff.easy, categoryOf);
  let hard = stripe(byDiff.hard, categoryOf);
  let best = null;
  let bestClashes = Infinity;
  for (let shift = 0; shift < hard.length; shift++) {
    const turned = hard.slice(shift).concat(hard.slice(0, shift));
    const merged = mergeStreams(easy, turned, categoryOf);
    const clashes = clashCount(merged, categoryOf)
      + clashCount(subsequence(merged, "easy"), categoryOf)
      + clashCount(subsequence(merged, "hard"), categoryOf);
    if (clashes < bestClashes) {
      bestClashes = clashes;
      best = merged;
      if (clashes === 0) break;
    }
  }
  repair(best, categoryOf);
  fixCircular(best, categoryOf);
  repair(best, categoryOf);
  if (!circularOk(best, categoryOf)) fixCircular(best, categoryOf);

  let bestStart = 0;
  let bestScore = -Infinity;
  if (circularOk(best, categoryOf)
    && clashCount(best, categoryOf) === 0
    && clashCount(subsequence(best, "easy"), categoryOf) === 0
    && clashCount(subsequence(best, "hard"), categoryOf) === 0) {
    for (let start = 0; start < best.length; start++) {
      const score = freshnessScore(rotate(best, start));
      if (score > bestScore) {
        bestScore = score;
        bestStart = start;
      }
    }
  }
  const turned = rotate(best, bestStart);
  shield(turned, categoryOf);
  return turned.map(({ _i, ...card }) => card);
}

export function maxRun(cards, categoryOfWord = categoryOf) {
  let max = 1;
  let run = 1;
  let cat = "";
  for (let i = 0; i < cards.length; i++) {
    const next = categoryOfWord(cards[i].w);
    if (i && next === cat) {
      run += 1;
      if (run > max) max = run;
    } else {
      cat = next;
      run = 1;
    }
  }
  return cards.length ? max : 0;
}

export function report(cards) {
  const counts = {};
  for (const card of cards) {
    const cat = categoryOf(card.w);
    counts[cat] = (counts[cat] || 0) + 1;
  }
  return {
    total: cards.length,
    counts,
    maxAll: maxRun(cards),
    maxEasy: maxRun(cards.filter((card) => card.d === "easy")),
    maxHard: maxRun(cards.filter((card) => card.d === "hard"))
  };
}
