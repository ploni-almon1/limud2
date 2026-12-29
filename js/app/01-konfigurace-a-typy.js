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

