import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { categoryOf, maxRun } from "./dont-say-it-mix.mjs";

const html = fs.readFileSync(new URL("./dont-say-it.html", import.meta.url), "utf8");
const script = html.match(/<script>\n([\s\S]*)<\/script>/)[1];
const DECK = eval(html.match(/var DECK = (\[[\s\S]*?\n  \]);/)[1]);

function runs(cards) {
  return maxRun(cards, (word) => categoryOf(word));
}

test("deck has a thousand distinct cards and no topic streaks", () => {
  assert.equal(DECK.length, 1005);
  const words = DECK.map((card) => card.w.toLowerCase());
  assert.equal(new Set(words).size, words.length);
  for (const card of DECK) {
    assert.ok(card.d === "easy" || card.d === "hard", card.w);
    assert.equal(card.f.length, 5, card.w);
    categoryOf(card.w);
  }
  assert.equal(runs(DECK), 1);
  assert.equal(runs(DECK.filter((card) => card.d === "easy")), 1);
  assert.equal(runs(DECK.filter((card) => card.d === "hard")), 1);

  const opening = DECK.slice(0, 30);
  const cats = new Set(opening.map((card) => categoryOf(card.w)));
  const animals = opening.filter((card) => categoryOf(card.w) === "animal").length;
  const jobs = opening.filter((card) => categoryOf(card.w) === "job").length;
  assert.ok(cats.size >= 12, [...cats].join(","));
  assert.ok(animals <= 6, String(animals));
  assert.ok(jobs <= 5, String(jobs));
  assert.notEqual(categoryOf(DECK[0].w), "animal");
  assert.notEqual(categoryOf(DECK[0].w), "job");
});

function boot(localStorage, confirm) {
  const nodes = {};
  function el(id) {
    if (id && nodes[id]) return nodes[id];
    const node = {
      innerHTML: "",
      value: "60",
      textContent: "",
      classList: { toggle() {}, add() {}, remove() {} },
      setAttribute() {},
      getAttribute(name) { return name === "data-seconds" ? "60" : "0"; },
      addEventListener() {},
      parentNode: { classList: { toggle() {} } }
    };
    if (id) nodes[id] = node;
    return node;
  }
  const context = {
    console,
    localStorage,
    document: {
      getElementById: (id) => el(id),
      querySelectorAll: () => []
    },
    navigator: { vibrate() {} },
    setTimeout,
    clearTimeout,
    __DONT_SAY_IT_TEST__: true
  };
  context.window = context;
  context.globalThis = context;
  context.scrollTo = () => {};
  context.confirm = confirm || (() => true);
  vm.createContext(context);
  vm.runInContext(script, context, { filename: "dont-say-it.html" });
  context.__dontSayIt.app = nodes.app;
  return context.__dontSayIt;
}

function memoryStorage(initial) {
  const data = new Map(Object.entries(initial || {}));
  return {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); }
  };
}

test("a new game keeps the saved place and only Start over returns to card 1", () => {
  const store = memoryStorage();
  const game = boot(store);
  game.loadProgressIntoState();
  game.state.cursor = 40;
  game.saveProgress();

  game.state.cursor = 0;
  game.state.deck = [];
  game.loadProgressIntoState();
  assert.equal(game.state.cursor, 40);
  assert.equal(game.state.deck[40].w, game.DECK[40].w);

  game.state.screen = "final";
  game.state.scores = [4, 2];
  game.state.round = 6;
  game.playAgain();
  assert.equal(game.state.cursor, 40);
  assert.equal(game.state.scores[0], 0);
  assert.equal(game.state.round, 1);
  assert.equal(game.state.screen, "handoff");

  const reloaded = boot(store);
  reloaded.loadProgressIntoState();
  assert.equal(reloaded.state.cursor, 40);
  assert.equal(reloaded.state.deck[40].w, game.DECK[40].w);

  reloaded.state.screen = "setup";
  reloaded.render();
  assert.match(reloaded.app.innerHTML, /Continue from card 41/);

  let asked = false;
  const declined = boot(store, () => { asked = true; return false; });
  declined.loadProgressIntoState();
  declined.startOver();
  assert.equal(asked, true);
  assert.equal(declined.state.cursor, 40);

  const reset = boot(store);
  reset.loadProgressIntoState();
  reset.startOver();
  assert.equal(reset.state.cursor, 0);
  assert.equal(reset.state.deck[0].w, reset.DECK[0].w);
  assert.equal(reset.readProgress().all.version, reset.DECK_VERSION);
});

