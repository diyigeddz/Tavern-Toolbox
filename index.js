const VERSION = '2.0.0';
const STORAGE_KEY = 'tavern-toolbox.hidden-wand-items.v2';
const LEGACY_STORAGE_KEY = 'tavern-toolbox.hidden-wand-items.v1';
const MENU_ID = 'extensionsMenu';
const MANAGER_CONTAINER_ID = 'ttb_wand_manager_container';
const MANAGER_BUTTON_ID = 'ttb_wand_manager';
const HIDDEN_CLASS = 'ttb-wand-hidden-v2';
const STYLE_ID = 'ttb-wand-style-v2';

const context = SillyTavern.getContext();

function normalizeText(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function loadHiddenKeys() {
    const read = (key) => {
        try {
            const value = JSON.parse(localStorage.getItem(key) || '[]');
            return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
        } catch {
            return [];
        }
    };

    const current = read(STORAGE_KEY);
    if (current.length) return new Set(current);

    const legacy = read(LEGACY_STORAGE_KEY);
    if (legacy.length) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
        } catch {}
        return new Set(legacy);
    }

    return new Set();
}

function saveHiddenKeys(set) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
    } catch (error) {
        console.warn('[Tavern Toolbox] Failed to save hidden wand items:', error);
    }
}

function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        #${MENU_ID} > .${HIDDEN_CLASS} {
            display: none !important;
        }
    `;
    document.head.appendChild(style);
}

function humanizeId(id) {
    const raw = normalizeText(id)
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
        translate: '翻译',
    };

    if (known[raw]) return known[raw];
    if (!raw) return '';

    return raw
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase())
        .trim();
}

function getLabel(element) {
    const direct = [
        element.getAttribute?.('aria-label'),
        element.getAttribute?.('title'),
        element.dataset?.name,
        element.dataset?.label,
    ];

    for (const candidate of direct) {
        const text = normalizeText(candidate);
        if (text) return text;
    }

    const preferred = element.querySelector?.(
        '.list-group-item, .extensionsMenuExtensionButton, button, [aria-label], [title], a'
    );

    if (preferred) {
        const candidates = [
            preferred.getAttribute?.('aria-label'),
            preferred.getAttribute?.('title'),
            preferred.innerText,
            preferred.textContent,
        ];

        for (const candidate of candidates) {
            const text = normalizeText(candidate);
            if (text) return text;
        }
    }

    const ownText = normalizeText(element.innerText || element.textContent);
    if (ownText) return ownText;

    return humanizeId(element.id) || '未命名菜单项';
}

function getKey(element, index) {
    if (element.id) return `id:${element.id}`;

    const dataKey = normalizeText(
        element.dataset?.extensionId ||
        element.dataset?.menuId ||
        element.dataset?.name ||
        element.dataset?.action
    );

    if (dataKey) return `data:${dataKey}`;

    return `label:${getLabel(element)}|index:${index}`;
}

function getMenu() {
    return document.getElementById(MENU_ID);
}

function getItems() {
    const menu = getMenu();
    if (!menu) return [];

    const hidden = loadHiddenKeys();

    return [...menu.children]
        .filter((element) => element instanceof HTMLElement)
        .filter((element) => element.id !== MANAGER_CONTAINER_ID)
        .map((element, index) => ({
            element,
            key: getKey(element, index),
            label: getLabel(element),
            meta: element.id ? `#${element.id}` : '按菜单文字识别',
        }))
        .filter((item) => {
            const hasContent =
                item.element.childElementCount > 0 ||
                normalizeText(item.element.textContent).length > 0;
            return hasContent || hidden.has(item.key);
        });
}

function applyHiddenState() {
    const hidden = loadHiddenKeys();

    for (const item of getItems()) {
        item.element.classList.toggle(HIDDEN_CLASS, hidden.has(item.key));
    }
}

function createManagerEntry() {
    const menu = getMenu();
    if (!menu || document.getElementById(MANAGER_CONTAINER_ID)) return false;

    const container = document.createElement('div');
    container.id = MANAGER_CONTAINER_ID;
    container.className = 'extension_container';

    const button = document.createElement('div');
    button.id = MANAGER_BUTTON_ID;
    button.className = 'list-group-item flex-container flexGap5';
    button.title = '管理魔法棒菜单';

    const icon = document.createElement('div');
    icon.className = 'fa-solid fa-sliders extensionsMenuExtensionButton';

    const text = document.createTextNode('魔法棒管理');

    button.append(icon, text);
    container.appendChild(button);
    menu.prepend(container);

    button.addEventListener('click', () => {
        void openManagerPopup();
    });

    return true;
}

function setImportantStyle(element, property, value) {
    element.style.setProperty(property, value, 'important');
}

