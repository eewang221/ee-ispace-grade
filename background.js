// ====== 配置默认值 ======
const DEFAULT_CONFIG = {
  interval: 30,
  courses: [],
  gradeData: {},
  notifications: []
};

// ====== 初始化 ======
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    await chrome.storage.local.set(DEFAULT_CONFIG);
  }
  setupAlarm();
});

// ====== 定时器 ======
async function setupAlarm() {
  await chrome.alarms.clear('gradeCheck');
  const config = await chrome.storage.local.get('interval');
  const minutes = config.interval || 30;
  chrome.alarms.create('gradeCheck', { periodInMinutes: minutes });
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'gradeCheck') {
    await checkAllCourses();
  }
});

// ====== 消息处理 ======
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.action) {
        case 'checkNow':
          sendResponse(await checkAllCourses());
          break;
        case 'getStatus':
          sendResponse(await getStatus());
          break;
        case 'updateConfig':
          await updateConfig(message.config);
          sendResponse({ success: true });
          break;
        case 'getNotifications':
          sendResponse(await getRecentNotifications());
          break;
        case 'clearNotifications':
          await chrome.storage.local.set({ notifications: [] });
          sendResponse({ success: true });
          break;
        default:
          sendResponse({ error: 'unknown action' });
      }
    } catch (e) {
      sendResponse({ error: e.message });
    }
  })();
  return true;
});

// ====== 核心：检查所有课程 ======
async function checkAllCourses() {
  const config = await chrome.storage.local.get(['courses', 'gradeData', 'notifications']);
  const courses = config.courses || [];
  const gradeData = config.gradeData || {};
  const notifications = config.notifications || [];
  const newAlerts = [];
  const results = [];

  for (const course of courses) {
    try {
      const result = await checkCourse(course);

      if (result.status === 'login_required') {
        newAlerts.push({
          course: course.name,
          type: 'login_required',
          time: new Date().toISOString(),
          message: '登录已过期 — 请重新登录 iSpace'
        });
        results.push({ course: course.name, status: 'login_required' });
        continue;
      }

      if (result.status === 'error') {
        newAlerts.push({
          course: course.name,
          type: 'error',
          time: new Date().toISOString(),
          message: result.error
        });
        results.push({ course: course.name, status: 'error', error: result.error });
        continue;
      }

      const prevData = gradeData[course.id];
      const currentItems = result.items;

      if (prevData && prevData.items && prevData.items.length > 0) {
        const prevSet = new Set(prevData.items);
        const newGrades = currentItems.filter(item => !prevSet.has(item));

        if (newGrades.length > 0) {
          for (const grade of newGrades) {
            newAlerts.push({
              course: course.name,
              type: 'new_grade',
              item: grade,
              time: new Date().toISOString(),
              url: course.url
            });
          }
          results.push({ course: course.name, status: 'new_grades', count: newGrades.length });
        } else {
          results.push({ course: course.name, status: 'no_change' });
        }
      } else {
        results.push({ course: course.name, status: 'initialized', count: currentItems.length });
      }

      gradeData[course.id] = {
        lastCheck: new Date().toISOString(),
        items: currentItems
      };

    } catch (e) {
      newAlerts.push({
        course: course.name,
        type: 'error',
        time: new Date().toISOString(),
        message: `检查失败: ${e.message}`
      });
      results.push({ course: course.name, status: 'error', error: e.message });
    }
  }

  const updatedNotifications = [...newAlerts, ...notifications].slice(0, 200);
  await chrome.storage.local.set({ gradeData, notifications: updatedNotifications });

  // 发桌面通知
  for (const alert of newAlerts) {
    if (alert.type === 'new_grade') {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: alert.course + ' - 新成绩',
        message: alert.item.length > 100 ? alert.item.slice(0, 100) + '...' : alert.item,
        buttons: [{ title: '打开成绩页面' }]
      });
    } else if (alert.type === 'login_required') {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: 'iSpace 登录已过期',
        message: '请打开 iSpace 重新登录以继续接收成绩通知'
      });
    } else if (alert.type === 'error') {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: alert.course + ' - 检查出错',
        message: alert.message
      });
    }
  }

  return { results, newAlerts };
}

// ====== 检查单个课程 ======
async function checkCourse(course) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(course.url, {
      credentials: 'include',
      signal: controller.signal,
      headers: { 'Accept': 'text/html' }
    });

    clearTimeout(timeout);

    if (!response.ok) {
      return { status: 'error', error: `HTTP ${response.status}` };
    }

    const html = await response.text();

    if (!html || html.length < 100) {
      return { status: 'error', error: '页面内容为空' };
    }

    // 检测是否被重定向到登录页
    if (isLoginPage(html)) {
      return { status: 'login_required' };
    }

    const items = extractGrades(html);

    return { status: 'success', items };

  } catch (e) {
    clearTimeout(timeout);
    if (e.name === 'AbortError') {
      return { status: 'error', error: '请求超时' };
    }
    return { status: 'error', error: e.message };
  }
}

// ====== 检测登录页 ======
function isLoginPage(html) {
  const loginKeywords = [
    'login', 'sign in', 'log in',
    '请输入用户名', '请输入密码', '用户登录', '登录',
    'username', 'password', 'sign-in',
    'sessionTimeout', 'session expired',
    'loginform', 'login-form'
  ];

  const lowerHtml = html.toLowerCase();
  let matchCount = 0;
  for (const keyword of loginKeywords) {
    if (lowerHtml.includes(keyword.toLowerCase())) {
      matchCount++;
    }
  }

  // 同时也检查标题
  const titleMatch = lowerHtml.match(/<title[^>]*>([^<]*)<\/title>/);
  const title = titleMatch ? titleMatch[1].toLowerCase() : '';

  if (title.includes('login') || title.includes('登录') || title.includes('sign in')) {
    return true;
  }

  // 如果匹配到多个登录关键词且没有成绩相关词，判为登录页
  const gradeKeywords = ['grade', '成绩', 'score', 'mark', 'assessment', '总分', '得分', 'gradebook'];
  const hasGradeContent = gradeKeywords.some(k => lowerHtml.includes(k.toLowerCase()));

  return matchCount >= 3 && !hasGradeContent;
}

