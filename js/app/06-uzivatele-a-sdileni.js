// === 1C. VYHLEDÁVÁNÍ OSTATNÍCH UŽIVATELŮ A JEJICH SAD ===
const searchUsersInput = document.getElementById('search-users-input');
const usersSearchResults = document.getElementById('users-search-results');

async function loadPublicUsersForSearch() {
    if (!db || !usersSearchResults || !navigator.onLine) return;
    try {
        const snapshot = await db.collection('users').limit(50).get();
        cachedPublicUsers = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            if (currentUser && doc.id === currentUser.uid) return;
            const name = data.displayName || (data.email ? data.email.split('@')[0] : 'Uživatel');
            cachedPublicUsers.push({
                uid: doc.id,
                displayName: name,
                email: data.email || '',
                photoURL: data.photoURL || '',
                badges: window.LimudFollow ? window.LimudFollow.normalizeBadges(data.badges || []) : [],
                score: Number(data.testScore) || 0,
                sets: normalizeSetsArray(data.sets || []),
                textbooks: normalizeTextbooksArray(data.textbooks || []),
                folders: normalizeFoldersArray(data.folders || [])
            });
        });
        renderUsersSearchResults(searchUsersInput ? searchUsersInput.value : '');
    } catch (err) {
        console.error('Chyba načítání uživatelů:', err);
        usersSearchResults.innerHTML = '<div class="empty-state" style="font-size: 13px;">Nepodařilo se načíst uživatele.</div>';
    }
}

// Celý seznam účtů vidí jen vývojář (později vázat na konkrétní e-mail)
function isDeveloperUser() {
    return isDeveloper; // ověřeno v admins/{UID}, ne podle štítku v profilu
}

function renderUsersSearchResults(filter = '') {
    if (!usersSearchResults) return;
    const q = normalizeForSearch(filter).trim();
    const isDev = isDeveloperUser();
    usersSearchResults.innerHTML = '';

    // ostatní uživatelé bez hledání žádný seznam nevidí – musí začít psát jméno
    if (!q && !isDev) {
        usersSearchResults.innerHTML = '<div class="empty-state" style="font-size: 13px; padding: 6px 0;">Začni psát jméno uživatele a nabídnou se ti shody.</div>';
        return;
    }

    const list = cachedPublicUsers.filter(u =>
        !q ||
        normalizeForSearch(u.displayName).includes(q) ||
        (isDev && normalizeForSearch(u.email).includes(q))
    );

    if (list.length === 0) {
        usersSearchResults.innerHTML = '<div class="empty-state" style="font-size: 13px; padding: 6px 0;">Žádný uživatel nenalezen.</div>';
        return;
    }

    list.forEach(userObj => {
        const item = document.createElement('div');
        item.className = 'user-result-item';
        const initial = userObj.displayName.charAt(0).toUpperCase();
        const avatarHtml = userObj.photoURL
            ? `<img src="${userObj.photoURL}" alt="${escapeHtml(userObj.displayName)}" referrerpolicy="no-referrer">`
            : escapeHtml(initial);
        item.innerHTML = `
            <div class="user-result-left">
                <div class="user-result-avatar">${avatarHtml}</div>
                <div>
                    <div class="user-result-name">${escapeHtml(userObj.displayName)}</div>
                    <div class="user-result-sub">${userObj.sets.length} sad slovíček</div>
                </div>
            </div>
            <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
        `;
        item.addEventListener('click', () => {
            profileModal.classList.add('hidden');
            openPublicUserProfile(userObj);
        });
        usersSearchResults.appendChild(item);
    });
}

let remoteUserSearchTimer = null;

async function searchUsersByNameRemote(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!db || q.length < 2 || !navigator.onLine) return;
    const variants = Array.from(new Set([q, q.charAt(0).toUpperCase() + q.slice(1), q.toLowerCase()]));
    try {
        const snaps = await Promise.all(variants.map(v =>
            db.collection('users').where('displayName', '>=', v).where('displayName', '<=', v + '\uf8ff').limit(10).get()
        ));
        let added = false;
        snaps.forEach(snap => snap.forEach(doc => {
            if (currentUser && doc.id === currentUser.uid) return;
            if (cachedPublicUsers.some(u => String(u.uid) === doc.id)) return;
            cachedPublicUsers.push(mapUserDocToProfile(doc.id, doc.data() || {}));
            added = true;
        }));
        if (added && searchUsersInput && searchUsersInput.value.trim() === q) {
            renderUsersSearchResults(searchUsersInput.value);
        }
    } catch (err) {
        console.error('Hledání uživatelů selhalo:', err);
    }
}

if (searchUsersInput) {
    searchUsersInput.addEventListener('input', (e) => {
        renderUsersSearchResults(e.target.value);
        clearTimeout(remoteUserSearchTimer);
        remoteUserSearchTimer = setTimeout(() => searchUsersByNameRemote(e.target.value), 250);
    });
}

