// Organize the settings page only. Keep original nodes, parents and listeners intact.
const HEADER = '.inline-drawer-header, .inline-drawer-toggle, summary';
const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();
const keys = value => new Set(Array.isArray(value) ? value.filter(x => typeof x === 'string') : []);
const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
};
function button(text, cls, label) {
    const b = el('button', cls, text);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    return b;
}

// Fixed paths only. Extension labels are always assigned as text.
const symbols = {
    grip: '<path stroke-width="3" d="M9 6h.1M15 6h.1M9 12h.1M15 12h.1M9 18h.1M15 18h.1"/>',
    pin: '<path d="M15 3l6 6-3.5 1.5-4 4L13 19l-8-8 4.5-.5 4-4z"/><path d="M9 15l-6 6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    hidden: '<path d="M3 3l18 18M10 5.2a11 11 0 0 1 2-.2c6.5 0 10 7 10 7s-.7 1.5-2.4 3.3M6 6.8C3.4 8.8 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.5M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
};
function symbol(node, key, title) {
    node.title = title;
    node.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + symbols[key] + '</svg>';
    return node;
}

function titleOf(header) {
    const copy = (header.querySelector('b, strong, .inline-drawer-title') || header).cloneNode(true);
    copy.querySelectorAll('button, input, select, svg, i, a.notes-link, .inline-drawer-icon, [aria-hidden="true"], .badge, .menu_button, .tt-update-badge')
        .forEach(n => n.remove());
    return clean(copy.textContent).slice(0, 100);
}

function scanColumns(columns, root) {
    const items = [], wrappers = new Set(), seen = new Map();
    function visit(node, base, split = false) {
        if (node.matches('script,style,link,template,hr,br,input[type=hidden]')) return;
        const locked = node === root || node.contains(root);
        const header = node.matches(HEADER) ? node : node.querySelector(HEADER);
        if (!locked && !header && !node.children.length && !clean(node.textContent)) return;

        // Some built-ins put several independent drawers inside one container.
        // Never descend into an individual drawer's settings.
        const children = [...node.children];
        const drawers = children.filter(c => c.matches('.inline-drawer, details') && c.querySelector(HEADER));
        const id = node.id || base;
        if (!locked && !node.matches('.inline-drawer, details') && drawers.length > 1) {
            wrappers.add(node);
            for (const child of children) visit(child, id, true);
            return;
        }
        if (node.classList.contains('extension_container') && children.length &&
            !node.matches(HEADER) && !locked && !children.some(c => c.matches(HEADER))) {
            const panels = children.filter(c => c.querySelector(HEADER));
            if (panels.length && panels.length === children.length) {
                wrappers.add(node);
                for (const child of panels) visit(child, id, split || panels.length > 1);
                return;
            }
        }
        const label = locked ? '酒馆工具箱' : header ? titleOf(header) :
            node.matches('button, .menu_button, [role="button"]') ? clean(node.textContent).slice(0,80) : '';
        if (!label) return;
        const token = header?.getAttribute('data-i18n') || header?.querySelector('[data-i18n]')?.getAttribute('data-i18n');
        const stable = node.id || header?.id || node.querySelector('.inline-drawer-content[id]')?.id;
        // Versions and numeric badges in otherwise anonymous titles may change on reload.
        const fallback = label.replace(/\s*[（(]\d+[）)]\s*$/, '')
            .replace(/\s+[vV]?\d+\.\d+\.\d+(?:[-+][\w.-]+)?\s*$/, '').trim() || label;
        let key = locked ? 'toolbox' : stable ? 'id:' + stable :
            id && !split ? 'id:' + id : 'name:' + JSON.stringify([base, token || fallback]);
        const number = (seen.get(key) || 0) + 1;
        seen.set(key,number);
        if (number > 1) key += ':' + number;
        items.push({ key, label, node, header: header || node, locked });
    }
    for (const col of columns) {
        for (const node of col.children) visit(node, '');
    }
    return { items, wrappers };
}

