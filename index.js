const VERSION = '2.1.0';
const STORAGE_KEY = 'tavern-toolbox.hidden-wand-items.v2';
const MENU_SELECTOR = '#extensionsMenu';
const HOST_SELECTORS = ['#extensions_settings2', '#extensions_settings'];

let menuObserver = null;
let cleanupObserver = null;
let refreshTimer = null;

function text(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function loadHidden() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

function saveHidden(set) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
}

function cleanLegacyUi() {
  const selectors = [
    '#ttb-modal', '#ttb-launcher', '#ttb-settings', '#ttb-root',
    '#ttb_wand_manager_container', '#ttb_wand_manager', '#ttb-wand-style-v2',
    '.ttb-modal', '.ttb-modal-backdrop', '.ttb-modal-panel'
  ];
  for (const selector of selectors) {
    document.querySelectorAll(selector).forEach(node => node.remove());
  }
}

function watchLegacyUi() {
  cleanupObserver?.disconnect();
  cleanupObserver = new MutationObserver(() => cleanLegacyUi());
  cleanupObserver.observe(document.documentElement, { childList: true, subtree: true });
}

function getMenu() {
  return document.querySelector(MENU_SELECTOR);
}

function readableId(id) {
  const raw = text(id)
    .replace(/_wand_container$/i, '')
    .replace(/_container$/i, '')
    .replace(/_wand$/i, '');
  if (!raw) return '';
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
  return raw.replace(/[_-]+/g, ' ').trim();
}

function getLabel(el) {
  const direct = [
    el.getAttribute?.('aria-label'),
    el.getAttribute?.('title'),
    el.dataset?.name,
    el.dataset?.label,
  ];
  for (const value of direct) {
    const v = text(value);
    if (v) return v;
  }

  const children = el.querySelectorAll?.('[aria-label],[title],button,.menu_button,a,span') || [];
  for (const child of children) {
    const values = [
      child.getAttribute?.('aria-label'),
      child.getAttribute?.('title'),
      child.innerText,
      child.textContent,
    ];
    for (const value of values) {
      const v = text(value);
      if (v) return v;
    }
  }

  const own = text(el.innerText || el.textContent);
  if (own) return own;
  return readableId(el.id) || '未命名菜单项';
}

function getItems() {
  const menu = getMenu();
  if (!menu) return [];
  return [...menu.children]
    .filter(el => el instanceof HTMLElement)
    .map((el, index) => ({
      el,
      key: el.id ? `id:${el.id}` : `row:${index}:${getLabel(el)}`,
      label: getLabel(el),
      meta: el.id ? `#${el.id}` : '',
    }));
}

function applyHidden() {
  const hidden = loadHidden();
  for (const item of getItems()) {
    if (hidden.has(item.key)) {
      item.el.style.setProperty('display', 'none', 'important');
      item.el.dataset.ttb2Hidden = '1';
    } else if (item.el.dataset.ttb2Hidden === '1') {
      item.el.style.removeProperty('display');
      delete item.el.dataset.ttb2Hidden;
    }
  }
  updateSummary();
}

function findHost() {
  return HOST_SELECTORS.map(s => document.querySelector(s)).find(Boolean) || null;
}

function buildUi() {
  const root = document.createElement('div');
  root.id = 'ttb2-root';
  root.style.cssText = 'margin:8px 0;';

  const header = document.createElement('div');
  header.id = 'ttb2-header';
  header.setAttribute('role', 'button');
  header.tabIndex = 0;
  header.style.cssText = 'display:flex;align-items:center;gap:8px;padding:9px 10px;border:1px solid rgba(128,128,128,.35);border-radius:9px;cursor:pointer;user-select:none;background:rgba(127,127,127,.04);';

  const title = document.createElement('span');
  title.textContent = '魔法棒管理';
  title.style.cssText = 'font-weight:700;flex:1 1 auto;min-width:0;';

  const summary = document.createElement('span');
  summary.id = 'ttb2-summary';
  summary.textContent = '等待扫描';
  summary.style.cssText = 'opacity:.62;font-size:.86em;white-space:nowrap;';

  const arrow = document.createElement('span');
  arrow.id = 'ttb2-arrow';
  arrow.textContent = '▸';
  arrow.style.cssText = 'opacity:.68;flex:0 0 auto;';

  header.append(title, summary, arrow);

  const content = document.createElement('div');
  content.id = 'ttb2-content';
  content.hidden = true;
  content.style.cssText = 'padding:8px 0 0;';

  const list = document.createElement('div');
  list.id = 'ttb2-list';
  list.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
  content.appendChild(list);

  root.append(header, content);
  return root;
}

