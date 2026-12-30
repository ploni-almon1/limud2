// === ⋮ SKRÝT PŘED OSTATNÍMI ===
(function () {
    function setupHideItem(buttonId, menuId, getTarget, save) {
        const menu = document.getElementById(menuId);
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'dropdown-item';
        const remove = menu.querySelector('[id*="delete"]');
        if (remove) remove.before(item); else menu.append(item);

        document.getElementById(buttonId).addEventListener('click', () => {
            const target = getTarget();
            item.hidden = !target;
            if (!target) return;
            // sadu uvnitř skryté složky / učebnice nejde zveřejnit zvlášť
            const inherited = !target.hidden && !!target.cards && isHiddenSet(target);
            item.disabled = inherited;
            // odemčený zámek = zobrazit, zavřený = skrýt
            const shackle = target.hidden && !inherited ? 'M8 11V7a4 4 0 0 1 7.5-2' : 'M8 11V7a4 4 0 0 1 8 0v4';
            const label = inherited ? 'Skryto složkou nebo učebnicí'
                : target.hidden ? 'Zobrazit ostatním' : 'Skrýt před ostatními';
            item.innerHTML = `<svg class="icon" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="${shackle}"/></svg><span>${label}</span>`;
            item.onclick = () => {
                menu.classList.add('hidden');
                if (target.hidden) delete target.hidden; else target.hidden = true;
                save();
                showToast(target.hidden ? 'Skryto před ostatními.' : 'Zase viditelné pro ostatní.');
            };
        }, true);
    }

    setupHideItem('btn-set-menu', 'menu-set-detail',
        () => !isViewingExternalSet && currentSet && allSets.find(s => s.id === currentSet.id),
        () => saveSets(allSets));
    setupHideItem('btn-textbook-menu', 'menu-textbook-detail',
        () => currentTextbook && allTextbooks.find(t => t.id === currentTextbook.id),
        () => saveTextbooks(allTextbooks));
    setupHideItem('btn-folder-menu', 'menu-folder-detail',
        () => currentFolder && allFolders.find(f => f.id === currentFolder.id),
        () => saveFolders(allFolders));
})();