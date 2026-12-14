"""Sandbox proof for character_list_state_processing_flow.md.

Run with:
    uv run python .docs/logic-description/character_list_state_sandbox_proof.py
"""

import character_list_state_sandbox_proof_reconcile as _plans

create_character_bulk_delete_page_plan = _plans.create_character_bulk_delete_page_plan
create_character_delete_reconcile_plan = _plans.create_character_delete_reconcile_plan
create_character_list_entity_snapshot = _plans.create_character_list_entity_snapshot
create_character_list_page_reconcile_plan = (
    _plans.create_character_list_page_reconcile_plan
)
create_character_list_page_render_plan = _plans.create_character_list_page_render_plan
get_character_list_entity_key = _plans.get_character_list_entity_key
get_character_list_pagination_range_label = (
    _plans.get_character_list_pagination_range_label
)


def resolve_character_avatars_by_ids(characters, character_ids):
    avatars = []
    for character_id in character_ids:
        if character_id < 0 or character_id >= len(characters):
            continue
        avatar = characters[character_id].get("avatar")
        if isinstance(avatar, str) and avatar:
            avatars.append(avatar)
    return avatars


def get_character_delete_candidates(characters, avatars):
    candidates = []
    for avatar in avatars:
        if not isinstance(avatar, str) or not avatar:
            continue
        index = next(
            (
                idx
                for idx, character in enumerate(characters)
                if character.get("avatar") == avatar
            ),
            -1,
        )
        candidates.append(
            {
                "avatar": avatar,
                "character": None if index == -1 else characters[index],
                "index": index,
            }
        )
    return candidates


def remove_characters_from_state(characters, avatars):
    avatar_set = set(avatars)
    removed = []

    for index in range(len(characters) - 1, -1, -1):
        if characters[index].get("avatar") not in avatar_set:
            continue
        removed.insert(0, characters.pop(index))

    return removed


def should_refresh_character_after_edit(characters, avatar):
    return (
        isinstance(avatar, str)
        and bool(avatar)
        and any(character.get("avatar") == avatar for character in characters)
    )


def should_suppress_character_delete_list_reprint(
    is_reconcile_in_progress, started_at_generation, current_generation
):
    return is_reconcile_in_progress or started_at_generation < current_generation


def run_delete_character_close_preflight(is_generation_in_progress, calls):
    if is_generation_in_progress:
        calls.append("blocked")
        return False

    calls.extend(
        [
            "wait",
            "clear",
            "reset-group",
            "reset-selection",
            "select-characters-view",
            "suppress-welcome-screen",
            "emit-chat-changed",
        ]
    )
    return True


def resolve_selected_character_navigation(chid, characters, switch_menu=True):
    if chid is None or chid < 0 or chid >= len(characters) or characters[chid] is None:
        return {
            "mode": "characters" if switch_menu else "no-op",
            "selectedCharacterFound": False,
            "openedEditor": False,
        }

    return {
        "mode": "character_edit" if switch_menu else "peek",
        "selectedCharacterFound": True,
        "openedEditor": switch_menu,
        "name": characters[chid].get("name"),
    }


class FakeClassList:
    def __init__(self):
        self.values = set()

    def toggle(self, class_name, enabled):
        if enabled:
            self.values.add(class_name)
        else:
            self.values.discard(class_name)

    def contains(self, class_name):
        return class_name in self.values


class FakeElement:
    def __init__(self, attributes=None, checkbox=None):
        self.attributes = dict(attributes or {})
        self.checkbox = checkbox
        self.class_list = FakeClassList()
        self.text_content = ""
        self.blurred = False
        self.focused = False

    def set_attribute(self, name, value):
        self.attributes[name] = str(value)

    def get_attribute(self, name):
        return self.attributes.get(name)

    def query_selector(self, selector):
        if selector == ".bulk_select_checkbox":
            return self.checkbox
        return None

    def blur(self):
        self.blurred = True

    def focus(self):
        self.focused = True


class FakeCheckbox:
    def __init__(self):
        self.checked = False
        self.attributes = {}

    def set_attribute(self, name, value):
        self.attributes[name] = str(value)

    def get_attribute(self, name):
        return self.attributes.get(name)


class FakeContainer:
    def __init__(self, rows):
        self.rows = rows

    def get_elements_by_class_name(self, class_name):
        if class_name == "character_select":
            return self.rows
        return []


def update_bulk_delete_button_state(
    delete_button, has_selection, fallback_focus_element=None, active_element=None
):
    if delete_button is None:
        return

    is_disabled = not has_selection
    delete_button.class_list.toggle("disabled", is_disabled)
    delete_button.set_attribute("aria-disabled", str(is_disabled).lower())

    if is_disabled:
        delete_button.set_attribute("tabindex", "-1")
        if active_element is delete_button:
            delete_button.blur()
            if fallback_focus_element is not None:
                fallback_focus_element.focus()
        return

    delete_button.set_attribute("tabindex", "0")


def get_bulk_selection_short_count_text(count, locale="en"):
    return f"{count}个" if str(locale).lower().startswith("zh") else f"{count} sel"


def update_bulk_selection_count_state(options, count, active_element=None, locale="en"):
    update_bulk_delete_button_state(
        options.get("delete_button"),
        count > 0,
        options.get("fallback_focus_element"),
        active_element,
    )

    selected_count = options.get("selected_count")
    if selected_count is None:
        return

    selected_count.text_content = get_bulk_selection_short_count_text(count, locale)
    selected_count.set_attribute("title", f"{count} characters selected")
    selected_count.set_attribute("aria-label", f"{count} characters selected")


def sync_bulk_selection_dom_state(
    container,
    selected_character_ids,
    character_class="character_select",
    selected_class="character_selected",
    checkbox_class="bulk_select_checkbox",
):
    if container is None:
        return 0

    selected_id_set = {int(character_id) for character_id in selected_character_ids}
    visible_selected_count = 0

    for character in container.get_elements_by_class_name(character_class):
        character_id = int(character.get_attribute("data-chid"))
        is_selected = character_id in selected_id_set
        checkbox = character.query_selector("." + checkbox_class)

        character.class_list.toggle(selected_class, is_selected)
        character.set_attribute("aria-selected", str(is_selected).lower())
        character.set_attribute("aria-checked", str(is_selected).lower())
        if checkbox is not None:
            checkbox.checked = is_selected
            checkbox.set_attribute("aria-checked", str(is_selected).lower())
        if is_selected:
            visible_selected_count += 1

    return visible_selected_count


def main():
    from character_list_state_sandbox_proof_scenarios import run_all_proofs

    run_all_proofs()


if __name__ == "__main__":
    main()
