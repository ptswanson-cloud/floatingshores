export const DEFAULT_BPM = 100;
export const BPM_MIN = 60;
export const BPM_MAX = 160;
export const BEAT_MS = 60000 / DEFAULT_BPM;
export const BEEP_COUNT = 4;
export const COUNT_FOUR = 4;
export const COUNT_EIGHT = 8;
export const TARGET_BEATS_AFTER_LAST_BEEP = COUNT_FOUR;
export const BEEP_HZ = 988;
export const BEEP_DURATION_S = 0.072;
export const BEEP_GAIN_PREVIOUS = 0.28;
export const BEEP_GAIN = 0.62;
export const START_DELAY_S = 0.28;
export const LISTEN_AFTER_LAST_BEEP_S = 0.3;
export const WINDOW_AFTER_TARGET_BEATS = 1.3;
export const WINDOW_AFTER_TARGET_S = WINDOW_AFTER_TARGET_BEATS * (BEAT_MS / 1000);
export const TOO_EARLY_BEATS = 1;
export const TOO_EARLY_MS = -TOO_EARLY_BEATS * BEAT_MS;
export const ON_TIME_MS = 45;
export const STORAGE_COUNT = "floatingshores-clap-timing-count";
export const STORAGE_BPM = "floatingshores-clap-timing-bpm";
export const DEFAULT_OUTPUT_LATENCY_S = 0.025;
export const DEFAULT_INPUT_LATENCY_S = 0.03;
export const MIN_ONSET_RMS = 0.028;
export const MIN_ONSET_PEAK = 0.07;
export const ONSET_RATIO = 4.6;
export const ONSET_RISE = 1.7;
export const CLAP_MIN_RMS = 0.07;
export const CLAP_MIN_PEAK = 0.22;
export const CLAP_CREST_MIN = 2.15;
export const CLAP_ONSET_RATIO = 6.2;
export const CLAP_ONSET_RISE = 2.2;
export const REFRACTORY_S = 0.18;
export const BEEP_MATCH_MIN_S = 0.008;
export const BEEP_MATCH_MAX_S = 0.28;

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function clampBpm(value) {
  return Math.round(clamp(value, BPM_MIN, BPM_MAX));
}

export function clampCount(value) {
  return Number(value) === COUNT_EIGHT ? COUNT_EIGHT : COUNT_FOUR;
}

export function beatMsFromBpm(bpm = DEFAULT_BPM) {
  return 60000 / clampBpm(bpm);
}

export function beatSeconds(beatMs = BEAT_MS) {
  return beatMs / 1000;
}

export function beatSecondsFromBpm(bpm = DEFAULT_BPM) {
  return beatMsFromBpm(bpm) / 1000;
}

export function beepSchedule(startAt, beatS = beatSeconds(), count = BEEP_COUNT) {
  const times = [];
  for (let i = 0; i < count; i++) times.push(startAt + i * beatS);
  return times;
}

export function lastBeepTime(startAt, beatS = beatSeconds(), count = BEEP_COUNT) {
  return startAt + (count - 1) * beatS;
}

export function targetOffsetSeconds(beatS = beatSeconds(), targetBeats = TARGET_BEATS_AFTER_LAST_BEEP) {
  return clampCount(targetBeats) * beatS;
}

export function scoreMilliseconds(clapTime, targetTime) {
  return Math.round((clapTime - targetTime) * 1000);
}

export function formatScore(scoreMs) {
  const n = Math.round(Number(scoreMs) || 0);
  if (n > 0) return "+" + n + " ms";
  return n + " ms";
}

export function classifyResult({ heardClap, scoreMs, beatMs = BEAT_MS, targetBeats = TARGET_BEATS_AFTER_LAST_BEEP }) {
  if (!heardClap) {
    return { kind: "miss", label: "No clap", detail: "No clap was heard in time." };
  }
  const score = Math.round(Number(scoreMs) || 0);
  const tooEarlyMs = -TOO_EARLY_BEATS * (Number(beatMs) || BEAT_MS);
  if (score <= tooEarlyMs) {
    const beatName = clampCount(targetBeats) === COUNT_EIGHT ? "eighth" : "fourth";
    return { kind: "too-early", label: "Too early", detail: "That clap came before the silent " + beatName + " beat." };
  }
  if (Math.abs(score) <= ON_TIME_MS) {
    return { kind: "hit", label: "Right on the money", detail: "The clap landed on the beat." };
  }
  if (score < 0) {
    return { kind: "early", label: "Early", detail: "The clap came before the beat." };
  }
  return { kind: "late", label: "Late", detail: "The clap came after the beat." };
}

