const MODULE_KEY = 'tavern_toolbox';
const WAND_MENU_SELECTOR = '#extensionsMenu';
const HIDDEN_CLASS = 'ttb-wand-hidden';

let context;
let observer;
let observedMenu;
let renderTimer;
let applying = false;

function getSettings() {
    const root = context?.extensionSettings;
    if (!root || typeof root !== 'object') {
        return { wandManager: { hiddenKeys: [] } };
    }
    root[MODULE_KEY] ??= {};
    root[MODULE_KEY].wandManager ??= { hiddenKeys: [] };
    if (!Array.isArray(root[MODULE_KEY].wandManager.hiddenKeys)) {
        root[MODULE_KEY].wandManager.hiddenKeys = [];
    }
    return root[MODULE_KEY];
}

function saveSettings() {
    context?.saveSettingsDebounced?.();
}

function normalizeText(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function humanizeId(id) {
    const raw = normalizeText(id)
        .replace(/^#/, '')
        .replace(/_wand_container$/i, '')
        .replace(/_container$/i, '')
        .replace(/_wand$/i, '')
        .replace(/^wand_?/i, '');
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

    return raw.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
}

function getLabel(element) {
    const direct = [
        element.getAttribute?.('aria-label'),
        element.getAttribute?.('title'),
        element.dataset?.name,
        element.dataset?.label,
    ];
    for (const candidate of direct) {
        const label = normalizeText(candidate);
        if (label) return label;
    }

    const descendants = element.querySelectorAll?.(
        '[aria-label], [title], button, .menu_button, .extensionsMenuExtensionButton, span, a'
    ) ?? [];

    for (const child of descendants) {
        const candidates = [
            child.getAttribute?.('aria-label'),
            child.getAttribute?.('title'),
            child.dataset?.name,
            child.dataset?.label,
            child.innerText,
            child.textContent,
        ];
        for (const candidate of candidates) {
            const label = normalizeText(candidate);
            if (!label) continue;
            if (/^(fa-|fas |far |fab )/i.test(label)) continue;
            return label;
        }
    }

    const text = normalizeText(element.innerText || element.textContent);
    if (text) return text;

    return humanizeId(element.id) || '未命名菜单项';
}

function getStableKey(element) {
    if (element.id) return `id:${element.id}`;
    const label = getLabel(element);
    return `label:${label}`;
}

function getMeta(element) {
    if (element.id) return `#${element.id}`;
    return '按菜单文字识别';
}

function getMenu() {
    return document.querySelector(WAND_MENU_SELECTOR);
}

function getItems() {
    const menu = getMenu();
    if (!menu) return [];
    return [...menu.children]
        .filter(el => el instanceof HTMLElement)
        .map(el => ({
            element: el,
            key: getStableKey(el),
            label: getLabel(el),
            meta: getMeta(el),
        }));
}

function hiddenSet() {
    return new Set(getSettings().wandManager.hiddenKeys);
}

function applyHiddenState() {
    if (applying) return;
    const menu = getMenu();
    if (!menu) return;

    applying = true;
    try {
        const hidden = hiddenSet();
        for (const item of getItems()) {
            item.element.classList.toggle(HIDDEN_CLASS, hidden.has(item.key));
        }
    } finally {
        applying = false;
    }
}

function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function updateCount(items = getItems()) {
    const target = document.querySelector('#ttb-wand-count');
    if (!target) return;
    const hidden = hiddenSet();
    const hiddenCount = items.filter(item => hidden.has(item.key)).length;
    target.textContent = items.length ? `${items.length} 项 · 隐藏 ${hiddenCount}` : '未扫描到';
}

function ensureModal() {
    let modal = document.querySelector('#ttb-wand-modal');
    if (modal) return modal;

    document.body.insertAdjacentHTML('beforeend', `
        <div id="ttb-wand-modal" class="ttb-modal" hidden>
            <div class="ttb-modal-backdrop" data-ttb-close="1"></div>
            <div class="ttb-modal-panel" role="dialog" aria-modal="true" aria-label="魔法棒管理">
                <div class="ttb-modal-header">
                    <div>
                        <div class="ttb-modal-title">魔法棒管理</div>
                        <div id="ttb-modal-count" class="ttb-modal-subtitle"></div>
                    </div>
                    <button class="ttb-icon-button" id="ttb-modal-close" type="button" aria-label="关闭">×</button>
                </div>

                <div class="ttb-modal-actions">
                    <button id="ttb-wand-rescan" class="ttb-action-button" type="button">↻ 重新扫描</button>
                    <button id="ttb-wand-show-all" class="ttb-action-button" type="button">全部显示</button>
                </div>

                <div id="ttb-wand-empty" class="ttb-empty">还没有读取到魔法棒菜单。</div>
                <div id="ttb-wand-list" class="ttb-wand-list"></div>
            </div>
        </div>
    `);

    modal = document.querySelector('#ttb-wand-modal');

    document.querySelector('#ttb-modal-close')?.addEventListener('click', closeModal);
    modal.querySelector('[data-ttb-close="1"]')?.addEventListener('click', closeModal);

    document.querySelector('#ttb-wand-rescan')?.addEventListener('click', () => {
        observeMenu();
        applyHiddenState();
        renderList();
    });

    document.querySelector('#ttb-wand-show-all')?.addEventListener('click', () => {
        const settings = getSettings();
        settings.wandManager.hiddenKeys = [];
        saveSettings();
        applyHiddenState();
        renderList();
    });

    return modal;
}

function openModal() {
    const modal = ensureModal();
    modal.hidden = false;
    document.body.classList.add('ttb-modal-open');
    renderList();
}

function closeModal() {
    const modal = document.querySelector('#ttb-wand-modal');
    if (modal) modal.hidden = true;
    document.body.classList.remove('ttb-modal-open');
}

function renderList() {
    const list = document.querySelector('#ttb-wand-list');
    const empty = document.querySelector('#ttb-wand-empty');
    const modalCount = document.querySelector('#ttb-modal-count');
    if (!list || !empty) return;

    const items = getItems();
    const hidden = hiddenSet();
    updateCount(items);

    const hiddenCount = items.filter(item => hidden.has(item.key)).length;
    if (modalCount) {
        modalCount.textContent = items.length ? `${items.length} 项 · 已隐藏 ${hiddenCount} 项` : '未找到菜单项';
    }

    empty.style.display = items.length ? 'none' : '';
    const fragment = document.createDocumentFragment();

    for (const item of items) {
        const row = document.createElement('label');
        row.className = 'ttb-wand-row';
        row.innerHTML = `
            <input class="ttb-wand-toggle" type="checkbox" ${hidden.has(item.key) ? '' : 'checked'}>
            <span class="ttb-wand-info">
                <span class="ttb-wand-label">${escapeHtml(item.label)}</span>
                <span class="ttb-wand-meta">${escapeHtml(item.meta)}</span>
            </span>
        `;

        const checkbox = row.querySelector('.ttb-wand-toggle');
        checkbox?.addEventListener('change', () => {
            const settings = getSettings();
            const set = new Set(settings.wandManager.hiddenKeys);
            if (checkbox.checked) set.delete(item.key);
            else set.add(item.key);
            settings.wandManager.hiddenKeys = [...set];
            saveSettings();
            applyHiddenState();
            updateCount();
            const count = document.querySelector('#ttb-modal-count');
            if (count) {
                const currentItems = getItems();
                const currentHidden = hiddenSet();
                const currentHiddenCount = currentItems.filter(x => currentHidden.has(x.key)).length;
                count.textContent = `${currentItems.length} 项 · 已隐藏 ${currentHiddenCount} 项`;
            }
        });

        fragment.appendChild(row);
    }

    list.replaceChildren(fragment);
}

function scheduleRefresh(delay = 100) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
        applyHiddenState();
        updateCount();
        const modal = document.querySelector('#ttb-wand-modal');
        if (modal && !modal.hidden) renderList();
    }, delay);
}

