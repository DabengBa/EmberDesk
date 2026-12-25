import DOMPurify from 'dompurify';
import { inlineSvgIcon } from './icons/inline-svg';
import { applyLocale } from './i18n/runtime';
import { toSafeString } from './utils/string.ts';

export type TemplateId =
    | 'assistantNote'
    | 'charTagImport'
    | 'chatLorebook'
    | 'chatRename'
    | 'deleteConfirm'
    | 'deleteTag'
    | 'duplicateConfirm'
    | 'formatting'
    | 'globalStylesPopup'
    | 'globalStylesPreference'
    | 'help'
    | 'hotkeys'
    | 'newChatConfirm'
    | 'quotaError'
    | 'samplerSelector'
    | 'scenarioOverride';

type TemplateData = Record<string, unknown>;
type TemplateBuilder = (data: TemplateData) => string;

function escapeHtml(value: unknown): string {
    return toSafeString(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const BUILTIN_TEMPLATES: Record<TemplateId, TemplateBuilder> = {
    assistantNote: () => `<div data-type="assistant_note">
    <div class="assistant_note_title">
        <b data-i18n="Note:">Note:</b> <span data-i18n="this chat is temporary and will be deleted as soon as you leave it.">this chat is temporary and will be deleted as soon as you leave it.</span>
    </div>
    <button class="assistant_note_import menu_button menu_button_icon margin0" data-i18n="[title]Import from JSONL" title="Import from JSONL">
        ${inlineSvgIcon('file-import')}
        <span data-i18n="Load">Load</span>
    </button>
    <button class="assistant_note_export menu_button menu_button_icon margin0" data-i18n="[title]Export as JSONL" title="Export as JSONL">
        ${inlineSvgIcon('file-export')}
        <span data-i18n="Save">Save</span>
    </button>
</div>`,

    charTagImport: (data) => `<h3><span data-i18n="Import Tags For _begin">Import Tags For </span>${escapeHtml(data.charName)}<span data-i18n="Import Tags For _end"></span></h3>
<div class="import_avatar_placeholder"></div>
<div class="import_tags_content justifyLeft">
    <small data-i18n="Click remove on any tag to remove it from this import.&lt;br /&gt;Select one of the import options to finish importing the tags.">
        Click remove on any tag to remove it from this import.<br />
        Select one of the import options to finish importing the tags.
    </small>

    <h4 class="m-t-1" data-i18n="Existing Tags">Existing Tags</h4>
    <div id="import_existing_tags_list" class="tags" style="min-height: 20px;"></div>

    <h4 class="m-t-1" data-i18n="New Tags">New Tags</h4>
    <div id="import_new_tags_list" class="tags" style="min-height: 20px;"></div>

    <div id="folder_tags_block" class="m-t-1">
        <h4 data-i18n="Folder Tags">Folder Tags</h4>
        <small data-i18n="The following tags will be auto-imported based on the currently selected folders">
            The following tags will be auto-imported based on the currently selected folders
        </small>
        <div id="import_folder_tags_list" class="tags" style="margin-top: 5px;"></div>
    </div>
</div>`,

    chatLorebook: () => `<div class="chat_world range-block flexFlowColumn flex-container">
    <div class="range-block-title">
        <h4>
            <span data-i18n="Chat Lorebook for">Chat Lorebook for</span> <span class="chat_name"></span>
        </h4>
    </div>
    <div class="range-block-counter justifyLeft flex-container flexFlowColumn margin-bot-10px">
        <span data-i18n="chat_world_template_txt">
            A selected World Info will be bound to this chat. When generating an AI reply,
            it will be combined with the entries from global and character lorebooks.
        </span>
    </div>
    <div class="range-block-range wide100p">
        <select class="chat_world_info_selector wide100p">
            <option value="">--- None ---</option>
        </select>
    </div>
</div>`,

    chatRename: () => `<h3 data-i18n="chat_rename_1">Enter the new name for the chat:</h3>
<small>
    <span data-i18n="chat_rename_2">!!Using an existing filename will produce an error!!</span><br>
    <span data-i18n="chat_rename_3">This will break the link between branch chats.</span><br>
    <span data-i18n="chat_rename_4">No need to add '.jsonl' at the end.</span><br>
</small>`,

    deleteConfirm: () => `<label class="delete-dialog-option" for="del_char_checkbox">
    <input type="checkbox" id="del_char_checkbox" checked />
    <span data-i18n="Also delete the chat files">Also delete the chat files</span>
</label>`,

    deleteTag: (data) => {
        const otherTags = Array.isArray(data.otherTags) ? data.otherTags : [];
        const options = otherTags
            .map((tag: unknown) => {
                const record = (tag && typeof tag === 'object') ? (tag as { id?: unknown; name?: unknown }) : {};
                return `<option value="${escapeHtml(record.id)}">${escapeHtml(record.name)}</option>`;
            })
            .join('\n    ');
        return `<h3 data-i18n="Delete Tag">Delete Tag</h3>
<div><span data-i18n="Do you want to delete the tag">Do you want to delete the tag</span> <div id="tag_to_delete" class="tags_inline inline-flex margin-r2"></div>?</div>
<div class="m-t-2 marginBot5" data-i18n="If you want to merge all references to this tag into another tag, select it below:">If you want to merge all references to this tag into another tag, select it below:</div>
<select id="merge_tag_select">
    <option value="">--- None ---</option>
    ${options}
</select>`;
    },

    duplicateConfirm: () => `<div>
    <h3 data-i18n="Are you sure you want to duplicate this character?">Are you sure you want to duplicate this character?</h3>
    <span data-i18n="If you just want to start a new chat with the same character...">If you just want to start a new chat with the same character, use "Start new chat" option in the bottom-left options menu.</span>
    <br>
</div>`,

    formatting: () => `<span data-i18n="help_format_1">Text formatting commands:</span>
<ul>
    <li><tt data-i18n="help_format_2">*text*</tt> - <span data-i18n="help_format_3">displays as </span><i data-i18n="help_format_4">italics</i></li>
    <li><tt data-i18n="help_format_5">**text**</tt> - <span data-i18n="help_format_6">displays as </span><b data-i18n="help_format_7">bold</b></li>
    <li><tt data-i18n="help_format_8">***text***</tt> - <span data-i18n="help_format_9">displays as </span><b><i data-i18n="help_format_10">bold italics</i></b></li>
    <li><tt data-i18n="help_format_11">__text__</tt> - <span data-i18n="help_format_12">displays as an </span><u data-i18n="help_format_13">underline</u></li>
    <li><tt data-i18n="help_format_14">~~text~~</tt> - <span data-i18n="help_format_15">displays as a </span><del data-i18n="help_format_16">strikethough</del></li>
    <li><tt data-i18n="help_format_17">[text](url)</tt> - <span data-i18n="help_format_18">displays as a </span><a href="#" data-i18n="help_format_19">hyperlink</a></li>
    <li><tt data-i18n="help_format_20">![text](url)</tt> - <span data-i18n="help_format_21">displays as an image</span></li>
    <li><tt data-i18n="help_format_22">\`\`\`text\`\`\`</tt> - <span data-i18n="help_format_23">displays as a code block (new lines allowed between the backticks)</span></li>
</ul>
<pre><code data-i18n="help_format_like_this"> like this</code></pre>
<ul>
    <li><tt data-i18n="help_format_24">\`text\`</tt> - <span data-i18n="help_format_25">displays as </span><code data-i18n="help_format_26">inline code</code></li>
    <li><tt data-i18n="help_format_27">&gt; text</tt> - <span data-i18n="help_format_28">displays as a blockquote (note the space after &gt;)</span></li>
    <blockquote data-i18n="help_format_like_this">like this</blockquote>
    <li><tt data-i18n="help_format_29"># text</tt> - <span data-i18n="help_format_30">displays as a large header (note the space)</span></li>
    <h1 data-i18n="help_format_like_this">like this</h1>
    <li><tt data-i18n="help_format_32">## text</tt> - <span data-i18n="help_format_33">displays as a medium header (note the space)</span></li>
    <h2 data-i18n="help_format_like_this">like this</h2>
    <li><tt data-i18n="help_format_35">### text</tt> - <span data-i18n="help_format_36">displays as a small header (note the space)</span></li>
    <h3 data-i18n="help_format_like_this">like this</h3>
</ul>`,

    globalStylesPopup: () => `<div class="flex-container flexFlowColumn">
    <h3 data-i18n="Creator's Notes contain CSS style tags. Do you want to apply them just to Creator's Notes or to the entire application?" class="margin0">
        Creator's Notes contain CSS style tags. Do you want to apply them just to Creator's Notes or to the entire application?
    </h3>
    <h4 data-i18n="CAUTION: Malformed styles may cause issues." class="neutral_warning">
        CAUTION: Malformed styles may cause issues.
    </h4>
    <hr>
    <small>
        <span data-i18n="To change the preference later, use the">
            To change the preference later, use the
        </span>
        <code>${inlineSvgIcon('palette')}</code>
        <span data-i18n="button in the Creator's Notes block.">
            button in the Creator's Notes block.
        </span>
    </small>
    <label for="creator_styles_preview" data-i18n="CSS preview">CSS preview</label>
    <textarea id="creator_styles_preview" class="text_pole textarea_compact monospace" rows="8" readonly></textarea>
    <small class="justifyLeft">
        <b data-i18n="Note:">
            Note:
        </b>
        <span data-i18n="Class names will be automatically prefixed with 'custom-'.">
            Class names will be automatically prefixed with 'custom-'.
        </span>
    </small>
</div>`,

    globalStylesPreference: () => `<div class="flex-container flexFlowColumn">
    <h3 data-i18n="Choose how to apply CSS style tags if they are defined in Creator's Notes of this character:" class="margin0">
        Choose how to apply CSS style tags if they are defined in Creator's Notes of this character:
    </h3>
    <h4 data-i18n="CAUTION: Malformed styles may cause issues." class="neutral_warning">
        CAUTION: Malformed styles may cause issues.
    </h4>
    <label class="checkbox_label" for="global_styles_forbidden">
        <input type="radio" id="global_styles_forbidden" name="global_styles_preference" />
        <span data-i18n="Just to Creator's Notes">Just to Creator's Notes</span>
    </label>
    <label class="checkbox_label" for="global_styles_allowed">
        <input type="radio" id="global_styles_allowed" name="global_styles_preference" />
        <span data-i18n="Apply to the entire app">Apply to the entire app</span>
    </label>
    <small data-i18n="Changes apply immediately.">Changes apply immediately.</small>
</div>`,

    help: () => `<span data-i18n="help_1">Hello there! Please select the help topic you would like to learn more about:</span>
<ul>
    <li><a href="#" data-displayHelp="1" data-i18n="help_2">Slash Commands</a> (<span data-i18n="help_or">or</span> <tt>/help slash</tt>)</li>
    <li><a href="#" data-displayHelp="2" data-i18n="help_3">Formatting</a> (<span data-i18n="help_or">or</span> <tt>/help format</tt>)</li>
    <li><a href="#" data-displayHelp="3" data-i18n="help_4">Hotkeys</a> (<span data-i18n="help_or">or</span> <tt>/help hotkeys</tt>)</li>
    <li><a href="#" data-displayHelp="4" data-i18n="help_5">&lcub;&lcub;Macros&rcub;&rcub;</a> (<span data-i18n="help_or">or</span> <tt>/help macros</tt>)</li>
</ul>
<br>
<b>
    <span data-i18n="help_6">Still got questions left? The</span> <a target="_blank" href="#" data-i18n="help_7">Official Documentation Website</a><span data-i18n="help_8"> has much more information!</span>
</b>`,

    hotkeys: () => `<div>
    <strong data-i18n="help_hotkeys_0">Chat Hotkeys</strong>
    &nbsp;·&nbsp;
    <a href="#" data-open-hotkeys-dialog data-i18n="Keyboard shortcuts">Keyboard shortcuts</a>
</div>
<ul>
    <li><kbd data-i18n="help_hotkeys_1">Up</kbd> = <span data-i18n="help_hotkeys_2">Edit last message in chat</span></li>
    <li><kbd data-i18n="help_hotkeys_3">Ctrl+Up</kbd> = <span data-i18n="help_hotkeys_4">Edit last USER message in chat</span></li>
    <li><kbd>Ctrl+Enter</kbd> = <span data-i18n="help_hotkeys_10_1">save the active edit; in the chat input, send a draft or attachment, or regenerate the reply if empty</span></li>
    <li><kbd>Enter</kbd> / <kbd>Shift+Enter</kbd> = <span data-i18n="help_hotkeys_newline">insert a line break in the chat input or message editor</span></li>
    <li><kbd data-i18n="help_hotkeys_15">Escape</kbd> = <span data-i18n="help_hotkeys_16">stop AI response generation, close UI panels, cancel message edit</span></li>
    <li><kbd data-i18n="help_hotkeys_17">Ctrl+Shift+Up</kbd> = <span data-i18n="help_hotkeys_18">Scroll to context line</span></li>
    <li><kbd data-i18n="help_hotkeys_19">Ctrl+Shift+Down</kbd> = <span data-i18n="help_hotkeys_20">Scroll chat to bottom</span></li>
</ul>
<div>
    <strong data-i18n="help_hotkeys_20">Markdown Hotkeys</strong>
</div>
<div>
    <small>
        <span data-i18n="help_hotkeys_21">Works in the chatbar and textareas marked with this icon:</span>
        <code>${inlineSvgIcon('markdown')}</code>
    </small>
</div>
<ul>
    <li><kbd>Ctrl+B</kbd> = <span data-i18n="help_hotkeys_22">**bold**</span></li>
    <li><kbd>Ctrl+I</kbd> = <span data-i18n="help_hotkeys_23">*italic*</span></li>
    <li><kbd>Ctrl+U</kbd> = <span data-i18n="help_hotkeys_24">__underline__</span></li>
    <li><kbd>Ctrl+K</kbd> = <span data-i18n="help_hotkeys_25">\`inline code\`</span></li>
    <li><kbd>Ctrl+Shift+~</kbd> = <span data-i18n="help_hotkeys_26">~~strikethrough~~</span></li>
</ul>`,

    newChatConfirm: () => `<label for="del_chat_checkbox" class="checkbox_label justifyCenter" data-i18n="[title]If necessary, you can later restore this chat file from the /backups folder" title="If necessary, you can later restore this chat file from the /backups folder">
    <input type="checkbox" id="del_chat_checkbox" />
    <small data-i18n="Also delete the current chat file">Also delete the current chat file</small>
</label>`,

    quotaError: () => `<h3 data-i18n="Request could not be completed">Request could not be completed</h3>
<p data-i18n="Check the quota or usage limits for your configured model service.">Check the quota or usage limits for your configured model service.</p>
<p data-i18n="If quota is available, retry later or check the service status.">If quota is available, retry later or check the service status.</p>`,

    samplerSelector: () => `<div class="title_restorable flexFlowColumn alignItemsBaseline">
    <div class="flex-container justifySpaceBetween alignItemsBaseline wide100p">
        <h3 data-i18n="Sampler Select">Sampler Select</h3>
        <div class="flex-container alignItemsBaseline">
            <div id="resetSelectedSamplers" class="menu_button menu_button_icon" data-i18n="[title]Reset custom sampler selection" title="Reset custom sampler selection">
                ${inlineSvgIcon('recycle')}
                <span data-i18n="Reset">Reset</span>
            </div>
            <div id="prioritizeManuallySelectedSamplers" class="menu_button menu_button_icon" data-i18n="[title]Prioritize showing samplers manually selected from this popup." title="Prioritize showing samplers manually selected from this popup.">
                ${inlineSvgIcon('lock')}
                <span data-i18n="Prioritize">Prioritize</span>
            </div>
            <div class="margin5" data-i18n="[title]Toggle on to force the samplers selected in this menu to be shown when switching to the current API Type (API Connections Panel). By default, EmberDesk automatically selects samplers used or needed by the selected API Type." title="Toggle on to force the samplers selected in this menu to be shown when switching to the current API Type (API Connections Panel). By default, EmberDesk automatically selects samplers used or needed by the selected API Type.">${inlineSvgIcon('exclamation-circle')}</div>
        </div>
    </div>
    <small data-i18n="Here you can toggle the display of individual samplers. (WIP)">Here you can toggle the display of individual samplers. (WIP)</small>
</div>
<hr>`,

    scenarioOverride: () => `<div class="scenario_override flexFlowColumn flex-container justifyLeft">
    <div class="title_restorable alignItemsBaseline">
        <h3><span data-i18n="Chat Character Settings Override" class="margin0">Chat Character Settings Override</span></h3>
        <div class="menu_button menu_button_icon remove_scenario_override">
            ${inlineSvgIcon('trash-can')}
            <span data-i18n="Remove">Remove</span>
        </div>
    </div>
    <div>
        <strong data-i18n="Unique to this chat.">Unique to this chat.</strong>
        <span data-i18n="The following values will be used instead of the value set in the character card.">The following values will be used instead of the value set in the character card.</span>
        <span data-i18n="Branches inherit the overrides from their parent, and can be changed individually after that.">Branches inherit the overrides from their parent, and can be changed individually after that.</span>
    </div>
    <hr>
    <div class="wide100p flex-container flexFlowColumn">
        <h4 class="flex-container alignItemsBaseline">
            <span data-i18n="Scenario">Scenario</span>
            <span class="editor_maximize right_menu_button" data-for="chat_scenario_override" title="Expand the editor" data-i18n="[title]Expand the editor">${inlineSvgIcon('expand')}</span>
        </h4>
        <div>
            <textarea id="chat_scenario_override" class="chat_scenario text_pole" rows="6" data-i18n="[placeholder]Type Scenario here..." placeholder="Type Scenario here..."></textarea>
        </div>
        <h4 class="flex-container alignItemsBaseline">
            <span data-i18n="Main Prompt">Main Prompt</span>
            <small>
                <small>&mdash;</small>
                ${inlineSvgIcon('user-cog')}
                <b data-i18n="Prefer Char. Prompt">Prefer Char. Prompt</b>
                <span data-i18n="MUST be enabled!">MUST be enabled!</span>
            </small>
            <span class="editor_maximize right_menu_button" data-for="chat_system_prompt_override" title="Expand the editor" data-i18n="[title]Expand the editor">${inlineSvgIcon('expand')}</span>
        </h4>
        <div>
            <textarea id="chat_system_prompt_override" class="chat_system_prompt text_pole" rows="6" data-i18n="[placeholder]Type System Prompt here..." placeholder="Type System Prompt here..."></textarea>
        </div>
    </div>
</div>`,
};

function notifyTemplateError(): void {
    void import('./notifications.ts').then(({ default: toastr }) => {
        toastr.error('Check the DevTools console for more information.', 'Error rendering template');
    }).catch(() => {});
}

function renderMarkup(templateId: string, templateData: TemplateData = {}): string {
    const builder = Object.prototype.hasOwnProperty.call(BUILTIN_TEMPLATES, templateId)
        ? BUILTIN_TEMPLATES[templateId as TemplateId]
        : undefined;
    if (!builder) {
        throw new Error(`Unknown built-in template: ${templateId}`);
    }
    return builder(templateData);
}

export async function renderTemplateFragment(
    templateId: string,
    templateData: TemplateData = {},
): Promise<DocumentFragment> {
    const markup = await renderTemplateAsync(templateId, templateData, false, false);
    const fragment = DOMPurify.sanitize(markup ?? '', { RETURN_DOM_FRAGMENT: true }) ?? document.createDocumentFragment();
    applyLocale(fragment);
    return fragment;
}

export async function renderTemplateAsync(
    templateId: string,
    templateData: TemplateData = {},
    sanitize = true,
    localize = true,
): Promise<string | undefined> {
    try {
        let html = renderMarkup(templateId, templateData);

        if (localize) {
            const temp = document.createElement('div');
            temp.innerHTML = html;
            applyLocale(temp);
            html = temp.innerHTML;
        }

        if (sanitize) {
            html = DOMPurify.sanitize(html);
        }

        return html;
    } catch (error) {
        console.error(`Failed to render template ${templateId}`, error);
        notifyTemplateError();
        return undefined;
    }
}
