// ====== 工具 ======
let editingCourseId = null;

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatTime(isoStr) {
  if (!isoStr) return '--';
  const d = new Date(isoStr);
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  const hour = d.getHours().toString().padStart(2, '0');
  const min = d.getMinutes().toString().padStart(2, '0');
  return `${month}-${day} ${hour}:${min}`;
}

function showStatus(msg, type = 'info') {
  const bar = document.getElementById('statusBar');
  bar.textContent = msg;
  bar.className = 'status-bar ' + type;
  bar.classList.remove('hidden');
  setTimeout(() => bar.classList.add('hidden'), 5000);
}

// ====== 获取配置 ======
async function getConfig() {
  return chrome.storage.local.get(['courses', 'interval', 'gradeData']);
}

// ====== 加载课程列表 ======
async function loadCourses() {
  const config = await getConfig();
  const courses = config.courses || [];
  const gradeData = config.gradeData || {};
  const container = document.getElementById('courseList');

  if (courses.length === 0) {
    container.innerHTML = '<div style="color:#9ca3af;font-size:13px;padding:12px 0;">还没有添加课程，点击下方按钮添加</div>';
    return;
  }

  container.innerHTML = courses.map(c => {
    const data = gradeData[c.id];
    const lastCheck = data ? formatTime(data.lastCheck) : '尚未检查';
    const itemCount = data && data.items ? data.items.length : 0;
    return `<div class="course-item">
      <div class="info">
        <div class="name">${escapeHtml(c.name)}</div>
        <div class="url">${escapeHtml(c.url)}</div>
        <div style="font-size:11px;color:#9ca3af;margin-top:2px;">上次检查: ${lastCheck} | 成绩项: ${itemCount}</div>
      </div>
      <div class="actions">
        <button class="small" onclick="editCourse('${c.id}')">编辑</button>
        <button class="small danger" onclick="deleteCourse('${c.id}')">删除</button>
      </div>
    </div>`;
  }).join('');
}

// ====== 间隔保存 ======
document.getElementById('btnSaveInterval').addEventListener('click', async () => {
  const interval = parseInt(document.getElementById('checkInterval').value);
  if (isNaN(interval) || interval < 5 || interval > 480) {
    showStatus('请输入 5-480 之间的分钟数', 'error');
    return;
  }
  await chrome.runtime.sendMessage({ action: 'updateConfig', config: { interval } });
  showStatus(`检查间隔已设为 ${interval} 分钟`, 'success');
});

// ====== 添加/编辑课程 ======
document.getElementById('btnAddCourse').addEventListener('click', () => {
  editingCourseId = null;
  showCourseForm(null);
});

async function editCourse(id) {
  editingCourseId = id;
  const config = await getConfig();
  const course = (config.courses || []).find(c => c.id === id);
  if (course) showCourseForm(course);
}

function showCourseForm(course) {
  // 移除已有表单
  const existing = document.getElementById('courseForm');
  if (existing) existing.remove();

  const isEdit = !!course;
  const form = document.createElement('div');
  form.id = 'courseForm';
  form.className = 'course-form';
  form.innerHTML = `
    <div class="row">
      <div class="field">
        <label>课程名称</label>
        <input type="text" id="formName" placeholder="例如：商业数据分析" value="${isEdit ? escapeHtml(course.name) : ''}">
      </div>
    </div>
    <div class="row">
      <div class="field">
        <label>成绩页面 URL</label>
        <input type="text" id="formUrl" placeholder="https://ispace.uic.edu.cn/portal/site/..." value="${isEdit ? escapeHtml(course.url) : ''}">
        <div class="hint">在 iSpace 打开成绩页面后复制地址栏 URL</div>
      </div>
    </div>
    <div class="actions">
      <button onclick="saveCourseForm()" class="primary">${isEdit ? '保存修改' : '添加'}</button>
      <button onclick="cancelCourseForm()">取消</button>
    </div>
  `;

  document.getElementById('courseList').after(form);
  document.getElementById('formName').focus();
}

