import { formatTime } from '../utils/index.ts';

// Audio and control event handlers plus progress/volume rendering
// Responsibility-focused method bundle for AudioPlayer; methods are assigned to the prototype.
export const methods = {
    onAudioLoadedMetadata: function () {
        if (this.isDestroyed) return;
        this.updateTimeDisplays();
    },

    onAudioTimeUpdate: function () {
        if (this.isDestroyed || this.isDragging) return;

        const percent = (this.audio.currentTime / this.audio.duration) * 100 || 0;
        if (this.elements.progressBar) {
            /** @type {HTMLElement} */ (this.elements.progressBar).style.transform = `scaleX(${percent / 100})`;
        }
        if (this.elements.currentTime) {
            this.elements.currentTime.textContent = formatTime(this.audio.currentTime);
        }

        if (typeof this.options.onTimeUpdate === 'function') {
            this.options.onTimeUpdate.call(this, this.audio.currentTime, this.audio.duration);
        }
    },

    onAudioPlay: function () {
        if (this.isDestroyed) return;

        if (this.elements.playPauseBtn) {
            this.elements.playPauseBtn.classList.remove('fa-play');
            this.elements.playPauseBtn.classList.add('fa-pause');
            this.elements.playPauseBtn.setAttribute('title', 'Pause');
        }

        if (typeof this.options.onPlay === 'function') {
            this.options.onPlay.call(this);
        }
    },

    onAudioPause: function () {
        if (this.isDestroyed) return;

        if (this.elements.playPauseBtn) {
            this.elements.playPauseBtn.classList.remove('fa-pause');
            this.elements.playPauseBtn.classList.add('fa-play');
            this.elements.playPauseBtn.setAttribute('title', 'Play');
        }

        if (typeof this.options.onPause === 'function') {
            this.options.onPause.call(this);
        }
    },

    onAudioEnded: function () {
        if (this.isDestroyed) return;

        if (this.elements.playPauseBtn) {
            this.elements.playPauseBtn.classList.remove('fa-pause');
            this.elements.playPauseBtn.classList.add('fa-play');
            this.elements.playPauseBtn.setAttribute('title', 'Play');
        }

        if (typeof this.options.onEnded === 'function') {
            this.options.onEnded.call(this);
        }
    },

    onAudioVolumeChange: function () {
        if (this.isDestroyed) return;

        this.updateVolumeIcon();

        if (typeof this.options.onVolumeChange === 'function') {
            this.options.onVolumeChange.call(this, this.audio.volume, this.audio.muted);
        }
    },

    onPlayPauseClick: function (e) {
        e.preventDefault();
        this.togglePlay();
    },

    onVolumeClick: function (e) {
        e.preventDefault();
        this.toggleMute();
    },

    onVolumeInput: function (e) {
        if (!(e.target instanceof HTMLInputElement)) return;
        const value = parseFloat(e.target.value);
        this.setVolume(value);
    },

    onProgressMouseDown: function (e) {
        this.isDragging = true;
        this.updateProgress(e);
        document.addEventListener('mousemove', this.boundHandlers.documentMouseMove);
        document.addEventListener('mouseup', this.boundHandlers.documentMouseUp);
    },

    onProgressClick: function (e) {
        if (!this.isDragging) {
            this.updateProgress(e);
        }
    },

    onProgressMouseMove: function (e) {
        if (!this.isDragging) {
            this.updateProgressTitle(e);
        }
    },

    onDocumentMouseMove: function (e) {
        if (this.isDragging) {
            this.updateProgress(e);
        }
    },

    onDocumentMouseUp: function () {
        if (this.isDragging) {
            this.isDragging = false;
            document.removeEventListener('mousemove', this.boundHandlers.documentMouseMove);
            document.removeEventListener('mouseup', this.boundHandlers.documentMouseUp);
        }
    },

    updateProgress: function (e) {
        if (!this.elements.progress) return;

        const rect = this.elements.progress.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const width = rect.width;
        const percent = Math.max(0, Math.min(100, (offsetX / width) * 100));

        if (this.elements.progressBar) {
            /** @type {HTMLElement} */ (this.elements.progressBar).style.transform = `scaleX(${percent / 100})`;
        }

        const seekTime = (percent / 100) * this.audio.duration;
        if (isFinite(seekTime)) {
            this.audio.currentTime = seekTime;
            if (this.elements.currentTime) {
                this.elements.currentTime.textContent = formatTime(seekTime);
            }
        }
    },

    updateVolumeIcon: function () {
        if (!this.elements.volumeBtn) return;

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

    updateTimeDisplays: function () {
        if (this.elements.currentTime) {
            this.elements.currentTime.textContent = formatTime(this.audio.currentTime || 0);
        }
        if (this.elements.totalTime) {
            this.elements.totalTime.textContent = formatTime(this.audio.duration || 0);
        }
    },

    updateProgressTitle: function (e) {
        if (!this.elements.progress) return;

        const rect = this.elements.progress.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const width = rect.width;
        const percent = Math.max(0, Math.min(100, (offsetX / width) * 100));

        this.elements.progress.setAttribute('title', formatTime((percent / 100) * this.audio.duration));
    },
};
