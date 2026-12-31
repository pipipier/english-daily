// English Daily 桌面版：主窗口直接打开线上站点，另开一个置顶的透明悬浮窗显示当前朗读的句子
const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, net, protocol, screen, shell, systemPreferences } = require('electron');
const { Readable } = require('node:stream');
const fs = require('node:fs');
const path = require('node:path');

const SITE = 'https://pipipier.github.io/english-daily/';
const LOCAL = `${SITE}local/`; // 本地课程：同一套网页，课程数据换成本机课程库里的
const LANGS = ['both', 'enph', 'en', 'zh'];

let mainWin = null;
let overlayWin = null;
let settingsWin = null;
let tray = null;
let quitting = false;
let lastState = null;

// ---------- 设置：存在 userData/settings.json，设置窗口改、悬浮窗用 ----------
const DEFAULTS = {
  visible: true,
  locked: false,
  lang: 'both',        // 悬浮窗显示：中英 / 英文+短语 / 英文 / 中文
  fontSize: 28,
  font: 'system',
  bold: true,
  align: 'center',
  textColor: '#ffffff',
  readColor: '#ffe066', // 已经读过的词
  zhColor: '#e5e7ea',
  bgColor: '#13171c',
  bgOpacity: 0,
  outline: false,       // 文字描边
  karaoke: true,        // 按朗读进度逐词变色
};

const bool = (v) => typeof v === 'boolean';
const oneOf = (...list) => (v) => list.includes(v);
const between = (min, max) => (v) => typeof v === 'number' && v >= min && v <= max;
const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const VALID = {
  visible: bool,
  locked: bool,
  lang: oneOf(...LANGS),
  fontSize: between(14, 72),
  font: oneOf('system', 'serif', 'rounded', 'mono'),
  bold: bool,
  align: oneOf('left', 'center', 'right'),
  textColor: hex,
  readColor: hex,
  zhColor: hex,
  bgColor: hex,
  bgOpacity: between(0, 1),
  outline: bool,
  karaoke: bool,
};

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const settings = { ...DEFAULTS, bounds: null };

// 只接受认识的、合法的值；返回有没有改动
function patchSettings(patch) {
  let changed = false;
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (VALID[key]?.(value) && settings[key] !== value) {
      settings[key] = value;
      changed = true;
    }
  }
  return changed;
}

function loadSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    patchSettings(saved);
    const b = saved.bounds;
    if (b && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k]))) settings.bounds = b;
  } catch { /* 第一次运行没有文件 */ }
}

let saveTimer = null;
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.promises.writeFile(settingsFile(), JSON.stringify(settings, null, 2)).catch((err) => console.error(err));
  }, 300);
}

