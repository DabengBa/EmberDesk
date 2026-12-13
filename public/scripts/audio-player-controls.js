// Imperative playback, seek, volume and source controls
// Responsibility-focused method bundle for AudioPlayer; methods are assigned to the prototype.
export const methods = {
    play: function () {
        if (this.isDestroyed) return;
        if (this.audio.paused) {
            const playPromise = this.audio.play();
            if (playPromise !== undefined) {
                playPromise.catch(error => {
                    console.error('Audio play failed:', error);
                });
            }
        }
    },

    pause: function () {
        if (this.isDestroyed) return;
        if (!this.audio.paused) {
            this.audio.pause();
        }
    },

    togglePlay: function () {
        if (this.audio.paused) {
            this.play();
        } else {
            this.pause();
        }
    },

    seek: function (time) {
        if (this.isDestroyed) return;
        if (isFinite(time) && time >= 0 && time <= this.audio.duration) {
            this.audio.currentTime = time;
        }
    },

    setVolume: function (volume) {
        if (this.isDestroyed) return;
        volume = Math.max(0, Math.min(1, volume));
        this.audio.volume = volume;

        if (volume > 0 && this.audio.muted) {
            this.audio.muted = false;
        }
    },

    mute: function () {
        if (this.isDestroyed) return;
        this.audio.muted = true;
    },

    unmute: function () {
        if (this.isDestroyed) return;
        this.audio.muted = false;
    },

    toggleMute: function () {
        if (this.isDestroyed) return;
        this.audio.muted = !this.audio.muted;
    },

    setSrc: function (src) {
        if (this.isDestroyed) return;
        this.audio.src = src;
    },

    setTitle: function (title) {
        if (this.isDestroyed) return;
        this.options.title = title;
        if (this.elements.title) {
            this.elements.title.textContent = title;
        }
    },
};