test("an older saved deck keeps the tally and does not replay passed words", () => {
  const seen = ["Dog", "Cat", "Octopus", "Kangaroo", "Firefighter", "Doctor"];
  const store = memoryStorage({
    "dont-say-it-progress": JSON.stringify({
      all: { cursor: seen.length, order: seen.concat(["Zebra", "Nurse"]), version: 0 },
      easy: null,
      hard: null
    })
  });
  const game = boot(store);
  game.loadProgressIntoState();
  assert.equal(game.state.cursor, seen.length);
  const upcoming = game.state.deck.slice(game.state.cursor).map((card) => card.w);
  for (const word of seen) assert.equal(upcoming.includes(word), false, word);
  assert.equal(upcoming[0], game.DECK.find((card) => !seen.includes(card.w)).w);
  assert.equal(runs(game.state.deck.slice(game.state.cursor)), 1);
  assert.equal(runs(game.state.deck.slice(game.state.cursor).filter((card) => card.d === "easy")), 1);
  assert.equal(runs(game.state.deck.slice(game.state.cursor).filter((card) => card.d === "hard")), 1);
});

test("switching difficulty does not reset the other deck", () => {
  const store = memoryStorage();
  const game = boot(store);
  game.state.difficulty = "all";
  game.loadProgressIntoState();
  game.state.cursor = 15;
  game.saveProgress();
  game.state.difficulty = "easy";
  game.loadProgressIntoState();
  assert.equal(game.state.cursor, 0);
  game.state.cursor = 4;
  game.saveProgress();
  game.state.difficulty = "all";
  game.loadProgressIntoState();
  assert.equal(game.state.cursor, 15);
  game.state.difficulty = "easy";
  game.loadProgressIntoState();
  assert.equal(game.state.cursor, 4);
});

test("a timed-out card moves about 100 places later", () => {
  const store = memoryStorage();
  const game = boot(store);
  game.loadProgressIntoState();
  const word = game.state.deck[0].w;
  const next = game.state.deck[1].w;
  game.postponeCurrentCard();
  assert.equal(game.state.cursor, 0);
  assert.equal(game.state.deck[0].w, next);
  assert.equal(game.state.deck[100].w, word);
  const again = boot(store);
  again.loadProgressIntoState();
  assert.equal(again.state.cursor, 0);
  assert.equal(again.state.deck[0].w, next);
  assert.equal(again.state.deck[100].w, word);
});

test("round summary can correct a tap and nudge the score", () => {
  const game = boot(memoryStorage());
  game.state.screen = "summary";
  game.state.turn = 0;
  game.state.buzzPenalty = 1;
  game.state.scores = [3, 1];
  game.state.turnLog = [
    { w: "Submarine", result: "correct" },
    { w: "Thumb", result: "skip" }
  ];
  game.setRoundResult(0, "buzz");
  assert.equal(game.state.turnLog[0].result, "buzz");
  assert.equal(game.state.scores[0], 1);
  game.render();
  assert.match(game.app.innerHTML, /Wrong tap\? Change it/);
  assert.match(game.app.innerHTML, /aria-pressed="true"[^>]*>Buzz/);
  game.nudgeScore(1);
  assert.equal(game.state.scores[0], 2);
  game.nudgeScore(-1);
  assert.equal(game.state.scores[0], 1);
  game.state.buzzPenalty = 0;
  game.setRoundResult(0, "correct");
  assert.equal(game.state.scores[0], 2);
  game.state.screen = "play";
  game.nudgeScore(5);
  assert.equal(game.state.scores[0], 2);
});
