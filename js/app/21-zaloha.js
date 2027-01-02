// === ZÁLOHA DAT A VELIKOST DAT (jen čte, do dat nikdy nezapisuje) ===
(() => {
    const LIMIT = 1048576; // 1 MiB = limit jednoho dokumentu ve Firestore
    const button = document.getElementById('btn-download-backup');
    const info = document.getElementById('backup-size-info');
    if (!button || !info) return;

    const encoder = new TextEncoder();
    const textSize = s => encoder.encode(s).length + 1;

    // odhad velikosti podle pravidel Firestore
    function valueSize(v) {
        if (v === null || typeof v === 'boolean') return 1;
        if (typeof v === 'number') return 8;
        if (typeof v === 'string') return textSize(v);
        if (Array.isArray(v)) return v.reduce((sum, x) => sum + valueSize(x), 0);
        if (v && typeof v.toMillis === 'function') return 8;
        return Object.entries(v || {}).reduce((sum, [k, x]) => sum + textSize(k) + valueSize(x), 0);
    }

    const docSize = (data, path) =>
        data ? path.reduce((sum, p) => sum + textSize(p), 16) + valueSize(data) + 32 : 0;

    // načte oba dokumenty přímo ze serveru
    async function readCloud(uid) {
        const server = { source: 'server' };
        const [main, hidden, progress] = await Promise.all([
            db.collection('users').doc(uid).get(server),
            privateDoc(uid).get(server),
            db.collection('users').doc(uid).collection('progress').get(server).catch(() => null)
        ]);
        return {
            profil: main.exists ? main.data() : null,
            skryte: hidden.exists ? hidden.data() : null,
            pokrok: progress ? Object.fromEntries(progress.docs.map(d => [d.id, d.data()])) : null
        };
    }

    function sizeLine(label, bytes) {
        const kb = (bytes / 1024).toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
        const percent = (bytes / LIMIT * 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
        return `${label}: ${kb} KiB z 1024 KiB (${percent} %)`;
    }

    function showSizes(uid, cloud) {
        info.textContent = [
            sizeLine('Hlavní data', docSize(cloud.profil, ['users', uid])),
            sizeLine('Skrytá data', docSize(cloud.skryte, ['users', uid, 'private', 'data']))
        ].join('\n');
    }

    async function refreshSizes() {
        if (!currentUser || !db) return;
        const uid = currentUser.uid;
        info.textContent = 'Zjišťuji velikost dat…';
        try {
            showSizes(uid, await readCloud(uid));
        } catch (err) {
            console.error('Zjištění velikosti selhalo:', err);
            info.textContent = 'Velikost se nepodařilo zjistit. Jsi online?';
        }
    }

    // všechno, co si aplikace ukládá v tomto prohlížeči
    function readBrowserData() {
        const data = {};
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key.startsWith('limud')) data[key] = localStorage.getItem(key);
        }
        return data;
    }

    async function downloadBackup() {
        if (!currentUser || !db) return;
        const uid = currentUser.uid;
        button.disabled = true;
        try {
            const cloud = await readCloud(uid);
            showSizes(uid, cloud);
            const backup = {
                format: 'limud-zaloha',
                verze: 1,
                vytvoreno: new Date().toISOString(),
                uid,
                cloud,
                aplikace: { sets: allSets, folders: allFolders, textbooks: allTextbooks },
                prohlizec: readBrowserData()
            };
            const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `limud-zaloha-${new Date().toLocaleDateString('sv-SE')}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(link.href), 10000);
            showToast('Záloha byla připravena ke stažení.');
        } catch (err) {
            console.error('Záloha selhala:', err);
            showToast('Zálohu se nepodařilo vytvořit. Zkontroluj připojení.');
        } finally {
            button.disabled = false;
        }
    }

    button.addEventListener('click', downloadBackup);
    document.getElementById('btn-open-profile')?.addEventListener('click', refreshSizes);
})();
