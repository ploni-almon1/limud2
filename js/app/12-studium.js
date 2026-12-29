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

