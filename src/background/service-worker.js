/**
 * service-worker.js — MV3 SW (module)
 *
 * 职责：
 *  - 收 QUIZ_DETECTED → 弹 Win11 系统通知 + 通过 offscreen 播提示音
 *  - 通知点击：聚焦回触发的 tab
 *  - SW 会休眠，所有状态必须事件驱动；只用 chrome.storage.session / 通知 ID 关联 tab
 */

const TAG = '[慕课刷手/sw]';
const OFFSCREEN_URL = 'src/offscreen/offscreen.html';
const NOTIF_ID_PREFIX = 'mooc-quiz-';

// ---------- offscreen 文档管理 ----------
async function ensureOffscreen() {
  // hasDocument 在 Chrome 116+ 可用
  if (await chrome.offscreen.hasDocument?.()) return;
  try {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: ['AUDIO_PLAYBACK'],
      justification: '答题提醒声音播放',
    });
  } catch (err) {
    // 并发情况下可能已经存在，吞掉
    if (!String(err).includes('Only a single offscreen document')) {
      console.warn(TAG, 'createDocument failed:', err);
    }
  }
}

async function playAlertSound() {
  await ensureOffscreen();
  try {
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'PLAY_SOUND' });
  } catch (err) {
    console.warn(TAG, 'play sound message failed:', err);
  }
}

// ---------- 通知 ----------
async function showQuizNotification({ courseTitle, tabId, windowId, url }) {
  const id = NOTIF_ID_PREFIX + Date.now();
  // 把 tab 关联信息存到 session storage，notification 点击时取出来
  await chrome.storage.session.set({
    [id]: { tabId, windowId, url, createdAt: Date.now() },
  });

  chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('assets/icon-128.png'),
    title: '答题提醒 · 慕课刷手',
    message: `${courseTitle} 弹出了随堂测验，去答题吧`,
    priority: 2,
    requireInteraction: true,
  });
}

// ---------- 消息入口 ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;

  if (msg.type === 'QUIZ_DETECTED') {
    handleQuizDetected(msg, sender).then(() => sendResponse({ ok: true }));
    return true; // async
  }

  if (msg.type === 'OFFSCREEN_IDLE_CLOSE') {
    // offscreen 自己请求关闭
    closeOffscreen();
    sendResponse({ ok: true });
    return false;
  }
});

async function handleQuizDetected(msg, sender) {
  // 检查通知开关
  const { notifyEnabled = true, soundEnabled = true } =
    await chrome.storage.sync.get({ notifyEnabled: true, soundEnabled: true });
  if (!notifyEnabled) {
    console.log(TAG, 'notify disabled, skip');
    return;
  }

  const tabId = sender.tab?.id;
  const windowId = sender.tab?.windowId;
  await showQuizNotification({
    courseTitle: msg.courseTitle || '当前课程',
    tabId,
    windowId,
    url: msg.url || sender.tab?.url,
  });

  if (soundEnabled) {
    playAlertSound();
  }
}

async function closeOffscreen() {
  try {
    if (await chrome.offscreen.hasDocument?.()) {
      await chrome.offscreen.closeDocument();
    }
  } catch (err) {
    console.warn(TAG, 'closeDocument failed:', err);
  }
}

// ---------- 通知点击：切回 tab ----------
chrome.notifications.onClicked.addListener(async (notifId) => {
  if (!notifId.startsWith(NOTIF_ID_PREFIX)) return;
  const entry = (await chrome.storage.session.get(notifId))[notifId];
  chrome.notifications.clear(notifId);
  chrome.storage.session.remove(notifId);
  if (!entry) return;
  try {
    if (entry.tabId != null) {
      await chrome.tabs.update(entry.tabId, { active: true });
    }
    if (entry.windowId != null) {
      await chrome.windows.update(entry.windowId, { focused: true });
    }
  } catch (err) {
    console.warn(TAG, 'focus tab failed:', err);
  }
});

chrome.notifications.onClosed.addListener((notifId) => {
  if (!notifId.startsWith(NOTIF_ID_PREFIX)) return;
  chrome.storage.session.remove(notifId);
});

// ---------- 安装时设默认值 ----------
chrome.runtime.onInstalled.addListener(async () => {
  const cur = await chrome.storage.sync.get(null);
  const defaults = {
    bypassEnabled: true,
    notifyEnabled: true,
    soundEnabled: true,
    debugEnabled: false,
  };
  const toSet = {};
  for (const [k, v] of Object.entries(defaults)) {
    if (!(k in cur)) toSet[k] = v;
  }
  if (Object.keys(toSet).length) await chrome.storage.sync.set(toSet);
  console.log(TAG, 'installed, settings =', { ...cur, ...toSet });
});
