// === 0. FIREBASE KONFIGURACE ===
const firebaseConfig = {
    apiKey: "AIzaSyDRsqPiUTTyZBlEYOwtDrCCdZQhqmG9_l4",
    authDomain: "limud-ef5f4.firebaseapp.com",
    projectId: "limud-ef5f4",
    storageBucket: "limud-ef5f4.firebasestorage.app",
    messagingSenderId: "510427739786",
    appId: "1:510427739786:web:ab79200fa1ff9294a41f73",
    measurementId: "G-7S7H1HREZW"
};

let auth = null;
let db = null;
let currentUser = null;
let unsubscribeUserDoc = null;
let unsubscribeFollowRequests = null;
let pendingFollowRequests = [];
let followRequestsFirstSnapshot = true;
let cloudSyncTimer = null;

if (typeof firebase !== 'undefined') {
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    db = firebase.firestore();
    try { firebase.analytics(); } catch {}
}

// === 0B. SLOVNÍ DRUHY A HEBREJSKÉ BINJANY ===
const POS_OPTIONS = [
    { key: 'noun', label: 'Podstatné jméno', abbr: 'podst. jm.' },
    { key: 'verb', label: 'Sloveso', abbr: 'sloveso' },
    { key: 'adj', label: 'Přídavné jméno', abbr: 'příd. jm.' },
    { key: 'pron', label: 'Zájmeno', abbr: 'záj.' },
    { key: 'num', label: 'Číslovka', abbr: 'čísl.' },
    { key: 'adv', label: 'Příslovce', abbr: 'přísl.' },
    { key: 'prep', label: 'Předložka', abbr: 'předl.' },
    { key: 'conj', label: 'Spojka', abbr: 'spoj.' },
    { key: 'part', label: 'Částice', abbr: 'část.' },
    { key: 'interj', label: 'Citoslovce', abbr: 'citosl.' }
];

const BINYAN_OPTIONS = [
    { key: 'paal', label: "Pa'al (Kal) – פָּעַל", tag: "Pa'al" },
    { key: 'piel', label: "Pi'el – פִּעֵל", tag: "Pi'el" },
    { key: 'hitpael', label: "Hitpa'el – הִתְפַּעֵל", tag: "Hitpa'el" },
    { key: 'hifil', label: "Hif'il – הִפְעִיל", tag: "Hif'il" },
    { key: 'nifal', label: "Nif'al – נִפְעַל", tag: "Nif'al" },
    { key: 'pual', label: "Pu'al – פֻּעַל", tag: "Pu'al" },
    { key: 'hufal', label: "Huf'al – הֻפְעַל", tag: "Huf'al" }
];

const GENDER_OPTIONS = [
    { key: 'm', label: 'Mužský rod', abbr: 'm.', exportText: 'mužský rod' },
    { key: 'f', label: 'Ženský rod', abbr: 'ž.', exportText: 'ženský rod' },
    { key: 'n', label: 'Střední rod', abbr: 'stř.', exportText: 'střední rod' },
    { key: 'mf', label: 'Mužský i ženský', abbr: 'm./ž.', exportText: 'mužský i ženský rod' }
];

function getGenderOption(key) {
    return GENDER_OPTIONS.find(g => g.key === key) || null;
}

function normalizeSrs(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const phase = ['new', 'learn', 'review'].includes(raw.phase) ? raw.phase : 'new';
    return {
        phase,
        step: Math.max(0, Number(raw.step) || 0),
        interval: Math.max(0, Number(raw.interval) || 0),
        ease: Math.min(4, Math.max(1.3, Number(raw.ease) || 2.5)),
        due: Number(raw.due) || 0,
        reps: Math.max(0, Number(raw.reps) || 0),
        lapses: Math.max(0, Number(raw.lapses) || 0)
    };
}

function normalizeGender(raw) {
    const key = String(raw || '').trim();
    return GENDER_OPTIONS.some(g => g.key === key) ? key : '';
}

function stripDiacriticsLower(text) {
    return String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Rozpozná rod z textu importu: "mužský rod", "ženský", "m.", "ž.", "stř.", "זכר", "נקבה", "m/ž" ...
function resolveGenderByText(raw) {
    const q = stripDiacriticsLower(raw).replace(/[.,;()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!q) return '';
    const hasHebM = q.includes('זכר');
    const hasHebF = q.includes('נקבה');
    const hasM = /(^|\s)(muzsk\w*|masc\w*|m|mr)(\s|$)/.test(q) || hasHebM;
    const hasF = /(^|\s)(zensk\w*|fem\w*|f|z|zr)(\s|$)/.test(q) || hasHebF;
    const hasN = /(^|\s)(stredn\w*|neutr\w*|str|sr)(\s|$)/.test(q);
    const both = /(^|\s)oboj\w*(\s|$)/.test(q) || /(^|\s)m\s*[\/&]\s*[zf](\s|$)/.test(q) || /(^|\s)[zf]\s*[\/&]\s*m(\s|$)/.test(q);
    if (both || (hasM && hasF)) return 'mf';
    if (hasM) return 'm';
    if (hasF) return 'f';
    if (hasN) return 'n';
    return '';
}

function stripGenderWords(raw) {
    return stripDiacriticsLower(raw)
        .replace(/[.,;()]/g, ' ')
        .replace(/זכר|נקבה/g, ' ')
        .replace(/(^|\s)(muzsk\w*|zensk\w*|stredn\w*|masc\w*|fem\w*|neutr\w*|oboj\w*|rod|r|m|f|z|zr|mr|str|sr|i|a)(?=\s|$)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function getPosOption(key) {
    return POS_OPTIONS.find(p => p.key === key) || null;
}

function getBinyanOption(key) {
    return BINYAN_OPTIONS.find(b => b.key === key) || null;
}

function resolvePosByText(raw) {
    if (!raw) return '';
    const q = String(raw).trim().toLowerCase().replace(/[.]/g, '');
    if (!q) return '';
    const map = {
        'podst jm': 'noun', 'podstatne jmeno': 'noun', 'podstatné jméno': 'noun', 'noun': 'noun', 'n': 'noun', 'שׁם עצם': 'noun', 'שם עצם': 'noun',
        'sloveso': 'verb', 'verb': 'verb', 'v': 'verb', 'פועל': 'verb', 'פֹּעַל': 'verb',
        'prid jm': 'adj', 'příd jm': 'adj', 'pridavne jmeno': 'adj', 'přídavné jméno': 'adj', 'adj': 'adj', 'תואר': 'adj', 'תֹּאַר': 'adj',
        'zajmeno': 'pron', 'zájmeno': 'pron', 'zaj': 'pron', 'záj': 'pron', 'pron': 'pron', 'כינוי': 'pron',
        'cislovka': 'num', 'číslovka': 'num', 'cisl': 'num', 'čísl': 'num', 'num': 'num', 'מספר': 'num',
        'prislovce': 'adv', 'příslovce': 'adv', 'prisl': 'adv', 'přísl': 'adv', 'adv': 'adv', 'תואר הפועל': 'adv',
        'predlozka': 'prep', 'předložka': 'prep', 'predl': 'prep', 'předl': 'prep', 'prep': 'prep', 'מילת יחס': 'prep',
        'spojka': 'conj', 'spoj': 'conj', 'conj': 'conj', 'מילת חיבור': 'conj',
        'castice': 'part', 'částice': 'part', 'cast': 'part', 'část': 'part', 'part': 'part',
        'citoslovce': 'interj', 'citosl': 'interj', 'interj': 'interj', 'מילת קריאה': 'interj'
    };
    const norm = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return map[q] || map[norm] || '';
}

function resolveBinyanByText(raw) {
    if (!raw) return '';
    const q = String(raw).trim().toLowerCase().replace(/[’'׳]/g, "'");
    if (!q) return '';
    const map = {
        "pa'al": 'paal', 'paal': 'paal', 'kal': 'paal', 'qal': 'paal', 'פעל': 'paal', 'פָּעַל': 'paal',
        "pi'el": 'piel', 'piel': 'piel', 'פיעל': 'piel', 'פִּעֵל': 'piel',
        "hitpa'el": 'hitpael', 'hitpael': 'hitpael', 'התפעל': 'hitpael', 'הִתְפַּעֵל': 'hitpael',
        "hif'il": 'hifil', 'hifil': 'hifil', 'hiphil': 'hifil', 'הפעיל': 'hifil', 'הִפְעִיל': 'hifil',
        "nif'al": 'nifal', 'nifal': 'nifal', 'niphal': 'nifal', 'נפעל': 'nifal', 'נִפְעַל': 'nifal',
        "pu'al": 'pual', 'pual': 'pual', 'פועל (סביל)': 'pual', 'פֻּעַל': 'pual',
        "huf'al": 'hufal', 'hufal': 'hufal', 'hofal': 'hufal', 'הופעל': 'hufal', 'הֻפְעַל': 'hufal'
    };
    if (map[q]) return map[q];
    for (const [k, v] of Object.entries(map)) {
        if (q.includes(k) && k.length >= 4) return v;
    }
    return '';
}

function getCardDisplayTag(card, hidePos = false) {
    if (!card || hidePos) return '';
    const pos = card.pos || '';
    const binyan = card.binyan || '';

    if (pos === 'verb') {
        if (binyan) {
            const bOpt = getBinyanOption(binyan);
            return bOpt ? bOpt.tag : binyan;
        }
        const pOpt = getPosOption('verb');
        return pOpt ? pOpt.abbr : 'sloveso';
    }

    if (binyan) {
        const bOpt = getBinyanOption(binyan);
        return bOpt ? bOpt.tag : binyan;
    }

    if (pos) {
        const pOpt = getPosOption(pos);
        const base = pOpt ? pOpt.abbr : pos;
        const gOpt = pos === 'noun' ? getGenderOption(card.gender) : null;
        return gOpt ? `${base} · ${gOpt.abbr}` : base;
    }

    const gOnly = getGenderOption(card.gender);
    return gOnly ? gOnly.abbr : '';
}

function formatCardMetaForExport(card) {
    const parts = [];
    if (card.pos) {
        const pOpt = getPosOption(card.pos);
        parts.push(pOpt ? pOpt.abbr : card.pos);
    }
    if (card.binyan) {
        const bOpt = getBinyanOption(card.binyan);
        parts.push(bOpt ? bOpt.tag : card.binyan);
    }
    const gOpt = getGenderOption(card.gender);
    if (gOpt) parts.push(gOpt.exportText);
    if (card.context) parts.push('věta: ' + card.context);
    return parts.join(' | ');
}

function formatCardsForExport(cards) {
    if (!Array.isArray(cards)) return '';
    return cards
        .map(card => {
            const term = String(card.term || '').trim();
            const translation = String(card.translation || '').trim();
            if (!term && !translation) return '';
            const meta = formatCardMetaForExport(card);
            return meta
                ? `${term} - ${translation} | ${meta}`
                : `${term} - ${translation}`;
        })
        .filter(Boolean)
        .join('\n');
}

// === 1. DATOVÁ VRSTVA (UČEBNICE -> SLOŽKY / SADY) ===
const STORAGE_KEY = 'limud_sets_v1';
const FOLDERS_STORAGE_KEY = 'limud_folders_v1';
const TEXTBOOKS_STORAGE_KEY = 'limud_textbooks_v1';
const GUEST_DISMISSED_KEY = 'limud_guest_mode_v1';
const LEITNER_MAX_BOX = 4;

const RTL_SCRIPT_REGEX = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

function isRtlText(sampleText) {
    if (!sampleText) return false;
    return RTL_SCRIPT_REGEX.test(String(sampleText));
}

const SET_OUTLINE_ICON = `<svg class="icon" viewBox="0 0 24 24"><path d="M12.65 7.65a2 2 0 0 1 2.629-1.046l5.51 2.374a2 2 0 0 1 1.046 2.628l-3.957 9.184a2 2 0 0 1-2.628 1.046l-5.51-2.374a2 2 0 0 1-1.046-2.628z"/><path d="M18 7.777V4a2 2 0 0 0-2-2h-6a2 2 0 0 0-2 2v10a2 2 0 0 0 1.137 1.805"/><path d="m8 4.389-4.364.809a2 2 0 0 0-1.602 2.33l1.822 9.833a2 2 0 0 0 2.331 1.602l2.542-.47"/></svg>`;
const FOLDER_OUTLINE_ICON = `<svg class="icon" viewBox="0 0 24 24"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`;
const TEXTBOOK_OUTLINE_ICON = `<svg class="icon" viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`;

let currentUserName = 'Já';
let currentUserPhoto = '';
let currentUserBadges = [];

const DEFAULT_SETS = [
    {
        id: 'demo-he-1',
        title: 'Lekce 1 – Základy (ukázka)',
        description: '',
        author: 'Já',
        authorUid: '',
        lang: 'he',
        textbookId: '',
        lessonLabel: '',
        folderIds: [],
        lastStudied: Date.now(),
        cards: [
            { term: 'שָׁלוֹם', translation: 'ahoj / mír', context: 'שָׁלוֹם, מָה שְׁלוֹמְךָ?', pos: 'noun', binyan: '', starred: false, leitnerBox: 1, lastReviewed: 0 },
            { term: 'תּוֹדָה', translation: 'děkuji', context: 'תּוֹדָה רַבָּה!', pos: 'noun', binyan: '', starred: false, leitnerBox: 1, lastReviewed: 0 },
            { term: 'בּוֹקֶר טוֹב', translation: 'dobré ráno', context: 'בּוֹקֶר טוֹב לְכֻלָּם.', pos: 'noun', binyan: '', starred: false, leitnerBox: 1, lastReviewed: 0 },
            { term: 'סֵפֶר', translation: 'kniha', context: 'זֶה סֵפֶר טוֹב.', pos: 'noun', binyan: '', starred: false, leitnerBox: 1, lastReviewed: 0 }
        ]
    }
];

function detectSetLang(setObj) {
    if (!setObj) return 'other';
    const cards = Array.isArray(setObj.cards) ? setObj.cards : [];
    const rtlCount = cards.filter(c => isRtlText(c.term || '')).length;
    if (rtlCount > 0) return 'rtl';
    if ((setObj.lang === 'he' || setObj.lang === 'rtl') && cards.length === 0) return 'rtl';
    return 'other';
}

// Obsah učebnice: kapitoly s body (částmi gramatiky) a čísly stran
function normalizeContents(raw) {
    if (!raw || !Array.isArray(raw.chapters)) return undefined;
    const makeId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    return {
        updatedAt: Number(raw.updatedAt) || 0,
        chapters: raw.chapters.filter(Boolean).map(ch => ({
            id: String(ch.id || makeId()),
            title: String(ch.title == null ? '' : ch.title),
            page: String(ch.page == null ? '' : ch.page),
            items: (Array.isArray(ch.items) ? ch.items : []).filter(Boolean).map(it => ({
                id: String(it.id || makeId()),
                text: String(it.text == null ? '' : it.text),
                page: String(it.page == null ? '' : it.page)
            }))
        }))
    };
}

function normalizeTextbooksArray(textbooks) {
    if (!Array.isArray(textbooks)) return [];
    return textbooks
        .filter(tb => tb && tb.id && tb.title)
        .map(tb => {
            const contents = normalizeContents(tb.contents);
            return {
                id: String(tb.id),
                title: String(tb.title),
                lastOpened: Number(tb.lastOpened) || Date.now(),
                ...(contents ? { contents } : {})
            };
        });
}

function normalizeFoldersArray(folders) {
    if (!Array.isArray(folders)) return [];
    return folders
        .filter(f => f && f.id && f.name)
        .map(f => ({
            id: String(f.id),
            name: String(f.name),
            lastOpened: Number(f.lastOpened) || Date.now()
        }));
}

function normalizeSetsArray(sets) {
    if (!Array.isArray(sets)) return [];
    return sets.map(set => {
        if (!Array.isArray(set.folderIds)) {
            set.folderIds = set.folderId ? [set.folderId] : [];
            delete set.folderId;
        }
        if (!set.author) {
            set.author = currentUserName;
        }
        set.authorUid = set.authorUid ? String(set.authorUid) : '';
        set.description = set.description ? String(set.description) : '';
        set.textbookId = set.textbookId ? String(set.textbookId) : '';
        set.lessonLabel = set.lessonLabel ? String(set.lessonLabel) : '';
        set.cards = (set.cards || []).map(card => {
            const binyan = card.binyan ? String(card.binyan) : '';
            let pos = card.pos ? String(card.pos) : '';
            if (!pos && binyan) pos = 'verb';
            return {
                ...card,
                pos,
                binyan,
                gender: normalizeGender(card.gender),
                sourceSetId: card.sourceSetId ? String(card.sourceSetId) : '',
                sourceSetTitle: card.sourceSetTitle ? String(card.sourceSetTitle) : '',
                starred: !!card.starred,
                leitnerBox: Math.min(LEITNER_MAX_BOX, Math.max(1, Number(card.leitnerBox) || 1)),
                lastReviewed: Number(card.lastReviewed) || 0,
                srs: normalizeSrs(card.srs)
            };
        });
        set.lang = detectSetLang(set);
        return set;
    });
}

function syncOwnSetsAuthorName(previousName = '') {
    if (!currentUser) return;
    let changed = false;
    allSets.forEach(s => {
        const isMineByUid = s.authorUid && s.authorUid === currentUser.uid;
        const isMineLegacy = !s.authorUid && (
            s.author === 'Já' || !s.author || (previousName && s.author === previousName)
        );
        if (isMineByUid || isMineLegacy) {
            if (s.authorUid !== currentUser.uid) {
                s.authorUid = currentUser.uid;
                changed = true;
            }
            if (s.author !== currentUserName) {
                s.author = currentUserName;
                changed = true;
            }
        }
    });
    if (changed) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(allSets));
    }
}

// Staré sady nemají authorUid, jen uložené jméno autora (často moje dřívější přezdívka).
// Když takové jméno dnes nepatří žádnému jinému uživateli, je to moje sada → doplníme uid
// a aktuální jméno. Patří-li jinému uživateli, doplníme jeho uid (jméno se pak taky samo aktualizuje).
let legacyAuthorMigrationRunning = false;
async function migrateLegacyAuthors() {
    if (!currentUser || !db || !navigator.onLine || legacyAuthorMigrationRunning) return;
    const names = new Set();
    allSets.forEach(s => {
        if (!s.authorUid && s.author && s.author !== 'Já' && s.author !== currentUserName) names.add(s.author);
    });
    if (!names.size) return;

    legacyAuthorMigrationRunning = true;
    try {
        const resolved = {};
        for (const name of names) {
            const snap = await db.collection('users').where('displayName', '==', name).limit(3).get();
            const other = snap.docs.find(d => d.id !== currentUser.uid);
            resolved[name] = other ? other.id : currentUser.uid;
        }
        let changed = false;
        allSets.forEach(s => {
            if (s.authorUid || !(s.author in resolved)) return;
            const uid = resolved[s.author];
            s.authorUid = uid;
            if (uid === currentUser.uid) s.author = currentUserName;
            changed = true;
        });
        if (changed) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(allSets));
            scheduleCloudSync();
            refreshActiveViewAfterSync();
        }
    } catch (err) {
        console.error('Migrace autorů sad selhala:', err);
    } finally {
        legacyAuthorMigrationRunning = false;
    }
}

function loadSets() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SETS));
        return DEFAULT_SETS;
    }
    try {
        return normalizeSetsArray(JSON.parse(raw));
    } catch {
        return DEFAULT_SETS;
    }
}

function loadFolders() {
    try {
        return normalizeFoldersArray(JSON.parse(localStorage.getItem(FOLDERS_STORAGE_KEY)) || []);
    } catch {
        return [];
    }
}

function loadTextbooks() {
    try {
        return normalizeTextbooksArray(JSON.parse(localStorage.getItem(TEXTBOOKS_STORAGE_KEY)) || []);
    } catch {
        return [];
    }
}

// ───── SKÓRE ZA TESTY ─────
// Body se přičítají atomicky (FieldValue.increment), aby se při používání na více zařízeních nepřepsaly.
const SCORE_PENDING_KEY = 'limud_score_pending_v1';
let userScore = 0;
let userTestsTaken = 0;
let cloudScoreBase = 0;
let cloudTestsBase = 0;

function readPendingScore() {
    try {
        const raw = JSON.parse(localStorage.getItem(SCORE_PENDING_KEY) || '{}');
        return { score: Number(raw.score) || 0, tests: Number(raw.tests) || 0 };
    } catch (err) {
        return { score: 0, tests: 0 };
    }
}

function writePendingScore(p) {
    try { localStorage.setItem(SCORE_PENDING_KEY, JSON.stringify(p)); } catch (err) { /* nevadí */ }
}

function recomputeUserScore() {
    const p = readPendingScore();
    userScore = cloudScoreBase + p.score;
    userTestsTaken = cloudTestsBase + p.tests;
}

// přihlášený uživatel: pošli nasbírané body do jeho profilu
function flushPendingScore() {
    const p = readPendingScore();
    if (!currentUser || !db || !navigator.onLine || (p.score <= 0 && p.tests <= 0)) return;
    const inc = firebase.firestore.FieldValue.increment;
    db.collection('users').doc(currentUser.uid).set({
        testScore: inc(p.score),
        testsTaken: inc(p.tests)
    }, { merge: true }).then(() => {
        const now = readPendingScore();
        writePendingScore({ score: Math.max(0, now.score - p.score), tests: Math.max(0, now.tests - p.tests) });
        cloudScoreBase += p.score;
        cloudTestsBase += p.tests;
        recomputeUserScore();
    }).catch(err => console.error('Uložení skóre selhalo:', err));
}

function addTestScore(points) {
    const pts = Math.max(0, Math.round(Number(points) || 0));
    const p = readPendingScore();
    writePendingScore({ score: p.score + pts, tests: p.tests + 1 });
    recomputeUserScore();
    flushPendingScore();
    return { total: userScore, tests: userTestsTaken };
}

window.LimudScore = {
    add: addTestScore,
    get: () => ({ score: userScore, tests: userTestsTaken })
};
window.addEventListener('online', flushPendingScore);
recomputeUserScore();

function scheduleCloudSync() {
    if (!currentUser || !db || !navigator.onLine) return;
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
        syncOwnSetsAuthorName();
        const displayName = currentUserName && currentUserName !== 'Já'
            ? currentUserName
            : (currentUser.displayName || (currentUser.email ? currentUser.email.split('@')[0] : 'Uživatel'));
        db.collection('users').doc(currentUser.uid).set({
            uid: currentUser.uid,
            displayName,
            email: currentUser.email || '',
            photoURL: currentUserPhoto || '',
            badges: currentUserBadges,
            sets: allSets,
            folders: allFolders,
            textbooks: allTextbooks,
            updatedAt: Date.now()
        }, { merge: true }).catch(err => {
            console.error('Chyba synchronizace:', err);
        });
    }, 400);
}

function saveSets(sets) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sets));
    scheduleCloudSync();
}

function saveFolders(folders) {
    localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folders));
    scheduleCloudSync();
}

function saveTextbooks(textbooks) {
    localStorage.setItem(TEXTBOOKS_STORAGE_KEY, JSON.stringify(textbooks));
    scheduleCloudSync();
}

let allSets = loadSets();
let allFolders = loadFolders();
let allTextbooks = loadTextbooks();

let currentSet = null;
let isViewingExternalSet = false;
let isHubFilteredSession = false;
let currentTextbook = null;
let currentFolder = null;
let currentPublicProfile = null;
let returnViewFromStudy = 'view-prehled';

let currentCardIndex = 0;
let currentStudyMode = 'list';
let filterStarredOnly = false;
let displayOption = 'both';
let sortOption = 'original';
let showCardSource = false;
let hideCardPos = false;
let hideLeitnerBox = false;
let isEditMode = false;
let draftCards = [];
let editingDraftIndex = null;
let editingSetId = null;
let cachedPublicUsers = [];
// uid autora -> { displayName, photoURL } (aktuální údaje z Firestore, vyhrávají nad jménem uloženým u sady)
const authorInfoCache = {};
const pendingAuthorFetches = {};

// === TOAST OZNÁMENÍ ===
let toastTimer = null;
function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 2600);
}

function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, m => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[m]));
}

function getTextbookById(tbId) {
    if (!tbId) return null;
    return allTextbooks.find(tb => tb.id === tbId) || null;
}

function renderAvatarElement(containerEl, name, photoDataUrl) {
    if (!containerEl) return;
    const initial = (name || 'U').charAt(0).toUpperCase();
    if (photoDataUrl) {
        containerEl.innerHTML = `<img src="${photoDataUrl}" alt="${escapeHtml(name || 'Profil')}" referrerpolicy="no-referrer">`;
    } else {
        containerEl.textContent = initial;
    }
}

// === 1B. UVÍTACÍ OBRAZOVKA, PŘIHLÁŠENÍ A REGISTRACE ===
const authGateEl = document.getElementById('auth-gate');
const authScreenWelcome = document.getElementById('auth-screen-welcome');
const authScreenLogin = document.getElementById('auth-screen-login');
const authScreenRegister = document.getElementById('auth-screen-register');

const loginErrorEl = document.getElementById('login-error');
const registerErrorEl = document.getElementById('register-error');
const profileModal = document.getElementById('profile-modal');
const termsModal = document.getElementById('terms-modal');
const btnOpenProfile = document.getElementById('btn-open-profile');

function openAuthScreen(screenName) {
    if (typeof authGateEl !== 'undefined' && authGateEl) authGateEl.scrollTop = 0;
    if (!authGateEl) return;
    loginErrorEl.classList.add('hidden');
    registerErrorEl.classList.add('hidden');
    authGateEl.classList.remove('hidden');
    authScreenWelcome.classList.toggle('hidden', screenName !== 'welcome');
    authScreenLogin.classList.toggle('hidden', screenName !== 'login');
    authScreenRegister.classList.toggle('hidden', screenName !== 'register');
}

