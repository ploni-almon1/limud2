// === STUDIJNÍ SÉRIE: ve které dny se uživatel učil ===
(function () {
    const view = document.getElementById('view-prehled');
    const key = () => 'limud_days_' + (currentUser ? currentUser.uid : 'guest');
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const NAMES = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];

    function read() {
        try { return new Set(JSON.parse(localStorage.getItem(key())) || []); } catch { return new Set(); }
    }
    const write = days => localStorage.setItem(key(), JSON.stringify([...days]));

    // do cloudu až po načtení účtu; update() nezaloží chybějící profil
    function upload(list) {
        if (!currentUser || !db || !cloudLoaded || !list.length) return;
        db.collection('users').doc(currentUser.uid)
            .update({ studyDays: firebase.firestore.FieldValue.arrayUnion(...list) })
            .catch(err => console.error('Uložení studijních dnů selhalo:', err));
    }

    window.LimudScore.markDay = function () {
        const days = read();
        const today = iso(new Date());
        if (days.has(today)) return;
        write(days.add(today));
        upload([today]);
    };

    // dny po sobě; dnešek ještě nemusí být splněný
    function streak(days) {
        let d = new Date();
        if (!days.has(iso(d))) d = shift(d, -1);
        let n = 0;
        while (days.has(iso(d))) { n++; d = shift(d, -1); }
        return n;
    }

    const section = document.createElement('div');
    section.innerHTML = `
        <div class="streak-head"><h2>Tvůj týdenní progres</h2><button type="button" class="streak-open">Zobrazit kalendář →</button></div>
        <div class="streak-card"><div class="streak-count"><strong></strong><span>Tvoje studijní série</span></div><div class="streak-week"></div></div>`;
    view.append(section);

    function render() {
        section.hidden = !!document.getElementById('search-home').value.trim();
        const days = read();
        const n = streak(days);
        section.querySelector('strong').textContent = `🔥 ${n} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní'}`;
        const now = new Date();
        const monday = shift(now, -((now.getDay() + 6) % 7));
        section.querySelector('.streak-week').innerHTML = NAMES.map((name, i) =>
            `<div class="streak-day${days.has(iso(shift(monday, i))) ? ' is-done' : ''}"><span class="streak-dot">✓</span>${name}</div>`).join('');
    }

    function openCalendar() {
        let month = shift(new Date(), 1 - new Date().getDate());
        const box = document.createElement('div');
        box.className = 'modal';
        const draw = () => {
            const days = read();
            const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
            const cells = NAMES.map(n => `<b>${n}</b>`).concat(Array((month.getDay() + 6) % 7).fill('<span></span>'));
            for (let i = 0; i < count; i++) {
                cells.push(`<span class="${days.has(iso(shift(month, i))) ? 'is-done' : ''}">${i + 1}</span>`);
            }
            box.innerHTML = `
                <div class="modal-card" role="dialog" aria-modal="true" aria-label="Studijní kalendář">
                    <div class="streak-nav">
                        <button type="button" class="close-btn" data-step="-1" aria-label="Předchozí měsíc">‹</button>
                        <strong>${month.toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' })}</strong>
                        <button type="button" class="close-btn" data-step="1" aria-label="Další měsíc">›</button>
                    </div>
                    <div class="streak-month">${cells.join('')}</div>
                    <button type="button" class="btn-secondary full-width" style="margin-top: 14px;">Zavřít</button>
                </div>`;
        };
        box.addEventListener('click', e => {
            const step = e.target.closest('[data-step]');
            if (step) {
                month = new Date(month.getFullYear(), month.getMonth() + Number(step.dataset.step), 1);
                draw();
            } else if (e.target === box || e.target.closest('.btn-secondary')) box.remove();
        });
        draw();
        document.body.append(box);
    }
    section.querySelector('.streak-open').addEventListener('click', openCalendar);

    // po načtení účtu spojit dny z cloudu a z tohoto zařízení
    document.addEventListener('limud:cloud', async () => {
        try {
            const doc = await db.collection('users').doc(currentUser.uid).get();
            const remote = doc.data()?.studyDays || [];
            const days = read();
            upload([...days].filter(d => !remote.includes(d)));
            remote.forEach(d => days.add(d));
            write(days);
            render();
        } catch (err) {
            console.error('Načtení studijních dnů selhalo:', err);
        }
    });

    const originalRenderRecent = renderRecent;
    renderRecent = function (filter) {
        originalRenderRecent.apply(this, arguments);
        render();
    };
    document.getElementById('search-home').addEventListener('input', render);
    render();
})();

// === LOGO V HORNÍ LIŠTĚ PŘEHLEDU A ROZBALOVACÍ HLEDÁNÍ ===
(function () {
    const bar = document.querySelector('#view-prehled .top-bar');
    const input = document.getElementById('search-home');
    const brand = document.createElement('div');
    brand.className = 'home-brand';
    brand.innerHTML = '<img src="icons/icon-192.png" alt=""><span>Limud</span>';
    bar.prepend(brand);

    bar.querySelector('.search-box').addEventListener('click', () => {
        bar.classList.add('is-searching');
        input.focus();
    });
    // zavře se jen prázdné hledání
    input.addEventListener('blur', () => {
        if (!input.value.trim()) bar.classList.remove('is-searching');
    });
})();
