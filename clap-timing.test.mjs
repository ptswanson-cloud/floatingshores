import assert from "node:assert/strict";
import test from "node:test";
import {
  BEAT_MS,
  BEEP_GAIN,
  BEEP_GAIN_PREVIOUS,
  COUNT_EIGHT,
  COUNT_FOUR,
  DEFAULT_BPM,
  ON_TIME_MS,
  TOO_EARLY_MS,
  beatMsFromBpm,
  beatSeconds,
  beepLoudnessIncreaseDb,
  beatSecondsFromBpm,
  beepSchedule,
  clampBpm,
  classifyResult,
  detectClapsFromFrames,
  detectOnsetsFromFrames,
  formatScore,
  framesFromSamples,
  lastBeepTime,
  listenWindow,
  matchBeepOnsets,
  placeClap,
  synthesizeBeep,
  synthesizeClap,
  synthesizeSilence,
  concatSamples,
  roundTripFromBeeps,
  scoreMilliseconds,
  targetOffsetSeconds
} from "./clap-timing.mjs";

const RATE = 48000;

test("four beeps are evenly spaced and the target is four beats after the last beep", () => {
  const startAt = 1.2;
  const beatS = beatSeconds(BEAT_MS);
  const times = beepSchedule(startAt, beatS);
  assert.equal(times.length, 4);
  assert.ok(Math.abs((times[1] - times[0]) - beatS) < 1e-12);
  assert.ok(Math.abs((times[3] - times[2]) - beatS) < 1e-12);
  assert.equal(lastBeepTime(startAt, beatS), times[3]);
  assert.equal(targetOffsetSeconds(beatS), 4 * beatS);
  assert.equal(targetOffsetSeconds(beatS, COUNT_EIGHT), 8 * beatS);
});

test("default tempo is 100 BPM and the slider stays in range", () => {
  assert.equal(DEFAULT_BPM, 100);
  assert.equal(beatMsFromBpm(DEFAULT_BPM), 600);
  assert.equal(beatSecondsFromBpm(120), 0.5);
  assert.equal(clampBpm(40), 60);
  assert.equal(clampBpm(200), 160);
});

test("eight-count target is eight beats after the last beep", () => {
  const window = listenWindow({
    lastBeepScheduled: 2.8,
    beatS: 0.6,
    targetBeats: COUNT_EIGHT,
    roundTripS: 0.07,
    outputLatencyS: 0.02,
    inputLatencyS: 0.03
  });
  assert.ok(Math.abs(window.targetMic - (2.8 + 0.07 + 4.8)) < 1e-9);
  assert.equal(classifyResult({ heardClap: true, scoreMs: -700, beatMs: 600, targetBeats: COUNT_EIGHT }).detail.includes("eighth"), true);
  assert.equal(classifyResult({ heardClap: true, scoreMs: -700, beatMs: 600, targetBeats: COUNT_FOUR }).detail.includes("fourth"), true);
});

test("score is negative when early and positive when late", () => {
  assert.equal(scoreMilliseconds(2.4, 2.5), -100);
  assert.equal(scoreMilliseconds(2.58, 2.5), 80);
  assert.equal(scoreMilliseconds(2.5, 2.5), 0);
  assert.equal(formatScore(-100), "-100 ms");
  assert.equal(formatScore(80), "+80 ms");
  assert.equal(formatScore(0), "0 ms");
});

test("results name early, late, on time, too early, and no clap", () => {
  assert.equal(classifyResult({ heardClap: true, scoreMs: 0 }).label, "Right on the money");
  assert.equal(classifyResult({ heardClap: true, scoreMs: -(ON_TIME_MS + 1) }).label, "Early");
  assert.equal(classifyResult({ heardClap: true, scoreMs: ON_TIME_MS + 1 }).label, "Late");
  assert.equal(classifyResult({ heardClap: true, scoreMs: TOO_EARLY_MS }).label, "Too early");
  assert.equal(classifyResult({ heardClap: false, scoreMs: 0 }).label, "No clap");
});

test("measured beep leak sets the clap target in microphone time", () => {
  const beepTimes = [1, 1.6, 2.2, 2.8];
  const onsetTimes = [1.07, 1.668, 2.271, 2.869];
  const delays = matchBeepOnsets(beepTimes, onsetTimes);
  assert.equal(delays.length, 4);
  const roundTrip = roundTripFromBeeps(beepTimes, onsetTimes);
  assert.ok(Math.abs(roundTrip - 0.0695) < 0.002);
  const window = listenWindow({
    lastBeepScheduled: 2.8,
    beatS: 0.6,
    roundTripS: roundTrip,
    outputLatencyS: 0.02,
    inputLatencyS: 0.03
  });
  assert.equal(window.usedMeasuredRoundTrip, true);
  assert.ok(Math.abs(window.targetMic - (2.8 + roundTrip + 2.4)) < 1e-9);
  assert.ok(window.listenFrom > 2.8);
  assert.ok(window.listenUntil > window.targetMic);
});

