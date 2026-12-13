import * as stylex from '@stylexjs/stylex';
import { tagStyles } from '@/styles/character-contract.styles';
import { WorldEntryTemplate } from './WorldEntryTemplate';

// Native tag-view template reused by legacy workspace scripts.
export function WorkspaceHostTagViewTemplates() {
    return (
        <>
        {/* templates for JS to reuse when needed */}


        <div id="tag_view_template" className="template_element">
            <div className={`tag_view_item ${stylex.props(tagStyles.tagViewItem).className ?? ''}`}>
                <div className="drag-handle" data-i18n="[title]Drag to reorder tag">☰</div>
                <div title="Tag as folder" className="tag_as_folder fa-solid fa-folder-open right_menu_button" data-i18n="[title]Use tag as folder">
                    <span className="tag_folder_indicator"></span>
                </div>
                <div className="right_menu_button fa-solid fa-eye fa-fw eye-toggle"></div>
                <div className={`tag_view_color_picker ${stylex.props(tagStyles.tagViewColorPicker).className ?? ''}`} data-value="color"></div>
                <div className={`tag_view_color_picker ${stylex.props(tagStyles.tagViewColorPicker).className ?? ''}`} data-value="color2"></div>
                <div className={`tag_view_name ${stylex.props(tagStyles.tagViewName).className ?? ''}`} contentEditable="true"></div>
                <div className={`tag_view_counter ${stylex.props(tagStyles.tagViewCounter).className ?? ''}`}><span className="tag_view_counter_value"></span>&nbsp;<span data-i18n="tag_entries">entries</span></div>
                <div title="Delete tag" className={`tag_delete fa-solid fa-trash-can right_menu_button ${stylex.props(tagStyles.tagDelete).className ?? ''}`} data-i18n="[title]Delete tag"></div>
            </div>
        </div>
        <WorldEntryTemplate />
        </>
    );
}