function closeAuthGate() {
    if (authGateEl) authGateEl.classList.add('hidden');
}

document.getElementById('btn-welcome-start').addEventListener('click', () => openAuthScreen('register'));
document.getElementById('btn-welcome-login').addEventListener('click', () => openAuthScreen('login'));
document.getElementById('btn-welcome-guest').addEventListener('click', () => {
    sessionStorage.setItem(GUEST_DISMISSED_KEY, '1');
    closeAuthGate();
});

document.getElementById('btn-login-back').addEventListener('click', () => openAuthScreen('welcome'));
document.getElementById('btn-register-back').addEventListener('click', () => openAuthScreen('welcome'));
document.getElementById('btn-go-register').addEventListener('click', () => openAuthScreen('register'));
document.getElementById('btn-go-login').addEventListener('click', () => openAuthScreen('login'));

document.getElementById('btn-open-terms').addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    termsModal.classList.remove('hidden');
});
document.getElementById('btn-close-terms').addEventListener('click', () => termsModal.classList.add('hidden'));

document.querySelectorAll('[data-toggle-pass]').forEach(btn => {
    btn.addEventListener('click', () => {
        const input = document.getElementById(btn.dataset.togglePass);
        if (!input) return;
        input.type = input.type === 'password' ? 'text' : 'password';
    });
});

function formatFirebaseAuthError(err) {
    if (!err || !err.code) return 'Nepodařilo se dokončit akci. Zkus to prosím znovu.';
    switch (err.code) {
        case 'auth/invalid-credential':
        case 'auth/wrong-password':
        case 'auth/user-not-found':
            return 'Špatný e-mail nebo heslo.';
        case 'auth/email-already-in-use':
            return 'Tento e-mail je už zaregistrovaný.';
        case 'auth/weak-password':
            return 'Heslo musí mít alespoň 6 znaků.';
        case 'auth/invalid-email':
            return 'Zadej platnou e-mailovou adresu.';
        case 'auth/popup-blocked':
            return 'Prohlížeč zablokoval vyskakovací okno Google přihlášení.';
        case 'auth/unauthorized-domain':
            return 'Tato doména zatím není povolená ve Firebase (Authorized domains).';
        case 'auth/operation-not-allowed':
            return 'Přihlášení přes Google není ve Firebase zapnuté.';
        default:
            return 'Chyba přihlášení: ' + err.message;
    }
}

async function handleGoogleAuth(errorTargetEl) {
    if (!auth) return;
    errorTargetEl.classList.add('hidden');
    const provider = new firebase.auth.GoogleAuthProvider();
    try {
        await auth.signInWithPopup(provider);
        closeAuthGate();
        showToast('Přihlášení přes Google úspěšné.');
    } catch (err) {
        if (err.code === 'auth/popup-closed-by-user') return;
        errorTargetEl.textContent = formatFirebaseAuthError(err);
        errorTargetEl.classList.remove('hidden');
    }
}

document.getElementById('btn-google-login').addEventListener('click', () => handleGoogleAuth(loginErrorEl));
document.getElementById('btn-google-register').addEventListener('click', () => handleGoogleAuth(registerErrorEl));

document.getElementById('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!auth) return;
    loginErrorEl.classList.add('hidden');

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;

    try {
        await auth.signInWithEmailAndPassword(email, password);
        document.getElementById('form-login').reset();
        closeAuthGate();
        showToast('Přihlášení úspěšné.');
    } catch (err) {
        loginErrorEl.textContent = formatFirebaseAuthError(err);
        loginErrorEl.classList.remove('hidden');
    }
});

document.getElementById('btn-forgot-password').addEventListener('click', async () => {
    if (!auth) return;
    loginErrorEl.classList.add('hidden');
    const email = document.getElementById('login-email').value.trim();
    if (!email) {
        loginErrorEl.textContent = 'Zadej nejdřív svůj e-mail do pole výše.';
        loginErrorEl.classList.remove('hidden');
        document.getElementById('login-email').focus();
        return;
    }
    try {
        await auth.sendPasswordResetEmail(email);
        showToast('Odkaz pro obnovu hesla byl odeslán na e-mail.');
    } catch (err) {
        loginErrorEl.textContent = formatFirebaseAuthError(err);
        loginErrorEl.classList.remove('hidden');
    }
});

document.getElementById('form-register').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!auth) return;
    registerErrorEl.classList.add('hidden');

    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;
    const confirmPass = document.getElementById('reg-password-confirm').value;
    const agreed = document.getElementById('reg-terms-checkbox').checked;

    if (password !== confirmPass) {
        registerErrorEl.textContent = 'Hesla se neshodují.';
        registerErrorEl.classList.remove('hidden');
        return;
    }
    if (!agreed) {
        registerErrorEl.textContent = 'Pro vytvoření účtu potvrď souhlas se zpracováním údajů a podmínkami.';
        registerErrorEl.classList.remove('hidden');
        return;
    }

    try {
        await auth.createUserWithEmailAndPassword(email, password);
        document.getElementById('form-register').reset();
        closeAuthGate();
        showToast('Účet vytvořen a přihlášen.');
    } catch (err) {
        registerErrorEl.textContent = formatFirebaseAuthError(err);
        registerErrorEl.classList.remove('hidden');
    }
});

// === ÚPRAVA PROFILU, FOTKA A OŘEZ DO KROUŽKU ===
const profileViewPanel = document.getElementById('profile-view-panel');
const profileEditPanel = document.getElementById('profile-edit-panel');
const profileModalTitle = document.getElementById('profile-modal-title');
const editProfileNameInput = document.getElementById('edit-profile-name');
const editProfilePhotoInput = document.getElementById('edit-profile-photo-input');
const editProfileFileName = document.getElementById('edit-profile-file-name');
const photoCropBox = document.getElementById('photo-crop-box');
const cropCanvas = document.getElementById('photo-crop-canvas');
const cropCtx = cropCanvas ? cropCanvas.getContext('2d') : null;
const cropZoomInput = document.getElementById('photo-crop-zoom');

let cropSourceImg = null;
let cropZoom = 1;
let cropOffsetX = 0;
let cropOffsetY = 0;
let isDraggingCrop = false;
let dragStartX = 0;
let dragStartY = 0;
let removePhotoRequested = false;

function drawCropPreview() {
    if (!cropSourceImg || !cropCtx || !cropCanvas) return;
    const w = cropCanvas.width;
    const h = cropCanvas.height;
    cropCtx.clearRect(0, 0, w, h);

    const imgRatio = cropSourceImg.width / cropSourceImg.height;
    let baseW, baseH;
    if (imgRatio > 1) {
        baseH = h;
        baseW = h * imgRatio;
    } else {
        baseW = w;
        baseH = w / imgRatio;
    }

    const drawW = baseW * cropZoom;
    const drawH = baseH * cropZoom;

    const maxOffsetX = Math.max(0, (drawW - w) / 2);
    const maxOffsetY = Math.max(0, (drawH - h) / 2);
    cropOffsetX = Math.max(-maxOffsetX, Math.min(maxOffsetX, cropOffsetX));
    cropOffsetY = Math.max(-maxOffsetY, Math.min(maxOffsetY, cropOffsetY));

    const drawX = (w - drawW) / 2 + cropOffsetX;
    const drawY = (h - drawH) / 2 + cropOffsetY;

    cropCtx.drawImage(cropSourceImg, drawX, drawY, drawW, drawH);
}

function exportCroppedAvatarDataUrl(size = 240) {
    if (!cropSourceImg || !cropCanvas) return currentUserPhoto || '';
    const outCanvas = document.createElement('canvas');
    outCanvas.width = size;
    outCanvas.height = size;
    const outCtx = outCanvas.getContext('2d');

    const imgRatio = cropSourceImg.width / cropSourceImg.height;
    let baseW, baseH;
    if (imgRatio > 1) {
        baseH = size;
        baseW = size * imgRatio;
    } else {
        baseW = size;
        baseH = size / imgRatio;
    }

    const scaleFactor = size / cropCanvas.width;
    const drawW = baseW * cropZoom;
    const drawH = baseH * cropZoom;
    const drawX = (size - drawW) / 2 + (cropOffsetX * scaleFactor);
    const drawY = (size - drawH) / 2 + (cropOffsetY * scaleFactor);

    outCtx.drawImage(cropSourceImg, drawX, drawY, drawW, drawH);
    return outCanvas.toDataURL('image/jpeg', 0.85);
}

if (cropZoomInput) {
    cropZoomInput.addEventListener('input', () => {
        cropZoom = parseFloat(cropZoomInput.value) || 1;
        drawCropPreview();
    });
}

function startCropDrag(clientX, clientY) {
    if (!cropSourceImg) return;
    isDraggingCrop = true;
    dragStartX = clientX - cropOffsetX;
    dragStartY = clientY - cropOffsetY;
}

function moveCropDrag(clientX, clientY) {
    if (!isDraggingCrop) return;
    cropOffsetX = clientX - dragStartX;
    cropOffsetY = clientY - dragStartY;
    drawCropPreview();
}

function endCropDrag() {
    isDraggingCrop = false;
}

if (cropCanvas) {
    cropCanvas.addEventListener('mousedown', (e) => startCropDrag(e.clientX, e.clientY));
    cropCanvas.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
            startCropDrag(e.touches[0].clientX, e.touches[0].clientY);
        }
    }, { passive: true });
}
window.addEventListener('mousemove', (e) => moveCropDrag(e.clientX, e.clientY));
window.addEventListener('mouseup', endCropDrag);
window.addEventListener('touchmove', (e) => {
    if (isDraggingCrop && e.touches.length === 1) {
        moveCropDrag(e.touches[0].clientX, e.touches[0].clientY);
    }
}, { passive: true });
window.addEventListener('touchend', endCropDrag);

const btnPickPhotoFile = document.getElementById('btn-pick-photo-file');
if (btnPickPhotoFile && editProfilePhotoInput) {
    btnPickPhotoFile.addEventListener('click', () => editProfilePhotoInput.click());
    editProfilePhotoInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (editProfileFileName) editProfileFileName.textContent = file.name;
        removePhotoRequested = false;

        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                cropSourceImg = img;
                cropZoom = 1;
                cropOffsetX = 0;
                cropOffsetY = 0;
                if (cropZoomInput) cropZoomInput.value = '1';
                if (photoCropBox) photoCropBox.classList.remove('hidden');
                drawCropPreview();
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

function setProfileEditMode(editing) {
    if (!profileViewPanel || !profileEditPanel) return;
    profileViewPanel.classList.toggle('hidden', editing);
    profileEditPanel.classList.toggle('hidden', !editing);
    if (profileModalTitle) {
        profileModalTitle.textContent = editing ? 'Upravit profil' : 'Můj profil';
    }

    if (editing && editProfileNameInput) {
        editProfileNameInput.value = currentUserName;
        document.querySelectorAll('.profile-badge-cb').forEach(cb => {
            cb.checked = currentUserBadges.includes(cb.value);
        });
        if (editProfilePhotoInput) editProfilePhotoInput.value = '';
        if (editProfileFileName) {
            editProfileFileName.textContent = currentUserPhoto ? 'Aktuální fotka nastavena' : 'Soubor nevybrán';
        }
        removePhotoRequested = false;

        if (currentUserPhoto) {
            const img = new Image();
            img.onload = () => {
                cropSourceImg = img;
                cropZoom = 1;
                cropOffsetX = 0;
                cropOffsetY = 0;
                if (cropZoomInput) cropZoomInput.value = '1';
                if (photoCropBox) photoCropBox.classList.remove('hidden');
                drawCropPreview();
            };
            img.src = currentUserPhoto;
        } else {
            cropSourceImg = null;
            if (photoCropBox) photoCropBox.classList.add('hidden');
        }
    }
}

document.getElementById('btn-open-edit-profile')?.addEventListener('click', () => setProfileEditMode(true));
document.getElementById('btn-cancel-edit-profile')?.addEventListener('click', () => setProfileEditMode(false));
document.getElementById('btn-remove-profile-photo')?.addEventListener('click', () => {
    removePhotoRequested = true;
    cropSourceImg = null;
    if (editProfilePhotoInput) editProfilePhotoInput.value = '';
    if (editProfileFileName) editProfileFileName.textContent = 'Soubor nevybrán';
    if (photoCropBox) photoCropBox.classList.add('hidden');
    showToast('Fotka bude po uložení odstraněna.');
});
function updateProfileSaveReady() {
    const btn = document.getElementById('btn-save-edit-profile');
    if (btn && editProfileNameInput) btn.disabled = !editProfileNameInput.value.trim();
}
editProfileNameInput?.addEventListener('input', updateProfileSaveReady);
document.getElementById('btn-open-edit-profile')?.addEventListener('click', () => setTimeout(updateProfileSaveReady, 0));

document.getElementById('btn-save-edit-profile')?.addEventListener('click', async () => {
    const newName = editProfileNameInput ? editProfileNameInput.value.trim() : '';
    if (!newName) {
        showToast('Zadej prosím své jméno nebo přezdívku.');
        if (editProfileNameInput) editProfileNameInput.focus();
        return;
    }

    const previousUserName = currentUserName;
    currentUserName = newName;
    const selectedBadges = Array.from(document.querySelectorAll('.profile-badge-cb:checked')).map(cb => cb.value);
    currentUserBadges = window.LimudFollow
        ? window.LimudFollow.normalizeBadges(selectedBadges)
        : selectedBadges;

    if (removePhotoRequested) {
        currentUserPhoto = '';
    } else if (cropSourceImg) {
        currentUserPhoto = exportCroppedAvatarDataUrl(240);
    }

    syncOwnSetsAuthorName(previousUserName);

    if (currentUser && typeof currentUser.updateProfile === 'function') {
        try {
            await currentUser.updateProfile({ displayName: currentUserName });
        } catch {}
    }

    renderAvatarElement(btnOpenProfile, currentUserName, currentUserPhoto);
    btnOpenProfile.title = currentUserName;
    renderAvatarElement(document.getElementById('profile-avatar-lg'), currentUserName, currentUserPhoto);
    document.getElementById('profile-user-name').textContent = currentUserName;

    scheduleCloudSync();
    refreshActiveViewAfterSync();
    setProfileEditMode(false);
    showToast('Profil uložen.');
});

btnOpenProfile.addEventListener('click', () => {
    if (currentUser) {
        setProfileEditMode(false);
        profileModal.classList.remove('hidden');
        loadPublicUsersForSearch();
    } else {
        openAuthScreen('welcome');
    }
});
document.getElementById('btn-close-profile').addEventListener('click', () => profileModal.classList.add('hidden'));

document.getElementById('btn-logout').addEventListener('click', async () => {
    if (!auth) return;
    await auth.signOut();
    sessionStorage.removeItem(GUEST_DISMISSED_KEY);
    profileModal.classList.add('hidden');
    openAuthScreen('welcome');
    showToast('Odhlášeno.');
});

// Potvrzení nebezpečné akce opsáním textu (aby nešlo smazat omylem)
function confirmTypedName({ title, message, phrase, confirmLabel }) {
    return new Promise(resolve => {
        const old = document.getElementById('danger-modal-backdrop');
        if (old) old.remove();

        const backdrop = document.createElement('div');
        backdrop.id = 'danger-modal-backdrop';
        backdrop.className = 'danger-modal-backdrop';
        backdrop.innerHTML = `
            <div class="danger-modal" role="alertdialog" aria-modal="true" aria-label="${escapeHtml(title)}">
                <div class="danger-modal-icon">
                    <svg class="icon" viewBox="0 0 24 24"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                </div>
                <h2 class="danger-modal-title">${escapeHtml(title)}</h2>
                <p class="danger-modal-text">${message}</p>
                <label class="danger-modal-label" for="danger-modal-input">
                    Pro potvrzení opiš své jméno: <strong class="danger-modal-phrase" dir="auto">${escapeHtml(phrase)}</strong>
                </label>
                <input type="text" id="danger-modal-input" class="danger-modal-input" autocomplete="off" autocapitalize="off" spellcheck="false" dir="auto">
                <div class="danger-modal-actions">
                    <button type="button" class="danger-modal-btn" data-danger="cancel">Zrušit</button>
                    <button type="button" class="danger-modal-btn is-danger" data-danger="confirm" disabled>${escapeHtml(confirmLabel)}</button>
                </div>
            </div>`;
        document.body.appendChild(backdrop);

        const input = backdrop.querySelector('#danger-modal-input');
        const confirmBtn = backdrop.querySelector('[data-danger="confirm"]');
        const finish = (result) => {
            backdrop.remove();
            resolve(result);
        };

        input.addEventListener('input', () => {
            confirmBtn.disabled = input.value.trim() !== String(phrase).trim();
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !confirmBtn.disabled) finish(true);
            if (e.key === 'Escape') finish(false);
        });
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) finish(false);
            const btn = e.target.closest('[data-danger]');
            if (!btn) return;
            if (btn.dataset.danger === 'cancel') finish(false);
            else if (!btn.disabled) finish(true);
        });
        setTimeout(() => input.focus(), 50);
    });
}

// Po smazání profilu uklidíme i vazby sledování (jinak by v cizích profilech zůstaly „duchové“)
async function cleanUpFollowData(uid) {
    if (!db) return;
    try {
        const own = db.collection('users').doc(uid);
        const [followers, following, incoming] = await Promise.all([
            own.collection('followers').get(),
            own.collection('following').get(),
            db.collection('followRequests').doc(uid).collection('incoming').get()
        ]);
        const jobs = [];
        followers.forEach(d => {
            jobs.push(db.collection('users').doc(d.id).collection('following').doc(uid).delete());
            jobs.push(d.ref.delete());
        });
        following.forEach(d => {
            jobs.push(db.collection('users').doc(d.id).collection('followers').doc(uid).delete());
            jobs.push(d.ref.delete());
        });
        incoming.forEach(d => jobs.push(d.ref.delete()));
        await Promise.allSettled(jobs);
    } catch (err) {
        console.error('Úklid sledování při mazání profilu selhal:', err);
    }
}

async function handleDeleteAccountFlow() {
    if (!auth || !currentUser) return;

    const phrase = (currentUserName || currentUser.displayName || currentUser.email || '').trim();
    const ok = await confirmTypedName({
        title: 'Odstranit profil',
        message: 'Tím <strong>nevratně</strong> smažeš svůj profil, všechny sady, složky, učebnice, body za testy i sledování. Tuto akci nejde vrátit zpět.',
        phrase,
        confirmLabel: 'Odstranit profil navždy'
    });
    if (!ok) return;

    const uid = currentUser.uid;
    try {
        if (db) {
            await cleanUpFollowData(uid);
            await db.collection('users').doc(uid).delete();
        }
        await currentUser.delete();
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(FOLDERS_STORAGE_KEY);
        localStorage.removeItem(TEXTBOOKS_STORAGE_KEY);
        sessionStorage.removeItem(GUEST_DISMISSED_KEY);
        allSets = [];
        allFolders = [];
        allTextbooks = [];
        profileModal.classList.add('hidden');
        openAuthScreen('welcome');
        showToast('Profil byl odstraněn.');
    } catch (err) {
        if (err.code === 'auth/requires-recent-login') {
            alert('Z bezpečnostních důvodů se prosím nejprve odhlas, znovu přihlas a poté profil odstraň.');
        } else {
            showToast('Nepodařilo se odstranit profil: ' + err.message);
        }
    }
}

document.getElementById('btn-delete-account').addEventListener('click', handleDeleteAccountFlow);
document.getElementById('btn-delete-account-edit')?.addEventListener('click', handleDeleteAccountFlow);

// === 1C. VYHLEDÁVÁNÍ OSTATNÍCH UŽIVATELŮ A JEJICH SAD ===
const searchUsersInput = document.getElementById('search-users-input');
const usersSearchResults = document.getElementById('users-search-results');

async function loadPublicUsersForSearch() {
    if (!db || !usersSearchResults || !navigator.onLine) return;
    try {
        const snapshot = await db.collection('users').limit(50).get();
        cachedPublicUsers = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            if (currentUser && doc.id === currentUser.uid) return;
            const name = data.displayName || (data.email ? data.email.split('@')[0] : 'Uživatel');
            cachedPublicUsers.push({
                uid: doc.id,
                displayName: name,
                email: data.email || '',
                photoURL: data.photoURL || '',
                badges: window.LimudFollow ? window.LimudFollow.normalizeBadges(data.badges || []) : [],
                score: Number(data.testScore) || 0,
                sets: normalizeSetsArray(data.sets || []),
                textbooks: normalizeTextbooksArray(data.textbooks || []),
                folders: normalizeFoldersArray(data.folders || [])
            });
        });
        renderUsersSearchResults(searchUsersInput ? searchUsersInput.value : '');
    } catch (err) {
        console.error('Chyba načítání uživatelů:', err);
        usersSearchResults.innerHTML = '<div class="empty-state" style="font-size: 13px;">Nepodařilo se načíst uživatele.</div>';
    }
}

// Celý seznam účtů vidí jen vývojář (později vázat na konkrétní e-mail)
function isDeveloperUser() {
    return Array.isArray(currentUserBadges) && currentUserBadges.includes('developer');
}

function renderUsersSearchResults(filter = '') {
    if (!usersSearchResults) return;
    const q = normalizeForSearch(filter).trim();
    const isDev = isDeveloperUser();
    usersSearchResults.innerHTML = '';

    // ostatní uživatelé bez hledání žádný seznam nevidí – musí začít psát jméno
    if (!q && !isDev) {
        usersSearchResults.innerHTML = '<div class="empty-state" style="font-size: 13px; padding: 6px 0;">Začni psát jméno uživatele a nabídnou se ti shody.</div>';
        return;
    }

    const list = cachedPublicUsers.filter(u =>
        !q ||
        normalizeForSearch(u.displayName).includes(q) ||
        (isDev && normalizeForSearch(u.email).includes(q))
    );

    if (list.length === 0) {
        usersSearchResults.innerHTML = '<div class="empty-state" style="font-size: 13px; padding: 6px 0;">Žádný uživatel nenalezen.</div>';
        return;
    }

    list.forEach(userObj => {
        const item = document.createElement('div');
        item.className = 'user-result-item';
        const initial = userObj.displayName.charAt(0).toUpperCase();
        const avatarHtml = userObj.photoURL
            ? `<img src="${userObj.photoURL}" alt="${escapeHtml(userObj.displayName)}" referrerpolicy="no-referrer">`
            : escapeHtml(initial);
        item.innerHTML = `
            <div class="user-result-left">
                <div class="user-result-avatar">${avatarHtml}</div>
                <div>
                    <div class="user-result-name">${escapeHtml(userObj.displayName)}</div>
                    <div class="user-result-sub">${userObj.sets.length} sad slovíček</div>
                </div>
            </div>
            <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
        `;
        item.addEventListener('click', () => {
            profileModal.classList.add('hidden');
            openPublicUserProfile(userObj);
        });
        usersSearchResults.appendChild(item);
    });
}

let remoteUserSearchTimer = null;

async function searchUsersByNameRemote(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!db || q.length < 2 || !navigator.onLine) return;
    const variants = Array.from(new Set([q, q.charAt(0).toUpperCase() + q.slice(1), q.toLowerCase()]));
    try {
        const snaps = await Promise.all(variants.map(v =>
            db.collection('users').where('displayName', '>=', v).where('displayName', '<=', v + '\uf8ff').limit(10).get()
        ));
        let added = false;
        snaps.forEach(snap => snap.forEach(doc => {
            if (currentUser && doc.id === currentUser.uid) return;
            if (cachedPublicUsers.some(u => String(u.uid) === doc.id)) return;
            cachedPublicUsers.push(mapUserDocToProfile(doc.id, doc.data() || {}));
            added = true;
        }));
        if (added && searchUsersInput && searchUsersInput.value.trim() === q) {
            renderUsersSearchResults(searchUsersInput.value);
        }
    } catch (err) {
        console.error('Hledání uživatelů selhalo:', err);
    }
}

if (searchUsersInput) {
    searchUsersInput.addEventListener('input', (e) => {
        renderUsersSearchResults(e.target.value);
        clearTimeout(remoteUserSearchTimer);
        remoteUserSearchTimer = setTimeout(() => searchUsersByNameRemote(e.target.value), 250);
    });
}

const publicProfileCtrl = window.LimudPublicProfile
    ? window.LimudPublicProfile.createPublicProfileController({
        db,
        getCurrentUser: () => currentUser,
        getAllTextbooks: () => allTextbooks,
        getAllFolders: () => allFolders,
        getAllSets: () => allSets,
        getCachedUsers: () => cachedPublicUsers,
        onClose: () => {
            currentPublicProfile = null;
            showView('view-prehled');
        },
        onOpenUserProfile: (userObj) => {
            openPublicUserProfile(userObj);
        },
        onOpenTextbook: (tbId, profileObj) => {
            if (profileObj && currentUser && profileObj.uid === currentUser.uid) {
                openTextbookDetail(tbId);
            } else {
                showToast('Detail cizí učebnice zatím otevírá jen její sady v záložce Sady.');
            }
        },
        onOpenFolder: (folderId, profileObj) => {
            if (profileObj && currentUser && profileObj.uid === currentUser.uid) {
                openFolderDetail(folderId, 'view-public-user');
            } else {
                showToast('Detail cizí složky zatím otevírá jen její sady v záložce Sady.');
            }
        },
        onOpenSet: (setObj, profileObj) => {
            const copy = JSON.parse(JSON.stringify(setObj));
            copy.author = profileObj?.displayName || copy.author || 'Uživatel';
            copy.authorUid = profileObj?.uid || copy.authorUid || '';
            returnViewFromStudy = 'view-public-user';
            openExternalStudyMode(copy, { isHubSession: false });
        },
        onToast: showToast
    })
    : null;

