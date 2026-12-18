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
            db,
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

        const followService = global.LimudFollow.createFollowService(db);
        const normalizeBadges = global.LimudFollow.normalizeBadges;
        const BADGE_META = global.LimudFollow.BADGE_META;

        let activeProfile = null;
        let activeTab = 'textbooks';
        let followStatus = 'none';
        let counts = { followersCount: 0, followingCount: 0, pendingCount: 0 };

        const viewEl = document.getElementById('view-public-user');
        const listModalEl = document.getElementById('follow-list-modal');
        const listModalTitleEl = document.getElementById('follow-list-modal-title');
        const listModalBodyEl = document.getElementById('follow-list-modal-body');

        function renderAvatarHtml(user) {
            const name = user.displayName || 'Uživatel';
            const initial = name.charAt(0).toUpperCase();
            if (user.photoURL) {
                return `<img src="${escapeHtml(user.photoURL)}" alt="${escapeHtml(name)}">`;
            }
            return escapeHtml(initial);
        }

        function renderBadgesHtml(badges) {
            const norm = normalizeBadges(badges);
            if (!norm.length) return '';
            return `<div class="pub-badges">${
                norm.map(k => `<span class="pub-badge">${escapeHtml(BADGE_META[k].label)}</span>`).join('')
            }</div>`;
        }

        function getProfileItems(profile, tab) {
            const sets = Array.isArray(profile.sets) ? profile.sets : [];
            const textbooks = Array.isArray(profile.textbooks) ? profile.textbooks : [];
            const folders = Array.isArray(profile.folders) ? profile.folders : [];

            if (tab === 'textbooks') {
                if (textbooks.length > 0) return textbooks;
                if (profile.uid === getCurrentUser()?.uid) return getAllTextbooks();
                return [];
            }
            if (tab === 'folders') {
                if (folders.length > 0) return folders;
                if (profile.uid === getCurrentUser()?.uid) return getAllFolders();
                return [];
            }
            return sets;
        }

        function renderFollowButton() {
            const btn = document.getElementById('pub-btn-follow');
            if (!btn || !activeProfile) return;

            const me = getCurrentUser();
            if (!me || followStatus === 'self') {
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
            container.innerHTML = '';

            if (!items.length) {
                container.innerHTML = '<div class="empty-state centered">Zatím tu nic není.</div>';
                return;
            }

            items.forEach(item => {
                const card = document.createElement('div');
                card.className = 'set-card';

                if (activeTab === 'textbooks') {
                    const count = (activeProfile.sets || []).filter(s => s.textbookId === item.id).length;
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
                    const count = (activeProfile.sets || []).filter(s => Array.isArray(s.folderIds) && s.folderIds.includes(item.id)).length;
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
            const setsCount = (activeProfile.sets || []).length;

            document.getElementById('pub-avatar').innerHTML = renderAvatarHtml(activeProfile);
            document.getElementById('pub-name').textContent = activeProfile.displayName || 'Uživatel';
            document.getElementById('pub-badges-wrap').innerHTML = renderBadgesHtml(activeProfile.badges);

            document.getElementById('pub-count-sets').textContent = String(setsCount);
            document.getElementById('pub-count-followers').textContent = String(counts.followersCount);
            document.getElementById('pub-count-following').textContent = String(counts.followingCount);

            const reqBtn = document.getElementById('pub-btn-requests');
            const me = getCurrentUser();
            if (reqBtn) {
                const isMe = !!(me && activeProfile.uid === me.uid);
                reqBtn.classList.toggle('hidden', !isMe);
                reqBtn.textContent = `Žádosti (${counts.pendingCount})`;
            }

            renderFollowButton();
            renderContentList();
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

            document.querySelectorAll('#view-public-user .pub-tab').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.pubTab === activeTab);
            });

            renderHeader();
            viewEl?.classList.remove('hidden');

            const me = getCurrentUser();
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

        async function openRelationModal(kind) {
            if (!activeProfile || !listModalEl) return;
            listModalBodyEl.innerHTML = '<div class="empty-state">Načítám…</div>';
            listModalEl.classList.remove('hidden');

            const me = getCurrentUser();
            const isOwnRequests = kind === 'requests';
            listModalTitleEl.textContent = isOwnRequests
                ? 'Žádosti o sledování'
                : (kind === 'following' ? 'Sleduji' : 'Sledující');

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
                        listModalEl.classList.add('hidden');
                        const cached = (getCachedUsers?.() || []).find(u => u.uid === uid);
                        if (cached) {
                            onOpenUserProfile?.(cached);
                        } else if (me && uid === me.uid) {
                            onOpenUserProfile?.({
                                uid: me.uid,
                                displayName: me.displayName || 'Já',
                                photoURL: me.photoURL || '',
                                sets: getAllSets(),
                                textbooks: getAllTextbooks(),
                                folders: getAllFolders()
                            });
                        }
                    });

                    const actionsEl = el.querySelector('.follow-row-actions');
                    if (isOwnRequests && me?.uid === activeProfile.uid) {
                        const approveBtn = document.createElement('button');
                        approveBtn.type = 'button';
                        approveBtn.className = 'btn-primary btn-sm';
                        approveBtn.textContent = 'Schválit';
                        approveBtn.addEventListener('click', async () => {
                            await followService.approveFollowRequest(me, row);
                            onToast?.('Žádost schválena.');
                            await openProfile(activeProfile, activeTab);
                            openRelationModal('requests');
                        });

                        const declineBtn = document.createElement('button');
                        declineBtn.type = 'button';
                        declineBtn.className = 'btn-secondary btn-sm';
                        declineBtn.textContent = 'Odmítnout';
                        declineBtn.addEventListener('click', async () => {
                            await followService.declineFollowRequest(me.uid, uid);
                            onToast?.('Žádost odmítnuta.');
                            await openProfile(activeProfile, activeTab);
                            openRelationModal('requests');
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
            onClose?.();
        });

        document.getElementById('pub-btn-follow')?.addEventListener('click', async () => {
            const me = getCurrentUser();
            if (!me) {
                onToast?.('Pro sledování se musíš přihlásit.');
                return;
            }
            if (!activeProfile || me.uid === activeProfile.uid) return;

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

        return { openProfile, openRelationModal };
    }

    global.LimudPublicProfile = { createPublicProfileController };
})(window);
