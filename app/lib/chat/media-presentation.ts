import * as stylex from '@stylexjs/stylex';
import type { CompiledStyles, StyleXStyles } from '@stylexjs/stylex';
import { m3ChatStyles } from '../../styles/m3-chat.styles';

/**
 * Compiled presentation for message media nodes built outside React.
 *
 * Legacy class names remain in template/native markup for scripts, frames and
 * E2E selectors; StyleX supplies the visual rules formerly in public/style.css.
 */
type StyleArg = CompiledStyles | StyleXStyles | false | null | undefined;
const sx = (...styles: ReadonlyArray<StyleArg>) => stylex.props(...styles).className ?? '';

const imageContainer = (active = false, gallery = false, error = false) => sx(
    m3ChatStyles.imgContainer,
    active ? m3ChatStyles.mediaWrapperEmpty : m3ChatStyles.imageContainerVisible,
    gallery && m3ChatStyles.errorControls,
    error && m3ChatStyles.errorControls,
);

const videoContainer = (active = false, error = false) => sx(
    m3ChatStyles.videoContainer,
    active ? m3ChatStyles.videoContainerActive : null,
    error && m3ChatStyles.errorControls,
);

export const chatMediaPresentationClasses = {
    wrapper: sx(m3ChatStyles.mediaWrapper),
    wrapperEmpty: sx(m3ChatStyles.mediaWrapperEmpty),
    fileWrapper: sx(m3ChatStyles.fileWrapper),
    imageContainer,
    imgContainer: imageContainer(),
    videoContainer: videoContainer(),
    videoActive: videoContainer(true),
    img: (error = false) => sx(m3ChatStyles.img, error ? m3ChatStyles.imgError : null),
    video: sx(m3ChatStyles.video),
    imageControlsVisible: sx(m3ChatStyles.imageControlsVisible),
    videoControlsVisible: sx(m3ChatStyles.videoControlsVisible),
    imgControls: sx(m3ChatStyles.mediaControls),
    videoControls: sx(m3ChatStyles.mediaControls),
    swipes: sx(m3ChatStyles.mediaControls, m3ChatStyles.swipeControls),
    swipeButton: sx(m3ChatStyles.mediaControlButton),
    swipeCounter: sx(m3ChatStyles.swipeCounter),
    caption: sx(m3ChatStyles.captionHidden),
    videoSwipePassThrough: sx(m3ChatStyles.videoSwipePassThrough),
    videoSwipeButton: sx(m3ChatStyles.videoSwipeButton),
    enlargedHolder: sx(m3ChatStyles.enlargedHolder),
    enlarged: sx(m3ChatStyles.enlarged),
    enlargedZoomed: sx(m3ChatStyles.enlarged, m3ChatStyles.enlargedZoomed),
    enlargedContainer: sx(m3ChatStyles.mediaPreviewToolbar),
    mediaPreviewToolbar: sx(m3ChatStyles.mediaPreviewToolbar),
    mediaPreviewToolbarButton: sx(m3ChatStyles.mediaPreviewToolbarButton),
};

/** Attach compiled presentation to native message nodes cloned from templates. */
export function applyChatMediaPresentation(container: Element | Document | null | undefined): void {
    if (!container) return;
    for (const element of Array.from(container.querySelectorAll('*'))) {
        const classList = element.classList;
        if (!classList) continue;
        const add = (value: string | null | undefined) => {
            if (!value) return;
            for (const name of value.split(/\s+/).filter(Boolean)) {
                if (!classList.contains(name)) classList.add(name);
            }
        };
        if (classList.contains('mes_img_container')) {
            add(chatMediaPresentationClasses.imgContainer);
            add(chatMediaPresentationClasses.imageControlsVisible);
            const image = element.querySelector('.mes_img');
            add(image ? chatMediaPresentationClasses.img(image.classList.contains('error')) : chatMediaPresentationClasses.img());
        }
        if (classList.contains('mes_video_container')) {
            add(chatMediaPresentationClasses.videoContainer);
            add(chatMediaPresentationClasses.videoControlsVisible);
            const video = element.querySelector('.mes_video');
            if (video?.getAttribute('src')) add(chatMediaPresentationClasses.videoActive);
            add(chatMediaPresentationClasses.video);
            const swipes = element.querySelector('.mes_img_swipes');
            if (swipes) add(chatMediaPresentationClasses.videoSwipePassThrough);
            for (const _button of element.querySelectorAll('.mes_img_swipe_left, .mes_img_swipe_right')) {
                add(chatMediaPresentationClasses.videoSwipeButton);
            }
        }
        if (classList.contains('mes_img_controls')) add(chatMediaPresentationClasses.imgControls);
        if (classList.contains('mes_video_controls')) add(chatMediaPresentationClasses.videoControls);
        if (classList.contains('mes_img_swipes')) add(chatMediaPresentationClasses.swipes);
        if (classList.contains('mes_img_swipe_left') || classList.contains('mes_img_swipe_right')) {
            add(chatMediaPresentationClasses.swipeButton);
        }
        if (classList.contains('mes_img_swipe_counter')) add(chatMediaPresentationClasses.swipeCounter);
        if (classList.contains('mes_img_caption')) add(chatMediaPresentationClasses.caption);
    }
}
