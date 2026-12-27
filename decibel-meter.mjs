export const DEFAULT_THRESHOLD_DB = 80;
export const THRESHOLD_MIN_DB = 50;
export const THRESHOLD_MAX_DB = 110;
export const DEFAULT_OFFSET_DB = 100;
export const OFFSET_MIN_DB = 70;
export const OFFSET_MAX_DB = 130;
export const DISPLAY_MIN_DB = 20;
export const DISPLAY_MAX_DB = 120;

export const FRAME_MS = 50;
export const MEDIAN_FRAMES = 7;
export const ATTACK_MS = 500;
export const RELEASE_HOLD_MS = 400;
export const HYSTERESIS_DB = 3;
export const DISPLAY_SMOOTH = 1;

export const BUZZ_PULSE_MS = 780;
export const LISTEN_GAP_MS = 280;
export const LISTEN_SETTLE_MS = 60;
export const QUIET_LISTEN_WINDOWS = 1;

export const STORAGE_THRESHOLD = "floatingshores-decibel-meter-threshold";
export const STORAGE_OFFSET = "floatingshores-decibel-meter-offset";

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function clampThreshold(value) {
  return Math.round(clamp(value, THRESHOLD_MIN_DB, THRESHOLD_MAX_DB));
}

export function clampOffset(value) {
  return Math.round(clamp(value, OFFSET_MIN_DB, OFFSET_MAX_DB) * 10) / 10;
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

export function rmsToDbFs(rms) {
  const safe = Math.max(Number(rms) || 0, 1e-8);
  return 20 * Math.log10(safe);
}

export function rmsToApproxDb(rms, offsetDb) {
  const offset = offsetDb == null ? DEFAULT_OFFSET_DB : offsetDb;
  return rmsToDbFs(rms) + offset;
}

export function approxDbToRms(db, offsetDb) {
  const offset = offsetDb == null ? DEFAULT_OFFSET_DB : offsetDb;
  return Math.pow(10, (db - offset) / 20);
}

export function offsetFromReference(rms, referenceDb) {
  return clampOffset(referenceDb - rmsToDbFs(rms));
}

export function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function createMeterState() {
  return {
    displayDb: null,
    window: [],
    filteredDb: null,
    overMs: 0,
    underMs: 0,
    alarming: false,
    silenced: false,
    buzzPhaseMs: 0,
    listenSamples: [],
    listenElapsedMs: 0,
    quietListenWindows: 0,
    lastListenMedian: null
  };
}

export function cycleMs() {
  return BUZZ_PULSE_MS + LISTEN_GAP_MS;
}

export function alarmPhase(state) {
  if (!state.alarming) {
    return { listening: false, buzzing: false, phaseMs: 0 };
  }
  const phaseMs = state.buzzPhaseMs % cycleMs();
  const listening = phaseMs >= BUZZ_PULSE_MS;
  const buzzing = !state.silenced && !listening;
  return { listening, buzzing, phaseMs };
}

function pushWindow(state, db) {
  state.window.push(db);
  if (state.window.length > MEDIAN_FRAMES) state.window.shift();
  state.filteredDb = median(state.window);
}

function updateDisplay(state, db) {
  if (state.displayDb == null || DISPLAY_SMOOTH >= 1) state.displayDb = db;
  else state.displayDb += (db - state.displayDb) * DISPLAY_SMOOTH;
}

function releaseAlarm(state) {
  state.alarming = false;
  state.silenced = false;
  state.overMs = 0;
  state.underMs = 0;
  state.buzzPhaseMs = 0;
  state.listenSamples = [];
  state.listenElapsedMs = 0;
  state.quietListenWindows = 0;
}

function startAlarm(state) {
  state.alarming = true;
  state.silenced = false;
  state.underMs = 0;
  state.buzzPhaseMs = 0;
  state.listenSamples = [];
  state.listenElapsedMs = 0;
  state.quietListenWindows = 0;
  state.lastListenMedian = null;
}

export function silenceAlarm(state) {
  if (!state.alarming) return state;
  state.silenced = true;
  return state;
}

export function stepMeter(state, instantDb, dtMs, thresholdDb) {
  const dt = Math.max(0, Number(dtMs) || 0);
  const threshold = clampThreshold(thresholdDb);
  const db = clamp(instantDb, DISPLAY_MIN_DB, DISPLAY_MAX_DB);
  updateDisplay(state, db);

  const phase = alarmPhase(state);
  const releaseDb = threshold - HYSTERESIS_DB;

  if (state.alarming) {
    state.buzzPhaseMs += dt;
    const nextPhase = alarmPhase(state);

    if (nextPhase.listening) {
      state.listenElapsedMs += dt;
      if (state.listenElapsedMs >= LISTEN_SETTLE_MS) {
        state.listenSamples.push(db);
      }
    } else if (phase.listening && !nextPhase.listening) {
      const listenMedian = state.listenSamples.length
        ? median(state.listenSamples)
        : state.filteredDb;
      state.lastListenMedian = listenMedian;
      state.listenSamples = [];
      state.listenElapsedMs = 0;
      if (listenMedian < releaseDb) {
        state.quietListenWindows += 1;
        if (state.quietListenWindows >= QUIET_LISTEN_WINDOWS) {
          releaseAlarm(state);
        }
      } else {
        state.quietListenWindows = 0;
      }
    }

    if (state.silenced && state.filteredDb != null && state.filteredDb < releaseDb) {
      state.underMs += dt;
      if (state.underMs >= RELEASE_HOLD_MS) releaseAlarm(state);
    } else if (state.silenced) {
      state.underMs = 0;
    }

    pushWindow(state, db);
    return snapshot(state, threshold);
  }

  pushWindow(state, db);
  const filtered = state.filteredDb;

  if (filtered >= threshold) {
    state.overMs += dt;
    state.underMs = 0;
    if (state.overMs >= ATTACK_MS) startAlarm(state);
  } else {
    state.overMs = 0;
  }

  return snapshot(state, threshold);
}

export function snapshot(state, thresholdDb) {
  const threshold = clampThreshold(thresholdDb);
  const phase = alarmPhase(state);
  return {
    displayDb: state.displayDb,
    filteredDb: state.filteredDb,
    alarming: state.alarming,
    silenced: state.silenced,
    buzzing: phase.buzzing,
    listening: phase.listening,
    overThreshold: state.filteredDb != null && state.filteredDb >= threshold,
    lastListenMedian: state.lastListenMedian
  };
}

export function processSamples(state, samples, dtMs, thresholdDb, offsetDb) {
  const rms = rmsFromSamples(samples);
  const db = rmsToApproxDb(rms, offsetDb);
  return { rms, db, ...stepMeter(state, db, dtMs, thresholdDb) };
}

export function mixBuzzer(roomSamples, buzzing, buzzerRms) {
  if (!buzzing) return roomSamples;
  const amp = (buzzerRms == null ? 0.08 : buzzerRms) * Math.SQRT2;
  const out = new Float32Array(roomSamples.length);
  for (let i = 0; i < roomSamples.length; i++) {
    const buzz = amp * Math.sin((2 * Math.PI * 880 * i) / 48000);
    const mixed = roomSamples[i] + buzz;
    out[i] = mixed > 1 ? 1 : mixed < -1 ? -1 : mixed;
  }
  return out;
}

export function synthesizeTone(options) {
  const opts = options || {};
  const sampleRate = opts.sampleRate || 48000;
  const seconds = opts.seconds == null ? 0.05 : opts.seconds;
  const rms = opts.rms == null ? 0.01 : opts.rms;
  const freq = opts.freq || 440;
  const n = Math.max(1, Math.round(seconds * sampleRate));
  const amp = rms * Math.SQRT2;
  const out = new Float32Array(n);
  const start = opts.startSample || 0;
  for (let i = 0; i < n; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * freq * (i + start)) / sampleRate);
  }
  return out;
}

