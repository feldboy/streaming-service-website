class VideoPlayerManager {
    constructor() {
        this.contentManager = null;
        this.videoPlayer = null;
        this.currentContent = null;
        this.seriesInfo = null;
        this.contentId = null;
        this.episodeId = null;
        this.initialized = false;
        this.progressSaveTimer = null;
        this.nextEpisodeTimer = null;
    }

    async initialize() {
        if (this.initialized) return;
        
        this.contentManager = new window.ContentManager();
        await this.contentManager.initialize();
        
        // Get content info from URL
        const urlParams = new URLSearchParams(window.location.search);
        this.contentId = urlParams.get('id');
        this.episodeId = urlParams.get('episode');
        
        if (!this.contentId) {
            this.showError('No content specified');
            return;
        }
        
        await this.loadContent();
        this.initialized = true;
    }

    async loadContent() {
        this.showLoading();
        
        try {
            const playbackData = await this.contentManager.getPlaybackContent(
                this.contentId, 
                this.episodeId
            );
            
            if (!playbackData) {
                this.showError('Content not found');
                return;
            }
            
            this.currentContent = playbackData.content;
            this.seriesInfo = playbackData.series;
            
            this.setupVideoPlayer();
            this.setupContent();
            this.hideLoading();
            
        } catch (error) {
            console.error('Failed to load content:', error);
            this.showError('Failed to load content');
        }
    }

    setupVideoPlayer() {
        const videoElement = document.getElementById('netflixVideo');
        if (!videoElement) {
            this.showError('Video player not found');
            return;
        }
        
        this.videoPlayer = new VideoPlayer(videoElement, {
            autoHideControls: 3000,
            skipTime: 10,
            progressUpdateInterval: 10000 // Save progress every 10 seconds
        });
        
        this.bindVideoPlayerEvents();
    }

    bindVideoPlayerEvents() {
        this.videoPlayer.on('progressUpdate', (data) => {
            this.saveProgress(data.currentTime, data.duration);
        });
        
        this.videoPlayer.on('ended', () => {
            this.onVideoEnded();
        });
        
        this.videoPlayer.on('back', () => {
            this.goBack();
        });
        
        this.videoPlayer.on('nextEpisode', () => {
            this.playNextEpisode();
        });
        
        this.videoPlayer.on('error', (error) => {
            this.showError('Playback error occurred');
        });
    }

    setupContent() {
        // Set video source
        const videoSource = document.getElementById('videoSource');
        if (videoSource && this.currentContent.videoUrl) {
            videoSource.src = this.currentContent.videoUrl;
            this.videoPlayer.video.load();
        }
        
        // Update UI with content info
        this.updateContentInfo();
        this.setupSeriesFeatures();
        
        // Resume from saved progress
        this.resumePlayback();
    }

    updateContentInfo() {
        const titleElement = document.querySelector('.content-title');
        const subtitleElement = document.querySelector('.content-subtitle');
        
        if (titleElement) {
            titleElement.textContent = this.currentContent.title;
        }
        
        if (subtitleElement && this.seriesInfo) {
            const seasonEp = this.episodeId ? 
                `S${this.seriesInfo.currentSeason}:E${this.seriesInfo.currentEpisode}` : '';
            subtitleElement.textContent = seasonEp;
        }
        
        // Update page title
        document.title = `Netflix - ${this.currentContent.title}`;
    }

    setupSeriesFeatures() {
        if (!this.seriesInfo) return;
        
        // Show episodes button
        const episodesButton = document.querySelector('.episodes-button');
        episodesButton?.classList.remove('d-none');
        
        // Setup episodes sidebar
        this.setupEpisodesSidebar();
        
        // Setup next episode detection
        this.setupNextEpisodeFeature();
    }

    setupEpisodesSidebar() {
        if (!this.seriesInfo?.allSeasons) return;
        
        const seasonDropdown = document.getElementById('playerSeasonDropdown');
        const seasonDropdownMenu = document.getElementById('playerSeasonDropdownMenu');
        const episodesList = document.querySelector('.episodes-list-sidebar');
        
        if (seasonDropdown && seasonDropdownMenu) {
            // Populate season dropdown
            seasonDropdown.textContent = `Season ${this.seriesInfo.currentSeason}`;
            
            seasonDropdownMenu.innerHTML = this.seriesInfo.allSeasons.map(season => `
                <li>
                    <a class="dropdown-item" href="#" onclick="videoPlayerApp.selectSeason(${season.seasonNumber})">
                        Season ${season.seasonNumber}
                    </a>
                </li>
            `).join('');
            
            // Load current season episodes
            this.loadSeasonEpisodes(this.seriesInfo.currentSeason);
        }
    }

    loadSeasonEpisodes(seasonNumber) {
        const episodesList = document.querySelector('.episodes-list-sidebar');
        if (!episodesList) return;
        
        const season = this.seriesInfo.allSeasons.find(s => s.seasonNumber === seasonNumber);
        if (!season?.episodes) {
            episodesList.innerHTML = '<p class="text-white p-3">No episodes found</p>';
            return;
        }
        
        episodesList.innerHTML = season.episodes.map(episode => {
            const isCurrentEpisode = episode.id === this.currentContent.id;
            const progress = this.contentManager.getDataManager().getWatchProgress(episode.id);
            const progressPercent = progress > 0 ? Math.round((progress / (episode.duration * 60)) * 100) : 0;
            
            return `
                <div class="episode-card-mini d-flex ${isCurrentEpisode ? 'current' : ''}" 
                     onclick="videoPlayerApp.playEpisode('${episode.id}')">
                    <div class="episode-number">${episode.episodeNumber}</div>
                    <div class="episode-info flex-grow-1">
                        <h6>${episode.title}</h6>
                        <div class="episode-duration">${episode.duration} min</div>
                        <div class="episode-synopsis">${episode.synopsis}</div>
                        ${progress > 0 ? `
                            <div class="progress mt-2" style="height: 3px;">
                                <div class="progress-bar bg-danger" style="width: ${progressPercent}%"></div>
                            </div>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');
        
        // Update season dropdown
        const seasonDropdown = document.getElementById('playerSeasonDropdown');
        if (seasonDropdown) {
            seasonDropdown.textContent = `Season ${seasonNumber}`;
        }
    }

    setupNextEpisodeFeature() {
        // This will be called when video reaches 90% completion
        this.videoPlayer.on('timeupdate', (data) => {
            const completion = data.currentTime / data.duration;
            
            if (completion >= 0.9 && !this.nextEpisodeTimer) {
                this.showNextEpisodeBanner();
            }
        });
    }

    async showNextEpisodeBanner() {
        if (!this.seriesInfo) return;
        
        const nextEpisode = await this.contentManager.getNextEpisode(
            this.seriesInfo.id,
            this.seriesInfo.currentSeason,
            this.seriesInfo.currentEpisode
        );
        
        if (!nextEpisode) return;
        
        const banner = document.querySelector('.next-episode-banner');
        const titleElement = banner?.querySelector('.next-episode-title');
        const durationElement = banner?.querySelector('.next-episode-duration');
        
        if (titleElement) titleElement.textContent = nextEpisode.title;
        if (durationElement) durationElement.textContent = `${nextEpisode.duration} min`;
        
        banner?.classList.remove('d-none');
        
        // Auto-play countdown (10 seconds)
        let countdown = 10;
        const progressBar = banner?.querySelector('.progress-bar');
        
        this.nextEpisodeTimer = setInterval(() => {
            countdown--;
            
            if (progressBar) {
                progressBar.style.width = `${(countdown / 10) * 100}%`;
            }
            
            if (countdown <= 0) {
                this.playNextEpisode();
            }
        }, 1000);
    }

    async playNextEpisode() {
        if (!this.seriesInfo) return;
        
        const nextEpisode = await this.contentManager.getNextEpisode(
            this.seriesInfo.id,
            this.seriesInfo.currentSeason,
            this.seriesInfo.currentEpisode
        );
        
        if (nextEpisode && window.netflixRouter) {
            // Save current progress before switching
            this.saveProgress(this.videoPlayer.state.currentTime, this.videoPlayer.state.duration);
            
            // Navigate to next episode
            window.netflixRouter.openVideoPlayer(this.seriesInfo.id, nextEpisode.id);
        }
    }

    cancelNextEpisode() {
        if (this.nextEpisodeTimer) {
            clearInterval(this.nextEpisodeTimer);
            this.nextEpisodeTimer = null;
        }
        
        const banner = document.querySelector('.next-episode-banner');
        banner?.classList.add('d-none');
    }

    async playEpisode(episodeId) {
        if (window.netflixRouter) {
            // Save current progress
            this.saveProgress(this.videoPlayer.state.currentTime, this.videoPlayer.state.duration);
            
            // Navigate to selected episode
            window.netflixRouter.openVideoPlayer(this.contentId, episodeId);
        }
    }

    selectSeason(seasonNumber) {
        this.loadSeasonEpisodes(seasonNumber);
    }

    resumePlayback() {
        const savedProgress = this.contentManager.getDataManager().getWatchProgress(this.currentContent.id);
        
        if (savedProgress > 30) { // Only resume if more than 30 seconds watched
            this.videoPlayer.video.addEventListener('loadedmetadata', () => {
                this.videoPlayer.seek(savedProgress);
            }, { once: true });
        }
    }

    saveProgress(currentTime, duration) {
        if (currentTime > 0 && duration > 0) {
            this.contentManager.updateWatchProgress(
                this.currentContent.id, 
                currentTime, 
                duration
            );
        }
    }

    onVideoEnded() {
        // Mark as completed
        this.saveProgress(this.videoPlayer.state.duration, this.videoPlayer.state.duration);
        
        // For series, show next episode or go back to content detail
        if (this.seriesInfo) {
            this.showNextEpisodeBanner();
        } else {
            // For movies, show related content or go back
            setTimeout(() => {
                this.goBack();
            }, 3000);
        }
    }

    goBack() {
        if (window.history.length > 1) {
            window.history.back();
        } else {
            // Fallback to content detail or main page
            if (window.netflixRouter) {
                window.netflixRouter.openContentDetail(this.contentId);
            }
        }
    }

    showLoading() {
        document.querySelector('.loading-state')?.classList.remove('d-none');
        document.querySelector('.video-player-container')?.style.setProperty('display', 'none');
    }

    hideLoading() {
        document.querySelector('.loading-state')?.classList.add('d-none');
        document.querySelector('.video-player-container')?.style.setProperty('display', 'block');
    }

    showError(message) {
        this.hideLoading();
        
        const errorState = document.querySelector('.error-state');
        const errorMessage = document.querySelector('.error-message');
        
        if (errorMessage) errorMessage.textContent = message;
        errorState?.classList.remove('d-none');
    }

    cleanup() {
        if (this.progressSaveTimer) {
            clearInterval(this.progressSaveTimer);
        }
        
        if (this.nextEpisodeTimer) {
            clearInterval(this.nextEpisodeTimer);
        }
        
        if (this.videoPlayer) {
            this.videoPlayer.destroy();
        }
    }
}

// Global app instance
window.videoPlayerApp = {
    manager: null,
    
    async initialize() {
        this.manager = new VideoPlayerManager();
        await this.manager.initialize();
    },
    
    playEpisode(episodeId) {
        this.manager?.playEpisode(episodeId);
    },
    
    selectSeason(seasonNumber) {
        this.manager?.selectSeason(seasonNumber);
    },
    
    cancelNextEpisode() {
        this.manager?.cancelNextEpisode();
    },
    
    playNextEpisode() {
        this.manager?.playNextEpisode();
    }
};

// Auto-initialize
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        window.videoPlayerApp.initialize();
    }, 100);
});

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    window.videoPlayerApp.manager?.cleanup();
});

// Make VideoPlayerManager available globally for router
window.VideoPlayerManager = VideoPlayerManager;