// === POSLECH SLOVÍČEK ===
// Čte hlasem zařízení. Jazyk si nese sada (set.speechLang), výchozí je angličtina.
(function () {
    if (!('speechSynthesis' in window)) return;
    const LANGS = [['en-US', 'Angličtina'], ['de-DE', 'Němčina'], ['fr-FR', 'Francouzština'], ['es-ES', 'Španělština']];
    const HEBREW = /[\u0590-\u05FF]/;
    const ICON = '<svg class="icon" viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';

    const style = document.createElement('style');
    style.textContent = `
        .word-list-top.has-speak { display: flex; flex-direction: row; align-items: center; gap: 8px; }
        .word-list-top.has-speak > .word-list-term { order: 0; flex: 1; min-width: 0; margin-right: auto; }
        .word-list-top.has-speak > :not(.word-list-term) { order: 1; flex: none; }
        .word-list-top.has-speak > button.speak-btn { order: 2; margin: -8px -8px -8px 0; }
        button.speak-btn { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 40px; height: 40px; padding: 0; border: 0; background: none; box-shadow: none; color: var(--text-muted); cursor: pointer; -webkit-tap-highlight-color: transparent; }
        button.speak-btn:active { color: var(--primary); }
        .fc-face > button.speak-btn { position: absolute; top: 16px; left: auto; right: 60px; z-index: 2; }
        .fc-face.has-speak .fc-tag { position: absolute; top: 26px; right: 106px; margin: 0; max-width: 35%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .fc-face.has-speak .fc-badge { left: 18px; transform: none; }`;
    document.head.append(style);

    function speak(text, lang) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang || 'en-US';
        speechSynthesis.cancel();
        speechSynthesis.speak(utterance);
    }

    function button(text, lang = currentSet?.speechLang) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'speak-btn';
        el.innerHTML = ICON;
        el.setAttribute('aria-label', 'Přehrát slovo');
        el.addEventListener('click', e => { e.stopPropagation(); speak(text, lang); });
        ['pointerdown', 'touchstart', 'keydown'].forEach(type => el.addEventListener(type, e => e.stopPropagation()));
        return el;
    }

    // doplní reproduktor do seznamu slovíček a na stranu kartičky s cizím slovem
    function decorate() {
        document.querySelectorAll('.word-list-term:not([data-speak])').forEach(term => {
            term.dataset.speak = '1';
            const text = term.textContent.trim();
            if (!text || HEBREW.test(text)) return;
            // reproduktor vždy na konci řádku (v pravém rohu), slovní druh nalevo od něj
            term.parentElement.classList.add('has-speak');
            term.parentElement.append(button(text));
        });
        // v souhrnném opakování má každá kartička jazyk své sady
        const deck = window.LimudCards?.reviewDeck() || currentSet?.cards || [];
        const review = !!window.LimudCards?.reviewDeck();
        const terms = new Map(deck.map(c => [String(c.term || '').trim(), review ? c.speechLang : currentSet?.speechLang]));
        document.querySelectorAll('.fc-face').forEach(face => {
            const text = face.querySelector('.fc-text')?.textContent.trim();
            if (face.querySelector('.speak-btn') || !text || HEBREW.test(text) || !terms.has(text)) return;
            face.classList.add('has-speak');
            face.append(button(text, terms.get(text)));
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