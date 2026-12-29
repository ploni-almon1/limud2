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
    if (typeof authGateEl !== 'undefined' && authGateEl) authGateEl.scrollTop = 0;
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

