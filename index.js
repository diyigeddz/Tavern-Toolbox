import { getRequestHeaders, saveSettingsDebounced } from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';
import { createMagicWandModule } from './modules/magic-wand.js';

const EXTENSION_KEY = 'tavern_toolbox';
const EXTENSION_FOLDER = 'Tavern-Toolbox';

const DEFAULT_SETTINGS = {
    modules: {
        magicWand: {
            enabled: true,
            hiddenItems: [],
            knownItems: {},
        },
    },
};

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ensureSettings() {
    const current = isPlainObject(extension_settings[EXTENSION_KEY])
        ? extension_settings[EXTENSION_KEY]
        : {};
    const modules = isPlainObject(current.modules) ? current.modules : {};
    const magicWand = isPlainObject(modules.magicWand) ? modules.magicWand : {};

    extension_settings[EXTENSION_KEY] = {
        ...current,
        modules: {
            ...modules,
            magicWand: {
                ...DEFAULT_SETTINGS.modules.magicWand,
                ...magicWand,
                hiddenItems: Array.isArray(magicWand.hiddenItems)
                    ? [...new Set(magicWand.hiddenItems.filter(item => typeof item === 'string'))]
                    : [],
                knownItems: isPlainObject(magicWand.knownItems)
                    ? magicWand.knownItems
                    : {},
            },
        },
    };

    return extension_settings[EXTENSION_KEY];
}

async function updateToolbox(button) {
    const icon = button.querySelector('i');
    button.disabled = true;
    icon.classList.add('fa-spin');

    try {
        const response = await fetch('/api/extensions/update', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({
                extensionName: EXTENSION_FOLDER,
                global: false,
            }),
        });

        if (!response.ok) {
            const message = await response.text();
            throw new Error(message || response.statusText);
        }

        const data = await response.json();

        if (data.isUpToDate) {
            toastr.success('酒馆工具箱已经是最新版');
            return;
        }

        toastr.success(`已更新到 ${data.shortCommitHash || '最新版'}，正在重新载入…`, '酒馆工具箱更新完成');
        window.setTimeout(() => location.reload(), 600);
    } catch (error) {
        console.error('[酒馆工具箱] 手动更新失败：', error);
        toastr.error(error.message || '请稍后重试', '酒馆工具箱更新失败');
    } finally {
        button.disabled = false;
        icon.classList.remove('fa-spin');
    }
}

function setupToolboxUpdater(panel) {
    const button = panel.querySelector('#tt_toolbox_update');

    button.addEventListener('click', (event) => {
        event.stopPropagation();
        void updateToolbox(button);
    });
}

function createSettingsPanel() {
    const panel = document.createElement('div');
    panel.id = 'tavern_toolbox_settings';
    panel.className = 'extension_container';
    panel.innerHTML = `
        <div class="inline-drawer">
            <div
                class="tt-drawer-toggle inline-drawer-toggle inline-drawer-header"
                role="button"
                tabindex="0"
                aria-expanded="true"
                aria-controls="tt_toolbox_content"
            >
                <b>酒馆工具箱</b>
                <div class="tt-drawer-actions">
                    <button id="tt_toolbox_update" class="tt-update-button menu_button" type="button" title="更新酒馆工具箱">
                        <i class="fa-solid fa-arrows-rotate" aria-hidden="true"></i>
                        <span>更新</span>
                    </button>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-up up" aria-hidden="true"></div>
                </div>
            </div>
            <div id="tt_toolbox_content" class="inline-drawer-content">
                <section class="tt-module-card" data-module="magic-wand">
                    <div class="tt-module-heading">
                        <div class="tt-module-copy">
                            <strong>魔法棒整理</strong>
                        </div>
                        <div class="tt-module-actions">
                            <label class="tt-switch" title="启用魔法棒整理">
                                <input id="tt_magic_wand_enabled" type="checkbox">
                                <span class="tt-switch-track" aria-hidden="true"></span>
                            </label>
                            <button
                                id="tt_magic_wand_collapse"
                                class="tt-module-collapse"
                                type="button"
                                title="展开或收起魔法棒整理"
                                aria-expanded="true"
                                aria-controls="tt_magic_wand_body"
                            >
                                <i class="fa-solid fa-circle-chevron-up" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>
                    <div id="tt_magic_wand_body" class="tt-module-body">
                        <div class="tt-list-heading">
                            <span id="tt_magic_wand_status" class="notes">正在读取魔法棒项目…</span>
                            <button id="tt_magic_wand_refresh" class="menu_button" type="button">
                                <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
                                <span>重新读取</span>
                            </button>
                        </div>
                        <div id="tt_magic_wand_items" class="tt-item-list"></div>
                    </div>
                </section>
            </div>
        </div>
    `;

    return panel;
}

function setupToolboxDrawer(panel) {
    const header = panel.querySelector('.tt-drawer-toggle');
    const content = panel.querySelector('#tt_toolbox_content');
    const icon = panel.querySelector('.tt-drawer-toggle .inline-drawer-icon');

    if (!header || !content || !icon) {
        return;
    }

    const setExpanded = (expanded) => {
        header.setAttribute('aria-expanded', String(expanded));
        content.style.display = expanded ? 'block' : 'none';
        icon.classList.toggle('up', expanded);
        icon.classList.toggle('fa-circle-chevron-up', expanded);
        icon.classList.toggle('down', !expanded);
        icon.classList.toggle('fa-circle-chevron-down', !expanded);
    };

    const toggle = () => {
        setExpanded(header.getAttribute('aria-expanded') !== 'true');
    };

    header.addEventListener('click', (event) => {
        event.stopImmediatePropagation();
        toggle();
    });
    header.addEventListener('keydown', (event) => {
        if (event.target !== header || (event.key !== 'Enter' && event.key !== ' ')) {
            return;
        }

        event.preventDefault();
        toggle();
    });

    setExpanded(true);
}

jQuery(() => {
    const settings = ensureSettings();
    const mount = document.querySelector('#extensions_settings');

    if (!mount) {
        console.error('[酒馆工具箱] 找不到拓展设置区域，初始化已停止。');
        return;
    }

    document.querySelector('#tavern_toolbox_settings')?.remove();
    const panel = createSettingsPanel();
    mount.append(panel);
    setupToolboxDrawer(panel);
    setupToolboxUpdater(panel);

    const magicWand = createMagicWandModule({
        settings: settings.modules.magicWand,
        saveSettings: saveSettingsDebounced,
        root: panel,
    });

    magicWand.init();
});
