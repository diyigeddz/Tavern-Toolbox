const MENU_SELECTOR = '#extensionsMenu';
const HIDDEN_CLASS = 'tt-magic-wand-hidden';
const HIDDEN_MARKER = 'data-tavern-toolbox-hidden';

function normalizeText(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function slugify(value) {
    return normalizeText(value)
        .toLocaleLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
}

function getLabel(item) {
    const text = normalizeText(item.textContent);
    const title = normalizeText(item.getAttribute('title'));
    const ariaLabel = normalizeText(item.getAttribute('aria-label'));
    const i18nNode = item.matches('[data-i18n]') ? item : item.querySelector('[data-i18n]');
    const i18n = normalizeText(i18nNode?.getAttribute('data-i18n'))
        .replace(/^\[[^\]]+\]/, '');

    return text || title || ariaLabel || i18n || normalizeText(item.id) || '未命名项目';
}

function getKey(item, label) {
    if (item.id) {
        return `id:${item.id}`;
    }

    const container = item.closest('.extension_container[id]');
    if (container?.id) {
        return `container:${container.id}`;
    }

    const i18nNode = item.matches('[data-i18n]') ? item : item.querySelector('[data-i18n]');
    const i18n = normalizeText(i18nNode?.getAttribute('data-i18n'));
    if (i18n) {
        return `i18n:${i18n}`;
    }

    return `label:${slugify(label) || 'unnamed'}`;
}

function getTopLevelItems(menu) {
    return [...menu.querySelectorAll('.list-group-item')].filter(item => {
        if (item.closest(MENU_SELECTOR) !== menu) {
            return false;
        }

        const parentItem = item.parentElement?.closest('.list-group-item');
        return !parentItem || !menu.contains(parentItem);
    });
}

