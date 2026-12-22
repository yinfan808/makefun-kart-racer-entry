// Sound with no audio files: a little WebAudio synth for the engine hum,
// countdown beeps, pickups, boosts and the finish jingle. Everything is
// created lazily on the first user gesture, as browsers require.

export function makeAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    return true;
  }

  function tone(freq, seconds, type = 'sine', volume = 0.16, slideTo = null, delay = 0) {
    if (!ctx || muted) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    engine(speedRatio, boosting) {
      if (!ctx) return;
      const target = muted ? 0 : 0.028 + Math.abs(speedRatio) * 0.05;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(
        70 + Math.abs(speedRatio) * (boosting ? 320 : 240), ctx.currentTime, 0.06);
    },
    silence() {
      if (ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    },
    beep(final) { tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12); },
    pickup() { tone(660, 0.12, 'sine', 0.14, 990); tone(990, 0.16, 'sine', 0.12, 1320, 0.07); },
    itemReady() { tone(1175, 0.14, 'triangle', 0.16); },
    boost() { tone(220, 0.45, 'sawtooth', 0.1, 880); },
    shield() { tone(520, 0.3, 'sine', 0.14, 780); },
    spin() { tone(700, 0.5, 'square', 0.1, 140); },
    bump() { tone(120, 0.12, 'triangle', 0.18, 70); },
    lap() { tone(784, 0.14, 'triangle', 0.15); tone(1047, 0.22, 'triangle', 0.15, null, 0.11); },
    fanfare() {
      [523, 659, 784, 1047, 784, 1047].forEach((freq, i) =>
        tone(freq, 0.34, 'triangle', 0.17, null, i * 0.16));
    },
  };
}
