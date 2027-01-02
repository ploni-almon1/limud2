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
                id: c.id,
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