function sorted(items, order, pinned, hidden) {
    const rank = new Map(order.map((id,i) => [id,i]));
    const group = id => hidden.has(id) ? 2 : pinned.has(id) ? 0 : 1;
    return [...items].sort((a,b) => group(a.key)-group(b.key) ||
        (rank.get(a.key) ?? order.length) - (rank.get(b.key) ?? order.length));
}

// Preserve positions reserved for temporarily missing extensions.
function moveInOrder(order, visible, key, target, after) {
    const next = [...new Set([...order, ...visible])].filter(id => id !== key);
    const i = next.indexOf(target);
    if (i < 0 || key === target) return order;
    next.splice(i + Number(after), 0, key);
    return next;
}

export function createPageLayout({ root, settings, saveSettings }) {
    const find = id => root.querySelector('#tt_layout_' + id);
    const body = find('body'), list = find('list'), search = find('search');
    const count = find('count'), reset = find('reset'), enabled = find('enabled');
    const toggle = find('toggle'), arrow = find('arrow'), hint = find('hint');
    const columns = ['extensions_settings','extensions_settings2'].map(id => document.getElementById(id)).filter(Boolean);
    const host = columns[0]?.parentElement;
    let items = [], wrappers = new Set(), expanded = false, peek = false;
    let order = [...keys(settings.order)], pinned = keys(settings.pinned), hidden = keys(settings.hidden);
    let timer, drag, moveKey, deferred = false;
    const normalHint = hint.textContent;
    const help = find('help');
    let showHelp = false;
    help.addEventListener('click', () => {
        showHelp = !showHelp;
        help.setAttribute('aria-expanded', String(showHelp));
        hint.hidden = !showHelp;
    });
    enabled.checked = settings.enabled !== false;
    hidden.delete('toolbox');
    for (const key of hidden) pinned.delete(key);

    const footer = button('', 'tt-layout-footer inline-drawer-toggle inline-drawer-header', '展开或收起已隐藏的拓展');
    footer.id = 'tt_layout_footer';
    footer.hidden = true;
    const caption = el('b'), icon = el('i');
    icon.setAttribute('aria-hidden','true');
    footer.append(caption,icon);

    function persist() {
        Object.assign(settings, { enabled:enabled.checked, order, hidden:[...hidden], pinned:[...pinned] });
        saveSettings();
    }

    function clearLayout() {
        for (const {node} of items) {
            node.classList.remove('tt-layout-entry','tt-layout-folded','tt-layout-contents');
            node.style.removeProperty('--tt-entry-order');
        }
        for (const n of wrappers) n.classList.remove('tt-layout-contents');
        host?.classList.remove('tt-arranged');
        footer.hidden = true;
    }

    function apply() {
        const arranged = sorted(items, order, pinned, hidden);
        const total = arranged.filter(r => hidden.has(r.key) && !r.locked).length;
        const ranked = new Set(order);
        const active = enabled.checked && !!(total || arranged.some(r => pinned.has(r.key) || ranked.has(r.key)));
        if (!active) {
            clearLayout();
            peek = false;
            return;
        }
        host.classList.add('tt-arranged');
        for (const n of wrappers) n.classList.add('tt-layout-contents');
        if (!total) peek = false;
        for (const [i,r] of arranged.entries()) {
            const folded = hidden.has(r.key) && !r.locked;
            r.node.classList.add('tt-layout-entry');
            r.node.classList.toggle('tt-layout-folded',folded && !peek);
            r.node.style.setProperty('--tt-entry-order', String((folded ? 200000 : 1) + i));
        }
        footer.hidden = !total;
        footer.setAttribute('aria-expanded', String(peek));
        caption.textContent = '已隐藏的拓展（' + total + '）';
        icon.className = 'inline-drawer-icon fa-solid fa-circle-chevron-' + (peek ? 'up up' : 'down down');
    }

    function matches(r) {
        const text = (r.label + ' ' + r.key + ' ' + r.node.id).toLowerCase();
        return search.value.trim().toLowerCase().split(/\s+/).every(t => text.includes(t));
    }
    function group(id) {
        return hidden.has(id) ? 'hidden' : pinned.has(id) ? 'pinned' : 'normal';
    }
    function showList() {
        if (!expanded) return;
        const y = list.scrollTop;
        const all = sorted(items,order,pinned,hidden);
        const visible = all.filter(matches);
        const total = all.filter(r => hidden.has(r.key)).length;
        count.textContent = enabled.checked ?
            (search.value.trim() ? '找到 ' + visible.length + ' 项' : '共 ' + all.length + ' 项 · 隐藏 ' + total) :
            '已暂停，保留整理设置';
        hint.textContent = !enabled.checked ? '打开开关即可继续整理。' :
            search.value.trim() ? '点名称可跳到原设置，清空搜索后可排序。' : normalHint;
        reset.disabled = !(pinned.size || hidden.size || order.length);
        const frag = document.createDocumentFragment();
        let last;
        for (const r of visible) {
            const {key,label} = r;
            const kind = group(key);
            if (kind !== last) {
                const title = {pinned:'已置顶',normal:'常规',hidden:'已隐藏'}[kind];
                if (last || kind !== 'normal') frag.append(el('small','tt-layout-section',title));
                last = kind;
            }
            const row = el('div','tt-layout-row');
            row.dataset.key = key;
            row.dataset.group = kind;
            const grip = symbol(button('','tt-grip','移动 ' + label), 'grip', '长按拖动，轻点调整顺序');
            grip.disabled = !enabled.checked || !!search.value.trim();
            grip.setAttribute('aria-expanded',String(moveKey === key));
            grip.addEventListener('pointerdown', event => startDrag(event,row,grip));
            grip.addEventListener('keydown', event => {
                if (!['ArrowUp','ArrowDown'].includes(event.key)) return;
                event.preventDefault();
                step(key,event.key === 'ArrowDown' ? 1 : -1);
            });
            grip.addEventListener('click', () => {
                if (drag) return;
                moveKey = moveKey === key ? null : key;
                showList();
                focusGrip(key);
            });
            const name = button(label,'tt-layout-label','定位 ' + label);
            name.addEventListener('click', () => {
                if (!r.node.isConnected) return refresh();
                if (enabled.checked && hidden.has(key)) { peek = true; apply(); }
                r.header.scrollIntoView({block:'center',behavior:'instant'});
                r.header.classList.add('tt-layout-found');
                setTimeout(()=>r.header.classList.remove('tt-layout-found'),1400);
            });
            row.append(grip,name);
            const pin = symbol(button('', 'tt-layout-choice tt-pin', '置顶 ' + label),
                'pin', pinned.has(key) ? '取消置顶' : '置顶');
            pin.disabled = !enabled.checked;
            pin.setAttribute('aria-pressed',String(pinned.has(key)));
            pin.addEventListener('click', () => {
                if (pinned.has(key)) pinned.delete(key);
                else { hidden.delete(key); pinned.add(key); }
                update();
            });
            row.append(pin);
            if (r.locked) {
                const lock = symbol(el('span', 'tt-layout-lock'), 'lock', '工具箱始终可见');
                lock.setAttribute('role', 'img');
                lock.setAttribute('aria-label', lock.title);
                row.append(lock);
            } else {
                const hide = symbol(button('', 'tt-layout-choice tt-visibility',
                    (hidden.has(key) ? '恢复显示 ' : '隐藏 ') + label),
                    hidden.has(key) ? 'hidden' : 'eye', hidden.has(key) ? '恢复显示' : '隐藏');
                hide.dataset.hidden = String(hidden.has(key));
                hide.disabled = !enabled.checked;
                hide.addEventListener('click', () => {
                    if (hidden.has(key)) hidden.delete(key);
                    else { pinned.delete(key); hidden.add(key); peek = false; }
                    update();
                });
                row.append(hide);
            }
            if (moveKey === key && !grip.disabled) {
                const buttons = el('div','tt-layout-steps');
                const same = all.filter(v=>group(v.key)===kind);
                for (const delta of [-1,1]) {
                    const b = button(delta<0?'↑ 上移':'↓ 下移','tt-layout-choice',(delta<0?'上移 ':'下移 ') + label);
                    b.disabled = !same[same.indexOf(r)+delta];
                    b.addEventListener('click',()=>step(key,delta));
                    buttons.append(b);
                }
                row.append(buttons);
            }
            frag.append(row);
        }
        if (!visible.length) frag.append(el('div','notes','没有匹配的拓展设置'));
        list.replaceChildren(frag);
        list.scrollTop = y;
    }

    function focusGrip(key) {
        const row = [...list.children].find(n=>n.dataset.key===key);
        row?.querySelector('.tt-grip')?.focus({preventScroll:true});
        if (row) {
            const area = list.getBoundingClientRect(), box = row.getBoundingClientRect();
            if (box.bottom>area.bottom) list.scrollTop += box.bottom-area.bottom;
            else if (box.top<area.top) list.scrollTop += box.top-area.top;
        }
    }
    function update(keepMove = false) {
        if (!keepMove) moveKey = null;
        const y = toggle.getBoundingClientRect().top;
        apply();
        showList();
        const scroll = root.closest('#rm_extensions_block');
        if (scroll && expanded) scroll.scrollTop += toggle.getBoundingClientRect().top - y;
        persist();
    }
    function move(key,target,after) {
        if (key===target || group(key)!==group(target) || !enabled.checked || search.value.trim()) return;
        order = moveInOrder(order,items.map(r=>r.key),key,target,after);
        update(true);
        focusGrip(key);
    }
    function step(key,delta) {
        const peers = sorted(items,order,pinned,hidden).filter(r=>group(r.key)===group(key));
        const target = peers[peers.findIndex(r=>r.key===key)+delta];
        if (target) move(key,target.key,delta>0);
    }

    // Only the handle captures touches. The rest of the row scrolls normally.
    function startDrag(event,row,grip) {
        if (drag || grip.disabled || event.button !== 0 || event.isPrimary === false) return;
        const id = event.pointerId;
        const d = drag = {row, grip, id, y:event.clientY, active:false};
        const startY = d.y;
        const marker = () => {
            const rows = [...list.children].filter(n => n.dataset.group === row.dataset.group);
            const next = rows.find(n => {
                const r = n.getBoundingClientRect();
                return d.y < r.top + r.height / 2;
            });
            const target = next || rows.at(-1);
            if (!target) return;
            d.target?.classList.remove('tt-before','tt-after');
            d.target = target;
            d.after = !next;
            if (target !== row) target.classList.add(d.after ? 'tt-after' : 'tt-before');
        };
        const tick = () => {
            if (drag!==d || !d.active) return;
            const area = list.getBoundingClientRect();
            const delta = d.y < area.top+24 ? -7 : d.y > area.bottom-24 ? 7 : 0;
            if (delta) { list.scrollTop += delta; marker(); }
            d.frame = requestAnimationFrame(tick);
        };
        const activate = () => {
            if (drag !== d || !grip.isConnected) return;
            d.active = true;
            row.classList.add('tt-moving');
            hint.hidden = false;
            hint.textContent = '松手放到标线位置，在同组内排序。';
            tick();
        };
        const track = e => {
            if (e.pointerId !== id) return;
            d.y = e.clientY;
            if (!d.active && e.pointerType==='mouse' && Math.abs(d.y-startY)>5) activate();
            if (d.active) marker();
        };
        const finish = e => {
            if (e && e.pointerId!==id) return;
            if (drag!==d) return;
            clearTimeout(d.timer);
            cancelAnimationFrame(d.frame);
            grip.removeEventListener('pointermove',track);
            for (const type of ['pointerup','pointercancel','lostpointercapture']) grip.removeEventListener(type,finish);
            row.classList.remove('tt-moving');
            d.target?.classList.remove('tt-before','tt-after');
            hint.textContent = normalHint;
            hint.hidden = !showHelp;
            drag = null;
            if (d.active) {
                // Suppress only the synthetic click following this specific drag.
                const suppress = ev => ev.stopImmediatePropagation();
                grip.addEventListener('click',suppress,{capture:true,once:true});
                setTimeout(()=>grip.removeEventListener('click',suppress,true),350);
                if (e?.type==='pointerup' && d.target) move(row.dataset.key,d.target.dataset.key,d.after);
            }
            if (deferred) { deferred=false; refresh(); }
        };
        d.cancel = () => finish();
        try { grip.setPointerCapture(id); } catch { drag = null; return; }
        d.timer = setTimeout(activate,320);
        grip.addEventListener('pointermove',track);
        for (const type of ['pointerup','pointercancel','lostpointercapture']) grip.addEventListener(type,finish);
    }

    function refresh() {
        if (drag) { deferred = true; return; }
        const next = scanColumns(columns,root);
        const same = items.length===next.items.length && items.every((r,i)=>{
            const n=next.items[i];
            return r.node===n.node && r.header===n.header && r.label===n.label && r.key===n.key;
        }) && wrappers.size===next.wrappers.size && [...wrappers].every(n=>next.wrappers.has(n));
        if (!same) {
            clearLayout();
            items = next.items;
            wrappers = next.wrappers;
            apply();
            showList();
        }
    }
    function expand(open) {
        expanded = open;
        body.hidden = !open;
        for (const control of [toggle,arrow]) control.setAttribute('aria-expanded',String(open));
        arrow.querySelector('i').className = 'fa-solid fa-circle-chevron-' + (open?'up':'down');
        if (open) { refresh(); showList(); }
        else { drag?.cancel(); search.value = ''; moveKey = null; }
    }
    function cleanup() {
        observer.disconnect();
        clearTimeout(timer);
        drag?.cancel();
        clearLayout();
        footer.remove();
    }
    const observer = new MutationObserver(records => {
        if (!root.isConnected) return cleanup();
        if (!records.some(r=>!root.contains(r.target) &&
            (!r.target.closest?.('.inline-drawer-content') || r.target.closest?.(HEADER)))) return;
        clearTimeout(timer);
        timer = setTimeout(refresh,120);
    });

    if (!host || !host.classList.contains('extensions_block') || columns.some(col=>col.parentElement!==host)) {
        enabled.disabled = true;
        hint.textContent = '当前主题的拓展布局无法识别，已保留原布局。';
        search.parentElement.hidden = search.hidden = reset.hidden = list.hidden = true;
        count.parentElement.hidden = help.hidden = true;
        hint.hidden = false;
        for (const b of [toggle, arrow]) b.addEventListener('click', () => {
            body.hidden = !body.hidden;
            for (const control of [toggle, arrow]) control.setAttribute('aria-expanded', String(!body.hidden));
        });
        return {collapse:()=>{ if (!body.hidden) toggle.click(); }};
    }
    columns.at(-1).after(footer);
    footer.addEventListener('click', event => {
        event.stopImmediatePropagation();
        peek = !peek;
        apply();
    });
    for (const b of [toggle,arrow]) b.addEventListener('click',()=>expand(!expanded));
    enabled.addEventListener('change',()=>{drag?.cancel(); peek = false; update();});
    reset.addEventListener('click',()=>{
        drag?.cancel();
        pinned.clear(); hidden.clear(); order=[]; peek=false; search.value='';
        update();
        list.scrollTop=0;
    });
    search.addEventListener('input',()=>{drag?.cancel(); moveKey=null; showList(); list.scrollTop=0;});
    list.addEventListener('contextmenu',event=>{if(event.target.closest('.tt-grip')) event.preventDefault();});
    refresh();
    for (const col of columns) observer.observe(col,{childList:true,subtree:true});
    return { collapse:()=>expand(false), cleanup };
}