// ---------- 本地课程库 ----------
// 自己加的课程（比如用 tools/bbc_eaw.py 做的）放在 userData/library，只在这台电脑上，不随网站发布。
// 做法：地址 SITE/local/ 下的网页和脚本照旧取线上那一份，只有 output/ 里的课程数据改读本机文件，
// 首页和分类换成应用自带的（desktop/local/）：本地课程按课程类型分栏。
// 这样和线上课程是同一个站点：生词本、学习记录、偏好设置都是共用的。
const libraryDir = () => path.join(app.getPath('userData'), 'library');
const MIME = { '.json': 'application/json; charset=utf-8', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
const LOCAL_SCRIPTS = { 'assets/data.js': 'data.js', 'assets/home.js': 'home.js' };
const online = (url) => net.fetch(url, { bypassCustomProtocolHandlers: true });

async function serveLibraryFile(rel, request) {
  const root = libraryDir();
  const file = path.resolve(root, rel);
  const stat = file.startsWith(root + path.sep) ? await fs.promises.stat(file).catch(() => null) : null;
  if (!stat?.isFile()) {
    // 课程库还是空的：给一个空列表；其它找不到的（比如从生词本点进一篇线上课程）去线上取
    if (rel === 'index.json') return Response.json({ lessons: [] });
    return online(`${SITE}output/${rel}`);
  }
  const headers = {
    'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  };
  // 音频拖动进度靠 Range 请求
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  let start = 0;
  let end = stat.size - 1;
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else {
      start = Math.max(0, stat.size - Number(range[2]));
    }
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  headers['Content-Length'] = String(end - start + 1);
  const body = request.method === 'HEAD' || stat.size === 0 ? null : Readable.toWeb(fs.createReadStream(file, { start, end }));
  return new Response(body, { status: range ? 206 : 200, headers });
}

async function serveLocalScript(name) {
  const code = await fs.promises.readFile(path.join(__dirname, 'local', name), 'utf8');
  return new Response(code, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' } });
}

function installLocalLibrary() {
  fs.mkdirSync(libraryDir(), { recursive: true });
  protocol.handle('https', (request) => {
    if (!request.url.startsWith(LOCAL)) return net.fetch(request, { bypassCustomProtocolHandlers: true });
    const { pathname, search } = new URL(request.url);
    const rel = decodeURIComponent(pathname.slice(new URL(LOCAL).pathname.length));
    if (rel.startsWith('output/')) return serveLibraryFile(rel.slice('output/'.length), request);
    if (Object.hasOwn(LOCAL_SCRIPTS, rel)) return serveLocalScript(LOCAL_SCRIPTS[rel]);
    return online(SITE + rel + search);
  });
}

const openCourses = (url) => { showMain(); mainWin?.loadURL(url); };

// ---------- 主窗口 ----------
const inSite = (url) => url.startsWith(SITE);

function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 1100,
    height: 820,
    minWidth: 380,
    minHeight: 480,
    title: 'English Daily',
    webPreferences: {
      preload: path.join(__dirname, 'site-preload.js'),
      backgroundThrottling: false, // 窗口藏起来时照常播放、照常报告进度
      autoplayPolicy: 'no-user-gesture-required', // 全局快捷键不算页面内的点击
    },
  });
  mainWin.loadURL(SITE);

  const wc = mainWin.webContents;
  // 站外链接（新闻来源等）交给系统浏览器
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (inSite(url) || url.startsWith('file://')) return;
    e.preventDefault();
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });
  wc.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && inSite(url)) mainWin.loadFile(path.join(__dirname, 'offline.html'));
  });
  // 离开课程页（回首页、生词本）时清空悬浮窗
  wc.on('did-start-navigation', (_e, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) pushState(null);
  });

  // 关窗口只是藏起来：音频和悬浮窗继续工作
  mainWin.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    mainWin.hide();
  });
}

function showMain() {
  if (!mainWin) return;
  mainWin.show();
  mainWin.focus();
}

// ---------- 悬浮窗 ----------
function defaultOverlayBounds() {
  const { workArea } = screen.getPrimaryDisplay();
  const width = Math.min(960, workArea.width - 80);
  const height = 110;
  return { x: Math.round(workArea.x + (workArea.width - width) / 2), y: workArea.y + workArea.height - height - 40, width, height };
}

// 存下来的位置如果已经不在任何屏幕上（拔了外接显示器），回到默认位置
function overlayBounds() {
  const b = settings.bounds;
  if (!b) return defaultOverlayBounds();
  const visible = screen.getAllDisplays().some(({ workArea: a }) =>
    b.x < a.x + a.width - 60 && b.x + b.width > a.x + 60 && b.y < a.y + a.height - 30 && b.y + 30 > a.y);
  return visible ? b : defaultOverlayBounds();
}

