import { AudioController } from './player.js';
import { buildTimeline, formatTime } from './timeline.js';
import { audioUrl } from './data.js';
import { icon } from './dom.js';

const RATES = [0.75, 1, 1.25];
const AUTO_SCROLL_PAUSE_MS = 3000;

// 播放条只建一次；换课时调用 load()，同一个 <audio> 接着用（列表循环在手机上才能不中断）
export function createPlayback({ store, onEnded }) {
  const audio = document.getElementById('audio');
  const playBtn = document.getElementById('btn-play');
  const seek = document.getElementById('seek');
  const timeEl = document.getElementById('time');
  const rateBtn = document.getElementById('btn-rate');

  let article = null;
  let sentEls = new Map();
  let currentEl = null;
  let lastUserScroll = 0;
  for (const ev of ['touchmove', 'wheel']) {
    window.addEventListener(ev, () => { lastUserScroll = Date.now(); }, { passive: true });
  }

  const showTime = (t, duration) => {
    const d = Number.isFinite(duration) && duration > 0 ? duration : article?.audio?.duration ?? 0;
    seek.max = String(d);
    seek.value = String(t);
    timeEl.textContent = `${formatTime(t)} / ${formatTime(d)}`;
  };

  const player = new AudioController(audio, [], {
    onSentence(sid) {
      currentEl?.classList.remove('current');
      currentEl = (sid && sentEls.get(sid)) || null;
      if (!currentEl) return;
      currentEl.classList.add('current');
      if (Date.now() - lastUserScroll > AUTO_SCROLL_PAUSE_MS) {
        currentEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    },
    onTime: showTime,
    onState(playing) {
      playBtn.replaceChildren(icon(playing ? 'pause' : 'play'));
      playBtn.setAttribute('aria-label', playing ? '暂停' : '播放');
    },
    onEnded,
  });

  playBtn.addEventListener('click', () => player.toggle());
  seek.addEventListener('input', () => player.seek(Number(seek.value)));

  const applyRate = (r) => {
    player.setRate(r);
    rateBtn.textContent = `${r}×`;
  };
  const savedRate = store.getPrefs().rate;
  applyRate(RATES.includes(savedRate) ? savedRate : 1);
  rateBtn.addEventListener('click', () => {
    const next = RATES[(RATES.indexOf(store.getPrefs().rate) + 1) % RATES.length];
    store.setPrefs({ rate: next });
    applyRate(next);
  });

  return {
    player,
    // 返回这课有没有音频
    load(nextArticle, id, articleEl) {
      article = nextArticle;
      const hasAudio = Boolean(article.audio?.file);
      for (const n of [playBtn, seek, timeEl, rateBtn]) n.hidden = !hasAudio;
      sentEls = new Map([...articleEl.querySelectorAll('.sent')].map((n) => [n.dataset.id, n]));
      currentEl = null;
      if (!hasAudio) {
        audio.pause();
        audio.removeAttribute('src');
        return false;
      }
      audio.src = audioUrl(id, article.audio.file);
      player.load(buildTimeline(article));
      const r = store.getPrefs().rate;
      applyRate(RATES.includes(r) ? r : 1);
      showTime(0, article.audio.duration);
      return true;
    },
  };
}
