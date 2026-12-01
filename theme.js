// Applies the saved appearance (Light or Dark; System when unset) before the page draws,
// so it doesn't flash. Settings → Appearance writes the choice; other open pages follow it.
(function () {
    const apply = (t) => {
        if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
        else delete document.documentElement.dataset.theme;
    };
    try { apply(localStorage.getItem('theme')); } catch (e) { /* storage unavailable: follow the system */ }
    window.addEventListener('storage', (e) => { if (e.key === 'theme') apply(e.newValue); });
}());
