document.addEventListener('DOMContentLoaded', async () => {
  await loadStatus();
  await loadNotifications();

  document.getElementById('btnCheckNow').addEventListener('click', async () => {
    const btn = document.getElementById('btnCheckNow');
    btn.textContent = '检查中...';
    btn.disabled = true;

    try {
      const result = await chrome.runtime.sendMessage({ action: 'checkNow' });
      await loadStatus();
      await loadNotifications();
    } catch (e) {
      console.error(e);
    }

    btn.textContent = '立即检查';
    btn.disabled = false;
  });

  document.getElementById('btnOptions').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  document.getElementById('btnAddCourse').addEventListener('click', addCourse);
  document.getElementById('btnOpenSettings').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
});

async function addCourse() {
  const name = document.getElementById('inputName').value.trim();
  const url = document.getElementById('inputUrl').value.trim();
  const msg = document.getElementById('addMsg');

  if (!name) { showAddMsg('请输入课程名称', 'error'); return; }
  if (!url) { showAddMsg('请输入成绩页面 URL', 'error'); return; }

  try { new URL(url); }
  catch { showAddMsg('URL 格式不正确，请复制完整的地址栏 URL', 'error'); return; }

  try {
    const status = await chrome.runtime.sendMessage({ action: 'getStatus' });
    const courses = status.courses || [];
    const newCourse = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, url };
    courses.push(newCourse);

    await chrome.runtime.sendMessage({ action: 'updateConfig', config: { courses } });

    document.getElementById('inputName').value = '';
    document.getElementById('inputUrl').value = '';
    showAddMsg(`"${name}" 已添加成功！`, 'success');
    await loadStatus();
  } catch (e) {
    showAddMsg('添加失败: ' + e.message, 'error');
  }
}

function showAddMsg(text, type) {
  const msg = document.getElementById('addMsg');
  msg.textContent = text;
  msg.className = 'msg ' + type + ' visible';
  if (type === 'success') {
    setTimeout(() => { msg.className = 'msg hidden'; }, 3000);
  }
}

async function loadStatus() {
  try {
    const status = await chrome.runtime.sendMessage({ action: 'getStatus' });
    const badge = document.getElementById('statusBadge');
    const lastCheck = document.getElementById('lastCheck');
    const nextCheck = document.getElementById('nextCheck');
    const courseList = document.getElementById('courseList');

    // 状态徽章
    if (status.lastCheck) {
      badge.textContent = '运行中';
      badge.className = 'status-badge ok';
    } else {
      badge.textContent = '待检查';
      badge.className = 'status-badge warn';
    }

    // 时间
    lastCheck.textContent = status.lastCheck ? formatTime(status.lastCheck) : '尚未检查';
    nextCheck.textContent = status.nextCheck ? formatTime(status.nextCheck) : '请配置课程';

    // 课程列表
    if (status.courses.length === 0) {
      courseList.innerHTML = '<div class="empty">尚未添加课程<br>请前往 <a href="#" id="goSettings">设置</a> 添加</div>';
      document.getElementById('goSettings')?.addEventListener('click', () => chrome.runtime.openOptionsPage());
    } else {
      courseList.innerHTML = status.courses.map(c => {
        let statusText = '待检查';
        let statusClass = 'init';
        if (c.status) {
          statusText = formatTime(c.status.lastCheck);
          statusClass = 'ok';
        }
        return `<div class="course-item">
          <span class="course-name">${escapeHtml(c.name)}</span>
          <span class="course-status ${statusClass}">${statusText}</span>
        </div>`;
      }).join('');
    }
  } catch (e) {
    console.error('Failed to load status:', e);
  }
}

async function loadNotifications() {
  try {
    const notifications = await chrome.runtime.sendMessage({ action: 'getNotifications' });
    const list = document.getElementById('notificationList');

    if (!notifications || notifications.length === 0) {
      list.innerHTML = '<div class="empty">暂无通知</div>';
      return;
    }

    list.innerHTML = notifications.slice(0, 20).map(n => {
      const tagClass = n.type === 'new_grade' ? '' : (n.type === 'login_required' ? 'style="background:#fee2e2;color:#dc2626"' : 'style="background:#fef3c7;color:#d97706"');
      return `<div class="notification-item">
        <span class="course-tag" ${tagClass}>${escapeHtml(n.course)}</span>
        <span class="time">${formatTime(n.time)}</span>
        <div class="msg">${escapeHtml(n.message || n.item || '')}</div>
      </div>`;
    }).join('');
  } catch (e) {
    console.error('Failed to load notifications:', e);
  }
}

function formatTime(isoStr) {
  const d = new Date(isoStr);
  const now = new Date();
  const diff = now - d;

  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';

  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  const hour = d.getHours().toString().padStart(2, '0');
  const min = d.getMinutes().toString().padStart(2, '0');
  return `${month}-${day} ${hour}:${min}`;
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
