// === VÝVOJÁŘ (platí pro celou aplikaci) ===
// Vývojář je účet, který má ve Firestore dokument admins/{UID}.
// Nové funkce jen pro vývojáře: podmínka if (isDeveloper) a ochrana v rules.
let isDeveloper = false;
let isTeacher = false;
let openedCourseSet = null;

// štítek se zapisuje až po načtení dat účtu; update() nezaloží chybějící profil
function syncRoleBadge() {
    if (!cloudLoaded || !verifiedBadges || !currentUser) return;
    currentUserBadges = verifiedBadges;
    db.collection('users').doc(currentUser.uid).update({ badges: verifiedBadges }).catch(() => {});
}
document.addEventListener('limud:cloud', syncRoleBadge);

if (auth && db) {
    auth.onAuthStateChanged(async user => {
        isDeveloper = false;
        isTeacher = false;
        verifiedBadges = null;
        if (user) {
            try {
                const doc = await db.collection('admins').doc(user.uid).get();
                if (auth.currentUser?.uid !== user.uid) return;
                isDeveloper = doc.exists;
                let teacher = null;
                try {
                    teacher = await db.collection('teachers').doc(user.uid).get();
                } catch (err) {
                    console.error('Ověření učitele selhalo:', err);
                }
                if (auth.currentUser?.uid !== user.uid) return;
                isTeacher = !!teacher?.exists;
                verifiedBadges = currentUserBadges = [isDeveloper ? 'developer' : isTeacher ? 'teacher' : 'student'];
                syncRoleBadge();
                if (isTeacher && !teacher.data().seen) {
                    document.dispatchEvent(new CustomEvent('limud:teacher-new', { detail: user.uid }));
                }
            } catch (err) {
                console.error('Ověření vývojáře selhalo:', err);
            }
        }
        document.dispatchEvent(new Event('limud:developer'));
    });
}

// === PŘEHLED: MŮJ KURZ ===
// Oficiální kurz zatím upravuje vývojář přímo tady.
const OFFICIAL_COURSE = {
    id: 'hebrew',
    hebrew: 'עברית',
    name: 'Hebrejština',
    description: ''
};

(function () {
    const view = document.getElementById('view-prehled');
    const box = document.createElement('div');
    box.innerHTML = `
        <p class="subtitle">Můj kurz</p>
        <div class="course-grid">
            <button type="button" class="course-tile course-main">
                <span class="course-hebrew" lang="he" dir="rtl"></span>
                <strong></strong>
                <span class="course-muted"></span>
                <span class="course-link">Přejít na kurz →</span>
            </button>
            <button type="button" class="course-tile" data-tile="score">
                <svg class="tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20v-6M12 20V9M19 20V4"/></svg><span class="course-muted">Moje skóre</span><strong></strong>
            </button>
            <button type="button" class="course-tile" data-tile="due">
                <svg class="tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5l2 2m0-5v5h-5M20 12a8 8 0 0 1-14 5l-2-2m0 5v-5h5"/></svg><span class="course-muted">Opakování</span><strong></strong><span class="course-muted">k dnešku</span>
            </button>
        </div>`;
    view.querySelector('.page-title').after(box);

    const main = box.querySelector('.course-main');
    main.children[0].textContent = OFFICIAL_COURSE.hebrew;
    main.children[1].textContent = OFFICIAL_COURSE.name;
    main.children[2].textContent = OFFICIAL_COURSE.description;
    const score = box.querySelector('[data-tile="score"]');
    const due = box.querySelector('[data-tile="due"]');

    main.addEventListener('click', () => showView('view-kurz'));
    due.addEventListener('click', () => window.LimudCards.openReview());

    function renderCourse(query) {
        box.hidden = !!String(query || '').trim(); // při hledání dlaždice schovat
        const s = window.LimudScore.get();
        score.querySelector('strong').textContent = `${s.score} b.`;
        due.querySelector('strong').textContent = `Slovíček: ${getDueCards().length}`;
    }

    // dlaždice se obnoví pokaždé, když se překreslí Přehled
    const originalRenderRecent = renderRecent;
    renderRecent = function (query) {
        originalRenderRecent.apply(this, arguments);
        renderCourse(query);
    };
    renderCourse();
})();

