# 慕课刷手 · MOOC Helper

一个 Chrome / Edge MV3 浏览器扩展，针对**中国大学MOOC**（`icourse163.org`）：

1. **绕过页面可见性检测** —— 切到其他标签页、最小化浏览器窗口时，视频不再自动暂停
2. **答题提醒** —— 视频里弹出随堂测验时，触发 Windows 系统通知 + 提示音
3. **不自动答题** —— 只提醒你回来，答题决定交给你

## 目录结构

```
慕课刷手/
├── manifest.json
├── src/
│   ├── inject/visibility-spoof.js      # MAIN world，劫持 Visibility API
│   ├── content/{selectors.js,content.js}  # ISOLATED world，监测弹窗
│   ├── background/service-worker.js    # 通知 + 音频编排
│   ├── offscreen/{offscreen.html,offscreen.js}  # 用 Web Audio 合成提示音
│   └── popup/{popup.html,popup.js}     # 设置面板
└── assets/icon-{16,48,128}.png
```

## 安装（开发者模式加载）

1. 打开 `chrome://extensions/`（Edge 也一样的入口）
2. 右上角打开「开发者模式」
3. 点「加载已解压的扩展程序」
4. 选择本目录（`D:\software\慕课刷手`）
5. 扩展图标会出现在工具栏；点开它查看开关面板

## 使用

- 默认全部功能开启
- 进入 `https://www.icourse163.org/` 任意课程视频页
- **首次进入页面后建议点一下页面任意位置** —— 浏览器的 autoplay policy 要求一次用户手势才能激活静音 AudioContext（防节流的兜底）和提示音
- 切到别的标签 / 最小化窗口 → 视频应继续播放
- 进入有随堂测验的章节 → 收到 Win11 通知中心提示 + 听到两声哔哔

### 验证清单

| 场景 | 操作 | 预期 |
|---|---|---|
| 切标签 | 视频播放 60s 后切到其他 tab | 回来进度推进约 60s |
| 最小化 | 播放中最小化 Chrome 窗口 90s | 还原后进度推进约 90s |
| 失焦 | 让 Chrome 失焦（点其他应用） | 视频继续播放 |
| 答题弹窗 | 进入有随堂测验的章节 | 收到通知 + 提示音 |
| 通知点击 | 点系统通知 | 自动切回对应 tab |
| 关闭绕过 | popup 关掉绕过开关 | 切 tab 后视频按原逻辑暂停 |
| DevTools | 切走 tab 后 Console 输入 `document.hidden` / `document.visibilityState` / `document.hasFocus()` | 分别返回 `false` / `'visible'` / `true` |

popup 顶部「测试通知」按钮可以独立验证通知 + 声音路径，不需要等真的弹窗。

## 完善答题弹窗选择器（首版调试流程）

首版选择器是经验值，**真实弹窗的 DOM 结构需要你帮忙抓一次**：

1. popup 里打开「调试模式」
2. 打开有随堂测验的课程视频，等待弹窗出现
3. 按 `F12` 打开 DevTools → Console
4. 找到形如 `[慕课刷手/content] [debug] suspect: …` 的日志
5. 把 outerHTML 复制粘贴到 issue / 反馈，或者直接编辑 [`src/content/selectors.js`](src/content/selectors.js)，把 `class` / `role` 加到 `modal` 数组里
6. 改完 selectors.js，回到 `chrome://extensions/` 点扩展卡片上的「🔄 重新加载」

## 风险与已知问题

- **Chrome 124+ 即便骗过 Visibility 仍可能节流最小化窗口的定时器**。本扩展通过保留一个静音 AudioContext 兜底；如果实测最小化时仍变慢，可在 v2 加 `chrome.power.requestKeepAwake` 权限。
- **平台升级反检测**（比如检测 getter 被改写）：当前用 `configurable: true`，v2 可以改 Proxy 包裹 document。
- **声音首次可能不响**：autoplay policy 要求用户手势——先在页面点一下任意位置即可。
- **跨域 iframe**：manifest 已配 `all_frames: true`，但播放器若用 sandboxed iframe 可能仍受限。

## 自定义提示音

当前提示音是 Web Audio 合成的两声 880/1320Hz 哔哔。要换成自己的 mp3：

1. 把音频文件放到 `assets/alert.mp3`
2. 在 `manifest.json` 的 `web_accessible_resources` 里加上 `"assets/alert.mp3"`
3. 修改 [`src/offscreen/offscreen.js`](src/offscreen/offscreen.js)，用 `<audio>` 元素或 `fetch + decodeAudioData` 播放该文件

## 仅供学习参考

本扩展仅为辅助听课，不包含自动答题 / 刷分 / 伪造进度功能。请尊重课程版权和学校规定。
