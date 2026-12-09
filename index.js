const VERSION = '1.1.0';
const STORAGE_KEY = 'tavern-toolbox.hidden-wand-items.v1';
const MENU_SELECTOR = '#extensionsMenu';
const SETTINGS_HOST_SELECTORS = ['#extensions_settings2', '#extensions_settings'];

const runtime = {
  previousDisplay: new WeakMap(),
  observer: null,
  observedMenu: null,
  refreshTimer: null,
};

function safeText(value, fallback = '') {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text || fallback;
}

function loadHiddenKeys() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter(v => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveHiddenKeys(keys) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...keys]));
  } catch (error) {
    console.warn('[Tavern Toolbox] Failed to save settings:', error);
  }
}

function humanizeId(id) {
  const raw = safeText(id)
    .replace(/^#/, '')
    .replace(/_wand_container$/i, '')
    .replace(/_container$/i, '')
    .replace(/_wand$/i, '')
    .replace(/^wand_?/i, '');

  const known = {
    data_bank: '查看全局、角色或数据文件',
    attach_file: '将文件或图像附加到当前聊天中',
    sd: '触发 Stable Diffusion',
    caption: '生成图片描述',
    gallery: '展示图库',
    tts: 'TTS 播放/暂停',
    screen_share: '屏幕共享',
    prompt_inspector: 'Prompt Inspector',
    emulatorjs: 'EmulatorJS',
    notebook: 'Notebook',
    chess: 'Chess',
    token_counter: 'Token 计数器',
    dice: 'Dice',
    objective: 'Objective',
  };

  if (known[raw]) return known[raw];
  if (!raw) return '';
  return raw.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
}

function getLabel(element) {
  const direct = [
    element.getAttribute?.('aria-label'),
    element.getAttribute?.('title'),
    element.dataset?.name,
    element.dataset?.label,
  ];

  for (const value of direct) {
    const text = safeText(value);
    if (text) return text;
  }

  const descendants = element.querySelectorAll?.('[aria-label], [title], button, .menu_button, .extensionsMenuExtensionButton, span, a') || [];
  for (const child of descendants) {
    const values = [
      child.getAttribute?.('aria-label'),
      child.getAttribute?.('title'),
      child.dataset?.name,
      child.dataset?.label,
      child.innerText,
      child.textContent,
    ];
    for (const value of values) {
      const text = safeText(value);
      if (text && !/^(fa-|fas |far |fab )/i.test(text)) return text;
    }
  }

  const ownText = safeText(element.innerText || element.textContent);
  if (ownText) return ownText;
  return humanizeId(element.id) || '未命名菜单项';
}

function getKey(element, index) {
  if (element.id) return `id:${element.id}`;
  return `label:${getLabel(element)}|index:${index}`;
}

function getMenu() {
  return document.querySelector(MENU_SELECTOR);
}

function getItems() {
  const menu = getMenu();
  if (!menu) return [];
  return [...menu.children]
    .filter(el => el instanceof HTMLElement)
    .map((element, index) => ({
      element,
      key: getKey(element, index),
      label: getLabel(element),
      meta: element.id ? `#${element.id}` : '按菜单文字识别',
    }));
}

function hideElement(element) {
  if (element.dataset.ttbHidden === '1') return;
  runtime.previousDisplay.set(element, {
    value: element.style.getPropertyValue('display'),
    priority: element.style.getPropertyPriority('display'),
  });
  element.style.setProperty('display', 'none', 'important');
  element.dataset.ttbHidden = '1';
}

function showElement(element) {
  if (element.dataset.ttbHidden !== '1') return;
  const previous = runtime.previousDisplay.get(element);
  if (previous?.value) {
    element.style.setProperty('display', previous.value, previous.priority || '');
  } else {
    element.style.removeProperty('display');
  }
  delete element.dataset.ttbHidden;
  runtime.previousDisplay.delete(element);
}

function applyHiddenState() {
  const hidden = loadHiddenKeys();
  for (const item of getItems()) {
    if (hidden.has(item.key)) hideElement(item.element);
    else showElement(item.element);
  }
  updateSummary();
}

function forceStyle(element, styles) {
  for (const [property, value] of Object.entries(styles)) {
    element.style.setProperty(property, value, 'important');
  }
}

function createButton(text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  forceStyle(button, {
    'display': 'inline-flex',
    'align-items': 'center',
    'justify-content': 'center',
    'width': 'auto',
    'min-width': 'max-content',
    'max-width': 'none',
    'height': 'auto',
    'min-height': '34px',
    'padding': '6px 10px',
    'margin': '0',
    'white-space': 'nowrap',
    'word-break': 'keep-all',
    'overflow-wrap': 'normal',
    'writing-mode': 'horizontal-tb',
    'line-height': '1.2',
    'font': 'inherit',
    'color': 'inherit',
    'border': '1px solid rgba(128,128,128,.4)',
    'border-radius': '8px',
    'background': 'rgba(127,127,127,.08)',
    'box-shadow': 'none',
    'flex': '0 0 auto',
  });
  return button;
}

function buildUi() {
  const root = document.createElement('div');
  root.id = 'ttb-root';
  root.style.cssText = 'margin:8px 0;';

  const top = document.createElement('div');
  top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 2px 8px;';
  const title = document.createElement('strong');
  title.textContent = 'Tavern Toolbox';
  const version = document.createElement('span');
  version.textContent = `v${VERSION}`;
  version.style.cssText = 'opacity:.58;font-size:.9em;';
  top.append(title, version);

  const feature = document.createElement('div');
  feature.style.cssText = 'border:1px solid rgba(128,128,128,.35);border-radius:10px;overflow:hidden;background:rgba(127,127,127,.04);';

  const header = document.createElement('button');
  header.type = 'button';
  header.id = 'ttb-wand-toggle';
  forceStyle(header, {
    'display': 'flex',
    'align-items': 'center',
    'width': '100%',
    'min-width': '0',
    'max-width': 'none',
    'min-height': '42px',
    'padding': '8px 10px',
    'margin': '0',
    'gap': '8px',
    'text-align': 'left',
    'white-space': 'normal',
    'font': 'inherit',
    'color': 'inherit',
    'border': '0',
    'border-radius': '0',
    'background': 'transparent',
    'box-shadow': 'none',
  });

  const headerTitle = document.createElement('span');
  headerTitle.textContent = '魔法棒管理';
  headerTitle.style.cssText = 'flex:1 1 auto;min-width:0;font-weight:700;';

  const summary = document.createElement('span');
  summary.id = 'ttb-summary';
  summary.textContent = '等待扫描';
  summary.style.cssText = 'flex:0 1 auto;max-width:50%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.62;font-size:.86em;';

  const arrow = document.createElement('span');
  arrow.id = 'ttb-arrow';
  arrow.textContent = '▸';
  arrow.style.cssText = 'flex:0 0 auto;opacity:.65;';

  header.append(headerTitle, summary, arrow);

  const content = document.createElement('div');
  content.id = 'ttb-content';
  content.hidden = true;
  content.style.cssText = 'padding:8px 10px 10px;border-top:1px solid rgba(128,128,128,.25);';

  const help = document.createElement('div');
  help.textContent = '只隐藏魔法棒菜单入口，不会停用或删除对应功能。';
  help.style.cssText = 'opacity:.66;font-size:.9em;line-height:1.35;margin-bottom:8px;';

  const toolbar = document.createElement('div');
  toolbar.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;';
  const rescan = createButton('↻ 重新扫描');
  rescan.id = 'ttb-rescan';
  const showAll = createButton('全部显示');
  showAll.id = 'ttb-show-all';
  toolbar.append(rescan, showAll);

  const empty = document.createElement('div');
  empty.id = 'ttb-empty';
  empty.textContent = '没有扫描到魔法棒菜单项。';
  empty.style.cssText = 'display:none;padding:8px 2px;opacity:.62;';

  const list = document.createElement('div');
  list.id = 'ttb-list';
  list.style.cssText = 'display:flex;flex-direction:column;gap:6px;';

  content.append(help, toolbar, empty, list);
  feature.append(header, content);
  root.append(top, feature);
  return root;
}

function ensureUi() {
  const host = SETTINGS_HOST_SELECTORS.map(s => document.querySelector(s)).find(Boolean);
  if (!host) return false;

  if (!document.querySelector('#ttb-root')) {
    host.appendChild(buildUi());
  }
  bindUi();
  updateSummary();
  return true;
}

function bindUi() {
  const header = document.querySelector('#ttb-wand-toggle');
  if (header && header.dataset.ttbBound !== '1') {
    header.dataset.ttbBound = '1';
    header.addEventListener('click', () => {
      const content = document.querySelector('#ttb-content');
      const arrow = document.querySelector('#ttb-arrow');
      if (!content || !arrow) return;
      const open = content.hidden;
      content.hidden = !open;
      arrow.textContent = open ? '▾' : '▸';
      if (open) renderList();
    });
  }

  const rescan = document.querySelector('#ttb-rescan');
  if (rescan && rescan.dataset.ttbBound !== '1') {
    rescan.dataset.ttbBound = '1';
    rescan.addEventListener('click', () => {
      observeMenu();
      applyHiddenState();
      renderList();
    });
  }

  const showAll = document.querySelector('#ttb-show-all');
  if (showAll && showAll.dataset.ttbBound !== '1') {
    showAll.dataset.ttbBound = '1';
    showAll.addEventListener('click', () => {
      saveHiddenKeys(new Set());
      applyHiddenState();
      renderList();
    });
  }
}

function updateSummary() {
  const target = document.querySelector('#ttb-summary');
  if (!target) return;
  const items = getItems();
  const hidden = loadHiddenKeys();
  const hiddenCount = items.filter(item => hidden.has(item.key)).length;
  target.textContent = items.length ? `${items.length} 项 · 隐藏 ${hiddenCount}` : '等待扫描';
}

function renderList() {
  const list = document.querySelector('#ttb-list');
  const empty = document.querySelector('#ttb-empty');
  if (!list || !empty) return;

  const items = getItems();
  const hidden = loadHiddenKeys();
  empty.style.display = items.length ? 'none' : 'block';

  const fragment = document.createDocumentFragment();
  for (const item of items) {
    const row = document.createElement('label');
    row.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 10px;border:1px solid rgba(128,128,128,.3);border-radius:9px;background:rgba(127,127,127,.055);';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = !hidden.has(item.key);
    checkbox.style.cssText = 'flex:0 0 auto;';

    const info = document.createElement('span');
    info.style.cssText = 'min-width:0;flex:1 1 auto;';
    const label = document.createElement('span');
    label.textContent = item.label;
    label.style.cssText = 'display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;';
    const meta = document.createElement('span');
    meta.textContent = item.meta;
    meta.style.cssText = 'display:block;margin-top:2px;opacity:.52;font-size:.8em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    info.append(label, meta);
    row.append(checkbox, info);

    checkbox.addEventListener('change', () => {
      const keys = loadHiddenKeys();
      if (checkbox.checked) keys.delete(item.key);
      else keys.add(item.key);
      saveHiddenKeys(keys);
      applyHiddenState();
      updateSummary();
    });

    fragment.appendChild(row);
  }

  list.replaceChildren(fragment);
  updateSummary();
}

function scheduleRefresh() {
  clearTimeout(runtime.refreshTimer);
  runtime.refreshTimer = setTimeout(() => {
    applyHiddenState();
    const content = document.querySelector('#ttb-content');
    if (content && !content.hidden) renderList();
  }, 80);
}

function observeMenu() {
  const menu = getMenu();
  if (!menu) return false;
  if (runtime.observedMenu === menu && runtime.observer) return true;

  runtime.observer?.disconnect();
  runtime.observedMenu = menu;
  runtime.observer = new MutationObserver(() => scheduleRefresh());
  runtime.observer.observe(menu, { childList: true });
  return true;
}

function boot() {
  ensureUi();
  observeMenu();
  applyHiddenState();

  let attempts = 0;
  const timer = setInterval(() => {
    attempts += 1;
    ensureUi();
    observeMenu();
    applyHiddenState();
    if (document.querySelector('#ttb-root') && getMenu()) clearInterval(timer);
    if (attempts >= 60) clearInterval(timer);
  }, 250);

  console.info(`[Tavern Toolbox] v${VERSION} loaded`);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