async function saveCourseForm() {
  const name = document.getElementById('formName').value.trim();
  const url = document.getElementById('formUrl').value.trim();

  if (!name) { showStatus('请输入课程名称', 'error'); return; }
  if (!url) { showStatus('请输入成绩页面 URL', 'error'); return; }

  // 验证 URL
  try {
    new URL(url);
  } catch {
    showStatus('URL 格式不正确', 'error');
    return;
  }

  const config = await getConfig();
  let courses = config.courses || [];

  if (editingCourseId) {
    courses = courses.map(c => c.id === editingCourseId ? { ...c, name, url } : c);
    showStatus(`课程 "${name}" 已更新`, 'success');
  } else {
    const newCourse = { id: genId(), name, url };
    courses.push(newCourse);
    showStatus(`课程 "${name}" 已添加`, 'success');
  }

  await chrome.runtime.sendMessage({ action: 'updateConfig', config: { courses } });
  cancelCourseForm();
  await loadCourses();
}

function cancelCourseForm() {
  const form = document.getElementById('courseForm');
  if (form) form.remove();
  editingCourseId = null;
}

// ====== 删除课程 ======
async function deleteCourse(id) {
  if (!confirm('确定要删除该课程吗？')) return;

  const config = await getConfig();
  const courses = (config.courses || []).filter(c => c.id !== id);
  await chrome.runtime.sendMessage({ action: 'updateConfig', config: { courses } });
  showStatus('课程已删除', 'info');
  await loadCourses();
}

// ====== 立即检查 ======
document.getElementById('btnCheckNow').addEventListener('click', async () => {
  const btn = document.getElementById('btnCheckNow');
  btn.textContent = '检查中...';
  btn.disabled = true;

  try {
    const result = await chrome.runtime.sendMessage({ action: 'checkNow' });
    const newCount = result.newAlerts ? result.newAlerts.length : 0;
    showStatus(`检查完成，发现 ${newCount} 条新通知`, newCount > 0 ? 'success' : 'info');
    await loadCourses();
  } catch (e) {
    showStatus('检查失败: ' + e.message, 'error');
  }

  btn.textContent = '立即检查所有课程';
  btn.disabled = false;
});

// ====== 通知历史 ======
async function loadNotifications() {
  try {
    const notifications = await chrome.runtime.sendMessage({ action: 'getNotifications' });
    const list = document.getElementById('notificationList');

    if (!notifications || notifications.length === 0) {
      list.innerHTML = '<div style="color:#9ca3af;font-size:13px;">暂无通知</div>';
      return;
    }

    list.innerHTML = notifications.map(n => {
      const typeLabel = n.type === 'new_grade' ? '新成绩' : (n.type === 'login_required' ? '登录过期' : '错误');
      return `<div class="notification-item">
        <div class="meta">${escapeHtml(n.course)} | ${typeLabel} | ${formatTime(n.time)}</div>
        <div class="msg">${escapeHtml(n.message || n.item || '')}</div>
      </div>`;
    }).join('');
  } catch (e) {
    console.error(e);
  }
}

document.getElementById('btnRefreshNotifications').addEventListener('click', loadNotifications);
document.getElementById('btnClearNotifications').addEventListener('click', async () => {
  if (!confirm('清除所有通知历史？')) return;
  await chrome.runtime.sendMessage({ action: 'clearNotifications' });
  await loadNotifications();
  showStatus('通知历史已清除', 'info');
});

// ====== 加载间隔 ======
async function loadInterval() {
  const config = await getConfig();
  document.getElementById('checkInterval').value = config.interval || 30;
}

// ====== 初始化 ======
async function init() {
  await loadInterval();
  await loadCourses();
  await loadNotifications();
}

document.addEventListener('DOMContentLoaded', init);
