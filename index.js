import { initWandManager } from './modules/wand-manager.js';
import { initQuickReload } from './modules/quick-reload.js';

const EXTENSION_FOLDER = 'third-party/tavern-toolbox';
const VERSION = '0.2.1';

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

async function init() {
    try {
        const context = SillyTavern.getContext();
        const host = await waitForSettingsHost();
        if (!host) throw new Error('Extensions settings container was not found.');

        if (!document.querySelector('#ttb-settings')) {
            const settingsHtml = await context.renderExtensionTemplateAsync(
                EXTENSION_FOLDER,
                'settings',
                { version: VERSION },
            );
            host.insertAdjacentHTML('beforeend', settingsHtml);
        }

        await initWandManager(context);
        await initQuickReload(context);
        console.info(`[Tavern Toolbox] v${VERSION} loaded`);
        if (globalThis.toastr) toastr.success('Tavern Toolbox 已加载', 'Tavern Toolbox', { timeOut: 1600 });
    } catch (error) {
        console.error('[Tavern Toolbox] Failed to initialize:', error);
        if (globalThis.toastr) toastr.error('Tavern Toolbox 加载失败，请查看控制台');
    }
}

void init();
