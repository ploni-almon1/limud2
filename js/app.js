// === 0. FIREBASE KONFIGURACE ===
const firebaseConfig = {
    apiKey: "AIzaSyDRsqPiUTTyZBlEYOwtDrCCdZQhqmG9_l4",
    authDomain: "limud-ef5f4.firebaseapp.com",
    projectId: "limud-ef5f4",
    storageBucket: "limud-ef5f4.firebasestorage.app",
    messagingSenderId: "510427739786",
    appId: "1:510427739786:web:ab79200fa1ff9294a41f73",
    measurementId: "G-7S7H1HREZW"
};

let auth = null;
let db = null;
let currentUser = null;
let unsubscribeUserDoc = null;
let cloudSyncTimer = null;

if (typeof firebase !== 'undefined') {
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    db = firebase.firestore();
    try { firebase.analytics(); } catch {}
}

// === 1. DATOVÁ VRSTVA (UČEBNICE -> SLOŽKY -> SADY) ===
const STORAGE_KEY = 'limud_sets_v1';
const FOLDERS_STORAGE_KEY = 'limud_folders_v1';
const TEXTBOOKS_STORAGE_KEY = 'limud_textbooks_v1';
const GUEST_DISMISSED_KEY = 'limud_guest_mode_v1';
const LEITNER_MAX_BOX = 4;

let currentUserName = 'Já';
let currentUserPhoto = '';

const DEFAULT_SETS = [
    {
        id: 'demo-he-1',
        title: 'Lekce 1 – Základy (ukázka)',
        author: 'Já',
        lang: 'he',
        textbookId: '',
        lessonLabel: '',
        folderIds: [],
        lastStudied: Date.now(),
        cards: [
            { term: 'שָׁלוֹם', translation: 'ahoj / mír', context: 'שָׁלוֹם, מָה שְׁלוֹמְךָ?', starred: false, leitnerBox: 1, lastReviewed: 0 },
            { term: 'תּוֹדָה', translation: 'děkuji', context: 'תּוֹדָה רַבָּה!', starred: false, leitnerBox: 1, lastReviewed: 0 },
            { term: 'בּוֹקֶר טוֹב', translation: 'dobré ráno', context: 'בּוֹקֶר טוֹב לְכֻלָּם.', starred: false, leitnerBox: 1, lastReviewed: 0 },
            { term: 'סֵפֶר', translation: 'kniha', context: 'זֶה סֵפֶר טוֹב.', starred: false, leitnerBox: 1, lastReviewed: 0 }
        ]
    }
];

function normalizeTextbooksArray(textbooks) {
    if (!Array.isArray(textbooks)) return [];
    return textbooks
        .filter(tb => tb && tb.id && tb.title)
        .map(tb => ({
            id: String(tb.id),
            title: String(tb.title),
            lastOpened: Number(tb.lastOpened) || Date.now()
        }));
}

function normalizeFoldersArray(folders) {
    if (!Array.isArray(folders)) return [];
    return folders
        .filter(f => f && f.id && f.name)
        .map(f => ({
            id: String(f.id),
            name: String(f.name),
            textbookId: f.textbookId ? String(f.textbookId) : '',
            lastOpened: Number(f.lastOpened) || Date.now()
        }));
}

function normalizeSetsArray(sets) {
    if (!Array.isArray(sets)) return [];
    return sets.map(set => {
        if (!Array.isArray(set.folderIds)) {
            set.folderIds = set.folderId ? [set.folderId] : [];
            delete set.folderId;
        }
        if (!set.author) {
            set.author = currentUserName;
        }
        set.textbookId = set.textbookId ? String(set.textbookId) : '';
        set.lessonLabel = set.lessonLabel ? String(set.lessonLabel) : '';
        set.cards = (set.cards || []).map(card => ({
            ...card,
            starred: !!card.starred,
            leitnerBox: Math.min(LEITNER_MAX_BOX, Math.max(1, Number(card.leitnerBox) || 1)),
            lastReviewed: Number(card.lastReviewed) || 0
        }));
        return set;
    });
}

function loadSets() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SETS));
        return DEFAULT_SETS;
    }
    try {
        return normalizeSetsArray(JSON.parse(raw));
    } catch {
        return DEFAULT_SETS;
    }
}

function loadFolders() {
    try {
        return normalizeFoldersArray(JSON.parse(localStorage.getItem(FOLDERS_STORAGE_KEY)) || []);
    } catch {
        return [];
    }
}

function loadTextbooks() {
    try {
        return normalizeTextbooksArray(JSON.parse(localStorage.getItem(TEXTBOOKS_STORAGE_KEY)) || []);
    } catch {
        return [];
    }
}

function scheduleCloudSync() {
    if (!currentUser || !db) return;
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
        const displayName = currentUserName && currentUserName !== 'Já'
            ? currentUserName
            : (currentUser.displayName || (currentUser.email ? currentUser.email.split('@')[0] : 'Uživatel'));
        db.collection('users').doc(currentUser.uid).set({
            uid: currentUser.uid,
            displayName,
            email: currentUser.email || '',
            photoURL: currentUserPhoto || '',
            sets: allSets,
            folders: allFolders,
            textbooks: allTextbooks,
            updatedAt: Date.now()
        }, { merge: true }).catch(err => {
            console.error('Chyba synchronizace:', err);
        });
    }, 400);
}

function saveSets(sets) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sets));
    scheduleCloudSync();
}

function saveFolders(folders) {
    localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folders));
    scheduleCloudSync();
}

function saveTextbooks(textbooks) {
    localStorage.setItem(TEXTBOOKS_STORAGE_KEY, JSON.stringify(textbooks));
    scheduleCloudSync();
}

let allSets = loadSets();
let allFolders = loadFolders();
let allTextbooks = loadTextbooks();

let currentSet = null;
let isViewingExternalSet = false;
let currentTextbook = null;
let currentFolder = null;
let currentPublicProfile = null;
let returnViewFromStudy = 'view-prehled';

let currentCardIndex = 0;
let currentStudyMode = 'list';
let filterStarredOnly = false;
let displayOption = 'both';
let sortOption = 'original';
let isEditMode = false;
let isKeyboardVisible = true;
let draftCards = [];
let editingDraftIndex = null;
let editingSetId = null;
let cachedPublicUsers = [];

// === TOAST OZNÁMENÍ ===
let toastTimer = null;
function showToast(message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 2600);
}

function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, m => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[m]));
}

function getTextbookById(tbId) {
    if (!tbId) return null;
    return allTextbooks.find(tb => tb.id === tbId) || null;
}

function renderAvatarElement(containerEl, name, photoDataUrl) {
    if (!containerEl) return;
    const initial = (name || 'U').charAt(0).toUpperCase();
    if (photoDataUrl) {
        containerEl.innerHTML = `<img src="${photoDataUrl}" alt="${escapeHtml(name || 'Profil')}">`;
    } else {
        containerEl.textContent = initial;
    }
}

// === 1B. UVÍTACÍ OBRAZOVKA, PŘIHLÁŠENÍ A REGISTRACE ===
const authGateEl = document.getElementById('auth-gate');
const authScreenWelcome = document.getElementById('auth-screen-welcome');
const authScreenLogin = document.getElementById('auth-screen-login');
const authScreenRegister = document.getElementById('auth-screen-register');

const loginErrorEl = document.getElementById('login-error');
const registerErrorEl = document.getElementById('register-error');
const profileModal = document.getElementById('profile-modal');
const termsModal = document.getElementById('terms-modal');
const btnOpenProfile = document.getElementById('btn-open-profile');

function openAuthScreen(screenName) {
    if (!authGateEl) return;
    loginErrorEl.classList.add('hidden');
    registerErrorEl.classList.add('hidden');
    authGateEl.classList.remove('hidden');
    authScreenWelcome.classList.toggle('hidden', screenName !== 'welcome');
    authScreenLogin.classList.toggle('hidden', screenName !== 'login');
    authScreenRegister.classList.toggle('hidden', screenName !== 'register');
}

function closeAuthGate() {
    if (authGateEl) authGateEl.classList.add('hidden');
}

document.getElementById('btn-welcome-start').addEventListener('click', () => openAuthScreen('register'));
document.getElementById('btn-welcome-login').addEventListener('click', () => openAuthScreen('login'));
document.getElementById('btn-welcome-guest').addEventListener('click', () => {
    sessionStorage.setItem(GUEST_DISMISSED_KEY, '1');
    closeAuthGate();
});

document.getElementById('btn-login-back').addEventListener('click', () => openAuthScreen('welcome'));
document.getElementById('btn-register-back').addEventListener('click', () => openAuthScreen('welcome'));
document.getElementById('btn-go-register').addEventListener('click', () => openAuthScreen('register'));
document.getElementById('btn-go-login').addEventListener('click', () => openAuthScreen('login'));

document.getElementById('btn-open-terms').addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    termsModal.classList.remove('hidden');
});
document.getElementById('btn-close-terms').addEventListener('click', () => termsModal.classList.add('hidden'));

document.querySelectorAll('[data-toggle-pass]').forEach(btn => {
    btn.addEventListener('click', () => {
        const input = document.getElementById(btn.dataset.togglePass);
        if (!input) return;
        input.type = input.type === 'password' ? 'text' : 'password';
    });
});

function formatFirebaseAuthError(err) {
    if (!err || !err.code) return 'Nepodařilo se dokončit akci. Zkus to prosím znovu.';
    switch (err.code) {
        case 'auth/invalid-credential':
        case 'auth/wrong-password':
        case 'auth/user-not-found':
            return 'Špatný e-mail nebo heslo.';
        case 'auth/email-already-in-use':
            return 'Tento e-mail je už zaregistrovaný.';
        case 'auth/weak-password':
            return 'Heslo musí mít alespoň 6 znaků.';
        case 'auth/invalid-email':
            return 'Zadej platnou e-mailovou adresu.';
        case 'auth/popup-blocked':
            return 'Prohlížeč zablokoval vyskakovací okno Google přihlášení.';
        case 'auth/unauthorized-domain':
            return 'Tato doména zatím není povolená ve Firebase (Authorized domains).';
        case 'auth/operation-not-allowed':
            return 'Přihlášení přes Google není ve Firebase zapnuté.';
        default:
            return 'Chyba přihlášení: ' + err.message;
    }
}

async function handleGoogleAuth(errorTargetEl) {
    if (!auth) return;
    errorTargetEl.classList.add('hidden');
    const provider = new firebase.auth.GoogleAuthProvider();
    try {
        await auth.signInWithPopup(provider);
        closeAuthGate();
        showToast('Přihlášení přes Google úspěšné.');
    } catch (err) {
        if (err.code === 'auth/popup-closed-by-user') return;
        errorTargetEl.textContent = formatFirebaseAuthError(err);
        errorTargetEl.classList.remove('hidden');
    }
}

document.getElementById('btn-google-login').addEventListener('click', () => handleGoogleAuth(loginErrorEl));
document.getElementById('btn-google-register').addEventListener('click', () => handleGoogleAuth(registerErrorEl));

document.getElementById('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!auth) return;
    loginErrorEl.classList.add('hidden');

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;

    try {
        await auth.signInWithEmailAndPassword(email, password);
        document.getElementById('form-login').reset();
        closeAuthGate();
        showToast('Přihlášení úspěšné.');
    } catch (err) {
        loginErrorEl.textContent = formatFirebaseAuthError(err);
        loginErrorEl.classList.remove('hidden');
    }
});

document.getElementById('btn-forgot-password').addEventListener('click', async () => {
    if (!auth) return;
    loginErrorEl.classList.add('hidden');
    const email = document.getElementById('login-email').value.trim();
    if (!email) {
        loginErrorEl.textContent = 'Zadej nejdřív svůj e-mail do pole výše.';
        loginErrorEl.classList.remove('hidden');
        document.getElementById('login-email').focus();
        return;
    }
    try {
        await auth.sendPasswordResetEmail(email);
        showToast('Odkaz pro obnovu hesla byl odeslán na e-mail.');
    } catch (err) {
        loginErrorEl.textContent = formatFirebaseAuthError(err);
        loginErrorEl.classList.remove('hidden');
    }
});

document.getElementById('form-register').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!auth) return;
    registerErrorEl.classList.add('hidden');

    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;
    const confirmPass = document.getElementById('reg-password-confirm').value;
    const agreed = document.getElementById('reg-terms-checkbox').checked;

    if (password !== confirmPass) {
        registerErrorEl.textContent = 'Hesla se neshodují.';
        registerErrorEl.classList.remove('hidden');
        return;
    }
    if (!agreed) {
        registerErrorEl.textContent = 'Pro vytvoření účtu potvrď souhlas se zpracováním údajů a podmínkami.';
        registerErrorEl.classList.remove('hidden');
        return;
    }

    try {
        await auth.createUserWithEmailAndPassword(email, password);
        document.getElementById('form-register').reset();
        closeAuthGate();
        showToast('Účet vytvořen a přihlášen.');
    } catch (err) {
        registerErrorEl.textContent = formatFirebaseAuthError(err);
        registerErrorEl.classList.remove('hidden');
    }
});

// === ÚPRAVA PROFILU, FOTKA A OŘEZ DO KROUŽKU ===
const profileViewPanel = document.getElementById('profile-view-panel');
const profileEditPanel = document.getElementById('profile-edit-panel');
const profileModalTitle = document.getElementById('profile-modal-title');
const editProfileNameInput = document.getElementById('edit-profile-name');
const editProfilePhotoInput = document.getElementById('edit-profile-photo-input');
const editProfileFileName = document.getElementById('edit-profile-file-name');
const photoCropBox = document.getElementById('photo-crop-box');
const cropCanvas = document.getElementById('photo-crop-canvas');
const cropCtx = cropCanvas ? cropCanvas.getContext('2d') : null;
const cropZoomInput = document.getElementById('photo-crop-zoom');