export function finiteLatency(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

export function outputLatencySeconds(ctx, fallback = DEFAULT_OUTPUT_LATENCY_S) {
  if (!ctx) return fallback;
  const output = finiteLatency(ctx.outputLatency, NaN);
  if (Number.isFinite(output) && output > 0) return output;
  const base = finiteLatency(ctx.baseLatency, NaN);
  if (Number.isFinite(base) && base > 0) return base;
  return fallback;
}

export function inputLatencySeconds(track, fallback = DEFAULT_INPUT_LATENCY_S) {
  try {
    const settings = track && track.getSettings ? track.getSettings() : null;
    const latency = settings ? finiteLatency(settings.latency, NaN) : NaN;
    if (Number.isFinite(latency) && latency > 0 && latency < 0.25) return latency;
  } catch {}
  return fallback;
}

export function median(values) {
  const nums = values.filter((value) => Number.isFinite(value)).slice().sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  if (nums.length % 2) return nums[mid];
  return (nums[mid - 1] + nums[mid]) / 2;
}

export function matchBeepOnsets(beepTimes, onsetTimes) {
  const delays = [];
  const used = new Set();
  for (const beep of beepTimes) {
    let best = -1;
    let bestDelay = Infinity;
    for (let i = 0; i < onsetTimes.length; i++) {
      if (used.has(i)) continue;
      const delay = onsetTimes[i] - beep;
      if (delay < BEEP_MATCH_MIN_S || delay > BEEP_MATCH_MAX_S) continue;
      if (delay < bestDelay) {
        bestDelay = delay;
        best = i;
      }
    }
    if (best >= 0) {
      used.add(best);
      delays.push(bestDelay);
    }
  }
  return delays;
}

export function roundTripFromBeeps(beepTimes, onsetTimes) {
  const delays = matchBeepOnsets(beepTimes, onsetTimes);
  if (delays.length < 2) return null;
  return median(delays);
}

export function listenWindow({
  lastBeepScheduled,
  beatS = beatSeconds(),
  targetBeats = TARGET_BEATS_AFTER_LAST_BEEP,
  roundTripS = null,
  outputLatencyS = DEFAULT_OUTPUT_LATENCY_S,
  inputLatencyS = DEFAULT_INPUT_LATENCY_S
}) {
  const targetOffset = targetOffsetSeconds(beatS, targetBeats);
  const output = finiteLatency(outputLatencyS, DEFAULT_OUTPUT_LATENCY_S);
  const input = finiteLatency(inputLatencyS, DEFAULT_INPUT_LATENCY_S);
  const measured = Number.isFinite(roundTripS) && roundTripS > 0 ? roundTripS : null;
  const pathDelay = measured != null ? measured : output + input;
  const targetMic = lastBeepScheduled + pathDelay + targetOffset;
  const listenFrom = lastBeepScheduled + Math.max(LISTEN_AFTER_LAST_BEEP_S, (measured || output) + BEEP_DURATION_S + 0.08);
  const listenUntil = targetMic + WINDOW_AFTER_TARGET_BEATS * beatS;
  return { targetMic, listenFrom, listenUntil, pathDelay, usedMeasuredRoundTrip: measured != null };
}

export function rmsFromSamples(samples) {
  if (!samples || !samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

export function peakAndIndex(samples) {
  let peak = 0;
  let index = 0;
  if (!samples || !samples.length) return { peak, index };
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) {
      peak = a;
      index = i;
    }
  }
  return { peak, index };
}

export function createOnsetState() {
  return {
    noiseRms: 0.012,
    prevRms: 0,
    lastOnsetTime: -Infinity
  };
}

function readFrame(frame) {
  return {
    time: Number(frame.time) || 0,
    rms: Math.max(0, Number(frame.rms) || 0),
    peak: Math.max(0, Number(frame.peak) || 0),
    peakIndex: Math.max(0, Number(frame.peakIndex) || 0),
    sampleRate: Math.max(1, Number(frame.sampleRate) || 48000)
  };
}

function considerTransient(state, frame, limits) {
  const { time, rms, peak, peakIndex, sampleRate } = readFrame(frame);
  const onsetTime = time + peakIndex / sampleRate;
  const threshold = Math.max(limits.minRms, state.noiseRms * limits.ratio);
  const rose = rms >= state.prevRms * limits.rise || state.prevRms < limits.minRms * 0.45;
  const crest = peak / Math.max(rms, 1e-6);
  const loud = rms >= threshold && peak >= limits.minPeak && crest >= limits.minCrest;
  const ready = onsetTime - state.lastOnsetTime >= REFRACTORY_S;
  let onset = null;
  if (loud && rose && ready) {
    onset = { time: onsetTime, rms, peak };
    state.lastOnsetTime = onsetTime;
  } else if (rms < threshold) {
    state.noiseRms = state.noiseRms * 0.92 + rms * 0.08;
  }
  state.prevRms = rms;
  return onset;
}

export function considerOnset(state, frame) {
  return considerTransient(state, frame, {
    minRms: MIN_ONSET_RMS,
    minPeak: MIN_ONSET_PEAK,
    minCrest: 1,
    ratio: ONSET_RATIO,
    rise: ONSET_RISE
  });
}

export function considerClap(state, frame) {
  return considerTransient(state, frame, {
    minRms: CLAP_MIN_RMS,
    minPeak: CLAP_MIN_PEAK,
    minCrest: CLAP_CREST_MIN,
    ratio: CLAP_ONSET_RATIO,
    rise: CLAP_ONSET_RISE
  });
}

export function detectOnsetsFromFrames(frames) {
  const state = createOnsetState();
  const onsets = [];
  for (const frame of frames) {
    const onset = considerOnset(state, frame);
    if (onset) onsets.push(onset);
  }
  return onsets;
}

export function detectClapsFromFrames(frames) {
  const state = createOnsetState();
  const claps = [];
  for (const frame of frames) {
    const clap = considerClap(state, frame);
    if (clap) claps.push(clap);
  }
  return claps;
}

export function framesFromSamples(samples, sampleRate, startTime = 0, hop = 128) {
  const frames = [];
  for (let offset = 0; offset < samples.length; offset += hop) {
    const slice = samples.subarray(offset, Math.min(samples.length, offset + hop));
    const { peak, index } = peakAndIndex(slice);
    frames.push({
      time: startTime + offset / sampleRate,
      rms: rmsFromSamples(slice),
      peak,
      peakIndex: index,
      sampleRate
    });
  }
  return frames;
}

export function synthesizeSilence(sampleRate, seconds) {
  return new Float32Array(Math.max(0, Math.round(sampleRate * seconds)));
}

export function synthesizeBeep(sampleRate, seconds = BEEP_DURATION_S, peak = BEEP_GAIN, freq = BEEP_HZ) {
  const length = Math.max(1, Math.round(sampleRate * seconds));
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, t / 0.006);
    const release = Math.min(1, (seconds - t) / 0.012);
    samples[i] = Math.sin(2 * Math.PI * freq * t) * peak * attack * Math.max(0, release);
  }
  return samples;
}

