// Specifické nástroje pro hebrejštinu (oddělené pro snadný přenos do Moodlu)

const HebrewTools = {
    // Standardní izraelské rozložení klávesnice (všech 22 písmen + 5 koncových sofit)
    keyboardRows: [
        ['ק', 'ר', 'א', 'ט', 'ו', 'ן', 'ם', 'פ'],
        ['ש', 'ד', 'ג', 'כ', 'ע', 'י', 'ח', 'ל', 'ך', 'ף'],
        ['ז', 'ס', 'ב', 'ה', 'נ', 'מ', 'צ', 'ת', 'ץ']
    ],

    // Odstraní nikud a kantilační značky (ponechá čistá písmena)
    stripNikud(text) {
        return text ? text.replace(/[\u0591-\u05C7]/g, '') : '';
    },

    // Normalizuje text pro férové porovnání (bez nikudu, bez přebytečných mezer)
    normalize(text, isHebrew = true) {
        if (!text) return '';
        let clean = text.trim().replace(/\s+/g, ' ');
        if (isHebrew) {
            clean = this.stripNikud(clean);
        } else {
            clean = clean.toLowerCase();
        }
        return clean;
    },

    // Porovná odpověď uživatele se správným výrazem
    isMatch(userInput, correctTerm, isHebrew = true) {
        return this.normalize(userInput, isHebrew) === this.normalize(correctTerm, isHebrew);
    }
};