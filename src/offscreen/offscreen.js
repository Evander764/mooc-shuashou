/**
 * offscreen.js — 提示音播放
 *
 * 用 Web Audio API 合成 1.2 秒的提示音（两次短哔哔），
 * 避免打包 mp3 二进制资源。
 * 空闲 30 秒后主动请求 SW 关闭自己。
 */

const TAG = '[慕课刷手/offscreen]';
let audioCtx = null;
let idleTimer = null;
const IDLE_MS = 30_000;

function ensureCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playBeep() {
  const ctx = ensureCtx();
  const now = ctx.currentTime;

  // 两次哔哔：880Hz → 短停 → 1320Hz
  schedulePulse(ctx, now, 880, 0.18, 0.25);
  schedulePulse(ctx, now + 0.28, 1320, 0.22, 0.25);
}

function schedulePulse(ctx, startAt, freq, duration, peakGain) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;

  // 平滑包络避免咔哒声
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.01);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + duration - 0.03);
  gain.gain.linearRampToValueAtTime(0, startAt + duration);

  osc.connect(gain).connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
}

function resetIdleTimer() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    chrome.runtime
      .sendMessage({ type: 'OFFSCREEN_IDLE_CLOSE' })
      .catch(() => {});
  }, IDLE_MS);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  if (msg.type === 'PLAY_SOUND') {
    try {
      playBeep();
    } catch (err) {
      console.warn(TAG, 'playBeep failed:', err);
    }
    resetIdleTimer();
    sendResponse({ ok: true });
  }
  return false;
});

console.log(TAG, 'offscreen ready');
resetIdleTimer();