// ====== 从 HTML 中提取成绩信息（无 DOMParser 版本） ======
function extractGrades(html) {
  const items = new Set();

  // 去掉 script 和 style 内容
  let clean = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
                  .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');

  // 策略 1: 提取表格
  const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let tableMatch;
  while ((tableMatch = tableRegex.exec(clean)) !== null) {
    const tableContent = tableMatch[1];
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch;
    while ((rowMatch = rowRegex.exec(tableContent)) !== null) {
      const cells = [];
      const cellRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
      let cellMatch;
      while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
        const cellText = stripTags(cellMatch[1]).trim();
        if (cellText) cells.push(cellText);
      }
      if (cells.length >= 2) {
        const rowText = cells.join(' | ');
        if (cells.some(c => /\d+(\.\d+)?/.test(c)) && !isSkippable(rowText)) {
          items.add(rowText);
        }
      }
    }
  }

  // 策略 2: 查找 class/id 包含 grade/score/mark 的元素
  const gradeClassPatterns = ['grade', 'score', 'mark', 'result', 'achievement', 'gradebook'];
  for (const pattern of gradeClassPatterns) {
    const attrRegex = new RegExp(`<[a-z]+[^>]*(?:class|id)=["'][^"']*${pattern}[^"']*["'][^>]*>([\s\S]*?)<\/[a-z]+>`, 'gi');
    let m;
    while ((m = attrRegex.exec(clean)) !== null) {
      const text = stripTags(m[1]).trim().replace(/\s+/g, ' ');
      if (text.length > 3 && text.length < 300 && /\d+(\.\d+)?/.test(text) && !isSkippable(text)) {
        items.add(text);
      }
    }
  }

  // 策略 3: 查找 <li> 或特定 class 的列表项
  const listRegex = /<(?:li|div)[^>]*>([\s\S]*?)<\/(?:li|div)>/gi;
  let liMatch;
  while ((liMatch = listRegex.exec(clean)) !== null) {
    const text = stripTags(liMatch[1]).trim().replace(/\s+/g, ' ');
    if (text.length > 5 && text.length < 300 && /\d+(\.\d+)?/.test(text) && !isSkippable(text)) {
      items.add(text);
    }
  }

  // 策略 4: 直接找页面中所有可见文本行中的成绩模式
  const lines = clean.split(/<br\s*\/?>|<\/p>|<\/div>|<\/li>|<hr\s*\/?>/i);
  for (const line of lines) {
    const text = stripTags(line).trim().replace(/\s+/g, ' ');
    if (text.length > 5 && text.length < 200 &&
        /\d+(\.\d+)?/.test(text) &&
        /(?:分|score|grade|mark|总|得|评|correct|wrong|out\s*of)/i.test(text) &&
        !isSkippable(text)) {
      items.add(text);
    }
  }

  return [...items];
}

function stripTags(str) {
  return str.replace(/<[^>]*>/g, '');
}

// ====== 过滤无意义的行 ======
function isSkippable(text) {
  const skipPatterns = [
    'copyright', 'footer', 'navbar', 'menu', 'breadcrumb',
    'all rights reserved', 'powered by'
  ];
  const lower = text.toLowerCase();
  return skipPatterns.some(p => lower.includes(p));
}

// ====== 获取状态 ======
async function getStatus() {
  const config = await chrome.storage.local.get(['courses', 'gradeData', 'interval']);
  const courses = config.courses || [];
  const gradeData = config.gradeData || {};

  let lastCheckTime = null;
  for (const id in gradeData) {
    const check = gradeData[id].lastCheck;
    if (!lastCheckTime || check > lastCheckTime) {
      lastCheckTime = check;
    }
  }

  const alarm = await chrome.alarms.get('gradeCheck');
  const nextCheck = alarm ? alarm.scheduledTime : null;

  return {
    courseCount: courses.length,
    lastCheck: lastCheckTime,
    nextCheck: nextCheck ? new Date(nextCheck).toISOString() : null,
    interval: config.interval || 30,
    courses: courses.map(c => ({
      id: c.id,
      name: c.name,
      status: gradeData[c.id] || null
    }))
  };
}

// ====== 更新配置 ======
async function updateConfig(config) {
  const toSet = {};
  if (config.courses !== undefined) toSet.courses = config.courses;
  if (config.interval !== undefined) {
    toSet.interval = config.interval;
    setupAlarm();
  }

  // 如果课程变了，清理已删除课程的 gradeData
  if (config.courses !== undefined) {
    const existing = await chrome.storage.local.get('gradeData');
    const gradeData = existing.gradeData || {};
    const activeIds = new Set(config.courses.map(c => c.id));
    for (const id in gradeData) {
      if (!activeIds.has(id)) {
        delete gradeData[id];
      }
    }
    toSet.gradeData = gradeData;
  }

  await chrome.storage.local.set(toSet);
}

// ====== 获取最近通知 ======
async function getRecentNotifications() {
  const data = await chrome.storage.local.get('notifications');
  return (data.notifications || []).slice(0, 100);
}
