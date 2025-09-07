class DataManager {
    constructor() {
        this.contentData = null;
        this.userProgress = null;
        this.currentProfile = localStorage.getItem('netflix:currentProfile') || 'paul';
        this.init();
    }

    async init() {
        await this.loadContentData();
        await this.loadUserProgress();
    }

    async loadContentData() {
        try {
            const response = await fetch('./data/content.json');
            this.contentData = await response.json();
            return this.contentData;
        } catch (error) {
            console.error('Failed to load content data:', error);
            this.contentData = { movies: [], series: [] };
            return this.contentData;
        }
    }

    async loadUserProgress() {
        try {
            const response = await fetch('./data/user-progress.json');
            this.userProgress = await response.json();
        } catch (error) {
            console.error('Failed to load user progress:', error);
            this.userProgress = { profiles: {}, metadata: {} };
        }

        const storedProgress = localStorage.getItem('netflix:userProgress');
        if (storedProgress) {
            try {
                const parsed = JSON.parse(storedProgress);
                this.userProgress = { ...this.userProgress, ...parsed };
            } catch (error) {
                console.error('Failed to parse stored progress:', error);
            }
        }

        return this.userProgress;
    }

    saveUserProgress() {
        localStorage.setItem('netflix:userProgress', JSON.stringify(this.userProgress));
    }

    setCurrentProfile(profileName) {
        this.currentProfile = profileName.toLowerCase();
        localStorage.setItem('netflix:currentProfile', this.currentProfile);
    }

    getCurrentProfile() {
        return this.currentProfile;
    }

    getAllContent() {
        if (!this.contentData) return [];
        return [...this.contentData.movies, ...this.contentData.series];
    }

    getContentById(id) {
        const allContent = this.getAllContent();
        return allContent.find(item => item.id === id);
    }

    getEpisodeById(episodeId) {
        if (!this.contentData) return null;
        
        for (const series of this.contentData.series) {
            for (const season of series.seasons || []) {
                for (const episode of season.episodes || []) {
                    if (episode.id === episodeId) {
                        return { ...episode, seriesId: series.id, seasonNumber: season.seasonNumber };
                    }
                }
            }
        }
        return null;
    }

    getMovies() {
        return this.contentData?.movies || [];
    }

    getSeries() {
        return this.contentData?.series || [];
    }

    getFeaturedContent() {
        return this.getAllContent().filter(item => item.featured);
    }

    getTrendingContent() {
        return this.getAllContent().filter(item => item.trending);
    }

    getPopularContent() {
        return this.getAllContent().filter(item => item.popular);
    }

    getContentByGenre(genre) {
        return this.getAllContent().filter(item => 
            item.genre && item.genre.includes(genre)
        );
    }

    getRelatedContent(contentId, limit = 6) {
        const content = this.getContentById(contentId);
        if (!content) return [];

        const related = this.getAllContent().filter(item => {
            if (item.id === contentId) return false;
            
            const hasCommonGenre = content.genre?.some(genre => 
                item.genre?.includes(genre)
            );
            return hasCommonGenre;
        });

        return related.slice(0, limit);
    }

    getCurrentProfileProgress() {
        if (!this.userProgress?.profiles) return {};
        return this.userProgress.profiles[this.currentProfile] || {
            watchHistory: [],
            myList: [],
            likes: [],
            currentlyWatching: []
        };
    }

    updateWatchProgress(contentId, progress, duration) {
        if (!this.userProgress?.profiles) {
            this.userProgress = { profiles: {} };
        }

        if (!this.userProgress.profiles[this.currentProfile]) {
            this.userProgress.profiles[this.currentProfile] = {
                watchHistory: [],
                myList: [],
                likes: [],
                currentlyWatching: []
            };
        }

        const profile = this.userProgress.profiles[this.currentProfile];
        const completed = progress >= duration * 0.9;
        const now = new Date().toISOString();

        const existingHistoryIndex = profile.watchHistory.findIndex(
            item => item.contentId === contentId
        );

        const historyItem = {
            contentId,
            watchedAt: now,
            progress,
            completed
        };

        if (existingHistoryIndex >= 0) {
            profile.watchHistory[existingHistoryIndex] = historyItem;
        } else {
            profile.watchHistory.push(historyItem);
        }

        const existingWatchingIndex = profile.currentlyWatching.findIndex(
            item => item.contentId === contentId
        );

        if (completed) {
            if (existingWatchingIndex >= 0) {
                profile.currentlyWatching.splice(existingWatchingIndex, 1);
            }
        } else {
            const watchingItem = {
                contentId,
                progress,
                lastWatched: now
            };

            if (existingWatchingIndex >= 0) {
                profile.currentlyWatching[existingWatchingIndex] = watchingItem;
            } else {
                profile.currentlyWatching.push(watchingItem);
            }
        }

        this.saveUserProgress();
    }

    addToMyList(contentId) {
        const profile = this.getCurrentProfileProgress();
        if (!profile.myList.includes(contentId)) {
            profile.myList.push(contentId);
            this.saveUserProgress();
        }
    }

    removeFromMyList(contentId) {
        const profile = this.getCurrentProfileProgress();
        const index = profile.myList.indexOf(contentId);
        if (index > -1) {
            profile.myList.splice(index, 1);
            this.saveUserProgress();
        }
    }

    toggleLike(contentId) {
        const profile = this.getCurrentProfileProgress();
        const index = profile.likes.indexOf(contentId);
        
        if (index > -1) {
            profile.likes.splice(index, 1);
        } else {
            profile.likes.push(contentId);
        }
        
        this.saveUserProgress();
        return !index > -1;
    }

    isLiked(contentId) {
        const profile = this.getCurrentProfileProgress();
        return profile.likes.includes(contentId);
    }

    isInMyList(contentId) {
        const profile = this.getCurrentProfileProgress();
        return profile.myList.includes(contentId);
    }

    getWatchProgress(contentId) {
        const profile = this.getCurrentProfileProgress();
        const watching = profile.currentlyWatching.find(
            item => item.contentId === contentId
        );
        return watching ? watching.progress : 0;
    }

    getMyList() {
        const profile = this.getCurrentProfileProgress();
        return profile.myList.map(id => this.getContentById(id)).filter(Boolean);
    }

    getContinueWatching() {
        const profile = this.getCurrentProfileProgress();
        return profile.currentlyWatching
            .map(item => ({
                ...this.getContentById(item.contentId),
                progress: item.progress,
                lastWatched: item.lastWatched
            }))
            .filter(item => item.id)
            .sort((a, b) => new Date(b.lastWatched) - new Date(a.lastWatched));
    }

    searchContent(query) {
        if (!query) return [];
        
        const lowerQuery = query.toLowerCase();
        return this.getAllContent().filter(item => {
            return item.title.toLowerCase().includes(lowerQuery) ||
                   item.synopsis.toLowerCase().includes(lowerQuery) ||
                   (item.director && item.director.toLowerCase().includes(lowerQuery)) ||
                   (item.creator && item.creator.toLowerCase().includes(lowerQuery)) ||
                   (item.cast && item.cast.some(actor => 
                       actor.name.toLowerCase().includes(lowerQuery)
                   ));
        });
    }
}

window.DataManager = DataManager;