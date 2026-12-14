"""Proof scenarios for the character list state sandbox proof."""

from character_list_state_sandbox_proof import (
    FakeCheckbox,
    FakeContainer,
    FakeElement,
    create_character_bulk_delete_page_plan,
    create_character_delete_reconcile_plan,
    create_character_list_entity_snapshot,
    create_character_list_page_reconcile_plan,
    get_bulk_selection_short_count_text,
    get_character_delete_candidates,
    remove_characters_from_state,
    resolve_character_avatars_by_ids,
    resolve_selected_character_navigation,
    run_delete_character_close_preflight,
    should_refresh_character_after_edit,
    should_suppress_character_delete_list_reprint,
    sync_bulk_selection_dom_state,
    update_bulk_delete_button_state,
    update_bulk_selection_count_state,
)


def prove_character_state():
    characters = [
        {"avatar": "alpha.png", "name": "Alpha"},
        {"avatar": "beta.png", "name": "Beta"},
        {"avatar": "", "name": "No Avatar"},
        {"name": "Missing Avatar"},
        {"avatar": "gamma.png", "name": "Gamma"},
    ]

    assert resolve_character_avatars_by_ids(characters, [0, 1, 2, 3, 4, 99]) == [
        "alpha.png",
        "beta.png",
        "gamma.png",
    ]

    assert get_character_delete_candidates(
        characters, ["beta.png", "", None, "missing.png"]
    ) == [
        {
            "avatar": "beta.png",
            "character": {"avatar": "beta.png", "name": "Beta"},
            "index": 1,
        },
        {"avatar": "missing.png", "character": None, "index": -1},
    ]

    removed = remove_characters_from_state(characters, ["beta.png", "gamma.png"])
    assert removed == [
        {"avatar": "beta.png", "name": "Beta"},
        {"avatar": "gamma.png", "name": "Gamma"},
    ]
    assert [character.get("avatar") for character in characters] == [
        "alpha.png",
        "",
        None,
    ]

    assert should_refresh_character_after_edit(characters, "alpha.png") is True
    assert should_refresh_character_after_edit(characters, "beta.png") is False
    assert should_refresh_character_after_edit(characters, "") is False
    assert should_refresh_character_after_edit(characters, None) is False

    assert should_suppress_character_delete_list_reprint(True, 3, 3) is True
    assert should_suppress_character_delete_list_reprint(False, 2, 3) is True
    assert should_suppress_character_delete_list_reprint(False, 3, 3) is False


def prove_delete_preflight_and_navigation():
    blocked_calls = []
    assert run_delete_character_close_preflight(True, blocked_calls) is False
    assert blocked_calls == ["blocked"]

    preflight_calls = []
    assert run_delete_character_close_preflight(False, preflight_calls) is True
    assert preflight_calls == [
        "wait",
        "clear",
        "reset-group",
        "reset-selection",
        "select-characters-view",
        "suppress-welcome-screen",
        "emit-chat-changed",
    ]
    assert resolve_selected_character_navigation(0, [{"name": "Alpha"}]) == {
        "mode": "character_edit",
        "selectedCharacterFound": True,
        "openedEditor": True,
        "name": "Alpha",
    }
    assert resolve_selected_character_navigation(1, [{"name": "Alpha"}]) == {
        "mode": "characters",
        "selectedCharacterFound": False,
        "openedEditor": False,
    }
    assert resolve_selected_character_navigation(
        1, [{"name": "Alpha"}], switch_menu=False
    ) == {
        "mode": "no-op",
        "selectedCharacterFound": False,
        "openedEditor": False,
    }


def create_before_and_ordinary_snapshots():
    before_snapshot = create_character_list_entity_snapshot(
        [
            {"type": "character", "id": 0, "item": {"avatar": "alpha.png"}},
            {"type": "character", "id": 1, "item": {"avatar": "beta.png"}},
            {"type": "character", "id": 2, "item": {"avatar": "gamma.png"}},
        ]
    )
    ordinary_after_snapshot = create_character_list_entity_snapshot(
        [
            {"type": "character", "id": 0, "item": {"avatar": "gamma.png"}},
            {"type": "character", "id": 1, "item": {"avatar": "alpha.png"}},
            {"type": "character", "id": 2, "item": {"avatar": "delta.png"}},
        ]
    )
    return before_snapshot, ordinary_after_snapshot


