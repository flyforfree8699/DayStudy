const assert = require('node:assert/strict');
const { test } = require('node:test');
const Ambience = require('../ambience.js');

test('only bundled recordings are selectable', () => {
  assert.deepEqual(Ambience.MODES, ['off', 'rain', 'clock']);
  for (const name of ['clock', 'rain'])
    assert.equal(
      require('fs')
        .readFileSync('ui/audio/' + name + '.ogg')
        .subarray(0, 4)
        .toString(),
      'OggS',
    );
});
test('changing sound disconnects the previous loop and timed focus schedules audio to stop', async (t) => {
  t.mock.method(global, 'fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
  const sources = [];
  const context = {
    decodeAudioData: async () => ({}),
    currentTime: 12,
    sampleRate: 8000,
    createGain: () => ({ gain: { setTargetAtTime() {} }, connect() {} }),
    createBuffer: () => ({ copyToChannel() {} }),
    createBufferSource() {
      const node = {
        stopped: [],
        connect() {},
        start() {},
        stop(at) {
          this.stopped.push(at);
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      sources.push(node);
      return node;
    },
  };
  const player = Ambience.create(context);
  await player.play('clock', 1500);
  await player.play('clock', 1500);
  assert.equal(sources.length, 1);
  assert.deepEqual(sources[0].stopped, [13.5]);
  await player.play('rain', null);
  assert.equal(sources[0].disconnected, true);
  assert.equal(sources[1].loop, true);
  assert.deepEqual(sources[1].stopped, []);
  const pending = player.play('clock', null);
  player.stop();
  await pending;
  assert.equal(sources.length, 2);
  assert.equal(player.isPlaying(), false);
  assert.equal(sources[1].disconnected, true);
});