function createOverlay() {
  overlayWin = new BrowserWindow({
    ...overlayBounds(),
    minWidth: 320,
    minHeight: 40,
    type: 'panel', // macOS 的浮动面板：不抢焦点，能显示在全屏应用上面
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: true,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false, // 点悬浮窗不抢走正在用的软件的焦点
    show: false,
    webPreferences: { preload: path.join(__dirname, 'overlay-preload.js'), backgroundThrottling: false },
  });
  // 层级用 floating：在普通窗口上面，但在 Dock 和各种菜单下面。
  // 再高（比如 screen-saver）的话，这个透明窗口会盖在右键菜单上把点击吃掉——Dock 菜单里的「退出」就点不动了。
  overlayWin.setAlwaysOnTop(true, 'floating');
  // skipTransformProcessType：默认做法会把应用临时变成「无 Dock 图标」的后台程序，
  // 之后 Dock 图标就不正常了（不显示，或者右键没有「退出」）。面板窗口不需要这一步也能盖在全屏应用上。
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  overlayWin.loadFile(path.join(__dirname, 'overlay.html'));
  overlayWin.once('ready-to-show', applySettings);

  const remember = () => {
    settings.bounds = overlayWin.getBounds();
    saveSettings();
  };
  overlayWin.on('moved', remember);
  overlayWin.on('resized', remember);
  overlayWin.on('closed', () => { overlayWin = null; });
}

function resetOverlayPosition() {
  settings.bounds = null;
  overlayWin?.setBounds(defaultOverlayBounds());
  saveSettings();
}

const send = (win, channel, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};

const config = () => {
  const { bounds, ...rest } = settings;
  return rest;
};

// 设置变了：悬浮窗、设置窗口、菜单一起更新
function applySettings() {
  if (overlayWin) {
    overlayWin.setIgnoreMouseEvents(settings.locked); // 锁定后鼠标穿透到下面的窗口
    if (settings.visible) overlayWin.showInactive();
    else overlayWin.hide();
  }
  send(overlayWin, 'config', config());
  send(settingsWin, 'config', config());
  buildMenus();
  saveSettings();
}

function pushState(state) {
  const modesChanged = ['repeat', 'pageLang', 'title', 'hasPrev', 'hasNext'].some((k) => state?.[k] !== lastState?.[k]);
  lastState = state;
  send(overlayWin, 'state', state);
  if (modesChanged) buildMenus(); // 菜单里的循环方式、正文语言跟着页面走
}

// ---------- 设置窗口 ----------
function openSettings() {
  if (settingsWin) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 440,
    height: 720,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    title: '悬浮字幕设置',
    webPreferences: { preload: path.join(__dirname, 'settings-preload.js') },
  });
  settingsWin.loadFile(path.join(__dirname, 'settings.html'));
  settingsWin.on('closed', () => { settingsWin = null; });
}

// ---------- 命令：快捷键和菜单都走这里 ----------
const playerCommand = (name) => () => send(mainWin, 'command', name);
const setRepeat = (mode) => mainWin?.webContents.send('command', 'repeat', mode);
const setPageLang = (lang) => mainWin?.webContents.send('command', 'pageLang', lang);
const setOverlayLang = (lang) => { if (patchSettings({ lang })) applySettings(); };

const COMMANDS = {
  toggle: playerCommand('toggle'),
  prev: playerCommand('prev'),
  next: playerCommand('next'),
  replay: playerCommand('replay'),
  prevLesson: playerCommand('prevLesson'),
  nextLesson: playerCommand('nextLesson'),
  overlay() { settings.visible = !settings.visible; applySettings(); },
  lock() {
    settings.locked = !settings.locked;
    if (settings.locked) settings.visible = true; // 锁定一个看不见的窗口没有意义
    applySettings();
  },
  lang() { settings.lang = LANGS[(LANGS.indexOf(settings.lang) + 1) % LANGS.length]; applySettings(); },
};

const run = (name) => COMMANDS[name]?.();

// 全局快捷键：在别的软件里也生效
const SHORTCUTS = [
  ['Alt+CommandOrControl+Space', 'toggle', '播放 / 暂停'],
  ['Alt+CommandOrControl+Left', 'prev', '上一句'],
  ['Alt+CommandOrControl+Right', 'next', '下一句'],
  ['Alt+CommandOrControl+R', 'replay', '重听当前句'],
  ['Shift+Alt+CommandOrControl+Left', 'prevLesson', '上一篇'],
  ['Shift+Alt+CommandOrControl+Right', 'nextLesson', '下一篇'],
  ['Alt+CommandOrControl+L', 'overlay', '显示悬浮字幕'],
  ['Alt+CommandOrControl+K', 'lock', '锁定悬浮字幕（鼠标穿透）'],
  ['Alt+CommandOrControl+J', 'lang', '悬浮字幕：中英 / 英文+短语 / 英文 / 中文'],
];