def prove_ordinary_page_reconcile(before_snapshot, ordinary_after_snapshot):
    page_reconcile_plan = create_character_list_page_reconcile_plan(
        before_snapshot["entities"],
        ordinary_after_snapshot,
        ordinary_after_snapshot["entities"],
        current_page=1,
        page_size=3,
        total_characters=3,
        total_groups=0,
    )
    assert page_reconcile_plan["mode"] == "incremental"
    assert page_reconcile_plan["orderedKeys"] == [
        "character:gamma.png",
        "character:alpha.png",
        "character:delta.png",
    ]
    assert page_reconcile_plan["reusedKeys"] == [
        "character:gamma.png",
        "character:alpha.png",
    ]
    assert page_reconcile_plan["insertedKeys"] == ["character:delta.png"]
    assert page_reconcile_plan["removedKeys"] == ["character:beta.png"]
    assert page_reconcile_plan["renderPlan"]["showEmptyBlock"] is False
    assert page_reconcile_plan["renderPlan"]["showHiddenBlock"] is False
    assert page_reconcile_plan["paginationLabel"] == "1-3 / 3"


def prove_page_reconcile_fallbacks(before_snapshot, ordinary_after_snapshot):
    duplicate_snapshot = create_character_list_entity_snapshot(
        [
            {"type": "character", "id": 0, "item": {"avatar": "alpha.png"}},
            {"type": "character", "id": 1, "item": {"avatar": "alpha.png"}},
        ]
    )
    assert create_character_list_page_reconcile_plan(
        before_snapshot["entities"],
        duplicate_snapshot,
        duplicate_snapshot["entities"],
        current_page=1,
        page_size=2,
        total_characters=2,
        total_groups=0,
    ) == {"mode": "fallback", "reason": "duplicate-entity-key"}
    assert create_character_list_page_reconcile_plan(
        before_snapshot["entities"],
        ordinary_after_snapshot,
        ordinary_after_snapshot["entities"],
        current_page=1,
        page_size=3,
        total_characters=3,
        total_groups=0,
        include_back_block=True,
    ) == {"mode": "fallback", "reason": "back-block"}


def create_after_delete_snapshot():
    return create_character_list_entity_snapshot(
        [
            {"type": "character", "id": 0, "item": {"avatar": "alpha.png"}},
            {"type": "character", "id": 1, "item": {"avatar": "gamma.png"}},
        ]
    )


def prove_delete_reconcile(before_snapshot, after_snapshot):
    delete_plan = create_character_delete_reconcile_plan(
        before_snapshot,
        after_snapshot,
        ["beta.png"],
        current_page=1,
        page_size=2,
    )
    assert delete_plan["mode"] == "incremental"
    assert delete_plan["deletedKeys"] == ["character:beta.png"]
    assert [entity["renderKey"] for entity in delete_plan["pageEntities"]] == [
        "character:alpha.png",
        "character:gamma.png",
    ]
    assert delete_plan["requiresIdentitySync"] is True
    assert delete_plan["paginationLabel"] == "1-2 / 2"
    assert delete_plan["currentPage"] == 1
    assert delete_plan["pageSize"] == 2


