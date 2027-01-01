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
let courseSave = null; // nastavené = upravuje se sada v kurzu, ne v knihovně

function setCourseTargetsHidden(hidden) {
    const row = document.querySelector('#view-vytvorit .target-bubbles-row');
    if (row) row.style.display = hidden ? 'none' : '';
}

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
    // při úpravě v abecedním pořadí se sada uloží zpět v původním; nové karty jdou na konec
    const rank = slot => slot.order ?? Number.MAX_SAFE_INTEGER;
    [...manualSlots].sort((a, b) => rank(a) - rank(b)).forEach(slot => {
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
    editingDraftIndex = null;
    if (currentCreatorTab === 'import') renderDraftList();
    else {
        syncDraftCardVisibility();
        renderManualSlots();
    }
}

creatorTabs.forEach(tab => tab.addEventListener('click', () => setCreatorInputMode(tab.dataset.creatorTab)));

function startNewSetCreator() {
    courseSave = null;
    setCourseTargetsHidden(false);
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
    courseSave = null;
    setCourseTargetsHidden(false);
    editingSetId = setObj.id;
    editingDraftIndex = null;
    openPosPickerIndex = null;
    // Existující karty žijí JEN v ručních polích (každé si pamatuje svou původní kartu).
    // Import (draftCards) slouží pouze pro NOVĚ přidaná slovíčka – jinak by se vše uložilo dvakrát.
    draftCards = [];
    const existingCards = (setObj.cards || []).map((c, order) => ({ card: { ...c }, order }));
    // stejné pořadí, v jakém je sada právě zobrazená
    if (sortOption === 'alpha') {
        existingCards.sort((a, b) => TERM_COLLATOR.compare(termSortKey(a.card.term), termSortKey(b.card.term)));
    }
    manualSlots = existingCards.length > 0
        ? existingCards.map(({ card: c, order }) => ({
            order,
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
    const wasCourse = !!courseSave;
    startNewSetCreator();
    if (wasCourse) showView('view-kurz');
    else if (prevId) openStudyMode(prevId);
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

// Seznam v Importu ukazuje všechno, co se uloží: vyplněné kartičky i naimportovaná slovíčka.
function listedCards() {
    return [...manualSlots.filter(s => s.term.trim() || s.translation.trim()), ...draftCards];
}

function removeListedCard(card) {
    manualSlots = manualSlots.filter(s => s !== card);
    draftCards = draftCards.filter(c => c !== card);
    if (!manualSlots.length) manualSlots.push({ term: '', translation: '', pos: '', binyan: '', gender: '' });
    openPosPickerIndex = null;
}

document.getElementById('btn-clear-draft').addEventListener('click', () => {
    if (!listedCards().length || !confirm('Opravdu vymazat všechna slovíčka?')) return;
    listedCards().forEach(removeListedCard);
    editingDraftIndex = null;
    if (importFeedback) importFeedback.textContent = '';
    renderDraftList();
});

function renderDraftList() {
    syncDraftCardVisibility();
    const container = document.getElementById('draft-words-list');
    const cards = listedCards();
    document.getElementById('draft-count').textContent = cards.length;

    if (cards.length === 0) {
        container.innerHTML = '<div class="empty-state" style="padding: 10px 0;">Zatím tu nejsou žádná slovíčka.</div>';
        return;
    }

    container.innerHTML = '';
    cards.forEach((card, index) => {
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
                card.term = t;
                card.translation = tr;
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
                removeListedCard(card);
                editingDraftIndex = null;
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

    if (courseSave) {
        courseSave({ title, description, cards: combinedCards });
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