function ensureUi() {
  const host = findHost();
  if (!host) return false;
  if (!document.querySelector('#ttb2-root')) {
    host.appendChild(buildUi());
    bindHeader();
  }
  updateSummary();
  return true;
}

function bindHeader() {
  const header = document.querySelector('#ttb2-header');
  if (!header || header.dataset.bound === '1') return;
  header.dataset.bound = '1';

  const toggle = () => {
    const content = document.querySelector('#ttb2-content');
    const arrow = document.querySelector('#ttb2-arrow');
    if (!content || !arrow) return;
    const open = content.hidden;
    content.hidden = !open;
    arrow.textContent = open ? '▾' : '▸';
    if (open) renderList();
  };

  header.addEventListener('click', toggle);
  header.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggle();
    }
  });
}

function updateSummary() {
  const summary = document.querySelector('#ttb2-summary');
  if (!summary) return;
  const items = getItems();
  const hidden = loadHidden();
  const hiddenCount = items.filter(item => hidden.has(item.key)).length;
  summary.textContent = items.length ? `${items.length} 项 · 隐藏 ${hiddenCount}` : '等待扫描';
}

function renderList() {
  const list = document.querySelector('#ttb2-list');
  if (!list) return;

  const items = getItems();
  const hidden = loadHidden();
  const frag = document.createDocumentFragment();

  for (const item of items) {
    const row = document.createElement('label');
    row.style.cssText = 'display:flex;align-items:center;gap:9px;padding:8px 10px;border:1px solid rgba(128,128,128,.28);border-radius:8px;background:rgba(127,127,127,.04);';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = !hidden.has(item.key);
    checkbox.style.cssText = 'flex:0 0 auto;';

    const info = document.createElement('span');
    info.style.cssText = 'min-width:0;flex:1 1 auto;';

    const label = document.createElement('span');
    label.textContent = item.label;
    label.style.cssText = 'display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    info.appendChild(label);

    if (item.meta) {
      const meta = document.createElement('span');
      meta.textContent = item.meta;
      meta.style.cssText = 'display:block;margin-top:2px;opacity:.48;font-size:.8em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      info.appendChild(meta);
    }

    checkbox.addEventListener('change', () => {
      const set = loadHidden();
      if (checkbox.checked) set.delete(item.key);
      else set.add(item.key);
      saveHidden(set);
      applyHidden();
    });

    row.append(checkbox, info);
    frag.appendChild(row);
  }

  list.replaceChildren(frag);
  updateSummary();
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    applyHidden();
    const content = document.querySelector('#ttb2-content');
    if (content && !content.hidden) renderList();
  }, 100);
}

function watchMenu() {
  const menu = getMenu();
  if (!menu) return false;
  menuObserver?.disconnect();
  menuObserver = new MutationObserver(scheduleRefresh);
  menuObserver.observe(menu, { childList: true });
  return true;
}

function boot() {
  cleanLegacyUi();
  watchLegacyUi();
  ensureUi();
  watchMenu();
  applyHidden();

  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    cleanLegacyUi();
    ensureUi();
    if (watchMenu()) applyHidden();
    if ((document.querySelector('#ttb2-root') && getMenu()) || tries >= 60) {
      clearInterval(timer);
    }
  }, 250);

  console.info(`[Tavern Toolbox] v${VERSION} loaded`);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
