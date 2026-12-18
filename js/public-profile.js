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
                developer: { key: 'developer', label: 'Developer' }
            };

        let activeProfile = null;
        let activeTab = 'textbooks';
        let followStatus = 'none';
        let counts = { followersCount: 0, followingCount: 0, pendingCount: 0 };

        const viewEl = document.getElementById('view-public-user');
        const listModalEl = document.getElementById('follow-list-modal');
        const listModalTitleEl = document.getElementById('follow-list-modal-title');
        const listModalBodyEl = document.getElementById('follow-list-modal-body');

        function setDb(nextDb) {
            db = nextDb || null;
            followService = global.LimudFollow ? global.LimudFollow.createFollowService(db) : null;
        }

        function renderAvatarHtml(user) {
            const name = (user && user.displayName) || 'Uživatel';
            const initial = name.charAt(0).toUpperCase();
            if (user && user.photoURL) {
                return `<img src="${escapeHtml(user.photoURL)}" alt="${escapeHtml(name)}">`;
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
                    return `<span class="pub-badge">${escapeHtml(label)}</span>`;
                }).join('')
            }</div>`;
        }

        function getProfileItems(profile, tab) {
            const sets = Array.isArray(profile.sets) ? profile.sets : [];
            const textbooks = Array.isArray(profile.textbooks) ? profile.textbooks : [];
            const folders = Array.isArray(profile.folders) ? profile.folders : [];
            const isMe = !!(getCurrentUser && getCurrentUser()?.uid && profile.uid === getCurrentUser().uid);

            if (tab === 'textbooks') {
                if (textbooks.length > 0) return textbooks;
                if (isMe && typeof getAllTextbooks === 'function') return getAllTextbooks();
                return [];
            }
            if (tab === 'folders') {
                if (folders.length > 0) return folders;
                if (isMe && typeof getAllFolders === 'function') return getAllFolders();
                return [];
            }
            if (sets.length > 0) return sets;
            if (isMe && typeof getAllSets === 'function') return getAllSets();
            return [];
        }

        function renderFollowButton() {
            const btn = document.getElementById('pub-btn-follow');
            if (!btn || !activeProfile) return;

            const me = getCurrentUser ? getCurrentUser() : null;
            if (!me || !followService || followStatus === 'self') {
                btn.classList.add('hidden');
                return;
            }
            btn.classList.remove('hidden');
            btn.dataset.status = followStatus;

            if (followStatus === 'following') btn.textContent = 'Sleduji';
            else if (followStatus === 'requested') btn.textContent = 'Žádost odeslána';
            else btn.textContent = 'Sledovat';
        }

        function renderContentList() {
            const container = document.getElementById('pub-tab-content');
            if (!container || !activeProfile) return;

            const items = getProfileItems(activeProfile, activeTab);
            const allProfileSets = Array.isArray(activeProfile.sets) ? activeProfile.sets : [];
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
                            <div class="textbook-icon-box">📘</div>
                            <div class="set-card-info">
                                <h3>${escapeHtml(item.title)}</h3>
                                <div class="set-card-meta"><span>${count} sad</span></div>
                            </div>
                        </div>
                        <span>›</span>
                    `;
                    card.addEventListener('click', () => onOpenTextbook?.(item.id, activeProfile));
                } else if (activeTab === 'folders') {
                    const count = allProfileSets.filter(
                        s => Array.isArray(s.folderIds) && s.folderIds.map(String).includes(String(item.id))
                    ).length;
                    card.innerHTML = `
                        <div class="set-card-left">
                            <div class="folder-icon-box">📁</div>
                            <div class="set-card-info">
                                <h3>${escapeHtml(item.name)}</h3>
                                <div class="set-card-meta"><span>${count} sad</span></div>
                            </div>
                        </div>
                        <span>›</span>
                    `;
                    card.addEventListener('click', () => onOpenFolder?.(item.id, activeProfile));
                } else {
                    const cardsCount = Array.isArray(item.cards) ? item.cards.length : 0;
                    card.innerHTML = `
                        <div class="set-card-left">
                            <div class="set-icon-box">🃏</div>
                            <div class="set-card-info">
                                <h3>${escapeHtml(item.title)}</h3>
                                <div class="set-card-meta"><span>${cardsCount} slovíček</span></div>
                            </div>
                        </div>
                        <span>›</span>
                    `;
                    card.addEventListener('click', () => onOpenSet?.(item, activeProfile));
                }

                container.appendChild(card);
            });
        }

        function renderHeader() {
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

            if (setsCountEl) setsCountEl.textContent = String(setsCount);
            if (followersEl) followersEl.textContent = String(counts.followersCount);
            if (followingEl) followingEl.textContent = String(counts.followingCount);

            const reqBtn = document.getElementById('pub-btn-requests');
            const me = getCurrentUser ? getCurrentUser() : null;
            if (reqBtn) {
                const isMe = !!(me && activeProfile.uid === me.uid);
                reqBtn.classList.toggle('hidden', !isMe);
                reqBtn.textContent = `Žádosti (${counts.pendingCount})`;
            }

            renderFollowButton();
            renderContentList();
        }

        async function hydrateProfileFromFirestoreIfNeeded(profile) {
            if (!db || !profile || !profile.uid) return profile;
            const hasAnyContent =
                (Array.isArray(profile.sets) && profile.sets.length > 0) ||
                (Array.isArray(profile.textbooks) && profile.textbooks.length > 0) ||
                (Array.isArray(profile.folders) && profile.folders.length > 0);
            if (hasAnyContent) return profile;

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
            followStatus = 'none';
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
            if (!followService || !activeProfile.uid) return;

            try {
                const [state, relCounts] = await Promise.all([
                    followService.getFollowState(me?.uid, activeProfile.uid),
                    followService.getRelationCounts(activeProfile.uid)
                ]);
                followStatus = state.status;
                counts = relCounts;
                renderHeader();
            } catch (err) {
                console.error('Chyba načítání stavu sledování:', err);
            }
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

            if (!followService) {
                listModalBodyEl.innerHTML = '<div class="empty-state">Sledování není dostupné.</div>';
                return;
            }

            try {
                const rows = isOwnRequests
                    ? await followService.listIncomingRequests(activeProfile.uid)
                    : await followService.listRelations(activeProfile.uid, kind);

                if (!rows.length) {
                    listModalBodyEl.innerHTML = '<div class="empty-state">Zatím tu nikdo není.</div>';
                    return;
                }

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
                                await followService.approveFollowRequest(me, row);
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
                                await followService.declineFollowRequest(me.uid, uid);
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
            if (!activeProfile || !followService || me.uid === activeProfile.uid) return;

            try {
                if (followStatus === 'none') {
                    await followService.sendFollowRequest(me, activeProfile.uid);
                    followStatus = 'requested';
                    onToast?.('Žádost o sledování odeslána.');
                } else if (followStatus === 'requested') {
                    await followService.cancelFollowRequest(me.uid, activeProfile.uid);
                    followStatus = 'none';
                    onToast?.('Žádost zrušena.');
                } else if (followStatus === 'following') {
                    await followService.unfollowUser(me.uid, activeProfile.uid);
                    followStatus = 'none';
                    counts.followersCount = Math.max(0, counts.followersCount - 1);
                    onToast?.('Přestal jsi uživatele sledovat.');
                }
                renderHeader();
            } catch (err) {
                console.error('Chyba akce sledování:', err);
                onToast?.('Akci se nepodařilo dokončit.');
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