def prove_delete_reconcile_fallbacks(before_snapshot, after_snapshot):
    assert create_character_delete_reconcile_plan(
        before_snapshot,
        after_snapshot,
        ["beta.png", "gamma.png"],
        current_page=1,
        page_size=2,
    ) == {"mode": "fallback", "reason": "multi-delete"}
    assert create_character_delete_reconcile_plan(
        before_snapshot,
        after_snapshot,
        ["beta.png"],
        current_page=1,
        page_size=2,
        has_active_filter=True,
    ) == {"mode": "fallback", "reason": "active-filter"}
    assert create_character_delete_reconcile_plan(
        before_snapshot,
        after_snapshot,
        ["beta.png"],
        current_page=1,
        page_size=2,
        is_bulk_edit=True,
    ) == {"mode": "fallback", "reason": "bulk-edit"}
    assert create_character_delete_reconcile_plan(
        before_snapshot,
        after_snapshot,
        ["beta.png"],
        current_page=1,
        page_size=2,
        is_bogus_folder_open=True,
    ) == {"mode": "fallback", "reason": "bogus-folder"}
    assert create_character_delete_reconcile_plan(
        before_snapshot,
        after_snapshot,
        ["missing.png"],
        current_page=1,
        page_size=2,
    ) == {"mode": "fallback", "reason": "missing-before-entity"}
    assert create_character_delete_reconcile_plan(
        before_snapshot,
        before_snapshot,
        ["beta.png"],
        current_page=1,
        page_size=2,
    ) == {"mode": "fallback", "reason": "still-present-after-delete"}


def create_duplicate_snapshot():
    return create_character_list_entity_snapshot(
        [
            {"type": "character", "id": 0, "item": {"avatar": "alpha.png"}},
            {"type": "character", "id": 1, "item": {"avatar": "alpha.png"}},
        ]
    )


def prove_first_bulk_delete_page():
    bulk_after_snapshot = create_character_list_entity_snapshot(
        [
            {"type": "character", "id": 0, "item": {"avatar": "alpha.png"}},
            {"type": "character", "id": 1, "item": {"avatar": "bravo.png"}},
            {"type": "character", "id": 2, "item": {"avatar": "charlie.png"}},
            {"type": "character", "id": 3, "item": {"avatar": "delta.png"}},
            {"type": "character", "id": 4, "item": {"avatar": "echo.png"}},
            {"type": "character", "id": 5, "item": {"avatar": "hotel.png"}},
            {"type": "character", "id": 6, "item": {"avatar": "india.png"}},
            {"type": "character", "id": 7, "item": {"avatar": "juliet.png"}},
            {"type": "character", "id": 8, "item": {"avatar": "kilo.png"}},
            {"type": "character", "id": 9, "item": {"avatar": "lima.png"}},
        ]
    )
    bulk_plan = create_character_bulk_delete_page_plan(
        bulk_after_snapshot,
        ["foxtrot.png", "golf.png"],
        current_page=2,
        page_size=5,
    )
    assert bulk_plan["mode"] == "incremental"
    assert bulk_plan["currentPage"] == 2
    assert [entity["renderKey"] for entity in bulk_plan["pageEntities"]] == [
        "character:hotel.png",
        "character:india.png",
        "character:juliet.png",
        "character:kilo.png",
        "character:lima.png",
    ]
    assert bulk_plan["paginationLabel"] == "6-10 / 10"


def prove_clamped_bulk_delete_page(duplicate_snapshot):
    clamped_bulk_after_snapshot = create_character_list_entity_snapshot(
        [
            {"type": "character", "id": 0, "item": {"avatar": "alpha.png"}},
            {"type": "character", "id": 1, "item": {"avatar": "bravo.png"}},
            {"type": "character", "id": 2, "item": {"avatar": "charlie.png"}},
            {"type": "character", "id": 3, "item": {"avatar": "delta.png"}},
            {"type": "character", "id": 4, "item": {"avatar": "echo.png"}},
            {"type": "character", "id": 5, "item": {"avatar": "foxtrot.png"}},
            {"type": "character", "id": 6, "item": {"avatar": "golf.png"}},
            {"type": "character", "id": 7, "item": {"avatar": "hotel.png"}},
        ]
    )
    clamped_bulk_plan = create_character_bulk_delete_page_plan(
        clamped_bulk_after_snapshot,
        ["india.png", "juliet.png", "kilo.png"],
        current_page=3,
        page_size=5,
    )
    assert clamped_bulk_plan["currentPage"] == 2
    assert [entity["renderKey"] for entity in clamped_bulk_plan["pageEntities"]] == [
        "character:foxtrot.png",
        "character:golf.png",
        "character:hotel.png",
    ]
    assert clamped_bulk_plan["paginationLabel"] == "6-8 / 8"
    assert create_character_bulk_delete_page_plan(
        clamped_bulk_after_snapshot,
        [],
        current_page=1,
        page_size=5,
    ) == {"mode": "fallback", "reason": "no-deleted-avatars"}
    assert create_character_bulk_delete_page_plan(
        duplicate_snapshot,
        ["bravo.png"],
        current_page=1,
        page_size=5,
    ) == {"mode": "fallback", "reason": "duplicate-entity-key"}


