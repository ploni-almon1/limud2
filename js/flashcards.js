/* ============================================================
   LIMUD – KARTIČKY
   Dva režimy:
   • Základní  – otočíš kartičku a klikneš Nevím / Vím (počítá se skóre)
   • Pokročilé – opakování v rozestupech: Znovu / Těžké / Dobře / Snadné,
                 karta se vrací podle toho, jak dobře ji umíš
   Používá globály z app.js: currentSet, allSets, saveSets, showView,
   showToast, escapeHtml, isRtlText, getCardDisplayTag, getActiveCards,
   isViewingExternalSet, isHubFilteredSession.
   ============================================================ */
(function () {
    'use strict';

    const PREFS_KEY = 'limud_cards_prefs_v1';
    const MIN = 60 * 1000;
    const DAY = 24 * 60 * MIN;
    const LEARN_STEPS = [1, 10]; // minuty

    const DEFAULT_PREFS = {
        mode: 'advanced',
        frontSide: 'term',     // term | translation
        shuffle: false,        // jen základní režim
        newLimit: 20           // jen pokročilý režim (0 = všechny)
    };

    const S = {
        mode: 'advanced',
        prefs: Object.assign({}, DEFAULT_PREFS),
        queue: [],
        total: 0,
        cleared: 0,
        known: 0,
        unknown: 0,
        unknownCards: [],
        grades: { again: 0, hard: 0, good: 0, easy: 0 },
        history: [],
        flipped: false,
        finished: false,
        cramAll: false,
        review: false,          // souhrnné opakování ze všech sad
        deck: [],               // karty souhrnného opakování
        seen: new Map(),        // karta -> umím ji? (od vstupu do kartiček)
        points: 0
    };
    const GRADE_POINTS = { again: 0, hard: 2, good: 3, easy: 3 };

    const ICON_CLOSE = '<svg class="icon" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
    const ICON_GEAR = '<svg class="icon" viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';
    const ICON_UNDO = '<svg class="icon" viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
    const ICON_STAR = '<svg class="icon" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';

    const esc = (v) => escapeHtml(String(v == null ? '' : v));

    // ───────── nastavení ─────────
    function loadPrefs() {
        try {
            const raw = localStorage.getItem(PREFS_KEY);
            if (raw) return Object.assign({}, DEFAULT_PREFS, JSON.parse(raw));
        } catch (err) { /* nevadí */ }
        return Object.assign({}, DEFAULT_PREFS);
    }

    function savePrefs() {
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(S.prefs)); } catch (err) { /* nevadí */ }
    }

    function shuffle(list) {
        const a = list.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    // ───────── opakování v rozestupech ─────────
    function blankSrs() {
        return { phase: 'new', step: 0, interval: 0, ease: 2.5, due: 0, reps: 0, lapses: 0 };
    }

    function getSrs(card) {
        return Object.assign(blankSrs(), card && card.srs ? card.srs : {});
    }

    function schedule(prev, grade, now) {
        const s = Object.assign(blankSrs(), prev || {});
        const out = Object.assign({}, s);
        out.reps = s.reps + 1;

        if (s.phase === 'new' || s.phase === 'learn') {
            if (grade === 'again') {
                out.phase = 'learn';
                out.step = 0;
                out.due = now + LEARN_STEPS[0] * MIN;
            } else if (grade === 'hard') {
                out.phase = 'learn';
                out.step = s.phase === 'new' ? 0 : s.step;
                out.due = now + 5 * MIN;
            } else if (grade === 'good') {
                const nextStep = (s.phase === 'new' ? 0 : s.step) + 1;
                if (nextStep < LEARN_STEPS.length) {
                    out.phase = 'learn';
                    out.step = nextStep;
                    out.due = now + LEARN_STEPS[nextStep] * MIN;
                } else {
                    out.phase = 'review';
                    out.step = 0;
                    out.interval = Math.max(1, s.interval || 1);
                    out.due = now + out.interval * DAY;
                }
            } else {
                out.phase = 'review';
                out.step = 0;
                out.interval = Math.max(4, s.interval || 0);
                out.due = now + out.interval * DAY;
            }
        } else {
            if (grade === 'again') {
                out.phase = 'learn';
                out.step = 0;
                out.lapses = s.lapses + 1;
                out.ease = Math.max(1.3, s.ease - 0.2);
                out.interval = Math.max(1, Math.round(s.interval * 0.5));
                out.due = now + LEARN_STEPS[0] * MIN;
            } else if (grade === 'hard') {
                out.ease = Math.max(1.3, s.ease - 0.15);
                out.interval = Math.max(s.interval + 1, Math.round(s.interval * 1.2));
                out.due = now + out.interval * DAY;
            } else if (grade === 'good') {
                out.interval = Math.max(s.interval + 1, Math.round(s.interval * s.ease));
                out.due = now + out.interval * DAY;
            } else {
                out.ease = s.ease + 0.15;
                out.interval = Math.max(s.interval + 2, Math.round(s.interval * s.ease * 1.3));
                out.due = now + out.interval * DAY;
            }
        }
        return out;
    }

    function plural(n, one, few, many) {
        if (n === 1) return one;
        if (n >= 2 && n <= 4) return few;
        return many;
    }

    function formatDelay(ms) {
        if (ms < 60 * MIN) return '≤' + Math.max(1, Math.round(ms / MIN)) + ' min';
        if (ms < DAY) {
            const h = Math.round(ms / (60 * MIN));
            return h + ' h';
        }
        const days = Math.round(ms / DAY);
        if (days < 31) return days + ' ' + plural(days, 'den', 'dny', 'dní');
        if (days < 365) {
            const m = Math.round(days / 30);
            return m + ' ' + plural(m, 'měsíc', 'měsíce', 'měsíců');
        }
        const y = Math.round((days / 365) * 10) / 10;
        return String(y).replace('.', ',') + ' r.';
    }

    function previewLabel(card, grade) {
        const now = Date.now();
        const next = schedule(card.srs, grade, now);
        return formatDelay(next.due - now);
    }

    // ───────── práce s původní kartou (uložení) ─────────
    function findInSet(card) {
        const set = allSets.find(s => s.id === card.sourceSetId);
        if (!set) return null;
        return set.cards.find(c => c.term === card.term && c.translation === card.translation) || null;
    }

    function resolveOriginal(card) {
        if (S.review) return findInSet(card);
        if (typeof isViewingExternalSet !== 'undefined' && isViewingExternalSet) return null;
        if (typeof isHubFilteredSession !== 'undefined' && isHubFilteredSession) {
            return findInSet(card);
        }
        return card;
    }

    function persist(card) {
        const orig = resolveOriginal(card);
        if (!orig) { window.LimudProgress?.saveExternal(); return; }
        if (orig !== card) {
            orig.srs = card.srs ? Object.assign({}, card.srs) : null;
            orig.leitnerBox = card.leitnerBox;
            orig.lastReviewed = card.lastReviewed;
            orig.starred = card.starred;
            orig.scoredDay = card.scoredDay;
        }
        try { saveSets(allSets); } catch (err) { console.error('Uložení kartiček selhalo:', err); }
    }

    // ───────── sestavení fronty ─────────
    // Základní režim taky plánuje opakování: Nevím = hned, nové Vím = zítra.
    function scheduleBasic(prev, isKnown, now) {
        const s = Object.assign(blankSrs(), prev || {});
        if (!isKnown) return Object.assign(schedule(s, 'again', now), { due: now });
        if (s.phase !== 'review') {
            return Object.assign(s, { phase: 'review', step: 0, interval: Math.max(1, s.interval), due: now + DAY, reps: s.reps + 1 });
        }
        return s.due <= now ? schedule(s, 'good', now) : s; // předčasné opakování termín neposouvá
    }

    // ───────── body ─────────
    // Jen vlastní sady a každé slovíčko nejvýš jednou denně. Vrací přidělené body.
    function award(card, points) {
        window.LimudScore?.markDay?.(); // každá odpověď = dnes se učil
        const orig = resolveOriginal(card);
        const today = new Date().toDateString();
        if (!points || !orig || orig.scoredDay === today || !window.LimudScore) return 0;
        card.scoredDay = today;
        S.points += points;
        window.LimudScore.addCardPoints(points);
        return points;
    }

    function baseCards() {
        if (S.review) return S.deck;
        const list = typeof getActiveCards === 'function' ? getActiveCards() : (currentSet ? currentSet.cards : []);
        return (list || []).filter(c => c && String(c.term || '').trim() && String(c.translation || '').trim());
    }

    function buildQueue(cards) {
        if (S.mode === 'basic') {
            return S.prefs.shuffle ? shuffle(cards) : cards.slice();
        }
        if (S.cramAll) return shuffle(cards);

        const now = Date.now();
        const isNew = (c) => !c.srs || c.srs.phase === 'new';
        const dueLearning = cards
            .filter(c => !isNew(c) && c.srs.phase === 'learn' && c.srs.due <= now)
            .sort((a, b) => a.srs.due - b.srs.due);
        const dueReview = shuffle(cards.filter(c => !isNew(c) && c.srs.phase === 'review' && c.srs.due <= now));
        let fresh = shuffle(cards.filter(isNew));
        if (S.prefs.newLimit > 0 && !S.review) fresh = fresh.slice(0, S.prefs.newLimit);
        return dueLearning.concat(dueReview, fresh);
    }

    function startSession(cards) {
        S.queue = buildQueue(cards);
        S.total = S.queue.length;
        S.cleared = 0;
        S.known = 0;
        S.unknown = 0;
        S.unknownCards = [];
        S.grades = { again: 0, hard: 0, good: 0, easy: 0 };
        S.history = [];
        S.flipped = false;
        S.finished = false;
        render();
    }

    function root() {
        return document.getElementById('fc-root');
    }

    // ───────── vykreslení ─────────
    function faceText(card, side) {
        return side === 'term' ? card.term : card.translation;
    }

    function cardFaceHtml(card) {
        const frontSide = S.prefs.frontSide === 'translation' ? 'translation' : 'term';
        const backSide = frontSide === 'term' ? 'translation' : 'term';
        const frontText = faceText(card, frontSide);
        const backText = faceText(card, backSide);
        const tag = getCardDisplayTag(card, false);
        const isNew = S.mode === 'advanced' && (!card.srs || card.srs.phase === 'new');

        const badge = isNew ? '<span class="fc-badge">Nová</span>' : '';
        const tagHtml = tag && frontSide === 'term' ? `<span class="pos-tag fc-tag">${esc(tag)}</span>` : '';
        const ctx = card.context ? `<div class="fc-context" dir="auto">${esc(card.context)}</div>` : '';

        return `
            <div class="fc-card ${S.flipped ? 'is-flipped' : ''}" id="fc-card" role="button" tabindex="0" aria-label="Otočit kartičku">
                <div class="fc-card-inner">
                    <div class="fc-face fc-front">
                        ${badge}
                        <button type="button" class="fc-star ${card.starred ? 'is-starred' : ''}" data-act="star" aria-label="Označit hvězdičkou">${ICON_STAR}</button>
                        <div class="fc-text" dir="auto">${esc(frontText)}</div>
                        ${tagHtml}
                        <span class="fc-hint">Klepnutím otočíš</span>
                    </div>
                    <div class="fc-face fc-back">
                        <button type="button" class="fc-star ${card.starred ? 'is-starred' : ''}" data-act="star" aria-label="Označit hvězdičkou">${ICON_STAR}</button>
                        <div class="fc-text" dir="auto">${esc(backText)}</div>
                        ${ctx}
                        <span class="fc-hint">Klepnutím vrátíš zpět</span>
                    </div>
                </div>
            </div>`;
    }

    function topbarHtml() {
        const shown = Math.min(S.cleared + 1, Math.max(S.total, 1));
        const pct = S.total ? Math.round((S.cleared / S.total) * 100) : 0;
        return `
            <div class="fc-topbar">
                <button type="button" class="fc-icon-btn" data-act="close" aria-label="Zavřít">${ICON_CLOSE}</button>
                <div class="fc-counter">${S.finished ? S.total : shown} / ${S.total}</div>
                <button type="button" class="fc-icon-btn" data-act="settings" aria-label="Nastavení kartiček">${ICON_GEAR}</button>
            </div>
            <div class="fc-progress"><span style="width:${S.finished ? 100 : pct}%"></span></div>`;
    }

    function render() {
        if (S.finished || !S.queue.length) {
            S.finished = true;
            renderFinished();
            return;
        }
        const card = S.queue[0];
        let actions;

        if (S.mode === 'basic') {
            actions = `
                <div class="fc-actions fc-actions-basic">
                    <button type="button" class="fc-undo ${S.history.length ? '' : 'is-disabled'}" data-act="undo" aria-label="Zpět">${ICON_UNDO}</button>
                    <button type="button" class="fc-answer is-dont" data-act="dont">Nevím</button>
                    <button type="button" class="fc-answer is-know" data-act="know">Vím</button>
                </div>`;
        } else {
            const grades = [
                ['again', 'Znovu'],
                ['hard', 'Těžké'],
                ['good', 'Dobře'],
                ['easy', 'Snadné']
            ];
            actions = `
                <div class="fc-actions fc-actions-adv">
                    <div class="fc-grade-row">
                        ${grades.map(([key, label]) => `
                            <div class="fc-grade-col">
                                <button type="button" class="fc-grade is-${key}" data-grade="${key}">${label}</button>
                                <span class="fc-grade-when">${previewLabel(card, key)}</span>
                            </div>`).join('')}
                    </div>
                    <button type="button" class="fc-undo-link ${S.history.length ? '' : 'is-disabled'}" data-act="undo">${ICON_UNDO}<span>Vrátit poslední</span></button>
                </div>`;
        }

        const counters = S.mode === 'basic' ? `
            <div class="fc-counters">
                <span class="fc-count is-dont" title="Nevím">${S.unknown}</span>
                <span class="fc-count is-know" title="Vím">${S.known}</span>
            </div>` : '';

        root().innerHTML = `
            ${topbarHtml()}
            ${counters}
            <div class="fc-stage">${cardFaceHtml(card)}</div>
            ${actions}`;
        window.scrollTo(0, 0);
    }

    function nextDueSummary(cards) {
        const now = Date.now();
        const upcoming = cards
            .filter(c => c.srs && c.srs.phase !== 'new' && c.srs.due > now)
            .map(c => c.srs.due - now);
        if (!upcoming.length) return '';
        return 'Další karta se ti vrátí za ' + formatDelay(Math.min.apply(null, upcoming)).replace('≤', '') + '.';
    }

    function renderFinished() {
        const cards = baseCards();
        let title;
        let body;
        let buttons;

        if (S.mode === 'basic') {
            const total = S.known + S.unknown;
            title = total ? 'Kolo dokončeno!' : 'Žádné kartičky';
            body = `
                <div class="fc-sum-row">
                    <div class="fc-sum is-dont"><b>${S.unknown}</b><span>Nevím</span></div>
                    <div class="fc-sum is-know"><b>${S.known}</b><span>Vím</span></div>
                </div>`;
            buttons = `
                ${S.unknownCards.length ? `<button type="button" class="fc-primary" data-act="retry-unknown">Procvičit, co nevím (${S.unknownCards.length})</button>` : ''}
                <button type="button" class="${S.unknownCards.length ? 'fc-secondary' : 'fc-primary'}" data-act="restart">Začít znovu</button>
                <button type="button" class="fc-secondary" data-act="close">${S.review ? 'Zpět na přehled' : 'Zpět na sadu'}</button>`;
        } else {
            const answered = S.grades.again + S.grades.hard + S.grades.good + S.grades.easy;
            title = answered ? 'Hotovo na dnes!' : 'Nic k opakování';
            const next = nextDueSummary(cards);
            body = answered ? `
                <div class="fc-sum-grid">
                    <div class="fc-sum is-again"><b>${S.grades.again}</b><span>Znovu</span></div>
                    <div class="fc-sum is-hard"><b>${S.grades.hard}</b><span>Těžké</span></div>
                    <div class="fc-sum is-good"><b>${S.grades.good}</b><span>Dobře</span></div>
                    <div class="fc-sum is-easy"><b>${S.grades.easy}</b><span>Snadné</span></div>
                </div>
                <p class="fc-finished-note">${esc(next)}</p>` : `
                <p class="fc-finished-note">Teď tu nejsou žádné karty, které by měly přijít na řadu. ${esc(next)}</p>`;
            buttons = `
                <button type="button" class="fc-primary" data-act="cram">Procvičit všechny karty</button>
                <button type="button" class="fc-secondary" data-act="close">${S.review ? 'Zpět na přehled' : 'Zpět na sadu'}</button>`;
        }

        root().innerHTML = `
            ${topbarHtml()}
            <div class="fc-finished">
                <h1 class="fc-finished-title">${title}</h1>
                ${body}
                <div class="fc-finished-actions">${buttons}</div>
            </div>`;
        window.scrollTo(0, 0);
    }

    // ───────── odpovědi ─────────
    function snapshot(card) {
        return {
            card,
            srs: card.srs ? Object.assign({}, card.srs) : null,
            leitnerBox: card.leitnerBox,
            lastReviewed: card.lastReviewed,
            queue: S.queue.slice(),
            cleared: S.cleared,
            known: S.known,
            unknown: S.unknown,
            unknownCards: S.unknownCards.slice(),
            scoredDay: card.scoredDay,
            seen: new Map(S.seen),
            awarded: 0,
            grades: Object.assign({}, S.grades)
        };
    }

    function answerBasic(isKnown) {
        const card = S.queue[0];
        if (!card) return;
        const snap = snapshot(card);
        S.history.push(snap);
        snap.awarded = award(card, isKnown ? 3 : 0);
        S.seen.set(card, isKnown);
        card.srs = scheduleBasic(card.srs, isKnown, Date.now());

        S.queue.shift();
        S.cleared++;
        if (isKnown) {
            S.known++;
        } else {
            S.unknown++;
            S.unknownCards.push(card);
        }

        const box = Number(card.leitnerBox) >= 1 ? Number(card.leitnerBox) : 1;
        const maxBox = typeof LEITNER_MAX_BOX !== 'undefined' ? LEITNER_MAX_BOX : 4;
        card.leitnerBox = isKnown ? Math.min(maxBox, box + 1) : 1;
        card.lastReviewed = Date.now();
        persist(card);

        S.flipped = false;
        render();
    }

    function answerGrade(grade) {
        const card = S.queue[0];
        if (!card) return;
        const snap = snapshot(card);
        S.history.push(snap);
        snap.awarded = award(card, GRADE_POINTS[grade]);
        S.seen.set(card, grade !== 'again');

        const now = Date.now();
        card.srs = schedule(card.srs, grade, now);
        card.lastReviewed = now;
        S.grades[grade]++;
        persist(card);

        S.queue.shift();
        if (card.srs.phase === 'review') {
            S.cleared++;
        } else {
            const offset = grade === 'again' ? 2 : (grade === 'hard' ? 4 : 7);
            S.queue.splice(Math.min(offset, S.queue.length), 0, card);
        }

        S.flipped = false;
        render();
    }

    function undo() {
        const snap = S.history.pop();
        if (!snap) return;
        snap.card.srs = snap.srs;
        snap.card.leitnerBox = snap.leitnerBox;
        snap.card.lastReviewed = snap.lastReviewed;
        snap.card.scoredDay = snap.scoredDay;
        if (snap.awarded) {
            S.points -= snap.awarded;
            window.LimudScore.addCardPoints(-snap.awarded);
        }
        S.seen = snap.seen;
        persist(snap.card);

        S.queue = snap.queue;
        S.cleared = snap.cleared;
        S.known = snap.known;
        S.unknown = snap.unknown;
        S.unknownCards = snap.unknownCards;
        S.grades = snap.grades;
        S.finished = false;
        S.flipped = false;
        render();
    }

    function toggleStar() {
        const card = S.queue[0];
        if (!card) return;
        card.starred = !card.starred;
        persist(card);
        document.querySelectorAll('#fc-root .fc-star').forEach(b => b.classList.toggle('is-starred', !!card.starred));
    }

    // ───────── okna (výběr režimu, nastavení) ─────────
    function closeSheet() {
        const el = document.getElementById('fc-sheet-backdrop');
        if (el) el.remove();
    }

    // ───────── souhrn při odchodu ─────────
    function showSummary() {
        const total = S.seen.size;
        if (!total) return;
        const known = Array.from(S.seen.values()).filter(Boolean).length;
        const own = S.review || isHubFilteredSession || !isViewingExternalSet;
        const note = !own ? 'U sad mimo tvou knihovnu se body zatím nepočítají.'
            : (S.points ? '' : 'Body se za každé slovíčko počítají jednou denně.');
        const box = document.createElement('div');
        box.className = 'modal';
        box.innerHTML = `
            <div class="modal-card" role="dialog" aria-modal="true" aria-label="Tvoje skóre">
                <div class="test-score-card" style="margin: 0 0 14px;">
                    <div class="test-score-main">+${S.points} <span>bodů</span></div>
                    <div class="test-score-sub">Umíš ${known} z ${total} procvičených</div>
                    <div class="test-score-note">Celkem máš ${window.LimudScore.get().score.toLocaleString('cs-CZ')} bodů. ${note}</div>
                </div>
                <button type="button" class="fc-start">Pokračovat</button>
            </div>`;
        box.querySelector('button').addEventListener('click', () => box.remove());
        document.body.appendChild(box);
        S.seen = new Map();
        S.points = 0;
    }

    function openReview() {
        const due = getDueCards();
        if (!due.length) {
            showToast('Teď nemáš nic k opakování.');
            return;
        }
        S.prefs = loadPrefs();
        S.review = true;
        S.deck = shuffle(due);
        S.mode = S.prefs.mode === 'basic' ? 'basic' : 'advanced';
        S.cramAll = false;
        S.seen = new Map();
        S.points = 0;
        showView('view-cards');
        startSession(S.deck);
    }

    function openChooser() {
        if (!currentSet) return;
        S.review = false;
        const cards = baseCards();
        if (!cards.length) {
            showToast('Sada nemá žádná slovíčka.');
            return;
        }
        S.prefs = loadPrefs();
        let selected = S.prefs.mode === 'basic' ? 'basic' : 'advanced';
        closeSheet();

        const backdrop = document.createElement('div');
        backdrop.id = 'fc-sheet-backdrop';
        backdrop.className = 'fc-sheet-backdrop';
        backdrop.innerHTML = `
            <div class="fc-sheet" role="dialog" aria-modal="true" aria-label="Vyber režim kartiček">
                <div class="fc-sheet-handle"></div>
                <h2 class="fc-sheet-title">Vyber režim kartiček</h2>
                <button type="button" class="fc-mode-option" data-pick="basic">
                    <strong>Základní</strong>
                    <span>Klasické otáčení kartiček. Otočíš kartičku a klikneš na Vím nebo Nevím, ukazuje se ti skóre. Dobré na první seznámení se slovíčky.</span>
                </button>
                <button type="button" class="fc-mode-option" data-pick="advanced">
                    <strong>Pokročilé (opakování v rozestupech)</strong>
                    <span>Čtyři úrovně: Znovu, Těžké, Dobře, Snadné. Co neumíš, se vrací brzy, co umíš, až za delší dobu. Nejlepší na dlouhodobé učení.</span>
                </button>
                <button type="button" class="fc-start" data-act="start">Začít</button>
            </div>`;
        document.body.appendChild(backdrop);

        const sync = () => {
            backdrop.querySelectorAll('.fc-mode-option').forEach(btn => {
                btn.classList.toggle('is-selected', btn.dataset.pick === selected);
            });
        };
        sync();

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) {
                closeSheet();
                return;
            }
            const pick = e.target.closest('[data-pick]');
            if (pick) {
                selected = pick.dataset.pick;
                sync();
                return;
            }
            if (e.target.closest('[data-act="start"]')) {
                S.prefs.mode = selected;
                savePrefs();
                closeSheet();
                begin(selected);
            }
        });
    }

    function openSettings() {
        closeSheet();
        const backdrop = document.createElement('div');
        backdrop.id = 'fc-sheet-backdrop';
        backdrop.className = 'fc-sheet-backdrop';

        const front = S.prefs.frontSide === 'translation' ? 'translation' : 'term';
        const limit = Number(S.prefs.newLimit);

        backdrop.innerHTML = `
            <div class="fc-sheet" role="dialog" aria-modal="true" aria-label="Nastavení kartiček">
                <div class="fc-sheet-handle"></div>
                <h2 class="fc-sheet-title">Nastavení kartiček</h2>

                <div class="fc-set-group">
                    <div class="fc-set-label">Na přední straně zobrazit</div>
                    <div class="fc-seg">
                        <button type="button" class="${front === 'term' ? 'is-active' : ''}" data-front="term">Pojem</button>
                        <button type="button" class="${front === 'translation' ? 'is-active' : ''}" data-front="translation">Překlad</button>
                    </div>
                </div>

                ${S.mode === 'basic' ? `
                <div class="fc-set-group fc-set-row">
                    <div>
                        <div class="fc-set-label">Zamíchat pořadí</div>
                        <div class="fc-set-hint">Kartičky přijdou v náhodném pořadí.</div>
                    </div>
                    <button type="button" class="test-switch ${S.prefs.shuffle ? 'is-on' : ''}" role="switch" aria-checked="${!!S.prefs.shuffle}" data-toggle="shuffle"><span class="test-switch-knob"></span></button>
                </div>` : `
                <div class="fc-set-group">
                    <div class="fc-set-label">Nových karet v jedné relaci</div>
                    <div class="fc-seg">
                        ${[10, 20, 50, 0].map(n => `<button type="button" class="${limit === n ? 'is-active' : ''}" data-limit="${n}">${n === 0 ? 'Všechny' : n}</button>`).join('')}
                    </div>
                </div>`}

                <button type="button" class="fc-start" data-act="apply">Použít a začít znovu</button>
            </div>`;
        document.body.appendChild(backdrop);

        const draft = Object.assign({}, S.prefs);

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) {
                closeSheet();
                return;
            }
            const frontBtn = e.target.closest('[data-front]');
            if (frontBtn) {
                draft.frontSide = frontBtn.dataset.front;
                backdrop.querySelectorAll('[data-front]').forEach(b => b.classList.toggle('is-active', b === frontBtn));
                return;
            }
            const limitBtn = e.target.closest('[data-limit]');
            if (limitBtn) {
                draft.newLimit = Number(limitBtn.dataset.limit);
                backdrop.querySelectorAll('[data-limit]').forEach(b => b.classList.toggle('is-active', b === limitBtn));
                return;
            }
            const toggle = e.target.closest('[data-toggle="shuffle"]');
            if (toggle) {
                draft.shuffle = !draft.shuffle;
                toggle.classList.toggle('is-on', draft.shuffle);
                toggle.setAttribute('aria-checked', String(draft.shuffle));
                return;
            }
            if (e.target.closest('[data-act="apply"]')) {
                S.prefs = draft;
                savePrefs();
                closeSheet();
                S.cramAll = false;
                startSession(baseCards());
            }
        });
    }

    function begin(mode) {
        S.review = false;
        S.seen = new Map();
        S.points = 0;
        S.mode = mode;
        S.cramAll = false;
        const cards = baseCards();
        if (!cards.length) {
            showToast('Sada nemá žádná slovíčka.');
            return;
        }
        showView('view-cards');
        startSession(cards);
    }

    // ───────── události ─────────
    function onClick(e) {
        const gradeBtn = e.target.closest('[data-grade]');
        if (gradeBtn) {
            answerGrade(gradeBtn.dataset.grade);
            return;
        }

        const actBtn = e.target.closest('[data-act]');
        if (actBtn) {
            switch (actBtn.dataset.act) {
                case 'close': showView(S.review ? 'view-prehled' : 'view-uceni'); return;
                case 'settings': openSettings(); return;
                case 'know': answerBasic(true); return;
                case 'dont': answerBasic(false); return;
                case 'undo': undo(); return;
                case 'star': e.stopPropagation(); toggleStar(); return;
                case 'restart':
                    S.cramAll = false;
                    startSession(baseCards());
                    return;
                case 'retry-unknown': {
                    const again = S.unknownCards.slice();
                    S.queue = S.prefs.shuffle ? shuffle(again) : again;
                    S.total = S.queue.length;
                    S.cleared = 0;
                    S.known = 0;
                    S.unknown = 0;
                    S.unknownCards = [];
                    S.history = [];
                    S.flipped = false;
                    S.finished = false;
                    render();
                    return;
                }
                case 'cram':
                    S.cramAll = true;
                    startSession(baseCards());
                    return;
                default: return;
            }
        }

        const card = e.target.closest('#fc-card');
        if (card) {
            S.flipped = !S.flipped;
            card.classList.toggle('is-flipped', S.flipped);
        }
    }

    function onKeydown(e) {
        if (!document.getElementById('view-cards').classList.contains('active')) return;
        if (document.getElementById('fc-sheet-backdrop')) return;
        if (S.finished) return;

        if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            S.flipped = !S.flipped;
            const el = document.getElementById('fc-card');
            if (el) el.classList.toggle('is-flipped', S.flipped);
        } else if (S.mode === 'basic') {
            if (e.key === 'ArrowRight') answerBasic(true);
            else if (e.key === 'ArrowLeft') answerBasic(false);
        } else {
            const map = { '1': 'again', '2': 'hard', '3': 'good', '4': 'easy' };
            if (map[e.key]) answerGrade(map[e.key]);
        }
    }

    function init() {
        const container = root();
        if (!container) return;
        container.addEventListener('click', onClick);
        document.addEventListener('keydown', onKeydown);

        const openBtn = document.querySelector('.mode-btn[data-action="cards"]');
        if (openBtn) openBtn.addEventListener('click', openChooser);

        // souhrn se ukáže při jakémkoli odchodu z kartiček (křížek, Zpět, menu)
        const view = document.getElementById('view-cards');
        new MutationObserver(() => {
            if (!view.classList.contains('active')) showSummary();
        }).observe(view, { attributes: true, attributeFilter: ['class'] });
    }

    window.LimudCards = {
        openChooser,
        openReview,
        reviewDeck: () => (S.review && document.getElementById('view-cards').classList.contains('active') ? S.deck : null),
        isReview: () => S.review,
        _state: S,
        _internals: { schedule, formatDelay, previewLabel, blankSrs }
    };

    init();
})();