const failedShortcuts = [];
function registerShortcuts() {
  for (const [accelerator, name] of SHORTCUTS) {
    if (!globalShortcut.register(accelerator, () => run(name))) failedShortcuts.push(accelerator);
  }
  if (failedShortcuts.length) console.warn('快捷键被其他软件占用：', failedShortcuts.join(', '));
}

function buildMenus() {
  // registerAccelerator: false —— 只在菜单里显示按键，实际由 globalShortcut 响应，免得触发两次
  const item = ([accelerator, name, label], extra = {}) => ({
    label: failedShortcuts.includes(accelerator) ? `${label}（快捷键被占用）` : label,
    accelerator,
    registerAccelerator: false,
    click: () => run(name),
    ...extra,
  });
  const [toggle, prev, next, replay, prevLesson, nextLesson, overlay, lock, lang] = SHORTCUTS;
  const header = (label) => ({ label, enabled: false });
  const radios = (options, current, pick, enabled = true) => options.map(([value, label]) => (
    { label, type: 'radio', checked: current === value, enabled, click: () => pick(value) }));

  // 没开着课程页时（首页、生词本）没有播放器：相关菜单灰掉
  const repeat = lastState?.repeat ?? null;
  const pageLang = lastState?.pageLang ?? null;
  const playItems = [item(toggle), item(prev), item(next), item(replay),
    item(prevLesson, { enabled: Boolean(lastState?.hasPrev) }), item(nextLesson, { enabled: Boolean(lastState?.hasNext) })];
  const repeatItems = radios(
    [['off', '不循环'], ['sentence', '单句循环'], ['one', '单篇循环'], ['list', '列表循环']],
    repeat, setRepeat, repeat !== null);
  const pageLangItems = radios([['en', '英文'], ['both', '中英文'], ['zh', '中文']], pageLang, setPageLang, pageLang !== null);
  const overlayLangItems = radios([['both', '中英文'], ['enph', '英文 + 短语'], ['en', '英文'], ['zh', '中文']], settings.lang, setOverlayLang);
  const overlayItems = [
    item(overlay, { type: 'checkbox', checked: settings.visible }),
    item(lock, { type: 'checkbox', checked: settings.locked }),
  ];
  const settingsItem = { label: '悬浮字幕设置…', accelerator: 'CommandOrControl+,', click: openSettings };
  const resetItem = { label: '悬浮字幕回到默认位置', click: resetOverlayPosition };

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: app.name,
      submenu: [
        { role: 'about' }, { type: 'separator' }, settingsItem, { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: '播放',
      submenu: [...playItems, { type: 'separator' }, header('循环方式'), ...repeatItems,
        { type: 'separator' }, header('正文显示'), ...pageLangItems],
    },
    {
      label: '悬浮字幕',
      submenu: [...overlayItems, item(lang), { type: 'separator' }, header('显示内容'), ...overlayLangItems,
        { type: 'separator' }, resetItem, settingsItem],
    },
    {
      label: '显示',
      submenu: [
        { label: '打开主窗口', accelerator: 'CommandOrControl+1', click: showMain },
        { label: '在线课程', accelerator: 'CommandOrControl+2', click: () => openCourses(SITE) },
        { label: '本地课程', accelerator: 'CommandOrControl+3', click: () => openCourses(LOCAL) },
        { label: '打开本地课程文件夹', click: () => shell.openPath(libraryDir()) },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ]));

  // 菜单栏图标：点开直接切换各项设置；主窗口藏着、悬浮窗锁着时也能操作
  const quickMenu = [
    header(lastState?.title || 'English Daily'),
    { label: '打开主窗口', click: showMain },
    { label: '在线课程', click: () => openCourses(SITE) },
    { label: '本地课程', click: () => openCourses(LOCAL) },
    { type: 'separator' },
    ...playItems,
    { type: 'separator' },
    header('循环方式'),
    ...repeatItems,
    { type: 'separator' },
    header('正文显示'),
    ...pageLangItems,
    { type: 'separator' },
    header('悬浮字幕'),
    ...overlayItems,
    ...overlayLangItems,
    { type: 'separator' },
    { label: '悬浮字幕设置…', click: openSettings },
    resetItem,
  ];
  tray?.setContextMenu(Menu.buildFromTemplate([...quickMenu, { type: 'separator' }, { role: 'quit', label: '退出 English Daily' }]));
  // 右键 Dock 图标也是同一份菜单（菜单栏图标被刘海或其他图标挤掉时用）；「退出」Dock 自己会加
  app.dock?.setMenu(Menu.buildFromTemplate(quickMenu));
}

