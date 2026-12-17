import { getRequestHeaders, saveSettingsDebounced } from '../../../../script.js';
import { extension_settings, extensionNames, extensionTypes } from '../../../extensions.js';
import { createMagicWandModule } from './modules/magic-wand.js?v=041';
import { isAdmin } from '../../../user.js';
import { createUpdateCenter } from './modules/update-center.js?v=042';
import { setupUninstall } from './modules/uninstall.js?v=044';
import { createPageLayout } from './modules/page-layout.js?v=044';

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
            pageLayout: isPlainObject(modules.pageLayout) ? modules.pageLayout : {},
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
            <div class="tt-drawer-toggle inline-drawer-toggle inline-drawer-header">
                <b><i class="fa-solid fa-toolbox tt-mark" aria-hidden="true"></i>十月工具箱</b>
                <button type="button" id="tt_updates_badge" class="tt-update-badge" hidden
                    title="打开拓展更新" aria-controls="tt_updates_body"></button>
                <button type="button" class="tt-drawer-actions" aria-label="展开或收起十月工具箱"
                    aria-expanded="false" aria-controls="tt_toolbox_content">
                    <span class="inline-drawer-icon fa-solid fa-circle-chevron-down down" aria-hidden="true"></span>
                </button>
            </div>
            <div id="tt_toolbox_content" class="inline-drawer-content" hidden>
                <section class="tt-module-card" data-module="magic-wand">
                    <div class="tt-module-heading">
                        <button type="button" id="tt_magic_wand_toggle" aria-expanded="false" aria-controls="tt_magic_wand_body">
                            <strong>魔法棒整理</strong>
                        </button>
                        <div class="tt-module-actions">
                            <label class="tt-switch" title="启用魔法棒整理">
                                <input id="tt_magic_wand_enabled" type="checkbox" aria-label="启用魔法棒整理">
                                <span class="tt-switch-track" aria-hidden="true"></span>
                            </label>
                            <button
                                id="tt_magic_wand_collapse"
                                class="tt-module-collapse"
                                type="button"
                                title="展开或收起魔法棒整理"
                                aria-expanded="false"
                                aria-controls="tt_magic_wand_body"
                            >
                                <i class="fa-solid fa-circle-chevron-down" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>
                    <div id="tt_magic_wand_body" class="tt-module-body" hidden>
                        <div class="tt-list-heading">
                            <span id="tt_magic_wand_status" role="status">正在读取魔法棒项目…</span>
                            <button id="tt_magic_wand_refresh" class="tt-text-action" type="button" title="重新读取魔法棒项目">
                                <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
                                <span>重新读取</span>
                            </button>
                            <span class="tt-col-title">隐藏</span>
                        </div>
                        <div id="tt_magic_wand_items" class="tt-item-list"></div>
                    </div>
                </section>
                <section class="tt-module-card tt-layout" data-module="page-layout">
                    <div class="tt-module-heading">
                        <button type="button" id="tt_layout_toggle" aria-expanded="false" aria-controls="tt_layout_body">
                            <strong>拓展页整理</strong>
                        </button>
                        <div class="tt-module-actions">
                            <label class="tt-switch" title="启用拓展页整理">
                                <input id="tt_layout_enabled" type="checkbox" aria-label="启用拓展页整理">
                                <span class="tt-switch-track" aria-hidden="true"></span>
                            </label>
                            <button type="button" id="tt_layout_arrow" class="tt-module-collapse"
                                aria-label="展开或收起拓展页整理" aria-expanded="false" aria-controls="tt_layout_body">
                                <i class="fa-solid fa-circle-chevron-down" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>
                    <div id="tt_layout_body" class="tt-module-body" hidden>
                        <label class="tt-search">
                            <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                            <input type="search" class="text_pole" id="tt_layout_search" placeholder="搜索拓展，含已隐藏项" aria-label="搜索拓展设置">
                        </label>
                        <div id="tt_removed" hidden>
                            <span class="notes" role="status"></span>
                            <button type="button" id="tt_removed_reload" class="menu_button">刷新生效</button>
                        </div>
                        <div class="tt-list-heading">
                            <span id="tt_layout_count" role="status"></span>
                            <span class="tt-col-title">置顶</span>
                            <span class="tt-col-title">可见</span>
                        </div>
                        <div id="tt_layout_list" class="tt-item-list"></div>
                        <div class="tt-layout-tools">
                            <button type="button" id="tt_layout_help" class="tt-text-action" aria-expanded="false" aria-controls="tt_layout_hint"><i class="fa-regular fa-circle-question" aria-hidden="true"></i>用法</button>
                            <button type="button" id="tt_layout_reset" class="tt-text-action">恢复默认</button>
                            <button type="button" id="tt_uninstall" class="tt-text-action" aria-haspopup="dialog">批量卸载</button>
                        </div>
                        <div id="tt_layout_hint" hidden>点名称定位。长按左侧手柄拖动，轻点可上移或下移。图钉置顶，眼睛切换显示。隐藏只收起设置入口，拓展照常运行。</div>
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
                        <div class="tt-update-actions tt-update-bar">
                            <div id="tt_updates_status" role="status"></div>
                            <button type="button" class="tt-text-action" id="tt_check"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i>检查全部</button>
                            <button type="button" class="menu_button" id="tt_install">全部更新</button>
                            <button type="button" class="menu_button" id="tt_reload" hidden>刷新生效</button>
                        </div>
                        <div id="tt_update_rows"></div>
                        <details id="tt_pick">
                            <summary>选择监测的拓展</summary>
                            <label class="tt-search">
                                <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                                <input class="text_pole" type="search" id="tt_filter" aria-label="搜索已安装的拓展" placeholder="搜索名称或文件夹">
                            </label>
                            <div id="tt_choices"></div>
                        </details>
                    </div>
                </section>
            </div>
        </div>
    `;

    return panel;
}

function setupToolboxDrawer(panel, magicWand, layout) {
    const header = panel.querySelector('.tt-drawer-toggle');
    const trigger = panel.querySelector('.tt-drawer-actions');
    const content = panel.querySelector('#tt_toolbox_content');
    const icon = panel.querySelector('.tt-drawer-toggle .inline-drawer-icon');

    if (!header || !trigger || !content || !icon) {
        return;
    }

    const setExpanded = (expanded) => {
        trigger.setAttribute('aria-expanded', String(expanded));
        if (!expanded) {
            magicWand.collapse();
            layout.collapse();
        }
        content.hidden = !expanded;
        content.style.display = expanded ? 'block' : 'none';
        icon.classList.toggle('up', expanded);
        icon.classList.toggle('fa-circle-chevron-up', expanded);
        icon.classList.toggle('down', !expanded);
        icon.classList.toggle('fa-circle-chevron-down', !expanded);
    };

    const toggle = () => {
        setExpanded(trigger.getAttribute('aria-expanded') !== 'true');
    };

    header.addEventListener('click', (event) => {
        event.stopImmediatePropagation();
        toggle();
    });

    setExpanded(false);
    return setExpanded;
}

jQuery(() => {
    const settings = ensureSettings();
    const mount = document.querySelector('#extensions_settings');

    if (!mount) {
        console.error('[十月工具箱] 找不到拓展设置区域，初始化已停止。');
        return;
    }

    document.querySelector('#tavern_toolbox_settings')?.remove();
    const panel = createSettingsPanel();
    mount.append(panel);

    const magicWand = createMagicWandModule({
        settings: settings.modules.magicWand,
        saveSettings: saveSettingsDebounced,
        root: panel,
    });

    magicWand.init();
    const layout = createPageLayout({
        root: panel,
        settings: settings.modules.pageLayout,
        saveSettings: saveSettingsDebounced,
    });
    const setExpanded = setupToolboxDrawer(panel, magicWand, layout);

    const updates = createUpdateCenter({
        root: panel,
        settings: settings.modules.updates,
        saveSettings: saveSettingsDebounced,
        extensionNames,
        extensionTypes,
        getRequestHeaders,
        isAdmin,
        expandDrawer: () => {
            magicWand.collapse();
            layout.collapse();
            setExpanded?.(true);
        },
    });
    setupUninstall({
        root: panel, updates, getRequestHeaders, isAdmin,
        extensionNames, extensionTypes,
        selfFolder: decodeURIComponent(new URL('.', import.meta.url).pathname.split('/').at(-2)),
    });
});