let cropSourceImg = null;
let cropZoom = 1;
let cropOffsetX = 0;
let cropOffsetY = 0;
let isDraggingCrop = false;
let dragStartX = 0;
let dragStartY = 0;
let removePhotoRequested = false;

function drawCropPreview() {
    if (!cropSourceImg || !cropCtx || !cropCanvas) return;
    const w = cropCanvas.width;
    const h = cropCanvas.height;
    cropCtx.clearRect(0, 0, w, h);

    const imgRatio = cropSourceImg.width / cropSourceImg.height;
    let baseW, baseH;
    if (imgRatio > 1) {
        baseH = h;
        baseW = h * imgRatio;
    } else {
        baseW = w;
        baseH = w / imgRatio;
    }

    const drawW = baseW * cropZoom;
    const drawH = baseH * cropZoom;

    const maxOffsetX = Math.max(0, (drawW - w) / 2);
    const maxOffsetY = Math.max(0, (drawH - h) / 2);
    cropOffsetX = Math.max(-maxOffsetX, Math.min(maxOffsetX, cropOffsetX));
    cropOffsetY = Math.max(-maxOffsetY, Math.min(maxOffsetY, cropOffsetY));

    const drawX = (w - drawW) / 2 + cropOffsetX;
    const drawY = (h - drawH) / 2 + cropOffsetY;

    cropCtx.drawImage(cropSourceImg, drawX, drawY, drawW, drawH);
}

function exportCroppedAvatarDataUrl(size = 240) {
    if (!cropSourceImg || !cropCanvas) return currentUserPhoto || '';
    const outCanvas = document.createElement('canvas');
    outCanvas.width = size;
    outCanvas.height = size;
    const outCtx = outCanvas.getContext('2d');

    const imgRatio = cropSourceImg.width / cropSourceImg.height;
    let baseW, baseH;
    if (imgRatio > 1) {
        baseH = size;
        baseW = size * imgRatio;
    } else {
        baseW = size;
        baseH = size / imgRatio;
    }

    const scaleFactor = size / cropCanvas.width;
    const drawW = baseW * cropZoom;
    const drawH = baseH * cropZoom;
    const drawX = (size - drawW) / 2 + (cropOffsetX * scaleFactor);
    const drawY = (size - drawH) / 2 + (cropOffsetY * scaleFactor);

    outCtx.drawImage(cropSourceImg, drawX, drawY, drawW, drawH);
    return outCanvas.toDataURL('image/jpeg', 0.85);
}

if (cropZoomInput) {
    cropZoomInput.addEventListener('input', () => {
        cropZoom = parseFloat(cropZoomInput.value) || 1;
        drawCropPreview();
    });
}

function startCropDrag(clientX, clientY) {
    if (!cropSourceImg) return;
    isDraggingCrop = true;
    dragStartX = clientX - cropOffsetX;
    dragStartY = clientY - cropOffsetY;
}

function moveCropDrag(clientX, clientY) {
    if (!isDraggingCrop) return;
    cropOffsetX = clientX - dragStartX;
    cropOffsetY = clientY - dragStartY;
    drawCropPreview();
}

function endCropDrag() {
    isDraggingCrop = false;
}

if (cropCanvas) {
    cropCanvas.addEventListener('mousedown', (e) => startCropDrag(e.clientX, e.clientY));
    cropCanvas.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
            startCropDrag(e.touches[0].clientX, e.touches[0].clientY);
        }
    }, { passive: true });
}
window.addEventListener('mousemove', (e) => moveCropDrag(e.clientX, e.clientY));
window.addEventListener('mouseup', endCropDrag);
window.addEventListener('touchmove', (e) => {
    if (isDraggingCrop && e.touches.length === 1) {
        moveCropDrag(e.touches[0].clientX, e.touches[0].clientY);
    }
}, { passive: true });
window.addEventListener('touchend', endCropDrag);

const btnPickPhotoFile = document.getElementById('btn-pick-photo-file');
if (btnPickPhotoFile && editProfilePhotoInput) {
    btnPickPhotoFile.addEventListener('click', () => editProfilePhotoInput.click());
    editProfilePhotoInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (editProfileFileName) editProfileFileName.textContent = file.name;
        removePhotoRequested = false;

        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                cropSourceImg = img;
                cropZoom = 1;
                cropOffsetX = 0;
                cropOffsetY = 0;
                if (cropZoomInput) cropZoomInput.value = '1';
                if (photoCropBox) photoCropBox.classList.remove('hidden');
                drawCropPreview();
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

function setProfileEditMode(editing) {
    if (!profileViewPanel || !profileEditPanel) return;
    profileViewPanel.classList.toggle('hidden', editing);
    profileEditPanel.classList.toggle('hidden', !editing);
    if (profileModalTitle) {
        profileModalTitle.textContent = editing ? 'Upravit profil' : 'Můj profil';
    }

    if (editing && editProfileNameInput) {
        editProfileNameInput.value = currentUserName;
        if (editProfilePhotoInput) editProfilePhotoInput.value = '';
        if (editProfileFileName) {
            editProfileFileName.textContent = currentUserPhoto ? 'Aktuální fotka nastavena' : 'Soubor nevybrán';
        }
        removePhotoRequested = false;

        if (currentUserPhoto) {
            const img = new Image();
            img.onload = () => {
                cropSourceImg = img;
                cropZoom = 1;
                cropOffsetX = 0;
                cropOffsetY = 0;
                if (cropZoomInput) cropZoomInput.value = '1';
                if (photoCropBox) photoCropBox.classList.remove('hidden');
                drawCropPreview();
            };
            img.src = currentUserPhoto;
        } else {
            cropSourceImg = null;
            if (photoCropBox) photoCropBox.classList.add('hidden');
        }
    }
}

const btnOpenEditProfile = document.getElementById('btn-open-edit-profile');
if (btnOpenEditProfile) {
    btnOpenEditProfile.addEventListener('click', () => setProfileEditMode(true));
}
const btnCancelEditProfile = document.getElementById('btn-cancel-edit-profile');
if (btnCancelEditProfile) {
    btnCancelEditProfile.addEventListener('click', () => setProfileEditMode(false));
}
const btnRemoveProfilePhoto = document.getElementById('btn-remove-profile-photo');
if (btnRemoveProfilePhoto) {
    btnRemoveProfilePhoto.addEventListener('click', () => {
        removePhotoRequested = true;
        cropSourceImg = null;
        if (editProfilePhotoInput) editProfilePhotoInput.value = '';
        if (editProfileFileName) editProfileFileName.textContent = 'Soubor nevybrán';
        if (photoCropBox) photoCropBox.classList.add('hidden');
        showToast('Fotka bude po uložení odstraněna.');
    });
}
const btnSaveEditProfile = document.getElementById('btn-save-edit-profile');
if (btnSaveEditProfile) {
    btnSaveEditProfile.addEventListener('click', async () => {
        const newName = editProfileNameInput ? editProfileNameInput.value.trim() : '';
        if (!newName) {
            showToast('Zadej prosím své jméno nebo přezdívku.');
            if (editProfileNameInput) editProfileNameInput.focus();
            return;
        }

        currentUserName = newName;
        if (removePhotoRequested) {
            currentUserPhoto = '';
        } else if (cropSourceImg) {
            currentUserPhoto = exportCroppedAvatarDataUrl(240);
        }

        if (currentUser && typeof currentUser.updateProfile === 'function') {
            try {
                await currentUser.updateProfile({ displayName: currentUserName });
            } catch {}
        }

        renderAvatarElement(btnOpenProfile, currentUserName, currentUserPhoto);
        btnOpenProfile.title = currentUserName;
        renderAvatarElement(document.getElementById('profile-avatar-lg'), currentUserName, currentUserPhoto);
        document.getElementById('profile-user-name').textContent = currentUserName;

        scheduleCloudSync();
        setProfileEditMode(false);
        showToast('Profil uložen.');
    });
}

btnOpenProfile.addEventListener('click', () => {
    if (currentUser) {
        setProfileEditMode(false);
        profileModal.classList.remove('hidden');
        loadPublicUsersForSearch();
    } else {
        openAuthScreen('welcome');
    }
});
document.getElementById('btn-close-profile').addEventListener('click', () => profileModal.classList.add('hidden'));

document.getElementById('btn-logout').addEventListener('click', async () => {
    if (!auth) return;
    await auth.signOut();
    sessionStorage.removeItem(GUEST_DISMISSED_KEY);
    profileModal.classList.add('hidden');
    openAuthScreen('welcome');
    showToast('Odhlášeno.');
});

async function handleDeleteAccountFlow() {
    if (!auth || !currentUser) return;
    if (!confirm('Opravdu chceš nevratně odstranit celý svůj profil i všechny sady v cloudu?')) return;

    const uid = currentUser.uid;
    try {
        if (db) {
            await db.collection('users').doc(uid).delete();
        }
        await currentUser.delete();
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(FOLDERS_STORAGE_KEY);
        localStorage.removeItem(TEXTBOOKS_STORAGE_KEY);
        sessionStorage.removeItem(GUEST_DISMISSED_KEY);
        allSets = [];
        allFolders = [];
        allTextbooks = [];
        profileModal.classList.add('hidden');
        openAuthScreen('welcome');
        showToast('Profil byl odstraněn.');
    } catch (err) {
        if (err.code === 'auth/requires-recent-login') {
            alert('Z bezpečnostních důvodů se prosím nejprve odhlas, znovu přihlas a poté profil odstraň.');
        } else {
            showToast('Nepodařilo se odstranit profil: ' + err.message);
        }
    }
}

document.getElementById('btn-delete-account').addEventListener('click', handleDeleteAccountFlow);
const btnDeleteAccountEdit = document.getElementById('btn-delete-account-edit');
if (btnDeleteAccountEdit) {
    btnDeleteAccountEdit.addEventListener('click', handleDeleteAccountFlow);
}

// === 1C. VYHLEDÁVÁNÍ OSTATNÍCH UŽIVATELŮ A JEJICH SAD ===
const searchUsersInput = document.getElementById('search-users-input');
const usersSearchResults = document.getElementById('users-search-results');

async function loadPublicUsersForSearch() {
    if (!db || !usersSearchResults) return;
    try {
        const snapshot = await db.collection('users').limit(50).get();
        cachedPublicUsers = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            if (currentUser && doc.id === currentUser.uid) return;
            const name = data.displayName || (data.email ? data.email.split('@')[0] : 'Uživatel');
            const sets = normalizeSetsArray(data.sets || []);
            cachedPublicUsers.push({
                uid: doc.id,
                displayName: name,
                email: data.email || '',
                photoURL: data.photoURL || '',
                sets
            });
        });
        renderUsersSearchResults(searchUsersInput ? searchUsersInput.value : '');
    } catch (err) {
        console.error('Chyba načítání uživatelů:', err);
        usersSearchResults.innerHTML = '<div class="empty-state" style="font-size: 13px;">Nepodařilo se načíst uživatele.</div>';
    }
}

function renderUsersSearchResults(filter = '') {
    if (!usersSearchResults) return;
    const q = normalizeForSearch(filter);
    usersSearchResults.innerHTML = '';

    const list = cachedPublicUsers.filter(u =>
        !q ||
        normalizeForSearch(u.displayName).includes(q) ||
        normalizeForSearch(u.email).includes(q)
    );

    if (list.length === 0) {
        usersSearchResults.innerHTML = '<div class="empty-state" style="font-size: 13px; padding: 6px 0;">Žádný další uživatel nenalezen.</div>';
        return;
    }

    list.forEach(userObj => {
        const item = document.createElement('div');
        item.className = 'user-result-item';
        const initial = userObj.displayName.charAt(0).toUpperCase();
        const avatarHtml = userObj.photoURL
            ? `<img src="${userObj.photoURL}" alt="${escapeHtml(userObj.displayName)}">`
            : escapeHtml(initial);
        item.innerHTML = `
            <div class="user-result-left">
                <div class="user-result-avatar">${avatarHtml}</div>
                <div>
                    <div class="user-result-name">${escapeHtml(userObj.displayName)}</div>
                    <div class="user-result-sub">${userObj.sets.length} sad slovíček</div>
                </div>
            </div>
            <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
        `;
        item.addEventListener('click', () => {
            profileModal.classList.add('hidden');
            openPublicUserProfile(userObj);
        });
        usersSearchResults.appendChild(item);
    });
}

if (searchUsersInput) {
    searchUsersInput.addEventListener('input', (e) => renderUsersSearchResults(e.target.value));
}

function openPublicUserProfile(userObj) {
    currentPublicProfile = userObj;
    document.getElementById('public-user-title').textContent = userObj.displayName;
    document.getElementById('public-user-meta').textContent = `${userObj.sets.length} sad slovíček`;

    const container = document.getElementById('public-user-sets-list');
    container.innerHTML = '';

    if (userObj.sets.length === 0) {
        container.innerHTML = '<div class="empty-state centered">Tento uživatel zatím nemá žádné veřejné sady.</div>';
    } else {
        userObj.sets.forEach(set => {
            const setCopy = JSON.parse(JSON.stringify(set));
            setCopy.author = userObj.displayName;
            container.appendChild(createExternalSetCardElement(setCopy, 'view-public-user'));
        });
    }

    showView('view-public-user');
}

document.getElementById('btn-public-user-back').addEventListener('click', () => {
    currentPublicProfile = null;
    showView('view-prehled');
});

function createExternalSetCardElement(set, sourceView) {
    const card = document.createElement('div');
    card.className = 'set-card';
    card.innerHTML = `
        <div class="set-card-left">
            <div class="set-icon-box">
                <svg viewBox="0 0 24 24" fill="currentColor" stroke="none">
                    <path d="M12 2 2 7l10 5 10-5-10-5Zm0 12.5L4.3 10.6 2 11.8l10 5 10-5-2.3-1.2-7.7 3.9Zm0 4.5-7.7-3.9L2 16.3l10 5 10-5-2.3-1.2L12 19Z"/>
                </svg>
            </div>
            <div class="set-card-info">
                <h3>${escapeHtml(set.title)}</h3>
                <div class="set-card-meta">
                    <span>Autor: ${escapeHtml(set.author || 'Neznámý')} • ${set.cards.length} slovíček</span>
                </div>
            </div>
        </div>
        <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
    `;

    card.addEventListener('click', () => {
        returnViewFromStudy = sourceView;
        openExternalStudyMode(set);
    });

    return card;
}

