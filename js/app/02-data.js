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
let cloudLoaded = false;    // data účtu už dorazila z cloudu
let verifiedBadges = null; // štítek podle ověřené role, dokud není ověřeno, platí uložený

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
                ...(tb.hidden ? { hidden: true } : {}),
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
            ...(f.hidden ? { hidden: true } : {}),
            name: String(f.name),
            lastOpened: Number(f.lastOpened) || Date.now()
        }));
}

// Stálé ID slovíčka. Počítá se z obsahu, takže všechna zařízení dostanou stejné;
// jednou přidělené ID už zůstává, i když se slovíčko upraví.
function makeCardId(text) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 16777619);
        b = Math.imul(b, 33) ^ c;
    }
    return 'k' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

function assignCardIds(set) {
    const cards = set.cards || [];
    const taken = new Set(cards.map(c => c.id).filter(Boolean));
    const seen = new Set();
    cards.forEach(card => {
        if (!card.id || seen.has(card.id)) {
            const base = makeCardId(`${set.id || ''}|${card.term}|${card.translation}`);
            let id = base;
            for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
            card.id = id;
            taken.add(id);
        }
        seen.add(card.id);
    });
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
        assignCardIds(set);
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
let scoreFlushing = false; // body z kartiček chodí rychle za sebou, nesmí se odeslat dvakrát
function flushPendingScore() {
    const p = readPendingScore();
    if (scoreFlushing || !currentUser || !db || !navigator.onLine || (p.score === 0 && p.tests === 0)) return;
    scoreFlushing = true;
    const inc = firebase.firestore.FieldValue.increment;
    db.collection('users').doc(currentUser.uid).set({
        testScore: inc(p.score),
        testsTaken: inc(p.tests)
    }, { merge: true }).then(() => {
        const now = readPendingScore();
        writePendingScore({ score: now.score - p.score, tests: now.tests - p.tests });
        cloudScoreBase += p.score;
        cloudTestsBase += p.tests;
        recomputeUserScore();
        scoreFlushing = false;
        flushPendingScore(); // co mezitím přibylo
    }).catch(err => {
        scoreFlushing = false;
        console.error('Uložení skóre selhalo:', err);
    });
}

// body za kartičky (záporné = vrácená odpověď), počet testů se nemění
function addCardPoints(points) {
    const p = readPendingScore();
    writePendingScore({ score: p.score + points, tests: p.tests });
    recomputeUserScore();
    flushPendingScore();
}

// ───── OPAKOVÁNÍ: rozučená slovíčka, která jsou na řadě (ze všech sad) ─────
function isCardDue(card, now = Date.now()) {
    if (!String(card.term || '').trim() || !String(card.translation || '').trim()) return false;
    if (card.srs && card.srs.phase !== 'new') return card.srs.due <= now;
    return Number(card.lastReviewed) > 0; // dřív procvičené v základním režimu
}

function getDueCards() {
    const now = Date.now();
    return allSets.flatMap(set => (set.cards || [])
        .filter(c => isCardDue(c, now))
        .map(c => ({ ...c, sourceSetId: set.id, speechLang: set.speechLang })));
}

function addTestScore(points) {
    window.LimudScore.markDay?.();
    const pts = Math.max(0, Math.round(Number(points) || 0));
    const p = readPendingScore();
    writePendingScore({ score: p.score + pts, tests: p.tests + 1 });
    recomputeUserScore();
    flushPendingScore();
    return { total: userScore, tests: userTestsTaken };
}

window.LimudScore = {
    add: addTestScore,
    addCardPoints,
    get: () => ({ score: userScore, tests: userTestsTaken })
};
window.addEventListener('online', flushPendingScore);
recomputeUserScore();

// === SKRYTÝ OBSAH ===
// Veřejné věci jsou v users/{uid} (čte kdokoli), skryté v users/{uid}/private/data (jen majitel).
const privateDoc = uid => db.collection('users').doc(uid).collection('private').doc('data');

function isHiddenSet(set) {
    return !!set.hidden
        || allTextbooks.some(t => t.hidden && t.id === set.textbookId)
        || allFolders.some(f => f.hidden && (set.folderIds || []).includes(f.id));
}

function writeUserData(profile) {
    const split = (list, isHidden) => [list.filter(x => !isHidden(x)), list.filter(isHidden)];
    const [sets, hiddenSets] = split(allSets, isHiddenSet);
    const [folders, hiddenFolders] = split(allFolders, f => !!f.hidden);
    const [textbooks, hiddenTextbooks] = split(allTextbooks, t => !!t.hidden);
    const batch = db.batch(); // obojí najednou, nebo nic
    batch.set(db.collection('users').doc(currentUser.uid), { ...profile, sets, folders, textbooks }, { merge: true });
    batch.set(privateDoc(currentUser.uid), { sets: hiddenSets, folders: hiddenFolders, textbooks: hiddenTextbooks });
    return batch.commit();
}

// spojí veřejnou a skrytou část zpět dohromady
async function withHiddenData(uid, data) {
    const snap = await privateDoc(uid).get();
    const hidden = (snap.exists && snap.data()) || {};
    const join = key => {
        const own = hidden[key] || [];
        const ids = new Set(own.map(x => x.id));
        return [...(data[key] || []).filter(x => !ids.has(x.id)), ...own];
    };
    return { ...data, sets: join('sets'), folders: join('folders'), textbooks: join('textbooks') };
}

function scheduleCloudSync() {
    if (!currentUser || !db || !navigator.onLine) return;
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
        syncOwnSetsAuthorName();
        const displayName = currentUserName && currentUserName !== 'Já'
            ? currentUserName
            : (currentUser.displayName || (currentUser.email ? currentUser.email.split('@')[0] : 'Uživatel'));
        writeUserData({
            uid: currentUser.uid,
            displayName,
            email: currentUser.email || '',
            photoURL: currentUserPhoto || '',
            badges: currentUserBadges,
            updatedAt: Date.now()
        }).catch(err => {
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

