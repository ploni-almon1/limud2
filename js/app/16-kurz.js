// === VÝVOJÁŘ (platí pro celou aplikaci) ===
// Vývojář je účet, který má ve Firestore dokument admins/{UID}.
// Nové funkce jen pro vývojáře: podmínka if (isDeveloper) a ochrana v rules.
let isDeveloper = false;
if (auth && db) {
    auth.onAuthStateChanged(async user => {
        isDeveloper = false;
        if (user) {
            try {
                const doc = await db.collection('admins').doc(user.uid).get();
                isDeveloper = doc.exists && auth.currentUser?.uid === user.uid;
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
                <span class="course-link">Otevřít kurz →</span>
            </button>
            <button type="button" class="course-tile" data-tile="score">
                <span class="course-muted">Moje skóre</span><strong></strong><span class="course-muted"></span>
            </button>
            <button type="button" class="course-tile" data-tile="due">
                <span class="course-muted">Opakování</span><strong></strong><span class="course-muted">k dnešku</span>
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
    due.addEventListener('click', () => showView('view-uceni-hub'));

    function renderCourse(query) {
        box.hidden = !!String(query || '').trim(); // při hledání dlaždice schovat
        const s = window.LimudScore.get();
        score.querySelector('strong').textContent = `${s.score} b.`;
        score.lastElementChild.textContent = `Testy: ${s.tests}`;
        const now = Date.now();
        const count = allSets.reduce((sum, set) => sum + (set.cards || [])
            .filter(c => c.srs && c.srs.phase !== 'new' && c.srs.due <= now).length, 0);
        due.querySelector('strong').textContent = `Slovíček: ${count}`;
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
        <button type="button" class="btn-secondary btn-sm" data-back>← Zpět</button>
        <h1 class="page-title"></h1>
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
            description: set.description || '',
            author: set.author || '',
            authorUid: currentUser.uid,
            book: bookCopy(set),
            folder: mark(set, 'courseFolder', allFolders),
            single: !!set.courseSingle,
            cards: (set.cards || []).map(c => ({
                term: c.term || '', translation: c.translation || '', context: c.context || '',
                pos: c.pos || '', binyan: c.binyan || '', gender: c.gender || ''
            }))
        };
    }

    async function publish() {
        if (!isAdmin() || !db) return;
        for (const set of allSets.filter(s => s.course)) {
            const data = publicCopy(set);
            const json = JSON.stringify(data);
            if (sent[set.id] === json) continue;
            try {
                await collection().doc(set.id).set(data);
                sent[set.id] = json;
            } catch (err) {
                console.error('Publikování do kurzu selhalo:', err);
                showToast('Sadu se nepodařilo zveřejnit v kurzu.');
            }
        }
    }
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
            if (key) set[key] = { id: group.id, name: group.title || group.name };
            else set.courseSingle = true;
        });
        saveSets(allSets); // zveřejnění proběhne automaticky
        showToast(`Zveřejňuji v kurzu, sad: ${sets.length}`);
    }

    async function removeFromCourse(sets, key) {
        if (!confirm('Odebrat z kurzu? V knihovně všechno zůstane.')) return;
        try {
            for (const set of sets) {
                if (key) delete set[key];
                // sada zůstává, pokud je v kurzu ještě jinou cestou
                if (!key || !(set.courseBook || set.courseFolder || set.courseSingle)) {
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
            const marked = target ? target.sets.filter(s => target.key ? s[target.key]?.id === target.group.id : s.course) : [];
            add.hidden = !isAdmin() || !target || (!target.key && !!target.sets[0].courseSingle);
            remove.hidden = !isAdmin() || !marked.length;
            add.textContent = target?.key && marked.length ? 'Aktualizovat v kurzu' : 'Přidat do kurzu';
            remove.textContent = 'Odebrat z kurzu';
            add.onclick = () => { menu.classList.add('hidden'); addToCourse(target.sets, target.key, target.group); };
            remove.onclick = () => { menu.classList.add('hidden'); removeFromCourse(marked, target.key); };
        }, true);
    }
    setupMenu('btn-set-menu', 'menu-set-detail', () => {
        const set = currentSet && allSets.find(s => s.id === currentSet.id);
        return set && !isViewingExternalSet && isOwn(set) ? { sets: [set] } : null;
    });
    setupMenu('btn-textbook-menu', 'menu-textbook-detail', () => currentTextbook && {
        key: 'courseBook', group: currentTextbook,
        sets: allSets.filter(s => s.textbookId === currentTextbook.id && isOwn(s))
    });
    setupMenu('btn-folder-menu', 'menu-folder-detail', () => currentFolder && {
        key: 'courseFolder', group: currentFolder,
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

    function setRow(set) {
        const row = add('div', 'course-row', '');
        tile('set', set.title, `Slovíček: ${set.cards.length}`, () => openExternalStudyMode(set), row);
        if (!isAdmin()) return;
        const remove = add('button', 'course-remove', '✕', row);
        remove.setAttribute('aria-label', 'Odebrat z kurzu');
        remove.addEventListener('click', async () => {
            const own = allSets.find(s => s.id === set.id);
            await removeFromCourse([own || { id: set.id }]);
            load();
        });
    }

    function renderContents(sets) {
        const newest = sets.map(s => s.book?.contents).filter(c => c?.chapters?.length)
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
        if (!newest) return;
        const label = (text, page) => page ? `${text} · s. ${page}` : text;
        const all = add('details', 'course-contents', '');
        add('summary', '', 'Obsah učebnice', all);
        newest.chapters.forEach(chapter => {
            add('strong', '', label(chapter.title || '', chapter.page), all);
            (chapter.items || []).forEach(item => add('p', '', label(item.text || '', item.page), all));
        });
    }

    function render(message) {
        section.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('is-active', b.dataset.tab === tab));
        section.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('is-active', b.dataset.kind === kind));
        section.querySelector('.course-kinds').hidden = tab !== 'lekce';
        title.textContent = OFFICIAL_COURSE.name;
        content.textContent = '';
        if (tab === 'temata') return void add('p', 'course-muted', 'Připravujeme.');
        if (message) return void add('p', 'course-muted', message);

        const byName = (a, b) => a.localeCompare(b, 'cs', { numeric: true });
        const sorted = [...items].sort((a, b) => byName(a.title, b.title));
        if (kind === 'set') {
            // jen samostatně přidané sady; ostatní jsou uvnitř učebnic a složek
            const singles = sorted.filter(s => s.single || (!s.book && !s.folder));
            if (!singles.length) add('p', 'course-muted', 'Zatím tu nic není.');
            return void singles.forEach(setRow);
        }
        const groups = new Map();
        sorted.forEach(set => {
            const g = set[kind];
            if (!g) return;
            if (!groups.has(g.id)) groups.set(g.id, { name: g.name, sets: [] });
            groups.get(g.id).sets.push(set);
        });
        const open = groups.get(openGroup);
        if (open) {
            title.textContent = open.name;
            if (kind === 'book') renderContents(open.sets);
            return void open.sets.forEach(setRow);
        }
        if (!groups.size) add('p', 'course-muted', 'Zatím tu nic není.');
        [...groups].sort((a, b) => byName(a[1].name, b[1].name)).forEach(([id, g]) => {
            tile(kind, g.name, `Sad: ${g.sets.length}`, () => { openGroup = id; render(); }, add('div', 'course-row', ''));
        });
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