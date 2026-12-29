/* ============================================================
   LIMUD – OBSAH UČEBNICE (digitální průvodce)
   U učebnice si vytvoříš obsah: kapitoly (sbalené nadpisy) a pod nimi
   body (části gramatiky) s čísly stran fyzické učebnice.
   Data: textbook.contents = { chapters: [{ id, title, page, items: [{ id, text, page }] }] }
   Používá globály z app.js: allTextbooks, saveTextbooks, showView, showToast,
   escapeHtml, openTextbookDetail, currentTextbook.
   ============================================================ */
(function () {
    'use strict';

    const C = {
        tb: null,
        edit: false,
        query: '',
        open: new Set()
    };

    const ICON_LIST = '<svg class="icon" viewBox="0 0 24 24"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></svg>';
    const ICON_CHEVRON = '<svg class="icon ct-chevron" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>';
    const ICON_UP = '<svg class="icon" viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></svg>';
    const ICON_DOWN = '<svg class="icon" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
    const ICON_X = '<svg class="icon" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
    const ICON_TRASH = '<svg class="icon" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';
    const ICON_BACK = '<svg class="icon" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>';

    const esc = (v) => escapeHtml(String(v == null ? '' : v));

    function uid() {
        return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    }

    function plural(n, one, few, many) {
        if (n === 1) return one;
        if (n >= 2 && n <= 4) return few;
        return many;
    }

    function formatPage(page) {
        const p = String(page == null ? '' : page).trim();
        if (!p) return '';
        return /^\d/.test(p) ? 's. ' + p : p;
    }

    function root() {
        return document.getElementById('contents-root');
    }

    function contentsOf(tb) {
        if (!tb) return null;
        if (!tb.contents || !Array.isArray(tb.contents.chapters)) return null;
        return tb.contents;
    }

    function save() {
        if (!C.tb) return;
        if (C.tb.contents) C.tb.contents.updatedAt = Date.now();
        saveTextbooks(allTextbooks);
    }

    function norm(text) {
        return typeof normalizeForSearch === 'function'
            ? normalizeForSearch(text)
            : String(text || '').toLowerCase();
    }

    // ───────── karta v učebnici (žlutá, vždy nahoře) ─────────
    function stats(tb) {
        const contents = contentsOf(tb);
        const chapters = contents ? contents.chapters : [];
        const items = chapters.reduce((sum, ch) => sum + (ch.items ? ch.items.length : 0), 0);
        return { chapters: chapters.length, items };
    }

    function createCard(tb) {
        const st = stats(tb);
        const meta = st.chapters === 0
            ? 'Zatím prázdný – klepni a doplň'
            : `${st.chapters} ${plural(st.chapters, 'kapitola', 'kapitoly', 'kapitol')} • ${st.items} ${plural(st.items, 'bod', 'body', 'bodů')}`;

        const card = document.createElement('div');
        card.className = 'set-card contents-card';
        card.innerHTML = `
            <div class="set-card-left">
                <div class="contents-icon-box">${ICON_LIST}</div>
                <div class="set-card-info">
                    <h3>Obsah učebnice</h3>
                    <div class="set-card-meta"><span>${esc(meta)}</span></div>
                </div>
            </div>
            <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>`;
        card.addEventListener('click', () => open(tb, false));
        return card;
    }

    function hasContents(tb) {
        return !!contentsOf(tb);
    }

    function refreshMenu(tb) {
        const label = document.getElementById('textbook-contents-label');
        if (label) label.textContent = hasContents(tb) ? 'Upravit obsah' : 'Vytvořit obsah';
    }

    // ───────── otevření ─────────
    function open(tb, editMode) {
        if (!tb) return;
        C.tb = tb;
        C.onBack = null;
        C.grammar = false;
        C.edit = !!editMode;
        C.query = '';
        C.open = new Set();
        showView('view-contents');
        render();
    }

    function createOrEdit(tb) {
        if (!tb) return;
        if (!hasContents(tb)) {
            tb.contents = { chapters: [], updatedAt: Date.now() };
            saveTextbooks(allTextbooks);
        }
        open(tb, true);
    }

    // ───────── vykreslení ─────────
    function pageBadge(page) {
        const label = formatPage(page);
        return label ? `<span class="ct-page">${esc(label)}</span>` : '';
    }

    // gramatika = text označený *hvězdičkami*
    const GRAMMAR = /\*([^*]+)\*/g;
    const isGrammar = text => /\*[^*]+\*/.test(text || '');
    const plain = text => String(text || '').replace(GRAMMAR, '$1');
    const markup = text => esc(text).replace(GRAMMAR, '<span class="ct-gram">$1</span>');

    function chapterMatches(ch, q) {
        if (!q) return true;
        if (norm(plain(ch.title)).includes(q)) return true;
        return (ch.items || []).some(it => norm(plain(it.text)).includes(q));
    }

    function renderRead(contents) {
        const q = norm(C.query).trim();
        const chapters = contents.chapters.filter(ch => chapterMatches(ch, q)
            && (!C.grammar || isGrammar(ch.title) || (ch.items || []).some(it => isGrammar(it.text))));

        if (!contents.chapters.length) {
            return '<div class="empty-state">Obsah je zatím prázdný. Klepni na Upravit a přidej kapitoly nebo je importuj.</div>';
        }
        if (!chapters.length) {
            return '<div class="empty-state">V obsahu nic nenalezeno.</div>';
        }

        return chapters.map(ch => {
            const isOpen = q || C.grammar ? true : C.open.has(ch.id);
            const items = (ch.items || []).filter(it => (!q || norm(plain(ch.title)).includes(q) || norm(plain(it.text)).includes(q))
                && (!C.grammar || isGrammar(it.text)));
            const body = items.length
                ? `<ul class="ct-items">${items.map(it => `
                        <li class="ct-item">
                            <span class="ct-dot"></span>
                            <span class="ct-item-text">${markup(it.text)}</span>
                            ${pageBadge(it.page)}
                        </li>`).join('')}</ul>`
                : '<div class="ct-no-items">Tato kapitola zatím nemá žádné body.</div>';
            return `
                <div class="ct-chapter ${isOpen ? 'is-open' : ''}">
                    <button type="button" class="ct-chapter-head" data-act="toggle" data-ch="${esc(ch.id)}">
                        ${ICON_CHEVRON}
                        <span class="ct-chapter-title">${markup(ch.title)}</span>
                        ${pageBadge(ch.page)}
                    </button>
                    <div class="ct-chapter-body">${body}</div>
                </div>`;
        }).join('');
    }

    function renderEdit(contents) {
        const chapters = contents.chapters.map((ch, ci) => `
            <div class="ct-chapter ct-edit-card" data-ch="${esc(ch.id)}">
                <div class="ct-edit-row">
                    <input type="text" class="ct-input ct-in-title" data-ch="${esc(ch.id)}" data-field="title"
                        placeholder="Kapitola / lekce" value="${esc(ch.title)}">
                    <input type="text" class="ct-input ct-in-page" data-ch="${esc(ch.id)}" data-field="page"
                        placeholder="Str." value="${esc(ch.page)}" inputmode="numeric">
                </div>
                <div class="ct-tools">
                    <button type="button" class="ct-tool" data-act="ch-up" data-ch="${esc(ch.id)}" ${ci === 0 ? 'disabled' : ''} aria-label="Posunout nahoru">${ICON_UP}</button>
                    <button type="button" class="ct-tool" data-act="ch-down" data-ch="${esc(ch.id)}" ${ci === contents.chapters.length - 1 ? 'disabled' : ''} aria-label="Posunout dolů">${ICON_DOWN}</button>
                    <button type="button" class="ct-tool is-danger" data-act="ch-del" data-ch="${esc(ch.id)}" aria-label="Smazat kapitolu">${ICON_TRASH}</button>
                </div>
                <div class="ct-edit-items">
                    ${(ch.items || []).map((it, ii) => `
                        <div class="ct-edit-item">
                            <span class="ct-dot"></span>
                            <input type="text" class="ct-input ct-in-text" data-ch="${esc(ch.id)}" data-it="${esc(it.id)}" data-field="text"
                                placeholder="Bod (část gramatiky)" value="${esc(it.text)}">
                            <input type="text" class="ct-input ct-in-page" data-ch="${esc(ch.id)}" data-it="${esc(it.id)}" data-field="page"
                                placeholder="Str." value="${esc(it.page)}" inputmode="numeric">
                            <div class="ct-tools ct-tools-inline">
                                <button type="button" class="ct-tool" data-act="it-up" data-ch="${esc(ch.id)}" data-it="${esc(it.id)}" ${ii === 0 ? 'disabled' : ''} aria-label="Nahoru">${ICON_UP}</button>
                                <button type="button" class="ct-tool" data-act="it-down" data-ch="${esc(ch.id)}" data-it="${esc(it.id)}" ${ii === ch.items.length - 1 ? 'disabled' : ''} aria-label="Dolů">${ICON_DOWN}</button>
                                <button type="button" class="ct-tool is-danger" data-act="it-del" data-ch="${esc(ch.id)}" data-it="${esc(it.id)}" aria-label="Smazat bod">${ICON_X}</button>
                            </div>
                        </div>`).join('')}
                </div>
                <button type="button" class="ct-add-item" data-act="add-item" data-ch="${esc(ch.id)}">+ Přidat bod</button>
            </div>`).join('');

        return `
            ${chapters || '<div class="empty-state">Zatím žádné kapitoly. Přidej je ručně, nebo naimportuj celý obsah najednou.</div>'}
            <div class="ct-edit-actions">
                <button type="button" class="ct-action is-primary" data-act="add-chapter">+ Přidat kapitolu</button>
                <button type="button" class="ct-action" data-act="import">Importovat obsah</button>
                <button type="button" class="ct-action is-danger" data-act="delete-contents">Smazat celý obsah</button>
            </div>`;
    }

    function render() {
        const contents = contentsOf(C.tb);
        if (!contents) {
            openTextbookDetail(C.tb.id);
            return;
        }

        const allOpen = contents.chapters.length > 0 && contents.chapters.every(ch => C.open.has(ch.id));

        root().innerHTML = `
            <div class="ct-topbar">
                <button type="button" class="detail-back-link" data-act="back">
                    ${ICON_BACK}<span>${C.onBack ? 'Zpět do kurzu' : C.edit ? 'Zpět na obsah' : 'Zpět do učebnice'}</span>
                </button>
                <button type="button" ${C.onBack ? 'hidden' : ''} class="ct-edit-toggle ${C.edit ? 'is-done' : ''}" data-act="toggle-edit">${C.edit ? 'Hotovo' : 'Upravit'}</button>
            </div>
            <div class="ct-heading">
                <div class="contents-icon-box ct-heading-icon">${ICON_LIST}</div>
                <div>
                    <h1 class="ct-title">Obsah</h1>
                    <p class="ct-sub" dir="auto">${esc(C.tb.title)}</p>
                </div>
            </div>
            ${C.edit ? '' : `
            <div class="ct-search-row">
                <input type="search" id="ct-search" class="ct-search" placeholder="Hledat" value="${esc(C.query)}" autocomplete="off">
                <button type="button" class="ct-expand ct-grammar ${C.grammar ? 'is-active' : ''}" data-act="grammar" aria-pressed="${!!C.grammar}">Gramatika</button>
                ${contents.chapters.length ? `<button type="button" class="ct-expand" data-act="expand-all">${allOpen ? 'Sbalit vše' : 'Rozbalit vše'}</button>` : ''}
            </div>`}
            <div class="ct-list" id="ct-list">${C.edit ? renderEdit(contents) : renderRead(contents)}</div>`;
    }

    // ───────── úpravy dat ─────────
    function findChapter(id) {
        return contentsOf(C.tb).chapters.find(ch => ch.id === id);
    }

    function move(list, index, delta) {
        const target = index + delta;
        if (target < 0 || target >= list.length) return;
        const [item] = list.splice(index, 1);
        list.splice(target, 0, item);
    }

    function onInput(e) {
        const el = e.target;
        if (el.id === 'ct-search') {
            C.query = el.value;
            const contents = contentsOf(C.tb);
            document.getElementById('ct-list').innerHTML = renderRead(contents);
            return;
        }
        if (!el.dataset || !el.dataset.field) return;
        const ch = findChapter(el.dataset.ch);
        if (!ch) return;
        if (el.dataset.it) {
            const it = ch.items.find(x => x.id === el.dataset.it);
            if (it) it[el.dataset.field] = el.value;
        } else {
            ch[el.dataset.field] = el.value;
        }
    }

    function onChange(e) {
        if (e.target && e.target.dataset && e.target.dataset.field) save();
    }

    function addItemRow(chId) {
        const ch = findChapter(chId);
        if (!ch) return;
        const it = { id: uid(), text: '', page: '' };
        ch.items.push(it);
        save();
        render();
        const input = root().querySelector(`input[data-it="${it.id}"][data-field="text"]`);
        if (input) input.focus();
    }

    function addChapterRow() {
        const contents = contentsOf(C.tb);
        const ch = { id: uid(), title: '', page: '', items: [] };
        contents.chapters.push(ch);
        save();
        render();
        const input = root().querySelector(`input[data-ch="${ch.id}"][data-field="title"]`);
        if (input) input.focus();
    }

    function onClick(e) {
        const btn = e.target.closest('[data-act]');
        if (!btn || !root().contains(btn)) return;
        const act = btn.dataset.act;
        const contents = contentsOf(C.tb);

        switch (act) {
            case 'back':
                if (C.onBack) { C.onBack(); break; }
                if (C.edit) {
                    C.edit = false;
                    save();
                    render();
                } else {
                    openTextbookDetail(C.tb.id);
                }
                break;
            case 'toggle-edit':
                C.edit = !C.edit;
                if (!C.edit) save();
                render();
                break;
            case 'grammar':
                C.grammar = !C.grammar;
                render();
                break;
            case 'toggle': {
                const id = btn.dataset.ch;
                if (C.open.has(id)) C.open.delete(id); else C.open.add(id);
                btn.closest('.ct-chapter').classList.toggle('is-open', C.open.has(id));
                break;
            }
            case 'expand-all': {
                const allOpen = contents.chapters.every(ch => C.open.has(ch.id));
                C.open = allOpen ? new Set() : new Set(contents.chapters.map(ch => ch.id));
                render();
                break;
            }
            case 'add-chapter': addChapterRow(); break;
            case 'add-item': addItemRow(btn.dataset.ch); break;
            case 'ch-up':
            case 'ch-down': {
                const idx = contents.chapters.findIndex(ch => ch.id === btn.dataset.ch);
                move(contents.chapters, idx, act === 'ch-up' ? -1 : 1);
                save();
                render();
                break;
            }
            case 'ch-del': {
                const ch = findChapter(btn.dataset.ch);
                if (!ch) break;
                const hasData = ch.title || (ch.items && ch.items.length);
                if (hasData && !window.confirm('Smazat kapitolu „' + (ch.title || 'bez názvu') + '“ i s jejími body?')) break;
                contents.chapters = contents.chapters.filter(x => x.id !== ch.id);
                save();
                render();
                break;
            }
            case 'it-up':
            case 'it-down': {
                const ch = findChapter(btn.dataset.ch);
                if (!ch) break;
                const idx = ch.items.findIndex(x => x.id === btn.dataset.it);
                move(ch.items, idx, act === 'it-up' ? -1 : 1);
                save();
                render();
                break;
            }
            case 'it-del': {
                const ch = findChapter(btn.dataset.ch);
                if (!ch) break;
                ch.items = ch.items.filter(x => x.id !== btn.dataset.it);
                save();
                render();
                break;
            }
            case 'import': openImport(); break;
            case 'delete-contents':
                if (window.confirm('Opravdu smazat celý obsah této učebnice? Sady zůstanou zachované.')) {
                    delete C.tb.contents;
                    saveTextbooks(allTextbooks);
                    showToast('Obsah smazán.');
                    openTextbookDetail(C.tb.id);
                }
                break;
            default: break;
        }
    }

    // ───────── import ─────────
    function cleanPage(raw) {
        return String(raw == null ? '' : raw)
            .replace(/^\s*(?:s\.|str\.|str|p\.|pp\.|strana|stránka|page)\s*/i, '')
            .replace(/\s*[–—-]\s*/g, '–')
            .trim();
    }

    function splitPage(body) {
        let text = body.trim();
        let page = '';

        const bar = text.lastIndexOf('|');
        if (bar >= 0) {
            page = cleanPage(text.slice(bar + 1));
            text = text.slice(0, bar).trim();
        } else {
            const m = text.match(/[\s,;–—-]*[(\[]?\s*(?:s\.|str\.|str|p\.|pp\.|strana|stránka|page)\s*(\d+(?:\s*[–—-]\s*\d+)?)\s*[)\]]?\s*$/i);
            if (m && m.index > 0) {
                page = cleanPage(m[1]);
                text = text.slice(0, m.index).trim();
            } else {
                const m2 = text.match(/(?:\.{2,}|…+|\s{2,}|\t)\s*(\d+(?:\s*[–—-]\s*\d+)?)\s*$/);
                if (m2 && m2.index > 0) {
                    page = cleanPage(m2[1]);
                    text = text.slice(0, m2.index).trim();
                }
            }
        }
        text = text.replace(/[\s.…]+$/, '').trim();
        return { text, page };
    }

    function parseContents(raw) {
        const BULLET = /^\s*[-–—•*·▪●○►]\s+/;
        const chapters = [];
        let cur = null;

        String(raw || '').replace(/\r/g, '').split('\n').forEach(line => {
            if (!line.trim()) return;
            const bulletMatch = line.match(BULLET);
            const indented = /^(\t|\s{2,})/.test(line);
            const isItem = !!bulletMatch || (indented && !!cur);
            const body = bulletMatch ? line.replace(BULLET, '') : line.trim();
            const { text, page } = splitPage(body);
            if (!text) return;

            if (isItem) {
                if (!cur) {
                    cur = { id: uid(), title: 'Obsah', page: '', items: [] };
                    chapters.push(cur);
                }
                cur.items.push({ id: uid(), text, page });
            } else {
                cur = { id: uid(), title: text, page, items: [] };
                chapters.push(cur);
            }
        });
        return chapters;
    }

    const AI_PROMPT = 'Přepiš obsah této učebnice (z fotky nebo textu) do jednoduchého textu v tomto formátu: ' +
        'každá kapitola nebo lekce je na samostatném řádku, pod ní jsou body (části gramatiky) a každý bod začíná pomlčkou. ' +
        'Číslo strany napiš na konec řádku za svislou čáru |. Gramatiku obal hvězdičkami bez mezer, například *slovesa*. Žádné další vysvětlování, jen výsledný text.\\n\\n' +
        'Příklad:\\nLekce 1: Pozdravy | 5\\n- Přítomný čas | 6\\n- Rod podstatných jmen | 8\\nLekce 2: Rodina | 12\\n- Přivlastňovací přípony | 13';

    function closeImport() {
        const el = document.getElementById('ct-import-backdrop');
        if (el) el.remove();
    }

    function openImport() {
        closeImport();
        const backdrop = document.createElement('div');
        backdrop.id = 'ct-import-backdrop';
        backdrop.className = 'ct-modal-backdrop';
        backdrop.innerHTML = `
            <div class="ct-modal" role="dialog" aria-modal="true" aria-label="Importovat obsah">
                <h2 class="ct-modal-title">Importovat obsah</h2>
                <p class="ct-modal-hint">Kapitola je řádek bez pomlčky, body pod ní začínají pomlčkou. Číslo strany napiš za svislou čáru <b>|</b> nebo jako „s. 12“.</p>
                <pre class="ct-example">Lekce 1: Pozdravy | 5
- Přítomný čas | 6
- Rod podstatných jmen | 8
Lekce 2: Rodina | 12
- Přivlastňovací přípony | 13</pre>
                <textarea id="ct-import-text" class="ct-textarea" rows="8" placeholder="Sem vlož obsah…"></textarea>
                <label class="ct-radio"><input type="radio" name="ct-mode" value="append" checked><span>Přidat na konec</span></label>
                <label class="ct-radio"><input type="radio" name="ct-mode" value="replace"><span>Nahradit stávající obsah</span></label>
                <button type="button" class="ct-link" data-imp="prompt">Zkopírovat prompt pro AI (přepis obsahu z fotky)</button>
                <div class="ct-modal-actions">
                    <button type="button" class="ct-action" data-imp="cancel">Zrušit</button>
                    <button type="button" class="ct-action is-primary" data-imp="go">Importovat</button>
                </div>
            </div>`;
        document.body.appendChild(backdrop);
        setTimeout(() => document.getElementById('ct-import-text')?.focus(), 40);

        backdrop.addEventListener('click', async (e) => {
            if (e.target === backdrop) {
                closeImport();
                return;
            }
            const btn = e.target.closest('[data-imp]');
            if (!btn) return;

            if (btn.dataset.imp === 'cancel') {
                closeImport();
            } else if (btn.dataset.imp === 'prompt') {
                try {
                    await navigator.clipboard.writeText(AI_PROMPT.replace(/\\n/g, '\n'));
                    showToast('Prompt zkopírován.');
                } catch (err) {
                    showToast('Kopírování se nepovedlo.');
                }
            } else if (btn.dataset.imp === 'go') {
                const text = document.getElementById('ct-import-text').value;
                const mode = backdrop.querySelector('input[name="ct-mode"]:checked').value;
                const parsed = parseContents(text);
                if (!parsed.length) {
                    showToast('V textu jsem nenašel žádné kapitoly.');
                    return;
                }
                const contents = contentsOf(C.tb);
                contents.chapters = mode === 'replace' ? parsed : contents.chapters.concat(parsed);
                save();
                closeImport();
                render();
                const items = parsed.reduce((s, ch) => s + ch.items.length, 0);
                showToast(`Importováno: ${parsed.length} ${plural(parsed.length, 'kapitola', 'kapitoly', 'kapitol')}, ${items} ${plural(items, 'bod', 'body', 'bodů')}.`);
            }
        });
    }

    function init() {
        const container = root();
        if (!container) return;
        container.addEventListener('click', onClick);
        container.addEventListener('input', onInput);
        container.addEventListener('change', onChange);

        const menuBtn = document.getElementById('btn-textbook-contents');
        if (menuBtn) {
            menuBtn.addEventListener('click', () => {
                if (typeof currentTextbook !== 'undefined' && currentTextbook) createOrEdit(currentTextbook);
            });
        }
    }

    // obsah z oficiálního kurzu: stejný vzhled, jen ke čtení
    function openReadOnly(tb, onBack) {
        open(tb, false);
        C.onBack = onBack;
        render();
    }

    window.LimudContents = {
        openReadOnly,
        createCard,
        hasContents,
        refreshMenu,
        open,
        _internals: { parseContents, splitPage }
    };

    init();
})();