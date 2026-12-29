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
    description: 'Oficiální kurz katedry judaistiky'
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
        <button type="button" class="btn-secondary btn-sm" data-act="back">← Zpět</button>
        <h1 class="page-title"></h1>
        <div class="course-tabs">
            <button type="button" data-tab="ucebnice">Učebnice a lekce</button>
            <button type="button" data-tab="temata">Témata</button>
        </div>
        <button type="button" class="course-add" data-act="add">+ Nová sada</button>
        <button type="button" class="course-add" data-act="pick">+ Z mé knihovny</button>
        <div class="course-content"></div>`;
    document.getElementById('view-prehled').after(section);
    section.querySelector('h1').textContent = OFFICIAL_COURSE.name;
    const content = section.querySelector('.course-content');
    const addButtons = section.querySelectorAll('.course-add');

    let tab = 'ucebnice';
    let items = [];
    let pending = null;   // záložka, pro kterou se právě vytváří sada
    let knownIds = null;  // sady, které existovaly před vytvářením
    let timer = null;
    const sent = {};      // co už bylo v této relaci odesláno

    const isAdmin = () => !!currentUser && isDeveloper;
    const collection = () => db.collection('courses').doc(OFFICIAL_COURSE.id).collection('sets');

    function groupName(set) {
        const book = allTextbooks.find(t => t.id === set.textbookId);
        const folder = allFolders.find(f => (f.setIds || []).includes(set.id));
        return (book || folder || {}).name || 'Ostatní';
    }

    // do kurzu jde jen obsah slovíček, ne osobní pokrok a hvězdičky
    function publicCopy(set) {
        return {
            id: set.id,
            title: set.title || '',
            description: set.description || '',
            author: set.author || '',
            authorUid: currentUser.uid,
            tab: set.course,
            group: set.courseGroup || groupName(set),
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
                if (section.classList.contains('active')) load();
            } catch (err) {
                console.error('Publikování do kurzu selhalo:', err);
                showToast('Sadu se nepodařilo zveřejnit v kurzu.');
            }
        }
    }
    const schedulePublish = () => { clearTimeout(timer); timer = setTimeout(publish, 500); };

    const originalSaveSets = saveSets;
    saveSets = function (sets) {
        if (pending && isAdmin()) {
            const created = sets.find(s => !knownIds.has(s.id));
            if (created) { created.course = pending; pending = null; }
        }
        originalSaveSets.apply(this, arguments);
        schedulePublish();
    };
    const originalSaveFolders = saveFolders;
    saveFolders = function () { originalSaveFolders.apply(this, arguments); schedulePublish(); };
    const originalSaveTextbooks = saveTextbooks;
    saveTextbooks = function () { originalSaveTextbooks.apply(this, arguments); schedulePublish(); };

    function render(message) {
        section.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('is-active', b.dataset.tab === tab));
        addButtons.forEach(b => { b.hidden = !isAdmin(); });
        content.textContent = '';
        const add = (tag, className, text, parent = content) => {
            const el = document.createElement(tag);
            el.className = className;
            el.textContent = text;
            parent.append(el);
            return el;
        };
        const list = items.filter(s => s.tab === tab)
            .sort((a, b) => a.group.localeCompare(b.group, 'he') || a.title.localeCompare(b.title, 'cs', { numeric: true }));
        if (message || !list.length) return void add('p', 'course-muted', message || 'Zatím tu nic není.');
        let group = null;
        list.forEach(set => {
            if (set.group !== group) { group = set.group; add('p', 'subtitle', group); }
            const row = add('div', 'course-row', '');
            const open = add('button', 'course-tile', '', row);
            open.type = 'button';
            add('strong', '', set.title, open);
            add('span', 'course-muted', `Slovíček: ${set.cards.length}`, open);
            open.addEventListener('click', () => openExternalStudyMode(set));
            if (!isAdmin()) return;
            const remove = add('button', 'course-remove', '✕', row);
            remove.type = 'button';
            remove.setAttribute('aria-label', 'Odebrat z kurzu');
            remove.addEventListener('click', async () => {
                if (!confirm(`Odebrat „${set.title}“ z kurzu?`)) return;
                try {
                    await collection().doc(set.id).delete();
                } catch (err) {
                    console.error(err);
                    return showToast('Odebrání se nepodařilo.');
                }
                delete sent[set.id];
                const own = allSets.find(s => s.id === set.id);
                if (own) { delete own.course; delete own.courseGroup; saveSets(allSets); }
                load();
            });
        });
    }

    // výběr hotových sad z vlastní knihovny (celá učebnice, složka nebo jednotlivé sady)
    function renderPicker() {
        content.textContent = '';
        const own = allSets.filter(s => !s.authorUid || s.authorUid === currentUser.uid);
        const boxes = new Map(); // id sady → zaškrtávátka (sada může být v učebnici i složce)
        const chosen = new Map(); // id sady → název skupiny v kurzu
        const el = (tag, className, text, parent = content) => {
            const node = document.createElement(tag);
            node.className = className;
            node.textContent = text;
            parent.append(node);
            return node;
        };
        const check = (text, className, disabled) => {
            const label = el('label', className, '');
            const input = el('input', '', '', label);
            input.type = 'checkbox';
            input.disabled = disabled;
            el('span', '', text, label);
            return input;
        };
        const choose = (set, group, on) => {
            if (on) chosen.set(set.id, group); else chosen.delete(set.id);
            boxes.get(set.id).forEach(b => { b.checked = on; });
        };
        const addGroup = (title, sets, group) => {
            if (!sets.length) return;
            const free = sets.filter(s => !s.course);
            const all = check(title, 'course-pick course-pick-group', !free.length);
            all.addEventListener('change', () => free.forEach(s => choose(s, group, all.checked)));
            sets.forEach(set => {
                const note = set.course ? ' (už je v kurzu)' : '';
                const input = check(set.title + note, 'course-pick', !!set.course);
                input.checked = chosen.has(set.id);
                if (!boxes.has(set.id)) boxes.set(set.id, []);
                boxes.get(set.id).push(input);
                input.addEventListener('change', () => choose(set, group, input.checked));
            });
        };

        allTextbooks.forEach(t => addGroup(`Učebnice: ${t.name}`, own.filter(s => s.textbookId === t.id), t.name));
        allFolders.forEach(f => addGroup(`Složka: ${f.name}`, own.filter(s => (f.setIds || []).includes(s.id)), f.name));
        addGroup('Sady bez učebnice a složky', own.filter(s => !boxes.has(s.id)), '');

        if (!own.length) el('p', 'course-muted', 'V knihovně zatím nemáš žádné vlastní sady.');
        const confirmBtn = el('button', 'course-add', 'Přidat vybrané do kurzu');
        confirmBtn.type = 'button';
        confirmBtn.addEventListener('click', () => {
            if (!chosen.size) return showToast('Nejdřív něco zaškrtni.');
            own.filter(s => chosen.has(s.id)).forEach(s => {
                s.course = tab;
                s.courseGroup = chosen.get(s.id);
            });
            saveSets(allSets); // zveřejnění proběhne automaticky
            showToast(`Přidávám do kurzu: ${chosen.size}`);
            render('Zveřejňuji…');
        });
        const cancel = el('button', 'btn-secondary btn-sm', 'Zrušit');
        cancel.type = 'button';
        cancel.addEventListener('click', () => render());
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
        if (button.dataset.tab) { tab = button.dataset.tab; render(); }
        if (button.dataset.act === 'back') showView('view-prehled');
        if (button.dataset.act === 'pick') renderPicker();
        if (button.dataset.act === 'add') {
            knownIds = new Set(allSets.map(s => s.id));
            startNewSetCreator();
            showView('view-vytvorit');
            pending = tab;
        }
    });

    // ověření vývojáře doběhne až po přihlášení → překreslit a doposlat změny
    document.addEventListener('limud:developer', () => {
        if (section.classList.contains('active')) load();
        schedulePublish();
    });

    const originalShowView = showView;
    showView = function (viewId) {
        if (viewId !== 'view-vytvorit') pending = null;
        originalShowView.apply(this, arguments);
        section.classList.toggle('active', viewId === 'view-kurz');
        if (viewId === 'view-kurz') { render('Načítám…'); load(); }
    };
})();