export function synthesizeSpike(options) {
  const opts = options || {};
  const sampleRate = opts.sampleRate || 48000;
  const seconds = opts.seconds == null ? 0.05 : opts.seconds;
  const peak = opts.peak == null ? 0.7 : opts.peak;
  const n = Math.max(1, Math.round(seconds * sampleRate));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const env = Math.exp(-i / (sampleRate * 0.008));
    out[i] = peak * env * (i % 2 === 0 ? 1 : -1);
  }
  return out;
}

export function concatSamples(parts) {
  let n = 0;
  for (const part of parts) n += part.length;
  const out = new Float32Array(n);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function framesFromSamples(samples, sampleRate, frameMs) {
  const hop = Math.max(1, Math.round(((frameMs || FRAME_MS) / 1000) * sampleRate));
  const frames = [];
  for (let start = 0; start + hop <= samples.length; start += hop) {
    frames.push(samples.subarray(start, start + hop));
  }
  return frames;
}

export function runSampleTimeline(samples, options) {
  const opts = options || {};
  const sampleRate = opts.sampleRate || 48000;
  const frameMs = opts.frameMs || FRAME_MS;
  const thresholdDb = opts.thresholdDb == null ? DEFAULT_THRESHOLD_DB : opts.thresholdDb;
  const offsetDb = opts.offsetDb == null ? DEFAULT_OFFSET_DB : opts.offsetDb;
  const buzzerRms = opts.buzzerRms;
  const state = opts.state || createMeterState();
  const frames = framesFromSamples(samples, sampleRate, frameMs);
  const history = [];
  for (const frame of frames) {
    const phase = alarmPhase(state);
    const heard = mixBuzzer(frame, phase.buzzing, buzzerRms);
    const result = processSamples(state, heard, frameMs, thresholdDb, offsetDb);
    history.push(result);
  }
  return { state, history, last: history[history.length - 1] || snapshot(state, thresholdDb) };
}
