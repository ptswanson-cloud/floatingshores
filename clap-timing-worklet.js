class ClapTimingProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || !channel.length) return true;
    let sum = 0;
    let peak = 0;
    let peakIndex = 0;
    for (let i = 0; i < channel.length; i++) {
      const value = channel[i];
      const abs = value < 0 ? -value : value;
      sum += value * value;
      if (abs > peak) {
        peak = abs;
        peakIndex = i;
      }
    }
    this.port.postMessage({
      time: currentTime,
      rms: Math.sqrt(sum / channel.length),
      peak,
      peakIndex,
      sampleRate
    });
    return true;
  }
}

registerProcessor("clap-timing", ClapTimingProcessor);