def prove_bulk_button_and_count():
    delete_button = FakeElement()
    fallback = FakeElement()
    update_bulk_delete_button_state(
        delete_button, False, fallback, active_element=delete_button
    )
    assert delete_button.class_list.contains("disabled") is True
    assert delete_button.get_attribute("aria-disabled") == "true"
    assert delete_button.get_attribute("tabindex") == "-1"
    assert delete_button.blurred is True
    assert fallback.focused is True

    update_bulk_delete_button_state(
        delete_button, True, fallback, active_element=delete_button
    )
    assert delete_button.class_list.contains("disabled") is False
    assert delete_button.get_attribute("aria-disabled") == "false"
    assert delete_button.get_attribute("tabindex") == "0"

    selected_count = FakeElement()
    update_bulk_selection_count_state(
        {
            "selected_count": selected_count,
            "delete_button": delete_button,
            "fallback_focus_element": fallback,
        },
        2,
        locale="en",
    )
    assert selected_count.text_content == "2 sel"
    assert selected_count.get_attribute("title") == "2 characters selected"
    assert selected_count.get_attribute("aria-label") == "2 characters selected"
    assert delete_button.get_attribute("aria-disabled") == "false"
    assert get_bulk_selection_short_count_text(3, "zh-cn") == "3个"


def prove_bulk_selection_dom():
    alpha = FakeElement({"data-chid": "0"}, FakeCheckbox())
    beta = FakeElement({"data-chid": "1"}, FakeCheckbox())
    gamma = FakeElement({"data-chid": "2"}, FakeCheckbox())
    container = FakeContainer([alpha, beta, gamma])

    visible_selected_count = sync_bulk_selection_dom_state(container, [0, 2])
    assert visible_selected_count == 2
    assert alpha.class_list.contains("character_selected") is True
    assert alpha.get_attribute("aria-selected") == "true"
    assert alpha.get_attribute("aria-checked") == "true"
    assert alpha.checkbox.checked is True
    assert alpha.checkbox.get_attribute("aria-checked") == "true"
    assert beta.class_list.contains("character_selected") is False
    assert beta.get_attribute("aria-selected") == "false"
    assert beta.get_attribute("aria-checked") == "false"
    assert beta.checkbox.checked is False
    assert beta.checkbox.get_attribute("aria-checked") == "false"
    assert gamma.class_list.contains("character_selected") is True
    assert gamma.get_attribute("aria-selected") == "true"
    assert gamma.get_attribute("aria-checked") == "true"
    assert gamma.checkbox.checked is True
    assert gamma.checkbox.get_attribute("aria-checked") == "true"

    assert sync_bulk_selection_dom_state(None, [0]) == 0


def run_all_proofs():
    prove_character_state()
    prove_delete_preflight_and_navigation()
    before_snapshot, ordinary_after_snapshot = create_before_and_ordinary_snapshots()
    prove_ordinary_page_reconcile(before_snapshot, ordinary_after_snapshot)
    prove_page_reconcile_fallbacks(before_snapshot, ordinary_after_snapshot)
    after_snapshot = create_after_delete_snapshot()
    prove_delete_reconcile(before_snapshot, after_snapshot)
    prove_delete_reconcile_fallbacks(before_snapshot, after_snapshot)
    duplicate_snapshot = create_duplicate_snapshot()
    prove_first_bulk_delete_page()
    prove_clamped_bulk_delete_page(duplicate_snapshot)
    prove_bulk_button_and_count()
    prove_bulk_selection_dom()