function updateProfileUI(user) {
    if (user) {
        const displayName = currentUserName && currentUserName !== 'Já'
            ? currentUserName
            : (user.displayName || (user.email ? user.email.split('@')[0] : 'Uživatel'));
        currentUserName = displayName;

        btnOpenProfile.classList.add('is-logged-in');
        btnOpenProfile.title = displayName;
        renderAvatarElement(btnOpenProfile, displayName, currentUserPhoto);

        renderAvatarElement(document.getElementById('profile-avatar-lg'), displayName, currentUserPhoto);
        document.getElementById('profile-user-name').textContent = displayName;
        document.getElementById('profile-user-email').textContent = user.email || '';
    } else {
        currentUserName = 'Já';
        currentUserPhoto = '';
        btnOpenProfile.textContent = 'Profil';
        btnOpenProfile.classList.remove('is-logged-in');
        btnOpenProfile.title = 'Profil';
    }
}

function refreshActiveViewAfterSync() {
    populateCreateSelectors();
    const activeView = document.querySelector('.view.active');
    if (!activeView) return;
    if (activeView.id === 'view-prehled') renderRecent(document.getElementById('search-home').value);
    else if (activeView.id === 'view-knihovna') renderLibrary(document.getElementById('search-library').value);
    else if (activeView.id === 'view-uceni-hub') populateStudyHub();
    else if (activeView.id === 'view-detail-ucebnice' && currentTextbook) openTextbookDetail(currentTextbook.id);
    else if (activeView.id === 'view-detail-slozky' && currentFolder) openFolderDetail(currentFolder.id);
    else if (activeView.id === 'view-uceni' && currentSet && !isEditMode && !isViewingExternalSet) {
        const updated = allSets.find(s => s.id === currentSet.id);
        if (updated) {
            currentSet = updated;
            document.getElementById('study-set-title').textContent = currentSet.title;
            updateStarredCount();
            renderStudyView();
        }
    }
}

// === 1D. OTEVŘENÍ SDÍLENÉ SADY Z ODKAZU (?share=...) ===
async function checkSharedSetInUrl() {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('share');
    if (!shareId || !db) return;

    try {
        const snap = await db.collection('sharedSets').doc(shareId).get();
        if (!snap.exists) {
            showToast('Sdílená sada nebyla nalezena.');
            return;
        }
        const sharedSet = snap.data();
        sharedSet.cards = Array.isArray(sharedSet.cards) ? sharedSet.cards : [];
        returnViewFromStudy = 'view-prehled';
        closeAuthGate();
        openExternalStudyMode(sharedSet);

        window.history.replaceState({}, document.title, window.location.pathname);
    } catch (err) {
        console.error('Chyba načítání sdílené sady:', err);
        showToast('Nepodařilo se načíst sdílenou sadu.');
    }
}

if (auth) {
    auth.onAuthStateChanged((user) => {
        if (unsubscribeUserDoc) {
            unsubscribeUserDoc();
            unsubscribeUserDoc = null;
        }

        currentUser = user;
        updateProfileUI(user);

        if (user && db) {
            closeAuthGate();
            const docRef = db.collection('users').doc(user.uid);
            const fallbackName = user.displayName || (user.email ? user.email.split('@')[0] : 'Uživatel');

            unsubscribeUserDoc = docRef.onSnapshot((docSnap) => {
                if (docSnap.metadata.hasPendingWrites) return;

                if (docSnap.exists) {
                    const data = docSnap.data();
                    if (data.displayName) currentUserName = data.displayName;
                    if (typeof data.photoURL === 'string') currentUserPhoto = data.photoURL;
                    allSets = normalizeSetsArray(data.sets || []);
                    allFolders = normalizeFoldersArray(data.folders || []);
                    allTextbooks = normalizeTextbooksArray(data.textbooks || []);
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(allSets));
                    localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(allFolders));
                    localStorage.setItem(TEXTBOOKS_STORAGE_KEY, JSON.stringify(allTextbooks));
                    updateProfileUI(user);
                    refreshActiveViewAfterSync();

                    if (!data.displayName) {
                        docRef.set({ uid: user.uid, displayName: fallbackName, email: user.email || '' }, { merge: true }).catch(() => {});
                    }
                } else {
                    allSets.forEach(s => {
                        if (!s.author || s.author === 'Já') s.author = currentUserName;
                    });
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(allSets));
                    docRef.set({
                        uid: user.uid,
                        displayName: fallbackName,
                        email: user.email || '',
                        photoURL: currentUserPhoto || '',
                        sets: allSets,
                        folders: allFolders,
                        textbooks: allTextbooks,
                        updatedAt: Date.now()
                    }).catch(err => console.error('Chyba prvního nahrání:', err));
                }
            }, (err) => {
                console.error('Chyba načítání z cloudu:', err);
            });
        } else if (!sessionStorage.getItem(GUEST_DISMISSED_KEY) && !new URLSearchParams(window.location.search).get('share')) {
            openAuthScreen('welcome');
        }
    });
} else if (!sessionStorage.getItem(GUEST_DISMISSED_KEY)) {
    openAuthScreen('welcome');
}

// === 2. NAVIGACE MEZI OBRAZOVKAMI A ROZBALOVACÍ SHEET '+' ===
const navItems = document.querySelectorAll('.nav-item[data-target]');
const views = document.querySelectorAll('.view');
const bottomNav = document.getElementById('bottom-nav');

const createSheetBackdrop = document.getElementById('create-sheet-backdrop');
const btnNavCreateSheet = document.getElementById('btn-nav-create-sheet');

const entitySheetBackdrop = document.getElementById('entity-create-sheet-backdrop');
const entitySheetHeading = document.getElementById('entity-sheet-heading');
const entitySheetIcon = document.getElementById('entity-sheet-icon');
const entitySheetInput = document.getElementById('entity-sheet-input');
let entitySheetKind = 'textbook'; // 'textbook' | 'folder'

function openCreateSheet() {
    if (!createSheetBackdrop) return;
    createSheetBackdrop.classList.remove('hidden');
}

function closeCreateSheet() {
    if (!createSheetBackdrop) return;
    createSheetBackdrop.classList.add('hidden');
}

function openEntityCreateSheet(kind) {
    entitySheetKind = kind === 'folder' ? 'folder' : 'textbook';
    closeCreateSheet();
    if (!entitySheetBackdrop) return;

    if (entitySheetKind === 'folder') {
        entitySheetHeading.textContent = 'Nová složka';
        entitySheetInput.placeholder = 'Název složky';
        entitySheetIcon.innerHTML = '<svg class="icon" viewBox="0 0 24 24"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>';
    } else {
        entitySheetHeading.textContent = 'Nová učebnice';
        entitySheetInput.placeholder = 'Název učebnice';
        entitySheetIcon.innerHTML = '<svg class="icon" viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>';
    }

    entitySheetInput.value = '';
    entitySheetBackdrop.classList.remove('hidden');
    setTimeout(() => entitySheetInput.focus(), 30);
}

function closeEntityCreateSheet() {
    if (!entitySheetBackdrop) return;
    entitySheetBackdrop.classList.add('hidden');
}

function confirmEntityCreateSheet() {
    const val = entitySheetInput ? entitySheetInput.value.trim() : '';
    if (!val) {
        showToast(entitySheetKind === 'folder' ? 'Zadej název složky.' : 'Zadej název učebnice.');
        if (entitySheetInput) entitySheetInput.focus();
        return;
    }

    if (entitySheetKind === 'folder') {
        allFolders.unshift({ id: 'folder-' + Date.now(), name: val, textbookId: '', lastOpened: Date.now() });
        saveFolders(allFolders);
        closeEntityCreateSheet();
        showToast('Složka vytvořena.');
    } else {
        allTextbooks.unshift({ id: 'tb-' + Date.now(), title: val, lastOpened: Date.now() });
        saveTextbooks(allTextbooks);
        closeEntityCreateSheet();
        showToast('Učebnice vytvořena.');
    }

    populateCreateSelectors();
    const activeView = document.querySelector('.view.active');
    if (activeView && activeView.id === 'view-knihovna') {
        renderLibrary(document.getElementById('search-library').value);
    } else if (activeView && activeView.id === 'view-uceni-hub') {
        populateStudyHub();
    }
}

if (btnNavCreateSheet) {
    btnNavCreateSheet.addEventListener('click', () => {
        const isOpen = createSheetBackdrop && !createSheetBackdrop.classList.contains('hidden');
        if (isOpen) closeCreateSheet();
        else openCreateSheet();
    });
}

document.getElementById('btn-close-create-sheet').addEventListener('click', closeCreateSheet);
if (createSheetBackdrop) {
    createSheetBackdrop.addEventListener('click', (e) => {
        if (e.target === createSheetBackdrop) closeCreateSheet();
    });
}

document.getElementById('btn-sheet-new-set').addEventListener('click', () => {
    closeCreateSheet();
    startNewSetCreator();
    showView('view-vytvorit');
});

document.getElementById('btn-sheet-new-folder').addEventListener('click', () => {
    openEntityCreateSheet('folder');
});

document.getElementById('btn-sheet-new-textbook').addEventListener('click', () => {
    openEntityCreateSheet('textbook');
});

document.getElementById('btn-entity-sheet-cancel').addEventListener('click', closeEntityCreateSheet);
document.getElementById('btn-entity-sheet-confirm').addEventListener('click', confirmEntityCreateSheet);
if (entitySheetInput) {
    entitySheetInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            confirmEntityCreateSheet();
        }
    });
}
if (entitySheetBackdrop) {
    entitySheetBackdrop.addEventListener('click', (e) => {
        if (e.target === entitySheetBackdrop) closeEntityCreateSheet();
    });
}

function showView(viewId) {
    closeCreateSheet();
    views.forEach(v => v.classList.toggle('active', v.id === viewId));
    navItems.forEach(nav => nav.classList.toggle('active', nav.dataset.target === viewId));
    if (btnNavCreateSheet) {
        btnNavCreateSheet.classList.toggle('active', viewId === 'view-vytvorit');
    }

    const hideBottomNav = (
        viewId === 'view-uceni' ||
        viewId === 'view-detail-slozky' ||
        viewId === 'view-detail-ucebnice' ||
        viewId === 'view-public-user'
    );
    bottomNav.style.display = hideBottomNav ? 'none' : 'flex';

    if (viewId === 'view-prehled') renderRecent(document.getElementById('search-home').value);
    if (viewId === 'view-vytvorit') populateCreateSelectors();
    if (viewId === 'view-knihovna') {
        updateLibraryCreateButtons();
        renderLibrary(document.getElementById('search-library').value);
    }
    if (viewId === 'view-uceni-hub') populateStudyHub();
}

navItems.forEach(item => {
    item.addEventListener('click', () => {
        currentTextbook = null;
        currentFolder = null;
        currentPublicProfile = null;
        showView(item.dataset.target);
    });
});

const subTabs = document.querySelectorAll('.sub-tab');
function updateLibraryCreateButtons() {
    const activeTabEl = document.querySelector('.sub-tab.active');
    const activeSub = activeTabEl ? activeTabEl.dataset.subtab : 'ucebnice';
    const btnNewTb = document.getElementById('btn-new-textbook-lib');
    const btnNewFolder = document.getElementById('btn-new-folder-lib');
    if (btnNewTb) btnNewTb.classList.toggle('hidden', activeSub !== 'ucebnice');
    if (btnNewFolder) btnNewFolder.classList.toggle('hidden', activeSub !== 'slozky');
}

subTabs.forEach(tab => {
    tab.addEventListener('click', () => {
        subTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        updateLibraryCreateButtons();
        renderLibrary(document.getElementById('search-library').value);
    });
});

// === 2B. ČTVRTÁ ZÁLOŽKA: UČENÍ – VÝBĚR REŽIMU A ROZSAHU ===
let hubSelectedMode = 'flashcards';
let hubSelectedScope = 'textbook';
let hubSelectedSetIds = new Set();

const hubModeBtns = document.querySelectorAll('.hub-mode-btn');
const hubScopeTabs = document.querySelectorAll('.hub-scope-tab');
const hubPanelTextbook = document.getElementById('hub-panel-textbook');
const hubPanelFolder = document.getElementById('hub-panel-folder');
const hubPanelSet = document.getElementById('hub-panel-set');
const hubTextbookSelect = document.getElementById('hub-textbook-select');
const hubLessonsBox = document.getElementById('hub-lessons-box');
const hubLessonsList = document.getElementById('hub-lessons-list');
const hubFolderSelect = document.getElementById('hub-folder-select');
const hubSetSelect = document.getElementById('hub-set-select');
const hubSelectionSummary = document.getElementById('hub-selection-summary');

function getSetsForTextbookSorted(tbId) {
    return allSets
        .filter(s => s.textbookId === tbId)
        .sort((a, b) => (a.lessonLabel || a.title).localeCompare((b.lessonLabel || b.title), 'cs', { numeric: true }));
}