// === OBRAZOVKA KURZU ===
(function () {
    const section = document.createElement('section');
    section.id = 'view-kurz';
    section.className = 'view';
    section.innerHTML = `
        <div class="set-detail-header">
            <div class="set-detail-left">
                <button type="button" class="detail-back-link" data-back>
                    <svg class="icon" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg><span></span>
                </button>
                <h1 class="set-detail-title"></h1>
                <p class="set-detail-meta" style="margin-bottom: 0;"></p>
            </div>
            <div class="dropdown">
                <button type="button" class="detail-dots-btn" data-dots aria-label="Možnosti">
                    <svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>
                </button>
                <div class="dropdown-menu hidden"></div>
            </div>
        </div>
        <div class="course-tabs">
            <button type="button" data-tab="lekce">Učebnice a lekce</button>
            <button type="button" data-tab="temata">Témata</button>
        </div>
        <div class="course-tabs course-kinds">
            <button type="button" data-kind="book">Učebnice</button>
            <button type="button" data-kind="folder">Složky</button>
            <button type="button" data-kind="set">Sady</button>
        </div>
        <div class="course-content"></div>`;
    document.getElementById('view-prehled').after(section);
    const content = section.querySelector('.course-content');
    const title = section.querySelector('h1');
    const meta = section.querySelector('.set-detail-meta');
    const backLabel = section.querySelector('[data-back] span');
    const dots = section.querySelector('[data-dots]');
    const menu = section.querySelector('.dropdown-menu');
    dots.addEventListener('click', e => { e.stopPropagation(); menu.classList.toggle('hidden'); });
    document.addEventListener('click', () => menu.classList.add('hidden'));

    let tab = 'lekce';
    let kind = 'book';
    let openGroup = null; // id rozkliknuté učebnice / složky
    let items = [];
    let timer = null;
    const sent = {};      // co už bylo v této relaci odesláno

    const isAdmin = () => !!currentUser && isDeveloper;
    const collection = () => db.collection('courses').doc(OFFICIAL_COURSE.id).collection('sets');
    const isOwn = set => !set.authorUid || set.authorUid === currentUser?.uid;

    function mark(set, key, list) {
        if (!set[key]) return null;
        const found = list.find(x => x.id === set[key].id);
        // učebnice má název v title, složka v name
        return { id: set[key].id, name: found?.title || found?.name || set[key].name || 'Bez názvu' };
    }

    // obsah učebnice jede s každou její sadou, takže není potřeba měnit rules
    function bookCopy(set) {
        const book = mark(set, 'courseBook', allTextbooks);
        const contents = book && allTextbooks.find(t => t.id === book.id)?.contents;
        return contents ? { ...book, contents: JSON.parse(JSON.stringify(contents)) } : book;
    }

    // do kurzu jde jen obsah slovíček, ne osobní pokrok a hvězdičky
    function publicCopy(set) {
        return {
            id: set.id,
            title: set.title || '',
            speechLang: set.speechLang || '',
            description: set.description || '',
            author: set.author || '',
            authorUid: currentUser.uid,
            book: bookCopy(set),
            folder: mark(set, 'courseFolder', allFolders),
            topic: mark(set, 'courseTopic', allFolders),
            topicSingle: !!set.courseTopicSingle,
            single: !!set.courseSingle,
            rev: set.courseRev || 0,
            cards: (set.cards || []).map(c => ({
                id: c.id || '', term: c.term || '', translation: c.translation || '', context: c.context || '',
                pos: c.pos || '', binyan: c.binyan || '', gender: c.gender || ''
            }))
        };
    }

    // úprava od učitele je novější než moje kopie → převzít ji a zachovat svůj pokrok
    function pull(set, remote) {
        const old = set.cards || [];
        set.title = remote.title || set.title;
        set.description = remote.description || '';
        set.cards = (remote.cards || []).map(c => {
            const mine = old.find(o => c.id && o.id === c.id)
                || old.find(o => o.term === c.term && o.translation === c.translation)
                || old.find(o => o.term === c.term);
            return mine ? { ...mine, ...c } : { ...c, starred: false, leitnerBox: 1, lastReviewed: 0 };
        });
        set.courseRev = remote.rev;
    }

    async function publish() {
        if (!isAdmin() || !db || !cloudLoaded) return;
        const changed = allSets.filter(s => s.course && sent[s.id] !== JSON.stringify(publicCopy(s))).map(s => s.id);
        if (!changed.length) return;
        let remote;
        try {
            remote = new Map((await collection().get()).docs.map(d => [d.id, d.data()]));
        } catch (err) {
            console.error('Načtení kurzu před publikováním selhalo:', err);
            return;
        }
        let pulled = false;
        for (const id of changed) {
            const set = allSets.find(s => s.id === id);
            if (!set || !set.course) continue;
            const theirs = remote.get(id);
            if (theirs && (theirs.rev || 0) > (set.courseRev || 0)) {
                pull(set, theirs);
                pulled = true;
            }
            const data = publicCopy(set);
            const json = JSON.stringify(data);
            try {
                await collection().doc(set.id).set(data);
                sent[set.id] = json;
            } catch (err) {
                console.error('Publikování do kurzu selhalo:', err);
                showToast('Sadu se nepodařilo zveřejnit v kurzu.');
            }
        }
        if (pulled) {
            originalSaveSets(allSets);
            refreshActiveViewAfterSync();
            showToast('Načetly se úpravy od učitele.');
        }
    }
    document.addEventListener('limud:cloud', () => schedulePublish());
    const schedulePublish = () => { clearTimeout(timer); timer = setTimeout(publish, 500); };

    const originalSaveSets = saveSets;
    saveSets = function () { originalSaveSets.apply(this, arguments); schedulePublish(); };
    const originalSaveFolders = saveFolders;
    saveFolders = function () { originalSaveFolders.apply(this, arguments); schedulePublish(); };
    const originalSaveTextbooks = saveTextbooks;
    saveTextbooks = function () { originalSaveTextbooks.apply(this, arguments); schedulePublish(); };

    function unmark(set) {
        delete set.course;
        delete set.courseBook;
        delete set.courseFolder;
        delete set.courseSingle;
        delete set.courseTopic;
        delete set.courseTopicSingle;
        delete set.courseGroup;
    }

    async function removeDoc(id) {
        await collection().doc(id).delete();
        delete sent[id];
    }

    // ───────── nabídky ⋮ (jen vývojář) ─────────
    function addToCourse(sets, key, group) {
        if (!sets.length) return showToast('Není tu žádná tvoje sada.');
        sets.forEach(set => {
            set.course = true;
            if (group) set[key] = { id: group.id, name: group.title || group.name };
            else set[key] = true;
        });
        saveSets(allSets); // zveřejnění proběhne automaticky
        showToast(`Zveřejňuji v kurzu, sad: ${sets.length}`);
    }

    // složku i sadu lze přidat buď do své kategorie, nebo jako téma
    function askPlace(kindLabel, done) {
        const overlay = add('div', 'course-choice', '', document.body);
        const box = add('div', '', '', overlay);
        [[`Do kategorie ${kindLabel}`, false], ['Do témat', true], ['Zrušit', null]].forEach(([text, topic]) => {
            add('button', 'course-tile', text, box).addEventListener('click', () => {
                overlay.remove();
                if (topic !== null) done(topic);
            });
        });
    }

    async function removeFromCourse(sets, keys = [], groupId) {
        if (!confirm('Odebrat z kurzu? V knihovně všechno zůstane.')) return;
        try {
            for (const set of sets) {
                keys.forEach(key => {
                    if (!groupId || set[key]?.id === groupId) delete set[key];
                });
                // sada zůstává, pokud je v kurzu ještě jinou cestou
                if (!keys.length || !(set.courseBook || set.courseFolder || set.courseTopic || set.courseSingle || set.courseTopicSingle)) {
                    await removeDoc(set.id);
                    unmark(set);
                }
            }
            showToast('Odebráno z kurzu.');
        } catch (err) {
            console.error(err);
            showToast('Odebrání se nepodařilo.');
        }
        saveSets(allSets);
    }

    function setupMenu(buttonId, menuId, getTarget) {
        const menu = document.getElementById(menuId);
        const makeItem = () => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'dropdown-item';
            menu.prepend(item);
            return item;
        };
        const remove = makeItem();
        const add = makeItem();
        document.getElementById(buttonId).addEventListener('click', () => {
            const target = getTarget();
            const group = target?.group;
            const marked = !target ? [] : target.sets.filter(s => group ? target.keys.some(k => s[k]?.id === group.id) : s.course);
            // kam už je učebnice / složka přidaná (Aktualizovat se na to neptá znovu)
            const used = group && target.keys.find(k => marked.some(s => s[k]?.id === group.id));
            const single = !group && target && (target.sets[0].courseSingle || target.sets[0].courseTopicSingle);
            add.hidden = !isAdmin() || !target || !!single;
            remove.hidden = !isAdmin() || !marked.length;
            add.textContent = used ? 'Aktualizovat v kurzu' : 'Přidat do kurzu';
            remove.textContent = 'Odebrat z kurzu';
            add.onclick = () => {
                menu.classList.add('hidden');
                if (used || target.keys?.length === 1) return addToCourse(target.sets, used || target.keys[0], group);
                const keys = target.keys || ['courseSingle', 'courseTopicSingle'];
                askPlace(group ? 'Složky' : 'Sady', topic => addToCourse(target.sets, keys[topic ? 1 : 0], group));
            };
            remove.onclick = () => { menu.classList.add('hidden'); removeFromCourse(marked, target.keys, group?.id); };
        }, true);
    }
    setupMenu('btn-set-menu', 'menu-set-detail', () => {
        const set = currentSet && allSets.find(s => s.id === currentSet.id);
        return set && !isViewingExternalSet && isOwn(set) ? { sets: [set] } : null;
    });
    setupMenu('btn-textbook-menu', 'menu-textbook-detail', () => currentTextbook && {
        keys: ['courseBook'], group: currentTextbook,
        sets: allSets.filter(s => s.textbookId === currentTextbook.id && isOwn(s))
    });
    setupMenu('btn-folder-menu', 'menu-folder-detail', () => currentFolder && {
        keys: ['courseFolder', 'courseTopic'], group: currentFolder,
        sets: allSets.filter(s => (s.folderIds || []).includes(currentFolder.id) && isOwn(s))
    });

    // ───────── zobrazení kurzu ─────────
    function add(tag, className, text, parent = content) {
        const el = document.createElement(tag);
        el.className = className;
        el.textContent = text;
        if (tag === 'button') el.type = 'button';
        parent.append(el);
        return el;
    }

    const ICONS = { book: ['textbook-icon-box', TEXTBOOK_OUTLINE_ICON], folder: ['folder-icon-box', FOLDER_OUTLINE_ICON], set: ['set-icon-box', SET_OUTLINE_ICON] };

    function tile(type, name, info, onClick, parent) {
        const button = add('button', 'course-tile course-item', '', parent);
        const [boxClass, svg] = ICONS[type];
        add('span', boxClass, '', button).innerHTML = svg;
        const text = add('span', 'course-item-text', '', button);
        add('strong', '', name, text);
        add('span', 'course-muted', info, text);
        button.addEventListener('click', onClick);
    }

    // stejná karta jako v knihovně
    function card(type, name, info, onClick) {
        const [boxClass, svg] = ICONS[type];
        const el = add('div', 'set-card', '');
        el.innerHTML = `<div class="set-card-left"><div class="${boxClass}">${svg}</div>
            <div class="set-card-info"><h3></h3><div class="set-card-meta"><span></span></div></div></div>
            <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>`;
        el.querySelector('h3').textContent = name;
        el.querySelector('.set-card-meta span').textContent = info;
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.addEventListener('click', onClick);
        el.addEventListener('keydown', e => { if (e.key === 'Enter') onClick(); });
    }

    // vývojáři se jeho sada otevře normálně, i s nabídkou ⋮ a úpravami
    function setRow(set) {
        card('set', set.title, `${set.cards.length} slovíček`, () => {
            if (isAdmin() && allSets.some(s => s.id === set.id)) openStudyMode(set.id);
            else {
                openedCourseSet = set;
                openExternalStudyMode(set);
            }
        });
    }

    function menuItem(text, onClick, danger) {
        add('button', danger ? 'dropdown-item danger' : 'dropdown-item', text, menu).addEventListener('click', onClick);
    }

    async function removeFromCourseView(sets) {
        const own = sets.map(s => allSets.find(x => x.id === s.id) || { id: s.id });
        await removeFromCourse(own);
        openGroup = null;
        load();
    }

    // stejná karta i obrazovka obsahu jako v knihovně
    function renderContents(group, sets) {
        const contents = sets.map(s => s.book?.contents).filter(c => c?.chapters?.length)
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
        if (!contents || !window.LimudContents) return;
        const book = { id: openGroup, title: group.name, contents };
        const card = window.LimudContents.createCard(book).cloneNode(true); // bez původního kliknutí
        card.addEventListener('click', () => window.LimudContents.openReadOnly(book, () => showView('view-kurz')));
        content.append(card);
    }

    function render(message) {
        section.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('is-active', b.dataset.tab === tab));
        section.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('is-active', b.dataset.kind === kind));
        section.querySelector('.course-kinds').hidden = tab !== 'lekce';
        title.textContent = OFFICIAL_COURSE.name;
        meta.textContent = '';
        backLabel.textContent = 'Zpět na přehled';
        content.textContent = '';
        menu.textContent = '';
        menu.classList.add('hidden');
        dots.hidden = true;
                if (message) return void add('p', 'course-muted', message);

        const byName = (a, b) => a.localeCompare(b, 'cs', { numeric: true });
        const sorted = [...items].sort((a, b) => byName(a.title, b.title));
        const shown = tab === 'temata' ? 'topic' : kind;
        if (shown === 'set') {
            // jen samostatně přidané sady; ostatní jsou uvnitř učebnic a složek
            const singles = sorted.filter(s => s.single || !(s.book || s.folder || s.topic || s.topicSingle));
            if (!singles.length) add('p', 'course-muted', 'Zatím tu nic není.');
            const orphans = singles.filter(s => !allSets.some(x => x.id === s.id));
            if (isAdmin() && orphans.length) {
                dots.hidden = false;
                menuItem(`Odebrat z kurzu smazané sady (${orphans.length})`, () => removeFromCourseView(orphans), true);
            }
            return void singles.forEach(setRow);
        }
        const groups = new Map();
        sorted.forEach(set => {
            const g = set[shown];
            if (!g) return;
            if (!groups.has(g.id)) groups.set(g.id, { name: g.name, sets: [] });
            groups.get(g.id).sets.push(set);
        });
        const open = groups.get(openGroup);
        if (open) {
            title.textContent = open.name;
            meta.textContent = `${open.sets.length} sad`;
            backLabel.textContent = 'Zpět do kurzu';
            if (isAdmin()) {
                dots.hidden = false;
                const id = openGroup;
                if (shown === 'book' && allTextbooks.some(t => t.id === id)) {
                    menuItem('Otevřít v knihovně', () => openTextbookDetail(id, 'view-knihovna'));
                } else if (shown !== 'book' && allFolders.some(f => f.id === id)) {
                    menuItem('Otevřít v knihovně', () => openFolderDetail(id, 'view-knihovna'));
                }
                menuItem('Odebrat z kurzu', () => removeFromCourseView(open.sets), true);
            }
            if (shown === 'book') renderContents(open, open.sets);
            return void open.sets.forEach(setRow);
        }
        const loose = shown === 'topic' ? sorted.filter(s => s.topicSingle) : [];
        if (!groups.size && !loose.length) return void add('p', 'course-muted', 'Zatím tu nic není.');
        const grid = shown === 'topic' ? add('div', 'course-topics', '') : null;
        [...groups].sort((a, b) => byName(a[1].name, b[1].name)).forEach(([id, g]) => {
            const openIt = () => { openGroup = id; render(); };
            if (grid) tile('folder', g.name, `${g.sets.length} sad`, openIt, grid);
            else card(shown, g.name, `${g.sets.length} sad`, openIt);
        });
        loose.forEach(setRow);
    }

    async function load() {
        if (!db || !currentUser) return render('Pro zobrazení kurzu se přihlas.');
        try {
            const snap = await collection().get();
            items = snap.docs.map(d => d.data());
            render();
        } catch (err) {
            console.error('Načtení kurzu selhalo:', err);
            render('Kurz se nepodařilo načíst.');
        }
    }

    section.addEventListener('click', e => {
        const button = e.target.closest('button');
        if (!button) return;
        const { tab: newTab, kind: newKind } = button.dataset;
        if (newTab) { tab = newTab; openGroup = null; render(); }
        if (newKind) { kind = newKind; openGroup = null; render(); }
        if ('back' in button.dataset) {
            if (openGroup) { openGroup = null; render(); }
            else showView('view-prehled');
        }
    });

    // ověření vývojáře doběhne až po přihlášení → překreslit a doposlat změny
    document.addEventListener('limud:developer', () => {
        if (section.classList.contains('active')) load();
        schedulePublish();
    });

    const originalShowView = showView;
    showView = function (viewId) {
        originalShowView.apply(this, arguments);
        section.classList.toggle('active', viewId === 'view-kurz');
        if (viewId === 'view-kurz') { render('Načítám…'); load(); }
    };
})();