function renderFallbackPublicProfile(userObj) {
    const nameEl = document.getElementById('pub-name');
    const avatarEl = document.getElementById('pub-avatar');
    const badgesEl = document.getElementById('pub-badges');
    const followingEl = document.getElementById('pub-following-count');
    const followersEl = document.getElementById('pub-followers-count');
    const listEl = document.getElementById('pub-content-list');

    const displayName = userObj.displayName || 'Uživatel';
    if (nameEl) nameEl.textContent = displayName;
    if (avatarEl) renderAvatarElement(avatarEl, displayName, userObj.photoURL || '');

    if (badgesEl) {
        const badges = Array.isArray(userObj.badges) ? userObj.badges : [];
        const labelMap = { student: 'Student', teacher: 'Učitel', developer: 'Developer' };
        badgesEl.innerHTML = badges
            .map(b => `<span class="pub-badge pub-badge-${escapeHtml(b)}">${escapeHtml(labelMap[b] || b)}</span>`)
            .join('');
    }

    const sets = Array.isArray(userObj.sets) ? userObj.sets : [];
    if (followingEl) followingEl.textContent = '0';
    if (followersEl) followersEl.textContent = '0';

    if (listEl) {
        listEl.innerHTML = '';
        if (sets.length === 0) {
            listEl.innerHTML = '<div class="empty-state">Tento uživatel zatím nemá žádné veřejné sady.</div>';
        } else {
            sets.forEach(s => listEl.appendChild(createExternalSetCardElement(s, 'view-public-user')));
        }
    }
}

function openPublicUserProfile(userObj) {
    currentPublicProfile = userObj;
    showView('view-public-user');

    if (publicProfileCtrl && document.getElementById('pub-btn-follow')) {
        if (typeof publicProfileCtrl.setDb === 'function' && db) {
            publicProfileCtrl.setDb(db);
        }
        publicProfileCtrl.openProfile(userObj, 'textbooks');
    } else {
        renderFallbackPublicProfile(userObj);
    }
}

document.getElementById('btn-pub-back')?.addEventListener('click', () => {
    currentPublicProfile = null;
    showView('view-prehled');
});

function createExternalSetCardElement(set, sourceView) {
    const card = document.createElement('div');
    card.className = 'set-card';
    const authorUid = set.authorUid ? String(set.authorUid) : '';
    const authorName = getAuthorInfo(set).displayName;
    card.innerHTML = `
        <div class="set-card-left">
            <div class="set-icon-box">${SET_OUTLINE_ICON}</div>
            <div class="set-card-info">
                <h3>${escapeHtml(set.title)}</h3>
                <div class="set-card-meta">
                    <span>Autor: <button type="button" class="author-link"
                        data-author-uid="${escapeHtml(authorUid)}"
                        data-author-name="${escapeHtml(authorName)}"><span class="js-author-name">${escapeHtml(authorName)}</span></button> • ${set.cards.length} slovíček</span>
                </div>
            </div>
        </div>
        <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
    `;

    const authorBtn = card.querySelector('.author-link');
    authorBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openAuthorProfileByName(authorBtn.dataset.authorName, authorUid, set);
    });
    if (authorUid && !authorInfoCache[authorUid]) hydrateAuthorInfo(authorUid);

    card.addEventListener('click', () => {
        returnViewFromStudy = sourceView;
        openExternalStudyMode(set, { isHubSession: false });
    });

    return card;
}

// ───── OZNÁMENÍ O ŽÁDOSTECH O SLEDOVÁNÍ ─────
function getFollowSvc() {
    return window.LimudFollow && db ? window.LimudFollow.createFollowService(db) : null;
}

function followErrorMessage(err, fallback) {
    if (err && err.code === 'permission-denied') {
        return 'Firestore pravidla tuto akci zamítla (permission-denied). Viz firestore.rules.';
    }
    return fallback;
}

function renderFollowNotifications() {
    const count = pendingFollowRequests.length;
    btnOpenProfile.classList.toggle('has-notification', count > 0);
    btnOpenProfile.dataset.badge = count > 9 ? '9+' : String(count);

    const section = document.getElementById('profile-requests-section');
    const list = document.getElementById('profile-requests-list');
    const countEl = document.getElementById('profile-requests-count');
    if (!section || !list) return;

    section.classList.toggle('hidden', count === 0);
    if (countEl) countEl.textContent = String(count);
    list.innerHTML = '';

    pendingFollowRequests.forEach(req => {
        const name = req.fromName || 'Uživatel';
        const initial = name.charAt(0).toUpperCase();
        const avatar = req.fromPhotoURL
            ? `<img src="${escapeHtml(req.fromPhotoURL)}" alt="${escapeHtml(name)}" referrerpolicy="no-referrer">`
            : escapeHtml(initial);

        const row = document.createElement('div');
        row.className = 'follow-row';
        row.innerHTML = `
            <button type="button" class="follow-row-user">
                <span class="follow-row-avatar">${avatar}</span>
                <span>${escapeHtml(name)}</span>
            </button>
            <div class="follow-row-actions request-actions">
                <button type="button" class="btn-secondary btn-sm js-req-decline">Odmítnout</button>
                <button type="button" class="btn-primary btn-sm js-req-approve">Potvrdit</button>
            </div>
        `;

        row.querySelector('.follow-row-user').addEventListener('click', async () => {
            profileModal.classList.add('hidden');
            const fresh = await fetchPublicUserByUid(req.fromUid);
            openPublicUserProfile(fresh || {
                uid: req.fromUid, displayName: name, email: '',
                photoURL: req.fromPhotoURL || '', badges: [], sets: [], textbooks: [], folders: []
            });
        });

        const svc = getFollowSvc();
        const approveBtn = row.querySelector('.js-req-approve');
        const declineBtn = row.querySelector('.js-req-decline');

        approveBtn.addEventListener('click', async () => {
            if (!svc || !currentUser) return;
            approveBtn.disabled = true;
            declineBtn.disabled = true;
            try {
                await svc.approveFollowRequest({
                    uid: currentUser.uid,
                    displayName: currentUserName,
                    email: currentUser.email || '',
                    photoURL: currentUserPhoto || ''
                }, req);
                showToast(`${name} tě teď sleduje.`);
            } catch (err) {
                console.error('Chyba schválení žádosti:', err);
                showToast(followErrorMessage(err, 'Žádost se nepodařilo schválit.'));
                approveBtn.disabled = false;
                declineBtn.disabled = false;
            }
        });

        declineBtn.addEventListener('click', async () => {
            if (!svc || !currentUser) return;
            approveBtn.disabled = true;
            declineBtn.disabled = true;
            try {
                await svc.declineFollowRequest(currentUser.uid, req.fromUid);
                showToast('Žádost odmítnuta.');
            } catch (err) {
                console.error('Chyba odmítnutí žádosti:', err);
                showToast(followErrorMessage(err, 'Žádost se nepodařilo odmítnout.'));
                approveBtn.disabled = false;
                declineBtn.disabled = false;
            }
        });

        list.appendChild(row);

        // aktuální jméno a fotka přímo z profilu (i pro přihlášení přes Google)
        fetchPublicUserByUid(req.fromUid).then(profile => {
            if (!profile) return;
            req.fromName = profile.displayName || req.fromName;
            req.fromPhotoURL = profile.photoURL || req.fromPhotoURL || '';
            const nameEl = row.querySelector('.follow-row-user > span:last-child');
            if (nameEl) nameEl.textContent = req.fromName || 'Uživatel';
            const avEl = row.querySelector('.follow-row-avatar');
            if (avEl) {
                avEl.innerHTML = req.fromPhotoURL
                    ? `<img src="${escapeHtml(req.fromPhotoURL)}" alt="${escapeHtml(req.fromName || '')}" referrerpolicy="no-referrer">`
                    : escapeHtml((req.fromName || 'U').charAt(0).toUpperCase());
            }
        });
    });
}

function stopFollowRequestsListener() {
    if (unsubscribeFollowRequests) {
        unsubscribeFollowRequests();
        unsubscribeFollowRequests = null;
    }
    pendingFollowRequests = [];
    followRequestsFirstSnapshot = true;
    renderFollowNotifications();
}

function startFollowRequestsListener() {
    stopFollowRequestsListener();
    const svc = getFollowSvc();
    if (!svc || !currentUser) return;

    unsubscribeFollowRequests = svc.subscribeIncomingRequests(
        currentUser.uid,
        (rows) => {
            const knownIds = new Set(pendingFollowRequests.map(r => r.id));
            const fresh = rows.filter(r => !knownIds.has(r.id));
            pendingFollowRequests = rows;
            renderFollowNotifications();
            if (!followRequestsFirstSnapshot && fresh.length) {
                showToast(`Nová žádost o sledování od ${fresh[0].fromName || 'uživatele'}.`);
            }
            followRequestsFirstSnapshot = false;
        },
        (err) => {
            console.error('Chyba načítání žádostí o sledování:', err);
            if (err && err.code === 'permission-denied') {
                showToast('Žádosti o sledování nelze číst – zkontroluj Firestore pravidla (firestore.rules).');
            }
        }
    );
}

function updateProfileUI(user) {
    if (user) {
        const displayName = currentUserName && currentUserName !== 'Já'
            ? currentUserName
            : (user.displayName || (user.email ? user.email.split('@')[0] : 'Uživatel'));
        currentUserName = displayName;

        btnOpenProfile.classList.add('is-logged-in');
        btnOpenProfile.title = displayName;
        renderAvatarElement(btnOpenProfile, displayName, currentUserPhoto);

        renderAvatarElement(document.getElementById('profile-avatar-lg'), displayName, currentUserPhoto);
        document.getElementById('profile-user-name').textContent = currentUserName;
        document.getElementById('profile-user-email').textContent = user.email || '';
    } else {
        currentUserName = 'Já';
        currentUserPhoto = '';
        currentUserBadges = [];
        cloudScoreBase = 0;
        cloudTestsBase = 0;
        recomputeUserScore();
        btnOpenProfile.textContent = 'Profil';
        btnOpenProfile.classList.remove('is-logged-in');
        btnOpenProfile.title = 'Profil';
    }
}

function refreshActiveViewAfterSync() {
    populateCreateSelectors();
    const activeView = document.querySelector('.view.active');
    if (!activeView) return;
    if (activeView.id === 'view-prehled') renderRecent(document.getElementById('search-home').value);
    else if (activeView.id === 'view-knihovna') renderLibrary(document.getElementById('search-library').value);
    else if (activeView.id === 'view-uceni-hub') renderStudyHub();
    else if (activeView.id === 'view-detail-ucebnice' && currentTextbook) openTextbookDetail(currentTextbook.id);
    else if (activeView.id === 'view-detail-slozky' && currentFolder) openFolderDetail(currentFolder.id);
    else if (activeView.id === 'view-uceni' && currentSet && !isEditMode && !isViewingExternalSet) {
        const updated = allSets.find(s => s.id === currentSet.id);
        if (updated) {
            currentSet = updated;
            renderSetHeaderDetails();
            updateStarredCount();
            renderStudyView();
        }
    }
}

// === 1D. OTEVŘENÍ SDÍLENÉ SADY Z ODKAZU (?share=...) ===
async function checkSharedSetInUrl() {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('share');
    if (!shareId || !db || !navigator.onLine) return;

    try {
        const snap = await db.collection('sharedSets').doc(shareId).get();
        if (!snap.exists) {
            showToast('Sdílená sada nebyla nalezena.');
            return;
        }
        const sharedSet = snap.data() || {};
        sharedSet.cards = Array.isArray(sharedSet.cards) ? sharedSet.cards : [];

        if (sharedSet.authorUid) {
            try {
                const authorSnap = await db.collection('users').doc(sharedSet.authorUid).get();
                if (authorSnap.exists) {
                    const authorData = authorSnap.data() || {};
                    if (authorData.displayName) sharedSet.author = authorData.displayName;
                }
            } catch {}
        }

        returnViewFromStudy = 'view-prehled';
        closeAuthGate();
        openExternalStudyMode(sharedSet, { isHubSession: false });

        window.history.replaceState({ viewId: 'view-uceni' }, document.title, window.location.pathname);
    } catch (err) {
        console.error('Chyba načítání sdílené sady:', err);
        showToast('Nepodařilo se načíst sdílenou sadu.');
    }
}

if (auth) {
    auth.onAuthStateChanged((user) => {
        if (unsubscribeUserDoc) {
            unsubscribeUserDoc();
            unsubscribeUserDoc = null;
        }

        currentUser = user;
        updateProfileUI(user);

        if (user && db) {
            startFollowRequestsListener();
        } else {
            stopFollowRequestsListener();
        }

        if (user && db) {
            closeAuthGate();
            const docRef = db.collection('users').doc(user.uid);
            const fallbackName = user.displayName || (user.email ? user.email.split('@')[0] : 'Uživatel');

            unsubscribeUserDoc = docRef.onSnapshot((docSnap) => {
                if (docSnap.metadata.hasPendingWrites) return;

                if (docSnap.exists) {
                    const data = docSnap.data();
                    if (data.displayName) currentUserName = data.displayName;
                    if (typeof data.photoURL === 'string') currentUserPhoto = data.photoURL;
                    cloudScoreBase = Number(data.testScore) || 0;
                    cloudTestsBase = Number(data.testsTaken) || 0;
                    recomputeUserScore();
                    flushPendingScore();
                    currentUserBadges = window.LimudFollow
                        ? window.LimudFollow.normalizeBadges(data.badges || [])
                        : [];
                    allSets = normalizeSetsArray(data.sets || []);
                    allFolders = normalizeFoldersArray(data.folders || []);
                    allTextbooks = normalizeTextbooksArray(data.textbooks || []);
                    syncOwnSetsAuthorName();
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(allSets));
                    localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(allFolders));
                    localStorage.setItem(TEXTBOOKS_STORAGE_KEY, JSON.stringify(allTextbooks));
                    updateProfileUI(user);
                    refreshActiveViewAfterSync();
                    migrateLegacyAuthors();

                    if (!data.displayName) {
                        docRef.set({ uid: user.uid, displayName: fallbackName, email: user.email || '' }, { merge: true }).catch(() => {});
                    }
                } else {
                    syncOwnSetsAuthorName();
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(allSets));
                    docRef.set({
                        uid: user.uid,
                        displayName: fallbackName,
                        email: user.email || '',
                        photoURL: currentUserPhoto || '',
                        badges: currentUserBadges,
                        sets: allSets,
                        folders: allFolders,
                        textbooks: allTextbooks,
                        updatedAt: Date.now()
                    }).catch(err => console.error('Chyba prvního nahrání:', err));
                }
            }, (err) => {
                console.error('Chyba načítání z cloudu:', err);
            });
        } else if (!sessionStorage.getItem(GUEST_DISMISSED_KEY) && !new URLSearchParams(window.location.search).get('share')) {
            openAuthScreen('welcome');
        }
    });
} else if (!sessionStorage.getItem(GUEST_DISMISSED_KEY)) {
    openAuthScreen('welcome');
}

// === 2. NAVIGACE MEZI OBRAZOVKAMI A ROZBALOVACÍ SHEET '+' ===
const navItems = document.querySelectorAll('.nav-item[data-target]');
const views = document.querySelectorAll('.view');
const bottomNav = document.getElementById('bottom-nav');

const createSheetBackdrop = document.getElementById('create-sheet-backdrop');
const btnNavCreateSheet = document.getElementById('btn-nav-create-sheet');

const entitySheetBackdrop = document.getElementById('entity-create-sheet-backdrop');
const entitySheetHeading = document.getElementById('entity-sheet-heading');
const entitySheetIcon = document.getElementById('entity-sheet-icon');
const entitySheetInput = document.getElementById('entity-sheet-input');
let entitySheetKind = 'textbook';

function syncNavHighlight() {
    const sheetOpen = createSheetBackdrop && !createSheetBackdrop.classList.contains('hidden');
    const activeView = document.querySelector('.view.active');
    const activeViewId = activeView ? activeView.id : 'view-prehled';

    if (sheetOpen) {
        navItems.forEach(nav => nav.classList.remove('active'));
        if (btnNavCreateSheet) btnNavCreateSheet.classList.add('active');
    } else {
        navItems.forEach(nav => nav.classList.toggle('active', nav.dataset.target === activeViewId));
        if (btnNavCreateSheet) btnNavCreateSheet.classList.toggle('active', activeViewId === 'view-vytvorit');
    }
}

function openCreateSheet() {
    if (!createSheetBackdrop) return;
    createSheetBackdrop.classList.remove('hidden');
    syncNavHighlight();
}

function closeCreateSheet() {
    if (!createSheetBackdrop) return;
    createSheetBackdrop.classList.add('hidden');
    syncNavHighlight();
}

let entitySheetSubmit = null;
const entitySheetConfirmBtn = document.getElementById('btn-entity-sheet-confirm');

function updateEntitySheetReady() {
    const ready = !!(entitySheetInput && entitySheetInput.value.trim());
    if (!entitySheetConfirmBtn) return;
    entitySheetConfirmBtn.disabled = !ready;
    entitySheetConfirmBtn.classList.toggle('is-ready', ready);
}

// Obecný dialog pro zadání názvu (vytvoření i přejmenování)
function openNameSheet({ heading, placeholder, iconHtml, value = '', onSubmit }) {
    closeCreateSheet();
    if (!entitySheetBackdrop) return;
    entitySheetHeading.textContent = heading;
    entitySheetInput.placeholder = placeholder;
    entitySheetIcon.innerHTML = iconHtml;
    entitySheetInput.value = value;
    entitySheetSubmit = onSubmit;
    updateEntitySheetReady();
    entitySheetBackdrop.classList.remove('hidden');
    setTimeout(() => {
        entitySheetInput.focus();
        entitySheetInput.select();
    }, 30);
}

function openEntityCreateSheet(kind) {
    entitySheetKind = kind === 'folder' ? 'folder' : 'textbook';
    const isFolder = entitySheetKind === 'folder';
    openNameSheet({
        heading: isFolder ? 'Nová složka' : 'Nová učebnice',
        placeholder: isFolder ? 'Název složky' : 'Název učebnice',
        iconHtml: isFolder ? FOLDER_OUTLINE_ICON : TEXTBOOK_OUTLINE_ICON,
        onSubmit: (val) => {
            if (isFolder) {
                allFolders.unshift({ id: 'folder-' + Date.now(), name: val, lastOpened: Date.now() });
                saveFolders(allFolders);
                showToast('Složka vytvořena.');
            } else {
                allTextbooks.unshift({ id: 'tb-' + Date.now(), title: val, lastOpened: Date.now() });
                saveTextbooks(allTextbooks);
                showToast('Učebnice vytvořena.');
            }
            populateCreateSelectors();
            const activeView = document.querySelector('.view.active');
            if (activeView && activeView.id === 'view-knihovna') {
                renderLibrary(document.getElementById('search-library').value);
            } else if (activeView && activeView.id === 'view-uceni-hub') {
                renderStudyHub();
            }
        }
    });
}

function closeEntityCreateSheet() {
    if (!entitySheetBackdrop) return;
    entitySheetBackdrop.classList.add('hidden');
    entitySheetSubmit = null;
}

function confirmEntityCreateSheet() {
    const val = entitySheetInput ? entitySheetInput.value.trim() : '';
    if (!val) return; // bez názvu nejde potvrdit
    const submit = entitySheetSubmit;
    closeEntityCreateSheet();
    if (submit) submit(val);
}

if (btnNavCreateSheet) {
    btnNavCreateSheet.addEventListener('click', () => {
        const isOpen = createSheetBackdrop && !createSheetBackdrop.classList.contains('hidden');
        if (isOpen) closeCreateSheet();
        else openCreateSheet();
    });
}

document.getElementById('btn-close-create-sheet').addEventListener('click', closeCreateSheet);
if (createSheetBackdrop) {
    createSheetBackdrop.addEventListener('click', (e) => {
        if (e.target === createSheetBackdrop) closeCreateSheet();
    });
}

document.getElementById('btn-sheet-new-set').addEventListener('click', () => {
    closeCreateSheet();
    startNewSetCreator();
    showView('view-vytvorit');
});

document.getElementById('btn-sheet-new-folder').addEventListener('click', () => {
    openEntityCreateSheet('folder');
});

document.getElementById('btn-sheet-new-textbook').addEventListener('click', () => {
    openEntityCreateSheet('textbook');
});

document.getElementById('btn-entity-sheet-cancel').addEventListener('click', closeEntityCreateSheet);
document.getElementById('btn-entity-sheet-confirm').addEventListener('click', confirmEntityCreateSheet);
if (entitySheetInput) {
    entitySheetInput.addEventListener('input', updateEntitySheetReady);
    entitySheetInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            confirmEntityCreateSheet();
        }
    });
}
if (entitySheetBackdrop) {
    entitySheetBackdrop.addEventListener('click', (e) => {
        if (e.target === entitySheetBackdrop) closeEntityCreateSheet();
    });
}

let isNavigatingBack = false;

function scrollPageToTop() {
    try {
        window.scrollTo(0, 0);
        if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
    } catch {}
}

if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
}
scrollPageToTop();
window.addEventListener('load', scrollPageToTop);
window.addEventListener('pageshow', scrollPageToTop);

// Na telefonu je navigace dole a v detailech se schová. Na počítači je to menu vlevo,
// které zůstává vidět všude kromě celoobrazovkových her a testů.
const DESKTOP_NAV_QUERY = '(min-width: 1000px)';
const NAV_HIDDEN_MOBILE = ['view-uceni', 'view-test', 'view-cards', 'view-contents', 'view-az', 'view-detail-slozky', 'view-detail-ucebnice'];
const NAV_HIDDEN_DESKTOP = ['view-test', 'view-cards', 'view-az'];

function applyNavVisibility(viewId) {
    const id = viewId || document.querySelector('.view.active')?.id || 'view-prehled';
    const desktop = window.matchMedia && window.matchMedia(DESKTOP_NAV_QUERY).matches;
    const hide = (desktop ? NAV_HIDDEN_DESKTOP : NAV_HIDDEN_MOBILE).includes(id);
    bottomNav.style.display = hide ? 'none' : 'flex';
    document.body.classList.toggle('nav-hidden', hide);
}

if (window.matchMedia) {
    const navMq = window.matchMedia(DESKTOP_NAV_QUERY);
    const onNavMqChange = () => applyNavVisibility();
    if (navMq.addEventListener) navMq.addEventListener('change', onNavMqChange);
    else if (navMq.addListener) navMq.addListener(onNavMqChange);
}

const scrollMemory = {};
const SCROLL_RESTORE_FROM = ['view-uceni', 'view-test', 'view-cards', 'view-contents'];

function restoreScrollTo(y) {
    const apply = () => {
        try { window.scrollTo(0, y); } catch {}
    };
    requestAnimationFrame(() => {
        apply();
        requestAnimationFrame(apply);
    });
    setTimeout(apply, 120);
}

function showView(viewId) {
    const prevView = document.querySelector('.view.active')?.id || 'view-prehled';
    // zapamatuj, kam byl uživatel v opouštěné obrazovce odscrollovaný
    scrollMemory[prevView] = window.scrollY || document.documentElement.scrollTop || 0;

    closeCreateSheet();
    views.forEach(v => v.classList.toggle('active', v.id === viewId));

    // návrat ze sady (testu, kartiček, obsahu) → stejná pozice v seznamu, jinak nahoru
    const savedY = scrollMemory[viewId];
    const restoring = prevView !== viewId && SCROLL_RESTORE_FROM.includes(prevView) && savedY > 0;
    if (restoring) restoreScrollTo(savedY);
    else scrollPageToTop();
    syncNavHighlight();

    applyNavVisibility(viewId);

    if (viewId === 'view-prehled') renderRecent(document.getElementById('search-home').value);
    if (viewId === 'view-vytvorit') populateCreateSelectors();
    if (viewId === 'view-knihovna') {
        updateLibraryCreateButtons();
        renderLibrary(document.getElementById('search-library').value);
    }
    if (viewId === 'view-uceni-hub') renderStudyHub();

    if (!isNavigatingBack && prevView !== viewId) {
        try {
            window.history.pushState({ viewId }, '', `#${viewId}`);
        } catch {}
    }
}

window.addEventListener('popstate', (event) => {
    const stateView = event.state && event.state.viewId ? event.state.viewId : 'view-prehled';
    isNavigatingBack = true;

    const activeView = document.querySelector('.view.active')?.id;
    if (activeView === 'view-uceni') {
        isHubFilteredSession = false;
        if (returnViewFromStudy === 'view-detail-slozky' && currentFolder) {
            openFolderDetail(currentFolder.id, returnViewFromFolder);
        } else if (returnViewFromStudy === 'view-detail-ucebnice' && currentTextbook) {
            openTextbookDetail(currentTextbook.id);
        } else if (returnViewFromStudy === 'view-public-user' && currentPublicProfile) {
            openPublicUserProfile(currentPublicProfile);
        } else {
            showView(returnViewFromStudy || 'view-prehled');
        }
    } else if (activeView === 'view-test' || activeView === 'view-cards') {
        showView('view-uceni');
    } else if (activeView === 'view-az') {
        showView('view-uceni-hub');
    } else if (activeView === 'view-contents') {
        if (currentTextbook) openTextbookDetail(currentTextbook.id);
        else showView('view-knihovna');
    } else if (activeView === 'view-detail-slozky' || activeView === 'view-detail-ucebnice') {
        currentFolder = null;
        currentTextbook = null;
        showView('view-knihovna');
    } else if (activeView === 'view-public-user') {
        currentPublicProfile = null;
        showView('view-prehled');
    } else {
        showView(stateView);
    }

    isNavigatingBack = false;
});