test("latency fallback still places the target four beats after the last beep", () => {
  const window = listenWindow({
    lastBeepScheduled: 3,
    beatS: 0.6,
    roundTripS: null,
    outputLatencyS: 0.04,
    inputLatencyS: 0.03
  });
  assert.equal(window.usedMeasuredRoundTrip, false);
  assert.ok(Math.abs(window.targetMic - (3 + 0.04 + 0.03 + 2.4)) < 1e-9);
});

test("a clap spike is detected and quiet audio is not", () => {
  const quiet = framesFromSamples(synthesizeSilence(RATE, 0.4), RATE, 0);
  assert.equal(detectOnsetsFromFrames(quiet).length, 0);
  assert.equal(detectClapsFromFrames(quiet).length, 0);

  const clapAt = 0.18;
  const samples = placeClap(0.45, clapAt, RATE, 0.8);
  const onsets = detectOnsetsFromFrames(framesFromSamples(samples, RATE, 5));
  const claps = detectClapsFromFrames(framesFromSamples(samples, RATE, 5));
  assert.equal(onsets.length, 1);
  assert.equal(claps.length, 1);
  assert.ok(Math.abs(onsets[0].time - (5 + clapAt)) < 0.02);
  assert.ok(Math.abs(claps[0].time - (5 + clapAt)) < 0.02);
});

test("smaller background noises are ignored while a normal clap is still timed", () => {
  const rustle = new Float32Array(Math.round(RATE * 0.08));
  for (let i = 0; i < rustle.length; i++) rustle[i] = ((((i * 13) % 11) / 5) - 1) * 0.09;
  const speech = new Float32Array(Math.round(RATE * 0.18));
  for (let i = 0; i < speech.length; i++) speech[i] = Math.sin(i * 0.11) * 0.12;
  const smallTap = synthesizeClap(RATE, 0.03, 0.12);
  const normalClap = synthesizeClap(RATE, 0.045, 0.42);
  const timeline = concatSamples([
    synthesizeSilence(RATE, 0.05),
    rustle,
    synthesizeSilence(RATE, 0.06),
    speech,
    synthesizeSilence(RATE, 0.06),
    smallTap,
    synthesizeSilence(RATE, 0.08),
    normalClap
  ]);
  const frames = framesFromSamples(timeline, RATE, 2);
  assert.ok(detectOnsetsFromFrames(frames).length >= 1, "small noises can still be heard for beep matching");
  const claps = detectClapsFromFrames(frames);
  assert.equal(claps.length, 1);
  const clapAt = 2 + 0.05 + 0.08 + 0.06 + 0.18 + 0.06 + 0.03 + 0.08;
  assert.ok(Math.abs(claps[0].time - clapAt) < 0.02);
});

test("louder beeps stay below clipping and the listen window still opens after the beep", () => {
  assert.ok(BEEP_GAIN > BEEP_GAIN_PREVIOUS);
  assert.ok(BEEP_GAIN < 0.85);
  assert.ok(beepLoudnessIncreaseDb() > 6);
  const beep = synthesizeBeep(RATE);
  let peak = 0;
  for (const sample of beep) peak = Math.max(peak, Math.abs(sample));
  assert.ok(peak <= BEEP_GAIN + 1e-6);
  assert.ok(peak > BEEP_GAIN_PREVIOUS);

  const window = listenWindow({
    lastBeepScheduled: 2.8,
    beatS: 0.6,
    roundTripS: 0.09,
    outputLatencyS: 0.03,
    inputLatencyS: 0.03
  });
  const beepHeardEnd = 2.8 + 0.09 + 0.072;
  assert.ok(window.listenFrom > beepHeardEnd);

  const timeline = concatSamples([
    synthesizeBeep(RATE),
    synthesizeSilence(RATE, 0.28),
    synthesizeClap(RATE, 0.045, 0.8)
  ]);
  const onsets = detectOnsetsFromFrames(framesFromSamples(timeline, RATE, 0));
  assert.equal(onsets.length, 2);
  assert.ok(onsets[0].time < 0.08);
  assert.ok(onsets[1].time > 0.3);
});

test("the app's own beep onsets are ignored as clap candidates once listening starts later", () => {
  const window = listenWindow({
    lastBeepScheduled: 2.8,
    beatS: 0.6,
    roundTripS: 0.07,
    outputLatencyS: 0.02,
    inputLatencyS: 0.03
  });
  const beepHeardAt = 2.87;
  assert.ok(beepHeardAt < window.listenFrom);
  const clapHeardAt = window.targetMic + 0.03;
  assert.ok(clapHeardAt >= window.listenFrom && clapHeardAt <= window.listenUntil);
});
