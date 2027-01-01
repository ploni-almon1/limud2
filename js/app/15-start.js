// === PŘIHLÁŠENÍ: REAKCE NA STAV ÚČTU ===
if (auth) {
    auth.onAuthStateChanged((user) => {
        if (unsubscribeUserDoc) {
            unsubscribeUserDoc();
            unsubscribeUserDoc = null;
        }

        currentUser = user;
        cloudLoaded = false;
        updateProfileUI(user);

        if (user && db) {
            startFollowRequestsListener();
        } else {
            stopFollowRequestsListener();
        }

        if (user && db) {
            closeAuthGate();
            const docRef = db.collection('users').doc(user.uid);
            const fallbackName = user.displayName || (user.email ? user.email.split('@')[0] : 'Uživatel');

            unsubscribeUserDoc = docRef.onSnapshot(async (docSnap) => {
                if (docSnap.metadata.hasPendingWrites) return;

                if (docSnap.exists) {
                    let data;
                    try {
                        data = await withHiddenData(user.uid, docSnap.data());
                    } catch (err) {
                        // bez skryté části data neměníme, jinak by se skryté věci ztratily
                        console.error('Načtení skrytého obsahu selhalo:', err);
                        showToast('Data z cloudu se nepodařilo načíst.');
                        return;
                    }
                    if (auth.currentUser?.uid !== user.uid) return;
                    if (data.displayName) currentUserName = data.displayName;
                    if (typeof data.photoURL === 'string') currentUserPhoto = data.photoURL;
                    cloudScoreBase = Number(data.testScore) || 0;
                    cloudTestsBase = Number(data.testsTaken) || 0;
                    recomputeUserScore();
                    flushPendingScore();
                    currentUserBadges = verifiedBadges
                        || (window.LimudFollow ? window.LimudFollow.normalizeBadges(data.badges) : []);
                    allSets = normalizeSetsArray(data.sets || []);
                    allFolders = normalizeFoldersArray(data.folders || []);
                    allTextbooks = normalizeTextbooksArray(data.textbooks || []);
                    syncOwnSetsAuthorName();
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(allSets));
                    localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(allFolders));
                    localStorage.setItem(TEXTBOOKS_STORAGE_KEY, JSON.stringify(allTextbooks));
                    updateProfileUI(user);
                    refreshActiveViewAfterSync();
                    migrateLegacyAuthors();
                    cloudLoaded = true;
                    document.dispatchEvent(new Event('limud:cloud'));

                    if (!data.displayName) {
                        docRef.set({ uid: user.uid, displayName: fallbackName, email: user.email || '' }, { merge: true }).catch(() => {});
                    }
                } else {
                    syncOwnSetsAuthorName();
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(allSets));
                    docRef.set({
                        uid: user.uid,
                        displayName: fallbackName,
                        email: user.email || '',
                        photoURL: currentUserPhoto || '',
                        badges: currentUserBadges,
                        sets: allSets,
                        folders: allFolders,
                        textbooks: allTextbooks,
                        updatedAt: Date.now()
                    }).catch(err => console.error('Chyba prvního nahrání:', err));
                }
            }, (err) => {
                console.error('Chyba načítání z cloudu:', err);
            });
        } else if (!sessionStorage.getItem(GUEST_DISMISSED_KEY) && !new URLSearchParams(window.location.search).get('share')) {
            openAuthScreen('welcome');
        }
    });
} else if (!sessionStorage.getItem(GUEST_DISMISSED_KEY)) {
    openAuthScreen('welcome');
}

// === START APLIKACE ===
try {
    window.history.replaceState({ viewId: 'view-prehled' }, '', '#view-prehled');
} catch {}

populateCreateSelectors();
renderStudyHub();
updateLibraryCreateButtons();
syncDraftCardVisibility();
renderManualSlots();
renderDraftList();
renderRecent();
checkSharedSetInUrl();


// === SJEDNOCENÝ POSOUVACÍ PŘEPÍNAČ (knihovna, vytvoření sady, profil, režimy učení) ===
function syncSegTabs(container) {
    const buttons = Array.from(container.children).filter(el => el.tagName === 'BUTTON');
    container.style.setProperty('--seg-count', String(buttons.length || 1));
    const idx = buttons.findIndex(b => b.classList.contains('active'));
    container.style.setProperty('--seg-index', String(idx < 0 ? 0 : idx));
}

