import assert from "node:assert/strict";
import test from "node:test";
import {
  EXCITATIONS,
  HARMONIC_COUNT,
  PEAK_LIMIT,
  allFinite,
  betweenHarmonicEnergy,
  clampParams,
  estimateFundamental,
  extractAlignedWindow,
  harmonicSpectrum,
  partialAmplitudes,
  peakAbs,
  renderTone,
  risingZeroCrossings,
  rms,
  scopeTriggerIndex,
  scopeWindowSeconds,
  spectralDistance,
  startingParams
} from "./tone-lab.mjs";

const RATE = 44100;

function steadySlice(samples) {
  const fade = Math.round(0.02 * RATE);
  return samples.subarray(fade, samples.length - fade);
}

function render(params, seconds = 0.4) {
  return renderTone(params, { sampleRate: RATE, seconds, fadeMs: 8, seed: 7 });
}

function spectrumOf(params) {
  const samples = steadySlice(render({ ...params, noise: 0 }, 0.5));
  return harmonicSpectrum(samples, RATE, params.pitch, HARMONIC_COUNT);
}

test("the fundamental matches the chosen pitch", () => {
  for (const pitch of [196, 261.63, 440, 659.25]) {
    const params = startingParams("lip-buzz");
    params.pitch = pitch;
    params.noise = 0;
    const samples = steadySlice(render(params, 0.55));
    const found = estimateFundamental(samples, RATE, pitch * 0.7, pitch * 1.4);
    assert.ok(Math.abs(found - pitch) <= 2.5, pitch + " vs " + found);
  }
});

test("the held note is steady", () => {
  const params = startingParams("cane-reed");
  params.noise = 0;
  params.volume = 0.7;
  const samples = render(params, 0.6);
  const fade = Math.round(0.03 * RATE);
  const window = Math.round(0.05 * RATE);
  const levels = [];
  for (let start = fade; start + window < samples.length - fade; start += window) {
    levels.push(rms(samples, start, start + window));
  }
  const mean = levels.reduce((sum, value) => sum + value, 0) / levels.length;
  assert.ok(mean > 0.02, String(mean));
  for (const level of levels) {
    assert.ok(Math.abs(level - mean) / mean < 0.04, levels.join(","));
  }
});

test("each control changes the spectrum as expected", () => {
  const base = startingParams("free-reed");
  base.noise = 0;
  base.pitch = 220;
  const baseSpec = spectrumOf(base);

  const higher = { ...base, pitch: 330, harmonics: base.harmonics.slice(), peaks: base.peaks.map((p) => ({ ...p })) };
  const highSamples = steadySlice(render({ ...higher, noise: 0 }, 0.5));
  const found = estimateFundamental(highSamples, RATE, 250, 420);
  assert.ok(Math.abs(found - 330) <= 2.5, String(found));

  const quiet = render({ ...base, volume: 0.2, noise: 0 });
  const loud = render({ ...base, volume: 0.9, noise: 0 });
  assert.ok(rms(steadySlice(loud)) > rms(steadySlice(quiet)) * 1.6);

  const dark = spectrumOf({ ...base, rolloff: 0.95 });
  const bright = spectrumOf({ ...base, rolloff: 0.02 });
  const highRatio = (spec) => (spec[5] + spec[6] + spec[7]) / (spec[0] + spec[1] + 1e-9);
  assert.ok(highRatio(bright) > highRatio(dark) * 1.4, highRatio(bright) + " vs " + highRatio(dark));

  const raised = {
    ...base,
    harmonics: base.harmonics.map((value, i) => (i === 3 ? 1 : value * 0.35))
  };
  const lowered = {
    ...base,
    harmonics: base.harmonics.map((value, i) => (i === 3 ? 0.05 : value))
  };
  const raisedSpec = spectrumOf(raised);
  const loweredSpec = spectrumOf(lowered);
  assert.ok(raisedSpec[3] > loweredSpec[3] * 2, raisedSpec[3] + " vs " + loweredSpec[3]);

  const peakOn = {
    ...base,
    rolloff: 0,
    harmonics: [1, 1, 1, 1, 1, 1, 1, 1],
    peaks: [
      { freq: 880, q: 8 },
      { freq: 4000, q: 0.6 }
    ]
  };
  const peakOff = {
    ...peakOn,
    peaks: [
      { freq: 300, q: 8 },
      { freq: 4000, q: 0.6 }
    ]
  };
  const onSpec = spectrumOf(peakOn);
  const offSpec = spectrumOf(peakOff);
  assert.ok(onSpec[3] > offSpec[3] * 1.25, onSpec[3] + " vs " + offSpec[3]);

  const wide = spectrumOf({
    ...peakOn,
    peaks: [
      { freq: 880, q: 1.2 },
      { freq: 4000, q: 0.6 }
    ]
  });
  const narrow = spectrumOf({
    ...peakOn,
    peaks: [
      { freq: 880, q: 10 },
      { freq: 4000, q: 0.6 }
    ]
  });
  assert.ok(narrow[3] > wide[3] * 1.15, narrow[3] + " vs " + wide[3]);

  const dry = steadySlice(render({ ...base, noise: 0 }, 0.5));
  const wet = steadySlice(render({ ...base, noise: 0.85 }, 0.5));
  const dryBetween = betweenHarmonicEnergy(dry, RATE, base.pitch);
  const wetBetween = betweenHarmonicEnergy(wet, RATE, base.pitch);
  assert.ok(wetBetween > dryBetween * 2.2, wetBetween + " vs " + dryBetween);

  assert.ok(spectralDistance(baseSpec, spectrumOf(startingParams("air-jet"))) > 0.05);
});