function renderHubLessonsForSelectedTextbook() {
    if (!hubTextbookSelect || !hubLessonsBox || !hubLessonsList) return;
    const tbId = hubTextbookSelect.value;

    if (!tbId) {
        hubLessonsBox.classList.add('hidden');
        hubLessonsList.innerHTML = '';
        hubSelectedSetIds.clear();
        updateHubSummary();
        return;
    }

    hubLessonsBox.classList.remove('hidden');
    const setsInTb = getSetsForTextbookSorted(tbId);
    hubLessonsList.innerHTML = '';

    if (setsInTb.length === 0) {
        hubLessonsList.innerHTML = '<div class="empty-state" style="padding: 8px 0;">V této učebnici zatím nejsou žádné lekce ani sady.</div>';
        hubSelectedSetIds.clear();
        updateHubSummary();
        return;
    }

    setsInTb.forEach(set => {
        const label = document.createElement('label');
        label.className = 'modal-choice-item';
        const checked = hubSelectedSetIds.has(set.id) ? 'checked' : '';
        const lessonPrefix = set.lessonLabel ? `${set.lessonLabel} – ` : '';
        label.innerHTML = `
            <input type="checkbox" value="${set.id}" ${checked}>
            <span>${escapeHtml(lessonPrefix + set.title)}</span>
            <span class="hub-lesson-meta">${set.cards.length} slovíček</span>
        `;
        const cb = label.querySelector('input[type="checkbox"]');
        cb.addEventListener('change', () => {
            if (cb.checked) hubSelectedSetIds.add(set.id);
            else hubSelectedSetIds.delete(set.id);
            updateHubSummary();
        });
        hubLessonsList.appendChild(label);
    });

    updateHubSummary();
}

function getHubResolvedSets() {
    if (hubSelectedScope === 'textbook') {
        const tbId = hubTextbookSelect ? hubTextbookSelect.value : '';
        if (!tbId) return [];
        const setsInTb = getSetsForTextbookSorted(tbId);
        return setsInTb.filter(s => hubSelectedSetIds.has(s.id));
    }

    if (hubSelectedScope === 'folder') {
        const folderId = hubFolderSelect ? hubFolderSelect.value : '';
        if (!folderId) return [];
        return allSets.filter(s => (s.folderIds || []).includes(folderId));
    }

    if (hubSelectedScope === 'set') {
        const setId = hubSetSelect ? hubSetSelect.value : '';
        if (!setId) return [];
        const found = allSets.find(s => s.id === setId);
        return found ? [found] : [];
    }

    return [];
}

function updateHubSummary() {
    if (!hubSelectionSummary) return;
    const chosenSets = getHubResolvedSets();
    const totalCards = chosenSets.reduce((sum, s) => sum + (Array.isArray(s.cards) ? s.cards.length : 0), 0);
    hubSelectionSummary.textContent = `Vybráno: ${chosenSets.length} sad / lekcí • ${totalCards} slovíček`;
}

function populateStudyHub() {
    if (hubTextbookSelect) {
        const prevTb = hubTextbookSelect.value;
        hubTextbookSelect.innerHTML = '<option value="">-- Vyber učebnici --</option>';
        allTextbooks.forEach(tb => {
            const opt = document.createElement('option');
            opt.value = tb.id;
            opt.textContent = tb.title;
            hubTextbookSelect.appendChild(opt);
        });
        if (allTextbooks.some(tb => tb.id === prevTb)) {
            hubTextbookSelect.value = prevTb;
        } else if (allTextbooks.length > 0 && !hubTextbookSelect.value) {
            hubTextbookSelect.value = allTextbooks[0].id;
            hubSelectedSetIds = new Set(getSetsForTextbookSorted(allTextbooks[0].id).map(s => s.id));
        }
        renderHubLessonsForSelectedTextbook();
    }

    if (hubFolderSelect) {
        const prevFolder = hubFolderSelect.value;
        hubFolderSelect.innerHTML = '<option value="">-- Vyber složku --</option>';
        allFolders.forEach(f => {
            const opt = document.createElement('option');
            opt.value = f.id;
            opt.textContent = f.name;
            hubFolderSelect.appendChild(opt);
        });
        if (allFolders.some(f => f.id === prevFolder)) {
            hubFolderSelect.value = prevFolder;
        }
    }

    if (hubSetSelect) {
        const prevSet = hubSetSelect.value;
        hubSetSelect.innerHTML = '<option value="">-- Vyber sadu --</option>';
        allSets.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.id;
            opt.textContent = s.title;
            hubSetSelect.appendChild(opt);
        });
        if (allSets.some(s => s.id === prevSet)) {
            hubSetSelect.value = prevSet;
        }
    }

    updateHubSummary();
}

hubModeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        hubSelectedMode = btn.dataset.hubMode;
        hubModeBtns.forEach(b => b.classList.toggle('active', b === btn));
    });
});

hubScopeTabs.forEach(tab => {
    tab.addEventListener('click', () => {
        hubSelectedScope = tab.dataset.scope;
        hubScopeTabs.forEach(t => t.classList.toggle('active', t === tab));
        hubPanelTextbook.classList.toggle('hidden', hubSelectedScope !== 'textbook');
        hubPanelFolder.classList.toggle('hidden', hubSelectedScope !== 'folder');
        hubPanelSet.classList.toggle('hidden', hubSelectedScope !== 'set');
        updateHubSummary();
    });
});

if (hubTextbookSelect) {
    hubTextbookSelect.addEventListener('change', () => {
        const tbId = hubTextbookSelect.value;
        hubSelectedSetIds = new Set(getSetsForTextbookSorted(tbId).map(s => s.id));
        renderHubLessonsForSelectedTextbook();
    });
}

document.getElementById('btn-hub-select-all').addEventListener('click', () => {
    const tbId = hubTextbookSelect ? hubTextbookSelect.value : '';
    if (!tbId) return;
    hubSelectedSetIds = new Set(getSetsForTextbookSorted(tbId).map(s => s.id));
    renderHubLessonsForSelectedTextbook();
});

document.getElementById('btn-hub-clear-all').addEventListener('click', () => {
    hubSelectedSetIds.clear();
    renderHubLessonsForSelectedTextbook();
});

if (hubFolderSelect) hubFolderSelect.addEventListener('change', updateHubSummary);
if (hubSetSelect) hubSetSelect.addEventListener('change', updateHubSummary);

document.getElementById('btn-hub-start').addEventListener('click', () => {
    const chosenSets = getHubResolvedSets();
    const mergedCards = [];
    let combinedTitle = '';

    if (hubSelectedScope === 'textbook') {
        const tb = getTextbookById(hubTextbookSelect ? hubTextbookSelect.value : '');
        const allInTb = tb ? getSetsForTextbookSorted(tb.id) : [];
        const isWholeBook = tb && chosenSets.length === allInTb.length && allInTb.length > 0;
        combinedTitle = tb
            ? (isWholeBook ? `${tb.title} – celá učebnice` : `${tb.title} (${chosenSets.length} vybraných lekcí/sad)`)
            : 'Výběr z učebnice';
    } else if (hubSelectedScope === 'folder') {
        const folder = allFolders.find(f => f.id === (hubFolderSelect ? hubFolderSelect.value : ''));
        combinedTitle = folder ? `Složka: ${folder.name}` : 'Výběr ze složky';
    } else if (hubSelectedScope === 'set') {
        combinedTitle = chosenSets[0] ? chosenSets[0].title : 'Sada';
    }

    chosenSets.forEach(s => {
        (s.cards || []).forEach(c => {
            mergedCards.push({
                term: c.term,
                translation: c.translation,
                context: c.context || '',
                starred: !!c.starred,
                leitnerBox: Math.min(LEITNER_MAX_BOX, Math.max(1, Number(c.leitnerBox) || 1)),
                lastReviewed: Number(c.lastReviewed) || 0
            });
        });
    });

    if (mergedCards.length === 0) {
        showToast('Vyber rozsah, který obsahuje alespoň jedno slovíčko.');
        return;
    }

    const sessionLang = (chosenSets[0] && chosenSets[0].lang) ? chosenSets[0].lang : 'he';
    const sessionSet = {
        id: 'hub-session-' + Date.now(),
        title: combinedTitle,
        author: currentUserName,
        lang: sessionLang,
        textbookId: '',
        lessonLabel: '',
        folderIds: [],
        lastStudied: Date.now(),
        cards: mergedCards
    };

    returnViewFromStudy = 'view-uceni-hub';
    openExternalStudyMode(sessionSet);

    if (hubSelectedMode === 'flashcards') {
        setStudyMode('flashcards');
    } else if (hubSelectedMode === 'learn') {
        setStudyMode('typing');
    } else if (hubSelectedMode === 'test') {
        setStudyMode('typing');
        showToast('Režim Test – odpověz na zobrazená slovíčka.');
    }
});

