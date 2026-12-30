// === POSLECH SLOVÍČEK ===
// Čte hlasem zařízení. Jazyk si nese sada (set.speechLang), výchozí je angličtina.
(function () {
    if (!('speechSynthesis' in window)) return;
    const LANGS = [['en-US', 'Angličtina'], ['de-DE', 'Němčina'], ['fr-FR', 'Francouzština'], ['es-ES', 'Španělština']];
    const HEBREW = /[\u0590-\u05FF]/;
    const ICON = '<svg class="icon" viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';

    function speak(text) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = currentSet?.speechLang || 'en-US';
        speechSynthesis.cancel();
        speechSynthesis.speak(utterance);
    }

    function button(text) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'speak-btn';
        el.innerHTML = ICON;
        el.setAttribute('aria-label', 'Přehrát slovo');
        el.addEventListener('click', e => { e.stopPropagation(); speak(text); });
        ['pointerdown', 'touchstart', 'keydown'].forEach(type => el.addEventListener(type, e => e.stopPropagation()));
        return el;
    }

    // doplní reproduktor do seznamu slovíček a na stranu kartičky s cizím slovem
    function decorate() {
        document.querySelectorAll('.word-list-term:not([data-speak])').forEach(term => {
            term.dataset.speak = '1';
            const text = term.textContent.trim();
            if (text && !HEBREW.test(text)) term.after(button(text));
        });
        const terms = new Set((currentSet?.cards || []).map(c => String(c.term || '').trim()));
        document.querySelectorAll('.fc-face').forEach(face => {
            const text = face.querySelector('.fc-text')?.textContent.trim();
            if (face.querySelector('.speak-btn') || !text || HEBREW.test(text) || !terms.has(text)) return;
            face.append(button(text));
        });
    }
    new MutationObserver(decorate).observe(document.body, { childList: true, subtree: true });

    // ⋮ sady: jazyk poslechu
    const menu = document.getElementById('menu-set-detail');
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'dropdown-item';
    item.textContent = 'Jazyk poslechu';
    menu.querySelector('[id*="delete"]')?.before(item);
    document.getElementById('btn-set-menu').addEventListener('click', () => {
        item.hidden = isViewingExternalSet || !currentSet;
    }, true);
    item.addEventListener('click', () => {
        menu.classList.add('hidden');
        const set = allSets.find(s => s.id === currentSet?.id);
        if (!set) return;
        const overlay = document.createElement('div');
        overlay.className = 'course-choice';
        const box = overlay.appendChild(document.createElement('div'));
        [...LANGS, [null, 'Zrušit']].forEach(([code, label]) => {
            const option = box.appendChild(document.createElement('button'));
            option.type = 'button';
            option.className = 'course-tile';
            option.textContent = (set.speechLang || 'en-US') === code ? `✓ ${label}` : label;
            option.addEventListener('click', () => {
                overlay.remove();
                if (!code) return;
                set.speechLang = code;
                currentSet.speechLang = code;
                saveSets(allSets);
            });
        });
        document.body.append(overlay);
    });
})();