test("excitation types have clearly different starting spectra", () => {
  const spectra = EXCITATIONS.map((excitation) => {
    const params = startingParams(excitation);
    params.pitch = 246.94;
    params.noise = 0;
    params.volume = 0.6;
    return spectrumOf(params);
  });
  for (let i = 0; i < spectra.length; i++) {
    for (let j = i + 1; j < spectra.length; j++) {
      const distance = spectralDistance(spectra[i], spectra[j]);
      assert.ok(distance > 0.04, EXCITATIONS[i] + " vs " + EXCITATIONS[j] + " = " + distance);
    }
  }
  const flute = spectra[EXCITATIONS.indexOf("air-jet")];
  const brass = spectra[EXCITATIONS.indexOf("lip-buzz")];
  const fluteHigh = (flute[3] + flute[4] + flute[5]) / (flute[0] + 1e-9);
  const brassHigh = (brass[3] + brass[4] + brass[5]) / (brass[0] + 1e-9);
  assert.ok(brassHigh > fluteHigh * 2, brassHigh + " vs " + fluteHigh);
});

test("slider extremes stay finite, unclipped, and bounded", () => {
  const extremes = [];
  for (const excitation of EXCITATIONS) {
    for (const pitch of [130.81, 1046.5]) {
      for (const volume of [0, 1]) {
        for (const rolloff of [0, 1]) {
          for (const noise of [0, 1]) {
            extremes.push(clampParams({
              excitation,
              pitch,
              volume,
              rolloff,
              noise,
              harmonics: [1, 1, 1, 1, 1, 1, 1, 1],
              peaks: [
                { freq: 180, q: 14 },
                { freq: 4800, q: 14 }
              ]
            }));
            extremes.push(clampParams({
              excitation,
              pitch,
              volume,
              rolloff,
              noise,
              harmonics: [0, 0, 0, 0, 0, 0, 0, 0],
              peaks: [
                { freq: 4800, q: 0.5 },
                { freq: 180, q: 0.5 }
              ]
            }));
          }
        }
      }
    }
  }

  for (const params of extremes) {
    const samples = render(params, 0.2);
    assert.equal(allFinite(samples), true);
    const peak = peakAbs(samples);
    assert.ok(peak <= PEAK_LIMIT + 1e-6, String(peak));
    assert.ok(peak < 0.95, String(peak));
    const level = rms(samples);
    assert.ok(Number.isFinite(level));
    assert.ok(level <= PEAK_LIMIT, String(level));
    const amps = partialAmplitudes(params);
    for (const amp of amps) assert.equal(Number.isFinite(amp), true);
  }
});

function sineBuffer(length, rate, freq, startSample, amp = 0.4) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * freq * (i + startSample)) / rate);
  }
  return out;
}