// === 3. VYKRESLOVÁNÍ UČEBNIC, SLOŽEK A SAD + VYHLEDÁVÁNÍ ===
function normalizeForSearch(text) {
    if (!text) return '';
    return text
        .normalize('NFD')
        .replace(/[\u0591-\u05C7\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function setMatchesQuery(set, normalizedQuery) {
    if (!normalizedQuery) return true;
    if (normalizeForSearch(set.title).includes(normalizedQuery)) return true;
    if (normalizeForSearch(set.lessonLabel).includes(normalizedQuery)) return true;
    const tb = getTextbookById(set.textbookId);
    if (tb && normalizeForSearch(tb.title).includes(normalizedQuery)) return true;
    return set.cards.some(c =>
        normalizeForSearch(c.term).includes(normalizedQuery) ||
        normalizeForSearch(c.translation).includes(normalizedQuery) ||
        normalizeForSearch(c.context).includes(normalizedQuery)
    );
}

function createTextbookCardElement(tb) {
    const setsCount = allSets.filter(s => s.textbookId === tb.id).length;
    const foldersCount = allFolders.filter(f => f.textbookId === tb.id).length;
    const parts = [`${setsCount} sad`];
    if (foldersCount > 0) parts.push(`${foldersCount} složek`);

    const card = document.createElement('div');
    card.className = 'set-card';
    card.innerHTML = `
        <div class="set-card-left">
            <div class="textbook-icon-box">
                <svg class="icon" viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
            </div>
            <div class="set-card-info">
                <h3>${escapeHtml(tb.title)}</h3>
                <div class="set-card-meta"><span>${parts.join(' • ')}</span></div>
            </div>
        </div>
        <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
    `;
    card.addEventListener('click', () => openTextbookDetail(tb.id));
    return card;
}

function createSetCardElement(set, sourceView = 'view-prehled') {
    const card = document.createElement('div');
    card.className = 'set-card';
    const tb = getTextbookById(set.textbookId);

    let tagsHtml = '';
    if (tb) {
        const label = set.lessonLabel
            ? `${tb.title} • ${set.lessonLabel}`
            : tb.title;
        tagsHtml += `<span class="set-tag-pill">${escapeHtml(label)}</span>`;
    }

    card.innerHTML = `
        <div class="set-card-left">
            <div class="set-icon-box">
                <svg viewBox="0 0 24 24" fill="currentColor" stroke="none">
                    <path d="M12 2 2 7l10 5 10-5-10-5Zm0 12.5L4.3 10.6 2 11.8l10 5 10-5-2.3-1.2-7.7 3.9Zm0 4.5-7.7-3.9L2 16.3l10 5 10-5-2.3-1.2L12 19Z"/>
                </svg>
            </div>
            <div class="set-card-info">
                <h3>${escapeHtml(set.title)}</h3>
                <div class="set-card-meta">
                    ${tagsHtml}
                    <span>${set.cards.length} slovíček</span>
                </div>
            </div>
        </div>
        <button class="icon-btn delete-btn" title="Smazat sadu" aria-label="Smazat sadu">
            <svg class="icon" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
        </button>
    `;

    card.addEventListener('click', (e) => {
        if (e.target.closest('.delete-btn')) {
            e.stopPropagation();
            if (confirm(`Opravdu chceš smazat sadu "${set.title}"?`)) {
                allSets = allSets.filter(s => s.id !== set.id);
                saveSets(allSets);
                showToast('Sada smazána.');
                if (sourceView === 'view-detail-slozky' && currentFolder) openFolderDetail(currentFolder.id);
                else if (sourceView === 'view-detail-ucebnice' && currentTextbook) openTextbookDetail(currentTextbook.id);
                else { renderRecent(); renderLibrary(); }
            }
            return;
        }
        returnViewFromStudy = sourceView;
        openStudyMode(set.id);
    });

    return card;
}

function createFolderCardElement(folder, sourceView = 'view-knihovna') {
    const count = allSets.filter(s => s.folderIds.includes(folder.id)).length;
    const tb = getTextbookById(folder.textbookId);
    const tagHtml = tb ? `<span class="set-tag-pill">${escapeHtml(tb.title)}</span>` : '';

    const card = document.createElement('div');
    card.className = 'set-card';
    card.innerHTML = `
        <div class="set-card-left">
            <div class="folder-icon-box">
                <svg class="icon" viewBox="0 0 24 24"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
            </div>
            <div class="set-card-info">
                <h3>${escapeHtml(folder.name)}</h3>
                <div class="set-card-meta">${tagHtml}<span>${count} sad</span></div>
            </div>
        </div>
        <svg class="icon" viewBox="0 0 24 24" style="color: var(--text-muted);"><path d="m9 18 6-6-6-6"/></svg>
    `;
    card.addEventListener('click', () => openFolderDetail(folder.id, sourceView));
    return card;
}

function renderRecent(filter = '') {
    const container = document.getElementById('recent-list');
    container.innerHTML = '';

    const query = normalizeForSearch(filter);
    const matchedTextbooks = query
        ? allTextbooks.filter(tb => normalizeForSearch(tb.title).includes(query))
        : [];
    const matchedFolders = query
        ? allFolders.filter(f => normalizeForSearch(f.name).includes(query))
        : [];
    const matchedSets = allSets
        .filter(s => setMatchesQuery(s, query))
        .sort((a, b) => (b.lastStudied || 0) - (a.lastStudied || 0));

    if (matchedTextbooks.length === 0 && matchedFolders.length === 0 && matchedSets.length === 0) {
        container.innerHTML = '<div class="empty-state">Žádné sady k zobrazení.</div>';
        return;
    }

    matchedTextbooks.forEach(tb => container.appendChild(createTextbookCardElement(tb)));
    matchedFolders.forEach(folder => container.appendChild(createFolderCardElement(folder, 'view-prehled')));
    matchedSets.forEach(set => container.appendChild(createSetCardElement(set, 'view-prehled')));
}

function renderLibrary(filter = '') {
    const container = document.getElementById('library-content');
    const activeTab = document.querySelector('.sub-tab.active').dataset.subtab;
    const query = normalizeForSearch(filter);
    container.innerHTML = '';

    if (activeTab === 'ucebnice') {
        const filteredTextbooks = allTextbooks.filter(tb => normalizeForSearch(tb.title).includes(query));
        if (filteredTextbooks.length === 0) {
            container.innerHTML = '<div class="empty-state centered">Zatím nemáš žádné učebnice. Vytvoř si první tlačítkem nahoře.</div>';
            return;
        }
        filteredTextbooks.forEach(tb => container.appendChild(createTextbookCardElement(tb)));
        return;
    }

    if (activeTab === 'slozky') {
        const filteredFolders = allFolders.filter(f => normalizeForSearch(f.name).includes(query));
        if (filteredFolders.length === 0) {
            container.innerHTML = '<div class="empty-state centered">Zatím nemáš žádné složky. Vytvoř si první tlačítkem nahoře.</div>';
            return;
        }
        filteredFolders.forEach(folder => container.appendChild(createFolderCardElement(folder, 'view-knihovna')));
        return;
    }

    const filteredSets = allSets.filter(s => setMatchesQuery(s, query));
    if (filteredSets.length === 0) {
        container.innerHTML = '<div class="empty-state centered">Tvoje knihovna sad je prázdná.</div>';
        return;
    }
    filteredSets.forEach(set => container.appendChild(createSetCardElement(set, 'view-knihovna')));
}

document.getElementById('search-home').addEventListener('input', (e) => renderRecent(e.target.value));
document.getElementById('search-library').addEventListener('input', (e) => renderLibrary(e.target.value));

document.getElementById('btn-new-textbook-lib').addEventListener('click', () => openEntityCreateSheet('textbook'));
document.getElementById('btn-new-folder-lib').addEventListener('click', () => openEntityCreateSheet('folder'));

// === 3A. DETAIL UČEBNICE ===
function openTextbookDetail(textbookId) {
    currentTextbook = allTextbooks.find(tb => tb.id === textbookId);
    if (!currentTextbook) return;

    currentTextbook.lastOpened = Date.now();
    saveTextbooks(allTextbooks);

    const setsInTb = getSetsForTextbookSorted(currentTextbook.id);
    const foldersInTb = allFolders.filter(f => f.textbookId === currentTextbook.id);

    document.getElementById('textbook-detail-title').textContent = currentTextbook.title;
    document.getElementById('textbook-detail-meta').textContent =
        `${setsInTb.length} lekcí / sad • ${foldersInTb.length} složek`;

    const setsContainer = document.getElementById('textbook-sets-list');
    setsContainer.innerHTML = '';
    if (setsInTb.length === 0) {
        setsContainer.innerHTML = '<div class="empty-state">Zatím tu nejsou žádné sady. Přiřaď je při vytváření nebo v detailu sady.</div>';
    } else {
        setsInTb.forEach(set => setsContainer.appendChild(createSetCardElement(set, 'view-detail-ucebnice')));
    }

    const foldersContainer = document.getElementById('textbook-folders-list');
    foldersContainer.innerHTML = '';
    if (foldersInTb.length === 0) {
        foldersContainer.innerHTML = '<div class="empty-state">Žádné složky přiřazené k této učebnici.</div>';
    } else {
        foldersInTb.forEach(f => foldersContainer.appendChild(createFolderCardElement(f, 'view-detail-ucebnice')));
    }

    showView('view-detail-ucebnice');
}

document.getElementById('btn-textbook-back').addEventListener('click', () => {
    currentTextbook = null;
    showView('view-knihovna');
});

document.getElementById('btn-textbook-rename').addEventListener('click', () => {
    if (!currentTextbook) return;
    const newTitle = prompt('Nový název učebnice:', currentTextbook.title);
    if (!newTitle || !newTitle.trim()) return;
    currentTextbook.title = newTitle.trim();
    saveTextbooks(allTextbooks);
    document.getElementById('textbook-detail-title').textContent = currentTextbook.title;
    showToast('Učebnice přejmenována.');
});

document.getElementById('btn-textbook-delete').addEventListener('click', () => {
    if (!currentTextbook) return;
    if (!confirm(`Opravdu smazat učebnici "${currentTextbook.title}"? Sady a složky zůstanou zachované.`)) return;

    allSets.forEach(s => {
        if (s.textbookId === currentTextbook.id) {
            s.textbookId = '';
            s.lessonLabel = '';
        }
    });
    allFolders.forEach(f => {
        if (f.textbookId === currentTextbook.id) {
            f.textbookId = '';
        }
    });
    allTextbooks = allTextbooks.filter(tb => tb.id !== currentTextbook.id);
    saveSets(allSets);
    saveFolders(allFolders);
    saveTextbooks(allTextbooks);
    currentTextbook = null;
    showToast('Učebnice smazána.');
    showView('view-knihovna');
});

// === 3B. DETAIL SLOŽKY ===
let returnViewFromFolder = 'view-knihovna';

function openFolderDetail(folderId, backView = 'view-knihovna') {
    currentFolder = allFolders.find(f => f.id === folderId);
    if (!currentFolder) return;
    returnViewFromFolder = backView;

    currentFolder.lastOpened = Date.now();
    saveFolders(allFolders);

    const setsInFolder = allSets.filter(s => s.folderIds.includes(currentFolder.id));
    document.getElementById('folder-detail-title').textContent = currentFolder.name;
    document.getElementById('folder-detail-count').textContent = `${setsInFolder.length} sad`;

    const container = document.getElementById('folder-sets-list');
    container.innerHTML = '';
    if (setsInFolder.length === 0) {
        container.innerHTML = '<div class="empty-state centered">Tato složka je prázdná. Přidej do ní sady přes menu vpravo nahoře.</div>';
    } else {
        setsInFolder.forEach(set => container.appendChild(createSetCardElement(set, 'view-detail-slozky')));
    }

    showView('view-detail-slozky');
}

document.getElementById('btn-folder-back').addEventListener('click', () => {
    currentFolder = null;
    if (returnViewFromFolder === 'view-detail-ucebnice' && currentTextbook) {
        openTextbookDetail(currentTextbook.id);
    } else {
        showView('view-knihovna');
    }
});

document.getElementById('btn-folder-rename').addEventListener('click', () => {
    if (!currentFolder) return;
    const newName = prompt('Nový název složky:', currentFolder.name);
    if (!newName || !newName.trim()) return;
    currentFolder.name = newName.trim();
    saveFolders(allFolders);
    document.getElementById('folder-detail-title').textContent = currentFolder.name;
    showToast('Složka přejmenována.');
});

document.getElementById('btn-folder-delete').addEventListener('click', () => {
    if (!currentFolder) return;
    if (!confirm(`Opravdu smazat složku "${currentFolder.name}"? Sady v ní zůstanou v Knihovně.`)) return;

    allSets.forEach(s => {
        s.folderIds = s.folderIds.filter(id => id !== currentFolder.id);
    });
    allFolders = allFolders.filter(f => f.id !== currentFolder.id);
    saveSets(allSets);
    saveFolders(allFolders);
    currentFolder = null;
    showToast('Složka smazána.');
    showView('view-knihovna');
});

const folderSetsModal = document.getElementById('folder-sets-modal');
document.getElementById('btn-folder-manage-sets').addEventListener('click', () => {
    if (!currentFolder) return;
    const list = document.getElementById('folder-sets-choice-list');
    list.innerHTML = '';

    if (allSets.length === 0) {
        list.innerHTML = '<div class="empty-state">Nemáš žádné sady.</div>';
    } else {
        allSets.forEach(set => {
            const label = document.createElement('label');
            label.className = 'modal-choice-item';
            const checked = set.folderIds.includes(currentFolder.id) ? 'checked' : '';
            label.innerHTML = `<input type="checkbox" value="${set.id}" ${checked}><span>${escapeHtml(set.title)}</span>`;
            list.appendChild(label);
        });
    }
    folderSetsModal.classList.remove('hidden');
});

document.getElementById('btn-close-folder-sets').addEventListener('click', () => folderSetsModal.classList.add('hidden'));
document.getElementById('btn-save-folder-sets').addEventListener('click', () => {
    if (!currentFolder) return;
    document.querySelectorAll('#folder-sets-choice-list input[type="checkbox"]').forEach(cb => {
        const set = allSets.find(s => s.id === cb.value);
        if (!set) return;
        const hasFolder = set.folderIds.includes(currentFolder.id);
        if (cb.checked && !hasFolder) {
            set.folderIds.push(currentFolder.id);
        } else if (!cb.checked && hasFolder) {
            set.folderIds = set.folderIds.filter(id => id !== currentFolder.id);
        }
    });
    saveSets(allSets);
    folderSetsModal.classList.add('hidden');
    openFolderDetail(currentFolder.id, returnViewFromFolder);
    showToast('Složka aktualizována.');
});

// === 4. VYTVOŘIT / UPRAVIT SADU: MANUÁLNĚ / IMPORT, BUBLINY UČEBNICE / SLOŽKA, ŘADA SLOVÍČEK A EDIT ===
const creatorPageTitle = document.getElementById('creator-page-title');
const creatorPageSubtitle = document.getElementById('creator-page-subtitle');
const btnCancelEditSet = document.getElementById('btn-cancel-edit-set');

const setTitleInput = document.getElementById('set-title');
const setLangSelect = document.getElementById('set-lang');

const btnToggleBubbleTextbook = document.getElementById('btn-toggle-bubble-textbook');
const btnToggleBubbleFolder = document.getElementById('btn-toggle-bubble-folder');
const bubbleTextbookPanel = document.getElementById('bubble-textbook-panel');
const bubbleFolderPanel = document.getElementById('bubble-folder-panel');

const setTextbookSelect = document.getElementById('set-textbook-select');
const setLessonInput = document.getElementById('set-lesson-input');
const setFolderSelect = document.getElementById('set-folder-select');

const creatorTabs = document.querySelectorAll('.creator-mode-tab');
const panelCreatorManual = document.getElementById('panel-creator-manual');
const panelCreatorImport = document.getElementById('panel-creator-import');

const manualTermInput = document.getElementById('manual-term');
const manualTranslationInput = document.getElementById('manual-translation');
const bulkInput = document.getElementById('bulk-import-input');
const importFeedback = document.getElementById('import-feedback');
const btnSaveSet = document.getElementById('btn-save-set');

let isBubbleTextbookActive = false;
let isBubbleFolderActive = false;
let pendingEntityAutoSelect = null;

function setBubbleState(kind, active) {
    if (kind === 'textbook') {
        isBubbleTextbookActive = !!active;
        if (btnToggleBubbleTextbook) {
            btnToggleBubbleTextbook.classList.toggle('is-active', isBubbleTextbookActive);
            btnToggleBubbleTextbook.setAttribute('aria-pressed', String(isBubbleTextbookActive));
        }
        if (bubbleTextbookPanel) {
            bubbleTextbookPanel.classList.toggle('hidden', !isBubbleTextbookActive);
        }
        if (!isBubbleTextbookActive) {
            if (setTextbookSelect) setTextbookSelect.value = '';
            if (setLessonInput) setLessonInput.value = '';
        }
    } else if (kind === 'folder') {
        isBubbleFolderActive = !!active;
        if (btnToggleBubbleFolder) {
            btnToggleBubbleFolder.classList.toggle('is-active', isBubbleFolderActive);
            btnToggleBubbleFolder.setAttribute('aria-pressed', String(isBubbleFolderActive));
        }
        if (bubbleFolderPanel) {
            bubbleFolderPanel.classList.toggle('hidden', !isBubbleFolderActive);
        }
        if (!isBubbleFolderActive) {
            if (setFolderSelect) setFolderSelect.value = '';
        }
    }
}

if (btnToggleBubbleTextbook) {
    btnToggleBubbleTextbook.addEventListener('click', () => {
        setBubbleState('textbook', !isBubbleTextbookActive);
    });
}

if (btnToggleBubbleFolder) {
    btnToggleBubbleFolder.addEventListener('click', () => {
        setBubbleState('folder', !isBubbleFolderActive);
    });
}

const origConfirmEntityCreateSheet = confirmEntityCreateSheet;
confirmEntityCreateSheet = function () {
    const activeView = document.querySelector('.view.active');
    const isInCreator = activeView && activeView.id === 'view-vytvorit';
    pendingEntityAutoSelect = isInCreator ? entitySheetKind : null;

    const prevTextbooksLen = allTextbooks.length;
    const prevFoldersLen = allFolders.length;

    origConfirmEntityCreateSheet();

    if (pendingEntityAutoSelect === 'textbook' && allTextbooks.length > prevTextbooksLen) {
        const newestTb = allTextbooks[0];
        setBubbleState('textbook', true);
        populateCreateSelectors(newestTb.id, null);
    } else if (pendingEntityAutoSelect === 'folder' && allFolders.length > prevFoldersLen) {
        const newestFolder = allFolders[0];
        setBubbleState('folder', true);
        populateCreateSelectors(null, newestFolder.id);
    }
    pendingEntityAutoSelect = null;
};

function setCreatorInputMode(tabName) {
    creatorTabs.forEach(t => t.classList.toggle('active', t.dataset.creatorTab === tabName));
    if (panelCreatorManual) panelCreatorManual.classList.toggle('hidden', tabName !== 'manual');
    if (panelCreatorImport) panelCreatorImport.classList.toggle('hidden', tabName !== 'import');
}

creatorTabs.forEach(tab => {
    tab.addEventListener('click', () => setCreatorInputMode(tab.dataset.creatorTab));
});

function startNewSetCreator() {
    editingSetId = null;
    editingDraftIndex = null;
    draftCards = [];
    if (creatorPageTitle) creatorPageTitle.textContent = 'Vytvořit sadu';
    if (creatorPageSubtitle) creatorPageSubtitle.textContent = 'Vyber režim zadávání a upravuj slovíčka v řadě níže.';
    if (btnCancelEditSet) btnCancelEditSet.classList.add('hidden');
    if (btnSaveSet) btnSaveSet.textContent = 'Uložit sadu';
    if (setTitleInput) setTitleInput.value = '';
    if (setLessonInput) setLessonInput.value = '';
    if (bulkInput) bulkInput.value = '';
    if (importFeedback) importFeedback.textContent = '';
    setBubbleState('textbook', false);
    setBubbleState('folder', false);
    populateCreateSelectors('', '');
    renderDraftList();
}

function openSetInCreatorForEdit(setObj) {
    if (!setObj) return;
    editingSetId = setObj.id;
    editingDraftIndex = null;
    draftCards = (setObj.cards || []).map(c => ({ ...c }));

    if (creatorPageTitle) creatorPageTitle.textContent = 'Upravit sadu';
    if (creatorPageSubtitle) creatorPageSubtitle.textContent = 'Uprav název, bubliny nebo klikni na slovíčko v řadě.';
    if (btnCancelEditSet) btnCancelEditSet.classList.remove('hidden');
    if (btnSaveSet) btnSaveSet.textContent = 'Uložit změny';

    const hasTb = !!setObj.textbookId;
    const firstFolderId = (setObj.folderIds && setObj.folderIds[0]) ? setObj.folderIds[0] : '';
    const hasFolder = !!firstFolderId;

    setBubbleState('textbook', hasTb);
    setBubbleState('folder', hasFolder);
    populateCreateSelectors(setObj.textbookId || '', firstFolderId);

    if (setTitleInput) setTitleInput.value = setObj.title || '';
    if (setLangSelect) {
        setLangSelect.value = setObj.lang || 'he';
        manualTermInput.classList.toggle('rtl-input', setLangSelect.value === 'he');
    }
    if (setLessonInput) setLessonInput.value = setObj.lessonLabel || '';
    if (importFeedback) importFeedback.textContent = '';

    renderDraftList();
    showView('view-vytvorit');
}

if (btnCancelEditSet) {
    btnCancelEditSet.addEventListener('click', () => {
        const prevId = editingSetId;
        startNewSetCreator();
        if (prevId) openStudyMode(prevId);
        else showView('view-knihovna');
    });
}

function populateCreateSelectors(forceTbId = null, forceFolderId = null) {
    if (setTextbookSelect) {
        const targetTb = forceTbId !== null ? forceTbId : setTextbookSelect.value;
        setTextbookSelect.innerHTML = '<option value="">-- Vyber učebnici --</option>';
        allTextbooks.forEach(tb => {
            const opt = document.createElement('option');
            opt.value = tb.id;
            opt.textContent = tb.title;
            setTextbookSelect.appendChild(opt);
        });
        if (targetTb && allTextbooks.some(tb => tb.id === targetTb)) {
            setTextbookSelect.value = targetTb;
        } else {
            setTextbookSelect.value = '';
        }
    }

    if (setFolderSelect) {
        const targetFolder = forceFolderId !== null ? forceFolderId : setFolderSelect.value;
        setFolderSelect.innerHTML = '<option value="">-- Vyber složku --</option>';
        allFolders.forEach(folder => {
            const opt = document.createElement('option');
            opt.value = folder.id;
            opt.textContent = folder.name;
            setFolderSelect.appendChild(opt);
        });
        if (targetFolder && allFolders.some(f => f.id === targetFolder)) {
            setFolderSelect.value = targetFolder;
        } else {
            setFolderSelect.value = '';
        }
    }
}

document.getElementById('btn-quick-new-textbook').addEventListener('click', () => openEntityCreateSheet('textbook'));
document.getElementById('btn-quick-new-folder').addEventListener('click', () => openEntityCreateSheet('folder'));

setLangSelect.addEventListener('change', () => {
    manualTermInput.classList.toggle('rtl-input', setLangSelect.value === 'he');
    renderDraftList();
});

const btnCopyPrompt = document.getElementById('btn-copy-prompt');
if (btnCopyPrompt) {
    btnCopyPrompt.addEventListener('click', async () => {
        const isHebrew = setLangSelect.value === 'he';
        const promptText = isHebrew
            ? 'Přepiš slovíčka z přiloženého obrázku nebo textu do čistého seznamu pro import. Každé slovíčko na nový řádek přesně ve formátu: hebrejské slovo (s nikudem, pokud je v předloze) - český překlad. Nepřidávej žádné číslování, odrážky ani úvodní či závěrečný text.'
            : 'Přepiš slovíčka z přiloženého obrázku nebo textu do čistého seznamu pro import. Každé slovíčko na nový řádek přesně ve formátu: cizí slovo - český překlad. Nepřidávej žádné číslování, odrážky ani úvodní či závěrečný text.';

        try {
            await navigator.clipboard.writeText(promptText);
            const btnSpan = btnCopyPrompt.querySelector('span');
            btnSpan.textContent = 'Zkopírováno';
            setTimeout(() => { btnSpan.textContent = 'Prompt'; }, 2000);
        } catch {
            showToast('Nepodařilo se zkopírovat do schránky.');
        }
    });
}

function parseBulkText(rawText) {
    const cleaned = (rawText || '').replace(/\r\n/g, '\n').trim();
    if (!cleaned) return [];

    const hebChar = '[\\u0590-\\u05FF\\u05B0-\\u05BD\\u05BF-\\u05C7"\'״׳־()\\-]';
    const hebPhrase = `(?:[\\u0590-\\u05FF]${hebChar}*(?:\\s+[\\u0590-\\u05FF]${hebChar}*)*)`;
    const sep = '(?:\\s[-–—\\/;=|]\\s|\\t)';
    const pairPattern = new RegExp(
        `(${hebPhrase})\\s*${sep}\\s*([\\s\\S]*?)(?=(?:\\s+${hebPhrase}\\s*${sep})|$)`,
        'g'
    );

    const inlineResults = [];
    let match;
    while ((match = pairPattern.exec(cleaned)) !== null) {
        const term = match[1].replace(/^(\d+[.)]\s*|[•*]\s+)/, '').trim();
        const translation = match[2].replace(/\s+/g, ' ').trim();
        if (term && translation) {
            inlineResults.push({ term, translation, context: '', starred: false, leitnerBox: 1, lastReviewed: 0 });
        }
    }

    const linesRaw = cleaned.split('\n').map(l => l.trim()).filter(Boolean);
    if (inlineResults.length > linesRaw.length || (linesRaw.length === 1 && inlineResults.length >= 1)) {
        return inlineResults;
    }

    const parsed = [];
    const lines = linesRaw.map(line => line.replace(/^(\d+[.)]\s*|[•*]\s+)/, '').trim());
    const separatorRegex = /\s*(?:\t|[-–—\/;=|])\s*/;

    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (separatorRegex.test(line)) {
            const parts = line.split(separatorRegex);
            const term = parts[0]?.trim();
            const translation = parts.slice(1).join(' – ').trim();
            if (term && translation) {
                parsed.push({ term, translation, context: '', starred: false, leitnerBox: 1, lastReviewed: 0 });
            }
            i += 1;
        } else if (i + 1 < lines.length && !separatorRegex.test(lines[i + 1])) {
            parsed.push({ term: line, translation: lines[i + 1], context: '', starred: false, leitnerBox: 1, lastReviewed: 0 });
            i += 2;
        } else {
            i += 1;
        }
    }

    return parsed;
}

