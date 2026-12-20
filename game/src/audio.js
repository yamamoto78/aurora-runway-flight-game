// All sound is synthesised: a puttering flat-four engine, slipstream wind,
// ring chimes, cargo thuds and warning beeps. Nothing loads, nothing loops
// from a file, and the context only starts on the player's first gesture.

export function createAudio() {
  let ctx = null, engineOsc = null, engineOsc2 = null, engineGain = null;
  let windGain = null, master = null, muted = false, lastBeep = 0;

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
    master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows RPM.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 620; filter.Q.value = 2;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
    engineOsc2 = ctx.createOscillator(); engineOsc2.type = 'square'; engineOsc2.frequency.value = 28;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    engineOsc.connect(filter); engineOsc2.connect(g2); g2.connect(filter);
    filter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); engineOsc2.start();
    // Wind: filtered noise, gain follows airspeed.
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 900; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    noise.start();
  }

  function tone(freq, seconds, type = 'sine', volume = 0.22, slideTo = null, delay = 0) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(); const gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain); gain.connect(master);
    osc.start(t0); osc.stop(t0 + seconds + 0.05);
  }

  return {
    start,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.8;
      return muted;
    },
    /** Continuous engine + wind, called every frame while flying. */
    update(plane, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = flying ? plane.rpm : 0;
      engineOsc.frequency.setTargetAtTime(42 + rpm * 105, t, 0.08);
      engineOsc2.frequency.setTargetAtTime(21 + rpm * 53, t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.028 + rpm * 0.075 : 0, t, 0.12);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.16, plane.speed / 620) : 0, t, 0.2);
    },
    ring() { tone(880, 0.35, 'sine', 0.24); tone(1318, 0.5, 'sine', 0.2, null, 0.09); },
    drop() { tone(420, 0.5, 'sine', 0.16, 180); },
    thud() { tone(74, 0.32, 'sine', 0.4, 38); },
    touchdown(soft) { tone(soft ? 118 : 82, 0.28, 'triangle', soft ? 0.22 : 0.42, 44); },
    click() { tone(660, 0.07, 'triangle', 0.14); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.55, 'triangle', 0.22, null, i * 0.13)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.6, 'triangle', 0.2, null, i * 0.16)); },
    warning(now) {
      if (now - lastBeep < 0.85) return;
      lastBeep = now;
      tone(1175, 0.14, 'square', 0.07);
    },
  };
}
