import { getRequestHeaders, saveSettingsDebounced } from '../../../../script.js';
import { extension_settings, extensionNames, extensionTypes } from '../../../extensions.js';
import { createMagicWandModule } from './modules/magic-wand.js';
import { isAdmin } from '../../../user.js';
import { createUpdateCenter } from './modules/update-center.js';

const EXTENSION_KEY = 'tavern_toolbox';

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
            updates: isPlainObject(modules.updates) ? modules.updates : {},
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
                <b>酒馆工具箱 <span id="tt_updates_badge" class="tt-update-badge" hidden></span></b>
                <div class="tt-drawer-actions">
                    <button id="tt_toolbox_update" class="tt-update-button menu_button" type="button" title="打开拓展更新" aria-controls="tt_updates_body">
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
                <section class="tt-module-card tt-updates" data-module="updates">
                    <div class="tt-module-heading">
                        <button type="button" id="tt_updates_toggle" aria-expanded="false" aria-controls="tt_updates_body">
                            <strong>拓展更新</strong>
                            <span id="tt_updates_count" class="tt-update-badge" hidden></span>
                        </button>
                        <div class="tt-module-actions">
                            <label class="tt-switch" title="启用拓展更新">
                                <input id="tt_updates_enabled" type="checkbox" aria-label="启用拓展更新">
                                <span class="tt-switch-track" aria-hidden="true"></span>
                            </label>
                            <button id="tt_updates_arrow" class="tt-module-collapse" type="button"
                                aria-label="展开或收起拓展更新" aria-expanded="false" aria-controls="tt_updates_body">
                                <i class="fa-solid fa-circle-chevron-down" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>
                    <div id="tt_updates_body" class="tt-module-body" hidden>
                        <div class="tt-update-actions">
                            <button type="button" class="menu_button" id="tt_check">检查更新</button>
                            <button type="button" class="menu_button" id="tt_install">全部更新</button>
                            <button type="button" class="menu_button" id="tt_reload" hidden>刷新生效</button>
                        </div>
                        <div id="tt_updates_status" class="notes" role="status"></div>
                        <div id="tt_update_rows"></div>
                        <details id="tt_pick">
                            <summary>选择监测的拓展</summary>
                            <input class="text_pole" type="search" id="tt_filter" aria-label="搜索已安装的拓展" placeholder="搜索名称或文件夹">
                            <div id="tt_choices"></div>
                        </details>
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
    return setExpanded;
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
    const setExpanded = setupToolboxDrawer(panel);

    const magicWand = createMagicWandModule({
        settings: settings.modules.magicWand,
        saveSettings: saveSettingsDebounced,
        root: panel,
    });

    magicWand.init();

    createUpdateCenter({
        root: panel,
        settings: settings.modules.updates,
        saveSettings: saveSettingsDebounced,
        extensionNames,
        extensionTypes,
        getRequestHeaders,
        isAdmin,
        expandDrawer: () => setExpanded?.(true),
    });
});
