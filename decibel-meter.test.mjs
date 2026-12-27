import assert from "node:assert/strict";
import test from "node:test";
import {
  ATTACK_MS,
  DEFAULT_OFFSET_DB,
  DEFAULT_THRESHOLD_DB,
  FRAME_MS,
  LISTEN_GAP_MS,
  approxDbToRms,
  concatSamples,
  createMeterState,
  processSamples,
  rmsFromSamples,
  rmsToApproxDb,
  runSampleTimeline,
  silenceAlarm,
  stepMeter,
  synthesizeSpike,
  synthesizeTone
} from "./decibel-meter.mjs";

const RATE = 48000;
const QUIET_DB = 52;
const LOUD_DB = 92;
const BUZZER_RMS = approxDbToRms(96, DEFAULT_OFFSET_DB);

function toneAt(db, seconds) {
  return synthesizeTone({
    sampleRate: RATE,
    seconds,
    rms: approxDbToRms(db, DEFAULT_OFFSET_DB),
    freq: 440
  });
}

function run(samples, extra) {
  return runSampleTimeline(samples, {
    sampleRate: RATE,
    thresholdDb: DEFAULT_THRESHOLD_DB,
    offsetDb: DEFAULT_OFFSET_DB,
    buzzerRms: BUZZER_RMS,
    ...extra
  });
}

function anyBuzzing(history) {
  return history.some((frame) => frame.buzzing);
}

function firstBuzzIndex(history) {
  return history.findIndex((frame) => frame.buzzing);
}

test("default threshold is 80 dB and conversion is stable", () => {
  assert.equal(DEFAULT_THRESHOLD_DB, 80);
  const rms = approxDbToRms(80, DEFAULT_OFFSET_DB);
  assert.ok(Math.abs(rmsToApproxDb(rms, DEFAULT_OFFSET_DB) - 80) < 1e-9);
  const tone = toneAt(80, 0.05);
  assert.ok(Math.abs(rmsToApproxDb(rmsFromSamples(tone), DEFAULT_OFFSET_DB) - 80) < 0.2);
});

test("a short spike does not trigger the buzzer", () => {
  const samples = concatSamples([
    toneAt(QUIET_DB, 0.4),
    synthesizeSpike({ sampleRate: RATE, seconds: 0.05, peak: 0.85 }),
    toneAt(QUIET_DB, 0.8)
  ]);
  const { history, last } = run(samples);
  assert.equal(anyBuzzing(history), false);
  assert.equal(last.alarming, false);
  const peakInstant = Math.max(...history.map((frame) => frame.db));
  const peakDisplay = Math.max(...history.map((frame) => frame.displayDb));
  assert.ok(peakInstant > DEFAULT_THRESHOLD_DB, "spike itself should be loud: " + peakInstant);
  assert.ok(peakDisplay > DEFAULT_THRESHOLD_DB, "live reading should still jump on a spike: " + peakDisplay);
});

test("two brief spikes still do not trigger the buzzer", () => {
  const samples = concatSamples([
    toneAt(QUIET_DB, 0.3),
    synthesizeSpike({ sampleRate: RATE, seconds: 0.04, peak: 0.9 }),
    toneAt(QUIET_DB, 0.25),
    synthesizeSpike({ sampleRate: RATE, seconds: 0.04, peak: 0.9 }),
    toneAt(QUIET_DB, 0.8)
  ]);
  const { history, last } = run(samples);
  assert.equal(anyBuzzing(history), false);
  assert.equal(last.alarming, false);
});

test("sustained loud sound starts the buzzer", () => {
  const samples = concatSamples([
    toneAt(QUIET_DB, 0.3),
    toneAt(LOUD_DB, 1.2)
  ]);
  const { history, last } = run(samples);
  assert.equal(anyBuzzing(history), true);
  assert.equal(last.alarming, true);
  const buzzAt = firstBuzzIndex(history);
  const loudStartFrame = Math.round(0.3 / (FRAME_MS / 1000));
  const attackFrames = Math.round(ATTACK_MS / FRAME_MS);
  assert.ok(buzzAt >= loudStartFrame + attackFrames - 2, "buzzer started too soon: " + buzzAt);
});

