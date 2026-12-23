/* ============================================================
   LIMUD – AZ KVÍZ (hra pro dva týmy)
   Pyramida z 21 šestiúhelníků (hebrejská abeceda bez ו).
   Klepnutím na písmeno se otevře otázka, jejíž odpověď začíná tímto písmenem.
   Týmy obsazují políčka; vyhrává ten, kdo spojí všechny TŘI strany trojúhelníku.
   Používá globály z app.js: showView, showToast, escapeHtml.
   ============================================================ */
(function () {
    'use strict';

    const STORE_KEY = 'limud_az_v1';

    // pořadí písmen v pyramidě (řádky 1–6); ו se nepoužívá, je na něj málo slov
    const LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ז', 'ח', 'ט', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ', 'ק', 'ר', 'ש', 'ת'];
    const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
    const LETTER_NAMES = {
        alef: 'א', aleph: 'א', bet: 'ב', vet: 'ב', gimel: 'ג', dalet: 'ד', he: 'ה', zajin: 'ז', zayin: 'ז',
        chet: 'ח', het: 'ח', tet: 'ט', jod: 'י', yod: 'י', kaf: 'כ', lamed: 'ל', mem: 'מ', nun: 'נ',
        samech: 'ס', samekh: 'ס', ajin: 'ע', ayin: 'ע', pe: 'פ', cade: 'צ', tsade: 'צ', tzadi: 'צ',
        kuf: 'ק', qof: 'ק', resh: 'ר', shin: 'ש', sin: 'ש', tav: 'ת'
    };
    const ROWS = 6;
    const TEAM_COLORS = ['#2F5597', '#F9A21B', '#E5484D', '#2EA043', '#7C3AED', '#EC4899', '#0EA5E9', '#14B8A6'];

    // stav políčka: 0 = bílé, 1 = tým 1, 2 = tým 2, 3 = černé (nikdo)
    const DEFAULT_STATE = {
        questions: {},
        board: {},
        teams: [
            { name: 'Modrý tým', color: '#2F5597' },
            { name: 'Oranžový tým', color: '#F9A21B' }
        ],
        timer: 30,
        clickMode: 'question',
        phase: 'setup'
    };

    let A = load();
    let showEditor = false;
    let timerHandle = null;

    const esc = (v) => escapeHtml(String(v == null ? '' : v));

    // ───────── úložiště ─────────
    function load() {
        try {
            const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
            if (raw && typeof raw === 'object') {
                return Object.assign({}, DEFAULT_STATE, raw, {
                    teams: Array.isArray(raw.teams) && raw.teams.length === 2 ? raw.teams : DEFAULT_STATE.teams
                });
            }
        } catch (err) { /* nevadí */ }
        return JSON.parse(JSON.stringify(DEFAULT_STATE));
    }

    function save() {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(A)); } catch (err) { /* nevadí */ }
    }

    // ───────── geometrie pyramidy ─────────
    // r = řádek (0–5), c = pozice zleva (0–r); písmena se čtou zprava doleva (jako v hebrejštině)
    const CELLS = (() => {
        const cells = [];
        let idx = 0;
        for (let r = 0; r < ROWS; r++) {
            for (let k = 0; k <= r; k++) {
                cells.push({ r, c: r - k, letter: LETTERS[idx++] });
            }
        }
        return cells;
    })();

    const CELL_BY_LETTER = {};
    CELLS.forEach(cell => { CELL_BY_LETTER[cell.letter] = cell; });

    function neighbors(cell) {
        const { r, c } = cell;
        const coords = [[r, c - 1], [r, c + 1], [r - 1, c - 1], [r - 1, c], [r + 1, c], [r + 1, c + 1]];
        return coords
            .map(([rr, cc]) => CELLS.find(x => x.r === rr && x.c === cc))
            .filter(Boolean);
    }

    // vítěz = tým, který má propojenou skupinu políček dotýkající se levé, pravé i spodní strany
    function computeWinner() {
        for (const team of [1, 2]) {
            const seen = new Set();
            for (const start of CELLS) {
                if (A.board[start.letter] !== team || seen.has(start.letter)) continue;
                const stack = [start];
                seen.add(start.letter);
                let left = false;
                let right = false;
                let bottom = false;
                while (stack.length) {
                    const cur = stack.pop();
                    if (cur.c === 0) left = true;
                    if (cur.c === cur.r) right = true;
                    if (cur.r === ROWS - 1) bottom = true;
                    neighbors(cur).forEach(n => {
                        if (A.board[n.letter] === team && !seen.has(n.letter)) {
                            seen.add(n.letter);
                            stack.push(n);
                        }
                    });
                }
                if (left && right && bottom) return team;
            }
        }
        return 0;
    }

    function countTeam(team) {
        return CELLS.filter(cell => A.board[cell.letter] === team).length;
    }

    function questionsCount() {
        return LETTERS.filter(l => A.questions[l] && String(A.questions[l].q || '').trim()).length;
    }

    function missingLetters() {
        return LETTERS.filter(l => !(A.questions[l] && String(A.questions[l].q || '').trim()));
    }

    function luminance(hex) {
        const h = hex.replace('#', '');
        const r = parseInt(h.slice(0, 2), 16) / 255;
        const g = parseInt(h.slice(2, 4), 16) / 255;
        const b = parseInt(h.slice(4, 6), 16) / 255;
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    function fillFor(state) {
        if (state === 1) return A.teams[0].color;
        if (state === 2) return A.teams[1].color;
        if (state === 3) return '#111111';
        return '#FFFFFF';
    }

    function textFor(fill) {
        return luminance(fill) > 0.55 ? '#111111' : '#FFFFFF';
    }

    // ───────── import ─────────
    function normalizeLetter(raw) {
        const s = String(raw == null ? '' : raw).trim();
        if (!s) return '';
        const first = s.charAt(0);
        const mapped = FINALS[first] || first;
        if (LETTERS.includes(mapped) && s.length <= 3) return mapped;
        const named = LETTER_NAMES[s.toLowerCase().replace(/[^a-z]/g, '')];
        return named || '';
    }

    function parseImport(text) {
        const lines = String(text || '').replace(/\r/g, '').split('\n')
            .map(l => l.replace(/^\s*\d+[.)]\s*/, '').trim())
            .filter(Boolean);
        const result = {};
        const unlabeled = [];

        lines.forEach(line => {
            const parts = line.split('|').map(p => p.trim());
            if (parts.length >= 2) {
                const letter = normalizeLetter(parts[0]);
                if (letter) {
                    result[letter] = { q: parts[1], a: parts.slice(2).join(' | ') };
                    return;
                }
            }
            unlabeled.push(parts);
        });

        // bez písmen na začátku řádků: bereme řádky popořadě (otázka | odpověď)
        if (!Object.keys(result).length && unlabeled.length) {
            unlabeled.slice(0, LETTERS.length).forEach((parts, i) => {
                result[LETTERS[i]] = { q: parts[0], a: parts.slice(1).join(' | ') };
            });
        }
        return result;
    }

    function buildPrompt(topic) {
        const t = String(topic || '').trim();
        return 'Vytvoř 21 otázek do kvízové hry AZ kvíz v hebrejštině' + (t ? ' na téma: ' + t : '') + '.\n' +
            'Pro každé z těchto písmen vytvoř jednu otázku, jejíž správná odpověď je JEDNO slovo začínající přesně tímto písmenem: ' +
            LETTERS.join(' ') + ' (písmeno ו se nepoužívá).\n' +
            'Otázky piš česky, odpovědi hebrejsky (s vokalizací, pokud ji znáš).\n' +
            'Výstup: přesně 21 řádků, každý ve tvaru: písmeno | otázka | odpověď\n' +
            'Žádný jiný text, žádné číslování, žádné vysvětlování.\n\n' +
            'Příklad řádku:\nא | Jak se hebrejsky řekne „země“? | אֶרֶץ';
    }

    // ───────── vykreslení ─────────
    function root() {
        return document.getElementById('az-root');
    }

    const ICON_BACK = '<svg class="icon" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>';
    const ICON_CLOSE = '<svg class="icon" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
    const ICON_WATCH = '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="14" r="8"/><path d="M12 14V9"/><path d="M9 2h6"/><path d="M12 2v4"/></svg>';

    function render() {
        if (A.phase === 'game') renderGame();
        else renderSetup();
        window.scrollTo(0, 0);
    }

    function chipsHtml() {
        return LETTERS.map(l => {
            const ok = A.questions[l] && String(A.questions[l].q || '').trim();
            return `<span class="az-chip ${ok ? 'is-ok' : ''}" data-chip="${l}">${l}</span>`;
        }).join('');
    }

    function editorHtml() {
        return `
            <div class="az-editor">
                ${LETTERS.map(l => {
                    const item = A.questions[l] || { q: '', a: '' };
                    return `
                        <div class="az-edit-row">
                            <span class="az-edit-letter">${l}</span>
                            <div class="az-edit-fields">
                                <input type="text" class="az-input" dir="auto" data-letter="${l}" data-field="q" placeholder="Otázka" value="${esc(item.q)}">
                                <input type="text" class="az-input" dir="auto" data-letter="${l}" data-field="a" placeholder="Odpověď (začíná na ${l})" value="${esc(item.a)}">
                            </div>
                        </div>`;
                }).join('')}
            </div>`;
    }

    function renderSetup() {
        const count = questionsCount();
        const ready = count === LETTERS.length;
        const missing = missingLetters();

        root().innerHTML = `
            <div class="az-topbar">
                <button type="button" class="az-back" data-act="exit">${ICON_BACK}<span>Zpět do Učení</span></button>
            </div>

            <div class="az-hero">
                <svg class="az-hero-icon" viewBox="-44 -44 88 88" aria-hidden="true">
                    <polygon points="0,-40 34.6,-20 34.6,20 0,40 -34.6,20 -34.6,-20" fill="#FFFFFF" stroke="currentColor" stroke-width="5"/>
                    <text x="0" y="2" text-anchor="middle" dominant-baseline="central" font-size="40" font-weight="700" fill="currentColor">א</text>
                </svg>
                <div>
                    <h1 class="az-title">AZ kvíz</h1>
                    <p class="az-sub">Dva týmy obsazují políčka správnými odpověďmi. Vyhrává ten, kdo spojí všechny tři strany pyramidy.</p>
                </div>
            </div>

            <div class="az-card">
                <div class="az-card-head">
                    <span class="az-card-title">Otázky</span>
                    <span class="az-count ${ready ? 'is-ready' : ''}" id="az-count">${count} / ${LETTERS.length}</span>
                </div>
                <p class="az-hint">Ke každému písmenu patří jedna otázka, jejíž odpověď na toto písmeno začíná. Písmeno ו se nepoužívá.</p>
                <div class="az-chips" id="az-chips">${chipsHtml()}</div>
                <div class="az-btn-row">
                    <button type="button" class="az-btn" data-act="import">Importovat otázky</button>
                    <button type="button" class="az-btn" data-act="toggle-editor">${showEditor ? 'Skrýt ruční zadání' : 'Zadat ručně'}</button>
                </div>
                ${showEditor ? editorHtml() : ''}
                ${count > 0 ? '<button type="button" class="az-link is-danger" data-act="clear-questions">Smazat všechny otázky</button>' : ''}
            </div>

            <div class="az-card">
                <div class="az-card-head"><span class="az-card-title">Časomíra odpovědi</span></div>
                <div class="az-seg" id="az-timer-seg">
                    ${[[0, 'Vypnuto'], [15, '15 s'], [30, '30 s'], [60, '60 s']].map(([v, label]) =>
                        `<button type="button" class="${Number(A.timer) === v ? 'is-active' : ''}" data-timer="${v}">${label}</button>`).join('')}
                </div>
            </div>

            <div class="az-footer">
                <div class="az-warning ${ready ? 'hidden' : ''}" id="az-warning">${ready ? '' : `Chybí otázky pro: ${missing.join(' ')}`}</div>
                <button type="button" class="az-primary" id="az-start" data-act="start" ${ready ? '' : 'disabled'}>Začít hru</button>
            </div>`;
    }

    function updateSetupStatus() {
        const count = questionsCount();
        const ready = count === LETTERS.length;
        const countEl = document.getElementById('az-count');
        if (countEl) {
            countEl.textContent = `${count} / ${LETTERS.length}`;
            countEl.classList.toggle('is-ready', ready);
        }
        const chips = document.getElementById('az-chips');
        if (chips) chips.innerHTML = chipsHtml();
        const warn = document.getElementById('az-warning');
        if (warn) {
            warn.classList.toggle('hidden', ready);
            warn.textContent = ready ? '' : `Chybí otázky pro: ${missingLetters().join(' ')}`;
        }
        const start = document.getElementById('az-start');
        if (start) start.disabled = !ready;
    }

    function hexSvg() {
        const s = 40;
        const w = Math.sqrt(3) * s;
        const hexes = CELLS.map(cell => {
            const cx = (cell.c - cell.r / 2) * w;
            const cy = cell.r * 1.5 * s;
            const pts = [];
            for (let i = 0; i < 6; i++) {
                const ang = (Math.PI / 180) * (60 * i - 90);
                pts.push((cx + s * Math.cos(ang)).toFixed(1) + ',' + (cy + s * Math.sin(ang)).toFixed(1));
            }
            const state = A.board[cell.letter] || 0;
            const fill = fillFor(state);
            return `
                <g class="az-hex" data-letter="${cell.letter}" tabindex="0" role="button" aria-label="Písmeno ${cell.letter}">
                    <polygon points="${pts.join(' ')}" fill="${fill}" stroke="#111111" stroke-width="2.4" stroke-linejoin="round"/>
                    <text x="${cx.toFixed(1)}" y="${(cy + 1).toFixed(1)}" text-anchor="middle" dominant-baseline="central"
                        font-size="34" fill="${textFor(fill)}">${cell.letter}</text>
                </g>`;
        }).join('');
        return `<svg class="az-svg" viewBox="-214 -46 428 392" xmlns="http://www.w3.org/2000/svg">${hexes}</svg>`;
    }

    function teamPill(index) {
        const team = A.teams[index];
        const fill = team.color;
        return `
            <button type="button" class="az-team" data-team="${index}" style="background:${fill};color:${textFor(fill)}">
                <span class="az-team-name" dir="auto">${esc(team.name)}</span>
                <span class="az-team-count">${countTeam(index + 1)}</span>
            </button>`;
    }

    function renderGame() {
        const winner = computeWinner();
        const winnerHtml = winner
            ? `<div class="az-winner" style="background:${A.teams[winner - 1].color};color:${textFor(A.teams[winner - 1].color)}">
                    Vyhrává ${esc(A.teams[winner - 1].name)}! Propojil všechny tři strany.
               </div>`
            : '';

        root().innerHTML = `
            <div class="az-topbar">
                <button type="button" class="az-back" data-act="setup">${ICON_BACK}<span>Otázky a nastavení</span></button>
            </div>

            <div class="az-teams">
                ${teamPill(0)}
                ${teamPill(1)}
            </div>

            ${winnerHtml}

            <div class="az-board">${hexSvg()}</div>

            <div class="az-controls">
                <div class="az-seg" id="az-mode-seg">
                    <button type="button" class="${A.clickMode === 'question' ? 'is-active' : ''}" data-mode="question">Klepnutí = otázka</button>
                    <button type="button" class="${A.clickMode === 'color' ? 'is-active' : ''}" data-mode="color">Klepnutí = barva</button>
                </div>
                <p class="az-hint">${A.clickMode === 'question'
                    ? 'Klepni na písmeno, zobrazí se otázka. Výsledek pak vybereš v okně.'
                    : 'Každé klepnutí mění barvu: bílá → první tým → druhý tým → černá → bílá.'}</p>
                <button type="button" class="az-link is-danger" data-act="reset-board">Nová hra (vymazat obarvení)</button>
            </div>`;
    }

    // ───────── okno s otázkou ─────────
    function closeModal() {
        if (timerHandle) {
            clearInterval(timerHandle);
            timerHandle = null;
        }
        const el = document.getElementById('az-modal-backdrop');
        if (el) el.remove();
    }

    function setState(letter, state) {
        A.board[letter] = state;
        save();
        renderGame();
    }

    function openQuestion(letter) {
        closeModal();
        const item = A.questions[letter] || { q: '', a: '' };
        const hasQ = String(item.q || '').trim();

        const backdrop = document.createElement('div');
        backdrop.id = 'az-modal-backdrop';
        backdrop.className = 'az-modal-backdrop';
        backdrop.innerHTML = `
            <div class="az-modal" role="dialog" aria-modal="true" aria-label="Otázka na písmeno ${letter}">
                <div class="az-modal-head">
                    <span class="az-modal-letter">${letter}</span>
                    <button type="button" class="az-modal-close" data-m="close" aria-label="Zavřít">${ICON_CLOSE}</button>
                </div>
                <p class="az-question" dir="auto">${hasQ ? esc(item.q) : 'K tomuto písmenu zatím není žádná otázka.'}</p>
                ${Number(A.timer) > 0 ? `
                <div class="az-timer">
                    ${ICON_WATCH}
                    <div class="az-timer-bar"><span id="az-timer-fill"></span></div>
                </div>` : ''}
                <div class="az-answer-box">
                    <button type="button" class="az-btn" data-m="show">Zobrazit odpověď</button>
                    <div class="az-answer hidden" dir="auto">${esc(item.a || '—')}</div>
                </div>
                <div class="az-outcomes">
                    <button type="button" class="az-outcome" data-set="1" style="background:${A.teams[0].color};color:${textFor(A.teams[0].color)}">${esc(A.teams[0].name)} ✓</button>
                    <button type="button" class="az-outcome" data-set="2" style="background:${A.teams[1].color};color:${textFor(A.teams[1].color)}">${esc(A.teams[1].name)} ✓</button>
                    <button type="button" class="az-outcome is-black" data-set="3">Nikdo (černá)</button>
                    <button type="button" class="az-outcome is-white" data-set="0">Bílá</button>
                </div>
            </div>`;
        document.body.appendChild(backdrop);

        const fill = document.getElementById('az-timer-fill');
        if (fill && Number(A.timer) > 0) {
            const total = Number(A.timer) * 1000;
            const t0 = Date.now();
            timerHandle = setInterval(() => {
                const left = Math.max(0, total - (Date.now() - t0));
                fill.style.width = (left / total * 100) + '%';
                if (left === 0) {
                    clearInterval(timerHandle);
                    timerHandle = null;
                    backdrop.querySelector('.az-modal').classList.add('is-over');
                }
            }, 100);
            fill.style.width = '100%';
        }

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) {
                closeModal();
                return;
            }
            const m = e.target.closest('[data-m]');
            if (m) {
                if (m.dataset.m === 'close') closeModal();
                if (m.dataset.m === 'show') {
                    backdrop.querySelector('.az-answer').classList.remove('hidden');
                    m.classList.add('hidden');
                }
                return;
            }
            const set = e.target.closest('[data-set]');
            if (set) {
                closeModal();
                setState(letter, Number(set.dataset.set));
            }
        });
    }

    // ───────── okno: tým (název a barva) ─────────
    function openTeamEditor(index) {
        closeModal();
        const team = A.teams[index];
        const otherColor = A.teams[1 - index].color;
        let chosen = team.color;

        const backdrop = document.createElement('div');
        backdrop.id = 'az-modal-backdrop';
        backdrop.className = 'az-modal-backdrop';
        backdrop.innerHTML = `
            <div class="az-modal" role="dialog" aria-modal="true" aria-label="Upravit tým">
                <div class="az-modal-head">
                    <h2 class="az-modal-title">Tým ${index + 1}</h2>
                    <button type="button" class="az-modal-close" data-m="close" aria-label="Zavřít">${ICON_CLOSE}</button>
                </div>
                <label class="az-label" for="az-team-name">Název týmu</label>
                <input type="text" id="az-team-name" class="az-input" dir="auto" value="${esc(team.name)}">
                <div class="az-label" style="margin-top:14px;">Barva týmu</div>
                <div class="az-swatches">
                    ${TEAM_COLORS.map(c => `
                        <button type="button" class="az-swatch ${c === chosen ? 'is-active' : ''}" data-color="${c}"
                            style="background:${c}" ${c === otherColor ? 'disabled' : ''} aria-label="Barva ${c}"></button>`).join('')}
                </div>
                <button type="button" class="az-primary" data-m="save-team" style="margin-top:18px;">Uložit</button>
            </div>`;
        document.body.appendChild(backdrop);

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) {
                closeModal();
                return;
            }
            const sw = e.target.closest('[data-color]');
            if (sw && !sw.disabled) {
                chosen = sw.dataset.color;
                backdrop.querySelectorAll('.az-swatch').forEach(b => b.classList.toggle('is-active', b === sw));
                return;
            }
            const m = e.target.closest('[data-m]');
            if (!m) return;
            if (m.dataset.m === 'close') closeModal();
            if (m.dataset.m === 'save-team') {
                const name = document.getElementById('az-team-name').value.trim();
                A.teams[index] = { name: name || team.name, color: chosen };
                save();
                closeModal();
                renderGame();
            }
        });
    }

    // ───────── okno: import otázek ─────────
    function openImport() {
        closeModal();
        const backdrop = document.createElement('div');
        backdrop.id = 'az-modal-backdrop';
        backdrop.className = 'az-modal-backdrop';
        backdrop.innerHTML = `
            <div class="az-modal" role="dialog" aria-modal="true" aria-label="Importovat otázky">
                <div class="az-modal-head">
                    <h2 class="az-modal-title">Importovat otázky</h2>
                    <button type="button" class="az-modal-close" data-m="close" aria-label="Zavřít">${ICON_CLOSE}</button>
                </div>
                <p class="az-hint">Každý řádek ve tvaru <b>písmeno | otázka | odpověď</b>. Bez písmen na začátku se řádky přiřadí popořadě od א.</p>
                <pre class="az-example">א | Jak se hebrejsky řekne „země“? | אֶרֶץ
ב | Hlavní město Izraele je… | ירושלים</pre>
                <textarea id="az-import-text" class="az-textarea" rows="8" placeholder="Sem vlož otázky…"></textarea>
                <label class="az-label" for="az-topic" style="margin-top:12px;">Téma pro AI (nepovinné)</label>
                <input type="text" id="az-topic" class="az-input" placeholder="Např. jídlo, zvířata, Izrael">
                <button type="button" class="az-link" data-m="prompt">Zkopírovat prompt pro AI</button>
                <div class="az-modal-actions">
                    <button type="button" class="az-btn" data-m="close">Zrušit</button>
                    <button type="button" class="az-btn is-primary" data-m="go">Importovat</button>
                </div>
            </div>`;
        document.body.appendChild(backdrop);
        setTimeout(() => document.getElementById('az-import-text')?.focus(), 40);

        backdrop.addEventListener('click', async (e) => {
            if (e.target === backdrop) {
                closeModal();
                return;
            }
            const m = e.target.closest('[data-m]');
            if (!m) return;
            if (m.dataset.m === 'close') closeModal();
            if (m.dataset.m === 'prompt') {
                try {
                    await navigator.clipboard.writeText(buildPrompt(document.getElementById('az-topic').value));
                    showToast('Prompt zkopírován. Vlož ho do AI a výsledek sem naimportuj.');
                } catch (err) {
                    showToast('Kopírování se nepovedlo.');
                }
            }
            if (m.dataset.m === 'go') {
                const parsed = parseImport(document.getElementById('az-import-text').value);
                const letters = Object.keys(parsed).filter(l => String(parsed[l].q || '').trim());
                if (!letters.length) {
                    showToast('V textu jsem nenašel žádné otázky.');
                    return;
                }
                letters.forEach(l => { A.questions[l] = parsed[l]; });
                save();
                closeModal();
                render();
                showToast(`Naimportováno otázek: ${letters.length}. Hotovo ${questionsCount()} / ${LETTERS.length}.`);
            }
        });
    }

    // ───────── události ─────────
    function onClick(e) {
        const hex = e.target.closest('.az-hex');
        if (hex) {
            const letter = hex.dataset.letter;
            if (A.clickMode === 'color') {
                setState(letter, ((A.board[letter] || 0) + 1) % 4);
            } else {
                openQuestion(letter);
            }
            return;
        }

        const team = e.target.closest('[data-team]');
        if (team) {
            openTeamEditor(Number(team.dataset.team));
            return;
        }

        const timer = e.target.closest('[data-timer]');
        if (timer) {
            A.timer = Number(timer.dataset.timer);
            save();
            document.querySelectorAll('#az-timer-seg button').forEach(b => b.classList.toggle('is-active', b === timer));
            return;
        }

        const mode = e.target.closest('[data-mode]');
        if (mode) {
            A.clickMode = mode.dataset.mode;
            save();
            renderGame();
            return;
        }

        const act = e.target.closest('[data-act]');
        if (!act) return;

        switch (act.dataset.act) {
            case 'exit':
                showView('view-uceni-hub');
                break;
            case 'import':
                openImport();
                break;
            case 'toggle-editor':
                showEditor = !showEditor;
                renderSetup();
                break;
            case 'clear-questions':
                if (window.confirm('Smazat všechny otázky?')) {
                    A.questions = {};
                    A.board = {};
                    save();
                    renderSetup();
                }
                break;
            case 'start':
                if (questionsCount() === LETTERS.length) {
                    A.phase = 'game';
                    save();
                    render();
                }
                break;
            case 'setup':
                A.phase = 'setup';
                save();
                render();
                break;
            case 'reset-board':
                if (window.confirm('Vymazat obarvení a začít novou hru? Otázky zůstanou.')) {
                    A.board = {};
                    save();
                    renderGame();
                }
                break;
            default:
                break;
        }
    }

    function onInput(e) {
        const el = e.target;
        if (!el.dataset || !el.dataset.letter) return;
        const letter = el.dataset.letter;
        if (!A.questions[letter]) A.questions[letter] = { q: '', a: '' };
        A.questions[letter][el.dataset.field] = el.value;
        save();
        updateSetupStatus();
    }

    function onKeydown(e) {
        if (e.key === 'Escape') closeModal();
        const hex = e.target.closest && e.target.closest('.az-hex');
        if (hex && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            hex.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }
    }

    function open() {
        A = load();
        if (A.phase === 'game' && questionsCount() < LETTERS.length) A.phase = 'setup';
        showEditor = false;
        showView('view-az');
        render();
    }

    function init() {
        const container = root();
        if (!container) return;
        container.addEventListener('click', onClick);
        container.addEventListener('input', onInput);
        document.addEventListener('keydown', onKeydown);

        document.querySelectorAll('[data-game="az"]').forEach(btn => btn.addEventListener('click', open));
    }

    window.LimudAZ = {
        open,
        _internals: { parseImport, computeWinner, CELLS, LETTERS, normalizeLetter },
        _state: () => A
    };

    init();
})();