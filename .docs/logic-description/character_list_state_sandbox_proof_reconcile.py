"""Reconcile-plan helpers for the character list state sandbox proof."""


def get_character_list_entity_key(entity):
    entity_type = entity.get("type", "unknown")
    entity_id = entity.get("id", "unknown")
    item = entity.get("item") or {}

    if entity_type == "character":
        return f"character:{item.get('avatar') or entity_id}"
    if entity_type == "group":
        return f"group:{item.get('id') or entity_id}"
    if entity_type == "tag":
        return f"tag:{item.get('id') or entity_id}"
    return f"{entity_type}:{entity_id}"


def create_character_list_entity_snapshot(entities):
    snapshot_entities = []
    for render_index, entity in enumerate(entities):
        snapshot_entity = dict(entity)
        snapshot_entity["renderIndex"] = render_index
        snapshot_entity["renderKey"] = get_character_list_entity_key(entity)
        snapshot_entities.append(snapshot_entity)

    return {
        "entities": snapshot_entities,
        "total": len(snapshot_entities),
        "keys": [entity["renderKey"] for entity in snapshot_entities],
    }


def get_character_list_pagination_range_label(
    current_page, total_number, page_size, fallback_total=0
):
    actual_total = total_number or fallback_total
    current_page_size = page_size or 1
    safe_current_page = current_page or 1
    range_start = (
        ((safe_current_page - 1) * current_page_size + 1) if actual_total > 0 else 0
    )
    range_end = min(safe_current_page * current_page_size, actual_total)
    return f"{range_start}-{range_end} / {actual_total}"


def create_character_list_page_render_plan(
    page_entities,
    include_back_block=False,
    total_characters=0,
    total_groups=0,
    has_active_filter=False,
):
    display_count = sum(
        1 for entity in page_entities if entity.get("type") in {"character", "group"}
    )
    hidden_count = (total_characters + total_groups) - display_count

    return {
        "pageEntities": page_entities,
        "includeBackBlock": include_back_block,
        "displayCount": display_count,
        "hiddenCount": hidden_count,
        "showEmptyBlock": len(page_entities) == 0,
        "showHiddenBlock": hidden_count > 0 and has_active_filter,
    }


def _page_totals(*, total_characters, total_groups, has_active_filter=False):
    return {
        "total_characters": total_characters,
        "total_groups": total_groups,
        "has_active_filter": has_active_filter,
    }


def create_character_list_page_reconcile_plan(
    before_page_entities,
    after_snapshot,
    page_entities,
    current_page,
    page_size,
    *,
    include_back_block=False,
    **totals,
):
    render_options = _page_totals(**totals)

    def fallback(reason):
        return {"mode": "fallback", "reason": reason}

    if include_back_block:
        return fallback("back-block")
    if (
        not isinstance(before_page_entities, list)
        or not isinstance(page_entities, list)
        or after_snapshot is None
    ):
        return fallback("missing-entity-data")

    before_keys = [
        entity.get("renderKey") or get_character_list_entity_key(entity)
        for entity in before_page_entities
    ]
    after_keys = after_snapshot.get("keys", [])
    ordered_keys = [
        entity.get("renderKey") or get_character_list_entity_key(entity)
        for entity in page_entities
    ]

    if (
        len(set(before_keys)) != len(before_keys)
        or len(set(after_keys)) != len(after_keys)
        or len(set(ordered_keys)) != len(ordered_keys)
    ):
        return fallback("duplicate-entity-key")

    before_key_set = set(before_keys)
    ordered_key_set = set(ordered_keys)
    safe_page_size = page_size or 1
    safe_current_page = max(current_page or 1, 1)

    return {
        "mode": "incremental",
        "orderedKeys": ordered_keys,
        "reusedKeys": [key for key in ordered_keys if key in before_key_set],
        "insertedKeys": [key for key in ordered_keys if key not in before_key_set],
        "removedKeys": [key for key in before_keys if key not in ordered_key_set],
        "renderPlan": create_character_list_page_render_plan(
            page_entities,
            include_back_block=False,
            **render_options,
        ),
        "requiresIdentitySync": True,
        "paginationLabel": get_character_list_pagination_range_label(
            safe_current_page,
            after_snapshot["total"],
            safe_page_size,
        ),
        "currentPage": safe_current_page,
        "pageSize": safe_page_size,
    }