// 新的菜单栏图标默认排在最左边，图标一多就被挤到刘海后面看不见。
// 系统把每个图标的位置（离屏幕右边多远）记在应用的偏好里：第一次运行时给一个靠右的位置。
const TRAY_POSITION_KEY = 'NSStatusItem Preferred Position Item-0';

function createTray() {
  if (process.platform === 'darwin' && !systemPreferences.getUserDefault(TRAY_POSITION_KEY, 'float')) {
    systemPreferences.setUserDefault(TRAY_POSITION_KEY, 'float', 320);
  }
  // 文件名以 Template 结尾：系统按深色/浅色菜单栏自动反色，@2x 版本自动选用
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'trayTemplate.png')));
  tray.setToolTip('English Daily');
}

// ---------- IPC ----------
ipcMain.on('player-state', (e, state) => {
  if (e.sender === mainWin?.webContents) pushState(state);
});
ipcMain.on('overlay-ready', (e) => {
  if (e.sender !== overlayWin?.webContents) return;
  send(overlayWin, 'config', config());
  send(overlayWin, 'state', lastState);
});
// 悬浮窗按文字多少自己调高度（宽度和位置由用户拖）
ipcMain.on('overlay-height', (e, height) => {
  if (e.sender !== overlayWin?.webContents || !Number.isFinite(height)) return;
  const b = overlayWin.getBounds();
  const h = Math.max(40, Math.min(600, Math.ceil(height)));
  if (h !== b.height) overlayWin.setBounds({ ...b, height: h });
});

const fromSettings = (e) => e.sender === settingsWin?.webContents;
ipcMain.handle('settings-get', (e) => (fromSettings(e) ? { config: config(), shortcuts: SHORTCUTS.map(([keys, , label]) => ({ keys, label, failed: failedShortcuts.includes(keys) })) } : null));
ipcMain.on('settings-set', (e, patch) => {
  if (fromSettings(e) && patchSettings(patch)) applySettings();
});
ipcMain.on('settings-reset', (e) => {
  if (!fromSettings(e)) return;
  Object.assign(settings, DEFAULTS);
  applySettings();
});
ipcMain.on('settings-reset-position', (e) => {
  if (fromSettings(e)) resetOverlayPosition();
});

// ---------- 启动 ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showMain);
  app.whenReady().then(() => {
    // 开发时（npm start）Dock 里也用自己的图标；打包后图标在 .app 里
    if (!app.isPackaged) app.dock?.setIcon(path.join(__dirname, 'build', 'icon.png'));
    loadSettings();
    installLocalLibrary();
    registerShortcuts();
    createTray();
    buildMenus();
    createMainWindow();
    createOverlay();
    if (process.argv.includes('--settings')) openSettings();
    app.on('activate', showMain);
  });
  app.on('before-quit', () => {
    quitting = true;
    // 退出就是退出：所有窗口直接销毁，不走「能不能关」的询问（页面、打印窗口等都拦不住）
    for (const win of BrowserWindow.getAllWindows()) win.destroy();
    // 万一正常流程还是被什么卡住，半秒后强制结束进程
    setTimeout(() => app.exit(0), 500);
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => app.quit());
}
