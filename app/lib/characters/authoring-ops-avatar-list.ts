export interface CharacterAvatarListEntity {
    item: {
        name?: string | null;
        avatar?: string;
        fav?: boolean | string | null;
    };
    id: number | string | null;
    type: string | null;
}

export interface CharacterAvatarListRendererOptions {
    document?: Document;
    default_avatar: string;
    getThumbnailUrl: (type: string, file?: string) => string;
    INTERACTABLE_CONTROL_CLASS: string;
}

export interface BuildAvatarListOptions {
    templateId?: string;
    empty?: boolean;
    interactable?: boolean;
    highlightFavs?: boolean;
}

export function createCharacterAvatarListRenderer({ document: doc = document, default_avatar, getThumbnailUrl, INTERACTABLE_CONTROL_CLASS }: CharacterAvatarListRendererOptions) {
    function createAvatar(template: Element, entity: CharacterAvatarListEntity, avatarUrl: string, { highlightFavs, interactable }: { highlightFavs: boolean; interactable: boolean }) {
        const avatar = template.cloneNode(true) as Element;
        if (entity.type != null) avatar.setAttribute('data-type', entity.type);
        else if (entity.type === null) avatar.removeAttribute('data-type');
        if (entity.id != null) avatar.setAttribute('data-chid', String(entity.id));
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
            avatar.querySelectorAll('.ch_fav').forEach(input => { (input as HTMLInputElement).value = entity.item.fav == null ? '' : String(entity.item.fav); });
        }
        if (interactable) {
            avatar.classList.add(INTERACTABLE_CONTROL_CLASS);
            avatar.classList.toggle('character_select', entity.type === 'character');
        }
        return avatar;
    }

    /**
     * Renders the avatar list for the given entities into the given block(s).
     */
    function buildAvatarList(block: Element | Iterable<Element> | null | undefined, entities: CharacterAvatarListEntity[], { templateId = 'inline_avatar_template', empty = true, interactable = false, highlightFavs = true }: BuildAvatarListOptions = {}) {
        // The public shell bridge historically accepted a jQuery collection. Keep
        // that input contract without making the renderer depend on jQuery.
        const targets = block && 'nodeType' in block ? [block] : Array.from(block ?? []);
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
