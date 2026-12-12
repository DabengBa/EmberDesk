function WorldEntryFields() {
    return (
        <>
            <div className="wi-accordion" data-group="trigger" data-default="open">
                <div className="wi-accordion-header" data-i18n="Trigger Conditions">Trigger Conditions</div>
                <div className="wi-accordion-content">
                    <div className="flex-container wide100p alignitemscenter">
                        <div {...{ name: 'keywordsAndLogicBlock' }} className="flex-container wide100p alignitemscenter">
                            <div className="world_entry_form_control keyprimary flex1">
                                <small className="textAlignCenter" data-i18n="Primary Keywords">Primary Keywords</small>
                                <select className="keyprimaryselect keyselect" name="key" data-i18n="[placeholder]Keywords or Regexes" {...{ placeholder: 'Keywords or Regexes' }} multiple></select>
                                <textarea className="text_pole keyprimarytextpole mobile" name="key" rows={1} data-i18n="[placeholder]Comma separated list" placeholder="Comma separated list" style={{ display: "none" }}></textarea>
                            </div>
                        </div>
                        <div {...{ name: 'perEntryOverridesBlock' }} className="flex-container wide100p alignitemscenter">
                            <div className="world_entry_form_control flex1">
                                <small className="textAlignCenter" data-i18n="Scan Depth">Scan Depth</small>
                                <input className="text_pole margin0" name="scanDepth" type="number" placeholder="Use global setting" data-i18n="[placeholder]Use global setting" max="1000" />
                            </div>
                            <div className="world_entry_form_control flex1">
                                <small className="textAlignCenter" data-i18n="Case-Sensitive">Case-Sensitive</small>
                                <select name="caseSensitive" className="text_pole widthNatural margin0">
                                    <option value="null" data-i18n="Use global">Use global</option>
                                    <option value="true" data-i18n="Yes">Yes</option>
                                    <option value="false" data-i18n="No">No</option>
                                </select>
                            </div>
                            <div className="world_entry_form_control flex1">
                                <small className="textAlignCenter" data-i18n="Whole Words">Whole Words</small>
                                <select name="matchWholeWords" className="text_pole widthNatural margin0">
                                    <option value="null" data-i18n="Use global">Use global</option>
                                    <option value="true" data-i18n="Yes">Yes</option>
                                    <option value="false" data-i18n="No">No</option>
                                </select>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="wi-accordion" data-group="content" data-default="open">
                    <div className="wi-accordion-header" data-i18n="Content">Content</div>
                    <div className="wi-accordion-content">
                        <div {...{ name: 'contentAndCharFilterBlock' }} className="world_entry_thin_controls wi-content-grid flex2">
                            <div className="world_entry_form_control flex1">
                                <button type="button" className="wi-content-open" title="Open content editor" data-i18n="[title]Open content editor">
                                    <span className="wi-content-preview is-empty" data-i18n="No content yet">No content yet</span>
                                    <span className="wi-content-summary-meta">
                                        <span className="wi-content-counter">
                                            <span data-i18n="extension_token_counter">Tokens:</span>&nbsp;<span className="world_entry_form_token_counter" data-first-run="true">counting...</span>
                                        </span>
                                        <span className="wi-content-summary-icon fa-solid fa-expand" aria-hidden="true"></span>
                                    </span>
                                </button>
                                <div className="wi-content-editor-modal" role="dialog" aria-modal="true" aria-labelledby="wi-content-editor-title" aria-hidden="true" hidden>
                                    <div className="wi-content-editor-backdrop"></div>
                                    <div className="wi-content-editor-panel">
                                        <div className="wi-content-editor-header">
                                            <div className="wi-content-editor-heading">
                                                <strong className="wi-content-editor-title" id="wi-content-editor-title" data-i18n="Content editor">Content editor</strong>
                                                <span className="wi-content-editor-meta">
                                                    <span data-i18n="extension_token_counter">Tokens:</span>&nbsp;<span className="world_entry_form_token_counter" data-first-run="true">counting...</span>
                                                    <span className="world_entry_form_uid_value" data-first-run="true"></span>
                                                </span>
                                            </div>
                                            <button type="button" className="menu_button menu_button_icon wi-content-editor-close" title="Close" aria-label="Close" data-i18n="[title]Close;[aria-label]Close">
                                                <i className="fa-solid fa-xmark"></i>
                                            </button>
                                        </div>
                                        <textarea className="text_pole" name="content" rows={16} data-i18n="[placeholder]What this keyword should mean to the AI, sent verbatim" placeholder="What this keyword should mean to the AI, sent verbatim"></textarea>
                                        <div className="wi-content-editor-footer">
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="wi-accordion" data-group="matchScope" data-default="closed">
                    <div className="wi-accordion-header" data-i18n="Match Scope">Match Scope</div>
                    <div className="wi-accordion-content">
                        <div className="flex-container flexFlowRow flexGap10">
                            <small className="flex-container flex1 flexFlowColumn">
                                <label className="checkbox flex-container alignItemsCenter flexNoGap">
                                    <input type="checkbox" name="matchCharacterDescription" />
                                    <span data-i18n="Character Description">Character Description</span>
                                </label>
                                <label className="checkbox flex-container alignItemsCenter flexNoGap">
                                    <input type="checkbox" name="matchScenario" />
                                    <span data-i18n="Scenario">Scenario</span>
                                </label>
                            </small>
                            <label className="checkbox flex-container alignItemsCenter flexNoGap">
                                <input type="checkbox" name="matchCharacterDepthPrompt" />
                                <span data-i18n="Character's Note">Character's Note</span>
                            </label>
                            <label className="checkbox flex-container alignItemsCenter flexNoGap">
                                <input type="checkbox" name="matchCreatorNotes" />
                                <span data-i18n="Creator's Notes">Creator's Notes</span>
                            </label>
                        </div>
                    </div>
                </div>
                <div className="wi-accordion" data-group="injection" data-default="closed">
                    <div className="wi-accordion-header" data-i18n="Injection Settings">Injection Settings</div>
                    <div className="wi-accordion-content" data-populate="injection">
                    </div>
                </div>
                <div className="world_entry_thin_controls commentContainer">
                </div>
            </div>
        </>
    );
}

