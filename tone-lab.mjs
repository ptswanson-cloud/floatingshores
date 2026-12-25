export const HARMONIC_COUNT = 8;
export const PEAK_COUNT = 2;
export const FADE_MS = 8;
export const PEAK_LIMIT = 0.62;
export const PITCH_MIN = 130.81;
export const PITCH_MAX = 1046.5;

export const EXCITATIONS = ["free-reed", "lip-buzz", "air-jet", "cane-reed"];

export const EXCITATION_LABELS = {
  "free-reed": "Free reed",
  "lip-buzz": "Lip buzz",
  "air-jet": "Air jet",
  "cane-reed": "Cane reed"
};

const STARTING = {
  "free-reed": {
    rolloff: 0.22,
    harmonics: [1, 0.86, 0.74, 0.58, 0.5, 0.36, 0.28, 0.2],
    peaks: [
      { freq: 1100, q: 3.2 },
      { freq: 2700, q: 4.1 }
    ],
    noise: 0.07
  },
  "lip-buzz": {
    rolloff: 0.12,
    harmonics: [1, 0.94, 0.86, 0.78, 0.7, 0.62, 0.54, 0.46],
    peaks: [
      { freq: 750, q: 2.4 },
      { freq: 1700, q: 3.0 }
    ],
    noise: 0.04
  },
  "air-jet": {
    rolloff: 0.78,
    harmonics: [1, 0.22, 0.07, 0.03, 0.015, 0.01, 0.008, 0.005],
    peaks: [
      { freq: 680, q: 1.8 },
      { freq: 1500, q: 1.6 }
    ],
    noise: 0.2
  },
  "cane-reed": {
    rolloff: 0.26,
    harmonics: [0.42, 1, 0.38, 0.86, 0.3, 0.72, 0.24, 0.58],
    peaks: [
      { freq: 1450, q: 4.4 },
      { freq: 3100, q: 5.2 }
    ],
    noise: 0.05
  }
};

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function hzToMidi(hz) {
  return 69 + 12 * Math.log2(hz / 440);
}

