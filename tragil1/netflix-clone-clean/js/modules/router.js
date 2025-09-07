class NetflixRouter {
    constructor() {
        this.routes = new Map();
        this.currentRoute = null;
        this.basePath = this.getBasePath();
        
        this.setupRoutes();
        this.handleInitialRoute();
        
        window.addEventListener('popstate', () => {
            this.handleRoute();
        });
    }

    getBasePath() {
        const pathname = window.location.pathname;
        if (pathname.endsWith('/')) return pathname;
        return pathname.replace(/[^/]*$/, '');
    }

    setupRoutes() {
        this.routes.set('index.html', {
            title: 'Netflix - Sign In',
            requiresAuth: false,
            redirectIfAuth: 'profiles.html'
        });

        this.routes.set('profiles.html', {
            title: 'Netflix - Who\'s watching?',
            requiresAuth: true,
            redirectIfNoAuth: 'index.html'
        });

        this.routes.set('main.html', {
            title: 'Netflix - Browse',
            requiresAuth: true,
            redirectIfNoAuth: 'index.html'
        });

        this.routes.set('pages/content-detail.html', {
            title: 'Netflix - Content Details',
            requiresAuth: true,
            redirectIfNoAuth: 'index.html',
            requiresParams: ['id']
        });

        this.routes.set('pages/video-player.html', {
            title: 'Netflix - Watch',
            requiresAuth: true,
            redirectIfNoAuth: 'index.html',
            requiresParams: ['id'],
            fullscreen: true
        });
    }

    navigateTo(page, params = {}) {
        const queryString = Object.keys(params).length > 0 
            ? '?' + new URLSearchParams(params).toString()
            : '';
        
        const url = this.basePath + page + queryString;
        
        if (window.location.href !== url) {
            window.history.pushState({}, '', url);
        }
        
        return this.handleRoute();
    }

    openContentDetail(contentId) {
        return this.navigateTo('pages/content-detail.html', { id: contentId });
    }

    openVideoPlayer(contentId, episodeId = null) {
        const params = { id: contentId };
        if (episodeId) {
            params.episode = episodeId;
        }
        return this.navigateTo('pages/video-player.html', params);
    }

    handleRoute() {
        return true;
    }

    handleInitialRoute() {
        this.handleRoute();
    }
}

function initializeRouter() {
    if (!window.netflixRouter) {
        window.netflixRouter = new NetflixRouter();
    }
    return window.netflixRouter;
}

if (typeof window !== 'undefined') {
    window.NetflixRouter = NetflixRouter;
    window.initializeRouter = initializeRouter;
}

document.addEventListener('DOMContentLoaded', () => {
    initializeRouter();
});