def create_character_delete_reconcile_plan(
    before_snapshot,
    after_snapshot,
    deleted_avatars,
    current_page,
    page_size,
    has_active_filter=False,
    is_bulk_edit=False,
    is_bogus_folder_open=False,
    is_print_pending=False,
):
    def fallback(reason):
        return {"mode": "fallback", "reason": reason}

    if not isinstance(deleted_avatars, list) or len(deleted_avatars) != 1:
        return fallback("multi-delete")
    if has_active_filter:
        return fallback("active-filter")
    if is_bulk_edit:
        return fallback("bulk-edit")
    if is_bogus_folder_open:
        return fallback("bogus-folder")
    if is_print_pending:
        return fallback("print-pending")

    deleted_key = f"character:{deleted_avatars[0]}"
    if deleted_key not in before_snapshot.get("keys", []):
        return fallback("missing-before-entity")
    if deleted_key in after_snapshot.get("keys", []):
        return fallback("still-present-after-delete")

    safe_page_size = page_size or 1
    total_pages = max(
        (after_snapshot.get("total", 0) + safe_page_size - 1) // safe_page_size, 1
    )
    safe_current_page = min(max(current_page or 1, 1), total_pages)
    page_start = (safe_current_page - 1) * safe_page_size
    page_entities = after_snapshot["entities"][page_start : page_start + safe_page_size]

    return {
        "mode": "incremental",
        "deletedKeys": [deleted_key],
        "pageEntities": page_entities,
        "requiresIdentitySync": True,
        "paginationLabel": get_character_list_pagination_range_label(
            safe_current_page,
            after_snapshot["total"],
            safe_page_size,
        ),
        "currentPage": safe_current_page,
        "pageSize": safe_page_size,
    }


def create_character_bulk_delete_page_plan(
    after_snapshot,
    deleted_avatars,
    current_page,
    page_size,
    has_active_filter=False,
    is_bogus_folder_open=False,
    is_print_pending=False,
):
    def fallback(reason):
        return {"mode": "fallback", "reason": reason}

    if not isinstance(deleted_avatars, list) or len(deleted_avatars) == 0:
        return fallback("no-deleted-avatars")
    if has_active_filter:
        return fallback("active-filter")
    if is_bogus_folder_open:
        return fallback("bogus-folder")
    if is_print_pending:
        return fallback("print-pending")
    if after_snapshot is None or not isinstance(after_snapshot.get("entities"), list):
        return fallback("missing-after-entity")
    after_keys = after_snapshot.get("keys", [])
    if len(set(after_keys)) != len(after_keys):
        return fallback("duplicate-entity-key")

    safe_page_size = page_size or 1
    total_pages = max(
        (after_snapshot.get("total", 0) + safe_page_size - 1) // safe_page_size, 1
    )
    safe_current_page = min(max(current_page or 1, 1), total_pages)
    page_start = (safe_current_page - 1) * safe_page_size
    page_entities = after_snapshot["entities"][page_start : page_start + safe_page_size]

    return {
        "mode": "incremental",
        "deletedKeys": [f"character:{avatar}" for avatar in deleted_avatars],
        "pageEntities": page_entities,
        "requiresIdentitySync": True,
        "paginationLabel": get_character_list_pagination_range_label(
            safe_current_page,
            after_snapshot["total"],
            safe_page_size,
        ),
        "currentPage": safe_current_page,
        "pageSize": safe_page_size,
    }