function makeAction(text, onClick) {
    const button = document.createElement('div');
    button.setAttribute('role', 'button');
    button.tabIndex = 0;
    button.textContent = text;

    setImportantStyle(button, 'display', 'inline-flex');
    setImportantStyle(button, 'align-items', 'center');
    setImportantStyle(button, 'justify-content', 'center');
    setImportantStyle(button, 'width', 'auto');
    setImportantStyle(button, 'min-width', 'max-content');
    setImportantStyle(button, 'padding', '7px 11px');
    setImportantStyle(button, 'border', '1px solid rgba(128,128,128,.4)');
    setImportantStyle(button, 'border-radius', '8px');
    setImportantStyle(button, 'background', 'rgba(127,127,127,.08)');
    setImportantStyle(button, 'white-space', 'nowrap');
    setImportantStyle(button, 'word-break', 'keep-all');
    setImportantStyle(button, 'cursor', 'pointer');

    button.addEventListener('click', onClick);
    button.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onClick();
        }
    });

    return button;
}

function buildPopupContent() {
    const root = document.createElement('div');

    const heading = document.createElement('div');
    heading.textContent = `Tavern Toolbox v${VERSION}`;
    heading.style.cssText = 'font-weight:700;font-size:1.08em;margin-bottom:4px;';

    const subtitle = document.createElement('div');
    subtitle.textContent = '魔法棒管理';
    subtitle.style.cssText = 'opacity:.7;margin-bottom:10px;';

    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;';

    const count = document.createElement('div');
    count.style.cssText = 'opacity:.65;font-size:.9em;margin-bottom:10px;';

    const list = document.createElement('div');
    list.style.cssText = 'display:flex;flex-direction:column;gap:6px;';

    const render = () => {
        const items = getItems();
        const hidden = loadHiddenKeys();
        const hiddenCount = items.filter((item) => hidden.has(item.key)).length;

        count.textContent = items.length
            ? `${items.length} 项 · 已隐藏 ${hiddenCount} 项`
            : '没有扫描到可管理的魔法棒菜单项';

        const fragment = document.createDocumentFragment();

        for (const item of items) {
            const row = document.createElement('label');
            row.style.cssText = [
                'display:flex',
                'align-items:center',
                'gap:10px',
                'min-height:44px',
                'padding:8px 10px',
                'border:1px solid rgba(128,128,128,.3)',
                'border-radius:9px',
                'background:rgba(127,127,127,.055)',
            ].join(';');

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = !hidden.has(item.key);
            checkbox.style.cssText = 'flex:0 0 auto;';

            const info = document.createElement('span');
            info.style.cssText = 'min-width:0;flex:1 1 auto;';

            const label = document.createElement('span');
            label.textContent = item.label || '未命名菜单项';
            label.style.cssText = 'display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;';

            const meta = document.createElement('span');
            meta.textContent = item.meta || '';
            meta.style.cssText = 'display:block;margin-top:2px;opacity:.5;font-size:.8em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';

            info.append(label, meta);
            row.append(checkbox, info);

            checkbox.addEventListener('change', () => {
                const next = loadHiddenKeys();

                if (checkbox.checked) next.delete(item.key);
                else next.add(item.key);

                saveHiddenKeys(next);
                applyHiddenState();

                const refreshedItems = getItems();
                const refreshedHidden = loadHiddenKeys();
                const refreshedCount = refreshedItems.filter((entry) => refreshedHidden.has(entry.key)).length;
                count.textContent = `${refreshedItems.length} 项 · 已隐藏 ${refreshedCount} 项`;
            });

            fragment.appendChild(row);
        }

        list.replaceChildren(fragment);
    };

    toolbar.append(
        makeAction('重新扫描', render),
        makeAction('全部显示', () => {
            saveHiddenKeys(new Set());
            applyHiddenState();
            render();
        }),
    );

    root.append(heading, subtitle, toolbar, count, list);
    render();

    return root;
}

async function openManagerPopup() {
    try {
        applyHiddenState();

        const content = buildPopupContent();
        const popup = new context.Popup(
            content,
            context.POPUP_TYPE.TEXT,
            '',
            {
                okButton: '关闭',
                wide: true,
                large: true,
                customButtons: [],
                allowVerticalScrolling: true,
            },
        );

        await popup.show();
    } catch (error) {
        console.error('[Tavern Toolbox] Failed to open manager popup:', error);
        if (globalThis.toastr) {
            toastr.error('魔法棒管理窗口打开失败，请查看控制台');
        }
    }
}

function boot() {
    ensureStyle();

    let attempts = 0;
    const timer = setInterval(() => {
        attempts += 1;

        const menu = getMenu();
        if (menu) {
            createManagerEntry();
            applyHiddenState();
        }

        if (menu && document.getElementById(MANAGER_CONTAINER_ID)) {
            clearInterval(timer);
        } else if (attempts >= 80) {
            clearInterval(timer);
            console.warn('[Tavern Toolbox] extensionsMenu was not found.');
        }
    }, 250);

    const observer = new MutationObserver(() => {
        const menu = getMenu();
        if (!menu) return;

        createManagerEntry();
        applyHiddenState();
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true,
    });

    console.info(`[Tavern Toolbox] v${VERSION} loaded`);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
    boot();
}
