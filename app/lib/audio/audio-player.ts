import { methods as lifecycleMethods } from './audio-player-lifecycle.ts';
import { methods as eventMethods } from './audio-player-events.ts';
import { methods as controlMethods } from './audio-player-controls.ts';

export type AudioPlayerOptions = {
    title?: string;
    autoplay?: boolean;
    volume?: number;
    onPlay?: ((this: AudioPlayer) => void) | null;
    onPause?: ((this: AudioPlayer) => void) | null;
    onEnded?: ((this: AudioPlayer) => void) | null;
    onTimeUpdate?: ((this: AudioPlayer, currentTime: number, duration: number) => void) | null;
    onVolumeChange?: ((this: AudioPlayer, volume: number, muted: boolean) => void) | null;
};

export type ResolvedAudioPlayerOptions = {
    title: string;
    autoplay: boolean;
    volume: number;
    onPlay: ((this: AudioPlayer) => void) | null;
    onPause: ((this: AudioPlayer) => void) | null;
    onEnded: ((this: AudioPlayer) => void) | null;
    onTimeUpdate: ((this: AudioPlayer, currentTime: number, duration: number) => void) | null;
    onVolumeChange: ((this: AudioPlayer, volume: number, muted: boolean) => void) | null;
};

export type AudioPlayerElements = {
    title: Element | null;
    playPauseBtn: Element | null;
    currentTime: Element | null;
    totalTime: Element | null;
    progress: Element | null;
    progressBar: Element | null;
    volumeBtn: Element | null;
};

export type AudioPlayerBoundHandlers = {
    audioLoadedMetadata: EventListener;
    audioTimeUpdate: EventListener;
    audioPlay: EventListener;
    audioPause: EventListener;
    audioEnded: EventListener;
    audioVolumeChange: EventListener;
    playPauseClick: EventListener;
    volumeClick: EventListener;
    volumeInput: EventListener;
    progressMouseDown: EventListener;
    progressClick: EventListener;
    progressMouseMove: EventListener;
    documentMouseMove: EventListener;
    documentMouseUp: EventListener;
};

export class AudioPlayer {
    audio: HTMLAudioElement | null;
    container: HTMLElement | null;
    options: ResolvedAudioPlayerOptions | null;
    elements: AudioPlayerElements | null = null;
    isDragging: boolean;
    isDestroyed: boolean;
    boundHandlers: AudioPlayerBoundHandlers | null;
    observer: MutationObserver | null;

    declare init: typeof lifecycleMethods.init;
    declare findElements: typeof lifecycleMethods.findElements;
    declare setupDOMObserver: typeof lifecycleMethods.setupDOMObserver;
    declare bindEvents: typeof lifecycleMethods.bindEvents;
    declare unbindEvents: typeof lifecycleMethods.unbindEvents;
    declare destroy: typeof lifecycleMethods.destroy;

    declare onAudioLoadedMetadata: typeof eventMethods.onAudioLoadedMetadata;
    declare onAudioTimeUpdate: typeof eventMethods.onAudioTimeUpdate;
    declare onAudioPlay: typeof eventMethods.onAudioPlay;
    declare onAudioPause: typeof eventMethods.onAudioPause;
    declare onAudioEnded: typeof eventMethods.onAudioEnded;
    declare onAudioVolumeChange: typeof eventMethods.onAudioVolumeChange;
    declare onPlayPauseClick: typeof eventMethods.onPlayPauseClick;
    declare onVolumeClick: typeof eventMethods.onVolumeClick;
    declare onVolumeInput: typeof eventMethods.onVolumeInput;
    declare onProgressMouseDown: typeof eventMethods.onProgressMouseDown;
    declare onProgressClick: typeof eventMethods.onProgressClick;
    declare onProgressMouseMove: typeof eventMethods.onProgressMouseMove;
    declare onDocumentMouseMove: typeof eventMethods.onDocumentMouseMove;
    declare onDocumentMouseUp: typeof eventMethods.onDocumentMouseUp;
    declare updateProgress: typeof eventMethods.updateProgress;
    declare updateVolumeIcon: typeof eventMethods.updateVolumeIcon;
    declare updateTimeDisplays: typeof eventMethods.updateTimeDisplays;
    declare updateProgressTitle: typeof eventMethods.updateProgressTitle;

    declare play: typeof controlMethods.play;
    declare pause: typeof controlMethods.pause;
    declare togglePlay: typeof controlMethods.togglePlay;
    declare seek: typeof controlMethods.seek;
    declare setVolume: typeof controlMethods.setVolume;
    declare mute: typeof controlMethods.mute;
    declare unmute: typeof controlMethods.unmute;
    declare toggleMute: typeof controlMethods.toggleMute;
    declare setSrc: typeof controlMethods.setSrc;
    declare setTitle: typeof controlMethods.setTitle;

    /**
     * Creates an audio player instance
     */
    constructor(audioElement: HTMLAudioElement, containerElement: HTMLElement, options: AudioPlayerOptions = {}) {
        if (!(audioElement instanceof HTMLAudioElement)) {
            throw new Error('First argument must be an HTMLAudioElement');
        }
        if (!(containerElement instanceof HTMLElement)) {
            throw new Error('Second argument must be an HTMLElement');
        }

        this.audio = audioElement;
        this.container = containerElement;
        this.options = {
            title: '',
            autoplay: false,
            volume: 1.0,
            onPlay: null,
            onPause: null,
            onEnded: null,
            onTimeUpdate: null,
            onVolumeChange: null,
            ...options,
        };

        this.isDragging = false;
        this.isDestroyed = false;

        // Store bound event handlers for cleanup
        this.boundHandlers = {
            // Audio event handlers
            audioLoadedMetadata: this.onAudioLoadedMetadata.bind(this) as EventListener,
            audioTimeUpdate: this.onAudioTimeUpdate.bind(this) as EventListener,
            audioPlay: this.onAudioPlay.bind(this) as EventListener,
            audioPause: this.onAudioPause.bind(this) as EventListener,
            audioEnded: this.onAudioEnded.bind(this) as EventListener,
            audioVolumeChange: this.onAudioVolumeChange.bind(this) as EventListener,
            // Control event handlers
            playPauseClick: this.onPlayPauseClick.bind(this) as EventListener,
            volumeClick: this.onVolumeClick.bind(this) as EventListener,
            volumeInput: this.onVolumeInput.bind(this) as EventListener,
            progressMouseDown: this.onProgressMouseDown.bind(this) as EventListener,
            progressClick: this.onProgressClick.bind(this) as EventListener,
            progressMouseMove: this.onProgressMouseMove.bind(this) as EventListener,
            documentMouseMove: this.onDocumentMouseMove.bind(this) as EventListener,
            documentMouseUp: this.onDocumentMouseUp.bind(this) as EventListener,
        };

        // MutationObserver for DOM cleanup detection
        this.observer = null;

        this.init();
    }
}

Object.assign(AudioPlayer.prototype, lifecycleMethods, eventMethods, controlMethods);
