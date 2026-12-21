/* ============================================================
   LIMUD – TEST (zkoušení slovíček ze sady)
   Samostatný modul: nastavení → otázky → vyhodnocení.
   Vše se generuje přímo v prohlížeči (náhodné míchání), bez AI.
   Používá globály z app.js: currentSet, showView, showToast, escapeHtml.
   ============================================================ */
(function () {
    'use strict';

    const STORAGE_KEY = 'limud_test_settings_v1';
    const NIQQUD_RE = /[\u0591-\u05C7]/g;

    const DEFAULTS = {
        count: 20,
        instant: false,
        promptTerm: true,
        promptTrans: true,
        answerTerm: true,
        answerTrans: true,
        tf: false,
        mc: true,
        written: true,
        anyVariant: true
    };

    // ───── skóre ─────
    // Body = správné odpovědi × váha typu otázky (psaní 1,5 · výběr 1 · pravda/nepravda 0,5)
    //        × úspěšnost^1,5 × bonus za délku testu (až +50 % při 100 otázkách)
    //        × bonus +10 % za bezchybný test od 5 otázek.
    const SCORE_BASE = 10;
    const TYPE_WEIGHT = { tf: 0.5, mc: 1, written: 1.5 };

    function computeScore(questions) {
        const total = questions.length;
        if (!total) return { points: 0, acc: 0, lengthMult: 1, perfect: false };
        const correctQs = questions.filter(q => q.correct);
        const raw = correctQs.reduce((sum, q) => sum + SCORE_BASE * (TYPE_WEIGHT[q.type] || 1), 0);
        const acc = correctQs.length / total;
        const accMult = Math.pow(acc, 1.5);
        const lengthMult = 1 + 0.5 * Math.min(total, 100) / 100;
        const perfect = acc === 1 && total >= 5;
        const points = Math.round(raw * accMult * lengthMult * (perfect ? 1.1 : 1));
        return { points, acc, lengthMult, perfect };
    }

    const S = {
        isRetry: false,
        scored: null,
        set: null,
        cards: [],
        settings: Object.assign({}, DEFAULTS),
        questions: [],
        index: 0,
        phase: 'setup' // setup | run | results
    };

    const ICON_CHECK = '<svg class="test-ico" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>';
    const ICON_X = '<svg class="test-ico" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
    const ICON_CLOSE = '<svg class="icon" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

    const esc = (value) => escapeHtml(String(value == null ? '' : value));

    // ───────── pomocné funkce ─────────
    function loadSettings() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) return Object.assign({}, DEFAULTS, JSON.parse(raw));
        } catch (err) { /* úložiště nemusí být dostupné */ }
        return Object.assign({}, DEFAULTS);
    }

    function saveSettings() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(S.settings));
        } catch (err) { /* nevadí */ }
    }

    // Fisher–Yates: každý test vyjde jinak
    function shuffle(list) {
        const a = list.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    // Normalizace odpovědi: bez niqqudu, bez rozdílu velkých/malých písmen, bez ozdobné interpunkce
    function norm(text) {
        return String(text == null ? '' : text)
            .normalize('NFD')
            .replace(NIQQUD_RE, '')
            .normalize('NFC')
            .toLowerCase()
            .replace(/[„“”"'’‘`´.!?()\[\]{}:]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    // "הקשר, הֶקְשֵׁר" → ["הקשר", "הֶקְשֵׁר"] (varianty oddělené čárkou / středníkem / lomítkem)
    function splitVariants(text) {
        return String(text == null ? '' : text)
            .split(/[,;،\/|]/)
            .map(s => s.trim())
            .filter(Boolean);
    }

    function squash(text) {
        return norm(text).replace(/\s*[,;،]\s*/g, ',');
    }

    function isWrittenCorrect(input, answerText, anyVariant) {
        const typed = norm(input);
        if (!typed) return false;
        if (squash(input) === squash(answerText)) return true;
        if (!anyVariant) return false;
        return splitVariants(answerText).some(v => norm(v) === typed);
    }

    function sideLabel(side) {
        return side === 'term' ? 'Pojem' : 'Překlad';
    }

    function validCards(set) {
        if (!set || !Array.isArray(set.cards)) return [];
        return set.cards.filter(c => c && String(c.term || '').trim() && String(c.translation || '').trim());
    }

    function getCombos(settings) {
        const combos = [];
        if (settings.promptTerm && settings.answerTrans) combos.push(['term', 'translation']);
        if (settings.promptTrans && settings.answerTerm) combos.push(['translation', 'term']);
        return combos;
    }

    function enabledTypes(settings) {
        return ['tf', 'mc', 'written'].filter(t => settings[t]);
    }

    function validationMessage() {
        const st = S.settings;
        if (!getCombos(st).length) {
            return 'Zapni aspoň jednu kombinaci: zadání pojmem + odpověď překladem, nebo naopak.';
        }
        if (!enabledTypes(st).length) return 'Vyber aspoň jeden typ otázek.';
        if (!(Number(st.count) >= 1)) return 'Zadej počet otázek (aspoň 1).';
        return '';
    }

    // ───────── tvorba otázek ─────────
    function pickDistractors(card, side, n, pool) {
        const correctKeys = new Set(splitVariants(card[side]).map(norm));
        correctKeys.add(norm(card[side]));

        const seen = new Set();
        const candidates = [];
        shuffle(pool).forEach(c => {
            if (c === card) return;
            const text = String(c[side] || '').trim();
            if (!text) return;
            const key = norm(text);
            if (!key || seen.has(key)) return;
            const keys = [key].concat(splitVariants(text).map(norm));
            if (keys.some(k => correctKeys.has(k))) return;
            seen.add(key);
            candidates.push(c);
        });

        const sameKind = candidates.filter(c => c.pos && c.pos === card.pos);
        const others = candidates.filter(c => !(c.pos && c.pos === card.pos));
        const half = Math.ceil(n / 2);
        const ordered = sameKind.slice(0, half).concat(others, sameKind.slice(half));
        return ordered.slice(0, n).map(c => String(c[side]).trim());
    }

    function buildQuestions(pool, settings, count) {
        const combos = getCombos(settings);
        const types = enabledTypes(settings);
        const chosen = shuffle(pool).slice(0, count);
        const typeSeq = shuffle(chosen.map((_, i) => types[i % types.length]));

        return chosen.map((card, i) => {
            const combo = combos[Math.floor(Math.random() * combos.length)];
            const promptSide = combo[0];
            const answerSide = combo[1];
            const answerText = String(card[answerSide]).trim();
            const distractors = pickDistractors(card, answerSide, 3, pool);

            let type = typeSeq[i];
            if ((type === 'mc' || type === 'tf') && distractors.length < 1) type = 'written';

            const q = {
                card,
                type,
                promptSide,
                answerSide,
                promptText: String(card[promptSide]).trim(),
                answerText,
                answered: false,
                correct: false,
                userText: ''
            };

            if (type === 'mc') {
                q.options = shuffle([{ text: answerText, correct: true }]
                    .concat(distractors.map(text => ({ text, correct: false }))));
            } else if (type === 'tf') {
                const showCorrect = Math.random() < 0.5;
                q.shown = showCorrect
                    ? { text: answerText, isCorrect: true }
                    : { text: distractors[Math.floor(Math.random() * distractors.length)], isCorrect: false };
            }
            return q;
        });
    }

    // ───────── vykreslení ─────────
    function root() {
        return document.getElementById('test-root');
    }

    function switchRow(key, label, hint) {
        const on = !!S.settings[key];
        return `
            <div class="test-row">
                <div class="test-row-text">
                    <span class="test-row-label">${label}</span>
                    ${hint ? `<span class="test-row-hint">${hint}</span>` : ''}
                </div>
                <button type="button" class="test-switch ${on ? 'is-on' : ''}" role="switch"
                    aria-checked="${on}" aria-label="${esc(label)}" data-switch="${key}">
                    <span class="test-switch-knob"></span>
                </button>
            </div>`;
    }

    function renderSetup() {
        S.phase = 'setup';
        const max = S.cards.length;
        const st = S.settings;
        st.count = Math.max(1, Math.min(max, Number(st.count) || Math.min(20, max)));
        const message = validationMessage();

        root().innerHTML = `
            <div class="test-topbar">
                <button type="button" class="test-close" data-act="close" aria-label="Zavřít">${ICON_CLOSE}</button>
            </div>

            <div class="test-setup-head">
                <div class="test-setup-set" dir="auto">${esc(S.set.title)}</div>
                <h1 class="test-setup-title">Nastav si test</h1>
            </div>

            <div class="test-section">
                <div class="test-row">
                    <div class="test-row-text">
                        <span class="test-row-label">Počet otázek</span>
                        <span class="test-row-hint">max ${max} (všechna slovíčka v sadě)</span>
                    </div>
                    <div class="test-stepper">
                        <button type="button" class="test-step-btn" data-count="-1" aria-label="Méně">−</button>
                        <input type="number" id="test-count-input" inputmode="numeric" min="1" max="${max}" value="${st.count}">
                        <button type="button" class="test-step-btn" data-count="1" aria-label="Více">+</button>
                    </div>
                </div>
                <div class="test-quick">
                    <button type="button" class="test-chip" data-count-set="${max}">Všechna slovíčka (${max})</button>
                    ${max > 10 ? '<button type="button" class="test-chip" data-count-set="10">10</button>' : ''}
                    ${max > 20 ? '<button type="button" class="test-chip" data-count-set="20">20</button>' : ''}
                </div>
                ${switchRow('instant', 'Okamžitá zpětná vazba', 'Po každé otázce hned uvidíš, jestli jsi odpověděl správně.')}
            </div>

            <div class="test-section">
                <div class="test-group-title">Zadání ukazovat jako</div>
                ${switchRow('promptTerm', 'Pojem')}
                ${switchRow('promptTrans', 'Překlad')}
                <div class="test-group-title">Odpovídat</div>
                ${switchRow('answerTerm', 'Pojmem')}
                ${switchRow('answerTrans', 'Překladem')}
            </div>

            <div class="test-section">
                <div class="test-group-title">Typy otázek</div>
                ${switchRow('tf', 'Pravda / Nepravda')}
                ${switchRow('mc', 'Výběr z možností')}
                ${switchRow('written', 'Psaná odpověď')}
                ${switchRow('anyVariant', 'Stačí jedna varianta', 'U pojmů s více variantami (např. s vokalizací i bez ní, nebo se synonymy oddělenými čárkou) stačí napsat jednu z nich. Niqqud se ignoruje.')}
            </div>

            <div class="test-footer">
                ${message ? `<div class="test-warning">${esc(message)}</div>` : ''}
                <button type="button" class="test-primary-btn" data-act="start" ${message ? 'disabled' : ''}>Začít test</button>
            </div>`;
    }

    function progressHtml() {
        const total = S.questions.length;
        const done = S.questions.filter(q => q.answered).length;
        const pct = total ? Math.round((done / total) * 100) : 0;
        return `
            <div class="test-topbar">
                <button type="button" class="test-close" data-act="quit" aria-label="Ukončit test">${ICON_CLOSE}</button>
                <div class="test-counter">${Math.min(S.index + 1, total)} / ${total}</div>
            </div>
            <div class="test-progress"><span style="width:${pct}%"></span></div>`;
    }

    function instructionFor(q) {
        if (q.type === 'mc') return 'Vyber správnou odpověď';
        if (q.type === 'tf') return 'Je navržená odpověď správně?';
        return 'Napiš odpověď';
    }

    function renderQuestion() {
        S.phase = 'run';
        const q = S.questions[S.index];
        const instant = S.settings.instant;
        let body = '';

        if (q.type === 'mc') {
            body = q.options.map((opt, i) => {
                let cls = 'test-option';
                if (q.answered) {
                    if (opt.correct) cls += ' is-correct';
                    else if (q.pickedIndex === i) cls += ' is-wrong';
                    else cls += ' is-dim';
                }
                return `<button type="button" class="${cls}" data-opt="${i}" dir="auto" ${q.answered ? 'disabled' : ''}>${esc(opt.text)}</button>`;
            }).join('');
        } else if (q.type === 'tf') {
            body = `
                <div class="test-tf-statement">
                    <span class="test-tf-label">Navržená odpověď</span>
                    <span class="test-tf-text" dir="auto">${esc(q.shown.text)}</span>
                </div>
                <div class="test-tf-buttons">
                    <button type="button" class="test-tf-btn ${q.answered && q.shown.isCorrect ? 'is-correct' : ''} ${q.answered && !q.shown.isCorrect && q.userTrue ? 'is-wrong' : ''}" data-tf="true" ${q.answered ? 'disabled' : ''}>Pravda</button>
                    <button type="button" class="test-tf-btn ${q.answered && !q.shown.isCorrect ? 'is-correct' : ''} ${q.answered && q.shown.isCorrect && !q.userTrue ? 'is-wrong' : ''}" data-tf="false" ${q.answered ? 'disabled' : ''}>Nepravda</button>
                </div>`;
        } else {
            body = `
                <input type="text" id="test-written-input" class="test-input" dir="auto" autocomplete="off"
                    autocapitalize="off" spellcheck="false" placeholder="Tvoje odpověď"
                    value="${esc(q.userText)}" ${q.answered ? 'disabled' : ''}>
                ${q.answered ? '' : `
                <div class="test-written-actions">
                    <button type="button" class="test-primary-btn" data-act="submit-written">Odpovědět</button>
                    <button type="button" class="test-link-btn" data-act="dont-know">Nevím</button>
                </div>`}`;
        }

        let feedback = '';
        if (q.answered && instant) {
            const isLast = S.index >= S.questions.length - 1;
            feedback = `
                <div class="test-feedback ${q.correct ? 'is-ok' : 'is-bad'}">
                    <div class="test-feedback-title">${q.correct ? ICON_CHECK + ' Správně!' : ICON_X + ' Špatně'}</div>
                    ${q.correct ? '' : `<div class="test-feedback-detail">Správná odpověď: <strong dir="auto">${esc(q.answerText)}</strong></div>`}
                </div>
                <button type="button" class="test-primary-btn" data-act="next">${isLast ? 'Zobrazit výsledek' : 'Pokračovat'}</button>`;
        }

        root().innerHTML = `
            ${progressHtml()}
            <div class="test-prompt-card">
                <span class="test-prompt-label">${sideLabel(q.promptSide)}</span>
                <div class="test-prompt-text" dir="auto">${esc(q.promptText)}</div>
            </div>
            <div class="test-instruction">${instructionFor(q)}</div>
            <div class="test-answer-area">${body}</div>
            ${feedback}`;

        window.scrollTo(0, 0);
        if (q.type === 'written' && !q.answered) {
            const input = document.getElementById('test-written-input');
            if (input) setTimeout(() => input.focus(), 50);
        }
    }

    function donutSvg(pct) {
        const r = 52;
        const c = 2 * Math.PI * r;
        const correctLen = (pct / 100) * c;
        return `
            <svg class="test-donut-svg" viewBox="0 0 140 140" aria-hidden="true">
                <circle cx="70" cy="70" r="${r}" fill="none" stroke="${pct < 100 ? '#f97316' : '#10b981'}" stroke-width="16"></circle>
                <circle cx="70" cy="70" r="${r}" fill="none" stroke="#10b981" stroke-width="16"
                    stroke-dasharray="${correctLen.toFixed(2)} ${(c - correctLen).toFixed(2)}"
                    transform="rotate(-90 70 70)"></circle>
            </svg>`;
    }

    function answerCardHtml(q) {
        let body;
        if (q.correct) {
            body = `<div class="test-answer-body is-one is-ok">${ICON_CHECK}<span dir="auto">${esc(q.answerText)}</span></div>`;
        } else {
            const mine = q.userText ? esc(q.userText) : 'Bez odpovědi';
            body = `
                <div class="test-answer-body is-two">
                    <div class="is-ok">${ICON_CHECK}<span dir="auto">${esc(q.answerText)}</span></div>
                    <div class="is-bad">${ICON_X}<span dir="auto">${mine}</span></div>
                </div>`;
        }
        return `
            <div class="test-answer-card">
                <div class="test-answer-prompt" dir="auto">${esc(q.promptText)}</div>
                ${body}
                <div class="test-answer-bar ${q.correct ? 'is-ok' : 'is-bad'}">
                    ${q.correct ? ICON_CHECK + ' Správně' : ICON_X + ' Špatně'}
                </div>
            </div>`;
    }

    function renderResults() {
        S.phase = 'results';
        const total = S.questions.length;
        const good = S.questions.filter(q => q.correct).length;
        const bad = total - good;
        const pct = total ? Math.round((good / total) * 100) : 0;

        let title = 'Skvělá práce!';
        let sub = 'Tuhle sadu máš opravdu zvládnutou.';
        if (pct < 90 && pct >= 60) {
            title = 'Dobře ti to jde!';
            sub = 'Ještě si procvič slovíčka, která ti nešla.';
        } else if (pct < 60) {
            title = 'Ještě to chce procvičit';
            sub = 'Zkus chybná slovíčka projít znovu v novém testu.';
        }

        // body za test (opakování chybných se do skóre nezapočítává, jen se tím procvičuje)
        if (!S.scored) {
            const result = computeScore(S.questions);
            let totalPoints = null;
            if (!S.isRetry && result.points > 0 && window.LimudScore) {
                totalPoints = window.LimudScore.add(result.points).total;
            }
            S.scored = Object.assign({ totalPoints }, result);
        }
        const sc = S.scored;
        const scoreHtml = S.isRetry
            ? '<div class="test-score-card is-muted"><div class="test-score-sub">Opakování chybných slovíček se do skóre nezapočítává.</div></div>'
            : `<div class="test-score-card">
                    <div class="test-score-main">+${sc.points.toLocaleString('cs-CZ')} <span>bodů</span></div>
                    ${sc.totalPoints != null ? `<div class="test-score-sub">Celkem máš ${sc.totalPoints.toLocaleString('cs-CZ')} bodů</div>` : ''}
                    <div class="test-score-note">Body rostou s délkou testu, úspěšností a obtížností otázek. Nejvíc se počítá psaná odpověď${sc.perfect ? ' a za bezchybný test je bonus' : ''}.</div>
                </div>`;

        root().innerHTML = `
            <div class="test-topbar">
                <button type="button" class="test-close" data-act="close" aria-label="Zavřít">${ICON_CLOSE}</button>
                <div class="test-counter">${total} / ${total}</div>
            </div>
            <div class="test-progress"><span style="width:100%"></span></div>

            <h1 class="test-result-title">${title}</h1>
            <p class="test-result-sub">${sub}</p>

            <div class="test-section-title">Tvoje výsledky</div>
            <div class="test-result-row">
                <div class="test-donut">
                    ${donutSvg(pct)}
                    <span class="test-donut-pct">${pct}%</span>
                </div>
                <div class="test-result-stats">
                    <div class="test-stat is-ok"><span>Správně</span><b>${good}</b></div>
                    <div class="test-stat is-bad"><span>Špatně</span><b>${bad}</b></div>
                </div>
            </div>

            ${scoreHtml}

            <div class="test-section-title">Co dál</div>
            <div class="test-next-steps">
                <button type="button" class="test-primary-btn" data-act="new-test">Nový test</button>
                ${bad > 0 ? '<button type="button" class="test-secondary-btn" data-act="retry-wrong">Zopakovat chybná slovíčka</button>' : ''}
                <button type="button" class="test-secondary-btn" data-act="close">Zpět na sadu</button>
            </div>

            <div class="test-section-title">Tvoje odpovědi</div>
            <div class="test-answers">
                ${S.questions.map(answerCardHtml).join('')}
            </div>`;

        window.scrollTo(0, 0);
    }

    // ───────── průběh testu ─────────
    function startTest(pool, count, isRetry) {
        S.questions = buildQuestions(pool, S.settings, count);
        S.index = 0;
        S.isRetry = !!isRetry;
        S.scored = null;
        if (!S.questions.length) {
            showToast('Test se nepodařilo vytvořit.');
            return;
        }
        renderQuestion();
    }

    function afterAnswer() {
        const q = S.questions[S.index];
        q.answered = true;
        if (S.settings.instant) {
            renderQuestion();
        } else {
            goNext();
        }
    }

    function goNext() {
        if (S.index >= S.questions.length - 1) {
            renderResults();
            return;
        }
        S.index++;
        renderQuestion();
    }

    function answerMc(i) {
        const q = S.questions[S.index];
        if (q.answered) return;
        q.pickedIndex = i;
        q.userText = q.options[i].text;
        q.correct = !!q.options[i].correct;
        afterAnswer();
    }

    function answerTf(userSaysTrue) {
        const q = S.questions[S.index];
        if (q.answered) return;
        q.userTrue = userSaysTrue;
        q.correct = userSaysTrue === q.shown.isCorrect;
        q.userText = userSaysTrue ? q.shown.text : 'Označeno jako nepravda: ' + q.shown.text;
        afterAnswer();
    }

    function answerWritten(skip) {
        const q = S.questions[S.index];
        if (q.answered) return;
        const input = document.getElementById('test-written-input');
        const typed = skip ? '' : (input ? input.value : '');
        q.userText = typed.trim();
        q.correct = !skip && isWrittenCorrect(typed, q.answerText, S.settings.anyVariant);
        afterAnswer();
    }

    function setCount(value) {
        const max = S.cards.length;
        S.settings.count = Math.max(1, Math.min(max, Math.round(Number(value) || 1)));
        saveSettings();
        renderSetup();
    }

    // ───────── události ─────────
    function onClick(e) {
        const target = e.target.closest('button');
        if (!target || !root().contains(target)) return;

        if (target.dataset.switch) {
            const key = target.dataset.switch;
            S.settings[key] = !S.settings[key];
            saveSettings();
            renderSetup();
            return;
        }
        if (target.dataset.count) {
            setCount((Number(S.settings.count) || 1) + Number(target.dataset.count));
            return;
        }
        if (target.dataset.countSet) {
            setCount(Number(target.dataset.countSet));
            return;
        }
        if (target.dataset.opt !== undefined) {
            answerMc(Number(target.dataset.opt));
            return;
        }
        if (target.dataset.tf) {
            answerTf(target.dataset.tf === 'true');
            return;
        }

        switch (target.dataset.act) {
            case 'close':
                showView('view-uceni');
                break;
            case 'quit':
                if (window.confirm('Ukončit test? Průběh se neuloží.')) showView('view-uceni');
                break;
            case 'start':
                if (!validationMessage()) {
                    saveSettings();
                    startTest(S.cards, Number(S.settings.count));
                }
                break;
            case 'submit-written':
                answerWritten(false);
                break;
            case 'dont-know':
                answerWritten(true);
                break;
            case 'next':
                goNext();
                break;
            case 'new-test':
                renderSetup();
                window.scrollTo(0, 0);
                break;
            case 'retry-wrong': {
                const wrongCards = S.questions.filter(q => !q.correct).map(q => q.card);
                if (wrongCards.length) startTest(wrongCards, wrongCards.length, true);
                break;
            }
            default:
                break;
        }
    }

    function onChange(e) {
        if (e.target && e.target.id === 'test-count-input') setCount(e.target.value);
    }

    function onKeydown(e) {
        if (e.key !== 'Enter' || S.phase !== 'run') return;
        const q = S.questions[S.index];
        if (!q) return;
        if (q.answered && S.settings.instant) {
            e.preventDefault();
            goNext();
        } else if (q.type === 'written' && !q.answered && e.target && e.target.id === 'test-written-input') {
            e.preventDefault();
            answerWritten(false);
        }
    }

    function open() {
        if (typeof currentSet === 'undefined' || !currentSet) return;
        S.set = currentSet;
        S.cards = validCards(currentSet);
        if (!S.cards.length) {
            showToast('Sada nemá žádná slovíčka k testování.');
            return;
        }
        S.settings = loadSettings();
        if (!S.settings.count || S.settings.count > S.cards.length) {
            S.settings.count = Math.min(20, S.cards.length);
        }
        showView('view-test');
        renderSetup();
    }

    function init() {
        const container = root();
        if (!container) return;
        container.addEventListener('click', onClick);
        container.addEventListener('change', onChange);
        container.addEventListener('keydown', onKeydown);

        const openBtn = document.querySelector('.mode-btn[data-action="test"]');
        if (openBtn) openBtn.addEventListener('click', open);
    }

    window.LimudTest = {
        open,
        _internals: { norm, splitVariants, isWrittenCorrect, buildQuestions, shuffle, computeScore },
        _state: S
    };

    init();
})();