test("levels hovering near the threshold do not flicker the alarm on", () => {
  const state = createMeterState();
  const history = [];
  for (let i = 0; i < 40; i++) {
    const db = i % 2 === 0 ? DEFAULT_THRESHOLD_DB + 0.6 : DEFAULT_THRESHOLD_DB - 0.8;
    history.push(stepMeter(state, db, FRAME_MS, DEFAULT_THRESHOLD_DB));
  }
  assert.equal(history.some((frame) => frame.alarming), false);
});

test("the buzzer stops after the room quiets, even when the mic hears the buzzer", () => {
  const samples = concatSamples([
    toneAt(QUIET_DB, 0.25),
    toneAt(LOUD_DB, 1.1),
    toneAt(QUIET_DB, 2.4)
  ]);
  const { history, last } = run(samples);
  assert.equal(anyBuzzing(history), true, "alarm never started");
  const buzzAt = firstBuzzIndex(history);
  const afterQuiet = history.slice(Math.round((0.25 + 1.1) / (FRAME_MS / 1000)));
  const stopped = afterQuiet.findIndex((frame) => !frame.alarming);
  assert.ok(stopped >= 0, "alarm never released after the room quieted");
  assert.equal(last.alarming, false);
  assert.equal(last.buzzing, false);
  const releaseMs = stopped * FRAME_MS;
  assert.ok(releaseMs < 2000, "release took too long: " + releaseMs + " ms");
  const duringBuzz = history.slice(buzzAt, buzzAt + 4);
  assert.ok(duringBuzz.some((frame) => frame.displayDb > DEFAULT_THRESHOLD_DB));
});

test("the alarm stays on if the room is still loud during listen gaps", () => {
  const samples = concatSamples([
    toneAt(QUIET_DB, 0.2),
    toneAt(LOUD_DB, 3.2)
  ]);
  const { history, last } = run(samples);
  assert.equal(last.alarming, true);
  const listenFrames = history.filter((frame) => frame.listening);
  assert.ok(listenFrames.length >= Math.round(LISTEN_GAP_MS / FRAME_MS), "expected listen gaps");
  assert.equal(listenFrames.every((frame) => frame.buzzing === false), true);
});

test("silence stops the buzzer until the level falls and can rise again", () => {
  const state = createMeterState();
  for (let i = 0; i < 20; i++) stepMeter(state, LOUD_DB, FRAME_MS, DEFAULT_THRESHOLD_DB);
  assert.equal(state.alarming, true);
  silenceAlarm(state);
  const silenced = stepMeter(state, LOUD_DB, FRAME_MS, DEFAULT_THRESHOLD_DB);
  assert.equal(silenced.buzzing, false);
  assert.equal(silenced.alarming, true);
  for (let i = 0; i < 16; i++) stepMeter(state, QUIET_DB, FRAME_MS, DEFAULT_THRESHOLD_DB);
  assert.equal(state.alarming, false);
  for (let i = 0; i < 20; i++) stepMeter(state, LOUD_DB, FRAME_MS, DEFAULT_THRESHOLD_DB);
  assert.equal(state.alarming, true);
  assert.equal(state.silenced, false);
});

test("processSamples uses the live microphone frame", () => {
  const state = createMeterState();
  const quiet = toneAt(QUIET_DB, FRAME_MS / 1000);
  const result = processSamples(state, quiet, FRAME_MS, DEFAULT_THRESHOLD_DB, DEFAULT_OFFSET_DB);
  assert.ok(Math.abs(result.db - QUIET_DB) < 0.3);
  assert.equal(result.buzzing, false);
});