export function noteName(hz) {
  const midi = Math.round(hzToMidi(hz));
  const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  const name = names[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return name + octave;
}

export function startingParams(excitation, keep) {
  const type = EXCITATIONS.includes(excitation) ? excitation : "free-reed";
  const start = STARTING[type];
  const prev = keep || {};
  return clampParams({
    excitation: type,
    pitch: prev.pitch == null ? 440 : prev.pitch,
    volume: prev.volume == null ? 0.55 : prev.volume,
    rolloff: start.rolloff,
    harmonics: start.harmonics.slice(),
    peaks: start.peaks.map((peak) => ({ freq: peak.freq, q: peak.q })),
    noise: start.noise
  });
}

export function clampParams(params) {
  const src = params || {};
  const harmonics = [];
  const rawHarmonics = Array.isArray(src.harmonics) ? src.harmonics : [];
  for (let i = 0; i < HARMONIC_COUNT; i++) {
    harmonics.push(clamp(rawHarmonics[i] == null ? 0 : rawHarmonics[i], 0, 1));
  }
  const peaks = [];
  const rawPeaks = Array.isArray(src.peaks) ? src.peaks : [];
  for (let i = 0; i < PEAK_COUNT; i++) {
    const peak = rawPeaks[i] || {};
    peaks.push({
      freq: clamp(peak.freq == null ? 1000 : peak.freq, 180, 4800),
      q: clamp(peak.q == null ? 2 : peak.q, 0.5, 14)
    });
  }
  const excitation = EXCITATIONS.includes(src.excitation) ? src.excitation : "free-reed";
  return {
    excitation,
    pitch: clamp(src.pitch == null ? 440 : src.pitch, PITCH_MIN, PITCH_MAX),
    volume: clamp(src.volume == null ? 0.55 : src.volume, 0, 1),
    rolloff: clamp(src.rolloff == null ? 0.3 : src.rolloff, 0, 1),
    harmonics,
    peaks,
    noise: clamp(src.noise == null ? 0.05 : src.noise, 0, 1)
  };
}

export function formantGain(freq, peakFreq, q) {
  const width = peakFreq / Math.max(q, 0.5);
  const x = (freq - peakFreq) / width;
  return 1 + (Math.min(q, 14) * 0.42) / (1 + x * x);
}

export function partialAmplitudes(params) {
  const p = clampParams(params);
  const amps = [];
  for (let n = 1; n <= HARMONIC_COUNT; n++) {
    const rolloffGain = Math.pow(n, -p.rolloff * 2.1);
    const freq = n * p.pitch;
    let body = 1;
    for (const peak of p.peaks) body *= formantGain(freq, peak.freq, peak.q);
    amps.push(p.harmonics[n - 1] * rolloffGain * body);
  }
  return amps;
}

export function toneScale(amps) {
  let sumSq = 0;
  for (const amp of amps) sumSq += amp * amp;
  const rms = Math.sqrt(sumSq / 2);
  if (!(rms > 1e-9)) return 0;
  return 0.42 / rms;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function limitSample(sample) {
  if (!Number.isFinite(sample)) return 0;
  const shaped = Math.tanh(sample * 1.05);
  if (shaped > PEAK_LIMIT) return PEAK_LIMIT;
  if (shaped < -PEAK_LIMIT) return -PEAK_LIMIT;
  return shaped;
}

export function renderTone(params, options) {
  const p = clampParams(params);
  const opts = options || {};
  const sampleRate = opts.sampleRate || 44100;
  const seconds = opts.seconds == null ? 0.45 : opts.seconds;
  const fadeMs = opts.fadeMs == null ? FADE_MS : opts.fadeMs;
  const seed = opts.seed == null ? 1 : opts.seed;
  const amps = partialAmplitudes(p);
  const scale = toneScale(amps);
  const n = Math.max(1, Math.round(seconds * sampleRate));
  const fade = Math.max(1, Math.round((fadeMs / 1000) * sampleRate));
  const out = new Float32Array(n);
  const rand = mulberry32(seed);
  let noiseState = 0;
  const toneMix = 1 - p.noise;
  const noiseMix = p.noise;

  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    let tone = 0;
    for (let h = 0; h < HARMONIC_COUNT; h++) {
      tone += amps[h] * Math.sin(2 * Math.PI * (h + 1) * p.pitch * t);
    }
    tone *= scale;
    const white = rand() * 2 - 1;
    noiseState += 0.18 * (white - noiseState);
    let sample = (toneMix * tone + noiseMix * noiseState * 0.85) * p.volume;
    let env = 1;
    if (i < fade) env = i / fade;
    if (i >= n - fade) env = Math.min(env, (n - 1 - i) / fade);
    out[i] = limitSample(sample * env);
  }
  return out;
}

export function goertzel(samples, sampleRate, freq) {
  const w = (2 * Math.PI * freq) / sampleRate;
  const coeff = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const s0 = samples[i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const real = s1 - s2 * Math.cos(w);
  const imag = s2 * Math.sin(w);
  return Math.hypot(real, imag);
}

export function harmonicSpectrum(samples, sampleRate, pitch, count) {
  const n = count || HARMONIC_COUNT;
  const mags = [];
  for (let h = 1; h <= n; h++) mags.push(goertzel(samples, sampleRate, h * pitch));
  return mags;
}

export function rms(samples, start, end) {
  const from = start || 0;
  const to = end == null ? samples.length : end;
  let sum = 0;
  const n = Math.max(1, to - from);
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / n);
}

export function peakAbs(samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]);
    if (v > peak) peak = v;
  }
  return peak;
}

export function allFinite(samples) {
  for (let i = 0; i < samples.length; i++) {
    if (!Number.isFinite(samples[i])) return false;
  }
  return true;
}

export function estimateFundamental(samples, sampleRate, minHz, maxHz) {
  const lo = minHz || 80;
  const hi = maxHz || 1400;
  let bestHz = lo;
  let best = -1;
  for (let hz = lo; hz <= hi; hz += 0.5) {
    const mag = goertzel(samples, sampleRate, hz);
    if (mag > best) {
      best = mag;
      bestHz = hz;
    }
  }
  return bestHz;
}

export function spectralDistance(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na < 1e-18 || nb < 1e-18) return 1;
  return 1 - dot / Math.sqrt(na * nb);
}

export function betweenHarmonicEnergy(samples, sampleRate, pitch) {
  let energy = 0;
  for (let h = 1; h < HARMONIC_COUNT; h++) {
    energy += goertzel(samples, sampleRate, (h + 0.5) * pitch);
  }
  return energy;
}

export const SCOPE_WINDOW_SECONDS = 0.01;
export const SCOPE_VERTICAL = 0.72;
export const SCOPE_FFT_SIZE = 2048;
export const SCOPE_SILENCE = 1e-4;

