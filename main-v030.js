import { initWandManager } from './modules/wand-manager-v030.js';

const VERSION = '0.3.0';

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

function buildLauncherHtml() {
    return `
        <div id="ttb-settings" class="ttb-settings">
            <div class="ttb-launcher" id="ttb-wand-launcher" role="button" tabindex="0">
                <div class="ttb-launcher-main">
                    <span class="ttb-launcher-title">Tavern Toolbox</span>
                    <span class="ttb-launcher-version">v${VERSION}</span>
                </div>
                <div class="ttb-launcher-sub">
                    <span>魔法棒管理</span>
                    <span id="ttb-wand-count">打开</span>
                </div>
            </div>
        </div>
    `;
}

async function init() {
    try {
        const context = SillyTavern.getContext();
        const host = await waitForSettingsHost();
        if (!host) throw new Error('Extensions settings container was not found.');

        document.querySelector('#ttb-settings')?.remove();
        host.insertAdjacentHTML('beforeend', buildLauncherHtml());

        await initWandManager(context);

        console.info(`[Tavern Toolbox] v${VERSION} loaded`);
    } catch (error) {
        console.error('[Tavern Toolbox] Failed to initialize:', error);
        if (globalThis.toastr) toastr.error('Tavern Toolbox 加载失败，请查看控制台');
    }
}

void init();