function applyBulkImportFromTextarea(showEmptyWarning = true) {
    const text = bulkInput ? bulkInput.value : '';
    if (!text.trim()) {
        if (showEmptyWarning && importFeedback) {
            importFeedback.textContent = 'Nejdřív vlož text se slovíčky.';
        }
        return;
    }
    const imported = parseBulkText(text);
    if (imported.length === 0) {
        if (importFeedback) {
            importFeedback.textContent = 'Nepodařilo se rozpoznat žádné dvojice. Zkus formát "slovo - překlad".';
        }
        return;
    }
    draftCards.push(...imported);
    bulkInput.value = '';
    if (importFeedback) {
        importFeedback.textContent = `Přidáno ${imported.length} slovíček do řady níže.`;
    }
    renderDraftList();
}

document.getElementById('btn-bulk-import').addEventListener('click', () => applyBulkImportFromTextarea(true));
if (bulkInput) {
    bulkInput.addEventListener('paste', () => {
        setTimeout(() => applyBulkImportFromTextarea(false), 30);
    });
}

document.getElementById('btn-add-manual').addEventListener('click', () => {
    const term = manualTermInput.value.trim();
    const translation = manualTranslationInput.value.trim();
    if (!term || !translation) return;

    draftCards.push({ term, translation, context: '', starred: false, leitnerBox: 1, lastReviewed: 0 });
    manualTermInput.value = '';
    manualTranslationInput.value = '';
    manualTermInput.focus();
    renderDraftList();
});

document.getElementById('btn-clear-draft').addEventListener('click', () => {
    draftCards = [];
    editingDraftIndex = null;
    if (importFeedback) importFeedback.textContent = '';
    renderDraftList();
});

function renderDraftList() {
    const container = document.getElementById('draft-words-list');
    const isHebrew = setLangSelect.value === 'he';
    document.getElementById('draft-count').textContent = draftCards.length;

    if (draftCards.length === 0) {
        container.innerHTML = '<div class="empty-state" style="padding: 12px 0;">Zatím tu nejsou žádná slovíčka.</div>';
        return;
    }

    container.innerHTML = '';
    draftCards.forEach((card, index) => {
        const item = document.createElement('div');

        if (editingDraftIndex === index) {
            item.className = 'draft-item is-editing';
            item.innerHTML = `
                <div class="draft-edit-fields">
                    <input type="text" class="draft-edit-input edit-draft-term ${isHebrew ? 'rtl-input' : ''}" value="${escapeHtml(card.term)}" placeholder="Slovo">
                    <input type="text" class="draft-edit-input edit-draft-trans" value="${escapeHtml(card.translation)}" placeholder="Překlad">
                </div>
                <div class="draft-edit-footer">
                    <button type="button" class="btn-secondary btn-sm btn-cancel-draft-edit">Zrušit</button>
                    <button type="button" class="btn-primary btn-sm btn-save-draft-edit">Uložit</button>
                </div>
            `;

            const termInp = item.querySelector('.edit-draft-term');
            const transInp = item.querySelector('.edit-draft-trans');

            const commitEdit = () => {
                const t = termInp.value.trim();
                const tr = transInp.value.trim();
                if (!t || !tr) {
                    showToast('Vyplň slovo i překlad.');
                    return;
                }
                draftCards[index].term = t;
                draftCards[index].translation = tr;
                editingDraftIndex = null;
                renderDraftList();
            };

            item.querySelector('.btn-save-draft-edit').addEventListener('click', commitEdit);
            item.querySelector('.btn-cancel-draft-edit').addEventListener('click', () => {
                editingDraftIndex = null;
                renderDraftList();
            });
            termInp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
            });
            transInp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
            });
            setTimeout(() => termInp.focus(), 20);
        } else {
            item.className = 'draft-item';
            item.innerHTML = `
                <div class="draft-item-text">
                    <span class="draft-term ${isHebrew ? 'rtl-text' : ''}">${escapeHtml(card.term)}</span>
                    <span class="draft-translation">${escapeHtml(card.translation)}</span>
                </div>
                <div class="draft-item-actions">
                    <button type="button" class="icon-btn btn-edit-draft" title="Upravit" aria-label="Upravit">
                        <svg class="icon" viewBox="0 0 24 24"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                    </button>
                    <button type="button" class="icon-btn delete-btn btn-del-draft" title="Odebrat" aria-label="Odebrat">
                        <svg class="icon" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                    </button>
                </div>
            `;

            item.addEventListener('click', (e) => {
                if (e.target.closest('.btn-del-draft')) return;
                editingDraftIndex = index;
                renderDraftList();
            });

            item.querySelector('.btn-del-draft').addEventListener('click', (e) => {
                e.stopPropagation();
                draftCards.splice(index, 1);
                if (editingDraftIndex === index) editingDraftIndex = null;
                renderDraftList();
            });
        }

        container.appendChild(item);
    });
}

if (btnSaveSet) {
    btnSaveSet.addEventListener('click', () => {
        const title = setTitleInput ? setTitleInput.value.trim() : '';

        if (!title) {
            showToast('Zadej prosím název sady.');
            if (setTitleInput) setTitleInput.focus();
            return;
        }
        if (draftCards.length === 0) {
            showToast('Přidej prosím aspoň jedno slovíčko.');
            return;
        }

        const selectedTextbookId = (isBubbleTextbookActive && setTextbookSelect) ? setTextbookSelect.value : '';
        const lessonLabel = (selectedTextbookId && setLessonInput) ? setLessonInput.value.trim() : '';
        const selectedFolderId = (isBubbleFolderActive && setFolderSelect) ? setFolderSelect.value : '';

        if (selectedFolderId && selectedTextbookId) {
            const targetFolder = allFolders.find(f => f.id === selectedFolderId);
            if (targetFolder && !targetFolder.textbookId) {
                targetFolder.textbookId = selectedTextbookId;
                saveFolders(allFolders);
            }
        }

        if (editingSetId) {
            const existing = allSets.find(s => s.id === editingSetId);
            if (existing) {
                existing.title = title;
                existing.lang = setLangSelect.value;
                existing.textbookId = selectedTextbookId;
                existing.lessonLabel = lessonLabel;
                existing.folderIds = selectedFolderId ? [selectedFolderId] : [];
                existing.cards = draftCards.map(c => ({
                    ...c,
                    leitnerBox: Math.min(LEITNER_MAX_BOX, Math.max(1, Number(c.leitnerBox) || 1)),
                    lastReviewed: Number(c.lastReviewed) || 0
                }));
                saveSets(allSets);
                const savedId = existing.id;
                startNewSetCreator();
                openStudyMode(savedId);
                showToast('Změny v sadě uloženy.');
                return;
            }
        }

        const newSet = {
            id: 'set-' + Date.now(),
            title,
            author: currentUserName,
            lang: setLangSelect.value,
            textbookId: selectedTextbookId,
            lessonLabel,
            folderIds: selectedFolderId ? [selectedFolderId] : [],
            lastStudied: Date.now(),
            cards: draftCards.map(c => ({
                ...c,
                leitnerBox: 1,
                lastReviewed: 0
            }))
        };

        allSets.unshift(newSet);
        saveSets(allSets);

        startNewSetCreator();
        returnViewFromStudy = 'view-knihovna';
        openStudyMode(newSet.id);
        showToast('Sada uložena.');
    });
}

