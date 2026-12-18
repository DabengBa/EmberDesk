import { describe, expect, test } from 'vitest';
import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('M5 chat message media StyleX ownership', () => {
    test('compiled media presentation owns every live message media node', () => {
        const base = read('app/styles/workspace-effects.css');
        const styles = [
            read('app/styles/m3-chat.styles.ts'),
            read('app/styles/m3-chat.m3-chat-styles.styles-part1.ts'),
            read('app/styles/m3-chat.m3-chat-styles.styles-part2.ts'),
            read('app/styles/m3-chat.m3-chat-styles.styles-part3.ts'),
        ].join('\n');
        const bridge = read('app/compat/workspace-chat-media-presentation.ts');
        const service = read('public/scripts/chat-message-render-service.js');
        const row = read('app/components/main-chat/MainChatMessageRow.tsx');
        const config = read('vite.config.ts');
        const host = [
            read('app/components/workspace/WorkspaceHost.tsx'),
            read('app/components/workspace/WorkspaceHostTemplates.tsx'),
        ].join('\n');

        const mediaSection = base;

        expect(mediaSection).not.toMatch(/\.mes \.mes_media_wrapper/);
        expect(mediaSection).not.toMatch(/\.mes_media_wrapper:not\(:empty\)/);
        expect(mediaSection).not.toMatch(/\.mes \.mes_img_container/);
        expect(mediaSection).not.toMatch(/\.mes \.mes_video_container/);
        expect(mediaSection).not.toMatch(/\.mes_img_swipes/);
        expect(mediaSection).not.toMatch(/\.mes_img_controls/);
        expect(mediaSection).not.toMatch(/\.mes_video_controls/);
        expect(mediaSection).not.toMatch(/\.mes_img_swipe_counter/);
        expect(mediaSection).not.toMatch(/\.img_enlarged/);
        expect(mediaSection).not.toMatch(/\.media-preview-toolbar/);
        expect(mediaSection).not.toMatch(/\.mes_video/);

        expect(styles).toMatch(/mediaWrapper:\s*\{[\s\S]*display: 'flex'/);
        expect(styles).toMatch(/mediaWrapperEmpty:\s*\{[\s\S]*display: 'none'/);
        expect(styles).toMatch(/fileWrapper:\s*\{[\s\S]*marginBlockStart: '0\.5em'/);
        expect(styles).toMatch(/videoContainerActive:\s*\{[\s\S]*display: 'flex'/);
        expect(styles).toMatch(/img:\s*\{[\s\S]*maxHeight: '40vh'/);
        expect(styles).toMatch(/imgError:\s*\{[\s\S]*visibility: 'hidden'/);
        expect(styles).toMatch(/video:\s*\{[\s\S]*maxHeight: '400px'/);
        expect(styles).toMatch(/mediaControls:\s*\{[\s\S]*opacity: 0/);
        expect(styles).toMatch(/swipeControls:\s*\{[\s\S]*insetBlockEnd: 0/);

        expect(styles).toMatch(/mediaControlButton:\s*\{[\s\S]*':hover': \{ filter: 'brightness\(150%\)' \}/);
        expect(styles).toMatch(/mediaControlButton:\s*\{[\s\S]*'::before': \{/);
        expect(styles).toMatch(/imageControlsVisible:\s*\{[\s\S]*':is\(:hover, :focus-within, :has\(\.mes_img\.error\)\) \.mes_img_swipes'/);
        expect(styles).toMatch(/videoControlsVisible:\s*\{[\s\S]*':is\(:hover, :focus-within\) \.mes_video_controls'/);
        expect(styles).toMatch(/errorControls:\s*\{[\s\S]*background: 'none'/);
        expect(styles).toMatch(/captionHidden:\s*\{[\s\S]*':is\(body:not\(\.caption\) &\)'/);
        expect(styles).toMatch(/swipeCounter:\s*\{[\s\S]*fontWeight: 600/);
        expect(styles).toMatch(/videoSwipePassThrough:\s*\{[\s\S]*pointerEvents: 'none'/);
        expect(styles).toMatch(/videoSwipeButton:\s*\{[\s\S]*pointerEvents: 'auto'/);
        expect(styles).toMatch(/enlargedHolder:\s*\{[\s\S]*minHeight: '120px'/);
        expect(styles).toMatch(/enlarged:\s*\{[\s\S]*cursor: 'zoom-in'/);
        expect(styles).toMatch(/enlargedZoomed:\s*\{[\s\S]*cursor: 'zoom-out'/);
        expect(styles).toMatch(/mediaPreviewToolbar:\s*\{[\s\S]*insetBlockStart: '10px'/);
        expect(styles).toMatch(/mediaPreviewToolbar:\s*\{[\s\S]*':focus-visible': \{/);

        expect(row).toContain('appendSx(\'mes_media_wrapper\', m3ChatStyles.mediaWrapper)');
        expect(bridge).toContain('export const chatMediaPresentationClasses');
        expect(bridge).toContain('m3ChatStyles.imgContainer');
        expect(bridge).toContain('active ? m3ChatStyles.mediaWrapperEmpty : m3ChatStyles.imageContainerVisible');
        expect(bridge).toContain('m3ChatStyles.videoContainer');
        expect(bridge).toContain('active ? m3ChatStyles.videoContainerActive : null');
        expect(bridge).toContain('m3ChatStyles.img');
        expect(bridge).toContain('error ? m3ChatStyles.imgError : null');
        expect(bridge).toContain('m3ChatStyles.mediaControls, m3ChatStyles.swipeControls');
        expect(bridge).toContain('m3ChatStyles.mediaControls');
        expect(bridge).toContain('m3ChatStyles.swipeCounter');
        expect(bridge).toContain('m3ChatStyles.mediaControlButton');
        expect(bridge).toContain('m3ChatStyles.captionHidden');
        expect(bridge).toContain('m3ChatStyles.videoSwipePassThrough');
        expect(bridge).toContain('m3ChatStyles.videoSwipeButton');
        expect(bridge).toContain('m3ChatStyles.enlargedHolder');
        expect(bridge).toContain('m3ChatStyles.enlarged');
        expect(bridge).toContain('m3ChatStyles.enlargedZoomed');
        expect(bridge).toContain('m3ChatStyles.mediaPreviewToolbar');
        expect(bridge).toContain('m3ChatStyles.mediaPreviewToolbarButton');
        expect(bridge).toContain('export function applyChatMediaPresentation');
        expect(config).toContain('\'workspace/chat-media-presentation\': \'/app/compat/workspace-chat-media-presentation.ts\'');

        expect(service).toContain('import { chatMediaPresentationClasses } from \'/react/login/workspace/chat-media-presentation.js\'');
        expect(service).toMatch(/\$\{p\.imgContainer\}/);
        expect(service).toMatch(/\$\{p\.videoContainer\}/);
        expect(service).toMatch(/\$\{p\.fileWrapper\}/);
        expect(service).toMatch(/\$\{p\.imgControls\}/);
        expect(service).toMatch(/\$\{p\.videoControls\}/);
        expect(service).toMatch(/\$\{p\.swipes\}/);
        expect(service).toMatch(/\$\{p\.swipeButton\}/);
        expect(service).toMatch(/\$\{p\.swipeCounter\}/);
        expect(service).toMatch(/\$\{p\.img\}/);
        expect(service).toMatch(/\$\{p\.video\}/);

        expect(host).not.toMatch(/message_(audio|video)_template/);
        expect(service).toContain('<video class="mes_video');
        expect(service).toContain('<audio class="mes_audio');
        expect(host).toContain('chatMediaPresentationClasses.imgContainer');
        expect(host).toContain('chatMediaPresentationClasses.imgControls');
        expect(host).toContain('chatMediaPresentationClasses.swipes');
        expect(host).toContain('chatMediaPresentationClasses.swipeButton');
        expect(host).toContain('chatMediaPresentationClasses.swipeCounter');
        expect(host).toContain('chatMediaPresentationClasses.img');
        expect(host).toContain('chatMediaPresentationClasses.caption');
    });
});
