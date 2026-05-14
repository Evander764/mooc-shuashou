/**
 * popup.js — 设置面板逻辑
 */

const DEFAULTS = {
  bypassEnabled: true,
  notifyEnabled: true,
  soundEnabled: true,
  debugEnabled: false,
};

const SUPPORTED_HOSTS = /(^|\.)(icourse163\.org|study\.163\.com)$/i;

const $ = (id) => document.getElementById(id);

async function loadSettings() {
  const cur = await chrome.storage.sync.get(DEFAULTS);
  for (const key of Object.keys(DEFAULTS)) {
    const el = $(key);
    if (el) el.checked = !!cur[key];
  }
}

function bindToggles() {
  for (const key of Object.keys(DEFAULTS)) {
    const el = $(key);
    if (!el) continue;
    el.addEventListener('change', async () => {
      await chrome.storage.sync.set({ [key]: el.checked });
    });
  }
}

async function refreshDomainStatus() {
  const status = $('domainStatus');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) {
      status.textContent = '当前没有活动标签页';
      status.classList.add('inactive');
      return;
    }
    const host = new URL(tab.url).hostname;
    if (SUPPORTED_HOSTS.test(host)) {
      status.textContent = `已在目标域名上：${host}`;
      status.classList.remove('inactive');
    } else {
      status.textContent = `当前域名 ${host} 不在生效范围`;
      status.classList.add('inactive');
    }
  } catch {
    status.textContent = '无法读取当前标签页';
    status.classList.add('inactive');
  }
}

async function bindActions() {
  $('testBtn').addEventListener('click', async () => {
    // 直接走 SW，模拟一次 QUIZ_DETECTED
    await chrome.runtime.sendMessage({
      type: 'QUIZ_DETECTED',
      courseTitle: '测试通知',
      reason: 'popup-test',
      url: 'popup://test',
    });
  });

  $('openMoocBtn').addEventListener('click', async () => {
    await chrome.tabs.create({ url: 'https://www.icourse163.org/' });
  });
}

(async () => {
  await loadSettings();
  bindToggles();
  bindActions();
  refreshDomainStatus();
})();
