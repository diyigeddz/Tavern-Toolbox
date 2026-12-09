const MODULE_KEY = 'tavern_toolbox';
const WAND_MENU_SELECTOR = '#extensionsMenu';
const HIDDEN_CLASS = 'ttb-wand-hidden';
const OWN_MARKER = 'ttbOwned';

const DEFAULT_SETTINGS = Object.freeze({
    wandManager: {
        hiddenKeys: [],
    },
});

let context;
let observer;
let observedMenu;
let renderTimer;
let applying = false;

function getSettings() {
    const root = context.extensionSettings;
    if (!root[MODULE_KEY] || typeof root[MODULE_KEY] !== 'object') {
        root[MODULE_KEY] = structuredClone(DEFAULT_SETTINGS);
    }

    if (!root[MODULE_KEY].wandManager || typeof root[MODULE_KEY].wandManager !== 'object') {
        root[MODULE_KEY].wandManager = structuredClone(DEFAULT_SETTINGS.wandManager);
    }

    if (!Array.isArray(root[MODULE_KEY].wandManager.hiddenKeys)) {
        root[MODULE_KEY].wandManager.hiddenKeys = [];
    }

    return root[MODULE_KEY];
}

function saveSettings() {
    context.saveSettingsDebounced();
}

function normalizeText(value) {
    return String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim();
}

function shortHash(value) {
    let hash = 2166136261;
    const text = String(value);
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
}

function meaningfulClasses(element) {
    const ignored = new Set([
        'menu_button', 'menu_button_icon', 'interactable', 'list-group-item',
        'flex-container', 'alignitemscenter', 'alignItemsCenter', 'justifyCenter',
        'fa-solid', 'fa-fw', HIDDEN_CLASS,
    ]);

    return [...element.classList]
        .filter((name) => !ignored.has(name))
        .filter((name) => !name.startsWith('fa-'))
        .sort();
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

    return raw
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase())
        .trim();
}

function getLabel(element) {
    // 先读容器自己的可访问名称。
    const directCandidates = [
        element.getAttribute('aria-label'),
        element.getAttribute('title'),
        element.dataset?.name,
        element.dataset?.label,
    ];

    for (const candidate of directCandidates) {
        const label = normalizeText(candidate);
        if (label) return label;
    }

    // 很多扩展把真正名称挂在 wand_container 里面的按钮/title/aria-label 上。
    const descendants = element.querySelectorAll(
        '[aria-label], [title], button, .menu_button, .extensionsMenuExtensionButton, span, a',
    );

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
            // 跳过纯图标字符/FontAwesome 辅助文本。
            if (/^(fa-|fas |far |fab )/i.test(label)) continue;
            return label;
        }
    }

    // 最后再读整个容器文字。
    for (const candidate of [element.innerText, element.textContent]) {
        const label = normalizeText(candidate);
        if (label) return label;
    }

    // 真没有文字时，从稳定 ID 推导可读名称，不再显示一排“未命名菜单项”。
    const fromId = humanizeId(element.id);
    if (fromId) return fromId;

    return '未命名菜单项';
}

function getStableKey(element) {
    if (element.id) return `id:${element.id}`;

    const dataPriority = ['menuId', 'extensionId', 'action', 'name', 'source', 'type'];
    for (const name of dataPriority) {
        const value = normalizeText(element.dataset?.[name]);
        if (value) return `data-${name}:${value}`;
    }

    const classes = meaningfulClasses(element);
    if (classes.length) {
        const label = getLabel(element);
        return `class:${classes.join('.')}|label:${shortHash(label)}`;
    }

    const label = getLabel(element);
    const signature = `${element.tagName}|${label}`;
    return `fallback:${shortHash(signature)}:${label.slice(0, 48)}`;
}

function getMeta(element, key) {
    if (element.id) return `#${element.id}`;
    if (key.startsWith('data-')) return key.split(':')[0];

    const classes = meaningfulClasses(element);
    if (classes.length) return `.${classes.join('.')}`;

    return '按菜单文字识别';
}

function getMenu() {
    return document.querySelector(WAND_MENU_SELECTOR);
}

function getItems() {
    const menu = getMenu();
    if (!menu) return [];

    return [...menu.children]
        .filter((element) => element instanceof HTMLElement)
        .filter((element) => element.dataset?.[OWN_MARKER] !== 'true')
        .map((element, index) => {
            const key = getStableKey(element);
            return {
                element,
                key,
                label: getLabel(element),
                meta: getMeta(element, key),
                index,
            };
        });
}

