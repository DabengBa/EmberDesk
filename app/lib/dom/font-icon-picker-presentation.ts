import * as stylex from '@stylexjs/stylex';
import { fontIconPickerStyles } from '@/styles/font-icon-picker.styles';

const classes = {
    popup: stylex.props(fontIconPickerStyles.popup).className,
    content: stylex.props(fontIconPickerStyles.content).className,
    container: stylex.props(fontIconPickerStyles.container).className,
    search: stylex.props(fontIconPickerStyles.search).className,
    grid: stylex.props(fontIconPickerStyles.grid).className,
    option: stylex.props(fontIconPickerStyles.option).className,
};

function addClasses(element: Element | null, value: string | undefined): void {
    if (element && value) element.classList.add(...value.split(/\s+/).filter(Boolean));
}

/** Apply compiled styles to the existing picker nodes and their real popup host. */
export function applyFontIconPickerPresentation(container: Element, popup: Element, content: Element): void {
    addClasses(popup, classes.popup);
    addClasses(content, classes.content);
    addClasses(container, classes.container);
    addClasses(container.querySelector('.faQuery-container'), classes.search);
    addClasses(container.querySelector('.faPicker'), classes.grid);
    for (const option of container.querySelectorAll('.faPicker .menu_button')) addClasses(option, classes.option);
}