const publicProfileCtrl = window.LimudPublicProfile
    ? window.LimudPublicProfile.createPublicProfileController({
        db,
        getCurrentUser: () => currentUser,
        getAllTextbooks: () => allTextbooks,
        getAllFolders: () => allFolders,
        getAllSets: () => allSets,
        getCachedUsers: () => cachedPublicUsers,
        onClose: () => {
            currentPublicProfile = null;
            showView('view-prehled');
        },
        onOpenUserProfile: (userObj) => {
            openPublicUserProfile(userObj);
        },
        onOpenTextbook: (tbId, profileObj) => {
            if (profileObj && currentUser && profileObj.uid === currentUser.uid) {
                openTextbookDetail(tbId);
            } else {
                showToast('Detail cizí učebnice zatím otevírá jen její sady v záložce Sady.');
            }
        },
        onOpenFolder: (folderId, profileObj) => {
            if (profileObj && currentUser && profileObj.uid === currentUser.uid) {
                openFolderDetail(folderId, 'view-public-user');
            } else {
                showToast('Detail cizí složky zatím otevírá jen její sady v záložce Sady.');
            }
        },
        onOpenSet: (setObj, profileObj) => {
            const copy = JSON.parse(JSON.stringify(setObj));
            copy.author = profileObj?.displayName || copy.author || 'Uživatel';
            copy.authorUid = profileObj?.uid || copy.authorUid || '';
            returnViewFromStudy = 'view-public-user';
            openExternalStudyMode(copy, { isHubSession: false });
        },
        onToast: showToast
    })
    : null;

function renderFallbackPublicProfile(userObj) {
    const nameEl = document.getElementById('pub-name');
    const avatarEl = document.getElementById('pub-avatar');
    const badgesEl = document.getElementById('pub-badges');
    const followingEl = document.getElementById('pub-following-count');
    const followersEl = document.getElementById('pub-followers-count');
    const listEl = document.getElementById('pub-content-list');

    const displayName = userObj.displayName || 'Uživatel';
    if (nameEl) nameEl.textContent = displayName;
    if (avatarEl) renderAvatarElement(avatarEl, displayName, userObj.photoURL || '');

    if (badgesEl) {
        const badges = window.LimudFollow.normalizeBadges(userObj.badges);
        const labelMap = { student: 'Student', teacher: 'Učitel', developer: 'Vývojář' };
        badgesEl.innerHTML = badges
            .map(b => `<span class="pub-badge pub-badge-${escapeHtml(b)}">${escapeHtml(labelMap[b] || b)}</span>`)
            .join('');
    }

    const sets = Array.isArray(userObj.sets) ? userObj.sets : [];
    if (followingEl) followingEl.textContent = '0';
    if (followersEl) followersEl.textContent = '0';

    if (listEl) {
        listEl.innerHTML = '';
        if (sets.length === 0) {
            listEl.innerHTML = '<div class="empty-state">Tento uživatel zatím nemá žádné veřejné sady.</div>';
        } else {
            sets.forEach(s => listEl.appendChild(createExternalSetCardElement(s, 'view-public-user')));
        }
    }
}

function openPublicUserProfile(userObj) {
    currentPublicProfile = userObj;
    showView('view-public-user');

    if (publicProfileCtrl && document.getElementById('pub-btn-follow')) {
        if (typeof publicProfileCtrl.setDb === 'function' && db) {
            publicProfileCtrl.setDb(db);
        }
        publicProfileCtrl.openProfile(userObj, 'textbooks');
    } else {
        renderFallbackPublicProfile(userObj);
    }
}

document.getElementById('btn-pub-back')?.addEventListener('click', () => {
    currentPublicProfile = null;
    showView('view-prehled');
});

function createExternalSetCardElement(set, sourceView) {
    const card = document.createElement('div');
    card.className = 'set-card';
    const authorUid = set.authorUid ? String(set.authorUid) : '';
    const authorName = getAuthorInfo(set).displayName;
    card.innerHTML = `
        <div class="set-card-left">
            <div class="set-icon-box">${SET_OUTLINE_ICON}</div>
            <div class="set-card-info">
                <h3>${escapeHtml(set.title)}</h3>
                <div class="set-card-meta">
                    <span>Autor: <button type="button" class="author-link"
                        data-author-uid="${escapeHtml(authorUid)}"
                        data-author-name="${escapeHtml(authorName)}"><span class="js-author-name">${escapeHtml(authorName)}</span></button> • ${set.cards.length} slovíček</span>
                </div>
            </div>
        </div>
        <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
    `;

    const authorBtn = card.querySelector('.author-link');
    authorBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openAuthorProfileByName(authorBtn.dataset.authorName, authorUid, set);
    });
    if (authorUid && !authorInfoCache[authorUid]) hydrateAuthorInfo(authorUid);

    card.addEventListener('click', () => {
        returnViewFromStudy = sourceView;
        openExternalStudyMode(set, { isHubSession: false });
    });

    return card;
}