function initSegTabs() {
    document.querySelectorAll('.mode-switcher, .pub-tabs').forEach(container => {
        if (container.dataset.segInit) return;
        container.dataset.segInit = '1';
        container.classList.add('seg-tabs');
        syncSegTabs(container);
        new MutationObserver(() => syncSegTabs(container)).observe(container, {
            subtree: true,
            attributes: true,
            attributeFilter: ['class']
        });
    });
}
initSegTabs();


// === MODERNÍ ROZBALOVACÍ VÝBĚR (nahrazuje hranaté systémové okno <select>) ===
function enhanceSelect(select) {
    if (!select || select.dataset.enhanced) return;
    select.dataset.enhanced = '1';

    const wrap = document.createElement('div');
    wrap.className = 'cselect';
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add('cselect-native');
    select.tabIndex = -1;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'cselect-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.innerHTML = '<span class="cselect-label"></span><svg class="icon" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';

    const menu = document.createElement('div');
    menu.className = 'cselect-menu hidden';
    menu.setAttribute('role', 'listbox');

    wrap.appendChild(trigger);
    wrap.appendChild(menu);

    const CHECK = '<svg class="icon cselect-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>';

    function closeMenu() {
        menu.classList.add('hidden');
        wrap.classList.remove('is-open', 'is-up');
        trigger.setAttribute('aria-expanded', 'false');
    }

    function refresh() {
        const opts = Array.from(select.options);
        const real = opts.filter(o => !o.disabled);
        const selected = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
        trigger.disabled = real.length === 0;
        wrap.classList.toggle('is-empty', real.length === 0);
        trigger.querySelector('.cselect-label').textContent =
            real.length === 0 ? (opts[0] ? opts[0].textContent : 'Nic k výběru')
                : (selected && !selected.disabled ? selected.textContent : 'Vyber…');

        menu.innerHTML = '';
        real.forEach(opt => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'cselect-item' + (opt.value === select.value ? ' is-selected' : '');
            item.setAttribute('role', 'option');
            item.dataset.value = opt.value;
            item.innerHTML = '<span></span>' + CHECK;
            item.firstChild.textContent = opt.textContent;
            menu.appendChild(item);
        });
    }

    // programové nastavení select.value (kód aplikace) musí promítnout i do vzhledu
    const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(select, 'value', {
        configurable: true,
        get() { return valueDesc.get.call(this); },
        set(v) { valueDesc.set.call(this, v); refresh(); }
    });
    new MutationObserver(refresh).observe(select, { childList: true });

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = menu.classList.contains('hidden');
        document.querySelectorAll('.cselect.is-open').forEach(w => {
            if (w !== wrap) {
                w.classList.remove('is-open', 'is-up');
                w.querySelector('.cselect-menu')?.classList.add('hidden');
            }
        });
        if (!willOpen) {
            closeMenu();
            return;
        }
        refresh();
        menu.classList.remove('hidden');
        wrap.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        const rect = trigger.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        wrap.classList.toggle('is-up', spaceBelow < 260 && rect.top > spaceBelow);
        menu.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
    });

    menu.addEventListener('click', (e) => {
        const item = e.target.closest('.cselect-item');
        if (!item) return;
        e.stopPropagation();
        select.value = item.dataset.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        closeMenu();
    });

    document.addEventListener('click', (e) => {
        if (!wrap.contains(e.target)) closeMenu();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeMenu();
    });

    refresh();
}

enhanceSelect(document.getElementById('set-textbook-select'));
enhanceSelect(document.getElementById('set-folder-select'));


// === VZHLED: automaticky podle systému / světlý / tmavý ===
const THEME_KEY = 'limud_theme';

function getThemePref() {
    try {
        const v = localStorage.getItem(THEME_KEY);
        return v === 'light' || v === 'dark' ? v : 'auto';
    } catch (err) {
        return 'auto';
    }
}

function resolveTheme(pref) {
    const systemDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    return pref === 'dark' || (pref === 'auto' && systemDark) ? 'dark' : 'light';
}

function applyTheme() {
    const pref = getThemePref();
    const theme = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', theme);

    // barva horní lišty / status baru = pozadí aplikace
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0F1220' : '#EEF2F9');

    document.querySelectorAll('[data-theme-pref]').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.themePref === pref);
    });
}

function setThemePref(pref) {
    try { localStorage.setItem(THEME_KEY, pref); } catch (err) { /* nevadí */ }
    applyTheme();
}

document.querySelectorAll('[data-theme-pref]').forEach(btn => {
    btn.addEventListener('click', () => setThemePref(btn.dataset.themePref));
});

if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = () => { if (getThemePref() === 'auto') applyTheme(); };
    if (mq.addEventListener) mq.addEventListener('change', onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);
}

applyTheme();