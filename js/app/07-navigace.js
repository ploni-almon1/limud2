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
    } else if (activeView === 'view-cards' && window.LimudCards?.isReview()) {
        showView('view-prehled');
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