export function createMagicWandModule({ settings, saveSettings, root }) {
    const enabledInput = root.querySelector('#tt_magic_wand_enabled');
    const collapseButton = root.querySelector('#tt_magic_wand_collapse');
    const titleButton = root.querySelector('#tt_magic_wand_toggle');
    const collapseIcon = collapseButton.querySelector('i');
    const body = root.querySelector('#tt_magic_wand_body');
    const list = root.querySelector('#tt_magic_wand_items');
    const status = root.querySelector('#tt_magic_wand_status');
    const refreshButton = root.querySelector('#tt_magic_wand_refresh');

    let observer = null;
    let observedMenu = null;
    let scanTimer = null;
    let currentItems = [];

    function hiddenSet() {
        return new Set(settings.hiddenItems);
    }

    function setHiddenItems(nextSet) {
        settings.hiddenItems = [...nextSet];
        saveSettings();
    }

    function describeState() {
        const hidden = hiddenSet();
        const activeHiddenCount = currentItems.filter(item => hidden.has(item.key)).length;
        status.textContent = settings.enabled ? `共 ${currentItems.length} 项 · 隐藏 ${activeHiddenCount}` : '已暂停 · 保留隐藏设置';
    }

    function applyVisibility() {
        document.querySelectorAll(`[${HIDDEN_MARKER}="magic-wand"]`).forEach(item => {
            item.classList.remove(HIDDEN_CLASS);
            item.removeAttribute(HIDDEN_MARKER);
        });

        if (!settings.enabled) {
            return;
        }

        const hidden = hiddenSet();
        for (const record of currentItems) {
            if (!hidden.has(record.key)) {
                continue;
            }

            record.element.classList.add(HIDDEN_CLASS);
            record.element.setAttribute(HIDDEN_MARKER, 'magic-wand');
        }
    }

    function renderList() {
        const scrollTop = list.scrollTop;
        list.replaceChildren();

        const currentKeys = new Set(currentItems.map(item => item.key));
        const records = [...currentItems];

        for (const [key, saved] of Object.entries(settings.knownItems)) {
            if (currentKeys.has(key)) {
                continue;
            }

            records.push({
                key,
                label: normalizeText(saved?.label) || key,
                element: null,
            });
        }

        if (records.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'tt-empty notes';
            empty.textContent = '暂时没有读到项目。先打开一次魔法棒菜单，再点“重新读取”。';
            list.append(empty);
            return;
        }

        const hidden = hiddenSet();
        for (const record of records) {
            const row = document.createElement('label');
            row.className = 'tt-item-row';

            const copy = document.createElement('span');
            copy.className = 'tt-item-copy';

            const name = document.createElement('span');
            name.className = 'tt-item-name';
            name.textContent = record.label;
            copy.append(name);

            if (!record.element) {
                const missing = document.createElement('span');
                missing.className = 'tt-item-missing notes';
                missing.textContent = '当前未出现';
                copy.append(missing);
            }

            const control = document.createElement('span');
            control.className = 'tt-hide-control';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = hidden.has(record.key);
            checkbox.dataset.itemKey = record.key;

            checkbox.setAttribute('aria-label', '隐藏 ' + record.label);
            const mark = document.createElement('span');
            mark.setAttribute('aria-hidden', 'true');
            control.append(checkbox, mark);
            row.append(copy, control);
            list.append(row);
        }
        list.scrollTop = scrollTop;
    }

    function observeMenu(menu) {
        if (observedMenu === menu) {
            return;
        }

        observer?.disconnect();
        observedMenu = menu;
        observer = new MutationObserver(() => scheduleScan());
        observer.observe(menu, { childList: true, subtree: true });
    }

    function scan() {
        window.clearTimeout(scanTimer);
        scanTimer = null;

        const menu = document.querySelector(MENU_SELECTOR);
        if (!menu) {
            currentItems = [];
            status.textContent = '还没有找到魔法棒菜单';
            renderList();
            applyVisibility();
            return;
        }

        observeMenu(menu);

        const seenKeys = new Set();
        const records = [];
        let knownItemsChanged = false;

        for (const item of getTopLevelItems(menu)) {
            const label = getLabel(item);
            let key = getKey(item, label);
            let duplicateIndex = 2;

            while (seenKeys.has(key)) {
                key = `${getKey(item, label)}:${duplicateIndex}`;
                duplicateIndex += 1;
            }

            seenKeys.add(key);
            records.push({ key, label, element: item });

            if (settings.knownItems[key]?.label !== label) {
                settings.knownItems[key] = { label };
                knownItemsChanged = true;
            }
        }

        currentItems = records;
        if (knownItemsChanged) {
            saveSettings();
        }

        renderList();
        applyVisibility();
        describeState();
    }

    function scheduleScan() {
        window.clearTimeout(scanTimer);
        scanTimer = window.setTimeout(scan, 120);
    }

    function setExpanded(expanded) {
        body.hidden = !expanded;
        titleButton.setAttribute('aria-expanded', String(expanded));
        collapseButton.setAttribute('aria-expanded', String(expanded));
        collapseIcon.classList.toggle('fa-circle-chevron-up', expanded);
        collapseIcon.classList.toggle('fa-circle-chevron-down', !expanded);
    }

    function setEnabled(enabled) {
        settings.enabled = Boolean(enabled);
        enabledInput.checked = settings.enabled;
        saveSettings();
        applyVisibility();
        describeState();
    }

    function init() {
        enabledInput.checked = Boolean(settings.enabled);
        setExpanded(false);

        enabledInput.addEventListener('change', event => {
            setEnabled(event.currentTarget.checked);
        });

        for (const button of [titleButton, collapseButton]) {
            button.addEventListener('click', () => setExpanded(body.hidden));
        }

        refreshButton.addEventListener('click', () => {
            scan();
        });

        list.addEventListener('change', event => {
            const checkbox = event.target.closest('input[data-item-key]');
            if (!checkbox) {
                return;
            }

            const next = hiddenSet();
            if (checkbox.checked) {
                next.add(checkbox.dataset.itemKey);
            } else {
                next.delete(checkbox.dataset.itemKey);
            }

            setHiddenItems(next);
            applyVisibility();
            describeState();
        });

        scan();
        window.setTimeout(scan, 800);
        window.setTimeout(scan, 2500);
    }

    return {
        init,
        refresh: scan,
        collapse: () => setExpanded(false),
    };
}
