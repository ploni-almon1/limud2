// === PŘEHLED: MŮJ KURZ ===
// Oficiální kurz zatím upravuje vývojář přímo tady.
const OFFICIAL_COURSE = {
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
                <span class="course-link">Připravujeme →</span>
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

    main.addEventListener('click', () => showToast('Obsah kurzu připravujeme.'));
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