export function scopeWindowSeconds(pitch) {
  const hz = clamp(pitch, PITCH_MIN, PITCH_MAX);
  const period = 1 / hz;
  const minSeconds = 1.7 * period;
  const maxSeconds = 12 * period;
  let seconds = SCOPE_WINDOW_SECONDS;
  if (seconds < minSeconds) seconds = minSeconds;
  if (seconds > maxSeconds) seconds = maxSeconds;
  return seconds;
}

function hann(i, n) {
  if (n <= 1) return 1;
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
}

export function sampleLinear(samples, index) {
  if (!samples.length) return 0;
  if (index <= 0) return samples[0];
  if (index >= samples.length - 1) return samples[samples.length - 1];
  const i = Math.floor(index);
  const frac = index - i;
  return samples[i] + (samples[i + 1] - samples[i]) * frac;
}

export function estimateFundamentalPhase(samples, sampleRate, pitch, start, length) {
  const from = Math.max(0, start || 0);
  const n = Math.min(length == null ? samples.length - from : length, samples.length - from);
  if (n < 8 || !(pitch > 0) || !(sampleRate > 0)) return 0;
  const omega = (2 * Math.PI * pitch) / sampleRate;
  let re = 0;
  let im = 0;
  for (let i = 0; i < n; i++) {
    const weight = hann(i, n);
    const sample = samples[from + i];
    const angle = omega * i;
    re += sample * Math.cos(angle) * weight;
    im += sample * Math.sin(angle) * weight;
  }
  return Math.atan2(re, im);
}

export function risingZeroCrossings(samples, start, end) {
  const crossings = [];
  const from = Math.max(1, Math.floor(start));
  const to = Math.min(samples.length - 1, Math.ceil(end));
  for (let i = from; i <= to; i++) {
    const prev = samples[i - 1];
    const next = samples[i];
    if (prev < 0 && next >= 0) {
      const span = next - prev;
      const frac = span === 0 ? 0 : -prev / span;
      crossings.push(i - 1 + frac);
    }
  }
  return crossings;
}

export function scopeTriggerIndex(samples, sampleRate, pitch, windowSamples) {
  const n = samples.length;
  const need = Math.max(2, Math.ceil(windowSamples) + 2);
  if (n < need + 4 || !(pitch > 0) || !(sampleRate > 0)) return 0;

  let sumSq = 0;
  for (let i = 0; i < n; i++) sumSq += samples[i] * samples[i];
  if (Math.sqrt(sumSq / n) < SCOPE_SILENCE) return 0;

  const period = sampleRate / pitch;
  const minTrigger = 1;
  const maxTrigger = n - need;
  const analysisLen = Math.min(maxTrigger, Math.max(Math.round(period * 4), 256));
  const phase = estimateFundamentalPhase(samples, sampleRate, pitch, 0, analysisLen);
  const omega = (2 * Math.PI * pitch) / sampleRate;
  let trigger = -phase / omega;
  while (trigger < minTrigger) trigger += period;
  while (trigger - period >= minTrigger) trigger -= period;
  while (trigger > maxTrigger) trigger -= period;
  if (trigger < minTrigger) trigger = minTrigger;
  if (trigger > maxTrigger) trigger = maxTrigger;

  const scanEnd = Math.min(n - 1, analysisLen + period);
  const crossings = risingZeroCrossings(samples, 1, scanEnd);
  const cycles = Math.max(1, analysisLen / period);
  const crossingsPerCycle = crossings.length / cycles;
  if (crossingsPerCycle <= 1.35) {
    let best = null;
    let bestDist = period * 0.18;
    const local = risingZeroCrossings(samples, trigger - period * 0.5, trigger + period * 0.5);
    for (const crossing of local) {
      if (crossing < minTrigger || crossing > maxTrigger) continue;
      const dist = Math.abs(crossing - trigger);
      if (dist < bestDist) {
        bestDist = dist;
        best = crossing;
      }
    }
    if (best != null) trigger = best;
  }
  return trigger;
}

export function extractAlignedWindow(samples, sampleRate, pitch, windowSeconds) {
  const seconds = windowSeconds == null ? scopeWindowSeconds(pitch) : windowSeconds;
  const windowSamples = Math.max(2, seconds * sampleRate);
  const trigger = scopeTriggerIndex(samples, sampleRate, pitch, windowSamples);
  const count = Math.max(2, Math.round(windowSamples));
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = sampleLinear(samples, trigger + (i * windowSamples) / Math.max(1, count - 1));
  }
  return out;
}
