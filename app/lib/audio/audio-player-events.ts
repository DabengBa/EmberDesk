import { formatTime } from '../utils/index.ts';
import type { AudioPlayer } from './audio-player.ts';

// Audio and control event handlers plus progress/volume rendering
// Responsibility-focused method bundle for AudioPlayer; methods are assigned to the prototype.
export const methods = {
    onAudioLoadedMetadata: function (this: AudioPlayer): void {
        if (this.isDestroyed) return;
        this.updateTimeDisplays();
    },

    onAudioTimeUpdate: function (this: AudioPlayer): void {
        if (this.isDestroyed || this.isDragging || !this.audio || !this.elements || !this.options) return;

        const percent = (this.audio.currentTime / this.audio.duration) * 100 || 0;
        if (this.elements.progressBar) {
            (this.elements.progressBar as HTMLElement).style.transform = `scaleX(${percent / 100})`;
        }
        if (this.elements.currentTime) {
            this.elements.currentTime.textContent = formatTime(this.audio.currentTime);
        }

        if (typeof this.options.onTimeUpdate === 'function') {
            this.options.onTimeUpdate.call(this, this.audio.currentTime, this.audio.duration);
        }
    },

    onAudioPlay: function (this: AudioPlayer): void {
        if (this.isDestroyed || !this.elements || !this.options) return;

        if (this.elements.playPauseBtn) {
            this.elements.playPauseBtn.classList.remove('fa-play');
            this.elements.playPauseBtn.classList.add('fa-pause');
            this.elements.playPauseBtn.setAttribute('title', 'Pause');
        }

        if (typeof this.options.onPlay === 'function') {
            this.options.onPlay.call(this);
        }
    },

    onAudioPause: function (this: AudioPlayer): void {
        if (this.isDestroyed || !this.elements || !this.options) return;

        if (this.elements.playPauseBtn) {
            this.elements.playPauseBtn.classList.remove('fa-pause');
            this.elements.playPauseBtn.classList.add('fa-play');
            this.elements.playPauseBtn.setAttribute('title', 'Play');
        }

        if (typeof this.options.onPause === 'function') {
            this.options.onPause.call(this);
        }
    },

    onAudioEnded: function (this: AudioPlayer): void {
        if (this.isDestroyed || !this.elements || !this.options) return;

        if (this.elements.playPauseBtn) {
            this.elements.playPauseBtn.classList.remove('fa-pause');
            this.elements.playPauseBtn.classList.add('fa-play');
            this.elements.playPauseBtn.setAttribute('title', 'Play');
        }

        if (typeof this.options.onEnded === 'function') {
            this.options.onEnded.call(this);
        }
    },

    onAudioVolumeChange: function (this: AudioPlayer): void {
        if (this.isDestroyed || !this.audio || !this.options) return;

        this.updateVolumeIcon();

        if (typeof this.options.onVolumeChange === 'function') {
            this.options.onVolumeChange.call(this, this.audio.volume, this.audio.muted);
        }
    },

    onPlayPauseClick: function (this: AudioPlayer, e: Event): void {
        e.preventDefault();
        this.togglePlay();
    },

    onVolumeClick: function (this: AudioPlayer, e: Event): void {
        e.preventDefault();
        this.toggleMute();
    },

    onVolumeInput: function (this: AudioPlayer, e: Event): void {
        if (!(e.target instanceof HTMLInputElement)) return;
        const value = parseFloat(e.target.value);
        this.setVolume(value);
    },

    onProgressMouseDown: function (this: AudioPlayer, e: MouseEvent): void {
        if (!this.boundHandlers) return;
        this.isDragging = true;
        this.updateProgress(e);
        document.addEventListener('mousemove', this.boundHandlers.documentMouseMove);
        document.addEventListener('mouseup', this.boundHandlers.documentMouseUp);
    },

    onProgressClick: function (this: AudioPlayer, e: MouseEvent): void {
        if (!this.isDragging) {
            this.updateProgress(e);
        }
    },

    onProgressMouseMove: function (this: AudioPlayer, e: MouseEvent): void {
        if (!this.isDragging) {
            this.updateProgressTitle(e);
        }
    },

    onDocumentMouseMove: function (this: AudioPlayer, e: MouseEvent): void {
        if (this.isDragging) {
            this.updateProgress(e);
        }
    },

    onDocumentMouseUp: function (this: AudioPlayer): void {
        if (this.isDragging && this.boundHandlers) {
            this.isDragging = false;
            document.removeEventListener('mousemove', this.boundHandlers.documentMouseMove);
            document.removeEventListener('mouseup', this.boundHandlers.documentMouseUp);
        }
    },

    updateProgress: function (this: AudioPlayer, e: MouseEvent): void {
        if (!this.elements?.progress || !this.audio) return;

        const rect = this.elements.progress.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const width = rect.width;
        const percent = Math.max(0, Math.min(100, (offsetX / width) * 100));

        if (this.elements.progressBar) {
            (this.elements.progressBar as HTMLElement).style.transform = `scaleX(${percent / 100})`;
        }

        const seekTime = (percent / 100) * this.audio.duration;
        if (isFinite(seekTime)) {
            this.audio.currentTime = seekTime;
            if (this.elements.currentTime) {
                this.elements.currentTime.textContent = formatTime(seekTime);
            }
        }
    },

    updateVolumeIcon: function (this: AudioPlayer): void {
        if (!this.elements?.volumeBtn || !this.audio) return;

        const volume = this.audio.volume;
        const isMuted = this.audio.muted;

        this.elements.volumeBtn.classList.remove('fa-volume-high', 'fa-volume-low', 'fa-volume-off', 'fa-volume-xmark');

        if (isMuted || volume === 0) {
            this.elements.volumeBtn.classList.add('fa-volume-xmark');
        } else if (volume < 0.5) {
            this.elements.volumeBtn.classList.add('fa-volume-low');
        } else {
            this.elements.volumeBtn.classList.add('fa-volume-high');
        }
    },

    updateTimeDisplays: function (this: AudioPlayer): void {
        if (!this.elements || !this.audio) return;
        if (this.elements.currentTime) {
            this.elements.currentTime.textContent = formatTime(this.audio.currentTime || 0);
        }
        if (this.elements.totalTime) {
            this.elements.totalTime.textContent = formatTime(this.audio.duration || 0);
        }
    },

    updateProgressTitle: function (this: AudioPlayer, e: MouseEvent): void {
        if (!this.elements?.progress || !this.audio) return;

        const rect = this.elements.progress.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const width = rect.width;
        const percent = Math.max(0, Math.min(100, (offsetX / width) * 100));

        this.elements.progress.setAttribute('title', formatTime((percent / 100) * this.audio.duration));
    },
};