export function WorldEntryTemplate() {
    return (
        <div id="entry_edit_template" className="template_element">
            <div className="world_entry">
                <form className="world_entry_form wi-card-entry">
                    <div className="inline-drawer wide100p">
                        <div className="wi-card-header inline-drawer-header gap5px padding0">
                            <div className="wi-card-expand-button fa-solid fa-chevron-right" role="button" tabIndex={0} title="Expand entry" aria-label="Expand entry" aria-expanded="false" data-i18n="[title]Expand entry"></div>
                            <div className="wi-card-body-wrap">
                                <div className="wi-card-title-row flex-container alignitemscenter wide100p">
                                    <div className="wi-card-title-field">
                                        <textarea className="wi-card-title-input text_pole" rows={1} name="comment" title="Edit entry title" data-i18n="[placeholder]Entry Title/Memo;[title]Edit entry title" placeholder="Entry Title/Memo"></textarea>
                                        <i className="wi-card-title-edit fa-solid fa-pencil" aria-hidden="true"></i>
                                    </div>
                                    <select name="position" className="wi-card-position-control" title="Position" data-i18n="[title]Position">
                                        <option value="0" data-role="">WI</option>
                                        <option value="4" data-role="0">@D ⚙️</option>
                                        <option value="4" data-role="1">@D 👤</option>
                                        <option value="4" data-role="2">@D 🤖</option>
                                    </select>
                                    <select name="entryStateSelector" className="text_pole widthNatural margin0" data-i18n="[title]WI Entry Status:🔵 Constant🟢 Normal" title="WI Entry Status:&#13;🔵 Constant&#13;🟢 Normal">
                                        <option value="constant" title="Constant" data-i18n="[title]WI_Entry_Status_Constant">🔵</option>
                                        <option value="normal" title="Normal" data-i18n="[title]WI_Entry_Status_Normal">🟢</option>
                                    </select>
                                </div>
                            </div>
                            <button type="button" className="wi-card-active-toggle killSwitch" name="entryKillSwitch" title="Toggle entry active state" data-i18n="[title]Toggle entry active state" aria-label="Toggle entry active state" aria-pressed="true">
                                <span className="wi-card-active-toggle-track">
                                    <span className="wi-card-active-toggle-knob"></span>
                                </span>
                            </button>
                        </div>
                        <div className="inline-drawer-content inline-drawer-outlet flex-container paddingBottom5px wide100p">
                            {/* Outlet for world_entry_edit (accordion form) */}
                        </div>
                    </div>
                </form>
            </div>
            <div className="world_entry_edit">
                <WorldEntryFields />
                <div className="wi-accordion" data-group="advanced" data-default="closed">
                    <div className="wi-accordion-header" data-i18n="Advanced">Advanced</div>
                    <div className="wi-accordion-content">
                        <div className="flex-container wide100p flexGap10">
                            <div className="flex4 flex-container flexFlowColumn flexNoGap">
                                <div className="flex-container justifySpaceBetween">
                                    <small {...{ htmlFor: 'characterFilter' }} data-i18n="Filter to Characters or Tags">
                            Filter to Characters or Tags
                                    </small>
                                    <label className="checkbox_label flexNoGap margin-r5">
                                        <input type="checkbox" name="character_exclusion" />
                                        <span>
                                            <small title="Switch the Character/Tags filter around to exclude the listed characters and tags from matching for this entry" data-i18n="[title]Switch the Character/Tags filter around to exclude the listed characters and tags from matching for this entry">
                                                <span data-i18n="Exclude">Exclude</span>
                                                <div className="fa-solid fa-circle-info opacity50p"></div>
                                            </small>
                                        </span>
                                    </label>
                                </div>
                                <div className="range-block-range">
                                    <select name="characterFilter" multiple>
                                        <option value="" data-i18n="-- Characters not found --">
                                -- Characters not found --
                                        </option>
                                    </select>
                                </div>
                            </div>
                            <div className="flex4">
                                <div className="flex-container justifySpaceBetween">
                                    <small>
                                        <span data-i18n="Filter to Generation Triggers">
                                Filter to Generation Triggers
                                        </span>
                                    </small>
                        {/* Not a real control. Used to make label heights even. */}
                                    <label className="checkbox_label">
                                        <input type="checkbox" name="__invisible" />
                                        <span><small>&nbsp;</small></span>
                                    </label>
                                </div>
                                <div className="range-block-range">
                                    <select name="triggers" multiple>
                                        <option data-i18n="All" value="all">All</option>
                                        <option data-i18n="Normal" value="normal">Normal</option>
                                    </select>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <div {...{ name: 'WIEntryBottomControls' }} className="flex-container flex1 justifySpaceBetween world_entry_form_horizontal">
                    <div className="flex-container flexFlowColumn flexNoGap wi-enter-footer-text">
                        <label className="checkbox flex-container">
                            <input type="checkbox" name="useProbability" />
                            <span data-i18n="Use Probability">Use Probability</span>
                        </label>
                        <label className="checkbox flex-container">
                            <input type="checkbox" name="addMemo" />
                            <span data-i18n="Add Memo">Add Memo</span>
                        </label>
                    </div>
                    <div className="wi-card-actions flex-container alignitemscenter">
                        <i className="menu_button move_entry_button fa-solid fa-right-left" title="Move/Copy Entry to Another Lorebook" data-i18n="[title]Move/Copy Entry to Another Lorebook"></i>
                        <i className="menu_button duplicate_entry_button fa-solid fa-paste" title="Duplicate world info entry" data-i18n="[title]Duplicate world info entry"></i>
                        <i className="menu_button delete_entry_button fa-solid fa-trash-can" title="Delete world info entry" data-i18n="[title]Delete world info entry"></i>
                    </div>
                </div>
            </div>
        </div>
    );
}
