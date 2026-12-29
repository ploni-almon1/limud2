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

