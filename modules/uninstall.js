// Only directory names from the installed inventory can become delete targets.
// Never infer a directory from a drawer title, a search query or a display name.
function candidate(id, type, selfFolder) {
    if (!selfFolder || !['local', 'global'].includes(type) || typeof id !== 'string') return null;
    const folder = /^third-party\/([^/\\:*?"<>|\x00-\x1f\x7f-\x9f]+)$/u.exec(id)?.[1];
    // Require an exact round trip through the server's filename sanitizer.
    if (!folder || folder.trim() !== folder || /^[.]|[.]$/.test(folder) ||
        /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(folder) ||
        /[\u202a-\u202e\u2066-\u2069]/.test(folder) ||
        new TextEncoder().encode(folder).length > 255) return null;
    if ([selfFolder.toLowerCase(), 'tavern-toolbox'].includes(folder.toLowerCase())) return null;
    return { id, type, folder, key: type + ':' + folder, global: type === 'global' };
}

async function request(path, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.method ? 60000 : 10000);
    try {
        const response = await fetch(path, {
            cache: 'no-store', redirect: 'error', ...options, signal: controller.signal,
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return options.method ? await response.text() : await response.json();
    } finally {
        clearTimeout(timeout);
    }
}

async function describe(entry) {
    const data = await request('/scripts/extensions/third-party/' +
        encodeURIComponent(entry.folder) + '/manifest.json');
    if (!data || typeof data.display_name !== 'string' || !data.display_name.trim()) {
        throw new Error('invalid manifest');
    }
    const name = data.display_name.trim();
    const version = String(data.version || '');
    const home = String(data.homePage || '');
    const protectedTool = ['十月工具箱', '酒馆工具箱'].includes(name) || /github\.com\/diyigeddz\/tavern-toolbox(?:[./#?]|$)/i.test(home);
    return {
        ...entry, name, version, protectedTool,
        fingerprint: JSON.stringify([name, version, home, data.author, data.js]),
        nativeOnly: Boolean(data.hooks?.delete),
    };
}

async function discover(entry) {
    const list = await request('/api/extensions/discover');
    if (!Array.isArray(list)) throw new Error('invalid inventory');
    return list.filter(x => x.name === entry.id);
}

async function removeOne(entry, isAdmin, getRequestHeaders) {
    let submitted = false;
    try {
        const matches = await discover(entry);
        if (matches.length !== 1 || matches[0].type !== entry.type) return '安装位置有变，已跳过';
        const current = await describe(entry);
        if (current.protectedTool || current.nativeOnly || current.fingerprint !== entry.fingerprint) {
            return '拓展信息有变，已跳过';
        }
        if (entry.global && !isAdmin()) return '全局拓展需要管理员权限';
        const headers = getRequestHeaders();
        submitted = true;
        await request('/api/extensions/delete', {
            method: 'POST', headers,
            body: JSON.stringify({ extensionName: entry.folder, global: entry.global }),
        });
        // Removing a local copy can reveal a previously shadowed global copy.
        const remaining = await discover(entry);
        if (remaining.some(x => x.type === entry.type)) return '仍在清单中，请核对';
        return '';
    } catch (error) {
        if (!submitted) return '无法核对安装信息，已跳过';
        if (error.message === 'HTTP 403') return '权限不足';
        return '结果未确认，请刷新核对';
    }
}

function line(entry, result = '') {
    const row = document.createElement('label');
    const copy = document.createElement('span');
    copy.textContent = entry.name + (entry.version ? ' · ' + entry.version : '');
    const detail = document.createElement('small');
    detail.textContent = (entry.global ? '全局' : '个人') + ' · ' + entry.folder;
    copy.append(detail);
    if (result) {
        const state = document.createElement('small');
        state.textContent = result;
        copy.append(state);
    }
    row.append(copy);
    return row;
}

export function setupUninstall({ root, updates, getRequestHeaders, isAdmin, extensionNames, extensionTypes, selfFolder }) {
    const trigger = root.querySelector('#tt_uninstall');
    const notice = root.querySelector('#tt_removed');
    const removed = new Set();
    const inventory = [...new Set(extensionNames)].map(id =>
        candidate(id, extensionTypes[id], selfFolder)).filter(Boolean);

    trigger.addEventListener('click', () => {
        if (document.getElementById('tt_remove_dialog')) return;
        const dialog = document.createElement('dialog');
        dialog.id = 'tt_remove_dialog';
        dialog.setAttribute('aria-labelledby', 'tt_remove_title');
        dialog.innerHTML = '<strong id="tt_remove_title" tabindex="-1" autofocus>批量卸载</strong>' +
            '<input class="text_pole" type="search" placeholder="搜索名称或文件夹" aria-label="搜索拓展">' +
            '<div class="tt-message" role="status"></div><div class="tt-targets"></div>' +
            '<div class="tt-buttons"><button type="button" class="menu_button">关闭</button>' +
            '<button type="button" class="menu_button" disabled>核对清单</button></div>';
        const title = dialog.querySelector('strong');
        const search = dialog.querySelector('input');
        const status = dialog.querySelector('.tt-message');
        const list = dialog.querySelector('.tt-targets');
        const [back, next] = dialog.querySelectorAll('button');
        const choices = [];
        const picked = new Set();
        let stage = 'pick';
        let skipped = 0;
        let loading = true;
        let reviewTimer;
        let warning = '';
        document.body.append(dialog);
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        dialog.addEventListener('cancel', e => {
            if (stage === 'running') e.preventDefault();
        });
        dialog.showModal();

        function count() {
            next.disabled = !picked.size;
            next.textContent = picked.size ? '核对 ' + picked.size + ' 项' : '核对清单';
            status.textContent = loading ? '正在读取已安装的拓展…' :
                '仅列出第三方拓展。' + (skipped ? skipped + ' 项无法读取，请到原生管理页核对。' : '勾选后可先核对清单。');
        }

        function showChoices(start = 0) {
            if (stage !== 'pick') return;
            if (!start) list.replaceChildren();
            const term = search.value.trim().toLowerCase();
            for (const entry of choices.slice(start)) {
                if (!(entry.name + ' ' + entry.folder).toLowerCase().includes(term)) continue;
                const reason = entry.nativeOnly ? '请用原生管理页卸载' :
                    entry.global && !isAdmin() ? '仅管理员可卸载' : '';
                const row = line(entry, reason);
                const input = document.createElement('input');
                input.type = 'checkbox';
                input.disabled = Boolean(reason);
                input.checked = picked.has(entry);
                input.addEventListener('change', () => {
                    if (input.checked) picked.add(entry);
                    else picked.delete(entry);
                    count();
                });
                row.prepend(input);
                list.append(row);
            }
            if (!list.childElementCount && !loading) list.textContent = '没有匹配的拓展';
            count();
        }

        async function load() {
            const entries = inventory.filter(e => !removed.has(e.key));
            showChoices();
            for (let i = 0; i < entries.length; i += 6) {
                const batch = await Promise.allSettled(entries.slice(i, i + 6).map(describe));
                if (!dialog.open) return;
                const start = choices.length;
                for (const item of batch) {
                    if (item.status === 'rejected') skipped++;
                    else if (!item.value.protectedTool) choices.push(item.value);
                }
                showChoices(start);
            }
            loading = false;
            if (stage === 'pick') {
                if (!list.childElementCount) list.textContent = '没有匹配的拓展';
                count();
            }
        }

        function review() {
            stage = 'review';
            search.hidden = true;
            title.textContent = '确认卸载以下 ' + picked.size + ' 项？';
            warning = '确认后立即删除拓展目录和里面的文件，无法撤销。请先备份。' +
                ([...picked].some(e => e.global) ? '全局拓展会影响所有用户。' : '');
            status.textContent = warning;
            list.replaceChildren(...[...picked].map(e => line(e)));
            list.scrollTop = 0;
            back.textContent = '返回修改';
            next.textContent = '确认卸载';
            next.classList.add('tt-danger');
            title.focus();
            // A double tap on "review" must not approve the deletion.
            next.disabled = true;
            clearTimeout(reviewTimer);
            reviewTimer = setTimeout(() => { if (stage === 'review') next.disabled = false; }, 600);
        }

        async function run() {
            stage = 'running';
            back.disabled = next.disabled = true;
            const before = removed.size;
            try {
                const started = await updates.withRemoval(async record => {
                    let index = 0;
                    for (const entry of picked) {
                        status.textContent = '正在卸载 ' + (++index) + '/' + picked.size + ' · ' + entry.name;
                        const error = await removeOne(entry, isAdmin, getRequestHeaders);
                        if (!error) {
                            removed.add(entry.key);
                            record(entry.key);
                        }
                        list.children[index - 1].replaceWith(line(entry, error || '已卸载'));
                    }
                });
                if (!started) {
                    stage = 'review';
                    status.textContent = '正在检查或更新拓展，请稍后再确认卸载。' + warning;
                    return;
                }
                const done = removed.size - before;
                status.textContent = '已卸载 ' + done + ' 项' +
                    (picked.size > done ? '，另有 ' + (picked.size - done) + ' 项请核对' : '') +
                    (done ? '。已加载的功能可能仍在运行，方便时再刷新。' : '。');
            } catch {
                status.textContent = '操作中断，请刷新后核对安装状态。';
            } finally {
                back.disabled = next.disabled = false;
                if (stage === 'running') {
                    stage = 'result';
                    title.textContent = '卸载结果';
                    back.textContent = removed.size ? '稍后再说' : '关闭';
                    next.classList.remove('tt-danger');
                    next.hidden = !removed.size;
                    next.textContent = '刷新生效';
                    notice.hidden = !removed.size;
                    notice.querySelector('span').textContent = '已卸载 ' + removed.size + ' 项，刷新后移除旧入口';
                    list.scrollTop = 0;
                    title.focus();
                }
            }
        }

        search.addEventListener('input', () => {
            list.scrollTop = 0;
            showChoices();
        });
        back.addEventListener('click', () => {
            if (stage === 'running') return;
            if (stage !== 'review') return dialog.close();
            stage = 'pick';
            title.textContent = '批量卸载';
            back.textContent = '关闭';
            next.classList.remove('tt-danger');
            search.hidden = false;
            showChoices();
        });
        next.addEventListener('click', () => {
            if (next.disabled || !picked.size) return;
            if (stage === 'pick') review();
            else if (stage === 'review') void run();
            else if (stage === 'result') updates.refresh();
        });
        void load();
    });
}
