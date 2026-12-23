// Offline field recordings. Sources and edits in README.md.
const AmbienceSounds = (() => {
  const MODES = ['off', 'rain', 'clock'];
  function create(context) {
    const volume = context.createGain(),
      cache = new Map();
    volume.gain.value = 0;
    volume.connect(context.destination);
    let mode,
      source,
      generation = 0;
    function stop() {
      generation++;
      mode = null;
      if (source) {
        source.onended = null;
        source.stop();
        source.disconnect();
        source = null;
      }
    }
    async function play(sound, remainingMs) {
      if (mode === sound) return;
      stop();
      if (!MODES.includes(sound) || sound === 'off') return;
      mode = sound;
      const ticket = generation,
        end = remainingMs == null ? null : context.currentTime + remainingMs / 1000;
      try {
        if (!cache.has(sound))
          cache.set(
            sound,
            fetch('./ui/audio/' + sound + '.ogg')
              .then((r) => {
                if (!r.ok) throw Error('Missing recording');
                return r.arrayBuffer();
              })
              .then((bytes) => context.decodeAudioData(bytes)),
          );
        const buffer = await cache.get(sound);
        if (ticket !== generation) return;
        if (end !== null && end <= context.currentTime) return stop();
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.loop = true;
        node.connect(volume);
        node.onended = () => {
          node.disconnect();
          if (source === node) {
            source = null;
            mode = null;
          }
        };
        node.start();
        source = node;
        if (end !== null) node.stop(end);
      } catch (err) {
        cache.delete(sound);
        if (ticket === generation) {
          stop();
          throw err;
        }
      }
    }
    return {
      play,
      stop,
      isPlaying: () => !!mode,
      setVolume: (p) =>
        volume.gain.setTargetAtTime(Math.max(0, Math.min(100, p)) / 100, context.currentTime, 0.03),
    };
  }
  return { MODES, create };
})();
if (typeof module === 'object') module.exports = AmbienceSounds;
