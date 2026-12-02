// TMDB requests, provider lookups, and shared title cleanup.

function buildTMDBUrl(endpointPath, queryParams = {}) {
    if (!TMDB_PROXY_URL || TMDB_PROXY_URL === 'YOUR_CLOUDFLARE_WORKER_URL') {
        const message = 'TMDB proxy is not configured. Deploy worker.js and set tmdbProxyUrl in config.js.';
        console.error(message);
        if (!tmdbProxyAlertShown) {
            showToast(message, 'error');
            tmdbProxyAlertShown = true;
        }
        throw new Error(message);
    }
    const normalizedEndpoint = `/${String(endpointPath).replace(/^\/+/, '').replace(/^3\//, '')}`;
    const params = queryParams instanceof URLSearchParams ? new URLSearchParams(queryParams) : new URLSearchParams();
    if (!(queryParams instanceof URLSearchParams)) {
        Object.entries(queryParams || {}).forEach(([key, value]) => {
            if (value !== undefined && value !== null) params.set(key, String(value));
        });
    }
    params.delete('api_key');
    const baseUrl = TMDB_PROXY_URL.replace(/\/+$/, '');
    const query = params.toString();
    return `${baseUrl}/3${normalizedEndpoint}${query ? `?${query}` : ''}`;
}

// Streaming countries and the subscription options shown in each one.
const REGION_CONFIG = {
    IN: { code: 'IN', label: '🇮🇳 India', countryName: 'India', otts: ['Netflix', 'Prime Video', 'Disney+ Hotstar', 'JioCinema', 'Zee5', 'SonyLIV'] },
    US: { code: 'US', label: '🇺🇸 United States', countryName: 'United States', otts: ['Netflix', 'Prime Video', 'Hulu', 'Max', 'Disney+', 'Apple TV+', 'Peacock', 'Paramount+'] },
    CA: { code: 'CA', label: '🇨🇦 Canada', countryName: 'Canada', otts: ['Netflix', 'Prime Video', 'Crave', 'Disney+', 'Apple TV+', 'Paramount+', 'CBC Gem'] },
    DE: { code: 'DE', label: '🇩🇪 Germany', countryName: 'Germany', otts: ['Netflix', 'Prime Video', 'Disney+', 'WOW', 'RTL+', 'Joyn', 'Apple TV+'] }
};

function getRegionConfig(region) {
    return Object.prototype.hasOwnProperty.call(REGION_CONFIG, region) ? REGION_CONFIG[region] : REGION_CONFIG.IN;
}

function getActiveRegion() {
    return getRegionConfig(currentUser && userProfileUid === currentUser.uid ? userProfile.region : undefined).code;
}

// Match TMDB names and common service variants to the profile options.
const PLATFORM_ALIASES = [
    [/^netflix\b/i, 'Netflix', 'badge-netflix'],
    [/^(?:amazon\s+prime|prime\s+video)\b/i, 'Prime Video', 'badge-prime'],
    [/hotstar/i, 'Disney+ Hotstar', 'badge-hotstar'],
    [/^disney\s*(?:\+|plus)(?:$|\s)/i, 'Disney+', 'badge-disney'],
    [/^jio\s*cinema\b/i, 'JioCinema', 'badge-jiocinema'],
    [/^zee5\b/i, 'Zee5', 'badge-zee5'],
    [/^sony\s*liv\b/i, 'SonyLIV', 'badge-sonyliv'],
    [/^hulu\b/i, 'Hulu', 'badge-hulu'],
    [/^(?:hbo\s+)?max(?:$|\s)/i, 'Max', 'badge-max'],
    [/^crave\b/i, 'Crave', 'badge-crave'],
    [/^wow$/i, 'WOW', 'badge-wow'],
    [/^rtl\s*(?:\+|plus)(?:$|\s)|^tvnow\b/i, 'RTL+', 'badge-rtl'],
    [/^joyn(?:$|\s|\+)/i, 'Joyn', 'badge-joyn'],
    [/^apple\s+tv(?:$|\s*(?:\+|plus)(?:$|\s))/i, 'Apple TV+', 'badge-apple-tv'],
    [/^peacock\b/i, 'Peacock', 'badge-peacock'],
    [/^paramount\s*(?:\+|plus)(?:$|\s)/i, 'Paramount+', 'badge-paramount'],
    [/^cbc\s+gem\b/i, 'CBC Gem', 'badge-cbc']
];

function normalizePlatformName(name) {
    if (!name) return `Not Streaming in ${getActiveRegion()}`;
    const label = name.trim();
    return PLATFORM_ALIASES.find(([pattern]) => pattern.test(label))?.[1] || label;
}

function getPlatformBadgeClass(platform) {
    const normalizedPlatform = normalizePlatformName(platform);
    return PLATFORM_ALIASES.find(([, name]) => name === normalizedPlatform)?.[2] || 'bg-slate-700';
}

