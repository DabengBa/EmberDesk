import type { AudioPlayer } from './audio-player.ts';

// Imperative playback, seek, volume and source controls
// Responsibility-focused method bundle for AudioPlayer; methods are assigned to the prototype.
export const methods = {
    play: function (this: AudioPlayer): void {
        if (this.isDestroyed || !this.audio) return;
        if (this.audio.paused) {
            const playPromise = this.audio.play();
            if (playPromise !== undefined) {
                playPromise.catch((error: unknown) => {
                    console.error('Audio play failed:', error);
                });
            }
        }
    },

    pause: function (this: AudioPlayer): void {
        if (this.isDestroyed || !this.audio) return;
        if (!this.audio.paused) {
            this.audio.pause();
        }
    },

    togglePlay: function (this: AudioPlayer): void {
        if (!this.audio) return;
        if (this.audio.paused) {
            this.play();
        } else {
            this.pause();
        }
    },

    seek: function (this: AudioPlayer, time: number): void {
        if (this.isDestroyed || !this.audio) return;
        if (isFinite(time) && time >= 0 && time <= this.audio.duration) {
            this.audio.currentTime = time;
        }
    },

    setVolume: function (this: AudioPlayer, volume: number): void {
        if (this.isDestroyed || !this.audio) return;
        volume = Math.max(0, Math.min(1, volume));
        this.audio.volume = volume;

        if (volume > 0 && this.audio.muted) {
            this.audio.muted = false;
        }
    },

    mute: function (this: AudioPlayer): void {
        if (this.isDestroyed || !this.audio) return;
        this.audio.muted = true;
    },

    unmute: function (this: AudioPlayer): void {
        if (this.isDestroyed || !this.audio) return;
        this.audio.muted = false;
    },

    toggleMute: function (this: AudioPlayer): void {
        if (this.isDestroyed || !this.audio) return;
        this.audio.muted = !this.audio.muted;
    },

    setSrc: function (this: AudioPlayer, src: string): void {
        if (this.isDestroyed || !this.audio) return;
        this.audio.src = src;
    },

    setTitle: function (this: AudioPlayer, title: string): void {
        if (this.isDestroyed || !this.options) return;
        this.options.title = title;
        if (this.elements?.title) {
            this.elements.title.textContent = title;
        }
    },
};
