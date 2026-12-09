import { initWandManager } from './modules/wand-manager.js';

const VERSION = '0.2.4';

async function waitForSettingsHost(timeoutMs = 12000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        const host = document.querySelector('#extensions_settings2')
            || document.querySelector('#extensions_settings');
        if (host) return host;
        await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return null;
}

function buildSettingsHtml() {
    return `
        <div id="ttb-settings" class="ttb-settings">
            <div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header">
                    <b>Tavern Toolbox <small class="ttb-version">v${VERSION}</small></b>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
                </div>
                <div class="inline-drawer-content">
                    <section class="ttb-feature">
                        <button class="ttb-feature-toggle" type="button" aria-expanded="false">
                            <span class="ttb-feature-title">魔法棒管理</span>
                            <span id="ttb-wand-summary" class="ttb-summary">等待扫描…</span>
                            <span class="ttb-feature-chevron" aria-hidden="true">▸</span>
                        </button>

                        <div class="ttb-feature-content" hidden>
                            <div class="ttb-help">只隐藏菜单入口，不会停用或删除对应功能。</div>

                            <div class="ttb-toolbar">
                                <button id="ttb-wand-rescan" class="menu_button ttb-action-button" type="button">
                                    <i class="fa-solid fa-rotate"></i>
                                    <span>重新扫描</span>
                                </button>
                                <button id="ttb-wand-show-all" class="menu_button ttb-action-button" type="button">
                                    <i class="fa-solid fa-eye"></i>
                                    <span>全部显示</span>
                                </button>
                            </div>

                            <div id="ttb-wand-empty" class="ttb-empty">还没有读取到魔法棒菜单。</div>
                            <div id="ttb-wand-list" class="ttb-wand-list"></div>
                        </div>
                    </section>
                </div>
            </div>
        </div>
    `;
}

function initFeatureFolds() {
    document.querySelectorAll('#ttb-settings .ttb-feature').forEach((feature) => {
        const toggle = feature.querySelector('.ttb-feature-toggle');
        const content = feature.querySelector('.ttb-feature-content');
        if (!toggle || !content) return;

        feature.classList.remove('is-open');
        content.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');

        toggle.addEventListener('click', () => {
            const open = !feature.classList.contains('is-open');
            feature.classList.toggle('is-open', open);
            content.hidden = !open;
            toggle.setAttribute('aria-expanded', String(open));
        });
    });
}

async function init() {
    try {
        const context = SillyTavern.getContext();
        const host = await waitForSettingsHost();
        if (!host) throw new Error('Extensions settings container was not found.');

        document.querySelector('#ttb-settings')?.remove();
        host.insertAdjacentHTML('beforeend', buildSettingsHtml());

        initFeatureFolds();
        await initWandManager(context);

        console.info(`[Tavern Toolbox] v${VERSION} loaded`);
        if (globalThis.toastr) {
            toastr.success('Tavern Toolbox 已加载', 'Tavern Toolbox', { timeOut: 1600 });
        }
    } catch (error) {
        console.error('[Tavern Toolbox] Failed to initialize:', error);
        if (globalThis.toastr) toastr.error('Tavern Toolbox 加载失败，请查看控制台');
    }
}

void init();
