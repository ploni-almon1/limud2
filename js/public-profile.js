(function (global) {
    function escapeHtml(str) {
        return String(str || '').replace(/[&<>"']/g, m => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[m]));
    }

    const SVG_ICONS = {
        set: `<svg class="icon" viewBox="0 0 24 24"><path d="M12.65 7.65a2 2 0 0 1 2.629-1.046l5.51 2.374a2 2 0 0 1 1.046 2.628l-3.957 9.184a2 2 0 0 1-2.628 1.046l-5.51-2.374a2 2 0 0 1-1.046-2.628z"/><path d="M18 7.777V4a2 2 0 0 0-2-2h-6a2 2 0 0 0-2 2v10a2 2 0 0 0 1.137 1.805"/><path d="m8 4.389-4.364.809a2 2 0 0 0-1.602 2.33l1.822 9.833a2 2 0 0 0 2.331 1.602l2.542-.47"/></svg>`,
        folder: `<svg class="icon" viewBox="0 0 24 24"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
        textbook: `<svg class="icon" viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`,
        chevron: `<svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>`
    };

    function createPublicProfileController(options) {
        const {
            db: initialDb,
            getCurrentUser,
            getAllTextbooks,
            getAllFolders,
            getAllSets,
            getCachedUsers,
            onClose,
            onOpenUserProfile,
            onOpenTextbook,
            onOpenFolder,
            onOpenSet,
            onToast
        } = options;

        let db = initialDb || null;
        let followService = global.LimudFollow ? global.LimudFollow.createFollowService(db) : null;
        const normalizeBadges = global.LimudFollow
            ? global.LimudFollow.normalizeBadges
            : (b => (Array.isArray(b) ? b : []));
        const BADGE_META = global.LimudFollow
            ? global.LimudFollow.BADGE_META
            : {
                student: { key: 'student', label: 'Student' },
                teacher: { key: 'teacher', label: 'Učitel' },
                developer: { key: 'developer', label: 'Vývojář' }
            };

        let activeProfile = null;
        let activeTab = 'textbooks';
        let followStatus = 'none';
        let counts = { followersCount: 0, followingCount: 0, pendingCount: 0 };

        const viewEl = document.getElementById('view-public-user');

        // Hlavičku profilu si skládáme tady, aby vzhled nezávisel na starší verzi index.html v cache.
        (function ensureHeaderMarkup() {
            const card = viewEl && viewEl.querySelector('.pub-profile-card');
            if (!card || card.querySelector('.pub-top-row')) return;
            card.innerHTML = `
                <div class="pub-top-row">
                    <button id="pub-btn-close" type="button" class="pub-btn-close" aria-label="Zavřít profil">
                        <svg class="icon" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                    </button>
                </div>
                <div class="pub-header">
                    <div id="pub-avatar" class="pub-avatar">U</div>
                    <div class="pub-info-col">
                        <h1 id="pub-name" class="pub-name">Jméno uživatele</h1>
                        <div id="pub-badges-wrap"></div>
                    </div>
                </div>
                <div class="pub-actions-row">
                    <button id="pub-btn-follow" type="button" class="pub-btn-follow hidden">Sledovat</button>
                    <button id="pub-btn-requests" type="button" class="pub-btn-requests hidden">Žádosti (0)</button>
                </div>
                <div class="pub-stats">
                    <div class="pub-stat"><strong id="pub-count-sets">0</strong><span>Vytvořené sety</span></div>
                    <button id="pub-stat-followers" type="button" class="pub-stat pub-stat-btn"><strong id="pub-count-followers">0</strong><span>Sledujících</span></button>
                    <button id="pub-stat-following" type="button" class="pub-stat pub-stat-btn"><strong id="pub-count-following">0</strong><span>Sleduji</span></button>
                </div>
            `;
        })();
        const listModalEl = document.getElementById('follow-list-modal');
        const listModalTitleEl = document.getElementById('follow-list-modal-title');
        const listModalBodyEl = document.getElementById('follow-list-modal-body');

        function ensureFollowService() {
            if (!db && global.firebase && global.firebase.apps && global.firebase.apps.length && typeof global.firebase.firestore === 'function') {
                db = global.firebase.firestore();
            }
            if (!followService && global.LimudFollow) {
                followService = global.LimudFollow.createFollowService(db);
            }
            return followService;
        }

        function setDb(nextDb) {
            db = nextDb || null;
            followService = global.LimudFollow ? global.LimudFollow.createFollowService(db) : null;
        }

        function renderAvatarHtml(user) {
            const name = (user && user.displayName) || 'Uživatel';
            const initial = name.charAt(0).toUpperCase();
            if (user && user.photoURL) {
                return `<img src="${escapeHtml(user.photoURL)}" alt="${escapeHtml(name)}" referrerpolicy="no-referrer">`;
            }
            return escapeHtml(initial);
        }

        function renderBadgesHtml(badges) {
            const norm = normalizeBadges(badges);
            if (!norm.length) return '';
            return `<div class="pub-badges">${
                norm.map(k => {
                    const meta = BADGE_META[k];
                    const label = meta ? meta.label : k;
                    return `<span class="pub-badge pub-badge-${escapeHtml(k)}">${escapeHtml(label)}</span>`;
                }).join('')
            }</div>`;
        }

        function isCurrentUsersProfile(profile) {
            const me = getCurrentUser ? getCurrentUser() : null;
            return !!(me && me.uid && profile && profile.uid === me.uid);
        }

        function getProfileItems(profile, tab) {
            const isMe = isCurrentUsersProfile(profile);
            const profileSets = Array.isArray(profile.sets) ? profile.sets : [];
            const profileTextbooks = Array.isArray(profile.textbooks) ? profile.textbooks : [];
            const profileFolders = Array.isArray(profile.folders) ? profile.folders : [];

            if (tab === 'textbooks') {
                if (isMe && typeof getAllTextbooks === 'function') return getAllTextbooks();
                return profileTextbooks;
            }
            if (tab === 'folders') {
                if (isMe && typeof getAllFolders === 'function') return getAllFolders();
                return profileFolders;
            }
            if (isMe && typeof getAllSets === 'function') return getAllSets();
            return profileSets;
        }

        function renderFollowButton() {
            const btn = document.getElementById('pub-btn-follow');
            if (!btn || !activeProfile) return;

            const me = getCurrentUser ? getCurrentUser() : null;
            const service = ensureFollowService();
            const isPlaceholderProfile = String(activeProfile.uid || '').startsWith('shared:');
            if (!me || !service || followStatus === 'self' || isCurrentUsersProfile(activeProfile) || isPlaceholderProfile) {
                btn.classList.add('hidden');
                return;
            }
            btn.classList.remove('hidden');
            btn.dataset.status = followStatus;
            btn.classList.toggle('is-following', followStatus === 'following' || followStatus === 'requested');

            if (followStatus === 'following') btn.textContent = 'Sleduji ✓';
            else if (followStatus === 'requested') btn.textContent = 'Žádost odeslána';
            else btn.textContent = 'Sledovat';
        }

        function renderContentList() {
            const container = document.getElementById('pub-tab-content');
            if (!container || !activeProfile) return;

            const items = getProfileItems(activeProfile, activeTab);
            const allProfileSets = getProfileItems(activeProfile, 'sets');
            container.innerHTML = '';

            if (!items.length) {
                container.innerHTML = '<div class="empty-state centered">Zatím tu nic není.</div>';
                return;
            }

            items.forEach(item => {
                const card = document.createElement('div');
                card.className = 'set-card';

                if (activeTab === 'textbooks') {
                    const count = allProfileSets.filter(s => String(s.textbookId || '') === String(item.id)).length;
                    card.innerHTML = `
                        <div class="set-card-left">
                            <div class="textbook-icon-box">${SVG_ICONS.textbook}</div>
                            <div class="set-card-info">
                                <h3>${escapeHtml(item.title)}</h3>
                                <div class="set-card-meta"><span>${count} sad</span></div>
                            </div>
                        </div>
                        ${SVG_ICONS.chevron}
                    `;
                    card.addEventListener('click', () => onOpenTextbook?.(item.id, activeProfile));
                } else if (activeTab === 'folders') {
                    const count = allProfileSets.filter(
                        s => Array.isArray(s.folderIds) && s.folderIds.map(String).includes(String(item.id))
                    ).length;
                    card.innerHTML = `
                        <div class="set-card-left">
                            <div class="folder-icon-box">${SVG_ICONS.folder}</div>
                            <div class="set-card-info">
                                <h3>${escapeHtml(item.name)}</h3>
                                <div class="set-card-meta"><span>${count} sad</span></div>
                            </div>
                        </div>
                        ${SVG_ICONS.chevron}
                    `;
                    card.addEventListener('click', () => onOpenFolder?.(item.id, activeProfile));
                } else {
                    const cardsCount = Array.isArray(item.cards) ? item.cards.length : 0;
                    card.innerHTML = `
                        <div class="set-card-left">
                            <div class="set-icon-box">${SVG_ICONS.set}</div>
                            <div class="set-card-info">
                                <h3>${escapeHtml(item.title)}</h3>
                                <div class="set-card-meta"><span>${cardsCount} slovíček</span></div>
                            </div>
                        </div>
                        ${SVG_ICONS.chevron}
                    `;
                    card.addEventListener('click', () => onOpenSet?.(item, activeProfile));
                }

                container.appendChild(card);
            });
        }

        function renderHeader() {
            // po překreslení hlavičky může učitelský modul přidat své tlačítko
            const shown = activeProfile;
            setTimeout(() => document.dispatchEvent(new CustomEvent('limud:profile', { detail: shown })), 0);
            if (!activeProfile) return;
            const setsCount = getProfileItems(activeProfile, 'sets').length;

            const avatarEl = document.getElementById('pub-avatar');
            const nameEl = document.getElementById('pub-name');
            const badgesEl = document.getElementById('pub-badges-wrap');
            const setsCountEl = document.getElementById('pub-count-sets');
            const followersEl = document.getElementById('pub-count-followers');
            const followingEl = document.getElementById('pub-count-following');

            if (avatarEl) avatarEl.innerHTML = renderAvatarHtml(activeProfile);
            if (nameEl) nameEl.textContent = activeProfile.displayName || 'Uživatel';
            if (badgesEl) badgesEl.innerHTML = renderBadgesHtml(activeProfile.badges);

            const scoreEl = document.getElementById('pub-score');
            if (scoreEl) {
                const score = Number(activeProfile.score) || 0;
                scoreEl.classList.toggle('hidden', score <= 0);
                scoreEl.innerHTML = `<svg class="icon" viewBox="0 0 24 24"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg><span>${score.toLocaleString('cs-CZ')} bodů</span>`;
            }

            if (setsCountEl) setsCountEl.textContent = String(setsCount);
            if (followersEl) followersEl.textContent = String(counts.followersCount);
            if (followingEl) followingEl.textContent = String(counts.followingCount);

            const reqBtn = document.getElementById('pub-btn-requests');
            if (reqBtn) {
                const isMe = isCurrentUsersProfile(activeProfile);
                reqBtn.classList.toggle('hidden', !(isMe && counts.pendingCount > 0));
                reqBtn.textContent = `Žádosti (${counts.pendingCount})`;
            }

            renderFollowButton();
            renderContentList();
        }

        async function hydrateProfileFromFirestoreIfNeeded(profile) {
            if (!db || !profile || !profile.uid || isCurrentUsersProfile(profile)) return profile;

            try {
                const snap = await db.collection('users').doc(profile.uid).get();
                if (!snap.exists) return profile;
                const data = snap.data() || {};
                return {
                    ...profile,
                    displayName: data.displayName || profile.displayName || 'Uživatel',
                    email: data.email || profile.email || '',
                    photoURL: typeof data.photoURL === 'string' ? data.photoURL : (profile.photoURL || ''),
                    badges: normalizeBadges(data.badges || profile.badges || []),
                    score: Number(data.testScore) || 0,
                    sets: Array.isArray(data.sets) ? data.sets : (profile.sets || []),
                    textbooks: Array.isArray(data.textbooks) ? data.textbooks : (profile.textbooks || []),
                    folders: Array.isArray(data.folders) ? data.folders : (profile.folders || [])
                };
            } catch (err) {
                console.error('Chyba dočítání veřejného profilu:', err);
                return profile;
            }
        }

        async function openProfile(profileData, preferredTab = 'textbooks') {
            activeProfile = {
                ...profileData,
                sets: Array.isArray(profileData.sets) ? profileData.sets : [],
                textbooks: Array.isArray(profileData.textbooks) ? profileData.textbooks : [],
                folders: Array.isArray(profileData.folders) ? profileData.folders : [],
                badges: normalizeBadges(profileData.badges)
            };
            activeTab = preferredTab;
            followStatus = isCurrentUsersProfile(activeProfile) ? 'self' : 'none';
            counts = { followersCount: 0, followingCount: 0, pendingCount: 0 };

            document.querySelectorAll('#view-public-user .pub-tab').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.pubTab === activeTab);
            });

            renderHeader();
            if (viewEl) {
                viewEl.classList.remove('hidden');
                viewEl.classList.add('active');
            }

            activeProfile = await hydrateProfileFromFirestoreIfNeeded(activeProfile);
            renderHeader();

            const me = getCurrentUser ? getCurrentUser() : null;
            const service = ensureFollowService();
            if (!service || !activeProfile.uid) return;

            const isMe = isCurrentUsersProfile(activeProfile);
            const [stateRes, countsRes] = await Promise.allSettled([
                isMe || !me
                    ? Promise.resolve({ status: isMe ? 'self' : 'none' })
                    : service.getFollowState(me.uid, activeProfile.uid),
                service.getRelationCounts(activeProfile.uid, isMe)
            ]);
            if (stateRes.status === 'fulfilled') followStatus = stateRes.value.status;
            else console.error('Chyba načítání stavu sledování:', stateRes.reason);
            if (countsRes.status === 'fulfilled') counts = countsRes.value;
            else console.error('Chyba načítání počtů:', countsRes.reason);
            renderHeader();
        }

        async function resolveAndOpenUser(uid, fallbackName, fallbackPhoto) {
            listModalEl?.classList.add('hidden');
            const me = getCurrentUser ? getCurrentUser() : null;

            if (me && uid === me.uid) {
                onOpenUserProfile?.({
                    uid: me.uid,
                    displayName: me.displayName || fallbackName || 'Já',
                    email: me.email || '',
                    photoURL: me.photoURL || fallbackPhoto || '',
                    sets: typeof getAllSets === 'function' ? getAllSets() : [],
                    textbooks: typeof getAllTextbooks === 'function' ? getAllTextbooks() : [],
                    folders: typeof getAllFolders === 'function' ? getAllFolders() : []
                });
                return;
            }

            const cached = (typeof getCachedUsers === 'function' ? getCachedUsers() : [])
                .find(u => String(u.uid) === String(uid));
            if (cached) {
                onOpenUserProfile?.(cached);
                return;
            }

            if (db && uid) {
                try {
                    const snap = await db.collection('users').doc(uid).get();
                    if (snap.exists) {
                        const data = snap.data() || {};
                        onOpenUserProfile?.({
                            uid: snap.id,
                            displayName: data.displayName || fallbackName || 'Uživatel',
                            email: data.email || '',
                            photoURL: data.photoURL || fallbackPhoto || '',
                            badges: normalizeBadges(data.badges || []),
                            sets: Array.isArray(data.sets) ? data.sets : [],
                            textbooks: Array.isArray(data.textbooks) ? data.textbooks : [],
                            folders: Array.isArray(data.folders) ? data.folders : []
                        });
                        return;
                    }
                } catch (err) {
                    console.error('Chyba otevření uživatele ze seznamu:', err);
                }
            }

            onToast?.('Profil uživatele se nepodařilo načíst.');
        }

        // Ve sledujících / sleduji / žádostech jsou uložené kopie jména a fotky z doby sledování.
        // Před vykreslením je přepíšeme aktuálními údaji z profilu uživatele.
        async function refreshRowIdentities(rows, isRequests) {
            if (!db || !rows.length) return;
            await Promise.all(rows.map(async row => {
                const uid = isRequests ? row.fromUid : row.uid;
                if (!uid) return;
                try {
                    const snap = await db.collection('users').doc(uid).get();
                    if (!snap.exists) return;
                    const data = snap.data() || {};
                    if (data.displayName) {
                        if (isRequests) row.fromName = data.displayName;
                        else row.displayName = data.displayName;
                    }
                    if (typeof data.photoURL === 'string') {
                        if (isRequests) row.fromPhotoURL = data.photoURL;
                        else row.photoURL = data.photoURL;
                    }
                } catch (err) {
                    console.error('Chyba dočtení uživatele ze seznamu:', err);
                }
            }));
        }

        async function openRelationModal(kind) {
            if (!activeProfile || !listModalEl || !listModalBodyEl) return;
            listModalBodyEl.innerHTML = '<div class="empty-state">Načítám…</div>';
            listModalEl.classList.remove('hidden');

            const me = getCurrentUser ? getCurrentUser() : null;
            const isOwnRequests = kind === 'requests';
            if (listModalTitleEl) {
                listModalTitleEl.textContent = isOwnRequests
                    ? 'Žádosti o sledování'
                    : (kind === 'following' ? 'Sleduji' : 'Sledující');
            }

            const service = ensureFollowService();
            if (!service) {
                listModalBodyEl.innerHTML = '<div class="empty-state">Sledování není dostupné.</div>';
                return;
            }

            try {
                const rows = isOwnRequests
                    ? await service.listIncomingRequests(activeProfile.uid)
                    : await service.listRelations(activeProfile.uid, kind);

                if (!rows.length) {
                    listModalBodyEl.innerHTML = '<div class="empty-state">Zatím tu nikdo není.</div>';
                    return;
                }

                await refreshRowIdentities(rows, isOwnRequests);

                listModalBodyEl.innerHTML = '';
                rows.forEach(row => {
                    const uid = isOwnRequests ? row.fromUid : row.uid;
                    const name = isOwnRequests ? row.fromName : row.displayName;
                    const photoURL = isOwnRequests ? row.fromPhotoURL : row.photoURL;

                    const el = document.createElement('div');
                    el.className = 'follow-row';
                    el.innerHTML = `
                        <button type="button" class="follow-row-user">
                            <span class="follow-row-avatar">${renderAvatarHtml({ displayName: name, photoURL })}</span>
                            <span>${escapeHtml(name || 'Uživatel')}</span>
                        </button>
                        <div class="follow-row-actions"></div>
                    `;

                    el.querySelector('.follow-row-user').addEventListener('click', () => {
                        resolveAndOpenUser(uid, name, photoURL);
                    });

                    const actionsEl = el.querySelector('.follow-row-actions');
                    if (isOwnRequests && me?.uid === activeProfile.uid) {
                        const approveBtn = document.createElement('button');
                        approveBtn.type = 'button';
                        approveBtn.className = 'btn-primary btn-sm';
                        approveBtn.textContent = 'Schválit';
                        approveBtn.addEventListener('click', async () => {
                            try {
                                await service.approveFollowRequest(me, row);
                                onToast?.('Žádost schválena.');
                                await openProfile(activeProfile, activeTab);
                                await openRelationModal('requests');
                            } catch (err) {
                                console.error('Chyba schválení žádosti:', err);
                                onToast?.('Žádost se nepodařilo schválit.');
                            }
                        });

                        const declineBtn = document.createElement('button');
                        declineBtn.type = 'button';
                        declineBtn.className = 'btn-secondary btn-sm';
                        declineBtn.textContent = 'Odmítnout';
                        declineBtn.addEventListener('click', async () => {
                            try {
                                await service.declineFollowRequest(me.uid, uid);
                                onToast?.('Žádost odmítnuta.');
                                await openProfile(activeProfile, activeTab);
                                await openRelationModal('requests');
                            } catch (err) {
                                console.error('Chyba odmítnutí žádosti:', err);
                                onToast?.('Žádost se nepodařilo odmítnout.');
                            }
                        });

                        actionsEl.append(approveBtn, declineBtn);
                    }

                    listModalBodyEl.appendChild(el);
                });
            } catch (err) {
                console.error('Chyba seznamu sledování:', err);
                listModalBodyEl.innerHTML = '<div class="empty-state">Nepodařilo se načíst seznam.</div>';
            }
        }

        document.getElementById('pub-btn-close')?.addEventListener('click', () => {
            viewEl?.classList.add('hidden');
            viewEl?.classList.remove('active');
            onClose?.();
        });

        document.getElementById('pub-btn-follow')?.addEventListener('click', async () => {
            const me = getCurrentUser ? getCurrentUser() : null;
            if (!me) {
                onToast?.('Pro sledování se musíš přihlásit.');
                return;
            }
            const service = ensureFollowService();
            if (!activeProfile || !service || me.uid === activeProfile.uid) return;

            try {
                if (followStatus === 'none') {
                    await service.sendFollowRequest(me, activeProfile.uid);
                    followStatus = 'requested';
                    onToast?.('Žádost o sledování odeslána.');
                } else if (followStatus === 'requested') {
                    await service.cancelFollowRequest(me.uid, activeProfile.uid);
                    followStatus = 'none';
                    onToast?.('Žádost zrušena.');
                } else if (followStatus === 'following') {
                    await service.unfollowUser(me.uid, activeProfile.uid);
                    followStatus = 'none';
                    counts.followersCount = Math.max(0, counts.followersCount - 1);
                    onToast?.('Přestal jsi uživatele sledovat.');
                }
                renderHeader();
            } catch (err) {
                console.error('Chyba akce sledování:', err);
                if (err && err.code === 'permission-denied') {
                    onToast?.('Firestore pravidla tuto akci zamítla (permission-denied). Viz firestore.rules.');
                } else {
                    onToast?.('Akci se nepodařilo dokončit.');
                }
            }
        });

        document.getElementById('pub-stat-followers')?.addEventListener('click', () => openRelationModal('followers'));
        document.getElementById('pub-stat-following')?.addEventListener('click', () => openRelationModal('following'));
        document.getElementById('pub-btn-requests')?.addEventListener('click', () => openRelationModal('requests'));
        document.getElementById('btn-close-follow-list')?.addEventListener('click', () => listModalEl?.classList.add('hidden'));

        document.querySelectorAll('#view-public-user .pub-tab').forEach(btn => {
            btn.addEventListener('click', () => {
                activeTab = btn.dataset.pubTab || 'textbooks';
                document.querySelectorAll('#view-public-user .pub-tab').forEach(b => b.classList.toggle('active', b === btn));
                renderContentList();
            });
        });

        return { openProfile, openRelationModal, setDb };
    }

    global.LimudPublicProfile = { createPublicProfileController };
})(window);