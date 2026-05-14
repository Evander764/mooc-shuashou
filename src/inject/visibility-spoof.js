/**
 * visibility-spoof.js — MAIN world, document_start
 *
 * 让页面以为永远处于可见 + 聚焦状态，绕过 icourse163 的暂停检测。
 * 必须在网易播放器加载前完成，所以这里同步执行、不要 await。
 *
 * 通过 window.postMessage({ source: 'mooc-helper', type: 'BYPASS_SET', enabled }) 接收
 * ISOLATED world content script 的开关命令。底层 patch 不撤销，但 effective flag 控制
 * getter 返回值和事件拦截行为。
 */

(() => {
  const TAG = '[慕课刷手/inject]';

  // 单 tab 状态：受 popup 开关控制；ISOLATED world 启动时会推一次最新值过来。
  let bypassEnabled = true;

  // ---------- 1. 覆盖 Page Visibility / Focus 相关 getter ----------
  const defineGetter = (obj, prop, getter) => {
    try {
      Object.defineProperty(obj, prop, {
        get: getter,
        configurable: true,
      });
    } catch (err) {
      console.warn(TAG, `defineProperty ${prop} failed:`, err);
    }
  };

  defineGetter(document, 'hidden', () => (bypassEnabled ? false : Document.prototype.__lookupGetter__('hidden')?.call(document)));
  defineGetter(document, 'visibilityState', () => (bypassEnabled ? 'visible' : 'hidden'));
  defineGetter(document, 'webkitHidden', () => (bypassEnabled ? false : true));
  defineGetter(document, 'webkitVisibilityState', () => (bypassEnabled ? 'visible' : 'hidden'));

  // hasFocus 是个普通方法
  const originalHasFocus = document.hasFocus?.bind(document);
  document.hasFocus = function () {
    if (bypassEnabled) return true;
    return originalHasFocus ? originalHasFocus() : true;
  };

  // ---------- 2. 捕获阶段拦截事件 ----------
  const blockedEvents = [
    'visibilitychange',
    'webkitvisibilitychange',
    'blur',
    'focusout',
  ];

  const captureBlocker = (e) => {
    if (!bypassEnabled) return;
    // 只在「页面将被认为不可见」时拦截
    // visibility 类事件直接拦；blur/focusout 只拦 window/document 上的（视频元素自己的 blur 不要动）
    if (e.type === 'blur' || e.type === 'focusout') {
      if (e.target !== window && e.target !== document) return;
    }
    e.stopImmediatePropagation();
  };

  for (const type of blockedEvents) {
    document.addEventListener(type, captureBlocker, true);
    window.addEventListener(type, captureBlocker, true);
  }

  // ---------- 3. 静音 AudioContext 兜底反节流 ----------
  // Chrome 124+ 即使骗过 visibility 仍可能对最小化窗口节流计时器，
  // 保持一个静音 oscillator 可以让 Chrome 把 tab 当作有音频活动。
  let audioCtx = null;
  const startSilentAudio = () => {
    if (audioCtx || !bypassEnabled) return;
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      gain.gain.value = 0; // 完全静音
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
    } catch (err) {
      console.warn(TAG, 'silent audio start failed:', err);
    }
  };

  // 浏览器 autoplay policy 要求用户手势后才能 resume，但视频已经在播放说明用户已经交互。
  // 我们等 DOMContentLoaded 或者 click 之后再启动。
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startSilentAudio, { once: true });
  } else {
    startSilentAudio();
  }
  // 兜底：第一次用户点击时再尝试一次（确保拿到手势）
  document.addEventListener('click', startSilentAudio, { once: true, capture: true });

  // ---------- 4. 接收 ISOLATED world 的开关命令 ----------
  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const data = e.data;
    if (!data || data.source !== 'mooc-helper') return;
    if (data.type === 'BYPASS_SET' && typeof data.enabled === 'boolean') {
      bypassEnabled = data.enabled;
      if (bypassEnabled) {
        startSilentAudio();
      }
      console.log(TAG, 'bypass =>', bypassEnabled);
    }
  });

  console.log(TAG, 'visibility spoof installed at', document.readyState);
})();