export function beepLoudnessIncreaseDb(nextGain = BEEP_GAIN, previousGain = BEEP_GAIN_PREVIOUS) {
  return 20 * Math.log10(nextGain / previousGain);
}

export function synthesizeClap(sampleRate, seconds = 0.04, peak = 0.7) {
  const length = Math.max(1, Math.round(sampleRate * seconds));
  const samples = new Float32Array(length);
  let state = 0.17;
  for (let i = 0; i < length; i++) {
    const env = Math.exp(-i / (sampleRate * 0.008));
    state = state * 0.35 + ((((i * 47) % 17) / 8) - 1) * 0.65;
    samples[i] = state * env * peak;
  }
  samples[0] = peak;
  return samples;
}

export function concatSamples(parts) {
  let length = 0;
  for (const part of parts) length += part.length;
  const out = new Float32Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function placeClap(totalSeconds, clapAtSeconds, sampleRate, peak = 0.72) {
  const total = Math.max(1, Math.round(totalSeconds * sampleRate));
  const samples = new Float32Array(total);
  const clap = synthesizeClap(sampleRate, 0.045, peak);
  const start = Math.max(0, Math.round(clapAtSeconds * sampleRate));
  if (start >= total) return samples;
  const end = Math.min(total, start + clap.length);
  samples.set(clap.subarray(0, end - start), start);
  return samples;
}
