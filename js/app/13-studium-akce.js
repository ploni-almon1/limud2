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
                id: c.id || '',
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