// === 5. REŽIM UČENÍ, LEITNERŮV SYSTÉM A SDÍLENÍ ===
const modeListEl = document.getElementById('mode-list');
const modeFlashcardsEl = document.getElementById('mode-flashcards');
const modeTypingEl = document.getElementById('mode-typing');
const studyControlsEl = document.getElementById('study-controls');
const studyEmptyStarredEl = document.getElementById('study-empty-starred');
const modeBtns = document.querySelectorAll('.mode-btn');
const editModeBar = document.getElementById('edit-mode-bar');
const editSetTitleInput = document.getElementById('edit-set-title-input');
const externalSetBanner = document.getElementById('external-set-banner');

const filterAllBtn = document.getElementById('filter-all');
const filterStarredBtn = document.getElementById('filter-starred');
const starredCountEl = document.getElementById('starred-count');
const dropdownDisplayEl = document.getElementById('dropdown-display');

const flashcardEl = document.getElementById('flashcard');
const cardLeitnerBadgeEl = document.getElementById('card-leitner-badge');
const cardTermEl = document.getElementById('card-term');
const cardTranslationEl = document.getElementById('card-translation');
const cardContextEl = document.getElementById('card-context');
const btnCardStar = document.getElementById('btn-card-star');

const typingPromptEl = document.getElementById('typing-prompt');
const typingInputEl = document.getElementById('typing-input');
const typingFeedbackEl = document.getElementById('typing-feedback');
const hebrewKeyboardEl = document.getElementById('hebrew-keyboard');
const btnToggleKb = document.getElementById('btn-toggle-kb');
const btnTypingStar = document.getElementById('btn-typing-star');

function getCardBox(card) {
    const val = Number(card && card.leitnerBox);
    return val >= 1 && val <= LEITNER_MAX_BOX ? val : 1;
}

function getMasteredCount(set) {
    if (!set || !Array.isArray(set.cards)) return 0;
    return set.cards.filter(c => getCardBox(c) === LEITNER_MAX_BOX).length;
}

function getActiveCards() {
    if (!currentSet) return [];
    let list = filterStarredOnly
        ? currentSet.cards.filter(c => c.starred)
        : [...currentSet.cards];

    if (sortOption === 'alpha') {
        list.sort((a, b) => a.translation.localeCompare(b.translation, 'cs'));
    }
    return list;
}

function formatStudyMeta(detailText) {
    const author = (currentSet && currentSet.author) ? currentSet.author : currentUserName;
    const tb = currentSet ? getTextbookById(currentSet.textbookId) : null;
    const tbPart = tb
        ? ` • ${tb.title}${currentSet.lessonLabel ? ' (' + currentSet.lessonLabel + ')' : ''}`
        : '';
    const mastered = getMasteredCount(currentSet);
    const total = (currentSet && Array.isArray(currentSet.cards)) ? currentSet.cards.length : 0;
    const masteredPart = total > 0 ? ` • Zvládnuto: ${mastered}/${total}` : '';
    return `Autor: ${author}${tbPart} • ${detailText}${masteredPart}`;
}

function updateStarredCount() {
    if (!currentSet) return;
    starredCountEl.textContent = currentSet.cards.filter(c => c.starred).length;
}

function toggleCardStar(card) {
    card.starred = !card.starred;
    if (!isViewingExternalSet) {
        saveSets(allSets);
    }
    updateStarredCount();
    renderStudyView();
}

function applyLeitnerResult(isKnown) {
    const cards = getActiveCards();
    const card = cards[currentCardIndex];
    if (!card) return;

    const currentBox = getCardBox(card);
    const nextBox = isKnown
        ? Math.min(LEITNER_MAX_BOX, currentBox + 1)
        : 1;

    card.leitnerBox = nextBox;
    card.lastReviewed = Date.now();

    if (!isViewingExternalSet) {
        saveSets(allSets);
    }

    if (currentCardIndex < cards.length - 1) {
        currentCardIndex++;
    } else {
        currentCardIndex = 0;
        showToast(isKnown ? 'Kolo dokončeno – vracím na začátek.' : 'Slovíčko vráceno do 1. přihrádky.');
    }

    renderStudyView();
}

function updateSetMenuForContext() {
    document.getElementById('btn-set-edit-mode').classList.toggle('hidden', isViewingExternalSet);
    document.getElementById('btn-set-delete').classList.toggle('hidden', isViewingExternalSet);
    externalSetBanner.classList.toggle('hidden', !isViewingExternalSet);
}

function openStudyMode(setId) {
    currentSet = allSets.find(s => s.id === setId);
    if (!currentSet) return;

    isViewingExternalSet = false;
    currentSet.lastStudied = Date.now();
    saveSets(allSets);

    currentCardIndex = 0;
    filterStarredOnly = false;
    isEditMode = false;
    editModeBar.classList.add('hidden');
    filterAllBtn.classList.add('active');
    filterStarredBtn.classList.remove('active');

    updateSetMenuForContext();
    document.getElementById('study-set-title').textContent = currentSet.title;
    updateStarredCount();
    showView('view-uceni');
    setStudyMode('list');
}

function openExternalStudyMode(externalSet) {
    currentSet = JSON.parse(JSON.stringify(externalSet));
    currentSet.textbookId = '';
    currentSet.lessonLabel = '';
    currentSet.cards = (currentSet.cards || []).map(c => ({
        ...c,
        starred: !!c.starred,
        leitnerBox: Math.min(LEITNER_MAX_BOX, Math.max(1, Number(c.leitnerBox) || 1)),
        lastReviewed: Number(c.lastReviewed) || 0
    }));
    isViewingExternalSet = true;

    currentCardIndex = 0;
    filterStarredOnly = false;
    isEditMode = false;
    editModeBar.classList.add('hidden');
    filterAllBtn.classList.add('active');
    filterStarredBtn.classList.remove('active');

    updateSetMenuForContext();
    document.getElementById('study-set-title').textContent = currentSet.title;
    updateStarredCount();
    showView('view-uceni');
    setStudyMode('list');
}

function adoptExternalSetToLibrary(openFolderPicker = false) {
    if (!currentSet) return null;
    const adopted = JSON.parse(JSON.stringify(currentSet));
    adopted.id = 'set-' + Date.now();
    adopted.textbookId = '';
    adopted.lessonLabel = '';
    adopted.folderIds = [];
    adopted.lastStudied = Date.now();
    adopted.author = currentSet.author || 'Sdílené';

    allSets.unshift(adopted);
    saveSets(allSets);

    currentSet = adopted;
    isViewingExternalSet = false;
    updateSetMenuForContext();
    showToast('Sada uložena do tvé knihovny.');

    if (openFolderPicker) {
        openAssignModal();
    }
    return adopted;
}

document.getElementById('btn-save-external-set').addEventListener('click', () => {
    adoptExternalSetToLibrary(true);
});

document.getElementById('btn-set-share').addEventListener('click', async () => {
    if (!currentSet) return;
    if (!db) {
        showToast('Cloudové sdílení není teď dostupné.');
        return;
    }

    const shareId = 'sh_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    try {
        await db.collection('sharedSets').doc(shareId).set({
            title: currentSet.title,
            author: currentSet.author || currentUserName,
            lang: currentSet.lang || 'he',
            cards: currentSet.cards.map(c => ({
                term: c.term,
                translation: c.translation,
                context: c.context || ''
            })),
            createdAt: Date.now()
        });

        const baseUrl = window.location.origin + window.location.pathname;
        const shareUrl = `${baseUrl}?share=${shareId}`;

        if (navigator.share) {
            try {
                await navigator.share({ title: currentSet.title, url: shareUrl });
                return;
            } catch {}
        }

        await navigator.clipboard.writeText(shareUrl);
        showToast('Odkaz ke sdílení zkopírován do schránky.');
    } catch (err) {
        console.error('Chyba sdílení:', err);
        showToast('Nepodařilo se vytvořit odkaz pro sdílení.');
    }
});

function setStudyMode(mode) {
    currentStudyMode = mode;
    modeBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    dropdownDisplayEl.style.display = mode === 'list' ? 'block' : 'none';
    currentCardIndex = 0;
    renderStudyView();
}

function renderStudyView() {
    const cards = getActiveCards();

    modeListEl.classList.add('hidden');
    modeFlashcardsEl.classList.add('hidden');
    modeTypingEl.classList.add('hidden');
    studyControlsEl.classList.add('hidden');
    studyEmptyStarredEl.classList.add('hidden');

    if (cards.length === 0) {
        document.getElementById('study-progress').textContent = formatStudyMeta('0 slovíček');
        studyEmptyStarredEl.classList.remove('hidden');
        return;
    }

    if (currentCardIndex >= cards.length) currentCardIndex = cards.length - 1;

    if (currentStudyMode === 'list') {
        modeListEl.classList.remove('hidden');
        document.getElementById('study-progress').textContent = formatStudyMeta(`${cards.length} slovíček`);
        renderListMode(cards);
    } else if (currentStudyMode === 'flashcards') {
        modeFlashcardsEl.classList.remove('hidden');
        studyControlsEl.classList.remove('hidden');
        renderCurrentCard(cards);
    } else if (currentStudyMode === 'typing') {
        modeTypingEl.classList.remove('hidden');
        studyControlsEl.classList.remove('hidden');
        renderCurrentCard(cards);
    }
}

function renderListMode(cards) {
    const container = document.getElementById('study-word-list');
    const isHebrew = currentSet.lang === 'he';
    container.innerHTML = '';

    cards.forEach(card => {
        const el = document.createElement('div');
        el.className = 'word-list-card';

        if (isEditMode && !isViewingExternalSet) {
            const origIdx = currentSet.cards.indexOf(card);
            el.innerHTML = `
                <input type="text" class="inline-edit-input inline-edit-term ${isHebrew ? 'rtl-input' : ''}" value="${escapeHtml(card.term)}" placeholder="Cizí výraz">
                <input type="text" class="inline-edit-input inline-edit-translation" value="${escapeHtml(card.translation)}" placeholder="Překlad">
                <div class="word-edit-actions">
                    <button type="button" class="icon-btn btn-move-up" title="Posunout nahoru"><svg class="icon" viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></svg></button>
                    <button type="button" class="icon-btn btn-move-down" title="Posunout dolů"><svg class="icon" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>
                    <button type="button" class="icon-btn delete-btn btn-del-card" title="Smazat"><svg class="icon" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg></button>
                </div>
            `;

            el.querySelector('.inline-edit-term').addEventListener('input', (e) => {
                card.term = e.target.value;
                saveSets(allSets);
            });
            el.querySelector('.inline-edit-translation').addEventListener('input', (e) => {
                card.translation = e.target.value;
                saveSets(allSets);
            });
            el.querySelector('.btn-move-up').addEventListener('click', () => moveCard(origIdx, -1));
            el.querySelector('.btn-move-down').addEventListener('click', () => moveCard(origIdx, 1));
            el.querySelector('.btn-del-card').addEventListener('click', () => deleteCard(origIdx));
        } else {
            const maskTerm = displayOption === 'hide-term' ? 'is-masked' : '';
            const maskTranslation = displayOption === 'hide-translation' ? 'is-masked' : '';
            const boxNum = getCardBox(card);

            el.innerHTML = `
                <div class="word-list-top ${isHebrew ? '' : 'ltr-align'}">
                    <div class="word-list-term ${isHebrew ? 'rtl-text' : ''} ${maskTerm}">${escapeHtml(card.term)}</div>
                </div>
                <div class="word-list-bottom">
                    <div class="word-list-translation ${maskTranslation}"><span class="leitner-badge-inline">${boxNum}/${LEITNER_MAX_BOX}</span>${escapeHtml(card.translation)}</div>
                    <button type="button" class="star-btn ${card.starred ? 'is-starred' : ''}" aria-label="Označit hvězdičkou">
                        <svg class="icon" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                    </button>
                </div>
            `;

            el.querySelectorAll('.is-masked').forEach(maskedEl => {
                maskedEl.addEventListener('click', () => maskedEl.classList.toggle('is-revealed'));
            });

            el.querySelector('.star-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                toggleCardStar(card);
            });
        }

        container.appendChild(el);
    });
}

function moveCard(index, dir) {
    const newIndex = index + dir;
    if (newIndex < 0 || newIndex >= currentSet.cards.length) return;
    [currentSet.cards[index], currentSet.cards[newIndex]] = [currentSet.cards[newIndex], currentSet.cards[index]];
    saveSets(allSets);
    renderStudyView();
}

function deleteCard(index) {
    if (!confirm('Smazat toto slovíčko?')) return;
    currentSet.cards.splice(index, 1);
    saveSets(allSets);
    updateStarredCount();
    renderStudyView();
}

// === MODÁLNÍ OKNO: ZAŘAZENÍ SADY DO UČEBNICE A SLOŽEK ===
const folderAssignModal = document.getElementById('folder-assign-modal');
const assignTextbookSelect = document.getElementById('assign-textbook-select');
const assignLessonRow = document.getElementById('assign-lesson-row');
const assignLessonInput = document.getElementById('assign-lesson-input');