navItems.forEach(item => {
    item.addEventListener('click', () => {
        currentTextbook = null;
        currentFolder = null;
        currentPublicProfile = null;
        showView(item.dataset.target);
    });
});

const subTabs = document.querySelectorAll('.sub-tab');
function updateLibraryCreateButtons() {
    const activeTabEl = document.querySelector('.sub-tab.active');
    const activeSub = activeTabEl ? activeTabEl.dataset.subtab : 'ucebnice';
    const btnNewTb = document.getElementById('btn-new-textbook-lib');
    const btnNewFolder = document.getElementById('btn-new-folder-lib');
    if (btnNewTb) btnNewTb.classList.toggle('hidden', activeSub !== 'ucebnice');
    if (btnNewFolder) btnNewFolder.classList.toggle('hidden', activeSub !== 'slozky');
    const btnNewSet = document.getElementById('btn-new-set-lib');
    if (btnNewSet) btnNewSet.classList.toggle('hidden', activeSub !== 'sady');
}

subTabs.forEach(tab => {
    tab.addEventListener('click', () => {
        subTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        updateLibraryCreateButtons();
        renderLibrary(document.getElementById('search-library').value);
    });
});

// === 2B. ČTVRTÁ ZÁLOŽKA: UČENÍ HUB ===
const hubState = {
    mode: 'list',
    selectedByTextbook: new Map(),
    selectedByFolder: new Map(),
    selectedStandaloneSets: new Set(),
    selectedPosKeys: new Set(),
    selectedBinyanKeys: new Set(),
    starredOnly: false,
    picker: null
};

function getSetsForTextbookSorted(tbId) {
    return allSets
        .filter(s => String(s.textbookId || '') === String(tbId))
        .sort((a, b) => (a.lessonLabel || a.title).localeCompare((b.lessonLabel || b.title), 'cs', { numeric: true }));
}

function getSetsForFolder(folderId) {
    return allSets.filter(s => Array.isArray(s.folderIds) && s.folderIds.map(String).includes(String(folderId)));
}

function getStandaloneSets() {
    return allSets.filter(s => {
        const hasTextbook = Boolean(s.textbookId);
        const hasFolder = Array.isArray(s.folderIds) && s.folderIds.length > 0;
        return !hasTextbook && !hasFolder;
    });
}

function getSelectedScopeSetIds() {
    const ids = new Set();
    hubState.selectedByTextbook.forEach(setIds => setIds.forEach(id => ids.add(String(id))));
    hubState.selectedByFolder.forEach(setIds => setIds.forEach(id => ids.add(String(id))));
    hubState.selectedStandaloneSets.forEach(id => ids.add(String(id)));
    return ids;
}

function getHubScopeCardsPool() {
    const selectedIds = getSelectedScopeSetIds();
    const targetSets = selectedIds.size > 0
        ? allSets.filter(s => selectedIds.has(String(s.id)))
        : allSets;

    const pool = [];
    targetSets.forEach(setObj => {
        (setObj.cards || []).forEach(c => {
            pool.push({
                term: c.term,
                translation: c.translation,
                context: c.context || '',
                pos: c.pos || (c.binyan ? 'verb' : ''),
                binyan: c.binyan || '',
                gender: normalizeGender(c.gender),
                sourceSetId: c.sourceSetId || setObj.id,
                sourceSetTitle: c.sourceSetTitle || setObj.title || '',
                starred: !!c.starred,
                leitnerBox: Math.min(LEITNER_MAX_BOX, Math.max(1, Number(c.leitnerBox) || 1)),
                srs: normalizeSrs(c.srs),
                lastReviewed: Number(c.lastReviewed) || 0
            });
        });
    });
    return pool;
}

function getAvailablePosEntries(pool) {
    const counts = new Map();
    pool.forEach(card => {
        const key = card.pos || (card.binyan ? 'verb' : '');
        if (!key) return;
        counts.set(key, (counts.get(key) || 0) + 1);
    });

    return POS_OPTIONS
        .filter(p => counts.has(p.key))
        .map(p => ({ key: p.key, label: p.label, count: counts.get(p.key) }));
}

function getAvailableBinyanEntries(pool) {
    const counts = new Map();
    pool.forEach(card => {
        if (!card.binyan) return;
        const pos = card.pos || 'verb';
        if (pos !== 'verb') return;
        counts.set(card.binyan, (counts.get(card.binyan) || 0) + 1);
    });

    const entries = BINYAN_OPTIONS
        .filter(b => counts.has(b.key))
        .map(b => ({ key: b.key, label: b.tag, count: counts.get(b.key) }));

    counts.forEach((count, key) => {
        if (!entries.some(e => e.key === key)) {
            entries.push({ key, label: key, count });
        }
    });

    return entries;
}

function getHubFilteredCards() {
    const pool = getHubScopeCardsPool();
    return pool.filter(card => {
        const posKey = card.pos || (card.binyan ? 'verb' : '');
        const binyanKey = card.binyan || '';

        if (hubState.starredOnly && !card.starred) return false;

        if (hubState.selectedPosKeys.size > 0) {
            if (!posKey || !hubState.selectedPosKeys.has(posKey)) return false;
        }
        if (hubState.selectedBinyanKeys.size > 0) {
            if (!binyanKey || !hubState.selectedBinyanKeys.has(binyanKey)) return false;
        }
        return true;
    });
}

function setHubBubbleBadge(btnId, badgeId, count) {
    const btn = document.getElementById(btnId);
    const badge = document.getElementById(badgeId);
    if (btn) {
        btn.classList.toggle('active', count > 0);
        btn.setAttribute('aria-pressed', String(count > 0));
    }
    if (badge) {
        badge.textContent = String(count);
        badge.classList.toggle('hidden', count === 0);
    }
}

function renderStudyHub() {
    let tbSetsCount = 0;
    hubState.selectedByTextbook.forEach(setIds => { tbSetsCount += setIds.size; });

    let folderSetsCount = 0;
    hubState.selectedByFolder.forEach(setIds => { folderSetsCount += setIds.size; });

    const standaloneCount = hubState.selectedStandaloneSets.size;

    setHubBubbleBadge('btn-hub-bubble-textbook', 'hub-badge-textbook', tbSetsCount);
    setHubBubbleBadge('btn-hub-bubble-folder', 'hub-badge-folder', folderSetsCount);
    setHubBubbleBadge('btn-hub-bubble-set', 'hub-badge-set', standaloneCount);

    const selectedSetIds = getSelectedScopeSetIds();
    const chipsContainer = document.getElementById('hub-selected-scope-chips');
    if (chipsContainer) {
        chipsContainer.innerHTML = '';
        const setMap = new Map(allSets.map(s => [String(s.id), s]));
        selectedSetIds.forEach(setId => {
            const s = setMap.get(String(setId));
            if (!s) return;
            const label = s.lessonLabel ? `${s.title} (${s.lessonLabel})` : s.title;
            const chip = document.createElement('span');
            chip.className = 'hub-chip';
            chip.textContent = label;
            chipsContainer.appendChild(chip);
        });
    }

    const pool = getHubScopeCardsPool();
    const posEntries = getAvailablePosEntries(pool);
    const validPosKeys = new Set(posEntries.map(p => p.key));
    Array.from(hubState.selectedPosKeys).forEach(k => {
        if (!validPosKeys.has(k)) hubState.selectedPosKeys.delete(k);
    });

    const posListEl = document.getElementById('hub-pos-list');
    if (posListEl) {
        posListEl.innerHTML = '';
        if (posEntries.length === 0) {
            posListEl.innerHTML = '<span class="field-sublabel">Žádné slovní druhy ve zvoleném rozsahu.</span>';
        } else {
            posEntries.forEach(entry => {
                const pill = document.createElement('button');
                pill.type = 'button';
                pill.className = `hub-filter-pill${hubState.selectedPosKeys.has(entry.key) ? ' active' : ''}`;
                pill.textContent = `${entry.label} (${entry.count})`;
                pill.addEventListener('click', () => {
                    if (hubState.selectedPosKeys.has(entry.key)) hubState.selectedPosKeys.delete(entry.key);
                    else hubState.selectedPosKeys.add(entry.key);
                    renderStudyHub();
                });
                posListEl.appendChild(pill);
            });
        }
    }

    const binyanEntries = getAvailableBinyanEntries(pool);
    const validBinyanKeys = new Set(binyanEntries.map(b => b.key));
    Array.from(hubState.selectedBinyanKeys).forEach(k => {
        if (!validBinyanKeys.has(k)) hubState.selectedBinyanKeys.delete(k);
    });

    const hasVerbSelected = hubState.selectedPosKeys.has('verb');
    const stemsSectionEl = document.getElementById('hub-verb-stems-section');
    const stemsListEl = document.getElementById('hub-verb-stems-list');

    if (stemsSectionEl && stemsListEl) {
        const showStems = binyanEntries.length > 0 || hasVerbSelected;
        stemsSectionEl.classList.toggle('hidden', !showStems);
        stemsListEl.innerHTML = '';

        const itemsToRender = binyanEntries.length > 0
            ? binyanEntries
            : BINYAN_OPTIONS.map(b => ({ key: b.key, label: b.tag, count: 0 }));

        itemsToRender.forEach(entry => {
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.className = `hub-filter-pill${hubState.selectedBinyanKeys.has(entry.key) ? ' active' : ''}`;
            pill.textContent = entry.count > 0 ? `${entry.label} (${entry.count})` : entry.label;
            pill.addEventListener('click', () => {
                if (hubState.selectedBinyanKeys.has(entry.key)) hubState.selectedBinyanKeys.delete(entry.key);
                else hubState.selectedBinyanKeys.add(entry.key);
                renderStudyHub();
            });
            stemsListEl.appendChild(pill);
        });
    }

    const filteredCards = getHubFilteredCards();
    const summaryEl = document.getElementById('hub-selection-summary');
    if (summaryEl) {
        const scopeLabel = selectedSetIds.size > 0
            ? `${selectedSetIds.size} sad`
            : 'všechny sady';
        summaryEl.textContent = `Vybráno: ${scopeLabel} • ${filteredCards.length} slovíček`;
    }

    const starSwitch = document.getElementById('hub-starred-switch');
    if (starSwitch) {
        starSwitch.classList.toggle('is-on', hubState.starredOnly);
        starSwitch.setAttribute('aria-checked', String(hubState.starredOnly));
    }
    const starHint = document.getElementById('hub-starred-hint');
    if (starHint) {
        const starredInScope = pool.filter(c => c.starred).length;
        starHint.textContent = starredInScope > 0
            ? `V rozsahu máš ${starredInScope} označených slovíček.`
            : 'V tomto rozsahu zatím nemáš žádná označená slovíčka.';
    }
}

function setPickerConfirmVisualState(confirmed) {
    const btnConfirm = document.getElementById('btn-hub-picker-confirm');
    if (!btnConfirm) return;
    btnConfirm.classList.toggle('is-confirmed', !!confirmed);
    btnConfirm.classList.toggle('is-active-click', !!confirmed);
}

function openHubPicker(config) {
    hubState.picker = config;
    const backdrop = document.getElementById('hub-picker-sheet-backdrop');
    if (!backdrop) return;
    setPickerConfirmVisualState(false);
    backdrop.classList.remove('hidden');
    renderHubPicker();
}

function closeHubPicker() {
    hubState.picker = null;
    setPickerConfirmVisualState(false);
    const backdrop = document.getElementById('hub-picker-sheet-backdrop');
    if (backdrop) backdrop.classList.add('hidden');
}

function getHubPickerItems() {
    const picker = hubState.picker;
    if (!picker) return [];

    if (picker.type === 'textbooks') {
        return allTextbooks.map(tb => ({
            id: String(tb.id),
            title: tb.title,
            subtitle: `${getSetsForTextbookSorted(tb.id).length} sad`
        }));
    }

    if (picker.type === 'textbook-lessons') {
        const tbId = picker.queueIds[picker.stepIndex];
        return getSetsForTextbookSorted(tbId).map(s => ({
            id: String(s.id),
            title: s.lessonLabel ? `${s.lessonLabel} – ${s.title}` : s.title,
            subtitle: `${(s.cards || []).length} slovíček`
        }));
    }

    if (picker.type === 'folders') {
        return allFolders.map(f => ({
            id: String(f.id),
            title: f.name,
            subtitle: `${getSetsForFolder(f.id).length} sad`
        }));
    }

    if (picker.type === 'folder-sets') {
        const folderId = picker.queueIds[picker.stepIndex];
        return getSetsForFolder(folderId).map(s => ({
            id: String(s.id),
            title: s.title,
            subtitle: `${(s.cards || []).length} slovíček`
        }));
    }

    if (picker.type === 'standalone-sets') {
        return getStandaloneSets().map(s => ({
            id: String(s.id),
            title: s.title,
            subtitle: `${(s.cards || []).length} slovíček`
        }));
    }

    return [];
}

function syncHubPickerToolbar(items) {
    const picker = hubState.picker;
    if (!picker) return;

    const countEl = document.getElementById('hub-picker-count-label');
    const toggleAllBtn = document.getElementById('btn-hub-picker-toggle-all');

    if (countEl) countEl.textContent = `Vybráno: ${picker.draftSet.size}`;
    if (toggleAllBtn) {
        const allIds = items.map(i => i.id);
        const allChecked = allIds.length > 0 && allIds.every(id => picker.draftSet.has(id));
        toggleAllBtn.textContent = allChecked ? 'Zrušit vše' : 'Vybrat vše';
    }
}

function renderHubPicker() {
    const picker = hubState.picker;
    if (!picker) return;

    const titleEl = document.getElementById('hub-picker-sheet-title');
    const stepEl = document.getElementById('hub-picker-sheet-step');
    const listEl = document.getElementById('hub-picker-sheet-list');
    const toggleAllBtn = document.getElementById('btn-hub-picker-toggle-all');

    if (picker.type === 'textbooks') {
        titleEl.textContent = 'Vyber učebnice';
        stepEl.classList.add('hidden');
    } else if (picker.type === 'textbook-lessons') {
        const tb = getTextbookById(picker.queueIds[picker.stepIndex]);
        titleEl.textContent = tb ? tb.title : 'Sady učebnice';
        stepEl.textContent = `Učebnice ${picker.stepIndex + 1} z ${picker.queueIds.length}`;
        stepEl.classList.toggle('hidden', picker.queueIds.length <= 1);
    } else if (picker.type === 'folders') {
        titleEl.textContent = 'Vyber složky';
        stepEl.classList.add('hidden');
    } else if (picker.type === 'folder-sets') {
        const f = allFolders.find(item => String(item.id) === String(picker.queueIds[picker.stepIndex]));
        titleEl.textContent = f ? f.name : 'Sady ve složce';
        stepEl.textContent = `Složka ${picker.stepIndex + 1} z ${picker.queueIds.length}`;
        stepEl.classList.toggle('hidden', picker.queueIds.length <= 1);
    } else if (picker.type === 'standalone-sets') {
        titleEl.textContent = 'Sady mimo složku';
        stepEl.classList.add('hidden');
    }

    const items = getHubPickerItems();
    listEl.innerHTML = '';

    if (items.length === 0) {
        listEl.innerHTML = '<div class="empty-state">Zde zatím nejsou žádné položky.</div>';
    } else {
        items.forEach(item => {
            const checked = picker.draftSet.has(item.id);
            const label = document.createElement('label');
            label.className = 'hub-choice-row';
            label.innerHTML = `
                <input type="checkbox" value="${escapeHtml(item.id)}" ${checked ? 'checked' : ''}>
                <span class="hub-choice-main">
                    <span class="hub-choice-title">${escapeHtml(item.title)}</span>
                    <span class="hub-choice-sub">${escapeHtml(item.subtitle)}</span>
                </span>
            `;
            const input = label.querySelector('input[type="checkbox"]');
            input.addEventListener('change', () => {
                if (input.checked) picker.draftSet.add(item.id);
                else picker.draftSet.delete(item.id);
                syncHubPickerToolbar(items);
            });
            listEl.appendChild(label);
        });
    }

    syncHubPickerToolbar(items);

    if (toggleAllBtn) {
        toggleAllBtn.onclick = () => {
            const allIds = items.map(i => i.id);
            const allChecked = allIds.length > 0 && allIds.every(id => picker.draftSet.has(id));
            if (allChecked) allIds.forEach(id => picker.draftSet.delete(id));
            else allIds.forEach(id => picker.draftSet.add(id));
            renderHubPicker();
        };
    }
}

function confirmHubPicker() {
    const picker = hubState.picker;
    if (!picker) return;

    setPickerConfirmVisualState(true);

    if (picker.type === 'textbooks') {
        const chosenTbIds = Array.from(picker.draftSet);
        Array.from(hubState.selectedByTextbook.keys()).forEach(existingId => {
            if (!chosenTbIds.includes(String(existingId))) {
                hubState.selectedByTextbook.delete(existingId);
            }
        });
        if (chosenTbIds.length === 0) {
            closeHubPicker();
            renderStudyHub();
            return;
        }
        const firstTbId = chosenTbIds[0];
        openHubPicker({
            type: 'textbook-lessons',
            stepIndex: 0,
            queueIds: chosenTbIds,
            draftSet: new Set(hubState.selectedByTextbook.get(firstTbId) || [])
        });
        return;
    }

    if (picker.type === 'textbook-lessons') {
        const currentTbId = picker.queueIds[picker.stepIndex];
        hubState.selectedByTextbook.set(String(currentTbId), new Set(picker.draftSet));
        const nextStep = picker.stepIndex + 1;
        if (nextStep < picker.queueIds.length) {
            const nextTbId = picker.queueIds[nextStep];
            openHubPicker({
                type: 'textbook-lessons',
                stepIndex: nextStep,
                queueIds: picker.queueIds,
                draftSet: new Set(hubState.selectedByTextbook.get(nextTbId) || [])
            });
            return;
        }
        closeHubPicker();
        renderStudyHub();
        return;
    }

    if (picker.type === 'folders') {
        const chosenFolderIds = Array.from(picker.draftSet);
        Array.from(hubState.selectedByFolder.keys()).forEach(existingId => {
            if (!chosenFolderIds.includes(String(existingId))) {
                hubState.selectedByFolder.delete(existingId);
            }
        });
        if (chosenFolderIds.length === 0) {
            closeHubPicker();
            renderStudyHub();
            return;
        }
        const firstFolderId = chosenFolderIds[0];
        openHubPicker({
            type: 'folder-sets',
            stepIndex: 0,
            queueIds: chosenFolderIds,
            draftSet: new Set(hubState.selectedByFolder.get(firstFolderId) || [])
        });
        return;
    }

    if (picker.type === 'folder-sets') {
        const currentFolderId = picker.queueIds[picker.stepIndex];
        hubState.selectedByFolder.set(String(currentFolderId), new Set(picker.draftSet));
        const nextStep = picker.stepIndex + 1;
        if (nextStep < picker.queueIds.length) {
            const nextFolderId = picker.queueIds[nextStep];
            openHubPicker({
                type: 'folder-sets',
                stepIndex: nextStep,
                queueIds: picker.queueIds,
                draftSet: new Set(hubState.selectedByFolder.get(nextFolderId) || [])
            });
            return;
        }
        closeHubPicker();
        renderStudyHub();
        return;
    }

    if (picker.type === 'standalone-sets') {
        hubState.selectedStandaloneSets = new Set(picker.draftSet);
        closeHubPicker();
        renderStudyHub();
    }
}

function buildHubSessionTitle() {
    const parts = [];
    if (hubState.starredOnly) parts.push('Označená');
    if (hubState.selectedPosKeys.size > 0) {
        const posNames = Array.from(hubState.selectedPosKeys).map(k => {
            const p = getPosOption(k);
            return p ? p.label : k;
        });
        parts.push(posNames.join(', '));
    }
    if (hubState.selectedBinyanKeys.size > 0) {
        const stemNames = Array.from(hubState.selectedBinyanKeys).map(k => {
            const b = getBinyanOption(k);
            return b ? b.tag : k;
        });
        parts.push(stemNames.join(', '));
    }
    const scopeIds = getSelectedScopeSetIds();
    const scopeText = scopeIds.size > 0 ? `${scopeIds.size} sad` : 'Všechny sady';
    return parts.length > 0 ? `${parts.join(' • ')} (${scopeText})` : `Procvičování (${scopeText})`;
}

document.querySelectorAll('#view-uceni-hub .hub-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('#view-uceni-hub .hub-mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        hubState.mode = btn.dataset.hubMode || 'list';
    });
});

document.getElementById('btn-hub-bubble-textbook')?.addEventListener('click', () => {
    openHubPicker({
        type: 'textbooks',
        stepIndex: 0,
        queueIds: [],
        draftSet: new Set(hubState.selectedByTextbook.keys())
    });
});

document.getElementById('btn-hub-bubble-folder')?.addEventListener('click', () => {
    openHubPicker({
        type: 'folders',
        stepIndex: 0,
        queueIds: [],
        draftSet: new Set(hubState.selectedByFolder.keys())
    });
});

document.getElementById('btn-hub-bubble-set')?.addEventListener('click', () => {
    openHubPicker({
        type: 'standalone-sets',
        stepIndex: 0,
        queueIds: [],
        draftSet: new Set(hubState.selectedStandaloneSets)
    });
});

document.getElementById('btn-hub-picker-cancel')?.addEventListener('click', closeHubPicker);
document.getElementById('btn-hub-picker-confirm')?.addEventListener('click', confirmHubPicker);
document.getElementById('hub-picker-sheet-backdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeHubPicker();
});

document.getElementById('btn-pos-select-all')?.addEventListener('click', () => {
    hubState.selectedPosKeys = new Set(getAvailablePosEntries(getHubScopeCardsPool()).map(p => p.key));
    renderStudyHub();
});

document.getElementById('btn-pos-clear-all')?.addEventListener('click', () => {
    hubState.selectedPosKeys.clear();
    renderStudyHub();
});

document.getElementById('btn-stem-select-all')?.addEventListener('click', () => {
    const available = getAvailableBinyanEntries(getHubScopeCardsPool()).map(b => b.key);
    hubState.selectedBinyanKeys = new Set(available.length > 0 ? available : BINYAN_OPTIONS.map(b => b.key));
    renderStudyHub();
});

document.getElementById('btn-stem-clear-all')?.addEventListener('click', () => {
    hubState.selectedBinyanKeys.clear();
    renderStudyHub();
});

document.getElementById('hub-starred-switch')?.addEventListener('click', () => {
    hubState.starredOnly = !hubState.starredOnly;
    renderStudyHub();
});

document.getElementById('btn-hub-start')?.addEventListener('click', () => {
    const cards = getHubFilteredCards();
    if (cards.length === 0) {
        showToast('Vybraným filtrům neodpovídají žádná slovíčka.');
        return;
    }

    const sessionSet = {
        id: 'hub-session-' + Date.now(),
        title: buildHubSessionTitle(),
        description: '',
        author: currentUserName,
        authorUid: currentUser ? currentUser.uid : '',
        lang: 'other',
        textbookId: '',
        lessonLabel: '',
        folderIds: [],
        lastStudied: Date.now(),
        cards
    };
    sessionSet.lang = detectSetLang(sessionSet);

    returnViewFromStudy = 'view-uceni-hub';
    openExternalStudyMode(sessionSet, { isHubSession: true });
    setStudyMode('list');
});

