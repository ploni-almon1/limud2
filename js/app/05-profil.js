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
        document.querySelectorAll('.profile-badge-cb').forEach(cb => {
            cb.checked = currentUserBadges.includes(cb.value);
        });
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

document.getElementById('btn-open-edit-profile')?.addEventListener('click', () => setProfileEditMode(true));
document.getElementById('btn-cancel-edit-profile')?.addEventListener('click', () => setProfileEditMode(false));
document.getElementById('btn-remove-profile-photo')?.addEventListener('click', () => {
    removePhotoRequested = true;
    cropSourceImg = null;
    if (editProfilePhotoInput) editProfilePhotoInput.value = '';
    if (editProfileFileName) editProfileFileName.textContent = 'Soubor nevybrán';
    if (photoCropBox) photoCropBox.classList.add('hidden');
    showToast('Fotka bude po uložení odstraněna.');
});
function updateProfileSaveReady() {
    const btn = document.getElementById('btn-save-edit-profile');
    if (btn && editProfileNameInput) btn.disabled = !editProfileNameInput.value.trim();
}
editProfileNameInput?.addEventListener('input', updateProfileSaveReady);
document.getElementById('btn-open-edit-profile')?.addEventListener('click', () => setTimeout(updateProfileSaveReady, 0));

document.getElementById('btn-save-edit-profile')?.addEventListener('click', async () => {
    const newName = editProfileNameInput ? editProfileNameInput.value.trim() : '';
    if (!newName) {
        showToast('Zadej prosím své jméno nebo přezdívku.');
        if (editProfileNameInput) editProfileNameInput.focus();
        return;
    }

    const previousUserName = currentUserName;
    currentUserName = newName;
    const selectedBadges = Array.from(document.querySelectorAll('.profile-badge-cb:checked')).map(cb => cb.value);
    currentUserBadges = window.LimudFollow
        ? window.LimudFollow.normalizeBadges(selectedBadges)
        : selectedBadges;

    if (removePhotoRequested) {
        currentUserPhoto = '';
    } else if (cropSourceImg) {
        currentUserPhoto = exportCroppedAvatarDataUrl(240);
    }

    syncOwnSetsAuthorName(previousUserName);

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
    refreshActiveViewAfterSync();
    setProfileEditMode(false);
    showToast('Profil uložen.');
});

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

// Potvrzení nebezpečné akce opsáním textu (aby nešlo smazat omylem)
function confirmTypedName({ title, message, phrase, confirmLabel }) {
    return new Promise(resolve => {
        const old = document.getElementById('danger-modal-backdrop');
        if (old) old.remove();

        const backdrop = document.createElement('div');
        backdrop.id = 'danger-modal-backdrop';
        backdrop.className = 'danger-modal-backdrop';
        backdrop.innerHTML = `
            <div class="danger-modal" role="alertdialog" aria-modal="true" aria-label="${escapeHtml(title)}">
                <div class="danger-modal-icon">
                    <svg class="icon" viewBox="0 0 24 24"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                </div>
                <h2 class="danger-modal-title">${escapeHtml(title)}</h2>
                <p class="danger-modal-text">${message}</p>
                <label class="danger-modal-label" for="danger-modal-input">
                    Pro potvrzení opiš své jméno: <strong class="danger-modal-phrase" dir="auto">${escapeHtml(phrase)}</strong>
                </label>
                <input type="text" id="danger-modal-input" class="danger-modal-input" autocomplete="off" autocapitalize="off" spellcheck="false" dir="auto">
                <div class="danger-modal-actions">
                    <button type="button" class="danger-modal-btn" data-danger="cancel">Zrušit</button>
                    <button type="button" class="danger-modal-btn is-danger" data-danger="confirm" disabled>${escapeHtml(confirmLabel)}</button>
                </div>
            </div>`;
        document.body.appendChild(backdrop);

        const input = backdrop.querySelector('#danger-modal-input');
        const confirmBtn = backdrop.querySelector('[data-danger="confirm"]');
        const finish = (result) => {
            backdrop.remove();
            resolve(result);
        };

        input.addEventListener('input', () => {
            confirmBtn.disabled = input.value.trim() !== String(phrase).trim();
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !confirmBtn.disabled) finish(true);
            if (e.key === 'Escape') finish(false);
        });
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) finish(false);
            const btn = e.target.closest('[data-danger]');
            if (!btn) return;
            if (btn.dataset.danger === 'cancel') finish(false);
            else if (!btn.disabled) finish(true);
        });
        setTimeout(() => input.focus(), 50);
    });
}

// Po smazání profilu uklidíme i vazby sledování (jinak by v cizích profilech zůstaly „duchové“)
async function cleanUpFollowData(uid) {
    if (!db) return;
    try {
        const own = db.collection('users').doc(uid);
        const [followers, following, incoming] = await Promise.all([
            own.collection('followers').get(),
            own.collection('following').get(),
            db.collection('followRequests').doc(uid).collection('incoming').get()
        ]);
        const jobs = [];
        followers.forEach(d => {
            jobs.push(db.collection('users').doc(d.id).collection('following').doc(uid).delete());
            jobs.push(d.ref.delete());
        });
        following.forEach(d => {
            jobs.push(db.collection('users').doc(d.id).collection('followers').doc(uid).delete());
            jobs.push(d.ref.delete());
        });
        incoming.forEach(d => jobs.push(d.ref.delete()));
        await Promise.allSettled(jobs);
    } catch (err) {
        console.error('Úklid sledování při mazání profilu selhal:', err);
    }
}

async function handleDeleteAccountFlow() {
    if (!auth || !currentUser) return;

    const phrase = (currentUserName || currentUser.displayName || currentUser.email || '').trim();
    const ok = await confirmTypedName({
        title: 'Odstranit profil',
        message: 'Tím <strong>nevratně</strong> smažeš svůj profil, všechny sady, složky, učebnice, body za testy i sledování. Tuto akci nejde vrátit zpět.',
        phrase,
        confirmLabel: 'Odstranit profil navždy'
    });
    if (!ok) return;

    const uid = currentUser.uid;
    try {
        if (db) {
            await cleanUpFollowData(uid);
            await privateDoc(uid).delete();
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
document.getElementById('btn-delete-account-edit')?.addEventListener('click', handleDeleteAccountFlow);

