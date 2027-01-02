// === UČITEL ===
// Učitel je účet, který má ve Firestore dokument teachers/{UID}. Přiděluje ho jen vývojář, hlídají to rules.
(function () {
    if (!db) return;

    // ───────── tlačítko na profilu uživatele (vidí jen vývojář) ─────────
    document.addEventListener('limud:profile', async e => {
        const profile = e.detail;
        const row = document.querySelector('#view-public-user .pub-actions-row');
        if (!row) return;
        row.querySelector('.teacher-btn')?.remove();
        if (!isDeveloper || !profile?.uid || profile.uid === currentUser?.uid) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pub-btn-requests teacher-btn';
        btn.disabled = true;
        btn.textContent = '…';
        row.append(btn);

        const ref = db.collection('teachers').doc(profile.uid);
        let isSet;
        const label = () => { btn.textContent = isSet ? 'Odebrat učitele' : 'Přidat jako učitele'; btn.disabled = false; };
        try {
            isSet = (await ref.get()).exists;
            label();
        } catch (err) {
            console.error('Ověření učitele selhalo:', err);
            btn.remove();
            return;
        }
        btn.addEventListener('click', async () => {
            const name = profile.displayName || 'tohoto uživatele';
            if (!confirm(isSet ? `Odebrat roli učitele: ${name}?` : `Přidat jako učitele: ${name}? Bude moci upravovat sady v kurzu.`)) return;
            btn.disabled = true;
            try {
                if (isSet) await ref.delete();
                else await ref.set({ addedBy: currentUser.uid, addedAt: Date.now(), seen: false });
                isSet = !isSet;
                showToast(isSet ? 'Učitel přidán.' : 'Učitel odebrán.');
            } catch (err) {
                console.error('Změna role selhala:', err);
                showToast('Roli se nepodařilo změnit.');
            }
            label();
        });
    });

    // ───────── jednorázové oznámení novému učiteli ─────────
    document.addEventListener('limud:teacher-new', e => {
        const box = document.createElement('div');
        box.className = 'modal';
        box.innerHTML = `
            <div class="modal-card" role="dialog" aria-modal="true" aria-label="Nová role">
                <div class="modal-header"><h3>Jsi učitel</h3></div>
                <p class="subtitle">Byl jsi přidán jako učitel kurzu ${escapeHtml(OFFICIAL_COURSE.name)}. U sad v kurzu teď najdeš v nabídce ⋮ položku „Upravit sadu v kurzu“.</p>
                <button type="button" class="btn-primary full-width">Rozumím</button>
            </div>`;
        box.querySelector('button').addEventListener('click', () => {
            box.remove();
            db.collection('teachers').doc(e.detail).update({ seen: true }).catch(err => console.error(err));
        });
        document.body.append(box);
    });

    // ───────── úprava sady přímo v kurzu ─────────
    const menu = document.getElementById('menu-set-detail');
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'dropdown-item';
    item.textContent = 'Upravit sadu v kurzu';
    menu.prepend(item);

    const canEdit = () => (isTeacher || isDeveloper) && isViewingExternalSet && !isHubFilteredSession
        && !!currentSet && openedCourseSet?.id === currentSet.id;
    item.hidden = true;
    document.getElementById('btn-set-menu').addEventListener('click', () => { item.hidden = !canEdit(); }, true);

    item.addEventListener('click', () => {
        menu.classList.add('hidden');
        if (!canEdit()) return;
        const set = openedCourseSet;
        openSetInCreatorForEdit({ ...set, textbookId: '', folderIds: [] });
        setCourseTargetsHidden(true);
        courseSave = async ({ title, description, cards }) => {
            const data = {
                title,
                description,
                cards: cards.map(c => ({
                    id: c.id || '', term: c.term || '', translation: c.translation || '', context: c.context || '',
                    pos: c.pos || '', binyan: c.binyan || '', gender: c.gender || ''
                })),
                rev: Date.now(),
                editedBy: currentUser.uid
            };
            try {
                await db.collection('courses').doc(OFFICIAL_COURSE.id).collection('sets').doc(set.id).update(data);
            } catch (err) {
                console.error('Uložení do kurzu selhalo:', err);
                showToast('Sadu se nepodařilo uložit. Úpravy zůstaly v editoru.');
                return;
            }
            startNewSetCreator();
            showView('view-kurz');
            showToast('Sada v kurzu upravena.');
        };
    });
})();
