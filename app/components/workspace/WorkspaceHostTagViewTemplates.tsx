import { Stack, Text } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { tagStyles } from '@/styles/character-contract.styles';
import { AppIcon } from '@/components/icons/AppIcon';

// Native tag-view template reused by legacy workspace scripts.
export function WorkspaceHostTagViewTemplates() {
    return (
        <>
        {/* templates for JS to reuse when needed */}


        <Stack id="tag_view_template" className="template_element">
            <Stack className={`tag_view_item ${stylex.props(tagStyles.tagViewItem).className ?? ''}`}>
                <Stack className="drag-handle" data-i18n="[title]Drag to reorder tag">☰</Stack>
                <Stack direction="horizontal" {...{ title: 'Tag as folder' }} className="tag_as_folder right_menu_button" data-i18n="[title]Use tag as folder">
                    <AppIcon name="folder-open" />
                    <Stack as="span" direction="horizontal" />
                </Stack>
                <Stack className="right_menu_button eye-toggle">
                    <AppIcon name="eye" />
                </Stack>
                <Stack className={`tag_view_color_picker ${stylex.props(tagStyles.tagViewColorPicker).className ?? ''}`} data-value="color" />
                <Stack className={`tag_view_color_picker ${stylex.props(tagStyles.tagViewColorPicker).className ?? ''}`} data-value="color2" />
                <Text as="div" type="inherit" className="tag_view_name" xstyle={tagStyles.tagViewName} {...{ contentEditable: true }}>{null}</Text>
                <Stack xstyle={tagStyles.tagViewCounter}><Stack as="span" direction="horizontal" />&nbsp;<Text as="span" data-i18n="tag_entries">entries</Text></Stack>
                <Stack direction="horizontal" {...{ title: 'Delete tag' }} className="tag_delete right_menu_button" xstyle={tagStyles.tagDelete} data-i18n="[title]Delete tag">
                    <AppIcon name="trash-can" />
                </Stack>
            </Stack>
        </Stack>
        </>
    );
}
