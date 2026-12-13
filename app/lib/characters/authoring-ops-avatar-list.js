export function createCharacterAvatarListRenderer({ document: doc = document, default_avatar, getThumbnailUrl, INTERACTABLE_CONTROL_CLASS }) {
    function createAvatar(template, entity, avatarUrl, { highlightFavs, interactable }) {
        const avatar = template.cloneNode(true);
        if (entity.type != null) avatar.setAttribute('data-type', entity.type);
        else if (entity.type === null) avatar.removeAttribute('data-type');
        if (entity.id != null) avatar.setAttribute('data-chid', entity.id);
        else if (entity.id === null) avatar.removeAttribute('data-chid');
        avatar.querySelectorAll('img').forEach(img => {
            img.setAttribute('src', avatarUrl);
            if (entity.item.name != null) img.setAttribute('alt', entity.item.name);
            else if (entity.item.name === null) img.removeAttribute('alt');
        });
        avatar.setAttribute('title', `[Character] ${entity.item.name}\nFile: ${entity.item.avatar}`);
        if (highlightFavs) {
            const state = entity.item.fav || entity.item.fav == 'true';
            if (typeof state === 'boolean') avatar.classList.toggle('is_fav', state);
            else avatar.classList.toggle('is_fav');
            avatar.querySelectorAll('.ch_fav').forEach(input => { input.value = entity.item.fav == null ? '' : String(entity.item.fav); });
        }
        if (interactable) {
            avatar.classList.add(INTERACTABLE_CONTROL_CLASS);
            avatar.classList.toggle('character_select', entity.type === 'character');
        }
        return avatar;
    }

    /**
     * Renders the avatar list for the given entities into the given block(s).
     * @param {Element|Iterable<Element>} block Target element(s)
     * @param {Array<{item: object, id: number|string|null, type: string|null}>} entities
     * @param {object} [options]
     * @returns {void}
     */
    function buildAvatarList(block, entities, { templateId = 'inline_avatar_template', empty = true, interactable = false, highlightFavs = true } = {}) {
        // The public shell bridge historically accepted a jQuery collection. Keep
        // that input contract without making the renderer depend on jQuery.
        const targets = block?.nodeType ? [block] : Array.from(block ?? []);
        if (empty) targets.forEach(target => target.replaceChildren());
        const templates = doc.querySelectorAll(`#${templateId} .avatar`);

        for (const entity of entities) {
            let this_avatar = default_avatar;
            if (entity.item.avatar !== undefined && entity.item.avatar != 'none') {
                this_avatar = getThumbnailUrl('avatar', entity.item.avatar);
            }

            for (const target of targets) {
                for (const template of templates) {
                    target.append(createAvatar(template, entity, this_avatar, { highlightFavs, interactable }));
                }
            }
        }
    }

    return buildAvatarList;
}
