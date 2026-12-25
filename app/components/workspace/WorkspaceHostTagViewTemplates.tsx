import { Stack, Text } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { tagStyles } from '@/styles/character-contract.styles';

// Native tag-view template reused by legacy workspace scripts.
export function WorkspaceHostTagViewTemplates() {
    return (
        <>
        {/* templates for JS to reuse when needed */}


        <Stack id="tag_view_template" className="template_element">
            <Stack className={`tag_view_item ${stylex.props(tagStyles.tagViewItem).className ?? ''}`}>
                <Stack className="drag-handle" data-i18n="[title]Drag to reorder tag">☰</Stack>
                <div title="Tag as folder" className="tag_as_folder fa-solid fa-folder-open right_menu_button" data-i18n="[title]Use tag as folder">
                    <Stack as="span" direction="horizontal" className="tag_folder_indicator" />
                </div>
                <Stack className="right_menu_button fa-solid fa-eye fa-fw eye-toggle" />
                <Stack className={`tag_view_color_picker ${stylex.props(tagStyles.tagViewColorPicker).className ?? ''}`} data-value="color" />
                <Stack className={`tag_view_color_picker ${stylex.props(tagStyles.tagViewColorPicker).className ?? ''}`} data-value="color2" />
                <div className={`tag_view_name ${stylex.props(tagStyles.tagViewName).className ?? ''}`} contentEditable="true"></div>
                <Stack className={`tag_view_counter ${stylex.props(tagStyles.tagViewCounter).className ?? ''}`}><Stack as="span" direction="horizontal" className="tag_view_counter_value" />&nbsp;<Text as="span" data-i18n="tag_entries">entries</Text></Stack>
                <div title="Delete tag" className={`tag_delete fa-solid fa-trash-can right_menu_button ${stylex.props(tagStyles.tagDelete).className ?? ''}`} data-i18n="[title]Delete tag"></div>
            </Stack>
        </Stack>
        </>
    );
}