function hiddenSet() {
    return new Set(getSettings().wandManager.hiddenKeys);
}

function syncWandButton(menu) {
    const button = document.querySelector('#extensionsMenuButton');
    if (!button || !menu) return;

    const hasVisibleItems = [...menu.children].some((child) => {
        if (!(child instanceof HTMLElement)) return false;
        if (child.classList.contains(HIDDEN_CLASS)) return false;
        return getComputedStyle(child).display !== 'none';
    });

    button.style.display = hasVisibleItems ? '' : 'none';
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
        syncWandButton(menu);
    } finally {
        applying = false;
    }
}

function escapeHtml(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function updateSummary(items = getItems()) {
    const summary = document.querySelector('#ttb-wand-summary');
    if (!summary) return;

    const hidden = hiddenSet();
    const hiddenCount = items.filter((item) => hidden.has(item.key)).length;
    summary.textContent = items.length
        ? `${items.length} 项 · 隐藏 ${hiddenCount} 项`
        : '未找到菜单项';
}

function renderList() {
    const list = document.querySelector('#ttb-wand-list');
    const empty = document.querySelector('#ttb-wand-empty');
    if (!list || !empty) return;

    const items = getItems();
    const hidden = hiddenSet();
    updateSummary(items);
    empty.style.display = items.length ? 'none' : '';

    // 先在内存里完整构建，再一次性替换。
    // 旧版先清空列表再逐条插入，移动端会因内容高度瞬间归零而把滚动位置夹到顶部。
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
        checkbox.addEventListener('change', () => {
            setVisible(item.key, checkbox.checked);
        });
        fragment.appendChild(row);
    }

    list.replaceChildren(fragment);
}

function scheduleRefresh(delay = 90) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
        applyHiddenState();
        renderList();
    }, delay);
}

function setVisible(key, visible) {
    const settings = getSettings();
    const set = new Set(settings.wandManager.hiddenKeys);

    if (visible) set.delete(key);
    else set.add(key);

    settings.wandManager.hiddenKeys = [...set];
    saveSettings();
    applyHiddenState();

    // 切换一个开关时不再重绘整个列表，避免移动端滚动位置跳回顶部。
    updateSummary();
}

function showAll() {
    getSettings().wandManager.hiddenKeys = [];
    saveSettings();
    applyHiddenState();

    document.querySelectorAll('#ttb-wand-list .ttb-wand-toggle')
        .forEach((checkbox) => { checkbox.checked = true; });
    updateSummary();
}

function observeMenu() {
    const menu = getMenu();
    if (!menu) {
        observer?.disconnect();
        observer = undefined;
        observedMenu = undefined;
        return false;
    }

    if (menu === observedMenu && observer) return true;

    observer?.disconnect();
    observedMenu = menu;
    observer = new MutationObserver((mutations) => {
        if (applying) return;

        const structuralChange = mutations.some((mutation) =>
            mutation.type === 'childList' ||
            (mutation.type === 'attributes' && mutation.attributeName !== 'class'),
        );

        if (structuralChange) scheduleRefresh();
    });

    observer.observe(menu, {
        childList: true,
        subtree: false,
        attributes: true,
        attributeFilter: ['id', 'title', 'aria-label', 'data-name', 'data-action'],
    });

    return true;
}

function bindSettingsUi() {
    document.querySelector('#ttb-wand-rescan')?.addEventListener('click', () => {
        observeMenu();
        scheduleRefresh(0);
        if (globalThis.toastr) toastr.success('已重新扫描魔法棒菜单');
    });

    document.querySelector('#ttb-wand-show-all')?.addEventListener('click', () => {
        showAll();
        if (globalThis.toastr) toastr.success('已恢复全部魔法棒入口');
    });
}

export async function initWandManager(stContext) {
    context = stContext;
    getSettings();
    bindSettingsUi();

    // 酒馆自身会稍后创建 #extensionsMenu；这里做短时轮询，之后由 MutationObserver 接管。
    let attempts = 0;
    const timer = setInterval(() => {
        attempts += 1;
        if (observeMenu()) {
            clearInterval(timer);
            scheduleRefresh(0);
        } else if (attempts >= 40) {
            clearInterval(timer);
            renderList();
        }
    }, 250);

    // 如果菜单已经存在，不等第一轮 interval。
    if (observeMenu()) scheduleRefresh(0);
}
