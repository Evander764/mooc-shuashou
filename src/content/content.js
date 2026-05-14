/**
 * content.js — ISOLATED world, document_idle
 *
 * 职责：
 *  1) 从 chrome.storage 读开关，通过 window.postMessage 同步给 MAIN world 注入脚本
 *  2) MutationObserver 监测答题弹窗，命中后向 SW 发 QUIZ_DETECTED
 *  3) 调试模式下打印可疑节点
 */

const TAG = '[慕课刷手/content]';
const SEL = window.__MOOC_HELPER_SELECTORS__ || { modal: [], keywords: [], negativeKeywords: [] };

const DEFAULT_SETTINGS = {
  bypassEnabled: true,
  notifyEnabled: true,
  debugEnabled: false,
};

let settings = { ...DEFAULT_SETTINGS };

// 已通知节点：用 WeakSet 避免内存泄漏
const notifiedNodes = new WeakSet();
// 全局防抖：同 tab 10 秒内只发一次（避免一个弹窗被多次 mutation 击中）
let lastNotifyAt = 0;
const NOTIFY_THROTTLE_MS = 10_000;

// ---------- 同步开关到 MAIN world ----------
function pushBypassToMainWorld() {
  window.postMessage(
    { source: 'mooc-helper', type: 'BYPASS_SET', enabled: settings.bypassEnabled },
    '*',
  );
}

// ---------- 启动：读 storage + 监听变化 ----------
async function init() {
  try {
    const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    settings = { ...DEFAULT_SETTINGS, ...stored };
  } catch (err) {
    console.warn(TAG, 'storage.get failed:', err);
  }
  pushBypassToMainWorld();
  startObserver();
  console.log(TAG, 'ready, settings =', settings);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  let bypassChanged = false;
  for (const [key, { newValue }] of Object.entries(changes)) {
    if (key in settings) {
      settings[key] = newValue;
      if (key === 'bypassEnabled') bypassChanged = true;
    }
  }
  if (bypassChanged) pushBypassToMainWorld();
});

// ---------- 弹窗检测 ----------
function nodeMatchesSelector(node) {
  if (!(node instanceof Element)) return false;
  for (const sel of SEL.modal) {
    try {
      if (node.matches(sel) || node.querySelector(sel)) return true;
    } catch {
      /* invalid selector — ignore */
    }
  }
  return false;
}

function nodeMatchesKeywords(node) {
  if (!(node instanceof Element)) return false;
  // 必须可见
  if (!node.isConnected) return false;
  const rect = node.getBoundingClientRect?.();
  if (rect && rect.width === 0 && rect.height === 0) return false;
  if (node.offsetParent === null && getComputedStyle(node).position !== 'fixed') return false;

  const text = (node.innerText || node.textContent || '').slice(0, 500);
  if (!text) return false;

  // 反向白名单优先
  for (const neg of SEL.negativeKeywords) {
    if (text.includes(neg)) return false;
  }
  for (const kw of SEL.keywords) {
    if (text.includes(kw)) return true;
  }
  return false;
}

function notifyQuiz(node, reason) {
  const now = Date.now();
  if (now - lastNotifyAt < NOTIFY_THROTTLE_MS) return;
  if (notifiedNodes.has(node)) return;
  notifiedNodes.add(node);
  lastNotifyAt = now;

  if (!settings.notifyEnabled) {
    console.log(TAG, '[notify skipped — disabled]', reason, node);
    return;
  }

  const courseTitle =
    document.title?.replace(/_中国大学MOOC.*$/, '').trim() || '当前课程';

  chrome.runtime
    .sendMessage({
      type: 'QUIZ_DETECTED',
      courseTitle,
      reason,
      url: location.href,
    })
    .catch((err) => console.warn(TAG, 'sendMessage failed:', err));

  console.log(TAG, 'QUIZ_DETECTED', reason, node);
}

function inspectNode(node) {
  if (!(node instanceof Element)) return;

  if (nodeMatchesSelector(node)) {
    notifyQuiz(node, 'selector');
    return;
  }
  if (nodeMatchesKeywords(node)) {
    notifyQuiz(node, 'keyword');
    return;
  }

  // 调试模式：打印可疑节点（有 dialog role 或者较大尺寸的新增 fixed 元素）
  if (settings.debugEnabled) {
    try {
      const cs = getComputedStyle(node);
      const big =
        node.offsetWidth > 200 &&
        node.offsetHeight > 100 &&
        (cs.position === 'fixed' || cs.position === 'absolute');
      const dialogish =
        node.getAttribute('role') === 'dialog' ||
        /popup|modal|dialog|quiz/i.test(node.className || '');
      if (big || dialogish) {
        console.log(
          TAG,
          '[debug] suspect:',
          {
            class: node.className,
            role: node.getAttribute('role'),
            size: `${node.offsetWidth}x${node.offsetHeight}`,
            position: cs.position,
          },
          node.outerHTML.slice(0, 400),
        );
      }
    } catch {
      /* 忽略 */
    }
  }
}

function startObserver() {
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type !== 'childList') continue;
      for (const node of m.addedNodes) {
        inspectNode(node);
      }
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}

// 监听 popup 主动发的「测试通知」请求
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'TEST_NOTIFY') {
    chrome.runtime.sendMessage({
      type: 'QUIZ_DETECTED',
      courseTitle: '测试通知',
      reason: 'manual-test',
      url: location.href,
    });
    sendResponse({ ok: true });
  }
  return true;
});

init();
