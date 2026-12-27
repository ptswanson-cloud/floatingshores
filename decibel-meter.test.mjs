import assert from "node:assert/strict";
import test from "node:test";
import {
  ALARM_MS,
  ATTACK_MS,
  CHART_SECONDS,
  COOLDOWN_MS,
  DEFAULT_OFFSET_DB,
  DEFAULT_THRESHOLD_DB,
  FRAME_MS,
  approxDbToRms,
  chartWindow,
  concatSamples,
  createChartState,
  createMeterState,
  processSamples,
  pushChartSample,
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
  const { history } = run(samples);
  assert.equal(anyBuzzing(history), true);
  const buzzAt = firstBuzzIndex(history);
  const loudStartFrame = Math.round(0.3 / (FRAME_MS / 1000));
  const attackFrames = Math.round(ATTACK_MS / FRAME_MS);
  assert.ok(buzzAt >= loudStartFrame + attackFrames - 2, "buzzer started too soon: " + buzzAt);
  const buzzFrames = history.filter((frame) => frame.buzzing).length;
  const expected = Math.round(ALARM_MS / FRAME_MS);
  assert.ok(Math.abs(buzzFrames - expected) <= 2, "alarm was not a short burst: " + buzzFrames);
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
    toneAt(QUIET_DB, 3.2)
  ]);
  const { history, last } = run(samples);
  assert.equal(anyBuzzing(history), true, "alarm never started");
  const buzzAt = firstBuzzIndex(history);
  const buzzEnd = history.findIndex((frame, index) => index > buzzAt && !frame.buzzing);
  assert.ok(buzzEnd > buzzAt, "alarm never shut off");
  const afterAlarm = history.slice(buzzEnd);
  assert.equal(afterAlarm.some((frame) => frame.buzzing), false, "alarm retriggered after the room quieted");
  assert.equal(last.alarming, false);
  assert.equal(last.buzzing, false);
  const duringBuzz = history.slice(buzzAt, buzzAt + 4);
  assert.ok(duringBuzz.some((frame) => frame.displayDb > DEFAULT_THRESHOLD_DB));
  const cooldown = history.slice(buzzEnd, buzzEnd + Math.round(COOLDOWN_MS / FRAME_MS) - 1);
  assert.ok(cooldown.length > 10);
  assert.equal(cooldown.every((frame) => frame.ignoreMic && !frame.buzzing), true);
});

test("if the room stays loud, another short alarm plays after the cooldown", () => {
  const samples = concatSamples([
    toneAt(QUIET_DB, 0.2),
    toneAt(LOUD_DB, 4.2)
  ]);
  const { history } = run(samples);
  const bursts = [];
  let inBurst = false;
  for (const frame of history) {
    if (frame.buzzing && !inBurst) bursts.push(1);
    else if (frame.buzzing) bursts[bursts.length - 1] += 1;
    inBurst = frame.buzzing;
  }
  assert.ok(bursts.length >= 2, "expected a second alarm while the room stayed loud");
  for (const length of bursts) {
    assert.ok(length <= Math.round(ALARM_MS / FRAME_MS) + 2, "burst too long: " + length);
  }
});

test("silence stops the current alarm burst", () => {
  const state = createMeterState();
  for (let i = 0; i < 20; i++) stepMeter(state, LOUD_DB, FRAME_MS, DEFAULT_THRESHOLD_DB);
  assert.equal(state.alarming, true);
  silenceAlarm(state);
  const silenced = stepMeter(state, LOUD_DB, FRAME_MS, DEFAULT_THRESHOLD_DB);
  assert.equal(silenced.buzzing, false);
  assert.equal(silenced.alarming, true);
  const waitFrames = Math.round((ALARM_MS + COOLDOWN_MS) / FRAME_MS) + 2;
  for (let i = 0; i < waitFrames; i++) stepMeter(state, QUIET_DB, FRAME_MS, DEFAULT_THRESHOLD_DB);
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

function fillChart(levels) {
  const chart = createChartState();
  const plotted = [];
  for (const db of levels) plotted.push(pushChartSample(chart, db, FRAME_MS));
  return { chart, plotted };
}

test("the trailing chart keeps about the last 10 seconds", () => {
  const frames = Math.round(12 / (FRAME_MS / 1000));
  const { chart } = fillChart(Array.from({ length: frames }, () => 60));
  const window = chartWindow(chart);
  const span = window.endMs - window.points[0].t;
  assert.ok(span <= CHART_SECONDS * 1000 + FRAME_MS, "span " + span);
  assert.ok(span >= CHART_SECONDS * 1000 - FRAME_MS * 2, "span " + span);
  assert.ok(window.points.length <= Math.round((CHART_SECONDS * 1000) / FRAME_MS) + 1);
});

test("chart filtering reduces frame-to-frame jitter", () => {
  const raw = [];
  for (let i = 0; i < 80; i++) raw.push(i % 2 === 0 ? 58 : 64);
  const { plotted } = fillChart(raw);
  const settled = plotted.slice(20);
  let rawJitter = 0;
  let chartJitter = 0;
  for (let i = 21; i < raw.length; i++) {
    rawJitter += Math.abs(raw[i] - raw[i - 1]);
    chartJitter += Math.abs(settled[i - 20] - settled[i - 21]);
  }
  assert.ok(chartJitter < rawJitter * 0.35, chartJitter + " vs " + rawJitter);
});

test("the chart follows a real level change within half a second", () => {
  const levels = [];
  for (let i = 0; i < 20; i++) levels.push(50);
  for (let i = 0; i < 20; i++) levels.push(80);
  const { plotted } = fillChart(levels);
  const afterHalfSecond = plotted[20 + Math.round(500 / FRAME_MS) - 1];
  assert.ok(afterHalfSecond > 76, "chart lagged: " + afterHalfSecond);
  assert.ok(Math.abs(plotted[plotted.length - 1] - 80) < 1.2, String(plotted[plotted.length - 1]));
});

test("the chart holds the last room level while the alarm is sounding", () => {
  const roomLoud = 84;
  const samples = concatSamples([
    toneAt(QUIET_DB, 0.3),
    toneAt(roomLoud, 1.2)
  ]);
  const { history } = run(samples);
  const chart = createChartState();
  const plotted = [];
  for (const frame of history) {
    const chartDb = frame.holdChart && frame.lastRoomDb != null ? frame.lastRoomDb : frame.db;
    plotted.push(pushChartSample(chart, chartDb, FRAME_MS));
  }
  const buzzAt = firstBuzzIndex(history);
  assert.ok(buzzAt > 0);
  const duringHold = plotted.slice(buzzAt, buzzAt + 6);
  const peakHold = Math.max(...duringHold);
  assert.ok(peakHold < 90, "chart followed the buzzer: " + peakHold);
  assert.ok(peakHold > 78, "chart lost the loud room level: " + peakHold);
});

test("a brief spike still shows on the chart without taking over the trace", () => {
  const levels = [];
  for (let i = 0; i < 16; i++) levels.push(52);
  levels.push(90);
  for (let i = 0; i < 16; i++) levels.push(52);
  const { plotted } = fillChart(levels);
  const peak = Math.max(...plotted);
  assert.ok(peak > 58, "spike disappeared: " + peak);
  assert.ok(peak < 78, "spike was not filtered: " + peak);
  assert.ok(Math.abs(plotted[plotted.length - 1] - 52) < 1.5);
});
