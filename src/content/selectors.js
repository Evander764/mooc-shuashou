/**
 * selectors.js — 答题弹窗候选选择器 & 关键词
 *
 * 首版是经验值占位。开调试模式后用户在真实课程中触发测验，
 * 把 console 里打印的可疑节点 outerHTML 喂回来后，再补全这里。
 *
 * 暴露到 window 是因为 content.js 是同一 ISOLATED world 里的另一个文件，
 * 用全局变量比模块化简单（manifest 已声明加载顺序）。
 */

window.__MOOC_HELPER_SELECTORS__ = {
  // 1) 精确选择器：命中即认为是答题弹窗
  modal: [
    '.j-popup',
    '.popupDom',
    '.popupBg',
    '[class*="quizPopup"]',
    '[class*="QuizPopup"]',
    '[class*="quiz-popup"]',
    '[role="dialog"][class*="quiz"]',
  ],

  // 2) 关键词启发式：modal 选择器没命中时，看新增节点 innerText 是否包含这些
  keywords: [
    '随堂测验',
    '随堂测试',
    '请完成本节测验',
    '请完成测验',
    '答题',
    '本题',
  ],

  // 3) 反向白名单：包含这些关键词的节点 *不要* 当成弹窗（避免把课程目录里的「测验」字样误触发）
  negativeKeywords: [
    '测验得分',
    '已完成',
    '查看答案',
  ],
};
