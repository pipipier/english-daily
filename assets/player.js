import { findSentenceAt } from './timeline.js';

// 单句模式：#stopAt 为该句结束时间，到点自动暂停；全文模式：#stopAt 为 null
export class AudioController {
  #audio;
  #timeline;
  #byId;
  #stopAt = null;
  #loop = false;
  #loopStart = 0;
  #current = null;
  #raf = 0;
  #onSentence;
  #onTime;

  constructor(audio, timeline, { onSentence = () => {}, onTime = () => {}, onState = () => {}, onEnded = () => {} } = {}) {
    this.#audio = audio;
    this.#setTimeline(timeline);
    this.#onSentence = onSentence;
    this.#onTime = onTime;
    audio.addEventListener('timeupdate', () => this.#update());
    audio.addEventListener('loadedmetadata', () => onTime(audio.currentTime, audio.duration));
    audio.addEventListener('play', () => { onState(true); this.#tickLoop(); });
    audio.addEventListener('pause', () => onState(false));
    audio.addEventListener('ended', () => { this.#stopAt = null; onState(false); onEnded(); });
  }

  // 换一课：只换时间轴，<audio> 的 src 由调用方设置
  load(timeline) {
    this.#setTimeline(timeline);
    this.#stopAt = null;
    this.#current = null;
    this.#onSentence(null);
  }

  #setTimeline(timeline) {
    this.#timeline = timeline;
    this.#byId = new Map(timeline.map((s) => [s.id, s]));
  }

  get paused() { return this.#audio.paused; }

  playSentence(id) {
    const s = this.#byId.get(id);
    if (!s) return;
    this.#stopAt = s.end;
    this.#loopStart = s.start;
    this.#seekTo(s.start);
    this.#play();
  }

  playAll() {
    this.#stopAt = null;
    this.#play();
  }

  pause() { this.#audio.pause(); }

  toggle() {
    if (this.#audio.paused) this.playAll();
    else this.pause();
  }

  seek(t) {
    this.#stopAt = null;
    this.#seekTo(t);
    this.#update();
  }

  // 单句循环：开着时，点一句会一直重复，直到暂停或点别处
  setLoop(on) { this.#loop = Boolean(on); }

  // 单篇循环：交给 <audio loop>，锁屏后台也能一直放
  setRepeatOne(on) { this.#audio.loop = Boolean(on); }

  // 正在放某一句时改成放整篇：不在这句末尾停下
  playThrough() { this.#stopAt = null; }

  setRate(r) {
    this.#audio.playbackRate = r;
    this.#audio.defaultPlaybackRate = r;
  }

  // play() 必须在用户点击的同步调用栈里执行（iOS 限制）
  #play() {
    this.#audio.play()?.catch?.((err) => console.warn('无法播放音频', err));
  }

  #seekTo(t) {
    const a = this.#audio;
    if (a.readyState >= 1) a.currentTime = t;
    else a.addEventListener('loadedmetadata', () => { a.currentTime = t; }, { once: true });
  }

  #update() {
    const t = this.#audio.currentTime;
    if (this.#stopAt !== null && t >= this.#stopAt) {
      if (this.#loop && !this.#audio.paused) {
        this.#audio.currentTime = this.#loopStart;
        return;
      }
      this.#stopAt = null;
      this.#audio.pause();
    }
    const id = findSentenceAt(this.#timeline, t);
    if (id !== this.#current) {
      this.#current = id;
      this.#onSentence(id);
    }
    this.#onTime(t, this.#audio.duration);
  }

  // timeupdate 约每 250ms 一次，播放期间用 rAF 补充检查，让单句停得更准
  #tickLoop() {
    cancelAnimationFrame(this.#raf);
    const tick = () => {
      this.#update();
      if (!this.#audio.paused) this.#raf = requestAnimationFrame(tick);
    };
    this.#raf = requestAnimationFrame(tick);
  }
}
