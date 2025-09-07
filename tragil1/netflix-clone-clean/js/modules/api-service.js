class APIService {
    constructor() {
        this.cache = new Map();
        this.cacheExpiry = 30 * 60 * 1000; // 30 minutes
        
        this.endpoints = {
            wikipedia: 'https://en.wikipedia.org/api/rest_v1/page/summary/',
            omdb: 'https://www.omdbapi.com/',
            tmdb: 'https://api.themoviedb.org/3/'
        };
    }

    isValidCache(key) {
        const cached = this.cache.get(key);
        if (!cached) return false;
        
        const now = Date.now();
        return now - cached.timestamp < this.cacheExpiry;
    }

    getFromCache(key) {
        if (this.isValidCache(key)) {
            return this.cache.get(key).data;
        }
        return null;
    }

    setCache(key, data) {
        this.cache.set(key, {
            data,
            timestamp: Date.now()
        });
    }

    async fetchWithTimeout(url, options = {}, timeout = 5000) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);
        
        try {
            const response = await fetch(url, {
                ...options,
                signal: controller.signal
            });
            clearTimeout(timeoutId);
            return response;
        } catch (error) {
            clearTimeout(timeoutId);
            throw error;
        }
    }

    async getActorInfo(actorName) {
        const cacheKey = `actor:${actorName}`;
        const cached = this.getFromCache(cacheKey);
        if (cached) return cached;

        try {
            const encodedName = encodeURIComponent(actorName);
            const url = `${this.endpoints.wikipedia}${encodedName}`;
            
            const response = await this.fetchWithTimeout(url);
            
            if (response.ok) {
                const data = await response.json();
                const result = {
                    name: actorName,
                    summary: data.extract || 'No information available',
                    thumbnail: data.thumbnail?.source || null,
                    wikipediaUrl: data.content_urls?.desktop?.page || null,
                    birthDate: null,
                    knownFor: []
                };
                
                this.setCache(cacheKey, result);
                return result;
            }
        } catch (error) {
            console.warn(`Failed to fetch actor info for ${actorName}:`, error);
        }

        const fallback = {
            name: actorName,
            summary: 'Actor information unavailable',
            thumbnail: null,
            wikipediaUrl: null,
            birthDate: null,
            knownFor: []
        };
        
        this.setCache(cacheKey, fallback);
        return fallback;
    }

    async getMovieRating(title, year) {
        const cacheKey = `rating:${title}:${year}`;
        const cached = this.getFromCache(cacheKey);
        if (cached) return cached;

        try {
            const params = new URLSearchParams({
                t: title,
                y: year.toString(),
                apikey: 'demo', // Note: In production, use a real API key
                plot: 'short'
            });

            const url = `${this.endpoints.omdb}?${params}`;
            const response = await this.fetchWithTimeout(url);
            
            if (response.ok) {
                const data = await response.json();
                
                if (data.Response === 'True') {
                    const result = {
                        imdbRating: parseFloat(data.imdbRating) || null,
                        rottenTomatoes: this.extractRTRating(data.Ratings),
                        metacritic: this.extractMetacriticRating(data.Ratings),
                        imdbID: data.imdbID,
                        plot: data.Plot,
                        awards: data.Awards
                    };
                    
                    this.setCache(cacheKey, result);
                    return result;
                }
            }
        } catch (error) {
            console.warn(`Failed to fetch rating for ${title}:`, error);
        }

        const fallback = {
            imdbRating: null,
            rottenTomatoes: null,
            metacritic: null,
            imdbID: null,
            plot: null,
            awards: null
        };
        
        this.setCache(cacheKey, fallback);
        return fallback;
    }

    extractRTRating(ratings) {
        const rtRating = ratings?.find(r => r.Source === 'Rotten Tomatoes');
        return rtRating ? rtRating.Value : null;
    }

    extractMetacriticRating(ratings) {
        const mcRating = ratings?.find(r => r.Source === 'Metacritic');
        return mcRating ? mcRating.Value : null;
    }

    async getSimilarContent(title, genre) {
        const cacheKey = `similar:${title}:${genre.join(',')}`;
        const cached = this.getFromCache(cacheKey);
        if (cached) return cached;

        try {
            const searchQuery = genre.length > 0 ? genre[0] : title.split(' ')[0];
            const params = new URLSearchParams({
                s: searchQuery,
                apikey: 'demo',
                type: 'movie'
            });

            const url = `${this.endpoints.omdb}?${params}`;
            const response = await this.fetchWithTimeout(url);
            
            if (response.ok) {
                const data = await response.json();
                
                if (data.Response === 'True' && data.Search) {
                    const result = data.Search.slice(0, 6).map(item => ({
                        title: item.Title,
                        year: item.Year,
                        imdbID: item.imdbID,
                        poster: item.Poster !== 'N/A' ? item.Poster : null,
                        type: item.Type
                    }));
                    
                    this.setCache(cacheKey, result);
                    return result;
                }
            }
        } catch (error) {
            console.warn(`Failed to fetch similar content for ${title}:`, error);
        }

        this.setCache(cacheKey, []);
        return [];
    }

    async enrichContentData(content) {
        try {
            const [ratingData, actorPromises] = await Promise.allSettled([
                this.getMovieRating(content.title, content.year),
                Promise.all(content.cast?.slice(0, 4).map(actor => 
                    this.getActorInfo(actor.name)
                ) || [])
            ]);

            const enriched = { ...content };
            
            if (ratingData.status === 'fulfilled') {
                enriched.externalRating = ratingData.value;
            }
            
            if (actorPromises.status === 'fulfilled') {
                enriched.enrichedCast = actorPromises.value.map((actorInfo, index) => ({
                    ...content.cast[index],
                    ...actorInfo
                }));
            }

            return enriched;
        } catch (error) {
            console.warn('Failed to enrich content data:', error);
            return content;
        }
    }

    clearCache() {
        this.cache.clear();
    }

    getCacheStats() {
        let validEntries = 0;
        let expiredEntries = 0;
        
        for (const [key, value] of this.cache) {
            if (Date.now() - value.timestamp < this.cacheExpiry) {
                validEntries++;
            } else {
                expiredEntries++;
            }
        }
        
        return {
            total: this.cache.size,
            valid: validEntries,
            expired: expiredEntries
        };
    }

    cleanExpiredCache() {
        const now = Date.now();
        for (const [key, value] of this.cache) {
            if (now - value.timestamp >= this.cacheExpiry) {
                this.cache.delete(key);
            }
        }
    }
}

window.APIService = APIService;