function observeMenu() {
    const menu = getMenu();
    if (!menu) return false;
    if (menu === observedMenu && observer) return true;

    observer?.disconnect();
    observedMenu = menu;
    observer = new MutationObserver((mutations) => {
        if (applying) return;
        if (mutations.some(m => m.type === 'childList' || m.type === 'attributes')) {
            scheduleRefresh();
        }
    });

    observer.observe(menu, {
        childList: true,
        subtree: false,
        attributes: true,
        attributeFilter: ['id', 'title', 'aria-label', 'data-name', 'data-action'],
    });

    return true;
}

function bindLauncher() {
    const launcher = document.querySelector('#ttb-wand-launcher');
    if (!launcher) return;

    launcher.addEventListener('click', openModal);
    launcher.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openModal();
        }
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeModal();
    }, { passive: true });
}

export async function initWandManager(stContext) {
    context = stContext;
    getSettings();
    bindLauncher();
    ensureModal();

    let attempts = 0;
    const timer = setInterval(() => {
        attempts += 1;
        if (observeMenu()) {
            clearInterval(timer);
            applyHiddenState();
            updateCount();
        } else if (attempts >= 40) {
            clearInterval(timer);
            updateCount([]);
        }
    }, 250);

    if (observeMenu()) {
        applyHiddenState();
        updateCount();
    }
}
