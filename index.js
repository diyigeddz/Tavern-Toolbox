const VERSION = '1.0.0';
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

  const selectors = '[aria-label], [title], button, .menu_button, .extensionsMenuExtensionButton, span, a';
  const descendants = element.querySelectorAll?.(selectors) || [];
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
  const label = getLabel(element);
  return `label:${label}|index:${index}`;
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
      index,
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
  updateLauncherCount();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function launcherHtml() {
  return `
    <div id="ttb-launcher" role="button" tabindex="0" style="
      margin:8px 0;padding:10px 12px;border:1px solid rgba(128,128,128,.35);border-radius:10px;
      background:rgba(127,127,127,.05);cursor:pointer;user-select:none;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <strong>Tavern Toolbox</strong><span style="opacity:.6;">v${VERSION}</span>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:4px;opacity:.72;font-size:.9em;">
        <span>魔法棒管理</span><span id="ttb-launcher-count">打开</span>
      </div>
    </div>`;
}

function modalHtml() {
  return `
    <div id="ttb-modal" style="position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:10px;">
      <div id="ttb-backdrop" style="position:absolute;inset:0;background:rgba(0,0,0,.58);"></div>
      <div style="position:relative;z-index:1;width:min(680px,96vw);max-height:88vh;display:flex;flex-direction:column;overflow:hidden;
        border:1px solid rgba(128,128,128,.4);border-radius:14px;background:var(--SmartThemeBlurTintColor,#222);color:var(--SmartThemeBodyColor,inherit);
        box-shadow:0 18px 50px rgba(0,0,0,.35);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-bottom:1px solid rgba(128,128,128,.28);">
          <div><div style="font-weight:700;">魔法棒管理</div><div id="ttb-modal-count" style="margin-top:2px;opacity:.62;font-size:.86em;"></div></div>
          <button id="ttb-close" type="button" style="width:36px;height:36px;border:1px solid rgba(128,128,128,.4);border-radius:8px;background:rgba(127,127,127,.08);color:inherit;font:inherit;font-size:24px;line-height:1;">×</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;padding:10px 14px 4px;">
          <button id="ttb-rescan" type="button" style="padding:8px 11px;border:1px solid rgba(128,128,128,.4);border-radius:8px;background:rgba(127,127,127,.08);color:inherit;font:inherit;white-space:nowrap;">↻ 重新扫描</button>
          <button id="ttb-show-all" type="button" style="padding:8px 11px;border:1px solid rgba(128,128,128,.4);border-radius:8px;background:rgba(127,127,127,.08);color:inherit;font:inherit;white-space:nowrap;">全部显示</button>
        </div>
        <div id="ttb-empty" style="display:none;padding:14px;opacity:.62;">没有扫描到魔法棒菜单项。</div>
        <div id="ttb-list" style="min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:10px 14px 14px;"></div>
      </div>
    </div>`;
}

function ensureUi() {
  if (!document.querySelector('#ttb-modal')) {
    document.body.insertAdjacentHTML('beforeend', modalHtml());
  }

  const host = SETTINGS_HOST_SELECTORS.map(s => document.querySelector(s)).find(Boolean);
  if (host && !document.querySelector('#ttb-launcher')) {
    host.insertAdjacentHTML('beforeend', launcherHtml());
  }

  bindUi();
  updateLauncherCount();
  return Boolean(host);
}

function bindUi() {
  const launcher = document.querySelector('#ttb-launcher');
  if (launcher && launcher.dataset.ttbBound !== '1') {
    launcher.dataset.ttbBound = '1';
    launcher.addEventListener('click', openModal);
    launcher.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openModal();
      }
    });
  }

  const close = document.querySelector('#ttb-close');
  if (close && close.dataset.ttbBound !== '1') {
    close.dataset.ttbBound = '1';
    close.addEventListener('click', closeModal);
  }

  const backdrop = document.querySelector('#ttb-backdrop');
  if (backdrop && backdrop.dataset.ttbBound !== '1') {
    backdrop.dataset.ttbBound = '1';
    backdrop.addEventListener('click', closeModal);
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

function openModal() {
  ensureUi();
  const modal = document.querySelector('#ttb-modal');
  if (!modal) return;
  modal.style.display = 'flex';
  renderList();
}

function closeModal() {
  const modal = document.querySelector('#ttb-modal');
  if (modal) modal.style.display = 'none';
}

function updateLauncherCount() {
  const target = document.querySelector('#ttb-launcher-count');
  if (!target) return;
  const items = getItems();
  const hidden = loadHiddenKeys();
  const hiddenCount = items.filter(item => hidden.has(item.key)).length;
  target.textContent = items.length ? `${items.length} 项 · 隐藏 ${hiddenCount}` : '等待扫描';
}

function renderList() {
  const list = document.querySelector('#ttb-list');
  const empty = document.querySelector('#ttb-empty');
  const count = document.querySelector('#ttb-modal-count');
  if (!list || !empty) return;

  const items = getItems();
  const hidden = loadHiddenKeys();
  const hiddenCount = items.filter(item => hidden.has(item.key)).length;

  if (count) count.textContent = items.length ? `${items.length} 项 · 已隐藏 ${hiddenCount} 项` : '未找到菜单项';
  empty.style.display = items.length ? 'none' : 'block';

  const fragment = document.createDocumentFragment();
  for (const item of items) {
    const row = document.createElement('label');
    row.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 10px;border:1px solid rgba(128,128,128,.3);border-radius:9px;background:rgba(127,127,127,.055);';
    row.innerHTML = `
      <input type="checkbox" ${hidden.has(item.key) ? '' : 'checked'} style="flex:0 0 auto;">
      <span style="min-width:0;flex:1 1 auto;">
        <span style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;">${escapeHtml(item.label)}</span>
        <span style="display:block;margin-top:2px;opacity:.52;font-size:.8em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.meta)}</span>
      </span>`;

    const checkbox = row.querySelector('input');
    checkbox.addEventListener('change', () => {
      const keys = loadHiddenKeys();
      if (checkbox.checked) keys.delete(item.key);
      else keys.add(item.key);
      saveHiddenKeys(keys);
      applyHiddenState();
      renderList();
    });

    fragment.appendChild(row);
  }

  list.replaceChildren(fragment);
  updateLauncherCount();
}

function scheduleRefresh() {
  clearTimeout(runtime.refreshTimer);
  runtime.refreshTimer = setTimeout(() => {
    applyHiddenState();
    const modal = document.querySelector('#ttb-modal');
    if (modal?.style.display === 'flex') renderList();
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
    if (document.querySelector('#ttb-launcher') && getMenu()) clearInterval(timer);
    if (attempts >= 60) clearInterval(timer);
  }, 250);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeModal();
  });

  console.info(`[Tavern Toolbox] v${VERSION} loaded`);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
