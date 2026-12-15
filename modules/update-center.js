const INTERVAL = 6 * 60 * 60 * 1000;
const COMMIT = /^[0-9a-f]{4,64}$/i;
const excluded = value => /big[\s._-]*memory/i.test(value);

function installed(names, types) {
    const entries = [];
    for (const id of new Set(names)) {
        const type = types[id];
        const folder = /^third-party\/([^/\\]+)$/.exec(id)?.[1];
        if (!folder || !['local', 'global'].includes(type) || excluded(folder)) continue;
        if (folder === '.' || folder === '..' || /[\x00-\x1f]/.test(folder)) continue;
        entries.push({
            key: type + ':' + folder,
            folder,
            global: type === 'global',
            name: folder,
            version: '',
            state: 'idle',
            checked: 0,
        });
    }
    return entries;
}

// Only construct a public GitHub compare link from validated path segments.
// Never display or persist the raw Git remote (it may contain credentials).
function compareLink(info) {
    const match = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+)\/([\w.-]+?)\/?$/i.exec(info.remoteUrl || '');
    const hash = info.currentCommitHash;
    if (!match || !COMMIT.test(hash) || !info.currentBranchName) return '';
    const repo = match[2].replace(/\.git$/i, '');
    if (!repo || [match[1], repo].some(s => /^\.+$/.test(s))) return '';
    return 'https://github.com/' + match[1] + '/' + repo + '/compare/' +
        hash + '...' + encodeURIComponent(info.currentBranchName);
}

function remoteTip(branches, name) {
    const branch = Array.isArray(branches) && branches.find(b =>
        b.name === 'origin/' + name || b.name === 'remotes/origin/' + name);
    if (!branch || !COMMIT.test(branch.commit)) throw new Error('未能确定远端提交');
    return branch.commit.toLowerCase();
}

function sameCommit(a, b) {
    return typeof a === 'string' && typeof b === 'string' &&
        COMMIT.test(a) && COMMIT.test(b) && (a.startsWith(b) || b.startsWith(a));
}

function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
}

