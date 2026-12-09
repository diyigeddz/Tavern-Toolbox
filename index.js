import { initWandManager } from './modules/wand-manager.js';

const EXTENSION_FOLDER = 'third-party/tavern-toolbox';
const VERSION = '0.2.3';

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

function initFeatureFolds() {
    document.querySelectorAll('#ttb-settings .ttb-feature').forEach((feature) => {
        const toggle = feature.querySelector('.ttb-feature-toggle');
        const content = feature.querySelector('.ttb-feature-content');
        if (!toggle || !content) return;

        // 每次加载都默认折叠，避免主题或浏览器恢复旧的展开状态。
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

        if (!document.querySelector('#ttb-settings')) {
            const settingsHtml = await context.renderExtensionTemplateAsync(
                EXTENSION_FOLDER,
                'settings',
                { version: VERSION },
            );
            host.insertAdjacentHTML('beforeend', settingsHtml);
        }

        initFeatureFolds();
        await initWandManager(context);
        console.info(`[Tavern Toolbox] v${VERSION} loaded`);
        if (globalThis.toastr) toastr.success('Tavern Toolbox 已加载', 'Tavern Toolbox', { timeOut: 1600 });
    } catch (error) {
        console.error('[Tavern Toolbox] Failed to initialize:', error);
        if (globalThis.toastr) toastr.error('Tavern Toolbox 加载失败，请查看控制台');
    }
}

void init();