// Escape plain text before inserting it into HTML markup.
function escapeHtml(str) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(str ?? '').replace(/[&<>"']/g, character => entities[character]);
}

const watchProviderMaps = new Map();
const candidatePlatformCache = new Map();
const WATCH_PROVIDER_MAP_TTL = 7 * 24 * 60 * 60 * 1000;

async function fetchWatchProviderMap(region = getActiveRegion()) {
    const cached = watchProviderMaps.get(region);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;

    const storageKey = `watchlist_provider_map_${region}`;
    const entry = { expiresAt: Infinity };
    entry.promise = (async () => {
        try {
            const saved = JSON.parse(localStorage.getItem(storageKey));
            if (Number.isFinite(saved?.expiresAt) && saved.expiresAt > Date.now()) {
                const providerMap = new Map(saved.entries);
                entry.expiresAt = saved.expiresAt;
                return providerMap;
            }
        } catch (error) { /* Continue when browser storage is unavailable or invalid. */ }
        try {
            const results = await Promise.allSettled(['movie', 'tv'].map(async mediaType => {
                const response = await fetch(buildTMDBUrl(`/watch/providers/${mediaType}`, { watch_region: region }));
                if (!response.ok) throw new Error(`TMDB provider lookup returned ${response.status}.`);
                return (await response.json()).results || [];
            }));
            const providerIdsByName = new Map();
            results.forEach(result => {
                if (result.status === 'rejected') {
                    console.warn(`Could not load TMDB watch providers for ${region}.`, result.reason);
                    return;
                }
                result.value.forEach(provider => {
                    const name = normalizePlatformName(provider.provider_name);
                    if (!providerIdsByName.has(name)) providerIdsByName.set(name, new Set());
                    providerIdsByName.get(name).add(String(provider.provider_id));
                });
            });
            const entries = [...providerIdsByName].map(([name, ids]) => [name, [...ids].join('|')]);
            if (results.every(result => result.status === 'fulfilled')) {
                entry.expiresAt = Date.now() + WATCH_PROVIDER_MAP_TTL;
                try {
                    localStorage.setItem(storageKey, JSON.stringify({ expiresAt: entry.expiresAt, entries }));
                } catch (error) { /* Keep the in-memory map when browser storage is unavailable. */ }
            }
            return new Map(entries);
        } finally {
            if (entry.expiresAt === Infinity) watchProviderMaps.delete(region);
        }
    })();
    watchProviderMaps.set(region, entry);
    return entry.promise;
}

async function fetchCandidatePlatforms(mediaType, id, region = getActiveRegion(), refresh = false) {
    const key = `${region}:${mediaType}:${id}`;
    if (!refresh && candidatePlatformCache.has(key)) return candidatePlatformCache.get(key);
    const request = requestCandidatePlatforms(mediaType, id, region);
    candidatePlatformCache.set(key, request);
    const availability = await request;
    if (!availability.platformRegion && candidatePlatformCache.get(key) === request) {
        candidatePlatformCache.delete(key);
    }
    return availability;
}

async function requestCandidatePlatforms(mediaType, id, region) {
    try {
        const response = await fetch(buildTMDBUrl(`/${mediaType}/${id}/watch/providers`));
        if (!response.ok) throw new Error(`TMDB provider lookup returned ${response.status}.`);
        const data = await response.json();
        const providers = data.results?.[region] || {};
        const platforms = [...new Set((providers.flatrate || []).map(provider => normalizePlatformName(provider.provider_name)))];
        const freePlatforms = [...new Set([...(providers.free || []), ...(providers.ads || [])].map(provider => normalizePlatformName(provider.provider_name)))];
        const platform = platforms[0] || (freePlatforms.length ? `Free: ${freePlatforms[0]}` : `Not Streaming in ${region}`);
        return { platforms, freePlatforms, platform, platformRegion: region };
    } catch (error) {
        console.warn(`Could not load platforms for ${mediaType} ${id} in ${region}.`, error);
        return { platforms: [], freePlatforms: [], platform: `Not Streaming in ${region}`, platformRegion: null };
    }
}

async function searchTMDBCandidates(query) {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const response = await fetch(buildTMDBUrl('/search/multi', { query: cleanQuery }));
    if (!response.ok) throw new Error(`TMDB search failed (${response.status}).`);
    const data = await response.json();
    const normalizedQuery = cleanQuery.toLocaleLowerCase();

    return (data.results || [])
        .filter(result => result.media_type === 'movie' || result.media_type === 'tv')
        .sort((a, b) => {
            const aExact = [a.title, a.name, a.original_title, a.original_name]
                .some(title => title && title.trim().toLocaleLowerCase() === normalizedQuery);
            const bExact = [b.title, b.name, b.original_title, b.original_name]
                .some(title => title && title.trim().toLocaleLowerCase() === normalizedQuery);
            return Number(bExact) - Number(aExact) || (b.popularity || 0) - (a.popularity || 0);
        })
        .slice(0, 4)
        .map(result => {
            const languageCode = result.original_language;
            const genreId = result.genre_ids?.[0];
            return {
                id: result.id,
                genreIds: result.genre_ids || [],
                mediaType: result.media_type,
                title: result.title || result.name,
                year: (result.release_date || result.first_air_date || '').split('-')[0] || 'N/A',
                rating: result.vote_average ? result.vote_average.toFixed(1) : 'N/A',
                language: languageCode ? (LANGUAGE_NAMES[languageCode] || languageCode.toUpperCase()) : 'Unknown Language',
                genre: genreId ? (TMDB_GENRES[genreId] || 'General') : 'General',
                poster: result.poster_path ? `https://image.tmdb.org/t/p/w200${result.poster_path}` : null,
                overview: result.overview || '',
                popularity: result.popularity || 0
            };
        });
}

async function fetchTMDBDetails(queryTitle, mediaType, tmdbId, region = getActiveRegion()) {
    const cleanTitle = queryTitle.trim();
    try {
        let match;
        if (tmdbId && (mediaType === 'movie' || mediaType === 'tv')) {
            match = await fetchTMDBTitleById(mediaType, tmdbId);
        } else {
            const response = await fetch(buildTMDBUrl('/search/multi', { query: cleanTitle }));
            if (!response.ok) throw new Error(`TMDB search failed (${response.status}).`);
            const data = await response.json();
            const results = (data.results || []).filter(result => result.media_type === 'movie' || result.media_type === 'tv');
            const normalizedTitle = cleanTitle.toLocaleLowerCase();
            const exactMatch = results.find(result => [result.title, result.name, result.original_title, result.original_name]
                .some(title => title && title.trim().toLocaleLowerCase() === normalizedTitle));
            const result = exactMatch || results.sort((a, b) => (b.popularity || 0) - (a.popularity || 0))[0];
            if (result) match = mapTMDBTitle(result, result.media_type);
        }
        if (match) {
            const providers = await fetchCandidatePlatforms(match.mediaType, match.id, region, true);
            if (!providers.platformRegion) return { valid: false, error: `Could not refresh streaming availability for ${region}.` };
            const { id, mediaType: type, popularity, ...details } = match;
            return { valid: true, tmdbId: id, type, typeLabel: type === 'tv' ? '📺 TV Show' : '🎬 Movie', ...details, ...providers };
        }
    } catch (error) { /* Report unavailable metadata to the caller. */ }
    return { valid: false, error: `Could not find "${cleanTitle}".` };
}

// Find a YouTube trailer or teaser for a title, with a useful search fallback.
async function fetchTMDBTrailerUrl(mediaType, tmdbId) {
    const type = mediaType === 'tv' ? 'tv' : 'movie';
    const fallbackUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${type} ${tmdbId} trailer`)}`;
    try {
        const response = await fetch(buildTMDBUrl(`/${type}/${encodeURIComponent(tmdbId)}/videos`));
        if (!response.ok) return fallbackUrl;
        const payload = await response.json();
        const video = (payload.results || []).find(result => result.site === 'YouTube' && ['Trailer', 'Teaser'].includes(result.type) && result.key);
        return video ? `https://www.youtube.com/watch?v=${encodeURIComponent(video.key)}` : fallbackUrl;
    } catch (error) {
        return fallbackUrl;
    }
}

// Fetch a shared title by TMDB ID and shape it for the preview sheet.
async function fetchTMDBTitleById(mediaType, tmdbId) {
    const type = mediaType === 'tv' ? 'tv' : 'movie';
    const response = await fetch(buildTMDBUrl(`/${type}/${encodeURIComponent(tmdbId)}`));
    if (!response.ok) throw new Error('Shared title could not be loaded.');
    return mapTMDBTitle(await response.json(), type);
}

function mapTMDBTitle(result, mediaType) {
    const genreId = result.genres?.[0]?.id || result.genre_ids?.[0];
    const languageCode = result.original_language;
    return {
        id: result.id,
        genreIds: result.genres?.map(genre => genre.id) || result.genre_ids || [],
        runtime: result.runtime || result.episode_run_time?.[0] || null,
        mediaType,
        title: result.title || result.name || 'Untitled',
        year: (result.release_date || result.first_air_date || '').split('-')[0] || 'N/A',
        rating: result.vote_average ? Number(result.vote_average).toFixed(1) : 'N/A',
        language: languageCode ? (LANGUAGE_NAMES[languageCode] || languageCode.toUpperCase()) : 'Unknown Language',
        genre: genreId ? (TMDB_GENRES[genreId] || 'General') : 'General',
        poster: result.poster_path ? `https://image.tmdb.org/t/p/w200${result.poster_path}` : null,
        overview: result.overview || '',
        popularity: result.popularity || 0
    };
}

function extractTitlesFromSocialText(rawText) {
    const titles = [];
    const seenTitles = new Set();
    const socialFiller = /\b(follow for more|save this|link in bio|subscribe|comment below|must[ -]?watch|top\s*(?:5|10))\b/i;
    const ctaPhrases = /\b(follow for more|save this(?: for later)?|link in bio|subscribe(?: now)?|comment below)\b/i;
    const trailingService = /\s*(?:\||—|–|-)?\s*(?:on\s+)?(?:Amazon\s+Prime\s+Video|Prime\s+Video|Netflix|Disney\+\s*Hotstar|Disney\+|Hotstar|JioCinema|Zee5|SonyLIV)\s*$/i;
    const trailingParenthetical = /\s*\((?:19\d{2}|20\d{2}|Netflix|Amazon\s+Prime\s+Video|Prime\s+Video|Disney\+\s*Hotstar|Disney\+|Hotstar|JioCinema|Zee5|SonyLIV|Hindi|English|Korean|Tamil|Telugu|Japanese)\)\s*$/i;

    String(rawText || '').split(/\r?\n/).forEach(rawLine => {
        let line = rawLine
            .replace(/https?:\/\/\S+/gi, ' ')
            .replace(/#\p{L}[\p{L}\p{N}_]*/gu, ' ')
            .replace(/[0-9#*]\uFE0F?\u20E3/gu, ' ')
            .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0E\uFE0F\u200D]/gu, ' ')
            .replace(/^\s*(?:(?:[-*•>]+)|(?:\d{1,3}[.)]))\s*/, '')
            .trim();

        if (line.length <= 1) return;

        const titleSeparator = line.match(/^(.*?)\s*(?::|->|→|—|–|-)\s+(.+)$/);
        if (titleSeparator && socialFiller.test(titleSeparator[1])) {
            line = titleSeparator[2].trim();
        } else if (socialFiller.test(line)) {
            return;
        }

        line = line.replace(/\s*(?:[,;|—–-]\s*)?(?:follow for more|save this(?: for later)?|link in bio|subscribe(?: now)?|comment below)\b.*$/i, '');
        line = line.replace(/\s*(?:[-|—–]\s*)?(?:now streaming|streaming on|available on|watch on)\b.*$/i, '');
        line = line.replace(/\s+[—–]\s+(?:a must watch|must[ -]?watch|highly recommended|(?:a |an )?(?:masterpiece|amazing|great|incredible|mind[- ]blowing)|worth watching|hidden gem|best movie|best series)\b.*$/i, '');
        for (let pass = 0; pass < 3; pass += 1) {
            const cleanedLine = line
                .replace(trailingService, '')
                .replace(trailingParenthetical, '')
                .replace(/\s*(?:[-|—–]\s*)(?:19\d{2}|20\d{2})\s*$/i, '')
                .replace(/\s*(?:[-|—–]\s*)(?:Hindi|English|Korean|Tamil|Telugu|Japanese)\s*$/i, '')
                .trim();
            if (cleanedLine === line) break;
            line = cleanedLine;
        }

        line = line.replace(/^[\s:;,.!?]+|[\s:;,.!?]+$/g, '').trim();
        if (line.length <= 1) return;

        const duplicateKey = line.toLocaleLowerCase();
        if (!seenTitles.has(duplicateKey)) {
            seenTitles.add(duplicateKey);
            titles.push(line);
        }
    });

    return titles;
}

const TMDB_GENRES = {
    10759: "Action & Adventure", 16: "Animation", 35: "Comedy", 80: "Crime",
    99: "Documentary", 18: "Drama", 10751: "Family", 10762: "Kids", 
    9648: "Mystery", 10763: "News", 10764: "Reality", 10765: "Sci-Fi & Fantasy",
    10766: "Soap", 10767: "Talk", 10768: "War & Politics", 37: "Western",
    28: "Action", 12: "Adventure", 14: "Fantasy", 36: "History", 
    27: "Horror", 10402: "Music", 10749: "Romance", 878: "Sci-Fi", 
    10770: "TV Movie", 53: "Thriller", 10752: "War"
};

const LANGUAGE_NAMES = {
    en: "English", hi: "Hindi", ko: "Korean", ta: "Tamil", te: "Telugu",
    ml: "Malayalam", kn: "Kannada", es: "Spanish", fr: "French", ja: "Japanese"
};

const TMDB_PROXY_URL = window.APP_CONFIG?.tmdbProxyUrl;
let tmdbProxyAlertShown = false;