// === 3. VYKRESLOVÁNÍ UČEBNIC, SLOŽEK A SAD + VYHLEDÁVÁNÍ ===
function normalizeForSearch(text) {
    if (!text) return '';
    return text
        .normalize('NFD')
        .replace(/[\u0591-\u05C7\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function setMatchesQuery(set, normalizedQuery) {
    if (!normalizedQuery) return true;
    if (normalizeForSearch(set.title).includes(normalizedQuery)) return true;
    if (normalizeForSearch(set.description).includes(normalizedQuery)) return true;
    if (normalizeForSearch(set.lessonLabel).includes(normalizedQuery)) return true;
    const tb = getTextbookById(set.textbookId);
    if (tb && normalizeForSearch(tb.title).includes(normalizedQuery)) return true;
    return set.cards.some(c =>
        normalizeForSearch(c.term).includes(normalizedQuery) ||
        normalizeForSearch(c.translation).includes(normalizedQuery) ||
        normalizeForSearch(c.context).includes(normalizedQuery)
    );
}

function createTextbookCardElement(tb) {
    const setsCount = allSets.filter(s => s.textbookId === tb.id).length;

    const card = document.createElement('div');
    card.className = 'set-card';
    card.innerHTML = `
        <div class="set-card-left">
            <div class="textbook-icon-box">${TEXTBOOK_OUTLINE_ICON}</div>
            <div class="set-card-info">
                <h3>${escapeHtml(tb.title)}</h3>
                <div class="set-card-meta"><span>${setsCount} sad</span></div>
            </div>
        </div>
        <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
    `;
    card.addEventListener('click', () => openTextbookDetail(tb.id, 'view-knihovna'));
    return card;
}

// Najde nejlepší shodu hledaného výrazu mezi slovíčky sady (pojem / překlad / kontext)
function findBestMatchingCardIndex(set, normalizedQuery) {
    if (!normalizedQuery || !set || !Array.isArray(set.cards)) return -1;
    let bestIdx = -1;
    let bestScore = 0;
    set.cards.forEach((c, idx) => {
        const t = normalizeForSearch(c.term);
        const tr = normalizeForSearch(c.translation);
        const ctx = normalizeForSearch(c.context);
        let score = 0;
        if (t === normalizedQuery || tr === normalizedQuery) score = 4;
        else if (t.includes(normalizedQuery) || tr.includes(normalizedQuery)) score = 3;
        else if (ctx.includes(normalizedQuery)) score = 1;
        if (score > bestScore) {
            bestScore = score;
            bestIdx = idx;
        }
    });
    return bestIdx;
}

function applyPendingSearchFocus() {
    const focus = pendingSearchFocus;
    pendingSearchFocus = null;
    if (!focus || !currentSet || currentSet.id !== focus.setId) return;

    setTimeout(() => {
        const el = document.querySelector(`#mode-list [data-card-idx="${focus.cardIndex}"]`);
        if (!el) return;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.classList.add('search-hit');
        setTimeout(() => el.classList.remove('search-hit'), 2800);
    }, 140);
}

function createSetCardElement(set, sourceView = 'view-prehled', searchQuery = '') {
    const card = document.createElement('div');
    card.className = 'set-card';
    const tb = getTextbookById(set.textbookId);

    const matchIdx = findBestMatchingCardIndex(set, searchQuery);
    const matchedCard = matchIdx >= 0 ? set.cards[matchIdx] : null;
    const hitHtml = matchedCard
        ? `<span class="set-card-hit">Nalezeno: <bdi>${escapeHtml(matchedCard.term)}</bdi></span>`
        : '';

    // Štítek učebnice / složky dává smysl jen v Přehledu a v seznamu Sady,
    // uvnitř složky či učebnice by byl zbytečný (uživatel ví, kde je).
    const showContainerTag = sourceView === 'view-prehled' || sourceView === 'view-knihovna';

    let tagsHtml = '';
    if (!showContainerTag) {
        tagsHtml = '';
    } else if (tb) {
        const label = set.lessonLabel
            ? `${tb.title} • ${set.lessonLabel}`
            : tb.title;
        tagsHtml += `<span class="set-tag-pill is-textbook is-link" role="link" tabindex="0" data-tag-kind="textbook" data-tag-id="${escapeHtml(tb.id)}">${escapeHtml(label)}</span>`;
    } else if (Array.isArray(set.folderIds) && set.folderIds.length > 0) {
        const firstFolder = allFolders.find(f => String(f.id) === String(set.folderIds[0]));
        if (firstFolder) {
            tagsHtml += `<span class="set-tag-pill is-folder is-link" role="link" tabindex="0" data-tag-kind="folder" data-tag-id="${escapeHtml(firstFolder.id)}">${escapeHtml(firstFolder.name)}</span>`;
        }
    }

    card.innerHTML = `
        <div class="set-card-left">
            <div class="set-icon-box">${SET_OUTLINE_ICON}</div>
            <div class="set-card-info">
                <h3>${escapeHtml(set.title)}</h3>
                <div class="set-card-meta">
                    ${tagsHtml}
                    <span>${set.cards.length} slovíček</span>
                </div>
                ${hitHtml ? `<div class="set-card-meta">${hitHtml}</div>` : ''}
            </div>
        </div>
        <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
    `;

    // štítek učebnice / složky vede na ni, zbytek karty otevře sadu
    card.querySelectorAll('.set-tag-pill.is-link').forEach(pill => {
        const go = (e) => {
            e.stopPropagation();
            if (e.type === 'keydown' && e.key !== 'Enter') return;
            if (pill.dataset.tagKind === 'textbook') openTextbookDetail(pill.dataset.tagId, sourceView);
            else openFolderDetail(pill.dataset.tagId, sourceView);
        };
        pill.addEventListener('click', go);
        pill.addEventListener('keydown', go);
    });

    card.addEventListener('click', () => {
        returnViewFromStudy = sourceView;
        pendingSearchFocus = matchIdx >= 0 ? { setId: set.id, cardIndex: matchIdx } : null;
        openStudyMode(set.id);
    });

    return card;
}

function createFolderCardElement(folder, sourceView = 'view-knihovna') {
    const count = allSets.filter(s => s.folderIds.includes(folder.id)).length;

    const card = document.createElement('div');
    card.className = 'set-card';
    card.innerHTML = `
        <div class="set-card-left">
            <div class="folder-icon-box">${FOLDER_OUTLINE_ICON}</div>
            <div class="set-card-info">
                <h3>${escapeHtml(folder.name)}</h3>
                <div class="set-card-meta"><span>${count} sad</span></div>
            </div>
        </div>
        <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
    `;
    card.addEventListener('click', () => openFolderDetail(folder.id, sourceView));
    return card;
}

function renderRecent(filter = '') {
    const container = document.getElementById('recent-list');
    container.innerHTML = '';

    const query = normalizeForSearch(filter);
    const matchedTextbooks = query
        ? allTextbooks.filter(tb => normalizeForSearch(tb.title).includes(query))
        : [];
    const matchedFolders = query
        ? allFolders.filter(f => normalizeForSearch(f.name).includes(query))
        : [];
    const matchedSets = allSets
        .filter(s => setMatchesQuery(s, query))
        .sort((a, b) => (b.lastStudied || 0) - (a.lastStudied || 0));

    if (matchedTextbooks.length === 0 && matchedFolders.length === 0 && matchedSets.length === 0) {
        container.innerHTML = '<div class="empty-state">Žádné sady k zobrazení.</div>';
        return;
    }

    // Bez hledání ukazujeme jen 4 naposledy otevřené sady, při hledání všechny shody.
    const RECENT_LIMIT = 4;
    const visibleSets = query ? matchedSets : matchedSets.slice(0, RECENT_LIMIT);

    matchedTextbooks.forEach(tb => container.appendChild(createTextbookCardElement(tb)));
    matchedFolders.forEach(folder => container.appendChild(createFolderCardElement(folder, 'view-prehled')));
    visibleSets.forEach(set => container.appendChild(createSetCardElement(set, 'view-prehled', query)));
}

function renderLibrary(filter = '') {
    const container = document.getElementById('library-content');
    const activeTab = document.querySelector('.sub-tab.active').dataset.subtab;
    const query = normalizeForSearch(filter);
    container.innerHTML = '';

    if (activeTab === 'ucebnice') {
        const filteredTextbooks = allTextbooks.filter(tb => normalizeForSearch(tb.title).includes(query));
        if (filteredTextbooks.length === 0) {
            container.innerHTML = '<div class="empty-state centered">Zatím nemáš žádné učebnice.</div>';
            return;
        }
        filteredTextbooks.forEach(tb => container.appendChild(createTextbookCardElement(tb)));
        return;
    }

    if (activeTab === 'slozky') {
        const filteredFolders = allFolders.filter(f => normalizeForSearch(f.name).includes(query));
        if (filteredFolders.length === 0) {
            container.innerHTML = '<div class="empty-state centered">Zatím nemáš žádné složky.</div>';
            return;
        }
        filteredFolders.forEach(folder => container.appendChild(createFolderCardElement(folder, 'view-knihovna')));
        return;
    }

    const filteredSets = allSets.filter(s => setMatchesQuery(s, query));
    if (filteredSets.length === 0) {
        container.innerHTML = '<div class="empty-state centered">Tvoje knihovna sad je prázdná.</div>';
        return;
    }
    filteredSets.forEach(set => container.appendChild(createSetCardElement(set, 'view-knihovna', query)));
}

document.getElementById('search-home').addEventListener('input', (e) => renderRecent(e.target.value));
document.getElementById('search-library').addEventListener('input', (e) => renderLibrary(e.target.value));

document.getElementById('btn-new-textbook-lib').addEventListener('click', () => openEntityCreateSheet('textbook'));
document.getElementById('btn-new-folder-lib').addEventListener('click', () => openEntityCreateSheet('folder'));
document.getElementById('btn-new-set-lib')?.addEventListener('click', () => {
    startNewSetCreator();
    showView('view-vytvorit');
});

// === 3A. DETAIL UČEBNICE ===
let returnViewFromTextbook = 'view-knihovna';

function openTextbookDetail(textbookId, backView) {
    currentTextbook = allTextbooks.find(tb => tb.id === textbookId);
    if (!currentTextbook) return;
    if (backView) returnViewFromTextbook = backView;

    currentTextbook.lastOpened = Date.now();
    saveTextbooks(allTextbooks);

    const setsInTb = getSetsForTextbookSorted(currentTextbook.id);

    document.getElementById('textbook-detail-title').textContent = currentTextbook.title;
    document.getElementById('textbook-detail-meta').textContent = `${setsInTb.length} sad`;

    const setsContainer = document.getElementById('textbook-sets-list');
    setsContainer.innerHTML = '';

    // Obsah učebnice (žlutá karta) je vždy úplně nahoře, bez ohledu na názvy sad
    const toc = window.LimudContents;
    const hasToc = !!(toc && toc.hasContents(currentTextbook));
    if (toc) toc.refreshMenu(currentTextbook);
    if (hasToc) setsContainer.appendChild(toc.createCard(currentTextbook));

    if (setsInTb.length === 0) {
        if (!hasToc) setsContainer.innerHTML = '<div class="empty-state">Zatím tu nejsou žádné sady.</div>';
    } else {
        setsInTb.forEach(set => setsContainer.appendChild(createSetCardElement(set, 'view-detail-ucebnice')));
    }

    showView('view-detail-ucebnice');
}

// Nová sada rovnou zařazená do právě otevřené učebnice / složky
function startSetCreatorFor(kind, id) {
    startNewSetCreator();
    showView('view-vytvorit');
    if (kind === 'textbook') {
        populateCreateSelectors(id, null);
        setBubbleState('textbook', true);
        setBubbleState('folder', false);
    } else {
        populateCreateSelectors(null, id);
        setBubbleState('folder', true);
        setBubbleState('textbook', false);
    }
}

document.getElementById('btn-textbook-add-set')?.addEventListener('click', () => {
    if (currentTextbook) startSetCreatorFor('textbook', currentTextbook.id);
});

document.getElementById('btn-folder-add-set')?.addEventListener('click', () => {
    if (currentFolder) startSetCreatorFor('folder', currentFolder.id);
});

document.getElementById('btn-textbook-back').addEventListener('click', () => {
    currentTextbook = null;
    const target = returnViewFromTextbook;
    returnViewFromTextbook = 'view-knihovna';
    showView(target && document.getElementById(target) ? target : 'view-knihovna');
});

document.getElementById('btn-textbook-rename').addEventListener('click', () => {
    if (!currentTextbook) return;
    openNameSheet({
        heading: 'Přejmenovat učebnici',
        placeholder: 'Název učebnice',
        iconHtml: TEXTBOOK_OUTLINE_ICON,
        value: currentTextbook.title,
        onSubmit: (newTitle) => {
            if (!currentTextbook) return;
            currentTextbook.title = newTitle;
            saveTextbooks(allTextbooks);
            document.getElementById('textbook-detail-title').textContent = currentTextbook.title;
            showToast('Učebnice přejmenována.');
        }
    });
});

document.getElementById('btn-textbook-delete').addEventListener('click', () => {
    if (!currentTextbook) return;
    if (!confirm(`Opravdu smazat učebnici "${currentTextbook.title}"? Sady zůstanou zachované.`)) return;

    allSets.forEach(s => {
        if (s.textbookId === currentTextbook.id) {
            s.textbookId = '';
            s.lessonLabel = '';
        }
    });
    allTextbooks = allTextbooks.filter(tb => tb.id !== currentTextbook.id);
    saveSets(allSets);
    saveTextbooks(allTextbooks);
    currentTextbook = null;
    showToast('Učebnice smazána.');
    showView('view-knihovna');
});

// === 3B. DETAIL SLOŽKY ===
let returnViewFromFolder = 'view-knihovna';

function openFolderDetail(folderId, backView = 'view-knihovna') {
    currentFolder = allFolders.find(f => f.id === folderId);
    if (!currentFolder) return;
    returnViewFromFolder = backView;

    currentFolder.lastOpened = Date.now();
    saveFolders(allFolders);

    const setsInFolder = allSets.filter(s => s.folderIds.includes(currentFolder.id));
    document.getElementById('folder-detail-title').textContent = currentFolder.name;
    document.getElementById('folder-detail-count').textContent = `${setsInFolder.length} sad`;

    const container = document.getElementById('folder-sets-list');
    container.innerHTML = '';
    if (setsInFolder.length === 0) {
        container.innerHTML = '<div class="empty-state centered">Tato složka je prázdná.</div>';
    } else {
        setsInFolder.forEach(set => container.appendChild(createSetCardElement(set, 'view-detail-slozky')));
    }

    showView('view-detail-slozky');
}

document.getElementById('btn-folder-back').addEventListener('click', () => {
    currentFolder = null;
    if (returnViewFromFolder === 'view-detail-ucebnice' && currentTextbook) {
        openTextbookDetail(currentTextbook.id);
    } else if (returnViewFromFolder === 'view-public-user' && currentPublicProfile) {
        openPublicUserProfile(currentPublicProfile);
    } else if (['view-prehled', 'view-uceni'].includes(returnViewFromFolder)) {
        showView(returnViewFromFolder);
    } else {
        showView('view-knihovna');
    }
});

document.getElementById('btn-folder-rename').addEventListener('click', () => {
    if (!currentFolder) return;
    openNameSheet({
        heading: 'Přejmenovat složku',
        placeholder: 'Název složky',
        iconHtml: FOLDER_OUTLINE_ICON,
        value: currentFolder.name,
        onSubmit: (newName) => {
            if (!currentFolder) return;
            currentFolder.name = newName;
            saveFolders(allFolders);
            document.getElementById('folder-detail-title').textContent = currentFolder.name;
            showToast('Složka přejmenována.');
        }
    });
});

document.getElementById('btn-folder-delete').addEventListener('click', () => {
    if (!currentFolder) return;
    if (!confirm(`Opravdu smazat složku "${currentFolder.name}"? Sady v ní zůstanou v Knihovně.`)) return;

    allSets.forEach(s => {
        s.folderIds = s.folderIds.filter(id => id !== currentFolder.id);
    });
    allFolders = allFolders.filter(f => f.id !== currentFolder.id);
    saveSets(allSets);
    saveFolders(allFolders);
    currentFolder = null;
    showToast('Složka smazána.');
    showView('view-knihovna');
});

const folderSetsModal = document.getElementById('folder-sets-modal');
document.getElementById('btn-folder-manage-sets').addEventListener('click', () => {
    if (!currentFolder) return;
    const list = document.getElementById('folder-sets-choice-list');
    list.innerHTML = '';

    if (allSets.length === 0) {
        list.innerHTML = '<div class="empty-state">Nemáš žádné sady.</div>';
    } else {
        allSets.forEach(set => {
            const label = document.createElement('label');
            label.className = 'modal-choice-item';
            const checked = set.folderIds.includes(currentFolder.id) ? 'checked' : '';
            label.innerHTML = `<input type="checkbox" value="${set.id}" ${checked}><span>${escapeHtml(set.title)}</span>`;
            list.appendChild(label);
        });
    }
    folderSetsModal.classList.remove('hidden');
});

document.getElementById('btn-close-folder-sets').addEventListener('click', () => folderSetsModal.classList.add('hidden'));
document.getElementById('btn-save-folder-sets').addEventListener('click', () => {
    if (!currentFolder) return;
    document.querySelectorAll('#folder-sets-choice-list input[type="checkbox"]').forEach(cb => {
        const set = allSets.find(s => s.id === cb.value);
        if (!set) return;
        const hasFolder = set.folderIds.includes(currentFolder.id);
        if (cb.checked && !hasFolder) {
            set.folderIds.push(currentFolder.id);
        } else if (!cb.checked && hasFolder) {
            set.folderIds = set.folderIds.filter(id => id !== currentFolder.id);
        }
    });
    saveSets(allSets);
    folderSetsModal.classList.add('hidden');
    openFolderDetail(currentFolder.id, returnViewFromFolder);
    showToast('Složka aktualizována.');
});

// === 4. VYTVOŘIT / UPRAVIT SADU ===
const creatorPageTitle = document.getElementById('creator-page-title');
const btnCancelEditSet = document.getElementById('btn-cancel-edit-set');

const setTitleInput = document.getElementById('set-title');
const setDescriptionInput = document.getElementById('set-description');

const btnToggleBubbleTextbook = document.getElementById('btn-toggle-bubble-textbook');
const btnToggleBubbleFolder = document.getElementById('btn-toggle-bubble-folder');
const bubbleTextbookPanel = document.getElementById('bubble-textbook-panel');
const bubbleFolderPanel = document.getElementById('bubble-folder-panel');

const setTextbookSelect = document.getElementById('set-textbook-select');
const setLessonInput = document.getElementById('set-lesson-input');
const setFolderSelect = document.getElementById('set-folder-select');

const creatorTabs = document.querySelectorAll('.creator-mode-tab');
const panelCreatorManual = document.getElementById('panel-creator-manual');
const panelCreatorImport = document.getElementById('panel-creator-import');
const draftPreviewCardEl = document.getElementById('draft-preview-card');
const manualCardsContainer = document.getElementById('manual-cards-container');
const btnAddManualSlot = document.getElementById('btn-add-manual-slot');

const bulkInput = document.getElementById('bulk-import-input');
const importFeedback = document.getElementById('import-feedback');
const btnSaveSet = document.getElementById('btn-save-set');

let currentCreatorTab = 'manual';
let isBubbleTextbookActive = false;
let isBubbleFolderActive = false;
let pendingEntityAutoSelect = null;
let pendingSearchFocus = null;
let openPosPickerIndex = null;
let manualSlots = [
    { term: '', translation: '', pos: '', binyan: '', gender: '' },
    { term: '', translation: '', pos: '', binyan: '', gender: '' }
];

function syncDraftCardVisibility() {
    if (!draftPreviewCardEl) return;
    draftPreviewCardEl.classList.toggle('hidden', currentCreatorTab === 'manual');
}

function setBubbleState(kind, active) {
    if (kind === 'textbook') {
        isBubbleTextbookActive = !!active;
        if (btnToggleBubbleTextbook) {
            btnToggleBubbleTextbook.classList.toggle('is-active', isBubbleTextbookActive);
            btnToggleBubbleTextbook.setAttribute('aria-pressed', String(isBubbleTextbookActive));
        }
        if (bubbleTextbookPanel) {
            bubbleTextbookPanel.classList.toggle('hidden', !isBubbleTextbookActive);
        }
        if (isBubbleTextbookActive && setTextbookSelect && !setTextbookSelect.value && allTextbooks.length) {
            setTextbookSelect.value = allTextbooks[0].id;
        }
    } else if (kind === 'folder') {
        isBubbleFolderActive = !!active;
        if (btnToggleBubbleFolder) {
            btnToggleBubbleFolder.classList.toggle('is-active', isBubbleFolderActive);
            btnToggleBubbleFolder.setAttribute('aria-pressed', String(isBubbleFolderActive));
        }
        if (bubbleFolderPanel) {
            bubbleFolderPanel.classList.toggle('hidden', !isBubbleFolderActive);
        }
        if (isBubbleFolderActive && setFolderSelect && !setFolderSelect.value && allFolders.length) {
            setFolderSelect.value = allFolders[0].id;
        }
    }
}

btnToggleBubbleTextbook?.addEventListener('click', () => setBubbleState('textbook', !isBubbleTextbookActive));
btnToggleBubbleFolder?.addEventListener('click', () => setBubbleState('folder', !isBubbleFolderActive));

const origConfirmEntityCreateSheet = confirmEntityCreateSheet;
confirmEntityCreateSheet = function () {
    const activeView = document.querySelector('.view.active');
    const isInCreator = activeView && activeView.id === 'view-vytvorit';
    pendingEntityAutoSelect = isInCreator ? entitySheetKind : null;

    const prevTextbooksLen = allTextbooks.length;
    const prevFoldersLen = allFolders.length;

    origConfirmEntityCreateSheet();

    if (pendingEntityAutoSelect === 'textbook' && allTextbooks.length > prevTextbooksLen) {
        const newestTb = allTextbooks[0];
        setBubbleState('textbook', true);
        populateCreateSelectors(newestTb.id, null);
    } else if (pendingEntityAutoSelect === 'folder' && allFolders.length > prevFoldersLen) {
        const newestFolder = allFolders[0];
        setBubbleState('folder', true);
        populateCreateSelectors(null, newestFolder.id);
    }
    pendingEntityAutoSelect = null;
};

function renderManualSlots() {
    if (!manualCardsContainer) return;
    manualCardsContainer.innerHTML = '';

    manualSlots.forEach((slot, idx) => {
        const isRtl = isRtlText(slot.term);
        const isPickerOpen = openPosPickerIndex === idx;
        const currentTag = getCardDisplayTag(slot, false);
        const isVerb = slot.pos === 'verb' || !!slot.binyan;

        const posChipsHtml = POS_OPTIONS.map(p => {
            const checked = slot.pos === p.key ? 'checked' : '';
            return `
                <label class="pos-chip-option">
                    <input type="checkbox" name="pos-slot-${idx}" value="${p.key}" ${checked}>
                    <span>${escapeHtml(p.label)}</span>
                </label>
            `;
        }).join('');

        const binyanOptsHtml = '<option value="">-- Vyber binjan --</option>' + BINYAN_OPTIONS.map(b => {
            const sel = slot.binyan === b.key ? 'selected' : '';
            return `<option value="${b.key}" ${sel}>${escapeHtml(b.label)}</option>`;
        }).join('');

        const isNoun = slot.pos === 'noun';
        const genderOptsHtml = '<option value="">-- Rod --</option>' + GENDER_OPTIONS.map(g => {
            const sel = slot.gender === g.key ? 'selected' : '';
            return `<option value="${g.key}" ${sel}>${escapeHtml(g.label)}</option>`;
        }).join('');

        const cardEl = document.createElement('div');
        cardEl.className = 'manual-slot-card';
        cardEl.innerHTML = `
            <div class="manual-slot-header">
                <span class="manual-slot-num">${idx + 1}</span>
                <div class="manual-slot-header-right">
                    <button type="button" class="pos-picker-trigger ${currentTag ? 'has-value' : ''}" title="Slovní druh / binjan">
                        ${currentTag ? escapeHtml(currentTag) : '+ Slovní druh'}
                    </button>
                    ${manualSlots.length > 1 ? `
                        <button type="button" class="icon-btn delete-btn btn-remove-slot" title="Odebrat kartičku" aria-label="Odebrat kartičku">
                            <svg class="icon" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                        </button>
                    ` : ''}
                </div>
            </div>
            <div class="pos-picker-panel ${isPickerOpen ? '' : 'hidden'}">
                <div class="pos-checkbox-grid">${posChipsHtml}</div>
                <div class="binyan-row ${isVerb ? '' : 'hidden'}">
                    <label>Binjan:</label>
                    <select class="binyan-select">${binyanOptsHtml}</select>
                </div>
                <div class="binyan-row gender-row ${isNoun ? '' : 'hidden'}">
                    <label>Rod:</label>
                    <select class="gender-select">${genderOptsHtml}</select>
                </div>
            </div>
            <div class="manual-slot-fields">
                <div class="manual-slot-field">
                    <label>Slovíčko</label>
                    <input type="text" class="manual-slot-input slot-term ${isRtl ? 'rtl-input' : ''}" dir="${isRtl ? 'rtl' : 'ltr'}" value="${escapeHtml(slot.term)}" placeholder="Zadej slovo">
                </div>
                <div class="manual-slot-field">
                    <label>Překlad</label>
                    <input type="text" class="manual-slot-input slot-trans" value="${escapeHtml(slot.translation)}" placeholder="Zadej překlad">
                </div>
            </div>
            <div class="manual-slot-context">
                ${(slot.context || slot.showContext) ? `
                    <label>Věta v kontextu <span class="optional-hint">(nepovinné)</span></label>
                    <textarea class="manual-slot-input slot-context" rows="2" dir="auto" placeholder="Např. věta, ve které se slovo používá">${escapeHtml(slot.context || '')}</textarea>
                ` : `
                    <button type="button" class="ctx-add-btn">+ Přidat větu v kontextu</button>
                `}
            </div>
        `;

        cardEl.querySelector('.pos-picker-trigger').addEventListener('click', () => {
            openPosPickerIndex = (openPosPickerIndex === idx) ? null : idx;
            renderManualSlots();
        });

        cardEl.querySelectorAll(`.pos-chip-option input[type="checkbox"]`).forEach(cb => {
            cb.addEventListener('change', () => {
                if (cb.checked) {
                    slot.pos = cb.value;
                    if (slot.pos !== 'verb') slot.binyan = '';
                    if (slot.pos !== 'noun') slot.gender = '';
                } else if (slot.pos === cb.value) {
                    slot.pos = '';
                    slot.binyan = '';
                    slot.gender = '';
                }
                renderManualSlots();
            });
        });

        const binyanSel = cardEl.querySelector('.binyan-select');
        if (binyanSel) {
            binyanSel.addEventListener('change', (e) => {
                slot.binyan = e.target.value;
                if (slot.binyan && !slot.pos) slot.pos = 'verb';
                renderManualSlots();
            });
        }

        const ctxAddBtn = cardEl.querySelector('.ctx-add-btn');
        if (ctxAddBtn) {
            ctxAddBtn.addEventListener('click', () => {
                slot.showContext = true;
                renderManualSlots();
                const ta = manualCardsContainer.children[idx]?.querySelector('.slot-context');
                if (ta) ta.focus();
            });
        }
        const ctxInput = cardEl.querySelector('.slot-context');
        if (ctxInput) {
            ctxInput.addEventListener('input', (e) => { slot.context = e.target.value; });
        }

        const genderSel = cardEl.querySelector('.gender-select');
        if (genderSel) {
            genderSel.addEventListener('change', (e) => {
                slot.gender = e.target.value;
                renderManualSlots();
            });
        }

        const termInp = cardEl.querySelector('.slot-term');
        const transInp = cardEl.querySelector('.slot-trans');

        termInp.addEventListener('input', (e) => {
            manualSlots[idx].term = e.target.value;
            const rtl = isRtlText(e.target.value);
            termInp.classList.toggle('rtl-input', rtl);
            termInp.setAttribute('dir', rtl ? 'rtl' : 'ltr');
        });
        transInp.addEventListener('input', (e) => {
            manualSlots[idx].translation = e.target.value;
        });

        const remBtn = cardEl.querySelector('.btn-remove-slot');
        if (remBtn) {
            remBtn.addEventListener('click', () => {
                manualSlots.splice(idx, 1);
                if (openPosPickerIndex === idx) openPosPickerIndex = null;
                renderManualSlots();
            });
        }

        manualCardsContainer.appendChild(cardEl);
    });
}

btnAddManualSlot?.addEventListener('click', () => {
    manualSlots.push({ term: '', translation: '', pos: '', binyan: '', gender: '' });
    renderManualSlots();
});

function collectFilledManualSlots() {
    const collected = [];
    manualSlots.forEach(slot => {
        const t = (slot.term || '').trim();
        const tr = (slot.translation || '').trim();
        if (t && tr) {
            const binyan = slot.binyan || '';
            const pos = slot.pos || (binyan ? 'verb' : '');
            const gender = pos === 'noun' ? normalizeGender(slot.gender) : '';
            const ctx = String(slot.context || '').trim();
            if (slot.orig) {
                // upravená stávající karta – zachová hvězdičku, pokrok v učení atd.
                collected.push({ ...slot.orig, term: t, translation: tr, pos, binyan, gender, context: ctx });
            } else {
                collected.push({
                    term: t,
                    translation: tr,
                    context: ctx,
                    pos,
                    binyan,
                    gender,
                    starred: false,
                    leitnerBox: 1,
                    lastReviewed: 0
                });
            }
        }
    });
    return collected;
}

function setCreatorInputMode(tabName) {
    currentCreatorTab = tabName === 'import' ? 'import' : 'manual';
    creatorTabs.forEach(t => t.classList.toggle('active', t.dataset.creatorTab === currentCreatorTab));
    panelCreatorManual?.classList.toggle('hidden', currentCreatorTab !== 'manual');
    panelCreatorImport?.classList.toggle('hidden', currentCreatorTab !== 'import');
    syncDraftCardVisibility();
}

creatorTabs.forEach(tab => tab.addEventListener('click', () => setCreatorInputMode(tab.dataset.creatorTab)));

function startNewSetCreator() {
    editingSetId = null;
    editingDraftIndex = null;
    openPosPickerIndex = null;
    draftCards = [];
    manualSlots = [
        { term: '', translation: '', pos: '', binyan: '', gender: '' },
        { term: '', translation: '', pos: '', binyan: '', gender: '' }
    ];
    if (creatorPageTitle) creatorPageTitle.textContent = 'Vytvořit sadu';
    btnCancelEditSet?.classList.add('hidden');
    if (btnSaveSet) btnSaveSet.textContent = 'Uložit sadu';
    if (setTitleInput) setTitleInput.value = '';
    if (setDescriptionInput) setDescriptionInput.value = '';
    if (setLessonInput) setLessonInput.value = '';
    if (bulkInput) bulkInput.value = '';
    if (importFeedback) importFeedback.textContent = '';
    setBubbleState('textbook', false);
    setBubbleState('folder', false);
    setCreatorInputMode('manual');
    populateCreateSelectors('', '');
    renderManualSlots();
    renderDraftList();
}

function openSetInCreatorForEdit(setObj) {
    if (!setObj) return;
    editingSetId = setObj.id;
    editingDraftIndex = null;
    openPosPickerIndex = null;
    // Existující karty žijí JEN v ručních polích (každé si pamatuje svou původní kartu).
    // Import (draftCards) slouží pouze pro NOVĚ přidaná slovíčka – jinak by se vše uložilo dvakrát.
    draftCards = [];
    const existingCards = (setObj.cards || []).map(c => ({ ...c }));
    manualSlots = existingCards.length > 0
        ? existingCards.map(c => ({
            term: c.term,
            translation: c.translation,
            pos: c.pos || '',
            binyan: c.binyan || '',
            gender: normalizeGender(c.gender),
            context: c.context || '',
            orig: c
        }))
        : [{ term: '', translation: '', pos: '', binyan: '', gender: '' }];

    if (creatorPageTitle) creatorPageTitle.textContent = 'Upravit sadu';
    btnCancelEditSet?.classList.remove('hidden');
    if (btnSaveSet) btnSaveSet.textContent = 'Uložit změny';

    const hasTb = !!setObj.textbookId;
    const firstFolderId = (setObj.folderIds && setObj.folderIds[0]) ? setObj.folderIds[0] : '';
    const hasFolder = !!firstFolderId;

    setBubbleState('textbook', hasTb);
    setBubbleState('folder', hasFolder);
    populateCreateSelectors(setObj.textbookId || '', firstFolderId);

    if (setTitleInput) setTitleInput.value = setObj.title || '';
    if (setDescriptionInput) setDescriptionInput.value = setObj.description || '';
    if (setLessonInput) setLessonInput.value = setObj.lessonLabel || '';
    if (importFeedback) importFeedback.textContent = '';

    setCreatorInputMode('manual');
    renderManualSlots();
    renderDraftList();
    showView('view-vytvorit');
}

btnCancelEditSet?.addEventListener('click', () => {
    const prevId = editingSetId;
    startNewSetCreator();
    if (prevId) openStudyMode(prevId);
    else showView('view-knihovna');
});

function populateCreateSelectors(forceTbId = null, forceFolderId = null) {
    if (setTextbookSelect) {
        const targetTb = forceTbId !== null ? forceTbId : setTextbookSelect.value;
        setTextbookSelect.innerHTML = '';
        allTextbooks.forEach(tb => {
            const opt = document.createElement('option');
            opt.value = tb.id;
            opt.textContent = tb.title;
            setTextbookSelect.appendChild(opt);
        });
        if (allTextbooks.length === 0) {
            setTextbookSelect.innerHTML = '<option value="" disabled selected>Zatím žádná učebnice – vytvoř novou</option>';
        } else {
            setTextbookSelect.value = (targetTb && allTextbooks.some(tb => tb.id === targetTb)) ? targetTb : allTextbooks[0].id;
        }
    }

    if (setFolderSelect) {
        const targetFolder = forceFolderId !== null ? forceFolderId : setFolderSelect.value;
        setFolderSelect.innerHTML = '';
        allFolders.forEach(folder => {
            const opt = document.createElement('option');
            opt.value = folder.id;
            opt.textContent = folder.name;
            setFolderSelect.appendChild(opt);
        });
        if (allFolders.length === 0) {
            setFolderSelect.innerHTML = '<option value="" disabled selected>Zatím žádná složka – vytvoř novou</option>';
        } else {
            setFolderSelect.value = (targetFolder && allFolders.some(f => f.id === targetFolder)) ? targetFolder : allFolders[0].id;
        }
    }
}

document.getElementById('btn-quick-new-textbook').addEventListener('click', () => openEntityCreateSheet('textbook'));
document.getElementById('btn-quick-new-folder').addEventListener('click', () => openEntityCreateSheet('folder'));

const btnCopyPrompt = document.getElementById('btn-copy-prompt');
if (btnCopyPrompt) {
    btnCopyPrompt.addEventListener('click', async () => {
        const promptText = 'Přepiš slovíčka z přiloženého obrázku nebo textu do čistého seznamu pro import. Každé slovíčko na nový řádek přesně ve formátu: slovo - český překlad | slovní druh | binjan | rod (u slovesa uveď binjan např. Pa\'al, Pi\'el, Hitpa\'el, Hif\'il, Nif\'al, Pu\'al, Huf\'al; u podstatných jmen uveď rod: mužský rod nebo ženský rod; u ostatních slovních druhů nech binjan i rod prázdný). Pokud znáš vhodnou větu, přidej na konec za svislou čáru větu v kontextu ve tvaru: věta: hebrejská věta (nepovinné). Nepřidávej žádné číslování, odrážky ani úvodní či závěrečný text.';
        try {
            await navigator.clipboard.writeText(promptText);
            const btnSpan = btnCopyPrompt.querySelector('span');
            btnSpan.textContent = 'Zkopírováno';
            setTimeout(() => { btnSpan.textContent = 'Prompt'; }, 2000);
        } catch {
            showToast('Nepodařilo se zkopírovat do schránky.');
        }
    });
}

const CONTEXT_PREFIX_RE = /^\s*(věta|veta|kontext|context|příklad|priklad|př\.?|pr\.?)\s*[:：]\s*/i;

function parseMetaParts(metaTail) {
    if (!metaTail) return { pos: '', binyan: '', gender: '', context: '' };
    const chunks = String(metaTail).split('|').map(s => s.trim()).filter(Boolean);
    let pos = '';
    let binyan = '';
    let gender = '';
    let context = '';

    // věta v kontextu je vždy poslední (může obsahovat i svislou čáru)
    const ctxIdx = chunks.findIndex(ch => CONTEXT_PREFIX_RE.test(ch));
    let metaChunks = chunks;
    if (ctxIdx >= 0) {
        context = chunks.slice(ctxIdx).join(' | ').replace(CONTEXT_PREFIX_RE, '').trim();
        metaChunks = chunks.slice(0, ctxIdx);
    }

    metaChunks.forEach(ch => {
        const g = resolveGenderByText(ch);
        if (g && !gender) gender = g;
        const rest = g ? stripGenderWords(ch) : ch;

        const bMatch = rest ? resolveBinyanByText(rest) : '';
        const pMatch = rest ? resolvePosByText(rest) : '';
        if (bMatch && !binyan) binyan = bMatch;
        if (pMatch && !pos) pos = pMatch;
    });

    if (binyan && !pos) pos = 'verb';
    if (gender && !pos && !binyan) pos = 'noun';
    if (pos !== 'noun') gender = '';
    return { pos, binyan, gender, context };
}

function repairWrappedLines(rawLines) {
    const repaired = [];
    for (const rawLine of rawLines) {
        const line = String(rawLine || '').replace(/^(\d+[.)]\s*|[•*]\s+)/, '').trim();
        if (!line) continue;

        const isFragmentOnly =
            /^\|/.test(line) ||
            /^jméno\b/i.test(line) ||
            /^(pa'al|pi'el|hitpa'el|hif'il|nif'al|pu'al|huf'al)\b/i.test(line) ||
            (repaired.length > 0 && /\|[^|]*$/.test(repaired[repaired.length - 1]) && !line.includes(' - ') && !line.includes(' – ') && !line.includes(' — '));

        if (isFragmentOnly && repaired.length > 0) {
            repaired[repaired.length - 1] = `${repaired[repaired.length - 1]} ${line}`.replace(/\s*\|\s*/g, ' | ').trim();
        } else {
            repaired.push(line);
        }
    }
    return repaired;
}

function splitInlinePairs(line) {
    const cleanLine = String(line || '').trim();
    if (!cleanLine) return [];

    const dashMatches = [...cleanLine.matchAll(/\s+[-–—]\s+/g)];
    if (dashMatches.length >= 2) {
        const pairs = [];
        for (let k = 0; k + 1 < dashMatches.length; k += 2) {
            const startIdx = k === 0 ? 0 : dashMatches[k - 1].index + dashMatches[k - 1][0].length;
            const endIdx = dashMatches[k + 1].index;
            const chunk = cleanLine.slice(startIdx, endIdx).trim();
            if (chunk) pairs.push(chunk);
        }
        const lastStart = dashMatches[dashMatches.length - 1].index + dashMatches[dashMatches.length - 1][0].length;
        const tail = cleanLine.slice(lastStart).trim();
        if (tail) {
            if (pairs.length > 0 && !tail.includes(' - ') && !tail.includes(' – ') && !tail.includes(' — ')) {
                pairs[pairs.length - 1] = `${pairs[pairs.length - 1]} - ${tail}`;
            } else {
                pairs.push(tail);
            }
        }
        return pairs;
    }

    return [cleanLine];
}

function buildCardFromPair(rawTerm, rawRest) {
    const term = String(rawTerm || '').replace(/^[-–—]\s*/, '').trim();
    const pipeSplit = String(rawRest || '').split('|').map(s => s.trim());
    const translation = pipeSplit[0] || '';
    const metaTail = pipeSplit.slice(1).join(' | ').trim();
    const { pos, binyan, gender, context } = parseMetaParts(metaTail);

    if (!term || !translation) return null;
    return {
        term,
        translation,
        context: context || '',
        pos,
        binyan,
        gender,
        starred: false,
        leitnerBox: 1,
        lastReviewed: 0
    };
}

function parseBulkText(rawText) {
    const cleaned = (rawText || '').replace(/\r\n/g, '\n').trim();
    if (!cleaned) return [];

    const initialLines = cleaned.split('\n').map(l => l.trim()).filter(Boolean);
    const joinedLines = repairWrappedLines(initialLines);

    const expandedLines = [];
    joinedLines.forEach(line => {
        splitInlinePairs(line).forEach(p => expandedLines.push(p));
    });

    const parsed = [];
    const inlineDashRegex = /\s+(?:\t|[-–—])\s+|\t/;

    let i = 0;
    while (i < expandedLines.length) {
        const line = expandedLines[i];
        const match = line.match(inlineDashRegex);

        if (match && typeof match.index === 'number') {
            const card = buildCardFromPair(line.slice(0, match.index), line.slice(match.index + match[0].length));
            if (card) parsed.push(card);
            i += 1;
        } else if (i + 1 < expandedLines.length && !inlineDashRegex.test(expandedLines[i + 1])) {
            const card = buildCardFromPair(line, expandedLines[i + 1]);
            if (card) parsed.push(card);
            i += 2;
        } else {
            i += 1;
        }
    }

    return parsed;
}

function applyBulkImportFromTextarea(showEmptyWarning = true) {
    const raw = bulkInput ? bulkInput.value : '';
    const trimmed = raw.trim();

    if (!trimmed) {
        if (showEmptyWarning && importFeedback) importFeedback.textContent = 'Nejdřív vlož text se slovíčky.';
        return;
    }

    const imported = parseBulkText(trimmed);
    if (imported.length === 0) {
        if (importFeedback) importFeedback.textContent = 'Nepodařilo se rozpoznat žádná slovíčka. Zkontroluj formát: slovo - překlad';
        return;
    }

    draftCards.push(...imported);
    if (bulkInput) bulkInput.value = '';
    if (importFeedback) importFeedback.textContent = `Přidáno ${imported.length} slovíček.`;
    renderDraftList();
}

document.getElementById('btn-bulk-import')?.addEventListener('click', () => applyBulkImportFromTextarea(true));

document.getElementById('btn-clear-draft').addEventListener('click', () => {
    draftCards = [];
    editingDraftIndex = null;
    if (importFeedback) importFeedback.textContent = '';
    renderDraftList();
});

function renderDraftList() {
    syncDraftCardVisibility();
    const container = document.getElementById('draft-words-list');
    document.getElementById('draft-count').textContent = draftCards.length;

    if (draftCards.length === 0) {
        container.innerHTML = '<div class="empty-state" style="padding: 10px 0;">Zatím tu nejsou žádná slovíčka.</div>';
        return;
    }

    container.innerHTML = '';
    draftCards.forEach((card, index) => {
        const item = document.createElement('div');
        const isRtl = isRtlText(card.term);
        const tagText = getCardDisplayTag(card, false);

        if (editingDraftIndex === index) {
            item.className = 'draft-item is-editing';
            item.innerHTML = `
                <div class="draft-edit-fields">
                    <input type="text" class="draft-edit-input edit-draft-term ${isRtl ? 'rtl-input' : ''}" dir="${isRtl ? 'rtl' : 'ltr'}" value="${escapeHtml(card.term)}" placeholder="Slovíčko">
                    <input type="text" class="draft-edit-input edit-draft-trans" value="${escapeHtml(card.translation)}" placeholder="Překlad">
                </div>
                <div class="draft-edit-footer">
                    <button type="button" class="btn-secondary btn-sm btn-cancel-draft-edit">Zrušit</button>
                    <button type="button" class="btn-primary btn-sm btn-save-draft-edit">Uložit</button>
                </div>
            `;

            const termInp = item.querySelector('.edit-draft-term');
            const transInp = item.querySelector('.edit-draft-trans');

            const commitEdit = () => {
                const t = termInp.value.trim();
                const tr = transInp.value.trim();
                if (!t || !tr) {
                    showToast('Vyplň slovíčko i překlad.');
                    return;
                }
                draftCards[index].term = t;
                draftCards[index].translation = tr;
                editingDraftIndex = null;
                renderDraftList();
            };

            item.querySelector('.btn-save-draft-edit').addEventListener('click', commitEdit);
            item.querySelector('.btn-cancel-draft-edit').addEventListener('click', () => {
                editingDraftIndex = null;
                renderDraftList();
            });
            termInp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
            });
            transInp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
            });
            setTimeout(() => termInp.focus(), 20);
        } else {
            item.className = 'draft-item';
            const tagHtml = tagText ? `<span class="pos-tag">${escapeHtml(tagText)}</span>` : '';
            item.innerHTML = `
                <div class="draft-item-text">
                    <div class="draft-term-row">
                        <span class="draft-term ${isRtl ? 'rtl-text' : ''}" dir="${isRtl ? 'rtl' : 'ltr'}">${escapeHtml(card.term)}</span>
                        ${tagHtml}
                    </div>
                    <span class="draft-translation">${escapeHtml(card.translation)}</span>
                </div>
                <div class="draft-item-actions">
                    <button type="button" class="icon-btn btn-edit-draft" title="Upravit" aria-label="Upravit">
                        <svg class="icon" viewBox="0 0 24 24"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                    </button>
                    <button type="button" class="icon-btn delete-btn btn-del-draft" title="Odebrat" aria-label="Odebrat">
                        <svg class="icon" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                    </button>
                </div>
            `;

            item.addEventListener('click', (e) => {
                if (e.target.closest('.btn-del-draft')) return;
                editingDraftIndex = index;
                renderDraftList();
            });

            item.querySelector('.btn-del-draft').addEventListener('click', (e) => {
                e.stopPropagation();
                draftCards.splice(index, 1);
                if (editingDraftIndex === index) editingDraftIndex = null;
                renderDraftList();
            });
        }

        container.appendChild(item);
    });
}

