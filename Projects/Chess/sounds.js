/**
 * Chess sounds, made in the browser without any audio files.
 * ChessSounds.play("move") plays one. The names are the functions in `make`.
 */
const ChessSounds = (() => {
  let context = null;
  let muted = false;
  try { muted = localStorage.getItem("chess.muted") === "1"; } catch { /* storage blocked */ }

  /** A sound that starts at once and fades out. */
  function fade(ctx, source, at, length, volume, filter) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    if (filter) source.connect(filter).connect(gain); else source.connect(gain);
    gain.connect(ctx.destination);
    source.start(at);
    source.stop(at + length + 0.02);
  }

  /** A wooden piece landing on the board: a short click and a low thump. */
  function knock(ctx, at, pitch = 1, volume = 1) {
    const noise = ctx.createBufferSource();
    noise.buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.05), ctx.sampleRate);
    const samples = noise.buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass"; filter.frequency.value = 1700 * pitch; filter.Q.value = 1.2;
    fade(ctx, noise, at, 0.04, 0.5 * volume, filter);

    for (const [frequency, length, level] of [[210, 0.11, 0.45], [560, 0.05, 0.2]]) {
      const wood = ctx.createOscillator();
      wood.frequency.setValueAtTime(frequency * pitch * 1.25, at);
      wood.frequency.exponentialRampToValueAtTime(frequency * pitch, at + 0.03);
      fade(ctx, wood, at, length, level * volume);
    }
  }

  /** Retro notes, one after another. */
  function notes(ctx, at, frequencies, { step = 0.1, length = 0.18, volume = 0.14, type = "square" } = {}) {
    frequencies.forEach((frequency, i) => {
      const note = ctx.createOscillator();
      note.type = type; note.frequency.value = frequency;
      fade(ctx, note, at + i * step, length, volume);
    });
  }

  const make = {
    select: (c, t) => knock(c, t, 1.9, 0.25),
    move: (c, t) => knock(c, t),
    capture: (c, t) => { knock(c, t, 1.35, 0.9); knock(c, t + 0.07, 0.8, 1.2); },
    castle: (c, t) => { knock(c, t); knock(c, t + 0.14, 0.9); },
    check: (c, t) => { knock(c, t); notes(c, t + 0.05, [740, 988], { step: 0.08, length: 0.14 }); },
    promote: (c, t) => { knock(c, t); notes(c, t + 0.05, [523, 659, 784, 1047], { step: 0.06, length: 0.14 }); },
    start: (c, t) => notes(c, t, [392, 523], { step: 0.12 }),
    notify: (c, t) => notes(c, t, [659, 659], { step: 0.14, length: 0.1 }),
    win: (c, t) => notes(c, t, [523, 659, 784, 1047, 784, 1047], { step: 0.11, length: 0.24 }),
    lose: (c, t) => notes(c, t, [440, 392, 330, 262], { step: 0.17, length: 0.32, type: "triangle", volume: 0.2 }),
    draw: (c, t) => notes(c, t, [440, 440, 392], { step: 0.16, length: 0.24, type: "triangle", volume: 0.18 })
  };

  return {
    names: Object.keys(make),
    /** Put a sound on any audio context. Also used to test the sounds. */
    schedule: (ctx, name, at) => make[name](ctx, at),
    /** @param {string} name @param {number} [delay] Seconds to wait first. */
    play(name, delay = 0) {
      if (muted || !window.AudioContext) return;
      context ||= new AudioContext();
      context.resume(); // browsers keep audio off until the first click
      make[name](context, context.currentTime + 0.01 + delay);
    },
    get muted() { return muted; },
    set muted(value) {
      muted = value;
      try { localStorage.setItem("chess.muted", value ? "1" : "0"); } catch { /* storage blocked */ }
    }
  };
})();
