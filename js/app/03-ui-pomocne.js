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
        containerEl.innerHTML = `<img src="${photoDataUrl}" alt="${escapeHtml(name || 'Profil')}" referrerpolicy="no-referrer">`;
    } else {
        containerEl.textContent = initial;
    }
}