export function createUpdateCenter({
    root, settings, saveSettings, extensionNames, extensionTypes, isAdmin,
    getRequestHeaders, expandDrawer,
}) {
    const find = id => root.querySelector('#tt_' + id);
    const body = find('updates_body');
    const enabled = find('updates_enabled');
    const picker = find('pick');
    const search = find('filter');
    const rows = find('update_rows');
    const choices = find('choices');
    const reload = find('reload');
    const status = find('updates_status');
    const check = find('check');
    const install = find('install');
    const entries = installed(extensionNames, extensionTypes);
    const self = entries.find(e => e.folder.toLowerCase() === 'tavern-toolbox');
    const watched = new Set(Array.isArray(settings.watched) ? settings.watched : (self ? [self.key] : []));
    const ignored = new Map(Object.entries(settings.ignored || {}));
    let busy = false;
    let progress = '';
    let pendingReload = false;
    let candidateTimer;
    let loadedChoices = false;
    let timer;
    // An early manual check should not accelerate startup checks for other entries.
    const firstAutoAt = Date.now() + 10000;
    let background = false;
    let checkController;
    enabled.checked = settings.enabled !== false;

    function persist() {
        settings.enabled = enabled.checked;
        settings.watched = [...watched];
        settings.ignored = Object.fromEntries(ignored);
        saveSettings();
    }

    const selected = () => entries.filter(e => !e.excluded && watched.has(e.key));
    const available = () => selected().filter(e => e.state === 'available' && !ignored.has(e.key));
    const allowed = e => !e.global || isAdmin();

    async function request(endpoint, entry) {
        if (!allowed(entry)) throw new Error('全局拓展需管理员权限');
        const updating = endpoint === 'update';
        const controller = new AbortController();
        if (!updating) checkController = controller;
        const timeout = setTimeout(() => controller.abort(), updating ? 120000 : 45000);
        try {
            const response = await fetch('/api/extensions/' + endpoint, {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify({ extensionName: entry.folder, global: entry.global }),
                signal: controller.signal,
            });
            if (!response.ok) {
                const labels = { 403: '没有权限', 404: '找不到拓展，请刷新列表', 500: 'Git 操作失败，请检查网络或酒馆日志' };
                throw new Error(labels[response.status] || '请求失败 HTTP ' + response.status);
            }
            try {
                return await response.json();
            } catch {
                throw new Error('酒馆返回内容不完整，请刷新后重试');
            }
        } catch (error) {
            if (controller.signal.aborted) throw new Error(updating ? '更新超时，结果待核实，请稍后检查' : '检查中断或超时');
            if (error instanceof TypeError) throw new Error('无法连接酒馆');
            throw error;
        } finally {
            clearTimeout(timeout);
            if (checkController === controller) checkController = null;
        }
    }

    async function readManifest(entry, force = false) {
        if (entry.loaded && !force) return;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
            const response = await fetch('/scripts/extensions/third-party/' +
                encodeURIComponent(entry.folder) + '/manifest.json', {
                cache: 'no-store', signal: controller.signal,
            });
            if (!response.ok) return;
            const manifest = await response.json();
            entry.name = String(manifest.display_name || entry.folder);
            entry.version = String(manifest.version || '');
            entry.nativeAuto = manifest.auto_update === true;
            entry.excluded = excluded(entry.name) || excluded(manifest.homePage || '');
            entry.loaded = true;
        } catch {
            // A missing label does not make the Git checkout unusable.
        } finally {
            clearTimeout(timeout);
        }
    }

    function monitor(entry, active) {
        entry.checked = 0;
        if (active) {
            watched.add(entry.key);
            queueNewChecks();
        } else {
            watched.delete(entry.key);
            entry.state = 'idle';
            if (checking === entry) checkController?.abort();
        }
        persist();
        render();
    }

    function stopMonitoring(entry) {
        if (!window.confirm('停止监测「' + entry.name + '」？工具箱不再提醒或批量更新它。酒馆自身的更新设置不受影响。')) return;
        entry.moreOpen = false;
        monitor(entry, false);
        showChoices();
    }

    function showChoices() {
        const term = search.value.trim().toLowerCase();
        const list = entries.filter(e => !e.excluded && (e.name + ' ' + e.folder).toLowerCase().includes(term));
        const position = choices.scrollTop;
        choices.replaceChildren();
        for (const e of list) {
            const line = element('label');
            const input = element('input');
            input.type = 'checkbox';
            input.checked = watched.has(e.key);
            input.disabled = !enabled.checked || (busy && !background);
            input.addEventListener('change', () => monitor(e, input.checked));
            const copy = element('span', e.name);
            if (e.global || e.folder !== e.name) {
                copy.append(element('small', (e.global ? '全局 · ' : '') + e.folder));
            }
            line.append(input, copy);
            choices.append(line);
        }
        if (!list.length) choices.append(element('div', '没有匹配的第三方拓展', 'notes'));
        choices.scrollTop = position;
    }

    async function loadChoices() {
        if (!picker.open || loadedChoices) return;
        loadedChoices = true;
        // Only read local labels here. Opening the picker must not poll all remotes.
        for (let i = 0; i < entries.length; i += 5) {
            await Promise.all(entries.slice(i, i + 5).map(e => readManifest(e)));
        }
        showChoices();
        render();
    }

    function button(label, action) {
        const b = element('button', label, 'menu_button');
        b.type = 'button';
        b.disabled = busy || !enabled.checked;
        b.addEventListener('click', action);
        return b;
    }

    function rowIcon(path) {
        const icon = element('span', '', 'tt-row-icon');
        icon.setAttribute('aria-hidden', 'true');
        // Static SVG keeps icon spacing independent of custom fonts.
        icon.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
        return icon;
    }

    function renderRow(e) {
        const row = element('div', '', 'tt-update-row');
        const title = element('span', e.name, 'tt-update-name');
        const version = e.version ? 'v' + e.version.replace(/^v/i, '') : '';
        const stop = button('停止监测', () => stopMonitoring(e));
        stop.classList.add('tt-stop-watch');
        stop.setAttribute('aria-label', '停止监测 ' + e.name);
        const meta = element('span', [version, e.global ? '全局' : ''].filter(Boolean).join(' · '), 'tt-version');
        const extra = element('div', '', 'tt-update-extra');
        extra.hidden = !e.moreOpen;
        const single = element('button', '', 'tt-check-one');
        single.type = 'button';
        single.title = '只检查「' + e.name + '」的更新';
        single.setAttribute('aria-label', single.title);
        single.disabled = busy || !enabled.checked;
        single.setAttribute('aria-busy', String(e.state === 'checking'));
        single.append(rowIcon('<path d="M20 5v6h-6M20 11a8.2 8.2 0 1 0-1.7 6.1"/>'));
        single.addEventListener('click', () => void run([e], 'check'));
        const left = (e.feedbackUntil || 0) - Date.now();
        if (left > 0 && e.state === 'current') {
            const original = single.children[0];
            single.replaceChildren(rowIcon('<path d="M4 12l5 5L20 6"/>'));
            single.classList.add('tt-checked');
            setTimeout(() => {
                single.classList.remove('tt-checked');
                single.replaceChildren(original);
            }, left);
        }
        const more = element('button', '', 'tt-more');
        more.append(rowIcon('<path stroke-width="3.6" d="M4 12h.01M12 12h.01M20 12h.01"/>'));
        more.type = 'button';
        more.title = '更多操作';
        more.setAttribute('aria-label', e.name + ' 的更多操作');
        more.setAttribute('aria-expanded', String(!extra.hidden));
        more.addEventListener('click', () => {
            e.moreOpen = extra.hidden;
            extra.hidden = !e.moreOpen;
            more.setAttribute('aria-expanded', String(e.moreOpen));
            if (e.moreOpen) extra.scrollIntoView({ block: 'nearest' });
        });
        if (e.state === 'current') {
            const dot = element('span', '', 'tt-current');
            dot.title = '已是最新';
            dot.setAttribute('role', 'img');
            dot.setAttribute('aria-label', dot.title);
            title.prepend(dot);
        }
        const info = element('div', '', 'tt-update-info');
        info.append(title, meta);
        row.append(info, single, more);
        const skip = ignored.get(e.key);
        const labels = {
            idle: '待检查', checking: '检查中…', current: '已是最新',
            available: '有新提交', ignored: '已忽略这次提交',
            unsupported: '没有可跟踪的 Git 分支', updating: '更新中…',
            updated: '已下载，待刷新', error: e.error,
        };
        const state = element('span', labels[e.state] || '待检查', 'tt-update-state');
        if (e.state === 'available') state.classList.add('tt-has-update');
        if (e.state === 'error') state.classList.add('tt-update-error');
        const actions = element('div', '', 'tt-update-actions');
        if (e.state === 'available') {
            actions.append(button('更新', () => update([e])),
                button('忽略本次', () => ignore(e)));
        }
        if (skip) actions.append(button('恢复提醒', () => restore(e)));
        if (e.link && ['available', 'ignored'].includes(e.state)) {
            const link = element('a', '查看改动');
            link.href = e.link;
            link.target = '_blank';
            link.rel = 'noreferrer noopener';
            actions.append(link);
        }
        if (e.state === 'current') extra.append(state);
        else if (e.state !== 'checking') row.append(state);
        if (e.lastCheck) {
            const time = element('small', '上次检查 ' + e.lastCheck, 'tt-checked-at');
            extra.append(time);
        }
        if (actions.childElementCount) row.append(actions);
        extra.append(stop);
        if (e.nativeAuto) {
            extra.append(element('small', '作者已声明自动更新，酒馆升级时可能另行更新。', 'notes'));
        }
        row.append(extra);
        return row;
    }

    function render() {
        const monitored = selected();
        const count = enabled.checked ? available().length : 0;
        for (const badge of [find('updates_badge'), find('updates_count')]) {
            badge.hidden = !count;
            badge.textContent = String(count);
            badge.setAttribute('aria-label', count + ' 个拓展有更新' + (badge === find('updates_badge') ? '，打开拓展更新' : ''));
        }
        check.disabled = busy || !enabled.checked || !monitored.length;
        install.disabled = busy || !count;
        install.hidden = !count;
        install.textContent = count ? '全部更新 (' + count + ')' : '全部更新';
        reload.hidden = !pendingReload;
        reload.disabled = busy;
        find('removed_reload').disabled = busy;
        const failed = monitored.filter(e => e.state === 'error').length;
        const current = monitored.filter(e => e.state === 'current').length;
        const summary = '已监测 ' + monitored.length + ' 项' +
            (failed ? ' · ' + failed + ' 项失败' : current === monitored.length ? ' · 均为最新' : '');
        status.textContent = !enabled.checked ? '监测已关闭，已保留选择' :
            progress || (monitored.length ? summary : '请在下方勾选要监测的拓展');
        const y = rows.scrollTop;
        rows.replaceChildren(...monitored.map(renderRow));
        rows.scrollTop = y;
    }

    async function inspect(e, mute = false) {
        const info = await request('version', e);
        const branch = info.currentBranchName;
        if (typeof info?.isUpToDate !== 'boolean') throw new Error('无法识别酒馆返回的版本信息');
        e.link = '';
        if (!branch || !info.currentCommitHash || !info.remoteUrl) {
            e.state = 'unsupported';
            return;
        }
        if (info.isUpToDate) {
            e.state = e.downloaded ? 'updated' : 'current';
            if (ignored.delete(e.key)) persist();
            return;
        }
        e.link = compareLink(info);
        const previous = ignored.get(e.key);
        if (mute || previous?.branch === branch) {
            // /version reports the LOCAL hash. It cannot identify an ignored upstream
            // revision. Only inspect remote branches for an explicit per-commit mute.
            const tip = remoteTip(await request('branches', e), branch);
            if (!enabled.checked || !watched.has(e.key)) return;
            if (mute) {
                ignored.set(e.key, { branch, tip });
                persist();
            }
            if (mute || sameCommit(tip, previous.tip)) {
                e.state = 'ignored';
                return;
            }
        }
        if (ignored.delete(e.key)) persist();
        e.state = 'available';
    }

    async function apply(e) {
        const result = await request('update', e);
        if (typeof result.isUpToDate !== 'boolean') throw new Error('更新结果不明，请重新检查');
        if (result.isUpToDate) {
            e.state = e.downloaded ? 'updated' : 'current';
            return;
        }
        e.downloaded = pendingReload = true;
        e.state = 'updated';
        await readManifest(e, true);
    }

    let checking = null;
    // One queue for foreground actions and background reads. Never run two
    // git operations concurrently in this module.
    async function run(targets, operation, silent = false) {
        if (busy || !enabled.checked || !targets.length) return;
        busy = true;
        background = silent;
        const writing = operation === 'update';
        enabled.disabled = writing;
        showChoices();
        try {
            for (const [index, entry] of targets.entries()) {
                if (!enabled.checked || !root.isConnected || (silent && document.hidden)) break;
                if (!watched.has(entry.key) || entry.excluded) continue;
                if (writing && (entry.state !== 'available' || ignored.has(entry.key))) continue;
                checking = entry;
                entry.feedbackUntil = 0;
                entry.state = writing ? 'updating' : 'checking';
                progress = (writing ? '正在更新 ' : '正在检查 ') +
                    (targets.length > 1 ? (index + 1) + '/' + targets.length + ' · ' : '') + entry.name;
                render();
                try {
                    await readManifest(entry);
                    if (entry.excluded || !enabled.checked || !watched.has(entry.key)) continue;
                    if (writing) await apply(entry);
                    else {
                        await inspect(entry, operation === 'ignore');
                        if (enabled.checked && watched.has(entry.key)) {
                            if (!silent && targets.length === 1 && operation === 'check') {
                                entry.feedbackUntil = Date.now() + 1600;
                            }
                            const now = new Date();
                            entry.lastCheck = [now.getHours(), now.getMinutes(), now.getSeconds()]
                                .map(n => String(n).padStart(2, '0')).join(':');
                        }
                    }
                } catch (error) {
                    entry.state = 'error';
                    entry.error = error.message || '操作失败，请重试';
                } finally {
                    if (!enabled.checked || !watched.has(entry.key)) {
                        entry.state = 'idle';
                        entry.checked = 0;
                    } else {
                        entry.checked = Date.now();
                    }
                    checking = null;
                }
            }
        } finally {
            busy = background = false;
            enabled.disabled = false;
            progress = '';
            showChoices();
            render();
            schedule();
        }
    }

    function update(targets) {
        const list = targets.filter(e => available().includes(e));
        if (busy || !list.length) return;
        const names = list.map(e => e.name + (e.global ? '（全局）' : '')).join('、');
        if (window.confirm('将更新到当前分支的最新提交：' + names + '。完成后由你决定何时刷新。')) {
            void run(list, 'update');
        }
    }

    function ignore(entry) {
        if (!window.confirm('忽略「' + entry.name + '」当前的远端提交？下一次提交会再提醒。酒馆读取分支可能下载完整仓库历史并跟踪所有远端分支。')) return;
        void run([entry], 'ignore');
    }

    function restore(entry) {
        ignored.delete(entry.key);
        persist();
        void run([entry], 'check');
    }

    function setExpanded(open) {
        body.hidden = !open;
        for (const id of ['updates_arrow', 'updates_toggle']) {
            find(id).setAttribute('aria-expanded', String(open));
        }
        find('updates_arrow').querySelector('i').className =
            'fa-solid fa-circle-chevron-' + (open ? 'up' : 'down');
        if (open && !selected().length) picker.open = true;
        if (open && picker.open) void loadChoices();
    }

    function due() {
        const now = Date.now();
        return selected().filter(e => !e.checked || now - e.checked >= INTERVAL);
    }

    function autoCheck() {
        if (!root.isConnected || !enabled.checked || busy || document.hidden) return;
        const list = due();
        if (list.length) void run(list, 'check', true);
        else schedule();
    }

    function schedule() {
        clearTimeout(timer);
        const list = selected();
        if (!root.isConnected || !enabled.checked || !list.length || document.hidden) return;
        const next = Math.max(firstAutoAt, Math.min(...list.map(e => e.checked + INTERVAL)));
        timer = setTimeout(autoCheck, Math.max(1200, next - Date.now()));
    }

    function queueNewChecks() {
        clearTimeout(candidateTimer);
        candidateTimer = setTimeout(autoCheck, 1000);
    }

    find('updates_badge').addEventListener('click', event => {
        event.stopPropagation();
        expandDrawer();
        setExpanded(true);
        body.scrollIntoView({ block: 'nearest' });
    });
    for (const id of ['updates_arrow', 'updates_toggle']) {
        find(id).addEventListener('click', () => setExpanded(body.hidden));
    }
    enabled.addEventListener('change', () => {
        persist();
        if (!enabled.checked) {
            clearTimeout(timer);
            clearTimeout(candidateTimer);
            checkController?.abort();
        } else {
            queueNewChecks();
        }
        showChoices();
        render();
    });
    search.addEventListener('input', showChoices);
    picker.addEventListener('toggle', () => void loadChoices());
    check.addEventListener('click', () => void run(selected(), 'check'));
    install.addEventListener('click', () => update(available()));
    function refresh() {
        if (!busy && pendingReload && window.confirm('确认已保存当前输入、生成已结束？将刷新整个酒馆页面。')) {
            window.location.reload();
        }
    }
    reload.addEventListener('click', refresh);
    find('removed_reload').addEventListener('click', refresh);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && enabled.checked && root.isConnected) schedule();
    });
    showChoices();
    render();
    schedule();

    // Serialize directory removal with every Git operation, including background checks.
    return {
        refresh,
        async withRemoval(task) {
            if (busy) return false;
            busy = true;
            enabled.disabled = true;
            progress = '正在卸载拓展…';
            clearTimeout(timer);
            clearTimeout(candidateTimer);
            const removed = new Set();
            try {
                render();
                showChoices();
                await task(key => removed.add(key));
            } finally {
                busy = false;
                enabled.disabled = false;
                progress = '';
                if (removed.size) {
                    pendingReload = true;
                    for (const key of removed) {
                        const i = entries.findIndex(e => e.key === key);
                        if (i >= 0) entries.splice(i, 1);
                        watched.delete(key);
                        ignored.delete(key);
                    }
                    persist();
                }
                showChoices();
                render();
                schedule();
            }
            return true;
        },
    };
}
