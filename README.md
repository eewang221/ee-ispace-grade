# iSpace Grade Notifier

[![Edge](https://img.shields.io/badge/Edge-Chromium-0078D7?logo=microsoft-edge)](https://www.microsoft.com/edge)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

自动检测 UIC iSpace 课程成绩更新，发现新成绩时弹出 Windows 桌面通知。无需反复手动刷新，扩展在后台静默检查，有新成绩第一时间告诉你。

---

## 功能特性

- **自动检查** — 定时在后台抓取成绩页面，无需手动操作
- **桌面通知** — 新成绩出现时 Windows 右下角弹窗提醒
- **多课程支持** — 添加任意多门课程，每门独立监控
- **登录状态检测** — 登录过期自动提示，不会漏报
- **检查间隔可调** — 默认 30 分钟，可按需调整
- **隐私安全** — 不保存密码，只借用浏览器已有的登录状态

## 快速开始

### 前置条件

- Microsoft Edge (Chromium 版)
- UIC iSpace 账号 (ispace.uic.edu.cn)

### 安装

**方式一：下载 ZIP**

1. 点击本页面右上角绿色 **Code** → **Download ZIP**
2. 解压到本地文件夹
3. 打开 Edge，地址栏输入 `edge://extensions/`
4. 开启左下角 **"开发人员模式"**
5. 点击 **"加载解压缩的扩展"**，选择 `src` 文件夹

**方式二：命令行**

```bash
git clone https://github.com/eewang221/ee-ispace-grade.git
```

然后重复上述步骤 3-5。

### 首次使用

1. 在 Edge 中登录 [iSpace](https://ispace.uic.edu.cn)
2. 进入某门课程 → 点击 **Gradebook / 成绩**
3. 复制地址栏完整 URL
4. 点击扩展图标 ![](src/icons/icon16.png) → 填写课程名称和 URL → **添加课程**
5. 点击 **"立即检查"** 测试是否正常工作

扩展会自动按设定间隔检查，有新成绩时弹出通知。

---

## 如何使用

### 添加课程

扩展图标 → 弹出面板 → 填写：

| 字段 | 说明 |
|------|------|
| 课程名称 | 任意名称，如"商业数据分析" |
| 成绩页面 URL | 在 iSpace 打开成绩页面后从地址栏复制 |

### 手动检查

扩展图标 → **"立即检查"**

### 调整检查间隔

扩展图标 → **"设置"** → 修改间隔分钟数 → **"保存间隔"**

建议 15–60 分钟，频率过高可能被服务器限制。

### 查看通知历史

扩展图标 → 面板显示最近通知；或在 **"设置"** 页查看完整历史。

---

## 项目结构

```
ee-ispace-grade/
├── src/                    # 扩展源码
│   ├── manifest.json       # 扩展清单 (MV3)
│   ├── background.js       # 后台服务 (定时检查 + 通知)
│   ├── popup.html          # 弹出面板
│   ├── popup.js
│   ├── options.html        # 设置页面
│   ├── options.js
│   └── icons/              # 扩展图标
├── install.bat             # Windows 安装助手
├── .gitignore
├── LICENSE
└── README.md
```

---

## 工作原理

```
用户登录 iSpace
      ↓
扩展定时发起 HTTP 请求 (借用浏览器 Cookie)
      ↓
获取成绩页面 HTML → 解析成绩数据
      ↓
与上次结果比对
      ↓
发现新成绩 → Windows 桌面通知
无变化 → 静默等待下次检查
```

- 扩展 **不会保存或传输** 你的密码
- 所有数据存储在浏览器本地 (`chrome.storage.local`)
- 仅在配置的检查间隔内访问 iSpace

---

## 技术栈

| 项目 | 说明 |
|------|------|
| 架构 | Manifest V3 |
| 后台 | Service Worker |
| 存储 | chrome.storage.local |
| 通知 | chrome.notifications |
| 定时 | chrome.alarms |
| 兼容 | Edge / Chrome (Chromium) |

---

## 许可证

[MIT](LICENSE)
