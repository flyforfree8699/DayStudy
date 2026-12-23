const assert = require('node:assert/strict');
const {test} = require('node:test');
const Ambience = require('../ambience.js');

test('each focus sound produces a finite, bounded waveform', () => {
  const rate = 8000;
  let seed = 42;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (const mode of ['rain','clock','white']) {
    const wave = Ambience.samples(mode,rate,random);
    assert.ok(wave.length >= rate * 2);
    assert.ok(wave.every(value => Number.isFinite(value) && Math.abs(value) <= 1));
    assert.ok(wave.some(value => Math.abs(value) > 0.1));
    if (mode === 'clock') {
      assert.ok(wave.slice(rate * 0.15,rate).every(value => value === 0));
      assert.ok(wave.slice(rate,rate * 1.15).some(value => value !== 0));
    }
  }
});

test('changing sound disconnects the previous loop and timed focus schedules audio to stop', () => {
  const sources = [];
  const context = {
    currentTime:12, sampleRate:8000,
    createGain:() => ({gain:{setTargetAtTime() {}},connect() {}}),
    createBuffer:() => ({copyToChannel() {}}),
    createBufferSource() {
      const node = {
        stopped:[],
        connect() {},
        start() {},
        stop(at) { this.stopped.push(at); },
        disconnect() { this.disconnected = true; }
      };
      sources.push(node);
      return node;
    }
  };
  const player = Ambience.create(context);
  player.play('clock',1500);
  player.play('clock',1500);
  assert.equal(sources.length,1);
  assert.deepEqual(sources[0].stopped,[13.5]);
  player.play('rain',null);
  assert.equal(sources[0].disconnected,true);
  assert.equal(sources[1].loop,true);
  assert.deepEqual(sources[1].stopped,[]);
  player.stop();
  assert.equal(player.isPlaying(),false);
  assert.equal(sources[1].disconnected,true);
});
