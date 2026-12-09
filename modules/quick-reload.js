const MODULE_KEY = 'tavern_toolbox';

const DEFAULTS = Object.freeze({
    confirmBeforeReload: false,
    saveBeforeReload: true,
});

let context;

function getSettings() {
    const root = context.extensionSettings;
    root[MODULE_KEY] ??= {};
    root[MODULE_KEY].quickReload ??= { ...DEFAULTS };

    for (const [key, value] of Object.entries(DEFAULTS)) {
        if (root[MODULE_KEY].quickReload[key] === undefined) {
            root[MODULE_KEY].quickReload[key] = value;
        }
    }

    return root[MODULE_KEY].quickReload;
}

function saveSettings() {
    context.saveSettingsDebounced?.();
}

function updateUi() {
    const settings = getSettings();
    const confirm = document.querySelector('#ttb-reload-confirm');
    const save = document.querySelector('#ttb-reload-save');
    if (confirm) confirm.checked = settings.confirmBeforeReload;
    if (save) save.checked = settings.saveBeforeReload;
}

async function persistBeforeReload() {
    const settings = getSettings();
    if (!settings.saveBeforeReload) return;

    try {
        context.saveSettingsDebounced?.();
    } catch (error) {
        console.warn('[Tavern Toolbox] saveSettingsDebounced failed before reload:', error);
    }

    // 某些版本上下文暴露 saveChat；存在就顺手保存，不存在也不影响刷新。
    try {
        if (typeof context.saveChat === 'function') {
            await context.saveChat();
        }
    } catch (error) {
        console.warn('[Tavern Toolbox] saveChat failed before reload:', error);
    }

    // 给 debounce 一点落盘时间。
    await new Promise((resolve) => setTimeout(resolve, 350));
}

async function reloadTavern() {
    const settings = getSettings();

    if (settings.confirmBeforeReload) {
        const ok = window.confirm('快速刷新酒馆？\n\n这会重新加载当前前端页面，不会重启 Termux / Node 后端。');
        if (!ok) return;
    }

    const button = document.querySelector('#ttb-reload-now');
    if (button) {
        button.disabled = true;
        button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>&nbsp;正在刷新…';
    }

    try {
        await persistBeforeReload();
    } finally {
        window.location.reload();
    }
}

function bindUi() {
    const confirm = document.querySelector('#ttb-reload-confirm');
    const save = document.querySelector('#ttb-reload-save');
    const button = document.querySelector('#ttb-reload-now');

    confirm?.addEventListener('change', () => {
        getSettings().confirmBeforeReload = confirm.checked;
        saveSettings();
    });

    save?.addEventListener('change', () => {
        getSettings().saveBeforeReload = save.checked;
        saveSettings();
    });

    button?.addEventListener('click', () => void reloadTavern());
}

export async function initQuickReload(stContext) {
    context = stContext;
    getSettings();
    bindUi();
    updateUi();
}
