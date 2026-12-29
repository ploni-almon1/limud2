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