// ───── OZNÁMENÍ O ŽÁDOSTECH O SLEDOVÁNÍ ─────
function getFollowSvc() {
    return window.LimudFollow && db ? window.LimudFollow.createFollowService(db) : null;
}

function followErrorMessage(err, fallback) {
    if (err && err.code === 'permission-denied') {
        return 'Firestore pravidla tuto akci zamítla (permission-denied). Viz firestore.rules.';
    }
    return fallback;
}

function renderFollowNotifications() {
    const count = pendingFollowRequests.length;
    btnOpenProfile.classList.toggle('has-notification', count > 0);
    btnOpenProfile.dataset.badge = count > 9 ? '9+' : String(count);

    const section = document.getElementById('profile-requests-section');
    const list = document.getElementById('profile-requests-list');
    const countEl = document.getElementById('profile-requests-count');
    if (!section || !list) return;

    section.classList.toggle('hidden', count === 0);
    if (countEl) countEl.textContent = String(count);
    list.innerHTML = '';

    pendingFollowRequests.forEach(req => {
        const name = req.fromName || 'Uživatel';
        const initial = name.charAt(0).toUpperCase();
        const avatar = req.fromPhotoURL
            ? `<img src="${escapeHtml(req.fromPhotoURL)}" alt="${escapeHtml(name)}" referrerpolicy="no-referrer">`
            : escapeHtml(initial);

        const row = document.createElement('div');
        row.className = 'follow-row';
        row.innerHTML = `
            <button type="button" class="follow-row-user">
                <span class="follow-row-avatar">${avatar}</span>
                <span>${escapeHtml(name)}</span>
            </button>
            <div class="follow-row-actions request-actions">
                <button type="button" class="btn-secondary btn-sm js-req-decline">Odmítnout</button>
                <button type="button" class="btn-primary btn-sm js-req-approve">Potvrdit</button>
            </div>
        `;

        row.querySelector('.follow-row-user').addEventListener('click', async () => {
            profileModal.classList.add('hidden');
            const fresh = await fetchPublicUserByUid(req.fromUid);
            openPublicUserProfile(fresh || {
                uid: req.fromUid, displayName: name, email: '',
                photoURL: req.fromPhotoURL || '', badges: [], sets: [], textbooks: [], folders: []
            });
        });

        const svc = getFollowSvc();
        const approveBtn = row.querySelector('.js-req-approve');
        const declineBtn = row.querySelector('.js-req-decline');

        approveBtn.addEventListener('click', async () => {
            if (!svc || !currentUser) return;
            approveBtn.disabled = true;
            declineBtn.disabled = true;
            try {
                await svc.approveFollowRequest({
                    uid: currentUser.uid,
                    displayName: currentUserName,
                    email: currentUser.email || '',
                    photoURL: currentUserPhoto || ''
                }, req);
                showToast(`${name} tě teď sleduje.`);
            } catch (err) {
                console.error('Chyba schválení žádosti:', err);
                showToast(followErrorMessage(err, 'Žádost se nepodařilo schválit.'));
                approveBtn.disabled = false;
                declineBtn.disabled = false;
            }
        });

        declineBtn.addEventListener('click', async () => {
            if (!svc || !currentUser) return;
            approveBtn.disabled = true;
            declineBtn.disabled = true;
            try {
                await svc.declineFollowRequest(currentUser.uid, req.fromUid);
                showToast('Žádost odmítnuta.');
            } catch (err) {
                console.error('Chyba odmítnutí žádosti:', err);
                showToast(followErrorMessage(err, 'Žádost se nepodařilo odmítnout.'));
                approveBtn.disabled = false;
                declineBtn.disabled = false;
            }
        });

        list.appendChild(row);

        // aktuální jméno a fotka přímo z profilu (i pro přihlášení přes Google)
        fetchPublicUserByUid(req.fromUid).then(profile => {
            if (!profile) return;
            req.fromName = profile.displayName || req.fromName;
            req.fromPhotoURL = profile.photoURL || req.fromPhotoURL || '';
            const nameEl = row.querySelector('.follow-row-user > span:last-child');
            if (nameEl) nameEl.textContent = req.fromName || 'Uživatel';
            const avEl = row.querySelector('.follow-row-avatar');
            if (avEl) {
                avEl.innerHTML = req.fromPhotoURL
                    ? `<img src="${escapeHtml(req.fromPhotoURL)}" alt="${escapeHtml(req.fromName || '')}" referrerpolicy="no-referrer">`
                    : escapeHtml((req.fromName || 'U').charAt(0).toUpperCase());
            }
        });
    });
}