btnSaveSet?.addEventListener('click', () => {
    const title = setTitleInput ? setTitleInput.value.trim() : '';
    const description = setDescriptionInput ? setDescriptionInput.value.trim() : '';

    if (!title) {
        showToast('Zadej prosím název sady.');
        setTitleInput?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => setTitleInput?.focus({ preventScroll: true }), 350);
        return;
    }

    // ruční pole (včetně stávajících karet při úpravě) + nově naimportovaná slovíčka
    const filledSlots = collectFilledManualSlots();
    const combinedCards = [...filledSlots, ...draftCards];

    if (combinedCards.length === 0) {
        showToast('Vyplň prosím aspoň jedno slovíčko a překlad.');
        return;
    }

    const selectedTextbookId = (isBubbleTextbookActive && setTextbookSelect) ? setTextbookSelect.value : '';
    const lessonLabel = '';
    const selectedFolderId = (isBubbleFolderActive && setFolderSelect) ? setFolderSelect.value : '';

    const detectedLang = detectSetLang({ cards: combinedCards });

    if (editingSetId) {
        const existing = allSets.find(s => s.id === editingSetId);
        if (existing) {
            existing.title = title;
            existing.description = description;
            existing.lang = detectedLang;
            existing.textbookId = selectedTextbookId;
            existing.lessonLabel = selectedTextbookId ? (existing.lessonLabel || '') : '';
            existing.folderIds = selectedFolderId ? [selectedFolderId] : [];
            if (currentUser && !existing.authorUid) existing.authorUid = currentUser.uid;
            if (currentUser && existing.authorUid === currentUser.uid) existing.author = currentUserName;
            existing.cards = combinedCards.map(c => ({
                ...c,
                pos: c.pos || (c.binyan ? 'verb' : ''),
                binyan: c.binyan || '',
                leitnerBox: Math.min(LEITNER_MAX_BOX, Math.max(1, Number(c.leitnerBox) || 1)),
                srs: normalizeSrs(c.srs),
                lastReviewed: Number(c.lastReviewed) || 0
            }));
            saveSets(allSets);
            const savedId = existing.id;
            startNewSetCreator();
            openStudyMode(savedId);
            showToast('Změny v sadě uloženy.');
            return;
        }
    }

    const newSet = {
        id: 'set-' + Date.now(),
        title,
        description,
        author: currentUserName,
        authorUid: currentUser ? currentUser.uid : '',
        lang: detectedLang,
        textbookId: selectedTextbookId,
        lessonLabel,
        folderIds: selectedFolderId ? [selectedFolderId] : [],
        lastStudied: Date.now(),
        cards: combinedCards.map(c => ({
            ...c,
            pos: c.pos || (c.binyan ? 'verb' : ''),
            binyan: c.binyan || '',
            leitnerBox: 1,
            lastReviewed: 0
        }))
    };

    allSets.unshift(newSet);
    saveSets(allSets);

    startNewSetCreator();
    returnViewFromStudy = 'view-knihovna';
    openStudyMode(newSet.id);
    showToast('Sada uložena.');
});

// === 5. REŽIM UČENÍ (SEZNAM / KARTIČKY) A LEITNERŮV SYSTÉM ===
const modeListEl = document.getElementById('mode-list');
const modeFlashcardsEl = document.getElementById('mode-flashcards');
const studyControlsEl = document.getElementById('study-controls');
const studyEmptyStarredEl = document.getElementById('study-empty-starred');
const modeBtns = document.querySelectorAll('.mode-btn[data-mode]');
const editModeBar = document.getElementById('edit-mode-bar');
const editSetTitleInput = document.getElementById('edit-set-title-input');
const externalSetBanner = document.getElementById('external-set-banner');
const hubSaveSelectionBar = document.getElementById('hub-save-selection-bar');

const filterAllBtn = document.getElementById('filter-all');
const filterStarredBtn = document.getElementById('filter-starred');
const starredCountEl = document.getElementById('starred-count');
const dropdownDisplayEl = document.getElementById('dropdown-display');

const flashcardEl = document.getElementById('flashcard');
const cardLeitnerBadgeEl = document.getElementById('card-leitner-badge');
const cardTermEl = document.getElementById('card-term');
const cardPosBadgeEl = document.getElementById('card-pos-badge');
const cardTranslationEl = document.getElementById('card-translation');
const cardContextEl = document.getElementById('card-context');
const btnCardStar = document.getElementById('btn-card-star');

function getCardBox(card) {
    const val = Number(card && card.leitnerBox);
    return val >= 1 && val <= LEITNER_MAX_BOX ? val : 1;
}

const TERM_COLLATOR = new Intl.Collator(['he', 'cs', 'en'], { numeric: true, sensitivity: 'base' });

function termSortKey(term) {
    return String(term || '')
        .normalize('NFD')
        .replace(/[\u0591-\u05C7]/g, '')
        .replace(/[^\p{L}\p{N}\s]/gu, '')
        .trim();
}

function getActiveCards() {
    if (!currentSet) return [];
    let list = filterStarredOnly
        ? currentSet.cards.filter(c => c.starred)
        : [...currentSet.cards];

    if (sortOption === 'alpha') {
        // abeceda podle POJMU (bez niqqudu a interpunkce), ne podle překladu
        list.sort((a, b) => TERM_COLLATOR.compare(termSortKey(a.term), termSortKey(b.term)));
    }
    return list;
}

function getSetContainerLabel(set) {
    if (!set) return '';
    const tb = getTextbookById(set.textbookId);
    if (tb) {
        return set.lessonLabel ? `${tb.title} (${set.lessonLabel})` : tb.title;
    }
    if (Array.isArray(set.folderIds) && set.folderIds.length > 0) {
        const folderNames = set.folderIds
            .map(id => {
                const f = allFolders.find(item => String(item.id) === String(id));
                return f ? f.name : '';
            })
            .filter(Boolean);
        if (folderNames.length > 0) return folderNames.join(', ');
    }
    return '';
}

function isCurrentSetOwnedByMe() {
    if (!currentSet || isViewingExternalSet || isHubFilteredSession) return false;
    if (currentUser && currentSet.authorUid) {
        return currentSet.authorUid === currentUser.uid;
    }
    return !currentSet.author || currentSet.author === 'Já' || currentSet.author === currentUserName;
}

function mapUserDocToProfile(uid, data, fallbackName = '') {
    return {
        uid,
        displayName: data.displayName || (data.email ? data.email.split('@')[0] : (fallbackName || 'Uživatel')),
        email: data.email || '',
        photoURL: data.photoURL || '',
        badges: window.LimudFollow ? window.LimudFollow.normalizeBadges(data.badges || []) : [],
        score: Number(data.testScore) || 0,
        sets: normalizeSetsArray(data.sets || []),
        textbooks: normalizeTextbooksArray(data.textbooks || []),
        folders: normalizeFoldersArray(data.folders || [])
    };
}

// Vždy čerstvý profil ze Firestore podle uid (jméno se může mezitím změnit)
async function fetchPublicUserByUid(uid) {
    if (!db || !uid || !navigator.onLine) return null;
    try {
        const snap = await db.collection('users').doc(String(uid)).get();
        if (!snap.exists) return null;
        const profile = mapUserDocToProfile(snap.id, snap.data() || {});
        authorInfoCache[profile.uid] = {
            displayName: profile.displayName,
            photoURL: profile.photoURL || ''
        };
        if (!currentUser || profile.uid !== currentUser.uid) {
            const idx = cachedPublicUsers.findIndex(u => String(u.uid) === profile.uid);
            if (idx >= 0) cachedPublicUsers[idx] = profile;
            else cachedPublicUsers.push(profile);
        }
        return profile;
    } catch (err) {
        console.error('Chyba načítání autora:', err);
        return null;
    }
}

