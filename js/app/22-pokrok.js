// === POKROK ZVLÁŠŤ: users/{uid}/progress/{setId} ===
// 1. část přesunu: u mých sad se pokrok jen KOPÍRUJE (dál zůstává i u slovíček).
// U sdílených sad a sad z kurzu je toto jediné místo, kde se můj pokrok ukládá.
(() => {
    let uid = '';
    let ready = false;        // dokud nevím, co je v cloudu, nic nezapisuji
    let loading = null;
    let cache = new Map();    // setId -> { cards: { cardId: pokrok } }
    let ownTimer = null;
    let externalTimer = null;
    let status = '';

    const collection = id => db.collection('users').doc(id).collection('progress');
    const isOwnSet = id => allSets.some(s => s.id === id);

    // stejná data = stejný text, bez ohledu na pořadí klíčů
    const stable = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]]))
        : x);

    function progressOf(set) {
        const cards = {};
        (set.cards || []).forEach(c => {
            cards[c.id] = {
                starred: !!c.starred,
                leitnerBox: Number(c.leitnerBox) || 1,
                lastReviewed: Number(c.lastReviewed) || 0,
                srs: c.srs ? { ...c.srs } : null,
                ...(c.scoredDay ? { scoredDay: c.scoredDay } : {})
            };
        });
        return { cards };
    }

    function showStatus(text) {
        if (text !== undefined) status = text;
        const anchor = document.getElementById('backup-size-info');
        if (!anchor) return;
        let line = document.getElementById('progress-status');
        if (!line) {
            line = document.createElement('div');
            line.id = 'progress-status';
            line.style.cssText = 'font-size: 0.8rem; opacity: 0.75; margin-top: 6px;';
            anchor.after(line);
        }
        line.textContent = status;
    }

    function fail(err) {
        console.error('Ukládání pokroku selhalo:', err);
        showStatus('Pokrok se na nové místo NEULOŽIL. Zkontroluj pravidla Firestore.');
    }

    function load() {
        if (!currentUser || !db) return Promise.resolve();
        if (uid !== currentUser.uid) {
            uid = currentUser.uid;
            ready = false;
            loading = null;
            cache = new Map();
        }
        const forUid = uid;
        loading ||= collection(forUid).get().then(snap => {
            if (forUid !== uid) return;
            snap.docs.forEach(d => cache.set(d.id, d.data()));
            ready = true;
            // sada otevřená dřív, než pokrok dorazil
            if (isViewingExternalSet && !isHubFilteredSession && currentSet?.id && !isOwnSet(currentSet.id)) {
                applyMine(currentSet);
                if (document.getElementById('view-uceni')?.classList.contains('active')) renderStudyView();
            }
        }).catch(err => {
            loading = null;
            fail(err);
        });
        return loading;
    }

    // zapíše jen sady, u kterých se něco změnilo, po dávkách
    async function syncOwn() {
        if (!ready || !cloudLoaded || currentUser?.uid !== uid) return;
        const changed = allSets
            .filter(s => s.id && (s.cards || []).length)
            .map(s => {
                assignCardIds(s);
                return [s.id, progressOf(s)];
            })
            .filter(([id, data]) => stable(cache.get(id)) !== stable(data));
        try {
            for (let i = 0; i < changed.length; i += 400) {
                const part = changed.slice(i, i + 400);
                const batch = db.batch();
                part.forEach(([id, data]) => batch.set(collection(uid).doc(id), data));
                await batch.commit();
                part.forEach(([id, data]) => cache.set(id, data));
            }
            const sets = allSets.filter(s => cache.has(s.id));
            const words = sets.reduce((sum, s) => sum + (s.cards || []).length, 0);
            showStatus(`Pokrok zkopírován na nové místo. Sady: ${sets.length}, slovíčka: ${words}.`);
        } catch (err) {
            fail(err);
        }
    }

    const scheduleOwn = () => {
        clearTimeout(ownTimer);
        ownTimer = setTimeout(syncOwn, 800);
    };

    // u cizí sady platí můj pokrok, ne pokrok autora
    function applyMine(set) {
        const mine = cache.get(set.id)?.cards || {};
        (set.cards || []).forEach(card => {
            delete card.scoredDay;
            Object.assign(card, { starred: false, leitnerBox: 1, lastReviewed: 0, srs: null }, mine[card.id]);
        });
    }

    function saveExternal() {
        const set = currentSet;
        if (!ready || currentUser?.uid !== uid || !isViewingExternalSet || isHubFilteredSession) return;
        if (!set?.id || isOwnSet(set.id)) return;
        const data = progressOf(set);
        cache.set(set.id, { cards: { ...cache.get(set.id)?.cards, ...data.cards } });
        const ref = collection(uid).doc(set.id);
        clearTimeout(externalTimer);
        externalTimer = setTimeout(() => ref.set(cache.get(set.id), { merge: true }).catch(fail), 500);
    }

    async function removeAll(id) {
        try {
            const docs = (await collection(id).get()).docs;
            for (let i = 0; i < docs.length; i += 400) {
                const batch = db.batch();
                docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
                await batch.commit();
            }
        } catch (err) {
            console.error('Mazání pokroku selhalo:', err);
        }
    }

    // napojení na stávající funkce aplikace
    const originalWrite = writeUserData;
    writeUserData = function (profile) {
        allSets.forEach(assignCardIds);
        const result = originalWrite.apply(this, arguments);
        scheduleOwn();
        return result;
    };

    const originalOpenExternal = openExternalStudyMode;
    openExternalStudyMode = function (externalSet, options = {}) {
        let set = externalSet;
        if (!options.isHubSession && set?.id && !isOwnSet(set.id)) {
            assignCardIds(set);
            set = JSON.parse(JSON.stringify(set));
            if (ready && currentUser?.uid === uid) applyMine(set);
        }
        return originalOpenExternal.call(this, set, options);
    };

    const originalStar = toggleCardStar;
    toggleCardStar = function () {
        originalStar.apply(this, arguments);
        saveExternal();
    };

    const originalLeitner = applyLeitnerResult;
    applyLeitnerResult = function () {
        originalLeitner.apply(this, arguments);
        saveExternal();
    };

    document.addEventListener('limud:cloud', () => load().then(scheduleOwn));
    document.getElementById('btn-open-profile')?.addEventListener('click', () => showStatus());

    window.LimudProgress = { saveExternal, removeAll };
})();