function stopFollowRequestsListener() {
    if (unsubscribeFollowRequests) {
        unsubscribeFollowRequests();
        unsubscribeFollowRequests = null;
    }
    pendingFollowRequests = [];
    followRequestsFirstSnapshot = true;
    renderFollowNotifications();
}

function startFollowRequestsListener() {
    stopFollowRequestsListener();
    const svc = getFollowSvc();
    if (!svc || !currentUser) return;

    unsubscribeFollowRequests = svc.subscribeIncomingRequests(
        currentUser.uid,
        (rows) => {
            const knownIds = new Set(pendingFollowRequests.map(r => r.id));
            const fresh = rows.filter(r => !knownIds.has(r.id));
            pendingFollowRequests = rows;
            renderFollowNotifications();
            if (!followRequestsFirstSnapshot && fresh.length) {
                showToast(`Nová žádost o sledování od ${fresh[0].fromName || 'uživatele'}.`);
            }
            followRequestsFirstSnapshot = false;
        },
        (err) => {
            console.error('Chyba načítání žádostí o sledování:', err);
            if (err && err.code === 'permission-denied') {
                showToast('Žádosti o sledování nelze číst – zkontroluj Firestore pravidla (firestore.rules).');
            }
        }
    );
}

function updateProfileUI(user) {
    if (user) {
        const displayName = currentUserName && currentUserName !== 'Já'
            ? currentUserName
            : (user.displayName || (user.email ? user.email.split('@')[0] : 'Uživatel'));
        currentUserName = displayName;

        btnOpenProfile.classList.add('is-logged-in');
        btnOpenProfile.title = displayName;
        renderAvatarElement(btnOpenProfile, displayName, currentUserPhoto);

        renderAvatarElement(document.getElementById('profile-avatar-lg'), displayName, currentUserPhoto);
        document.getElementById('profile-user-name').textContent = currentUserName;
        document.getElementById('profile-user-email').textContent = user.email || '';
    } else {
        currentUserName = 'Já';
        currentUserPhoto = '';
        currentUserBadges = [];
        cloudScoreBase = 0;
        cloudTestsBase = 0;
        recomputeUserScore();
        btnOpenProfile.textContent = 'Profil';
        btnOpenProfile.classList.remove('is-logged-in');
        btnOpenProfile.title = 'Profil';
    }
}

function refreshActiveViewAfterSync() {
    populateCreateSelectors();
    const activeView = document.querySelector('.view.active');
    if (!activeView) return;
    if (activeView.id === 'view-prehled') renderRecent(document.getElementById('search-home').value);
    else if (activeView.id === 'view-knihovna') renderLibrary(document.getElementById('search-library').value);
    else if (activeView.id === 'view-uceni-hub') renderStudyHub();
    else if (activeView.id === 'view-detail-ucebnice' && currentTextbook) openTextbookDetail(currentTextbook.id);
    else if (activeView.id === 'view-detail-slozky' && currentFolder) openFolderDetail(currentFolder.id);
    else if (activeView.id === 'view-uceni' && currentSet && !isEditMode && !isViewingExternalSet) {
        const updated = allSets.find(s => s.id === currentSet.id);
        if (updated) {
            currentSet = updated;
            renderSetHeaderDetails();
            updateStarredCount();
            renderStudyView();
        }
    }
}

// === 1D. OTEVŘENÍ SDÍLENÉ SADY Z ODKAZU (?share=...) ===
async function checkSharedSetInUrl() {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('share');
    if (!shareId || !db || !navigator.onLine) return;

    try {
        const snap = await db.collection('sharedSets').doc(shareId).get();
        if (!snap.exists) {
            showToast('Sdílená sada nebyla nalezena.');
            return;
        }
        const sharedSet = snap.data() || {};
        sharedSet.cards = Array.isArray(sharedSet.cards) ? sharedSet.cards : [];
        sharedSet.id = 'share-' + shareId; // pod tímto ID se ukládá můj pokrok

        if (sharedSet.authorUid) {
            try {
                const authorSnap = await db.collection('users').doc(sharedSet.authorUid).get();
                if (authorSnap.exists) {
                    const authorData = authorSnap.data() || {};
                    if (authorData.displayName) sharedSet.author = authorData.displayName;
                }
            } catch {}
        }

        returnViewFromStudy = 'view-prehled';
        closeAuthGate();
        openExternalStudyMode(sharedSet, { isHubSession: false });

        window.history.replaceState({ viewId: 'view-uceni' }, document.title, window.location.pathname);
    } catch (err) {
        console.error('Chyba načítání sdílené sady:', err);
        showToast('Nepodařilo se načíst sdílenou sadu.');
    }
}