function harmonicBuffer(length, rate, freq, startSample, partials) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = (i + startSample) / rate;
    let sample = 0;
    for (let h = 0; h < partials.length; h++) {
      sample += partials[h] * Math.sin(2 * Math.PI * (h + 1) * freq * t);
    }
    out[i] = sample;
  }
  return out;
}

function windowDistance(a, b) {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum / n);
}

test("scope window stays near 10 ms and opens up at the lowest pitch", () => {
  const mid = scopeWindowSeconds(440);
  const high = scopeWindowSeconds(1046.5);
  const low = scopeWindowSeconds(130.81);
  assert.ok(Math.abs(mid - 0.01) < 1e-9, String(mid));
  assert.ok(Math.abs(high - 0.01) < 1e-9, String(high));
  assert.ok(low > 0.01, String(low));
  assert.ok(low < 0.016, String(low));
  assert.ok(low * 130.81 >= 1.65, String(low * 130.81));
});

test("a sine trigger lands on a rising zero crossing", () => {
  const pitch = 440;
  const samples = sineBuffer(2048, RATE, pitch, 37);
  const windowSamples = scopeWindowSeconds(pitch) * RATE;
  const trigger = scopeTriggerIndex(samples, RATE, pitch, windowSamples);
  const prev = samples[Math.floor(trigger)] ?? 0;
  const next = samples[Math.min(samples.length - 1, Math.ceil(trigger))] ?? 0;
  assert.ok(prev <= 0.02, String(prev));
  assert.ok(next >= -0.02, String(next));
  const crossings = risingZeroCrossings(samples, trigger - 2, trigger + 2);
  assert.ok(crossings.some((crossing) => Math.abs(crossing - trigger) < 1.2), String(trigger));
});

test("aligned windows stay still when the buffer slides", () => {
  const pitch = 246.94;
  const windowSeconds = scopeWindowSeconds(pitch);
  const offsets = [0, 19, 53, 110, 240];
  const waves = offsets.map((offset) => {
    const samples = sineBuffer(2048, RATE, pitch, offset);
    return extractAlignedWindow(samples, RATE, pitch, windowSeconds);
  });
  for (let i = 1; i < waves.length; i++) {
    const distance = windowDistance(waves[0], waves[i]);
    assert.ok(distance < 0.02, offsets[i] + " drifted by " + distance);
  }
});

test("complex harmonics that cross zero several times still lock to the pitch", () => {
  const pitch = 220;
  const partials = [0.42, 1, 0.38, 0.86, 0.3, 0.72, 0.24, 0.58];
  const probe = harmonicBuffer(2048, RATE, pitch, 0, partials);
  const period = RATE / pitch;
  const crossings = risingZeroCrossings(probe, 1, Math.round(period * 3));
  assert.ok(crossings.length >= 6, "expected several crossings, got " + crossings.length);

  const windowSeconds = scopeWindowSeconds(pitch);
  const offsets = [0, 11, 40, 87, 160];
  const waves = offsets.map((offset) => {
    const samples = harmonicBuffer(2048, RATE, pitch, offset, partials);
    return extractAlignedWindow(samples, RATE, pitch, windowSeconds);
  });
  for (let i = 1; i < waves.length; i++) {
    const distance = windowDistance(waves[0], waves[i]);
    assert.ok(distance < 0.03, offsets[i] + " drifted by " + distance);
  }
  assert.ok(rms(waves[0]) > 0.1, String(rms(waves[0])));
});

test("rendered cane-reed output aligns across shifted analyser buffers", () => {
  const params = startingParams("cane-reed");
  params.pitch = 196;
  params.noise = 0;
  params.volume = 0.7;
  const rendered = renderTone(params, { sampleRate: RATE, seconds: 0.35, fadeMs: 8, seed: 3 });
  const start = Math.round(0.05 * RATE);
  const windowSeconds = scopeWindowSeconds(params.pitch);
  const waves = [0, 23, 61, 140].map((offset) => {
    const slice = rendered.subarray(start + offset, start + offset + 2048);
    return extractAlignedWindow(slice, RATE, params.pitch, windowSeconds);
  });
  for (let i = 1; i < waves.length; i++) {
    const distance = windowDistance(waves[0], waves[i]);
    assert.ok(distance < 0.04, "offset drift " + distance);
  }
});