function renderAssignTextbookSelector() {
    if (!assignTextbookSelect) return;
    assignTextbookSelect.innerHTML = '<option value="">Bez učebnice</option>';
    allTextbooks.forEach(tb => {
        const opt = document.createElement('option');
        opt.value = tb.id;
        opt.textContent = tb.title;
        assignTextbookSelect.appendChild(opt);
    });
    assignTextbookSelect.value = (currentSet && currentSet.textbookId) ? currentSet.textbookId : '';
    if (assignLessonInput) {
        assignLessonInput.value = (currentSet && currentSet.lessonLabel) ? currentSet.lessonLabel : '';
    }
    if (assignLessonRow) {
        assignLessonRow.classList.toggle('hidden', !assignTextbookSelect.value);
    }
}

if (assignTextbookSelect) {
    assignTextbookSelect.addEventListener('change', () => {
        if (assignLessonRow) {
            assignLessonRow.classList.toggle('hidden', !assignTextbookSelect.value);
        }
    });
}

document.getElementById('btn-assign-new-textbook').addEventListener('click', () => openEntityCreateSheet('textbook'));

function renderFolderAssignList() {
    const list = document.getElementById('folder-assign-list');
    list.innerHTML = '';

    if (allFolders.length === 0) {
        list.innerHTML = '<div class="empty-state" style="padding: 12px 0;">Zatím nemáš žádné složky. Vytvoř si první nahoře.</div>';
        return;
    }

    allFolders.forEach(folder => {
        const label = document.createElement('label');
        label.className = 'modal-choice-item';
        const checked = (currentSet.folderIds || []).includes(folder.id) ? 'checked' : '';
        label.innerHTML = `<input type="checkbox" value="${folder.id}" ${checked}><span>${escapeHtml(folder.name)}</span>`;
        list.appendChild(label);
    });
}

function openAssignModal() {
    renderAssignTextbookSelector();
    renderFolderAssignList();
    folderAssignModal.classList.remove('hidden');
}

document.getElementById('btn-set-assign-folder').addEventListener('click', () => {
    if (!currentSet) return;
    if (isViewingExternalSet) {
        adoptExternalSetToLibrary(true);
        return;
    }
    openAssignModal();
});

document.getElementById('btn-create-folder-modal').addEventListener('click', () => {
    const input = document.getElementById('input-new-folder-modal');
    const name = input.value.trim();
    if (!name) return;
    const linkedTbId = assignTextbookSelect ? assignTextbookSelect.value : '';
    const newFolder = { id: 'folder-' + Date.now(), name, textbookId: linkedTbId, lastOpened: Date.now() };
    allFolders.unshift(newFolder);
    saveFolders(allFolders);
    if (!Array.isArray(currentSet.folderIds)) currentSet.folderIds = [];
    if (!currentSet.folderIds.includes(newFolder.id)) {
        currentSet.folderIds.push(newFolder.id);
    }
    saveSets(allSets);
    input.value = '';
    renderFolderAssignList();
});

document.getElementById('btn-close-folder-assign').addEventListener('click', () => folderAssignModal.classList.add('hidden'));
document.getElementById('btn-save-folder-assign').addEventListener('click', () => {
    if (currentSet) {
        const selectedTbId = assignTextbookSelect ? assignTextbookSelect.value : '';
        currentSet.textbookId = selectedTbId;
        currentSet.lessonLabel = selectedTbId && assignLessonInput ? assignLessonInput.value.trim() : '';

        const checkedBoxes = document.querySelectorAll('#folder-assign-list input[type="checkbox"]:checked');
        currentSet.folderIds = Array.from(checkedBoxes).map(cb => cb.value);

        if (selectedTbId && currentSet.folderIds.length > 0) {
            currentSet.folderIds.forEach(fid => {
                const f = allFolders.find(item => item.id === fid);
                if (f && !f.textbookId) f.textbookId = selectedTbId;
            });
            saveFolders(allFolders);
        }

        saveSets(allSets);
        renderStudyView();
        showToast('Zařazení sady uloženo.');
    }
    folderAssignModal.classList.add('hidden');
});

document.getElementById('btn-set-duplicate').addEventListener('click', () => {
    if (!currentSet) return;
    const copy = JSON.parse(JSON.stringify(currentSet));
    copy.id = 'set-' + Date.now();
    copy.title = currentSet.title + ' (kopie)';
    copy.author = isViewingExternalSet ? (currentSet.author || currentUserName) : currentUserName;
    copy.folderIds = [];
    copy.lastStudied = Date.now();
    allSets.unshift(copy);
    saveSets(allSets);
    showToast('Kopie sady uložena do tvé knihovny.');
});

document.getElementById('btn-set-edit-mode').addEventListener('click', () => {
    if (!currentSet || isViewingExternalSet) return;
    openSetInCreatorForEdit(currentSet);
});

editSetTitleInput.addEventListener('input', (e) => {
    if (!currentSet || isViewingExternalSet) return;
    const newTitle = e.target.value.trim();
    if (newTitle) {
        currentSet.title = newTitle;
        document.getElementById('study-set-title').textContent = newTitle;
        saveSets(allSets);
    }
});

document.getElementById('btn-exit-edit-mode').addEventListener('click', () => {
    if (currentSet && !editSetTitleInput.value.trim()) {
        editSetTitleInput.value = currentSet.title;
    }
    isEditMode = false;
    editModeBar.classList.add('hidden');
    renderStudyView();
});

document.getElementById('btn-set-delete').addEventListener('click', () => {
    if (!currentSet || isViewingExternalSet) return;
    if (!confirm(`Opravdu chceš smazat sadu "${currentSet.title}"?`)) return;
    allSets = allSets.filter(s => s.id !== currentSet.id);
    saveSets(allSets);
    showToast('Sada smazána.');
    showView('view-knihovna');
});

function renderCurrentCard(cards) {
    const card = cards[currentCardIndex];
    const isHebrew = currentSet.lang === 'he';

    document.getElementById('study-progress').textContent =
        formatStudyMeta(`${currentCardIndex + 1} / ${cards.length}`);

    if (cardLeitnerBadgeEl) {
        cardLeitnerBadgeEl.textContent = `Přihrádka ${getCardBox(card)}/${LEITNER_MAX_BOX}`;
    }

    flashcardEl.classList.remove('is-flipped');
    cardTermEl.textContent = card.term;
    cardTermEl.classList.toggle('rtl-text', isHebrew);
    cardTranslationEl.textContent = card.translation;
    cardContextEl.textContent = card.context || '';
    cardContextEl.classList.toggle('rtl-text', isHebrew);
    btnCardStar.classList.toggle('is-starred', !!card.starred);

    typingPromptEl.textContent = card.translation;
    typingInputEl.value = '';
    typingInputEl.classList.toggle('rtl-input', isHebrew);
    typingInputEl.placeholder = isHebrew ? 'Napiš hebrejsky (nikud netřeba)...' : 'Napiš odpověď...';
    typingFeedbackEl.className = 'typing-feedback hidden';
    typingFeedbackEl.innerHTML = '';
    btnTypingStar.classList.toggle('is-starred', !!card.starred);

    btnToggleKb.style.display = isHebrew ? 'flex' : 'none';
    hebrewKeyboardEl.classList.toggle('hidden', !isHebrew || !isKeyboardVisible);

    if (currentStudyMode === 'typing') typingInputEl.focus();
}

modeBtns.forEach(btn => btn.addEventListener('click', () => setStudyMode(btn.dataset.mode)));

filterAllBtn.addEventListener('click', () => {
    filterStarredOnly = false;
    filterAllBtn.classList.add('active');
    filterStarredBtn.classList.remove('active');
    currentCardIndex = 0;
    renderStudyView();
});

filterStarredBtn.addEventListener('click', () => {
    filterStarredOnly = true;
    filterStarredBtn.classList.add('active');
    filterAllBtn.classList.remove('active');
    currentCardIndex = 0;
    renderStudyView();
});

document.querySelectorAll('.toolbar-dropdown-btn, .detail-dots-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetMenu = document.getElementById(btn.dataset.dropdown);
        const isOpen = !targetMenu.classList.contains('hidden');
        document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.add('hidden'));
        if (!isOpen) targetMenu.classList.remove('hidden');
    });
});

document.addEventListener('click', () => {
    document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.add('hidden'));
});

document.querySelectorAll('#menu-display .dropdown-item').forEach(item => {
    item.addEventListener('click', () => {
        displayOption = item.dataset.display;
        document.querySelectorAll('#menu-display .dropdown-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        renderStudyView();
    });
});

document.querySelectorAll('#menu-sort .dropdown-item').forEach(item => {
    item.addEventListener('click', () => {
        sortOption = item.dataset.sort;
        document.querySelectorAll('#menu-sort .dropdown-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        currentCardIndex = 0;
        renderStudyView();
    });
});

btnCardStar.addEventListener('click', (e) => {
    e.stopPropagation();
    const cards = getActiveCards();
    if (cards[currentCardIndex]) toggleCardStar(cards[currentCardIndex]);
});

document.getElementById('btn-leitner-hard').addEventListener('click', (e) => {
    e.stopPropagation();
    applyLeitnerResult(false);
});

document.getElementById('btn-leitner-easy').addEventListener('click', (e) => {
    e.stopPropagation();
    applyLeitnerResult(true);
});

btnTypingStar.addEventListener('click', () => {
    const cards = getActiveCards();
    if (cards[currentCardIndex]) toggleCardStar(cards[currentCardIndex]);
});

function buildHebrewKeyboard() {
    if (!hebrewKeyboardEl || typeof HebrewTools === 'undefined') return;
    hebrewKeyboardEl.innerHTML = '';
    HebrewTools.keyboardRows.forEach(rowChars => {
        const rowEl = document.createElement('div');
        rowEl.className = 'kb-row';
        rowChars.forEach(char => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'kb-key';
            btn.textContent = char;
            btn.addEventListener('click', () => insertAtCursor(char));
            rowEl.appendChild(btn);
        });
        hebrewKeyboardEl.appendChild(rowEl);
    });

    const actionRow = document.createElement('div');
    actionRow.className = 'kb-row';

    const spaceBtn = document.createElement('button');
    spaceBtn.type = 'button';
    spaceBtn.className = 'kb-key kb-key-wide';
    spaceBtn.textContent = 'Mezerník';
    spaceBtn.addEventListener('click', () => insertAtCursor(' '));

    const backspaceBtn = document.createElement('button');
    backspaceBtn.type = 'button';
    backspaceBtn.className = 'kb-key kb-key-wide';
    backspaceBtn.setAttribute('aria-label', 'Smazat znak');
    backspaceBtn.innerHTML = '<svg class="icon" viewBox="0 0 24 24"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>';
    backspaceBtn.addEventListener('click', deleteAtCursor);

    actionRow.appendChild(spaceBtn);
    actionRow.appendChild(backspaceBtn);
    hebrewKeyboardEl.appendChild(actionRow);
}

function insertAtCursor(char) {
    const start = typingInputEl.selectionStart;
    const end = typingInputEl.selectionEnd;
    const value = typingInputEl.value;
    typingInputEl.value = value.slice(0, start) + char + value.slice(end);
    typingInputEl.focus();
    typingInputEl.setSelectionRange(start + char.length, start + char.length);
}

function deleteAtCursor() {
    const start = typingInputEl.selectionStart;
    const end = typingInputEl.selectionEnd;
    const value = typingInputEl.value;
    if (start !== end) {
        typingInputEl.value = value.slice(0, start) + value.slice(end);
        typingInputEl.setSelectionRange(start, start);
    } else if (start > 0) {
        typingInputEl.value = value.slice(0, start - 1) + value.slice(end);
        typingInputEl.setSelectionRange(start - 1, start - 1);
    }
    typingInputEl.focus();
}

btnToggleKb.addEventListener('click', () => {
    isKeyboardVisible = !isKeyboardVisible;
    hebrewKeyboardEl.classList.toggle('hidden', !isKeyboardVisible);
});

function checkTypingAnswer() {
    const cards = getActiveCards();
    const card = cards[currentCardIndex];
    if (!card || typeof HebrewTools === 'undefined') return;

    const isHebrew = currentSet.lang === 'he';
    const userValue = typingInputEl.value;
    if (!userValue.trim()) return;

    const ok = HebrewTools.isMatch(userValue, card.term, isHebrew);
    typingFeedbackEl.classList.remove('hidden', 'correct', 'wrong');

    if (ok) {
        typingFeedbackEl.classList.add('correct');
        typingFeedbackEl.innerHTML = `Správně!<span class="correct-answer ${isHebrew ? 'rtl-text' : ''}">${escapeHtml(card.term)}</span>`;
    } else {
        typingFeedbackEl.classList.add('wrong');
        typingFeedbackEl.innerHTML = `Správná odpověď:<span class="correct-answer ${isHebrew ? 'rtl-text' : ''}">${escapeHtml(card.term)}</span>`;
    }
}

document.getElementById('btn-check-answer').addEventListener('click', checkTypingAnswer);
typingInputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        checkTypingAnswer();
    }
});

flashcardEl.addEventListener('click', () => flashcardEl.classList.toggle('is-flipped'));

document.getElementById('btn-prev-card').addEventListener('click', () => {
    if (currentCardIndex > 0) {
        currentCardIndex--;
        renderStudyView();
    }
});

document.getElementById('btn-next-card').addEventListener('click', () => {
    const cards = getActiveCards();
    if (currentCardIndex < cards.length - 1) {
        currentCardIndex++;
        renderStudyView();
    }
});

document.getElementById('btn-study-back').addEventListener('click', () => {
    if (returnViewFromStudy === 'view-detail-slozky' && currentFolder) {
        openFolderDetail(currentFolder.id, returnViewFromFolder);
    } else if (returnViewFromStudy === 'view-detail-ucebnice' && currentTextbook) {
        openTextbookDetail(currentTextbook.id);
    } else if (returnViewFromStudy === 'view-public-user' && currentPublicProfile) {
        openPublicUserProfile(currentPublicProfile);
    } else {
        showView(returnViewFromStudy);
    }
});

// === START APLIKACE ===
buildHebrewKeyboard();
populateCreateSelectors();
populateStudyHub();
updateLibraryCreateButtons();
renderDraftList();
renderRecent();
checkSharedSetInUrl();
