import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioController } from '../assets/player.js';

globalThis.requestAnimationFrame ??= () => 0;
globalThis.cancelAnimationFrame ??= () => {};

class FakeAudio extends EventTarget {
  constructor(readyState = 1) {
    super();
    this.readyState = readyState;
    this.currentTime = 0;
    this.duration = 30;
    this.paused = true;
    this.playbackRate = 1;
    this.defaultPlaybackRate = 1;
  }
  play() { this.paused = false; this.dispatchEvent(new Event('play')); return Promise.resolve(); }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
  tick(t) { this.currentTime = t; this.dispatchEvent(new Event('timeupdate')); }
}

const timeline = [{ id: 'a', start: 6, end: 8 }, { id: 'b', start: 8.5, end: 10 }];

test('playSentence 跳到句首播放，到句尾暂停，并报告当前句', () => {
  const audio = new FakeAudio();
  const seen = [];
  const player = new AudioController(audio, timeline, { onSentence: (id) => seen.push(id) });
  player.playSentence('b');
  assert.equal(audio.currentTime, 8.5);
  assert.equal(audio.paused, false);
  audio.tick(9);
  assert.equal(audio.paused, false);
  audio.tick(10.05);
  assert.equal(audio.paused, true);
  assert.deepEqual(seen, ['b']);
});

test('playAll 不在句尾停', () => {
  const audio = new FakeAudio();
  const player = new AudioController(audio, timeline);
  player.playSentence('a');
  player.pause();
  player.playAll();
  audio.tick(8.2);
  assert.equal(audio.paused, false);
});

test('seek 取消单句模式', () => {
  const audio = new FakeAudio();
  const player = new AudioController(audio, timeline);
  player.playSentence('a');
  player.seek(7);
  audio.tick(9);
  assert.equal(audio.paused, false);
});

test('元数据未加载时，加载后再跳转', () => {
  const audio = new FakeAudio(0);
  const player = new AudioController(audio, timeline);
  player.playSentence('b');
  assert.equal(audio.currentTime, 0);
  audio.readyState = 1;
  audio.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(audio.currentTime, 8.5);
});

test('setRate 同时设置 playbackRate 和 defaultPlaybackRate；onState 反映播放状态', () => {
  const audio = new FakeAudio();
  const states = [];
  const player = new AudioController(audio, timeline, { onState: (p) => states.push(p) });
  player.setRate(1.25);
  assert.equal(audio.playbackRate, 1.25);
  assert.equal(audio.defaultPlaybackRate, 1.25);
  player.toggle();
  player.toggle();
  assert.deepEqual(states, [true, false]);
});

test('单句循环：到句尾回到句首继续播放，暂停后停止循环', () => {
  const audio = new FakeAudio();
  const player = new AudioController(audio, timeline);
  player.setLoop(true);
  player.playSentence('a');
  audio.tick(8.05);
  assert.equal(audio.paused, false);
  assert.equal(audio.currentTime, 6);
  player.pause();
  player.setLoop(false);
  player.playSentence('a');
  audio.tick(8.05);
  assert.equal(audio.paused, true);
});

test('单篇循环：audio.loop 打开；关掉后恢复', () => {
  const audio = new FakeAudio();
  audio.loop = false;
  const player = new AudioController(audio, timeline);
  player.setRepeatOne(true);
  assert.equal(audio.loop, true);
  player.setRepeatOne(false);
  assert.equal(audio.loop, false);
});

test('playThrough：单句循环中改放整篇，句尾不停也不跳回', () => {
  const audio = new FakeAudio();
  const player = new AudioController(audio, timeline);
  player.setLoop(true);
  player.playSentence('a');
  player.setLoop(false);
  player.playThrough();
  audio.tick(8.05);
  assert.equal(audio.paused, false);
  assert.equal(audio.currentTime, 8.05);
});

test('播完触发 onEnded；load 换成新课的时间轴', () => {
  const audio = new FakeAudio();
  let ended = 0;
  const seen = [];
  const player = new AudioController(audio, timeline, { onEnded: () => { ended += 1; }, onSentence: (id) => seen.push(id) });
  audio.dispatchEvent(new Event('ended'));
  assert.equal(ended, 1);
  player.load([{ id: 'x', start: 1, end: 2 }]);
  player.playSentence('x');
  assert.equal(audio.currentTime, 1);
  audio.tick(1.5);
  assert.deepEqual(seen, [null, 'x']);
});

test('playNear：上一句 / 重放 / 下一句，首尾不越界', () => {
  const audio = new FakeAudio();
  const player = new AudioController(audio, timeline);
  player.playNear(1); // 还没开始：从第一句放
  assert.equal(audio.currentTime, 6);
  player.playNear(1);
  assert.equal(audio.currentTime, 8.5);
  audio.tick(9);
  player.playNear(1); // 最后一句：不动
  assert.equal(audio.currentTime, 9);
  player.playNear(0);
  assert.equal(audio.currentTime, 8.5);
  player.playNear(-1);
  assert.equal(audio.currentTime, 6);
  player.playNear(-1); // 第一句：重放第一句
  assert.equal(audio.currentTime, 6);
});

test('playNear：句尾略微越过下一句开头时，仍以刚放的那句为准', () => {
  const audio = new FakeAudio();
  const player = new AudioController(audio, [{ id: 'a', start: 0, end: 2 }, { id: 'b', start: 2, end: 4 }, { id: 'c', start: 4, end: 6 }]);
  player.playSentence('a');
  audio.tick(2.02);
  assert.equal(audio.paused, true);
  player.playNear(1);
  assert.equal(audio.currentTime, 2);
});

test('playNear：放整篇或拖进度后，按播放位置判断当前句', () => {
  const audio = new FakeAudio();
  const player = new AudioController(audio, timeline);
  player.playSentence('a');
  player.playAll();
  audio.tick(9);
  player.playNear(0);
  assert.equal(audio.currentTime, 8.5);
  player.seek(7);
  player.playNear(0);
  assert.equal(audio.currentTime, 6);
});
