// Synthesized sound: no audio files, everything is WebAudio oscillators
// and filtered noise. The engine hum tracks speed, the skid noise tracks
// drift, and short blips cover lights, laps and the finish fanfare.
// Audio starts on the first user gesture, as browsers require.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();

    const noiseLength = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1400;
    band.Q.value = 0.7;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(band);
    band.connect(skidGain);
    skidGain.connect(master);
    noise.start();
    return true;
  }

  function blip(freq, seconds, type, volume, when) {
    if (!ctx) return;
    const t = ctx.currentTime + (when ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  return {
    /** Call on any key press or click so the context may start. */
    unlock() {
      ensure();
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    get muted() {
      return muted;
    },
    /** Continuous engine + skid levels from the player's car. */
    drive(speedRatio, drifting, boosting, racing) {
      if (!ctx) return;
      const rpm = 55 + speedRatio * 210;
      engineOsc.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.05);
      engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 3, ctx.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(racing ? 0.05 + speedRatio * 0.05 : 0.015, ctx.currentTime, 0.08);
      skidGain.gain.setTargetAtTime(drifting ? 0.16 : 0, ctx.currentTime, 0.05);
      if (boosting && Math.random() < 0.2) blip(320 + speedRatio * 300, 0.08, 'sawtooth', 0.03);
    },
    light() {
      blip(440, 0.16, 'square', 0.12);
    },
    go() {
      blip(880, 0.4, 'square', 0.16);
      blip(1174, 0.4, 'square', 0.1, 0.02);
    },
    lap() {
      blip(784, 0.12, 'triangle', 0.14);
      blip(1046, 0.18, 'triangle', 0.14, 0.09);
    },
    finalLap() {
      blip(659, 0.12, 'triangle', 0.15);
      blip(880, 0.12, 'triangle', 0.15, 0.1);
      blip(1318, 0.24, 'triangle', 0.15, 0.2);
    },
    scrape() {
      blip(180, 0.09, 'sawtooth', 0.07);
    },
    click() {
      blip(620, 0.06, 'triangle', 0.1);
    },
    fanfare() {
      const notes = [523, 659, 784, 1046, 784, 1046, 1318];
      notes.forEach((freq, i) => blip(freq, 0.22, 'triangle', 0.14, i * 0.13));
    },
  };
}