// Aktuální jméno + fotka autora sady (podle authorUid; jméno uložené u sady je jen záloha)
function getAuthorInfo(set, fallbackName = 'Neznámý') {
    const uid = set && set.authorUid ? String(set.authorUid) : '';
    if (uid && currentUser && uid === currentUser.uid) {
        return { displayName: currentUserName, photoURL: currentUserPhoto || '' };
    }
    if (uid) {
        const cached = authorInfoCache[uid] || cachedPublicUsers.find(u => String(u.uid) === uid);
        if (cached && cached.displayName) {
            return { displayName: cached.displayName, photoURL: cached.photoURL || '' };
        }
    }
    return { displayName: (set && set.author) || fallbackName, photoURL: '' };
}

// Přepíše jméno / avatar všech odkazů na autora v právě zobrazené stránce
function refreshAuthorLinks(uid) {
    const info = authorInfoCache[uid];
    if (!info) return;
    if (currentSet && String(currentSet.authorUid || '') === String(uid)) {
        currentSet.author = info.displayName;
    }
    document.querySelectorAll('[data-author-uid]').forEach(el => {
        if (el.dataset.authorUid !== String(uid)) return;
        el.dataset.authorName = info.displayName;
        const nameEl = el.querySelector('.js-author-name');
        if (nameEl) nameEl.textContent = info.displayName;
        const avatarEl = el.querySelector('.js-author-avatar');
        if (avatarEl) {
            avatarEl.innerHTML = info.photoURL
                ? `<img src="${escapeHtml(info.photoURL)}" alt="${escapeHtml(info.displayName)}" referrerpolicy="no-referrer">`
                : escapeHtml((info.displayName || 'U').charAt(0).toUpperCase());
        }
    });
}

function hydrateAuthorInfo(uid, force = false) {
    uid = uid ? String(uid) : '';
    if (!uid || (currentUser && uid === currentUser.uid)) return Promise.resolve(null);
    if (!force && authorInfoCache[uid]) return Promise.resolve(authorInfoCache[uid]);
    if (!pendingAuthorFetches[uid]) {
        pendingAuthorFetches[uid] = fetchPublicUserByUid(uid)
            .then(profile => {
                if (profile) refreshAuthorLinks(uid);
                return profile;
            })
            .finally(() => { delete pendingAuthorFetches[uid]; });
    }
    return pendingAuthorFetches[uid];
}

async function openAuthorProfileByName(authorName, authorUid = '', fallbackSet = null) {
    const cleanName = String(authorName || '').trim();
    authorUid = authorUid ? String(authorUid) : '';
    if (!cleanName && !authorUid) return;

    const isMe =
        (authorUid && currentUser && authorUid === currentUser.uid) ||
        (!authorUid && !fallbackSet && isCurrentSetOwnedByMe());

    if (isMe) {
        openPublicUserProfile({
            uid: currentUser ? currentUser.uid : 'me',
            displayName: currentUserName,
            email: currentUser ? (currentUser.email || '') : '',
            photoURL: currentUserPhoto || '',
            badges: currentUserBadges,
            score: userScore,
            sets: allSets,
            textbooks: allTextbooks,
            folders: allFolders
        });
        return;
    }

    const findInCache = () => {
        if (authorUid) {
            const byUid = cachedPublicUsers.find(u => String(u.uid) === authorUid);
            if (byUid) return byUid;
        }
        if (authorUid) return null;
        return cachedPublicUsers.find(
            u => normalizeForSearch(u.displayName) === normalizeForSearch(cleanName)
        ) || null;
    };

    // 1) podle uid vždy čerstvá data (autor se mohl přejmenovat)
    let found = authorUid ? await fetchPublicUserByUid(authorUid) : null;

    // 2) záloha: cache, případně u starých sad bez uid vyhledání podle jména
    if (!found) found = findInCache();

    if (!found && db && navigator.onLine) {
        try {
            await loadPublicUsersForSearch();
            found = findInCache();

            if (!found && cleanName && !authorUid) {
                const snap = await db.collection('users')
                    .where('displayName', '==', cleanName)
                    .limit(1)
                    .get();
                if (!snap.empty) {
                    const doc = snap.docs[0];
                    found = mapUserDocToProfile(doc.id, doc.data() || {}, cleanName);
                }
            }
        } catch (err) {
            console.error('Chyba načítání autora:', err);
        }
    }

    if (found) {
        openPublicUserProfile(found);
        return;
    }

    // sada leží v mé vlastní knihovně a autora nelze určit → je moje
    if (!authorUid && !fallbackSet && !isViewingExternalSet && currentSet && allSets.some(s => s.id === currentSet.id)) {
        openPublicUserProfile({
            uid: currentUser ? currentUser.uid : 'me',
            displayName: currentUserName,
            email: currentUser ? (currentUser.email || '') : '',
            photoURL: currentUserPhoto || '',
            badges: currentUserBadges,
            score: userScore,
            sets: allSets,
            textbooks: allTextbooks,
            folders: allFolders
        });
        return;
    }

    const setForProfile = fallbackSet || (isViewingExternalSet ? currentSet : null);
    if (setForProfile) {
        openPublicUserProfile({
            uid: authorUid || `shared:${normalizeForSearch(cleanName)}`,
            displayName: cleanName || 'Uživatel',
            email: '',
            photoURL: '',
            badges: [],
            sets: [setForProfile],
            textbooks: [],
            folders: []
        });
        return;
    }

    showToast(`Profil uživatele „${cleanName}“ nebyl nalezen.`);
}

// Učebnice / složka u sady jako odkazy (vede na detail učebnice / složky)
function buildStudyContainerHtml(set) {
    if (!set) return '';
    const tb = getTextbookById(set.textbookId);
    if (tb) {
        const lesson = set.lessonLabel ? ` (${escapeHtml(set.lessonLabel)})` : '';
        return `<span class="study-meta-part"><button type="button" class="author-link study-container-link" data-kind="textbook" data-id="${escapeHtml(tb.id)}">${escapeHtml(tb.title)}</button>${lesson}</span>`;
    }
    if (Array.isArray(set.folderIds) && set.folderIds.length > 0) {
        const links = set.folderIds
            .map(id => allFolders.find(item => String(item.id) === String(id)))
            .filter(Boolean)
            .map(f => `<button type="button" class="author-link study-container-link" data-kind="folder" data-id="${escapeHtml(f.id)}">${escapeHtml(f.name)}</button>`);
        if (links.length) return `<span class="study-meta-part">${links.join(', ')}</span>`;
    }
    return '';
}

function formatStudyMeta(detailText) {
    const isOwnSet = isCurrentSetOwnedByMe();
    const info = isOwnSet
        ? { displayName: currentUserName, photoURL: currentUserPhoto || '' }
        : getAuthorInfo(currentSet, currentUserName);
    const author = info.displayName || currentUserName;
    const photo = info.photoURL || '';
    const authorUid = isOwnSet
        ? (currentUser ? currentUser.uid : '')
        : (currentSet && currentSet.authorUid ? String(currentSet.authorUid) : '');
    const initial = (author || 'U').charAt(0).toUpperCase();

    const avatarHtml = photo
        ? `<span class="study-meta-avatar js-author-avatar"><img src="${escapeHtml(photo)}" alt="${escapeHtml(author)}" referrerpolicy="no-referrer"></span>`
        : `<span class="study-meta-avatar js-author-avatar">${escapeHtml(initial)}</span>`;

    const containerHtml = buildStudyContainerHtml(currentSet);

    return `
        <span class="study-meta-row">
            <button type="button" class="study-meta-author study-meta-author-btn"
                data-author-name="${escapeHtml(author)}" data-author-uid="${escapeHtml(authorUid)}">
                ${avatarHtml}
                <span class="study-meta-author-name js-author-name">${escapeHtml(author)}</span>
            </button>
            <span class="study-meta-part">${escapeHtml(detailText)}</span>
            ${containerHtml}
        </span>
    `;
}

document.getElementById('study-progress')?.addEventListener('click', (e) => {
    const containerLink = e.target.closest('.study-container-link');
    if (containerLink) {
        e.stopPropagation();
        if (containerLink.dataset.kind === 'textbook') openTextbookDetail(containerLink.dataset.id, 'view-uceni');
        else openFolderDetail(containerLink.dataset.id, 'view-uceni');
        return;
    }
    const authorBtn = e.target.closest('.study-meta-author-btn');
    if (!authorBtn) return;
    e.stopPropagation();
    openAuthorProfileByName(
        authorBtn.dataset.authorName,
        authorBtn.dataset.authorUid || ''
    );
});

function renderSetHeaderDetails() {
    if (!currentSet) return;
    document.getElementById('study-set-title').textContent = currentSet.title;
    const descEl = document.getElementById('study-set-desc');
    if (descEl) {
        if (currentSet.description) {
            descEl.textContent = currentSet.description;
            descEl.classList.remove('hidden');
        } else {
            descEl.textContent = '';
            descEl.classList.add('hidden');
        }
    }
}

function updateStarredCount() {
    if (!currentSet) return;
    starredCountEl.textContent = currentSet.cards.filter(c => c.starred).length;
}

function toggleCardStar(card) {
    card.starred = !card.starred;
    if (!isViewingExternalSet) {
        saveSets(allSets);
    }
    updateStarredCount();
    renderStudyView();
}

function applyLeitnerResult(isKnown) {
    const cards = getActiveCards();
    const card = cards[currentCardIndex];
    if (!card) return;

    const currentBox = getCardBox(card);
    card.leitnerBox = isKnown ? Math.min(LEITNER_MAX_BOX, currentBox + 1) : 1;
    card.lastReviewed = Date.now();

    if (!isViewingExternalSet) {
        saveSets(allSets);
    }

    if (currentCardIndex < cards.length - 1) {
        currentCardIndex++;
    } else {
        currentCardIndex = 0;
        showToast(isKnown ? 'Kolo dokončeno – vracím na začátek.' : 'Slovíčko vráceno do 1. přihrádky.');
    }

    renderStudyView();
}

function syncMenuDisplayLabels() {
    const srcBtn = document.getElementById('btn-set-toggle-source');
    if (srcBtn) {
        srcBtn.querySelector('span').textContent = showCardSource ? 'Skrýt zdroj sady' : 'Zobrazit zdroj sady';
        srcBtn.classList.toggle('active', showCardSource);
    }

    const posBtn = document.getElementById('btn-set-toggle-pos');
    if (posBtn) {
        posBtn.querySelector('span').textContent = hideCardPos ? 'Zobrazit slovní druhy' : 'Skrýt slovní druhy';
        posBtn.classList.toggle('active', hideCardPos);
    }

    const leitnerBtn = document.getElementById('btn-set-toggle-leitner');
    if (leitnerBtn) {
        leitnerBtn.querySelector('span').textContent = hideLeitnerBox ? 'Zobrazit přihrádky (1/4)' : 'Skrýt přihrádky (1/4)';
        leitnerBtn.classList.toggle('active', hideLeitnerBox);
    }
}

function updateSetMenuForContext() {
    const canEditSet = !isViewingExternalSet && !isHubFilteredSession;
    document.getElementById('btn-set-edit-mode').classList.toggle('hidden', !canEditSet);
    document.getElementById('btn-set-delete').classList.toggle('hidden', !canEditSet);

    const assignBtn = document.getElementById('btn-set-assign-folder');
    if (assignBtn) {
        const span = assignBtn.querySelector('span');
        if (span) {
            span.textContent = isHubFilteredSession
                ? 'Uložit výběr jako novou sadu'
                : 'Zařadit do učebnice / složky';
        }
    }

    if (hubSaveSelectionBar) {
        hubSaveSelectionBar.classList.toggle('hidden', !isHubFilteredSession);
    }

    const showExternalBanner = isViewingExternalSet && !isHubFilteredSession;
    externalSetBanner.classList.toggle('hidden', !showExternalBanner);
    if (showExternalBanner) {
        const bannerText = externalSetBanner.querySelector('span');
        const who = currentSet && currentSet.author ? currentSet.author : '';
        if (bannerText) {
            bannerText.textContent = who
                ? `Sada od autora ${who}. Po uložení do knihovny u ní autor zůstane.`
                : 'Sdílená sada – změny hvězdiček se ukládají jen lokálně.';
        }
    }
    syncMenuDisplayLabels();
}

function resetSortOption() {
    sortOption = 'original';
    document.querySelectorAll('#menu-sort .dropdown-item').forEach(i => {
        i.classList.toggle('active', i.dataset.sort === 'original');
    });
}

function openStudyMode(setId) {
    currentSet = allSets.find(s => s.id === setId);
    if (!currentSet) return;
    resetSortOption();

    isViewingExternalSet = false;
    isHubFilteredSession = false;
    showCardSource = false;
    hideCardPos = false;
    hideLeitnerBox = false;
    currentSet.lastStudied = Date.now();
    saveSets(allSets);

    currentCardIndex = 0;
    filterStarredOnly = false;
    isEditMode = false;
    editModeBar.classList.add('hidden');
    filterAllBtn.classList.add('active');
    filterStarredBtn.classList.remove('active');

    updateSetMenuForContext();
    renderSetHeaderDetails();
    updateStarredCount();
    showView('view-uceni');
    setStudyMode('list');
    applyPendingSearchFocus();
}

function openExternalStudyMode(externalSet, options = {}) {
    resetSortOption();
    currentSet = JSON.parse(JSON.stringify(externalSet));
    currentSet.description = currentSet.description || '';
    currentSet.authorUid = currentSet.authorUid || '';
    currentSet.textbookId = '';
    currentSet.lessonLabel = '';
    currentSet.cards = (currentSet.cards || []).map(c => ({
        ...c,
        pos: c.pos || (c.binyan ? 'verb' : ''),
        binyan: c.binyan || '',
        sourceSetId: c.sourceSetId || '',
        sourceSetTitle: c.sourceSetTitle || '',
        starred: !!c.starred,
        leitnerBox: Math.min(LEITNER_MAX_BOX, Math.max(1, Number(c.leitnerBox) || 1)),
        srs: normalizeSrs(c.srs),
        lastReviewed: Number(c.lastReviewed) || 0
    }));
    isViewingExternalSet = true;
    isHubFilteredSession = !!options.isHubSession;
    showCardSource = false;
    hideCardPos = false;
    hideLeitnerBox = false;

    currentCardIndex = 0;
    filterStarredOnly = false;
    isEditMode = false;
    editModeBar.classList.add('hidden');
    filterAllBtn.classList.add('active');
    filterStarredBtn.classList.remove('active');

    updateSetMenuForContext();
    renderSetHeaderDetails();
    updateStarredCount();
    showView('view-uceni');
    setStudyMode('list');

    // jméno autora u cizí sady může být zastaralé – dočti aktuální a přepiš odkaz
    if (currentSet.authorUid) hydrateAuthorInfo(currentSet.authorUid, true);
}

document.getElementById('btn-set-toggle-source')?.addEventListener('click', () => {
    showCardSource = !showCardSource;
    syncMenuDisplayLabels();
    renderStudyView();
});

document.getElementById('btn-set-toggle-pos')?.addEventListener('click', () => {
    hideCardPos = !hideCardPos;
    syncMenuDisplayLabels();
    renderStudyView();
});

document.getElementById('btn-set-toggle-leitner')?.addEventListener('click', () => {
    hideLeitnerBox = !hideLeitnerBox;
    syncMenuDisplayLabels();
    renderStudyView();
});

function navigateToSourceSet(sourceSetId) {
    if (!sourceSetId) return;
    const targetSet = allSets.find(s => String(s.id) === String(sourceSetId));
    if (!targetSet) {
        showToast('Zdrojová sada již nebyla nalezena.');
        return;
    }
    returnViewFromStudy = 'view-knihovna';
    openStudyMode(targetSet.id);
}

// === OKNO PRO ULOŽENÍ VÝBĚRU / FILTRU JAKO NOVÉ SADY ===
const filteredSaveModal = document.getElementById('save-filtered-set-modal');
const filteredSetTitleInp = document.getElementById('filtered-set-title');
const filteredSetDescInp = document.getElementById('filtered-set-desc');
const btnFmodalFolder = document.getElementById('btn-fmodal-folder');
const btnFmodalTextbook = document.getElementById('btn-fmodal-textbook');
const fmodalSelectedSummary = document.getElementById('fmodal-selected-summary');

const pickEntityModal = document.getElementById('pick-entity-modal');
const pickEntityTitle = document.getElementById('pick-entity-title');
const pickEntityList = document.getElementById('pick-entity-list');

let fmodalFolderId = '';
let fmodalTextbookId = '';
let pendingPickKind = null;

function refreshFilteredModalUi() {
    if (btnFmodalFolder) {
        btnFmodalFolder.classList.toggle('is-selected', !!fmodalFolderId);
        btnFmodalFolder.textContent = 'Složka';
    }
    if (btnFmodalTextbook) {
        btnFmodalTextbook.classList.toggle('is-selected', !!fmodalTextbookId);
        btnFmodalTextbook.textContent = 'Učebnice';
    }
    if (!fmodalSelectedSummary) return;

    const parts = [];
    if (fmodalFolderId) {
        const f = allFolders.find(item => item.id === fmodalFolderId);
        if (f) parts.push(`Složka: ${f.name}`);
    }
    if (fmodalTextbookId) {
        const tb = allTextbooks.find(item => item.id === fmodalTextbookId);
        if (tb) parts.push(`Učebnice: ${tb.title}`);
    }
    fmodalSelectedSummary.textContent = parts.length > 0
        ? `Vybráno: ${parts.join(' • ')}`
        : 'Bez zařazení do složky nebo učebnice';
}

function openPickEntityModal(kind) {
    pendingPickKind = kind;
    if (!pickEntityModal || !pickEntityList) return;

    if (kind === 'folder') {
        if (allFolders.length === 0) {
            showToast('Zatím nemáš vytvořenou žádnou složku.');
            fmodalFolderId = '';
            refreshFilteredModalUi();
            return;
        }
        pickEntityTitle.textContent = 'Vyber složku';
        pickEntityList.innerHTML = '';
        allFolders.forEach((f, idx) => {
            const checked = f.id === fmodalFolderId || (!fmodalFolderId && idx === 0) ? 'checked' : '';
            const row = document.createElement('label');
            row.className = 'modal-choice-item';
            row.innerHTML = `<input type="radio" name="pick-entity-radio" value="${f.id}" ${checked}><span>${escapeHtml(f.name)}</span>`;
            pickEntityList.appendChild(row);
        });
    } else {
        if (allTextbooks.length === 0) {
            showToast('Zatím nemáš vytvořenou žádnou učebnici.');
            fmodalTextbookId = '';
            refreshFilteredModalUi();
            return;
        }
        pickEntityTitle.textContent = 'Vyber učebnici';
        pickEntityList.innerHTML = '';
        allTextbooks.forEach((tb, idx) => {
            const checked = tb.id === fmodalTextbookId || (!fmodalTextbookId && idx === 0) ? 'checked' : '';
            const row = document.createElement('label');
            row.className = 'modal-choice-item';
            row.innerHTML = `<input type="radio" name="pick-entity-radio" value="${tb.id}" ${checked}><span>${escapeHtml(tb.title)}</span>`;
            pickEntityList.appendChild(row);
        });
    }

    pickEntityModal.classList.remove('hidden');
}

function closePickEntityModal(cancelled = false) {
    if (cancelled && pendingPickKind) {
        if (pendingPickKind === 'folder' && !fmodalFolderId) btnFmodalFolder?.classList.remove('is-selected');
        if (pendingPickKind === 'textbook' && !fmodalTextbookId) btnFmodalTextbook?.classList.remove('is-selected');
    }
    pendingPickKind = null;
    pickEntityModal?.classList.add('hidden');
    refreshFilteredModalUi();
}

btnFmodalFolder?.addEventListener('click', () => {
    if (fmodalFolderId) { fmodalFolderId = ''; refreshFilteredModalUi(); }
    else openPickEntityModal('folder');
});

btnFmodalTextbook?.addEventListener('click', () => {
    if (fmodalTextbookId) { fmodalTextbookId = ''; refreshFilteredModalUi(); }
    else openPickEntityModal('textbook');
});

document.getElementById('btn-close-pick-entity')?.addEventListener('click', () => closePickEntityModal(true));
document.getElementById('btn-cancel-pick-entity')?.addEventListener('click', () => closePickEntityModal(true));
document.getElementById('btn-confirm-pick-entity')?.addEventListener('click', () => {
    const selected = pickEntityList?.querySelector('input[name="pick-entity-radio"]:checked');
    if (!selected) {
        showToast('Vyber prosím jednu položku.');
        return;
    }
    if (pendingPickKind === 'folder') fmodalFolderId = selected.value;
    else if (pendingPickKind === 'textbook') fmodalTextbookId = selected.value;
    closePickEntityModal(false);
});

function openFilteredSaveModal() {
    if (!currentSet) return;
    const activeCards = getActiveCards();
    const cardsToSave = activeCards.length > 0 ? activeCards : (currentSet.cards || []);
    if (cardsToSave.length === 0) {
        showToast('Není co uložit.');
        return;
    }

    fmodalFolderId = '';
    fmodalTextbookId = '';
    if (filteredSetTitleInp) filteredSetTitleInp.value = currentSet.title || '';
    if (filteredSetDescInp) filteredSetDescInp.value = currentSet.description || '';
    refreshFilteredModalUi();
    filteredSaveModal?.classList.remove('hidden');
    setTimeout(() => filteredSetTitleInp?.focus(), 30);
}

function saveFilteredCardsAsNewSet(title, description, folderId = '', textbookId = '') {
    if (!currentSet) return;
    const activeCards = getActiveCards();
    const sourceCards = activeCards.length > 0 ? activeCards : (currentSet.cards || []);
    const copiedCards = JSON.parse(JSON.stringify(sourceCards));

    // Uložení cizí sady do knihovny zachová původního autora (odkaz vede na jeho profil).
    // Autorem jsem já jen u vlastních sad a u kopie sady / výběru z více sad.
    const keepOriginalAuthor = isViewingExternalSet && !isHubFilteredSession
        && !!(currentSet.author || currentSet.authorUid);
    const savedAuthor = keepOriginalAuthor ? (currentSet.author || 'Neznámý') : currentUserName;
    const savedAuthorUid = keepOriginalAuthor
        ? (currentSet.authorUid || '')
        : (currentUser ? currentUser.uid : '');

    const newSet = {
        id: 'set-' + Date.now(),
        title,
        description,
        author: savedAuthor,
        authorUid: savedAuthorUid,
        lang: detectSetLang({ cards: copiedCards }),
        textbookId: textbookId || '',
        lessonLabel: '',
        folderIds: folderId ? [folderId] : [],
        lastStudied: Date.now(),
        cards: copiedCards.map(c => ({
            ...c,
            pos: c.pos || (c.binyan ? 'verb' : ''),
            binyan: c.binyan || '',
            sourceSetId: c.sourceSetId || '',
            sourceSetTitle: c.sourceSetTitle || '',
            starred: !!c.starred,
            leitnerBox: Math.min(LEITNER_MAX_BOX, Math.max(1, Number(c.leitnerBox) || 1)),
            srs: normalizeSrs(c.srs),
            lastReviewed: Number(c.lastReviewed) || 0
        }))
    };

    allSets.unshift(newSet);
    saveSets(allSets);
    filteredSaveModal?.classList.add('hidden');

    currentSet = newSet;
    isViewingExternalSet = false;
    isHubFilteredSession = false;
    updateSetMenuForContext();
    renderSetHeaderDetails();
    updateStarredCount();
    renderStudyView();
    showToast('Nová sada uložena do knihovny.');
}

document.getElementById('btn-hub-save-as-set')?.addEventListener('click', openFilteredSaveModal);
document.getElementById('btn-close-filtered-save')?.addEventListener('click', () => filteredSaveModal?.classList.add('hidden'));
document.getElementById('btn-confirm-filtered-save')?.addEventListener('click', () => {
    if (!currentSet) return;
    const title = filteredSetTitleInp ? filteredSetTitleInp.value.trim() : '';
    if (!title) {
        showToast('Zadej prosím název sady.');
        filteredSetTitleInp?.focus();
        return;
    }
    saveFilteredCardsAsNewSet(title, filteredSetDescInp ? filteredSetDescInp.value.trim() : '', fmodalFolderId, fmodalTextbookId);
});

document.getElementById('btn-save-external-set').addEventListener('click', openFilteredSaveModal);

document.getElementById('btn-set-export')?.addEventListener('click', async () => {
    if (!currentSet || !Array.isArray(currentSet.cards) || currentSet.cards.length === 0) {
        showToast('V sadě nejsou žádná slovíčka k exportu.');
        return;
    }
    try {
        await navigator.clipboard.writeText(formatCardsForExport(currentSet.cards));
        showToast(`Exportováno ${currentSet.cards.length} slovíček do schránky.`);
    } catch {
        showToast('Nepodařilo se zkopírovat text do schránky.');
    }
});

document.getElementById('btn-set-share').addEventListener('click', async () => {
    if (!currentSet) return;
    if (!db || !navigator.onLine) {
        showToast('Sdílení odkazem vyžaduje připojení k internetu.');
        return;
    }

    const isOwn = isCurrentSetOwnedByMe();
    const authorName = isOwn ? currentUserName : (currentSet.author || currentUserName);
    const authorUid = isOwn ? (currentUser ? currentUser.uid : '') : (currentSet.authorUid || '');

    const shareId = 'sh_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    try {
        await db.collection('sharedSets').doc(shareId).set({
            title: currentSet.title,
            description: currentSet.description || '',
            author: authorName,
            authorUid,
            lang: detectSetLang(currentSet),
            cards: currentSet.cards.map(c => ({
                term: c.term,
                translation: c.translation,
                context: c.context || '',
                pos: c.pos || '',
                binyan: c.binyan || '',
                gender: normalizeGender(c.gender)
            })),
            createdAt: Date.now()
        });

        const baseUrl = window.location.origin + window.location.pathname;
        const shareUrl = `${baseUrl}?share=${shareId}`;

        if (navigator.share) {
            try {
                await navigator.share({ title: currentSet.title, url: shareUrl });
                return;
            } catch {}
        }

        await navigator.clipboard.writeText(shareUrl);
        showToast('Odkaz ke sdílení zkopírován do schránky.');
    } catch (err) {
        console.error('Chyba sdílení:', err);
        showToast('Nepodařilo se vytvořit odkaz pro sdílení.');
    }
});

