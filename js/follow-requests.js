(function (global) {
    const BADGE_META = {
        student: { key: 'student', label: 'Student' },
        teacher: { key: 'teacher', label: 'Učitel' },
        developer: { key: 'developer', label: 'Vývojář' }
    };

    function getBadgeMetaList() {
        return Object.values(BADGE_META);
    }

    // Každý má právě jeden štítek; bez role je to Student.
    function normalizeBadges(badges) {
        const list = Array.isArray(badges) ? badges.map(b => String(b || '').trim().toLowerCase()) : [];
        return [['developer', 'teacher'].find(role => list.includes(role)) || 'student'];
    }

    function createFollowService(db) {
        function ensureReady() {
            if (!db) throw new Error('Firestore není inicializován.');
        }

        async function getFollowState(currentUid, targetUid) {
            if (!db || !currentUid || !targetUid || currentUid === targetUid) {
                return { status: 'self' };
            }
            const [followingDoc, requestDoc] = await Promise.all([
                db.collection('users').doc(currentUid).collection('following').doc(targetUid).get(),
                db.collection('followRequests').doc(targetUid).collection('incoming').doc(currentUid).get()
            ]);

            if (followingDoc.exists) return { status: 'following' };
            if (requestDoc.exists && requestDoc.data()?.status === 'pending') {
                return { status: 'requested' };
            }
            return { status: 'none' };
        }

        async function sendFollowRequest(currentUser, targetUid) {
            ensureReady();
            if (!currentUser || !targetUid || currentUser.uid === targetUid) return;

            await db.collection('followRequests')
                .doc(targetUid)
                .collection('incoming')
                .doc(currentUser.uid)
                .set({
                    fromUid: currentUser.uid,
                    fromName: currentUser.displayName || currentUser.email || 'Uživatel',
                    fromPhotoURL: currentUser.photoURL || '',
                    status: 'pending',
                    createdAt: Date.now()
                });
        }

        async function cancelFollowRequest(currentUid, targetUid) {
            ensureReady();
            if (!currentUid || !targetUid) return;
            await db.collection('followRequests')
                .doc(targetUid)
                .collection('incoming')
                .doc(currentUid)
                .delete();
        }

        async function approveFollowRequest(currentUser, requester) {
            ensureReady();
            if (!currentUser || !requester?.fromUid) return;

            const myUid = currentUser.uid;
            const theirUid = requester.fromUid;
            const now = Date.now();
            const batch = db.batch();

            batch.set(
                db.collection('users').doc(myUid).collection('followers').doc(theirUid),
                {
                    uid: theirUid,
                    displayName: requester.fromName || 'Uživatel',
                    photoURL: requester.fromPhotoURL || '',
                    since: now
                }
            );

            batch.set(
                db.collection('users').doc(theirUid).collection('following').doc(myUid),
                {
                    uid: myUid,
                    displayName: currentUser.displayName || currentUser.email || 'Uživatel',
                    photoURL: currentUser.photoURL || '',
                    since: now
                }
            );

            batch.delete(
                db.collection('followRequests').doc(myUid).collection('incoming').doc(theirUid)
            );

            await batch.commit();
        }

        async function declineFollowRequest(currentUid, requesterUid) {
            ensureReady();
            if (!currentUid || !requesterUid) return;
            await db.collection('followRequests')
                .doc(currentUid)
                .collection('incoming')
                .doc(requesterUid)
                .delete();
        }

        async function unfollowUser(currentUid, targetUid) {
            ensureReady();
            if (!currentUid || !targetUid) return;
            const batch = db.batch();
            batch.delete(db.collection('users').doc(currentUid).collection('following').doc(targetUid));
            batch.delete(db.collection('users').doc(targetUid).collection('followers').doc(currentUid));
            await batch.commit();
        }

        async function listIncomingRequests(uid) {
            if (!db || !uid) return [];
            const snap = await db.collection('followRequests')
                .doc(uid)
                .collection('incoming')
                .where('status', '==', 'pending')
                .get();
            return snap.docs
                .map(d => ({ id: d.id, ...d.data() }))
                .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        }

        async function listRelations(uid, kind) {
            if (!db || !uid) return [];
            const col = kind === 'following' ? 'following' : 'followers';
            const snap = await db.collection('users').doc(uid).collection(col).get();
            return snap.docs.map(d => ({ uid: d.id, ...d.data() }));
        }

        // Čekající žádosti smí číst jen jejich příjemce, proto je u cizího profilu nenačítáme.
        async function getRelationCounts(uid, includePending = false) {
            if (!db || !uid) return { followersCount: 0, followingCount: 0, pendingCount: 0 };
            const safe = (promise) => promise.catch(err => {
                console.error('Chyba načítání počtů sledování:', err);
                return [];
            });
            const [followers, following, pending] = await Promise.all([
                safe(listRelations(uid, 'followers')),
                safe(listRelations(uid, 'following')),
                includePending ? safe(listIncomingRequests(uid)) : Promise.resolve([])
            ]);
            return {
                followersCount: followers.length,
                followingCount: following.length,
                pendingCount: pending.length
            };
        }

        // Živý odběr nových žádostí (oznámení)
        function subscribeIncomingRequests(uid, onChange, onError) {
            if (!db || !uid) return () => {};
            return db.collection('followRequests')
                .doc(uid)
                .collection('incoming')
                .where('status', '==', 'pending')
                .onSnapshot(snap => {
                    const rows = snap.docs
                        .map(d => ({ id: d.id, ...d.data() }))
                        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                    onChange(rows);
                }, err => {
                    if (onError) onError(err);
                });
        }

        return {
            subscribeIncomingRequests,
            getFollowState,
            sendFollowRequest,
            cancelFollowRequest,
            approveFollowRequest,
            declineFollowRequest,
            unfollowUser,
            listIncomingRequests,
            listRelations,
            getRelationCounts
        };
    }

    global.LimudFollow = {
        BADGE_META,
        getBadgeMetaList,
        normalizeBadges,
        createFollowService
    };
})(window);