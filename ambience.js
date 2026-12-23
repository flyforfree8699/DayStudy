/* Local focus sounds. Loops are generated once per sound and played by Web Audio. */
const AmbienceSounds = (() => {
  const MODES = ['off', 'rain', 'clock', 'white'];

  function samples(mode, rate, random = Math.random) {
    const length = mode === 'clock' ? 2 : mode === 'rain' ? 12 : 5;
    const output = new Float32Array(rate * length);
    if (mode === 'clock') {
      for (const second of [0, 1]) {
        const frequency = second ? 1350 : 1850;
        for (let i = 0; i < rate * 0.055; i++) {
          const t = i / rate;
          output[second * rate + Math.round(rate * 0.04) + i] = Math.min(1, t * 1000) *
            Math.exp(-t * 145) * (0.6 * Math.sin(2 * Math.PI * frequency * t) + 0.18 * (2 * random() - 1));
        }
      }
      return output;
    }
    if (mode === 'white') {
      for (let i = 0; i < output.length; i++) output[i] = (2 * random() - 1) * 0.26;
      return output;
    }

    const lowPass = 1 - Math.exp(-2 * Math.PI * 1200 / rate);
    const bassPass = 1 - Math.exp(-2 * Math.PI * 240 / rate);
    const dropDecay = Math.exp(-1 / (rate * 0.019));
    let low = 0;
    let bass = 0;
    let drop = 0;
    const fade = Math.round(rate * 0.3);
    for (let i = 0; i < output.length; i++) {
      const noise = 2 * random() - 1;
      low += lowPass * (noise - low);
      bass += bassPass * (noise - bass);
      drop *= dropDecay;
      if (random() < 55 / rate) drop = 0.10 + random() * 0.24;
      const patter = (noise - low) * (0.055 + drop * 0.35);
      output[i] = low * 0.54 + bass * 0.3 + patter;
    }
    // Crossfade the tail into the first samples so wrapping does not click.
    const loop = output.slice(fade);
    for (let i = 0; i < fade; i++) {
      const mix = i / fade;
      const index = loop.length - fade + i;
      loop[index] = loop[index] * (1 - mix) + output[i] * mix;
    }
    return loop;
  }

  function create(context) {
    const buffers = new Map();
    const volume = context.createGain();
    volume.gain.value = 0;
    volume.connect(context.destination);
    let source = null;
    let mode = null;

    function stop() {
      if (!source) return;
      const node = source;
      source = null;
      mode = null;
      node.onended = null;
      node.stop();
      node.disconnect();
    }

    function play(sound, remainingMs) {
      if (source && mode === sound) return;
      stop();
      if (!buffers.has(sound)) {
        const wave = samples(sound, context.sampleRate);
        const buffer = context.createBuffer(1, wave.length, context.sampleRate);
        buffer.copyToChannel(wave, 0);
        buffers.set(sound, buffer);
      }
      const loop = context.createBufferSource();
      loop.buffer = buffers.get(sound);
      loop.loop = true;
      loop.connect(volume);
      loop.onended = () => {
        if (source === loop) {
          source = null;
          mode = null;
        }
        loop.disconnect();
      };
      loop.start();
      if (remainingMs !== null) loop.stop(context.currentTime + remainingMs / 1000);
      source = loop;
      mode = sound;
    }

    function setVolume(percent) {
      volume.gain.setTargetAtTime(percent * 0.0045, context.currentTime, 0.025);
    }

    return {play, stop, setVolume, isPlaying: () => source !== null};
  }

  return {MODES, samples, create};
})();

if (typeof module === 'object') module.exports = AmbienceSounds;