function setStudyMode(mode) {
    // Kartičky mají vlastní obrazovku (js/flashcards.js) s výběrem režimu – v sadě zůstává seznam.
    if (mode === 'flashcards' && window.LimudCards) {
        setStudyMode('list');
        window.LimudCards.openChooser();
        return;
    }
    currentStudyMode = mode === 'flashcards' ? 'flashcards' : 'list';
    modeBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === currentStudyMode));
    dropdownDisplayEl.style.display = currentStudyMode === 'list' ? 'block' : 'none';
    currentCardIndex = 0;
    renderStudyView();
}

function renderStudyView() {
    const cards = getActiveCards();

    modeListEl.classList.add('hidden');
    modeFlashcardsEl.classList.add('hidden');
    studyControlsEl.classList.add('hidden');
    studyEmptyStarredEl.classList.add('hidden');

    if (cards.length === 0) {
        document.getElementById('study-progress').innerHTML = formatStudyMeta('0 slovíček');
        studyEmptyStarredEl.classList.remove('hidden');
        return;
    }

    if (currentCardIndex >= cards.length) currentCardIndex = cards.length - 1;

    if (currentStudyMode === 'list') {
        modeListEl.classList.remove('hidden');
        document.getElementById('study-progress').innerHTML = formatStudyMeta(`${cards.length} slovíček`);
        renderListMode(cards);
    } else {
        modeFlashcardsEl.classList.remove('hidden');
        studyControlsEl.classList.remove('hidden');
        renderCurrentCard(cards);
    }
}

function renderSourceTagHtml(card) {
    if (!showCardSource) return '';
    const title = card.sourceSetTitle || (currentSet ? currentSet.title : '');
    if (!title) return '';
    if (card.sourceSetId) {
        return `<button type="button" class="source-link-tag" data-source-set-id="${escapeHtml(card.sourceSetId)}">${escapeHtml(title)}</button>`;
    }
    return `<span class="source-link-tag">${escapeHtml(title)}</span>`;
}

function renderListMode(cards) {
    const container = document.getElementById('mode-list');
    if (!container) return;
    container.innerHTML = '';

    cards.forEach(card => {
        const el = document.createElement('div');
        el.className = 'word-list-card';
        el.dataset.cardIdx = String(currentSet.cards.indexOf(card));
        const isRtl = isRtlText(card.term);
        const tagText = getCardDisplayTag(card, hideCardPos);

        if (isEditMode && !isViewingExternalSet && !isHubFilteredSession) {
            const origIdx = currentSet.cards.indexOf(card);
            el.innerHTML = `
                <input type="text" class="inline-edit-input inline-edit-term ${isRtl ? 'rtl-input' : ''}" dir="${isRtl ? 'rtl' : 'ltr'}" value="${escapeHtml(card.term)}" placeholder="Slovíčko">
                <input type="text" class="inline-edit-input inline-edit-translation" value="${escapeHtml(card.translation)}" placeholder="Překlad">
                <input type="text" class="inline-edit-input inline-edit-context" dir="auto" value="${escapeHtml(card.context || '')}" placeholder="Věta v kontextu (nepovinné)">
                <div class="word-edit-actions">
                    <button type="button" class="icon-btn btn-move-up" title="Posunout nahoru"><svg class="icon" viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></svg></button>
                    <button type="button" class="icon-btn btn-move-down" title="Posunout dolů"><svg class="icon" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>
                    <button type="button" class="icon-btn delete-btn btn-del-card" title="Smazat"><svg class="icon" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg></button>
                </div>
            `;

            el.querySelector('.inline-edit-term').addEventListener('input', (e) => { card.term = e.target.value; saveSets(allSets); });
            el.querySelector('.inline-edit-translation').addEventListener('input', (e) => { card.translation = e.target.value; saveSets(allSets); });
            el.querySelector('.inline-edit-context').addEventListener('input', (e) => { card.context = e.target.value; saveSets(allSets); });
            el.querySelector('.btn-move-up').addEventListener('click', () => moveCard(origIdx, -1));
            el.querySelector('.btn-move-down').addEventListener('click', () => moveCard(origIdx, 1));
            el.querySelector('.btn-del-card').addEventListener('click', () => deleteCard(origIdx));
        } else {
            const maskTerm = displayOption === 'hide-term' ? 'is-masked' : '';
            const maskTranslation = displayOption === 'hide-translation' ? 'is-masked' : '';
            const leitnerBadgeHtml = '';
            const tagHtml = tagText ? `<span class="pos-tag">${escapeHtml(tagText)}</span>` : '';
            const sourceHtml = renderSourceTagHtml(card);

            const topRowClass = isRtl ? 'word-list-top rtl-top-row' : 'word-list-top ltr-align';
            const termClass = `word-list-term ${isRtl ? 'rtl-text rtl-term-right' : ''} ${maskTerm}`;
            const transClass = `word-list-translation ${isRtl ? 'rtl-translation-left' : ''} ${maskTranslation}`;

            el.innerHTML = `
                <div class="${topRowClass}">
                    <div class="${termClass}" dir="${isRtl ? 'rtl' : 'ltr'}">${escapeHtml(card.term)}</div>
                    ${tagHtml}
                </div>
                <div class="word-list-bottom">
                    <div>
                        <div class="${transClass}">${leitnerBadgeHtml}${escapeHtml(card.translation)}</div>
                        ${sourceHtml}
                    </div>
                    <div class="word-list-right">
                        ${card.context ? `<button type="button" class="ctx-btn" aria-label="Zobrazit větu v kontextu" aria-expanded="false" title="Věta v kontextu">
                            <svg class="icon" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                        </button>` : ''}
                        <button type="button" class="star-btn ${card.starred ? 'is-starred' : ''}" aria-label="Označit hvězdičkou">
                            <svg class="icon" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                        </button>
                    </div>
                </div>
                ${card.context ? `<div class="word-list-context hidden" dir="auto">${escapeHtml(card.context)}</div>` : ''}
            `;

            const ctxBtn = el.querySelector('.ctx-btn');
            if (ctxBtn) {
                ctxBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const box = el.querySelector('.word-list-context');
                    const open = box.classList.toggle('hidden') === false;
                    ctxBtn.classList.toggle('is-open', open);
                    ctxBtn.setAttribute('aria-expanded', String(open));
                });
            }

            el.querySelectorAll('.is-masked').forEach(maskedEl => {
                maskedEl.addEventListener('click', () => maskedEl.classList.toggle('is-revealed'));
            });

            el.querySelectorAll('.source-link-tag[data-source-set-id]').forEach(linkBtn => {
                linkBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    navigateToSourceSet(linkBtn.dataset.sourceSetId);
                });
            });

            el.querySelector('.star-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                toggleCardStar(card);
            });
        }

        container.appendChild(el);
    });
}

function moveCard(index, dir) {
    const newIndex = index + dir;
    if (newIndex < 0 || newIndex >= currentSet.cards.length) return;
    [currentSet.cards[index], currentSet.cards[newIndex]] = [currentSet.cards[newIndex], currentSet.cards[index]];
    saveSets(allSets);
    renderStudyView();
}

function deleteCard(index) {
    if (!confirm('Smazat toto slovíčko?')) return;
    currentSet.cards.splice(index, 1);
    saveSets(allSets);
    updateStarredCount();
    renderStudyView();
}

// === MODÁLNÍ OKNO: ZAŘAZENÍ SADY DO UČEBNICE A SLOŽEK (MODERNÍ) ===
const folderAssignModal = document.getElementById('folder-assign-modal');
const btnAssignToggleTb = document.getElementById('btn-assign-toggle-textbook');
const btnAssignToggleFolder = document.getElementById('btn-assign-toggle-folder');
const assignTbPanel = document.getElementById('assign-textbook-panel');
const assignFolderPanel = document.getElementById('assign-folder-panel');
const assignTbLabel = document.getElementById('assign-textbook-label');
const assignFolderLabel = document.getElementById('assign-folder-label');
const assignTbList = document.getElementById('assign-textbook-list');
const assignFolderList = document.getElementById('assign-folder-list');

let assignDraftTextbookId = '';
let assignDraftFolderIds = [];

function updateAssignLabels() {
    const tb = allTextbooks.find(t => t.id === assignDraftTextbookId);
    if (assignTbLabel) {
        assignTbLabel.textContent = tb ? `Učebnice: ${tb.title}` : 'Učebnice';
    }

    if (assignFolderLabel) {
        if (assignDraftFolderIds.length === 0) {
            assignFolderLabel.textContent = 'Složka';
        } else if (assignDraftFolderIds.length === 1) {
            const f = allFolders.find(item => item.id === assignDraftFolderIds[0]);
            assignFolderLabel.textContent = f ? `Složka: ${f.name}` : 'Složka';
        } else {
            assignFolderLabel.textContent = `Složky (${assignDraftFolderIds.length})`;
        }
    }
}

function renderAssignTextbookList() {
    if (!assignTbList) return;
    assignTbList.innerHTML = '';

    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'modern-picker-item is-create';
    createBtn.innerHTML = `<svg class="icon" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Vytvořit novou učebnici</span>`;
    createBtn.addEventListener('click', () => {
        openNameSheet({
            heading: 'Nová učebnice',
            placeholder: 'Název učebnice',
            iconHtml: TEXTBOOK_OUTLINE_ICON,
            onSubmit: (name) => {
                const newTb = { id: 'tb-' + Date.now(), title: name, lastOpened: Date.now() };
                allTextbooks.unshift(newTb);
                saveTextbooks(allTextbooks);
                assignDraftTextbookId = newTb.id;
                updateAssignLabels();
                renderAssignTextbookList();
                populateCreateSelectors();
            }
        });
    });
    assignTbList.appendChild(createBtn);

    allTextbooks.forEach(tb => {
        const selected = assignDraftTextbookId === tb.id;
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `modern-picker-item${selected ? ' is-selected' : ''}`;
        item.innerHTML = `<span>${escapeHtml(tb.title)}</span>`;
        item.addEventListener('click', () => {
            assignDraftTextbookId = selected ? '' : tb.id;
            updateAssignLabels();
            renderAssignTextbookList();
        });
        assignTbList.appendChild(item);
    });
}

function renderAssignFolderList() {
    if (!assignFolderList) return;
    assignFolderList.innerHTML = '';

    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'modern-picker-item is-create';
    createBtn.innerHTML = `<svg class="icon" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>Vytvořit novou složku</span>`;
    createBtn.addEventListener('click', () => {
        openNameSheet({
            heading: 'Nová složka',
            placeholder: 'Název složky',
            iconHtml: FOLDER_OUTLINE_ICON,
            onSubmit: (name) => {
                const newFolder = { id: 'folder-' + Date.now(), name, lastOpened: Date.now() };
                allFolders.unshift(newFolder);
                saveFolders(allFolders);
                if (!assignDraftFolderIds.includes(newFolder.id)) {
                    assignDraftFolderIds.push(newFolder.id);
                }
                updateAssignLabels();
                renderAssignFolderList();
                populateCreateSelectors();
            }
        });
    });
    assignFolderList.appendChild(createBtn);

    allFolders.forEach(folder => {
        const selected = assignDraftFolderIds.includes(folder.id);
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `modern-picker-item${selected ? ' is-selected' : ''}`;
        item.innerHTML = `<span>${escapeHtml(folder.name)}</span>`;
        item.addEventListener('click', () => {
            if (assignDraftFolderIds.includes(folder.id)) {
                assignDraftFolderIds = assignDraftFolderIds.filter(id => id !== folder.id);
            } else {
                assignDraftFolderIds.push(folder.id);
            }
            updateAssignLabels();
            renderAssignFolderList();
        });
        assignFolderList.appendChild(item);
    });
}

btnAssignToggleTb?.addEventListener('click', () => {
    const isHidden = assignTbPanel.classList.toggle('hidden');
    btnAssignToggleTb.setAttribute('aria-expanded', String(!isHidden));
});

btnAssignToggleFolder?.addEventListener('click', () => {
    const isHidden = assignFolderPanel.classList.toggle('hidden');
    btnAssignToggleFolder.setAttribute('aria-expanded', String(!isHidden));
});

document.getElementById('btn-set-assign-folder')?.addEventListener('click', () => {
    if (!currentSet) return;
    if (isViewingExternalSet || isHubFilteredSession) {
        openFilteredSaveModal();
        return;
    }
    assignDraftTextbookId = currentSet.textbookId || '';
    assignDraftFolderIds = Array.isArray(currentSet.folderIds) ? [...currentSet.folderIds] : [];

    assignTbPanel?.classList.add('hidden');
    assignFolderPanel?.classList.add('hidden');
    btnAssignToggleTb?.setAttribute('aria-expanded', 'false');
    btnAssignToggleFolder?.setAttribute('aria-expanded', 'false');

    updateAssignLabels();
    renderAssignTextbookList();
    renderAssignFolderList();
    folderAssignModal?.classList.remove('hidden');
});

document.getElementById('btn-close-folder-assign')?.addEventListener('click', () => {
    folderAssignModal?.classList.add('hidden');
});

document.getElementById('btn-save-folder-assign')?.addEventListener('click', () => {
    if (currentSet) {
        currentSet.textbookId = assignDraftTextbookId || '';
        currentSet.lessonLabel = '';
        currentSet.folderIds = [...assignDraftFolderIds];
        saveSets(allSets);
        renderStudyView();
        showToast('Zařazení sady uloženo.');
    }
    folderAssignModal?.classList.add('hidden');
});

document.getElementById('btn-set-duplicate').addEventListener('click', () => {
    if (!currentSet) return;
    const copy = JSON.parse(JSON.stringify(currentSet));
    copy.id = 'set-' + Date.now();
    copy.title = currentSet.title + ' (kopie)';
    // kopie je moje vlastní sada – autorem jsem já (i když originál patří někomu jinému)
    copy.author = currentUserName;
    copy.authorUid = currentUser ? currentUser.uid : '';
    copy.folderIds = [];
    copy.lastStudied = Date.now();
    allSets.unshift(copy);
    saveSets(allSets);
    showToast('Kopie sady uložena do tvé knihovny.');
});

document.getElementById('btn-set-edit-mode').addEventListener('click', () => {
    if (!currentSet || isViewingExternalSet || isHubFilteredSession) return;
    openSetInCreatorForEdit(currentSet);
});

editSetTitleInput.addEventListener('input', (e) => {
    if (!currentSet || isViewingExternalSet || isHubFilteredSession) return;
    const newTitle = e.target.value.trim();
    if (newTitle) {
        currentSet.title = newTitle;
        document.getElementById('study-set-title').textContent = newTitle;
        saveSets(allSets);
    }
});

document.getElementById('btn-exit-edit-mode').addEventListener('click', () => {
    if (currentSet && !editSetTitleInput.value.trim()) editSetTitleInput.value = currentSet.title;
    isEditMode = false;
    editModeBar.classList.add('hidden');
    renderStudyView();
});

document.getElementById('btn-set-delete').addEventListener('click', () => {
    if (!currentSet || isViewingExternalSet || isHubFilteredSession) return;
    if (!confirm(`Opravdu chceš smazat sadu "${currentSet.title}"?`)) return;
    allSets = allSets.filter(s => s.id !== currentSet.id);
    saveSets(allSets);
    showToast('Sada smazána.');
    showView('view-knihovna');
});

function renderCurrentCard(cards) {
    const card = cards[currentCardIndex];
    const isRtl = isRtlText(card.term);
    const tagText = getCardDisplayTag(card, hideCardPos);

    document.getElementById('study-progress').innerHTML =
        formatStudyMeta(`${currentCardIndex + 1} / ${cards.length}`);

    if (cardLeitnerBadgeEl) {
        cardLeitnerBadgeEl.textContent = `Přihrádka ${getCardBox(card)}/${LEITNER_MAX_BOX}`;
    }

    flashcardEl.classList.remove('is-flipped');
    cardTermEl.textContent = card.term;
    cardTermEl.classList.toggle('rtl-text', isRtl);
    cardTermEl.setAttribute('dir', isRtl ? 'rtl' : 'ltr');

    if (cardPosBadgeEl) {
        if (tagText) {
            cardPosBadgeEl.textContent = tagText;
            cardPosBadgeEl.classList.remove('hidden');
        } else {
            cardPosBadgeEl.textContent = '';
            cardPosBadgeEl.classList.add('hidden');
        }
    }

    cardTranslationEl.textContent = card.translation;
    const ctxRtl = isRtlText(card.context);
    cardContextEl.textContent = card.context || '';
    cardContextEl.classList.toggle('rtl-text', ctxRtl);
    cardContextEl.setAttribute('dir', ctxRtl ? 'rtl' : 'ltr');
    btnCardStar.classList.toggle('is-starred', !!card.starred);
}

modeBtns.forEach(btn => btn.addEventListener('click', () => setStudyMode(btn.dataset.mode)));

filterAllBtn.addEventListener('click', () => {
    filterStarredOnly = false;
    filterAllBtn.classList.add('active');
    filterStarredBtn.classList.remove('active');
    currentCardIndex = 0;
    renderStudyView();
});

filterStarredBtn.addEventListener('click', () => {
    filterStarredOnly = true;
    filterStarredBtn.classList.add('active');
    filterAllBtn.classList.remove('active');
    currentCardIndex = 0;
    renderStudyView();
});

document.querySelectorAll('.toolbar-dropdown-btn, .detail-dots-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetMenu = document.getElementById(btn.dataset.dropdown);
        const isOpen = !targetMenu.classList.contains('hidden');
        document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.add('hidden'));
        if (!isOpen) targetMenu.classList.remove('hidden');
    });
});

document.addEventListener('click', () => {
    document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.add('hidden'));
});

document.querySelectorAll('#menu-display .dropdown-item').forEach(item => {
    item.addEventListener('click', () => {
        displayOption = item.dataset.display;
        document.querySelectorAll('#menu-display .dropdown-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        renderStudyView();
    });
});

document.querySelectorAll('#menu-sort .dropdown-item').forEach(item => {
    item.addEventListener('click', () => {
        sortOption = item.dataset.sort;
        document.querySelectorAll('#menu-sort .dropdown-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        currentCardIndex = 0;
        renderStudyView();
    });
});

btnCardStar.addEventListener('click', (e) => {
    e.stopPropagation();
    const cards = getActiveCards();
    if (cards[currentCardIndex]) toggleCardStar(cards[currentCardIndex]);
});

document.getElementById('btn-leitner-hard').addEventListener('click', (e) => {
    e.stopPropagation();
    applyLeitnerResult(false);
});

document.getElementById('btn-leitner-easy').addEventListener('click', (e) => {
    e.stopPropagation();
    applyLeitnerResult(true);
});

flashcardEl.addEventListener('click', () => flashcardEl.classList.toggle('is-flipped'));

document.getElementById('btn-prev-card').addEventListener('click', () => {
    if (currentCardIndex > 0) {
        currentCardIndex--;
        renderStudyView();
    }
});

document.getElementById('btn-next-card').addEventListener('click', () => {
    const cards = getActiveCards();
    if (currentCardIndex < cards.length - 1) {
        currentCardIndex++;
        renderStudyView();
    }
});

document.getElementById('btn-study-back').addEventListener('click', () => {
    isHubFilteredSession = false;
    if (returnViewFromStudy === 'view-detail-slozky' && currentFolder) {
        openFolderDetail(currentFolder.id, returnViewFromFolder);
    } else if (returnViewFromStudy === 'view-detail-ucebnice' && currentTextbook) {
        openTextbookDetail(currentTextbook.id);
    } else if (returnViewFromStudy === 'view-public-user' && currentPublicProfile) {
        openPublicUserProfile(currentPublicProfile);
    } else {
        showView(returnViewFromStudy);
    }
});

// === START APLIKACE ===
try {
    window.history.replaceState({ viewId: 'view-prehled' }, '', '#view-prehled');
} catch {}

populateCreateSelectors();
renderStudyHub();
updateLibraryCreateButtons();
syncDraftCardVisibility();
renderManualSlots();
renderDraftList();
renderRecent();
checkSharedSetInUrl();


// === SJEDNOCENÝ POSOUVACÍ PŘEPÍNAČ (knihovna, vytvoření sady, profil, režimy učení) ===
function syncSegTabs(container) {
    const buttons = Array.from(container.children).filter(el => el.tagName === 'BUTTON');
    container.style.setProperty('--seg-count', String(buttons.length || 1));
    const idx = buttons.findIndex(b => b.classList.contains('active'));
    container.style.setProperty('--seg-index', String(idx < 0 ? 0 : idx));
}

function initSegTabs() {
    document.querySelectorAll('.mode-switcher, .pub-tabs').forEach(container => {
        if (container.dataset.segInit) return;
        container.dataset.segInit = '1';
        container.classList.add('seg-tabs');
        syncSegTabs(container);
        new MutationObserver(() => syncSegTabs(container)).observe(container, {
            subtree: true,
            attributes: true,
            attributeFilter: ['class']
        });
    });
}
initSegTabs();


// === MODERNÍ ROZBALOVACÍ VÝBĚR (nahrazuje hranaté systémové okno <select>) ===
function enhanceSelect(select) {
    if (!select || select.dataset.enhanced) return;
    select.dataset.enhanced = '1';

    const wrap = document.createElement('div');
    wrap.className = 'cselect';
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add('cselect-native');
    select.tabIndex = -1;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'cselect-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.innerHTML = '<span class="cselect-label"></span><svg class="icon" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';

    const menu = document.createElement('div');
    menu.className = 'cselect-menu hidden';
    menu.setAttribute('role', 'listbox');

    wrap.appendChild(trigger);
    wrap.appendChild(menu);

    const CHECK = '<svg class="icon cselect-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>';

    function closeMenu() {
        menu.classList.add('hidden');
        wrap.classList.remove('is-open', 'is-up');
        trigger.setAttribute('aria-expanded', 'false');
    }

    function refresh() {
        const opts = Array.from(select.options);
        const real = opts.filter(o => !o.disabled);
        const selected = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
        trigger.disabled = real.length === 0;
        wrap.classList.toggle('is-empty', real.length === 0);
        trigger.querySelector('.cselect-label').textContent =
            real.length === 0 ? (opts[0] ? opts[0].textContent : 'Nic k výběru')
                : (selected && !selected.disabled ? selected.textContent : 'Vyber…');

        menu.innerHTML = '';
        real.forEach(opt => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'cselect-item' + (opt.value === select.value ? ' is-selected' : '');
            item.setAttribute('role', 'option');
            item.dataset.value = opt.value;
            item.innerHTML = '<span></span>' + CHECK;
            item.firstChild.textContent = opt.textContent;
            menu.appendChild(item);
        });
    }

    // programové nastavení select.value (kód aplikace) musí promítnout i do vzhledu
    const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(select, 'value', {
        configurable: true,
        get() { return valueDesc.get.call(this); },
        set(v) { valueDesc.set.call(this, v); refresh(); }
    });
    new MutationObserver(refresh).observe(select, { childList: true });

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = menu.classList.contains('hidden');
        document.querySelectorAll('.cselect.is-open').forEach(w => {
            if (w !== wrap) {
                w.classList.remove('is-open', 'is-up');
                w.querySelector('.cselect-menu')?.classList.add('hidden');
            }
        });
        if (!willOpen) {
            closeMenu();
            return;
        }
        refresh();
        menu.classList.remove('hidden');
        wrap.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        const rect = trigger.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        wrap.classList.toggle('is-up', spaceBelow < 260 && rect.top > spaceBelow);
        menu.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
    });

    menu.addEventListener('click', (e) => {
        const item = e.target.closest('.cselect-item');
        if (!item) return;
        e.stopPropagation();
        select.value = item.dataset.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        closeMenu();
    });

    document.addEventListener('click', (e) => {
        if (!wrap.contains(e.target)) closeMenu();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeMenu();
    });

    refresh();
}

enhanceSelect(document.getElementById('set-textbook-select'));
enhanceSelect(document.getElementById('set-folder-select'));


// === VZHLED: automaticky podle systému / světlý / tmavý ===
const THEME_KEY = 'limud_theme';

function getThemePref() {
    try {
        const v = localStorage.getItem(THEME_KEY);
        return v === 'light' || v === 'dark' ? v : 'auto';
    } catch (err) {
        return 'auto';
    }
}

function resolveTheme(pref) {
    const systemDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    return pref === 'dark' || (pref === 'auto' && systemDark) ? 'dark' : 'light';
}

function applyTheme() {
    const pref = getThemePref();
    const theme = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', theme);

    // barva horní lišty / status baru = pozadí aplikace
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0F1220' : '#EEF2F9');

    document.querySelectorAll('[data-theme-pref]').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.themePref === pref);
    });
}

function setThemePref(pref) {
    try { localStorage.setItem(THEME_KEY, pref); } catch (err) { /* nevadí */ }
    applyTheme();
}

document.querySelectorAll('[data-theme-pref]').forEach(btn => {
    btn.addEventListener('click', () => setThemePref(btn.dataset.themePref));
});

if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = () => { if (getThemePref() === 'auto') applyTheme(); };
    if (mq.addEventListener) mq.addEventListener('change', onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);
}

applyTheme();