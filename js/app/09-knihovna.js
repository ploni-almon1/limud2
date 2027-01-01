const LOCK_SMALL = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Skryté" style="margin-inline-start: 6px; vertical-align: -2px; opacity: 0.6;"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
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
                <h3>${escapeHtml(tb.title)}${tb.hidden ? LOCK_SMALL : ''}</h3>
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
                <h3>${escapeHtml(set.title)}${isHiddenSet(set) ? LOCK_SMALL : ''}</h3>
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
                <h3>${escapeHtml(folder.name)}${folder.hidden ? LOCK_SMALL : ''}</h3>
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
    const RECENT_LIMIT = window.matchMedia('(min-width: 1000px)').matches ? 4 : 3;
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