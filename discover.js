// Discover feeds, taste wizard screens, and AI recommendation results.

let aiPicksCache = new Map();
let savingTasteOnboarding = false;

function isTasteSeedMovie(candidate) {
    const id = candidate.tmdbId ?? candidate.id;
    const type = candidate.mediaType || candidate.type;
    return id != null && userProfile.tasteSeedMovies.some(seed =>
        String(seed.tmdbId ?? seed.id) === String(id) && (!type || type === seed.mediaType));
}

function isRecommendationInWatchlist(candidate, items) {
    return isTasteSeedMovie(candidate) || isAlreadyInWatchlist(candidate, items);
}

function applyDiscoverPreset(preset) {
    ['genre', 'language', 'platform'].forEach(name => setMultiFilterValues('trending', name, []));
    setSinglePillSelection('trendingTypeOptions', 'trendingType', 'All');
    setSinglePillSelection('trendingFreshnessOptions', 'trendingFreshness', '6m');
    setSinglePillSelection('trendingSortOptions', 'trendingSort', 'popularity');
    if (preset === 'profile') {
        setMultiFilterValues('trending', 'platform', ['my_subs']);
        setMultiFilterValues('trending', 'language', ['my_langs']);
    } else if (preset === 'hindi') {
        setSinglePillSelection('trendingTypeOptions', 'trendingType', 'movie');
        setMultiFilterValues('trending', 'language', ['hi']);
    } else if (preset === 'korean') {
        setMultiFilterValues('trending', 'language', ['ko']);
    } else if (preset === 'netflix') {
        setMultiFilterValues('trending', 'platform', ['Netflix']);
    } else if (preset === 'prime') {
        setMultiFilterValues('trending', 'platform', ['Prime Video']);
    } else if (preset === 'comedy') {
        setMultiFilterValues('trending', 'genre', ['Comedy']);
    }
    discoverMode = preset === 'profile' ? 'profile' : (preset === 'fresh' ? 'trending' : 'custom');
    updateDiscoverFilterUI();
    resetTrendingDiscover();
}

function handleCustomDiscoverFilterChange() {
    discoverMode = 'custom';
    updateDiscoverFilterUI();
    resetTrendingDiscover();
}

function updateDiscoverFilterUI() {
    const activeClasses = ['bg-sky-500', 'text-white', 'font-bold', 'shadow-md'];
    const inactiveClasses = ['bg-slate-200', 'dark:bg-slate-800', 'text-slate-700', 'dark:text-slate-300', 'font-semibold'];
    const modeButtons = document.querySelectorAll('.discover-mode-chip');
    modeButtons.forEach(button => {
        const mode = button.dataset.discoverMode || (button.dataset.discoverPreset === 'fresh' ? 'trending' : button.dataset.discoverPreset);
        const active = mode === discoverMode;
        button.classList.remove(...activeClasses, ...inactiveClasses);
        button.classList.add(...(active ? activeClasses : inactiveClasses));
        button.setAttribute('aria-pressed', String(active));
    });
    document.getElementById('aiMoodBar')?.classList.toggle('hidden', discoverMode !== 'ai');

    const labels = [];
    getMultiFilterValues('trending', 'platform').forEach(value => labels.push(value === 'my_subs' ? 'My OTTs' : value));
    getMultiFilterValues('trending', 'language').forEach(value => labels.push(value === 'my_langs' ? 'My Languages' : (LANGUAGE_NAMES[value] || value)));
    getMultiFilterValues('trending', 'genre').forEach(value => labels.push(value));
    const type = document.getElementById('trendingType')?.value || 'All';
    if (type !== 'All') labels.push(type === 'tv' ? 'TV' : 'Movies');
    if (document.getElementById('trendingFreshness')?.value === 'all') labels.push('All Time');
    if (document.getElementById('trendingSort')?.value === 'newest') labels.push('Newest');

    const filterButton = document.getElementById('openTrendingFiltersBtn');
    const count = discoverMode === 'custom' ? labels.length : 0;
    if (filterButton) filterButton.textContent = `🎛️ Filter${count ? ` (${count})` : ''}`;
    const summary = document.getElementById('discoverActiveSummary');
    const summaryText = document.getElementById('discoverActiveSummaryText');
    summary?.classList.toggle('hidden', count === 0);
    if (summaryText) summaryText.textContent = count ? labels.join(' • ') : '';
}

function initDiscoverPresets() {
    document.querySelectorAll('[data-discover-preset]').forEach(button => {
        button.addEventListener('click', () => {
            if (button.dataset.discoverPreset === 'profile') loadPersonalizedRecommendations();
            else applyDiscoverPreset(button.dataset.discoverPreset);
        });
    });
}

async function loadAIPicksRecommendations(forceRefresh = false) {
    const region = getActiveRegion();
    const shelf = document.getElementById('trendingShelf');
    if (!shelf) return;
    discoverMode = 'ai';
    updateDiscoverFilterUI();
    const requestToken = ++trendingLoadToken;
    trendingPage = 1;
    document.getElementById('loadMoreTrendingBtn')?.classList.add('hidden');
    const moodPrompt = document.getElementById('aiMoodInput')?.value.trim() || '';
    const payload = buildCompressedTastePayload(currentWatchlistItems, moodPrompt);
    const signature = `${currentUser?.uid}|${JSON.stringify(payload)}`;
    if (forceRefresh) aiPicksCache.clear();
    if (!forceRefresh && aiPicksCache.has(signature)) {
        const cached = aiPicksCache.get(signature).filter(candidate => !isRecommendationInWatchlist(candidate) && !userProfile.dismissedIds.includes(String(candidate.id)));
        renderTrendingShelf(cached.map(candidate => ({ ...candidate })), false);
        return;
    }
    renderTrendingSkeletons(shelf);

    try {
        const results = await requestTasteRecommendations(payload);
        if (requestToken !== trendingLoadToken) return;
        const candidates = results.filter(candidate => !isRecommendationInWatchlist(candidate) && !userProfile.dismissedIds.includes(String(candidate.id)));
        if (!candidates.length) throw new Error('AI titles could not be matched in TMDB.');
        renderTrendingShelf(candidates);
        document.getElementById('loadMoreTrendingBtn')?.classList.add('hidden');
        await Promise.all(candidates.map(async candidate => {
            Object.assign(candidate, await fetchCandidatePlatforms(candidate.mediaType, candidate.id, region));
            if (requestToken === trendingLoadToken) updateTrendingPlatformBadge(candidate);
        }));
        if (requestToken === trendingLoadToken) aiPicksCache.set(signature, candidates.map(candidate => ({ ...candidate })));
    } catch (error) {
        if (requestToken !== trendingLoadToken) return;
        showToast('AI Picks are unavailable right now. Showing your personalized picks instead.', 'info');
        loadPersonalizedRecommendations();
    }
}

function isFourPlusStarPick(stars) {
    const rating = Number(stars);
    return rating >= 4 && rating <= 5;
}

function buildCompressedTastePayload(items = currentWatchlistItems, moodPrompt = '') {
    const signal = item => item.reviews?.[currentUser?.uid] || item.watchVerdict;
    const getUserStars = item => Number(signal(item)?.stars) || Number(item.userRating) || 0;
    const normalizeTitle = value => String(value || '').trim().slice(0, 160);
    const titleKey = title => normalizeTitle(title).toLocaleLowerCase();
    const recent = item => Number(signal(item)?.watchedAt || item.watchedAt || item.addedAt) || 0;
    const ordered = items.slice().sort((a, b) => recent(b) - recent(a));
    const lowRatedTitles = new Set(ordered.filter(item => {
        const stars = getUserStars(item);
        return stars > 0 && stars < 4;
    }).map(item => titleKey(item.title)));
    // A low rating rules out the title even if it was also a Taste Wizard seed.
    const canUseAsLovedTitle = item => !lowRatedTitles.has(titleKey(item.title));
    const liked = ordered.filter(item => isFourPlusStarPick(getUserStars(item)) && canUseAsLovedTitle(item));
    const likedItems = new Set(liked);
    const watched = ordered.filter(item => isItemWatchedForCurrentUser(item) && canUseAsLovedTitle(item));
    const seeds = (userProfile.tasteSeedMovies || []).filter(canUseAsLovedTitle);
    const anchors = [];
    for (let index = 0; index < 12 && (seeds[index] || watched[index]); index += 1) {
        if (watched[index]) anchors.push(watched[index]);
        if (seeds[index]) anchors.push(seeds[index]);
    }
    const titles = (values, max) => {
        const unique = new Map();
        for (const value of values) {
            const title = normalizeTitle(value);
            const key = title.toLocaleLowerCase();
            if (title && !unique.has(key)) unique.set(key, title);
            if (unique.size >= max) break;
        }
        return [...unique.values()];
    };
    const top = (preferences, field, max) => {
        const counts = new Map();
        const add = (value, weight) => {
            if (value && !['General', 'Unknown Language'].includes(value)) {
                counts.set(value, (counts.get(value) || 0) + weight);
            }
        };
        preferences.forEach(value => add(field === 'language' ? LANGUAGE_NAMES[value] || value : value, items.length * 3 + 1));
        items.forEach(item => add(item[field], likedItems.has(item) ? 3 : 1));
        return [...counts].sort((a, b) => b[1] - a[1]).slice(0, max).map(([value]) => value);
    };
    return {
        lovedTitles: titles([...liked, ...anchors].map(item => item.title), 12),
        dismissedTitles: titles((userProfile.dismissedTitles || []).slice().reverse(), 20),
        excludeTitles: titles(ordered.map(item => item.title), 60),
        languages: top(userProfile.languages || [], 'language', 4),
        genres: top(userProfile.genres || [], 'genre', 4),
        subscriptions: getUserSubscriptions(),
        moodPrompt: moodPrompt.slice(0, 500),
        region: getActiveRegion()
    };
}

async function requestTasteRecommendations(tastePayload) {
    const workerUrl = `${String(TMDB_PROXY_URL || '').replace(/\/+$/, '')}/ai/recommend`;
    const response = await fetch(workerUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tastePayload)
    });
    if (!response.ok) throw new Error('AI request failed.');
    const payload = await response.json();
    const recommendations = Array.isArray(payload.recommendations) ? payload.recommendations.slice(0, 10) : [];
    const enrichedResults = await Promise.allSettled(recommendations.map(async recommendation => {
        const matches = await searchTMDBCandidates(String(recommendation.title || ''));
        const expectedType = recommendation.mediaType === 'tv' ? 'tv' : 'movie';
        const sameType = matches.filter(match => match.mediaType === expectedType);
        const desiredYearNumber = Number(recommendation.year || '');
        const normalizedTitle = String(recommendation.title || '').trim().toLocaleLowerCase();
        const match = sameType.slice().sort((a, b) => {
            const titleMatch = candidate => [candidate.title, candidate.originalTitle].some(value => String(value || '').trim().toLocaleLowerCase() === normalizedTitle);
            const yearDistance = candidate => Number.isFinite(desiredYearNumber) && Number.isFinite(Number(candidate.year)) ? Math.abs(Number(candidate.year) - desiredYearNumber) : Number.POSITIVE_INFINITY;
            return Number(titleMatch(b)) - Number(titleMatch(a)) || yearDistance(a) - yearDistance(b) || (b.popularity || 0) - (a.popularity || 0);
        })[0];
        return match ? { ...match, aiReason: String(recommendation.reason || '').trim() } : null;
    }));
    return [...new Map(enrichedResults.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
        .map(candidate => [`${candidate.mediaType}:${candidate.id}`, candidate])).values()];
}

function applyProfileDefaultsToDiscover() {
    const profile = currentUser && userProfileUid === currentUser.uid ? userProfile : normalizeUserProfile(null);
    if (document.getElementById('trendingPlatformOptions')) {
        setMultiFilterValues('trending', 'platform', profile.subscriptions.length ? ['my_subs'] : []);
    }
    if (document.getElementById('trendingLanguageOptions')) {
        setMultiFilterValues('trending', 'language', profile.languages.length ? ['my_langs'] : []);
    }
    if (document.getElementById('trendingGenreOptions')) setMultiFilterValues('trending', 'genre', profile.genres || []);
    discoverMode = profile.subscriptions.length || profile.languages.length ? 'profile' : 'trending';
    updateDiscoverFilterUI();
}

async function openTasteOnboardingModal() {
    const uid = currentUser?.uid;
    if (!uid || userProfileUid !== uid) return;
    tasteSelectedLanguages = new Set(userProfile.languages || []);
    tasteSelectedGenres = new Set(userProfile.genres || []);
    tasteSelectedSeeds = new Map((userProfile.tasteSeedMovies || []).map(seed => [`${seed.mediaType}:${seed.id}`, seed]));
    tasteStepIndex = 0;
    tasteSteps = [];
    renderTasteChoicePills();
    renderTasteWizard();
    showModal('tasteOnboardingModal');
}

function buildTasteSteps() {
    const languages = [...tasteSelectedLanguages];
    const genres = [...tasteSelectedGenres];
    const fallbackLanguages = languages.length ? languages : ['en', 'hi'];
    const fallbackGenres = genres.length ? genres : ['Drama'];
    tasteSteps = fallbackLanguages.flatMap(language => fallbackGenres.map(genre => ({ language, genre })));
}

function renderTasteWizard() {
    const preferences = document.getElementById('tastePreferencesStep');
    const posters = document.getElementById('tastePosterStep');
    const isPreferences = tasteStepIndex === 0;
    preferences?.classList.toggle('hidden', !isPreferences);
    posters?.classList.toggle('hidden', isPreferences);
    document.getElementById('tasteBackBtn')?.classList.toggle('hidden', isPreferences);
    document.getElementById('tasteSkipStepBtn')?.classList.toggle('hidden', isPreferences);
    document.getElementById('tasteNextBtn')?.classList.toggle('hidden', false);
    const nextButton = document.getElementById('tasteNextBtn');
    if (nextButton) nextButton.textContent = isPreferences ? 'Next →' : (tasteStepIndex >= tasteSteps.length ? 'Finish →' : 'Next →');
    if (!isPreferences) {
        const pair = tasteSteps[tasteStepIndex - 1];
        const header = document.getElementById('tasteStepHeader');
        if (header) header.textContent = `Step ${tasteStepIndex + 1} of ${tasteSteps.length + 1} • ${LANGUAGE_NAMES[pair.language] || pair.language} • ${pair.genre}`;
        const searchInput = document.getElementById('tasteSearchInput');
        if (searchInput) {
            searchInput.value = '';
            tasteSearchToken += 1;
            clearTimeout(tasteSearchTimer);
        }
        loadTastePairPage(false);
    }
    updateTasteSaveButton();
}

function nextTasteStep() { if (tasteStepIndex === 0) buildTasteSteps(); if (tasteStepIndex >= tasteSteps.length) { saveTasteOnboarding(); return; } tasteStepIndex += 1; renderTasteWizard(); }

function previousTasteStep() { tasteStepIndex = Math.max(0, tasteStepIndex - 1); renderTasteWizard(); }

function skipTasteStep() { if (tasteStepIndex >= tasteSteps.length) return saveTasteOnboarding(); tasteStepIndex += 1; renderTasteWizard(); }

async function loadTastePairPage(append = false) {
    const pair = tasteSteps[tasteStepIndex - 1];
    if (!pair) return;
    if (!append) { tastePage = 1; tastePairItems = []; tastePairSeen = new Set(); }
    else tastePage += 1;
    const container = document.getElementById('tasteSearchResults');
    const more = document.getElementById('tasteLoadMoreBtn');
    document.getElementById('tasteLoadMoreBtn')?.classList.remove('hidden');
    if (!append && container) container.textContent = 'Loading titles…';
    if (more) more.disabled = true;
    const voteCount = ['hi', 'ta', 'te', 'ml', 'kn'].includes(pair.language) ? 5 : 20;
    try {
        const settledResults = await Promise.allSettled(['movie', 'tv'].map(async mediaType => {
            const genreId = TRENDING_GENRE_IDS[pair.genre]?.[mediaType];
            const params = new URLSearchParams({ sort_by: 'popularity.desc', with_original_language: pair.language, 'vote_count.gte': String(voteCount), page: String(tastePage) });
            if (genreId) params.set('with_genres', String(genreId));
            const response = await fetch(buildTMDBUrl(`/discover/${mediaType}`, params));
            if (!response.ok) throw new Error('TMDB discovery failed.');
            const data = await response.json();
            return (data.results || []).map(result => mapTrendingResult(result, mediaType));
        }));
        settledResults.filter(result => result.status === 'rejected').forEach(result => console.warn('A Taste Wizard media query failed.', result.reason));
        const results = settledResults.filter(result => result.status === 'fulfilled').map(result => result.value);
        if (!results.length) throw new Error('All Taste Wizard media queries failed.');
        const items = results.flat().filter(item => { const key = `${item.mediaType}:${item.id}`; if (tastePairSeen.has(key)) return false; tastePairSeen.add(key); return true; });
        tastePairItems = append ? [...tastePairItems, ...items] : items;
        renderTasteTitleGrid(tastePairItems);
        if (more) more.disabled = false;
    } catch (error) {
        if (container && !append) container.textContent = 'Titles are unavailable right now.';
        if (more) more.disabled = false;
    }
}

function renderTasteChoicePills() {
    const render = (containerId, choices, selected, onChange) => {
        const container = document.getElementById(containerId);
        if (!container) return;
        container.replaceChildren();
        choices.forEach(([value, label]) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label;
            const active = selected.has(value);
            button.setAttribute('aria-pressed', String(active));
            button.className = `rounded-full border px-3 py-1.5 text-xs font-semibold ${active ? 'border-sky-500 bg-sky-500 text-white' : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`;
            button.addEventListener('click', () => {
                if (selected.has(value)) selected.delete(value); else selected.add(value);
                onChange();
                renderTasteChoicePills();
            });
            container.appendChild(button);
        });
    };
    render('tasteLanguageOptions', Object.entries(LANGUAGE_NAMES), tasteSelectedLanguages, updateTasteSaveButton);
    render('tasteGenreOptions', Object.keys(TRENDING_GENRE_IDS).map(name => [name, name]), tasteSelectedGenres, updateTasteSaveButton);
}

function renderTasteTitleGrid(items) {
    const container = document.getElementById('tasteSearchResults');
    if (!container) return;
    container.replaceChildren();
    if (!items.length) {
        container.textContent = 'No titles found. Try another search.';
        return;
    }
    container.className = 'grid grid-cols-3 gap-2';
    items.forEach(item => {
        const key = `${item.mediaType}:${item.id}`;
        const selected = tasteSelectedSeeds.has(key);
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(selected));
        button.setAttribute('aria-label', `${selected ? 'Remove' : 'Select'} ${item.title}`);
        button.className = `relative overflow-hidden rounded-lg border-2 text-left ${selected ? 'border-sky-400 ring-2 ring-sky-400 shadow-[0_0_16px_rgba(56,189,248,0.6)]' : 'border-transparent'}`;
        if (item.poster) {
            const poster = document.createElement('img');
            poster.loading = 'lazy';
            poster.decoding = 'async';
            poster.src = item.poster.replace('/w200/', '/w500/');
            poster.alt = `Poster for ${item.title}`;
            poster.className = 'aspect-[2/3] w-full object-cover';
            button.appendChild(poster);
        } else {
            const fallback = document.createElement('span');
            fallback.className = 'flex aspect-[2/3] items-center justify-center bg-slate-200 text-3xl dark:bg-slate-800';
            fallback.textContent = '🎬';
            button.appendChild(fallback);
        }
        if (selected) {
            const check = document.createElement('span');
            check.textContent = '✓';
            check.className = 'absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-sm font-bold text-white shadow';
            button.appendChild(check);
        }
        const label = document.createElement('span');
        label.textContent = item.title;
        label.className = 'block truncate bg-white px-1.5 py-1 text-[10px] font-semibold dark:bg-slate-900';
        button.appendChild(label);
        button.addEventListener('click', () => {
            if (tasteSelectedSeeds.has(key)) tasteSelectedSeeds.delete(key);
            else tasteSelectedSeeds.set(key, item);
            renderTasteTitleGrid(items);
            updateTasteSaveButton();
        });
        container.appendChild(button);
    });
}

function updateTasteSaveButton() {
    const count = tasteSelectedSeeds.size;
    const button = document.getElementById('saveTasteProfileBtn');
    const label = document.getElementById('tasteSelectionCount');
    if (label) label.textContent = `${count} titles selected`;
    if (button) { button.textContent = `✨ Finish & Show Picks (${count} selected)`; button.classList.toggle('bg-amber-500', count >= 5); button.classList.toggle('bg-slate-300', count < 5); }
}

async function saveTasteOnboarding() {
    const uid = currentUser?.uid;
    if (!uid || userProfileUid !== uid || savingTasteOnboarding) return;
    const languages = [...tasteSelectedLanguages];
    const genres = [...tasteSelectedGenres];
    const seeds = [...tasteSelectedSeeds.values()];
    const button = document.getElementById('saveTasteProfileBtn');
    savingTasteOnboarding = true;
    if (button) button.disabled = true;

    try {
        await saveTasteSeedsAsWatched(seeds);
        if (currentUser?.uid !== uid) return;
        userProfile.languages = languages;
        userProfile.genres = genres;
        userProfile.tasteSeedMovies = seeds;
        userProfile.hasCompletedTasteOnboarding = true;
        trackEvent('taste_wizard_completed');
        try { localStorage.setItem(`watchlist_taste_done_${uid}`, 'true'); } catch (error) { /* Keep completion in the profile. */ }
        await persistUserProfileSilently();
        if (currentUser?.uid !== uid) return;
        hideModal('tasteOnboardingModal');
        applyProfileDefaultsToDiscover();
        resetTrendingDiscover();
        switchView('tonight');
        showToast('Taste profile saved. Your picks are ready.', 'success');
    } catch (error) {
        if (currentUser?.uid === uid) {
            logAppError('taste_wizard_save', error);
            showToast('Could not save your Taste Wizard picks. Try again.', 'error');
        }
    } finally {
        savingTasteOnboarding = false;
        if (button) button.disabled = false;
    }
}

async function completeTasteOnboarding() {
    if (!currentUser || savingTasteOnboarding) return;
    userProfile.hasCompletedTasteOnboarding = true;
    try { localStorage.setItem(`watchlist_taste_done_${currentUser.uid}`, 'true'); } catch (error) { /* Keep completion in the profile. */ }
    await persistUserProfileSilently();
    hideModal('tasteOnboardingModal');
}

function mapTrendingResult(result, mediaType = result.media_type) {
    const languageCode = result.original_language;
    const genreId = result.genre_ids?.[0];
    return {
        genreIds: result.genre_ids || [],
        runtime: result.runtime ?? null,
        id: result.id,
        mediaType,
        title: result.title || result.name,
        year: (result.release_date || result.first_air_date || '').split('-')[0] || 'N/A',
        rating: result.vote_average ? result.vote_average.toFixed(1) : 'N/A',
        language: languageCode ? (LANGUAGE_NAMES[languageCode] || languageCode.toUpperCase()) : 'Unknown Language',
        genre: genreId ? (TMDB_GENRES[genreId] || 'General') : 'General',
        poster: result.poster_path ? `https://image.tmdb.org/t/p/w500${result.poster_path}` : null,
        overview: result.overview || '',
        popularity: result.popularity || 0,
        sortDate: result.release_date || result.first_air_date || ''
    };
}

function formatTrendingDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function resetTrendingDiscover() {
    trendingPage = 1;
    displayedTrendingIds.clear();
    document.getElementById('loadMoreTrendingBtn')?.classList.add('hidden');
    loadTrendingDiscover();
}

async function loadPersonalizedRecommendations() {
    const region = getActiveRegion();
    const shelf = document.getElementById('trendingShelf');
    if (!shelf) return;
    discoverMode = 'profile';
    updateDiscoverFilterUI();
    const savedItems = [
        ...currentWatchlistItems.filter(item => isItemWatchedForCurrentUser(item) && item.tmdbId),
        ...currentWatchlistItems.filter(item => !isItemWatchedForCurrentUser(item) && item.tmdbId)
    ].map(item => ({ id: item.tmdbId, mediaType: item.type === 'tv' ? 'tv' : 'movie', title: item.title, poster: item.poster }));
    const seeds = [];
    const seenSeeds = new Set();
    [...savedItems, ...(userProfile.tasteSeedMovies || [])].forEach(seed => {
        const key = `${seed.mediaType}:${seed.id}`;
        if (seed.id && !seenSeeds.has(key) && seeds.length < 3) {
            seenSeeds.add(key);
            seeds.push(seed);
        }
    });
    if (!seeds.length) {
        applyProfileDefaultsToDiscover();
        discoverMode = 'profile';
        updateDiscoverFilterUI();
        resetTrendingDiscover();
        return;
    }

    const requestToken = ++trendingLoadToken;
    trendingPage = 1;
    document.getElementById('loadMoreTrendingBtn')?.classList.add('hidden');
    renderTrendingSkeletons(shelf);
    try {
        const results = await Promise.allSettled(seeds.map(async seed => {
            const response = await fetch(buildTMDBUrl(`/${seed.mediaType}/${seed.id}/recommendations`, { page: '1' }));
            if (!response.ok) throw new Error(`TMDB recommendations returned ${response.status}.`);
            const data = await response.json();
            return (data.results || []).map(result => mapTrendingResult(result, seed.mediaType));
        }));
        if (requestToken !== trendingLoadToken) return;
        const merged = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
        const unique = [...new Map(merged.map(candidate => [`${candidate.mediaType}:${candidate.id}`, candidate])).values()]
            .filter(candidate => !isRecommendationInWatchlist(candidate) && !userProfile.dismissedIds.includes(String(candidate.id)))
            .slice(0, 12);
        renderTrendingShelf(unique);
        document.getElementById('loadMoreTrendingBtn')?.classList.add('hidden');
        await Promise.all(unique.map(async candidate => {
            Object.assign(candidate, await fetchCandidatePlatforms(candidate.mediaType, candidate.id, region));
            if (requestToken === trendingLoadToken) updateTrendingPlatformBadge(candidate);
        }));
    } catch (error) {
        if (requestToken === trendingLoadToken) shelf.textContent = 'Could not load personalized recommendations right now.';
    }
}

function loadMoreTrending() {
    trendingPage += 1;
    loadTrendingDiscover();
}

async function loadTrendingDiscover() {
    const region = getActiveRegion();
    const shelf = document.getElementById('trendingShelf');
    const button = document.getElementById('loadTrendingBtn');
    const loadMoreButton = document.getElementById('loadMoreTrendingBtn');
    if (!shelf) return;

    const type = document.getElementById('trendingType')?.value || 'All';
    const selectedGenres = getMultiFilterValues('trending', 'genre');
    const selectedLanguages = getMultiFilterValues('trending', 'language');
    const selectedPlatforms = getMultiFilterValues('trending', 'platform');
    const freshness = document.getElementById('trendingFreshness')?.value || '6m';
    const sort = document.getElementById('trendingSort')?.value || 'popularity';
    const profile = currentUser && userProfileUid === currentUser.uid ? userProfile : normalizeUserProfile(null);
    const page = trendingPage;
    const append = page > 1;
    const profileCacheKey = `${profile.subscriptions.join(',')}|${profile.languages.join(',')}`;
    const cacheKey = `${region}|${type}|${selectedGenres.slice().sort().join(',')}|${selectedLanguages.slice().sort().join(',')}|${selectedPlatforms.slice().sort().join(',')}|${freshness}|${sort}|${profileCacheKey}|${page}`;
    const requestToken = ++trendingLoadToken;

    if (trendingCache.has(cacheKey)) {
        if (button) button.disabled = false;
        if (loadMoreButton) loadMoreButton.disabled = false;
        const cachedCandidates = trendingCache.get(cacheKey).filter(candidate =>
            !isRecommendationInWatchlist(candidate) && !profile.dismissedIds.includes(String(candidate.id)) && (!append || !displayedTrendingIds.has(String(candidate.id)))
        );
        renderTrendingShelf(cachedCandidates, append);
        cachedCandidates.filter(candidate => !candidate.platform).forEach(candidate => {
            fetchCandidatePlatforms(candidate.mediaType, candidate.id, region).then(providers => {
                Object.assign(candidate, providers);
                if (requestToken === trendingLoadToken) updateTrendingPlatformBadge(candidate);
            });
        });
        return;
    }

    if (button) button.disabled = true;
    if (loadMoreButton) loadMoreButton.disabled = true;
    if (!append) {
        shelf.replaceChildren();
        renderTrendingSkeletons(shelf);
    }
    try {
        const wantsMySubs = selectedPlatforms.includes('my_subs');
        const platformNames = [...new Set([
            ...selectedPlatforms.filter(value => value !== 'my_subs'),
            ...(wantsMySubs ? profile.subscriptions : [])
        ])];
        let providerIds = '';
        if (platformNames.length > 0) {
            const providerMap = await fetchWatchProviderMap(region);
            providerIds = [...new Set(platformNames.flatMap(service =>
                (providerMap.get(normalizePlatformName(service)) || '').split('|').filter(Boolean)
            ))].join('|');
            if (!providerIds) {
                if (requestToken === trendingLoadToken) renderTrendingShelf([], append);
                return;
            }
        }

        const mediaTypes = type === 'All' ? ['movie', 'tv'] : [type];
        const todayDate = new Date();
        const sixMonthsAgo = new Date(todayDate.getFullYear(), todayDate.getMonth() - 6, 1);
        const lastDayOfStartMonth = new Date(sixMonthsAgo.getFullYear(), sixMonthsAgo.getMonth() + 1, 0).getDate();
        sixMonthsAgo.setDate(Math.min(todayDate.getDate(), lastDayOfStartMonth));
        const today = formatTrendingDate(todayDate);
        const startDate = formatTrendingDate(sixMonthsAgo);
        const twelveMonthsAgo = new Date(todayDate.getFullYear(), todayDate.getMonth() - 12, 1);
        const lastDayOfTwelveMonthStart = new Date(twelveMonthsAgo.getFullYear(), twelveMonthsAgo.getMonth() + 1, 0).getDate();
        twelveMonthsAgo.setDate(Math.min(todayDate.getDate(), lastDayOfTwelveMonthStart));
        const twelveMonthStartDate = formatTrendingDate(twelveMonthsAgo);

        const languages = [...new Set([
            ...selectedLanguages.filter(value => value !== 'my_langs'),
            ...(selectedLanguages.includes('my_langs') ? profile.languages : [])
        ])];
        if (languages.length === 0) languages.push('All');
        const indianLanguages = new Set(['hi', 'ta', 'te', 'ml', 'kn']);
        const lowerVoteCount = languages.some(language => indianLanguages.has(language));
        const freshnessNote = document.getElementById('discoverFreshnessNote');
        if (freshnessNote) { freshnessNote.textContent = ''; freshnessNote.classList.add('hidden'); }
        let widenedForResults = false;
        const queryJobs = mediaTypes.flatMap(mediaType => languages.map(languageCode => ({ mediaType, languageCode })));
        const settledResultSets = await Promise.allSettled(queryJobs.map(async ({ mediaType, languageCode }) => {
            const fetchWindow = async months => {
                const params = new URLSearchParams({
                    watch_region: region, with_watch_monetization_types: 'flatrate',
                    'vote_count.gte': freshness === '6m' && lowerVoteCount ? '1' : '10',
                    sort_by: sort === 'newest' ? (mediaType === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc') : 'popularity.desc'
                });
                params.set('page', String(page));
                if (providerIds) params.set('with_watch_providers', providerIds);
                const genreIds = [...new Set(selectedGenres.flatMap(genreName => { const genreId = TRENDING_GENRE_IDS[genreName]?.[mediaType]; return genreId ? [String(genreId)] : []; }))];
                if (genreIds.length) params.set('with_genres', genreIds.join('|'));
                if (languageCode !== 'All') params.set('with_original_language', languageCode);
                if (freshness === '6m') {
                    const windowStart = months === 12 ? twelveMonthStartDate : startDate;
                    if (mediaType === 'movie') {
                        params.set('primary_release_date.gte', windowStart);
                        params.set('primary_release_date.lte', today);
                    } else {
                        params.set('first_air_date.gte', windowStart);
                        params.set('first_air_date.lte', today);
                    }
                }
                const response = await fetch(buildTMDBUrl(`/discover/${mediaType}`, params));
                if (!response.ok) throw new Error(`TMDB ${mediaType} discover returned ${response.status}.`);
                const data = await response.json();
                return (data.results || []).map(result => mapTrendingResult(result, mediaType));
            };
            let candidates = await fetchWindow(6);
            if (freshness === '6m' && candidates.length < 6) {
                candidates = await fetchWindow(12);
                widenedForResults = true;
            }
            return { languageCode, candidates };
        }));
        if (requestToken !== trendingLoadToken) return;
        const resultSets = settledResultSets.filter(result => result.status === 'fulfilled').map(result => result.value);
        settledResultSets.filter(result => result.status === 'rejected').forEach(result => console.warn('A Discover media query failed.', result.reason));
        if (!resultSets.length) throw new Error(`All Discover queries failed for ${region}.`);
        if (widenedForResults && freshnessNote) {
            freshnessNote.textContent = 'Expanded to last 12 months for more results';
            freshnessNote.classList.remove('hidden');
        }

        const sortCandidates = candidates => candidates.sort((a, b) => sort === 'newest'
            ? (Date.parse(b.sortDate) || 0) - (Date.parse(a.sortDate) || 0)
            : b.popularity - a.popularity);
        let candidates;
        if (languages.length > 1) {
            const byLanguage = new Map();
            resultSets.forEach(({ languageCode, candidates: results }) => {
                if (!byLanguage.has(languageCode)) byLanguage.set(languageCode, []);
                byLanguage.get(languageCode).push(...results);
            });
            const languageQueues = [...byLanguage.values()].map(queue => queue.sort((a, b) => b.popularity - a.popularity));
            candidates = [];
            const seenIds = new Set();
            while (candidates.length < 12 && languageQueues.some(queue => queue.length)) {
                languageQueues.forEach(queue => {
                    while (queue.length && candidates.length < 12) {
                        const candidate = queue.shift();
                        const id = String(candidate.id);
                        if (seenIds.has(id) || displayedTrendingIds.has(id) || isRecommendationInWatchlist(candidate) || profile.dismissedIds.includes(id)) continue;
                        seenIds.add(id);
                        candidates.push(candidate);
                        break;
                    }
                });
            }
        } else {
            candidates = sortCandidates(resultSets.flatMap(resultSet => resultSet.candidates));
            candidates = [...new Map(candidates.map(candidate => [`${candidate.mediaType}:${candidate.id}`, candidate])).values()];
            candidates = candidates.filter(candidate => !displayedTrendingIds.has(String(candidate.id)) && !isRecommendationInWatchlist(candidate) && !profile.dismissedIds.includes(String(candidate.id))).slice(0, 12);
        }

        trendingCache.set(cacheKey, candidates);
        if (platformNames.length === 1 && !wantsMySubs) {
            candidates.forEach(candidate => {
                candidate.platform = platformNames[0];
                candidate.platforms = [platformNames[0]];
            });
        }
        renderTrendingShelf(candidates, append);
        Promise.all(candidates.map(async candidate => {
            const providers = await fetchCandidatePlatforms(candidate.mediaType, candidate.id, region);
            Object.assign(candidate, providers);
            const preferredPlatform = platformNames.find(service => providers.platforms.includes(normalizePlatformName(service)));
            if (preferredPlatform) candidate.platform = normalizePlatformName(preferredPlatform);
            if (requestToken === trendingLoadToken) updateTrendingPlatformBadge(candidate);
        }));
    } catch (error) {
        if (requestToken === trendingLoadToken) {
            if (!append) shelf.textContent = `Could not load Discover for ${region}: ${error.message}`;
            else console.warn(`Could not load more Discover results for ${region}.`, error);
        }
    } finally {
        if (requestToken === trendingLoadToken && button) button.disabled = false;
        if (requestToken === trendingLoadToken && loadMoreButton) loadMoreButton.disabled = false;
    }
}

function renderTrendingSkeletons(shelf) {
    shelf.replaceChildren();
    for (let index = 0; index < 6; index += 1) {
        const card = document.createElement('div');
        card.className = 'min-w-0 overflow-hidden rounded-xl md:border md:border-slate-200 md:bg-slate-50 dark:md:border-slate-800 dark:md:bg-slate-950';
        card.innerHTML = '<div class="aspect-[2/3] animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800 md:rounded-none"></div><div class="space-y-2 py-2 md:px-2"><div class="h-3 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-800"></div><div class="h-2 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-800"></div></div>';
        shelf.appendChild(card);
    }
}

function updateTrendingPlatformBadge(candidate) {
    const card = [...document.querySelectorAll('#trendingShelf article')].find(item => item.dataset.tmdbId === String(candidate.id));
    const badge = card?.querySelector('[data-platform-badge]');
    if (!badge) return;
    const isFree = !(candidate.platforms || []).length && (candidate.freePlatforms || []).length > 0;
    const platform = candidate.platform || `Not Streaming in ${getActiveRegion()}`;
    badge.textContent = isFree ? `🆓 ${platform}` : platform;
    badge.className = `absolute top-2 right-2 max-w-[calc(100%-3rem)] truncate rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase text-white shadow-md ${isFree ? 'bg-emerald-600' : getPlatformBadgeClass(platform)}`;
}

function renderTrendingShelf(candidates, append = false) {
    const shelf = document.getElementById('trendingShelf');
    const loadMoreButton = document.getElementById('loadMoreTrendingBtn');
    if (!shelf) return;
    if (!append) {
        shelf.replaceChildren();
        displayedTrendingIds.clear();
    }
    if (candidates.length === 0) {
        if (!shelf.children.length) shelf.textContent = 'No new titles found for these filters.';
        if (loadMoreButton) loadMoreButton.classList.add('hidden');
        return;
    }
    candidates.forEach(candidate => {
        displayedTrendingIds.add(String(candidate.id));
        const card = document.createElement('article');
        card.dataset.tmdbId = String(candidate.id);
        card.className = 'min-w-0 overflow-hidden rounded-xl md:border md:border-slate-200 md:bg-slate-50 dark:md:border-slate-800 dark:md:bg-slate-950';
        const posterFrame = document.createElement('div');
        posterFrame.className = 'relative aspect-[2/3] cursor-pointer overflow-hidden rounded-xl md:rounded-none';
        posterFrame.addEventListener('click', () => openDetailPreview(candidate));
        if (candidate.poster) {
            const poster = document.createElement('img');
            poster.loading = 'lazy';
            poster.decoding = 'async';
            poster.src = candidate.poster;
            poster.alt = `Poster for ${candidate.title}`;
            poster.className = 'h-full w-full object-cover';
            posterFrame.appendChild(poster);
        } else {
            const fallback = document.createElement('div');
            fallback.textContent = '🎬';
            fallback.className = 'flex h-full items-center justify-center bg-slate-200 dark:bg-slate-900 text-3xl';
            posterFrame.appendChild(fallback);
        }
        const platformBadge = document.createElement('span');
        const candidatePlatform = candidate.platform || '…';
        platformBadge.dataset.platformBadge = 'true';
        platformBadge.textContent = candidatePlatform;
        platformBadge.className = `absolute top-2 right-2 max-w-[calc(100%-3rem)] truncate rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase text-white shadow-md ${candidate.platform ? getPlatformBadgeClass(candidatePlatform) : 'bg-slate-700/70'}`;
        if (!(candidate.platforms || []).length && (candidate.freePlatforms || []).length) {
            platformBadge.textContent = `🆓 ${candidate.platform || `Free: ${candidate.freePlatforms[0]}`}`;
            platformBadge.className = 'absolute top-2 right-2 max-w-[calc(100%-3rem)] truncate rounded-full bg-emerald-600 px-2 py-0.5 text-[9px] font-extrabold uppercase text-white shadow-md';
        }
        posterFrame.appendChild(platformBadge);
        const dismiss = document.createElement('button');
        dismiss.type = 'button';
        dismiss.textContent = '✕';
        dismiss.setAttribute('aria-label', `Hide ${candidate.title}`);
        dismiss.className = 'absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-950/70 text-xs text-white/80 hover:bg-rose-600';
        dismiss.addEventListener('click', event => {
            event.stopPropagation();
            dismissRecommendation(candidate.id, candidate.title, candidate.mediaType, candidate.year);
        });
        posterFrame.appendChild(dismiss);
        card.appendChild(posterFrame);

        const body = document.createElement('div');
        body.className = 'py-2 md:px-2';
        const title = document.createElement('h3');
        title.textContent = candidate.title;
        title.title = candidate.title;
        title.className = 'truncate text-xs font-bold text-slate-900 dark:text-slate-100';
        const type = candidate.mediaType === 'tv' ? 'TV' : 'Movie';
        const metadata = document.createElement('p');
        metadata.textContent = `${candidate.year} • ${type} • ⭐ ${candidate.rating}`;
        metadata.className = 'mt-1 truncate text-[10px] text-slate-500 dark:text-slate-400';
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-sky-500 text-lg font-bold text-white shadow-lg hover:bg-sky-600 disabled:opacity-80';
        const saved = isAlreadyInWatchlist(candidate);
        add.textContent = saved ? '✓' : '+';
        add.setAttribute('aria-label', saved ? 'Already saved' : `Add ${candidate.title} to watchlist`);
        add.disabled = saved;
        add.addEventListener('click', async event => {
            event.stopPropagation();
            try {
                const didSave = await saveCandidateToWatchlist(candidate, add);
                add.textContent = '✓';
                add.setAttribute('aria-label', 'Saved');
                add.disabled = true;
                if (didSave) showToast(`Added ${candidate.title}.`);
            } catch (error) {
                showToast(`Could not add title: ${error.message}`, 'error');
            }
        });
        posterFrame.appendChild(add);
        body.append(title, metadata);
        card.appendChild(body);
        shelf.appendChild(card);
    });
    if (loadMoreButton) loadMoreButton.classList.remove('hidden');
}

// Tonight keeps network work out of the first render and ranks local titles immediately.
const TONIGHT_CACHE_TTL = 24 * 60 * 60 * 1000;
const TONIGHT_FAMILY_EXCLUDED_GENRES = [27, 80, 53, 10752, 10768];
const TONIGHT_BINGE_TV_GENRES = [18, 9648, 80, 10765, 10759];
let tonightTimeSlot = 'all';
let tonightFamilySafe = false;
let tonightMyOtts = null;
const TONIGHT_HERO_TRUST_WEIGHTS = { circle: 1, watchlist: 0.8, fresh: 0.5 };
let tonightHeroDeck = [];
let tonightHeroDeckSignature = '';
let tonightHeroListId = null;
const tonightHeroSeen = new Set();
const tonightHeroSeenSources = new Set();
let tonightHomeCache = null;
const tonightSavedAvailability = new Map();
const tonightRowSignatures = new Map();
let tonightHeroSignature = '';

function getTonightGreeting(now = new Date()) {
    const minutes = now.getHours() * 60 + now.getMinutes();
    if ((minutes >= 720 && minutes < 870) || (minutes >= 1170 && minutes < 1290)) return '🍽️ Quick Mealtime Picks';
    return minutes >= 1290 ? "🌙 Tonight's Picks" : '🍿 What to Watch';
}

function initTonightHome() {
    const chips = document.getElementById('tonightSituations');
    chips.addEventListener('click', event => {
        const chip = event.target.closest('button');
        if (!chip) return;
        if (chip.id === 'tonightMyOttsToggle') tonightMyOtts = !useTonightMyOtts();
        else if (chip.id === 'tonightFamilyToggle') tonightFamilySafe = !tonightFamilySafe;
        else if (chip.dataset.timeSlot) tonightTimeSlot = chip.dataset.timeSlot;
        else return;
        resetTonightHeroDeck();
        updateTonightHome();
    });
    document.getElementById('tonightRefreshBtn').addEventListener('click', () => updateTonightHome(true));
}

function resetTonightHome() {
    tonightTimeSlot = 'all';
    tonightFamilySafe = false;
    tonightMyOtts = null;
    resetTonightHeroDeck();
    tonightHomeCache = null;
    tonightSavedAvailability.clear();
    tonightRowSignatures.clear();
    tonightHeroSignature = '';
    ['tonightHero', 'tonightReadyRow', 'tonightCircleRow', 'tonightFreshRow'].forEach(id => document.getElementById(id).replaceChildren());
}

function useTonightMyOtts() {
    return getUserSubscriptions().length > 0 && (tonightMyOtts ?? true);
}

function getTonightTitleKey(item) {
    const id = item.id || item.tmdbId || item.title?.trim().toLocaleLowerCase();
    return `${item.mediaType || item.type}:${id || item.docId}:${item.id || item.tmdbId ? '' : item.year || ''}`;
}

function scoreTonightSituation(item, timeSlot, isFamilySafe) {
    const type = item.mediaType || item.type;
    const genreIds = (item.genreIds || []).map(Number);
    const hasGenre = ids => ids.some(id => genreIds.includes(id) || item.genre === TMDB_GENRES[id]);
    if (isFamilySafe && hasGenre(TONIGHT_FAMILY_EXCLUDED_GENRES)) return 0;

    const runtime = Number(item.runtime);
    const hasRuntime = Number.isFinite(runtime) && runtime > 0;
    if (timeSlot === 'quick') {
        if (type !== 'tv') return 0;
        const isLight = hasGenre([35, 16, 10751, 10762, 10767]);
        return 1 + Number(isLight) * 2 + Number(hasRuntime && runtime <= 35);
    }
    if (timeSlot === 'movie') {
        if (type !== 'movie' || (hasRuntime && runtime > 145)) return 0;
        return hasRuntime && runtime >= 85 ? 2 : 1;
    }
    if (timeSlot === 'binge') {
        if (type === 'movie') return hasRuntime && runtime < 135 ? 0 : (hasRuntime ? 2 : 1);
        const isBingeSeries = hasGenre(TONIGHT_BINGE_TV_GENRES) ||
            ['Thriller', 'Sci-Fi', 'Action'].includes(item.genre);
        return type === 'tv' && isBingeSeries ? 2 : 0;
    }
    return 1;
}

function filterTonightCandidates(candidates, timeSlot, isFamilySafe) {
    return candidates
        .map(item => ({ item, score: scoreTonightSituation(item, timeSlot, isFamilySafe) }))
        .filter(entry => entry.score > 0)
        .sort((a, b) => b.score - a.score || (b.item.popularity || 0) - (a.item.popularity || 0))
        .map(entry => entry.item);
}

function getTonightCache() {
    const key = `watchlist_tonight_cache_${currentUser.uid}_${getActiveRegion()}`;
    if (tonightHomeCache?.key !== key) {
        let data;
        try { data = JSON.parse(localStorage.getItem(key)); } catch (error) { /* Storage may be unavailable. */ }
        tonightHomeCache = {
            key,
            data: { situations: data?.situations || {}, taste: data?.taste, ai: data?.ai },
            pending: new Set(),
            failed: new Set(),
            attemptedFallbacks: new Set()
        };
        resetTonightHeroDeck();
    }
    return tonightHomeCache;
}

function getTonightCachePicks(entry) {
    return entry && Date.now() - entry.time < TONIGHT_CACHE_TTL ? entry.picks || [] : [];
}

function getTonightSituationKey() {
    const myOtts = useTonightMyOtts();
    return JSON.stringify([tonightTimeSlot, tonightFamilySafe, myOtts, myOtts ? getUserSubscriptions().slice().sort() : []]);
}

function getTonightPreferenceKey() {
    return JSON.stringify([
        userProfile.genres, userProfile.languages, getUserSubscriptions(),
        userProfile.tasteSeedMovies.map(getTonightTitleKey)
    ]);
}

function getTonightStreamingOptions(item) {
    return {
        ...item,
        platforms: Array.isArray(item.platforms) ? item.platforms
            : item.platform && !/^Not Streaming|^(?:🆓 )?Free:/.test(item.platform) ? [item.platform] : [],
        freePlatforms: Array.isArray(item.freePlatforms) ? item.freePlatforms
            : /^(?:🆓 )?Free:/.test(item.platform || '') ? [item.platform] : []
    };
}

function getTonightReadyPicks() {
    const region = getActiveRegion();
    const myOtts = useTonightMyOtts();
    const subscriptions = getUserSubscriptions();
    return currentWatchlistItems.filter(item => !isItemWatchedForCurrentUser(item) && !isTasteSeedMovie(item)).flatMap(item => {
        const key = getTonightTitleKey(item);
        const availability = tonightSavedAvailability.get(`${region}:${key}`);
        const local = { ...item, ...availability };
        const score = scoreTonightSituation(local, tonightTimeSlot, tonightFamilySafe);
        if (!score) return [];
        const inRegion = getItemPlatformRegion(local) === region;
        const streamable = inRegion && isCandidateStreamableForUser(getTonightStreamingOptions(local), subscriptions);
        if (myOtts && !streamable) return [];
        const caption = inRegion && local.platform && !local.platform.startsWith('Not Streaming') ? local.platform : '';
        return [{ item: local, score: score * 2 + Number(streamable), saved: true, caption }];
    }).sort((a, b) => b.score - a.score || (Number(b.item.rating) || 0) - (Number(a.item.rating) || 0));
}

function getTonightFreshPicks(cache) {
    const trend = getTonightCachePicks(cache.data.situations[getTonightSituationKey()]);
    const taste = getTonightCachePicks(cache.data.taste);
    const ai = getTonightCachePicks(cache.data.ai);
    const hasTaste = currentWatchlistItems.length > 0 || userProfile.tasteSeedMovies.length > 0 ||
        userProfile.genres.length > 0 || userProfile.languages.length > 0;
    const picks = [];
    const seen = new Set();
    const dismissed = new Set(userProfile.dismissedIds);
    const region = getActiveRegion();
    const subscriptions = useTonightMyOtts() ? getUserSubscriptions() : [];
    const lists = hasTaste ? [trend, ai, taste] : [trend];
    const ranked = lists.map(items => filterTonightCandidates(items, tonightTimeSlot, tonightFamilySafe)
        .filter(item => item.platformRegion === region && isCandidateStreamableForUser(item, subscriptions)));
    for (let index = 0; index < Math.max(...ranked.map(items => items.length)); index += 1) {
        for (const items of ranked) {
            const item = items[index];
            if (!item || dismissed.has(String(item.id)) || isRecommendationInWatchlist(item)) continue;
            const key = getTonightTitleKey(item);
            if (seen.has(key)) continue;
            seen.add(key);
            picks.push({ item });
        }
    }
    picks.sort((a, b) => scoreTonightSituation(b.item, tonightTimeSlot, tonightFamilySafe) -
        scoreTonightSituation(a.item, tonightTimeSlot, tonightFamilySafe));
    return picks.slice(0, 6);
}

function createTonightPoster(item, className, open) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `block aspect-[2/3] overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-800 ${className}`;
    button.setAttribute('aria-label', `Preview ${item.title || 'title'}`);
    button.addEventListener('click', open);
    if (item.poster) {
        const image = document.createElement('img');
        image.className = 'h-full w-full object-cover';
        image.loading = 'lazy';
        image.decoding = 'async';
        image.alt = '';
        image.src = item.poster;
        button.appendChild(image);
    } else {
        button.textContent = '🎬';
    }
    return button;
}

function renderTonightRow(id, entries) {
    const row = document.getElementById(`tonight${id}Row`);
    row.tonightEntries = entries;
    const section = document.getElementById(`tonight${id}Section`);
    section?.classList.toggle('hidden', !entries.length);
    const signature = JSON.stringify(entries.map(({ item, caption }) => [item.docId, item.id, item.poster, item.title, caption]));
    if (tonightRowSignatures.get(id) === signature) return;
    tonightRowSignatures.set(id, signature);
    row.replaceChildren(...entries.map(({ item, caption }) => {
        const card = document.createElement('article');
        card.className = 'w-28 shrink-0 md:w-36';
        const poster = createTonightPoster(item, 'w-full', () => {
            const entry = row.tonightEntries.find(entry => entry.item === item ||
                (entry.item.docId === item.docId && getTonightTitleKey(entry.item) === getTonightTitleKey(item)));
            if (entry) openDetailPreview(entry.item, entry.saved === true,
                entry.list || getActiveSharedList(), entry.fromUid ? entry.review : null);
        });
        card.innerHTML = `<p class="mt-1 truncate text-sm font-semibold">${escapeHtml(item.title || 'Untitled')}</p>${
            caption ? `<p class="text-xs text-slate-500 dark:text-slate-400">${escapeHtml(caption)}</p>` : ''
        }`;
        card.prepend(poster);
        return card;
    }));
}

function getHeroTitleKeys(item) {
    const type = item.mediaType || item.type || '';
    const title = String(item.title || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
    const keys = [getTonightTitleKey(item)];
    if (title) keys.push(`title:${type}:${title}:${item.year || 'N/A'}`);
    return keys;
}

// Rank each source before drawing from the deck.
function scoreHeroCandidates(candidates, source) {
    const subscriptions = getUserSubscriptions();
    const languages = new Set(userProfile.languages.map(language => LANGUAGE_NAMES[language] || language));
    const genres = new Set(userProfile.genres);
    const rank = ({ item }) => {
        if (source === 'watchlist') {
            const added = item.addedAt;
            const recency = Number(added?.toMillis?.() ?? added) || 0;
            return recency + Math.random() * 3600000;
        }
        const type = item.mediaType || item.type;
        const language = LANGUAGE_NAMES[item.language] || item.language;
        const genreMatch = genres.has(item.genre) || (item.genreIds || []).some(id =>
            genres.has(TMDB_GENRES[id]) || userProfile.genres.some(genre => TRENDING_GENRE_IDS[genre]?.[type] === Number(id)));
        return Number(languages.has(language)) + Number(genreMatch) + Number(Number(item.rating) >= 7) + Math.random() * 0.15;
    };

    return candidates.map(pick => ({
        pick: { ...pick, item: { ...pick.item, heroSourceKey: source } },
        onOtts: source === 'watchlist' && itemIsOnSubscribedOTT(getTonightStreamingOptions(pick.item), subscriptions),
        score: source === 'circle' ? 0 : rank(pick)
    })).sort((a, b) => source === 'circle'
        ? compareTonightCircleReviews(a.pick.review, b.pick.review)
        : Number(b.onOtts) - Number(a.onOtts) || b.score - a.score
    ).map(entry => entry.pick);
}

function buildTonightHeroPool(circleItems, readyItems, freshItems, { previousSource = '', reserveCircle = true, preferFresh = false } = {}) {
    const assigned = new Set();
    const sources = {
        circle: circleItems.filter(pick => isFourPlusStarPick(pick.review?.stars)),
        watchlist: readyItems,
        fresh: freshItems
    };
    const buckets = Object.fromEntries(Object.entries(sources).map(([source, candidates]) => [
        source, scoreHeroCandidates(candidates, source).filter(({ item }) => {
            const keys = getHeroTitleKeys(item);
            if (keys.some(key => assigned.has(key))) return false;
            keys.forEach(key => assigned.add(key));
            return true;
        })
    ]));
    const smallWatchlist = buckets.watchlist.length <= 3;
    const hasFresh = buckets.fresh.length > 0;
    const deck = [];
    // Reserve an early Circle slot, then draw by source weight without replacing any title.
    const circleSlot = reserveCircle && buckets.circle.length
        ? Number(!previousSource && (buckets.watchlist.length || buckets.fresh.length) && Math.random() >= 0.5)
        : -1;
    let trustedSourceExhausted = preferFresh;
    let lastSource = previousSource;
    while (true) {
        let selected;
        if (deck.length === circleSlot) {
            selected = 'circle';
        } else if (trustedSourceExhausted && hasFresh) {
            if (!buckets.fresh.length) break;
            selected = 'fresh';
        } else {
            const available = Object.keys(buckets).filter(source => buckets[source].length &&
                !(source === 'circle' && deck.length < circleSlot) &&
                !(source === 'watchlist' && smallWatchlist && lastSource === 'watchlist'));
            if (!available.length) break;
            const totalWeight = available.reduce((total, source) => total + TONIGHT_HERO_TRUST_WEIGHTS[source], 0);
            let draw = Math.random() * totalWeight;
            selected = available.find(source => (draw -= TONIGHT_HERO_TRUST_WEIGHTS[source]) < 0) || available[available.length - 1];
        }
        deck.push(buckets[selected].shift());
        lastSource = selected;
        if (selected !== 'fresh' && !buckets[selected].length) trustedSourceExhausted = true;
    }
    return deck;
}

function resetTonightHeroDeck() {
    tonightHeroDeck = [];
    tonightHeroDeckSignature = '';
    tonightHeroSeen.clear();
    tonightHeroSeenSources.clear();
}

function rememberTonightHero(pick) {
    getHeroTitleKeys(pick.item).forEach(key => tonightHeroSeen.add(key));
    tonightHeroSeenSources.add(pick.item.heroSourceKey);
}

function getTonightCircleHeroPicks(circle, ready) {
    const region = getActiveRegion();
    const subscriptions = getUserSubscriptions();
    const readyByTitle = new Map(ready.flatMap(pick => getHeroTitleKeys(pick.item).map(key => [key, pick])));
    return circle.flatMap(pick => {
        const saved = getHeroTitleKeys(pick.item).map(key => readyByTitle.get(key)).find(Boolean);
        const item = saved?.item || {
            ...pick.item,
            ...tonightSavedAvailability.get(`${region}:${getTonightTitleKey(pick.item)}`)
        };
        if (!scoreTonightSituation(item, tonightTimeSlot, tonightFamilySafe)) return [];
        if (useTonightMyOtts() && (getItemPlatformRegion(item) !== region ||
            !isCandidateStreamableForUser(getTonightStreamingOptions(item), subscriptions))) return [];
        return [{ ...pick, item, saved: Boolean(saved || pick.saved), list: saved ? getActiveSharedList() : pick.list }];
    });
}

// Keep the current card and skip previously shown titles when new candidates arrive.
function getTonightHeroDeck(circle, ready, fresh) {
    if (tonightHeroListId !== activeListId) {
        resetTonightHeroDeck();
        tonightHeroListId = activeListId;
    }
    const sources = { circle, watchlist: ready, fresh };
    const candidates = Object.values(sources).map(bucket => bucket.map(({ item, review, list, saved }) => [
        getTonightTitleKey(item), item.docId, item.title, item.poster, item.year, item.rating, item.language, item.genre,
        item.genreIds, item.addedAt, item.platforms, item.platformRegion, review, list?.id, list?.name, saved
    ]));
    const signature = JSON.stringify([getTonightSituationKey(), getTonightPreferenceKey(), candidates]);
    if (signature === tonightHeroDeckSignature) return tonightHeroDeck;
    tonightHeroDeckSignature = signature;

    const previous = tonightHeroDeck[0];
    const previousKeys = previous ? getHeroTitleKeys(previous.item) : [];
    const previousSource = previous?.item.heroSourceKey;
    const current = sources[previousSource]?.find(({ item }) => getHeroTitleKeys(item).some(key => previousKeys.includes(key)));
    if (previous && !current) rememberTonightHero(previous);
    const skip = item => getHeroTitleKeys(item).some(key => tonightHeroSeen.has(key) || (current && previousKeys.includes(key)));
    const remaining = Object.fromEntries(Object.entries(sources).map(([source, bucket]) => [
        source, bucket.filter(({ item }) => !skip(item))
    ]));
    const wasShown = source => previousSource === source || tonightHeroSeenSources.has(source);
    const preferFresh = ['circle', 'watchlist'].some(source => wasShown(source) && !remaining[source].length);
    const next = buildTonightHeroPool(remaining.circle, remaining.watchlist, remaining.fresh, {
        previousSource: previousSource || '',
        reserveCircle: !wasShown('circle'),
        preferFresh
    });
    tonightHeroDeck = current ? [{ ...current, item: { ...current.item, heroSourceKey: previousSource } }, ...next] : next;
    return tonightHeroDeck;
}

// Move past a watched title without resetting the other picks.
function advanceTonightAfterWatched(item) {
    if (tonightHeroListId !== activeListId) return;
    const keys = getHeroTitleKeys(item);
    keys.forEach(key => tonightHeroSeen.add(key));
    tonightHeroDeck = tonightHeroDeck.filter(pick => {
        if (!getHeroTitleKeys(pick.item).some(key => keys.includes(key))) return true;
        if (pick === tonightHeroDeck[0]) rememberTonightHero(pick);
        return false;
    });
    updateTonightHome();
}

function renderTonightHero(picks, loading) {
    const hero = document.getElementById('tonightHero');
    const pick = picks[0];
    const item = pick?.item;
    const signature = JSON.stringify([activeListId, item, pick?.caption, pick?.saved, picks.length > 1, loading && !item]);
    hero.tonightPick = pick;
    if (tonightHeroSignature === signature) return;
    tonightHeroSignature = signature;
    if (!item) {
        hero.textContent = loading ? 'Finding something to watch…' : 'No picks match these filters.';
        return;
    }

    const poster = createTonightPoster(item, 'w-24 shrink-0 self-start sm:w-36', () => {
        const current = hero.tonightPick;
        if (current) openDetailPreview({ ...current.item, tonightPick: true }, current.saved === true,
            current.list || getActiveSharedList(), current.fromUid ? current.review : null);
    });
    hero.innerHTML = `<div class="flex gap-4">
        <div class="min-w-0 flex-1 self-center">
            <h3 class="break-words text-xl font-bold sm:text-2xl">${escapeHtml(item.title || 'Untitled')}</h3>
            <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">${escapeHtml([
                item.year, item.mediaType === 'tv' || item.type === 'tv' ? 'TV Show' : 'Movie', item.rating && item.rating !== 'N/A' ? `⭐ ${item.rating}` : ''
            ].filter(Boolean).join(' · '))}</p>
            ${item.heroSourceKey === 'circle' && pick.caption ? `<p class="mt-1 text-xs font-semibold text-sky-700 dark:text-sky-300">${escapeHtml(pick.caption)}</p>` : ''}
            <p class="mt-2 line-clamp-3 text-sm text-slate-700 dark:text-slate-300">${escapeHtml(item.overview || '')}</p>
        </div>
    </div>
    <div class="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
        <a target="_blank" rel="noopener noreferrer" class="inline-flex min-h-11 items-center rounded-lg border border-sky-300 px-3 dark:border-sky-800">▶ Trailer</a>
        <button type="button" class="min-h-11 rounded-lg border border-sky-600 px-3 text-sky-700 dark:text-sky-300 disabled:opacity-50">✓ Watched</button>
        <button type="button" class="${pick.saved ? 'hidden ' : ''}min-h-11 rounded-lg bg-sky-700 px-3 text-white disabled:opacity-50">+ Add</button>
        <button type="button" class="min-h-11 rounded-lg px-2 disabled:opacity-50" ${picks.length < 2 ? 'disabled' : ''}>🎲 Next Pick</button>
    </div>`;
    hero.firstElementChild.prepend(poster);
    const trailer = hero.querySelector('a');
    trailer.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${item.title || ''} trailer`)}`;
    trailer.addEventListener('click', () => trackEvent('hero_converted', { source: item.heroSourceKey, action: 'trailer' }));
    const id = item.id || item.tmdbId;
    if (id) fetchTMDBTrailerUrl(item.mediaType || item.type, id).then(url => { if (url) trailer.href = url; });

    const [watched, add, next] = hero.lastElementChild.querySelectorAll('button');
    watched.addEventListener('click', () => {
        trackEvent('hero_converted', { source: item.heroSourceKey, action: 'watched' });
        const currentPick = hero.tonightPick;
        if (currentPick) markTonightTitleWatched(currentPick.item);
    });
    add.addEventListener('click', async () => {
        trackEvent('hero_converted', { source: item.heroSourceKey, action: 'add' });
        add.disabled = true;
        try {
            const added = await saveCandidateToWatchlist(item);
            showToast(added ? 'Added to your watchlist.' : 'This title is already saved.', added ? 'success' : 'info');
        } catch (error) {
            showToast(`Could not update title: ${error.message}`, 'error');
        } finally {
            add.disabled = false;
        }
    });
    next.addEventListener('click', () => {
        rememberTonightHero(pick);
        tonightHeroDeck.shift();
        renderTonightHome();
    });
}

function renderTonightHome(forceRefresh = false) {
    if (!currentUser || currentViewName !== 'tonight' || userProfileUid !== currentUser.uid) return;
    const cache = getTonightCache();
    document.getElementById('tonightGreeting').textContent = getTonightGreeting();
    document.querySelectorAll('#tonightSituations [data-time-slot]').forEach(chip => {
        chip.setAttribute('aria-pressed', String(chip.dataset.timeSlot === tonightTimeSlot));
    });
    document.getElementById('tonightFamilyToggle').setAttribute('aria-pressed', String(tonightFamilySafe));
    const ottToggle = document.getElementById('tonightMyOttsToggle');
    ottToggle.setAttribute('aria-pressed', String(useTonightMyOtts()));
    ottToggle.disabled = !getUserSubscriptions().length;
    ottToggle.title = ottToggle.disabled ? 'Set your subscriptions in Profile & Preferences' : 'Filter by your subscriptions and free streaming';

    const ready = getTonightReadyPicks();
    const fresh = getTonightFreshPicks(cache);
    loadTonightSituationPicks(cache, fresh.length, forceRefresh);
    const circle = getTonightCirclePicks().map(({ item, list, review, candidate, fromUid }) => {
        const saved = list?.id === activeListId;
        const name = review.name || 'Friend';
        const stars = formatReviewStars(review.stars);
        return {
            item: saved ? item : candidate,
            saved,
            list,
            review,
            fromUid,
            caption: list ? `${name} • ${stars} in ${list.name || 'Shared list'}` : `${name} • ${stars || 'Shared with you'}`
        };
    });
    const shelves = { Ready: ready.slice(0, 20), Circle: circle, Fresh: fresh };
    Object.entries(shelves).forEach(([id, entries]) => renderTonightRow(id, entries));
    const preferenceKey = getTonightPreferenceKey();
    const loading = [`situation:${getTonightSituationKey()}`, `taste:${preferenceKey}`, `ai:${preferenceKey}`]
        .some(key => cache.pending.has(key));
    loadTonightSavedAvailability(circle.filter(pick => pick.fromUid).map(pick => pick.item));
    const circleHero = getTonightCircleHeroPicks(circle, ready);
    const deck = getTonightHeroDeck(circleHero, ready, fresh);
    renderTonightHero(deck, loading);
    document.getElementById('tonightRefreshBtn').disabled = loading;
    document.getElementById('tonightFreshStatus').textContent = fresh.length ? '' : loading
        ? 'Finding fresh picks…' : 'No fresh streaming picks match these filters.';
}

async function fetchTonightTitles(path, params, mediaType) {
    const response = await fetch(buildTMDBUrl(path, params));
    if (!response.ok) throw new Error(`TMDB Tonight returned ${response.status}.`);
    const data = await response.json();
    return (data.results || []).map(result => mapTrendingResult(result, mediaType));
}

async function enrichTonightPool(items, region, subscriptions = []) {
    const unique = [...new Map(items.filter(item => item.id && item.title && item.poster)
        .map(item => [getTonightTitleKey(item), item])).values()];
    const checked = await Promise.all(unique.map(async item => {
        const availability = await fetchCandidatePlatforms(item.mediaType, item.id, region);
        return { ...item, ...availability };
    }));
    if (checked.length && checked.every(item => !item.platformRegion)) throw new Error('Tonight streaming availability could not be loaded.');
    return checked.filter(item => isCandidateStreamableForUser(item, subscriptions));
}

// Search regional catalog pages until enough verified titles survive the active filters.
async function fetchTonightSituationFallback(timeSlot, isFamilySafe, { page = 1, isExcluded = () => false } = {}) {
    const region = getActiveRegion();
    const subscriptions = useTonightMyOtts() ? getUserSubscriptions() : [];
    const providerMap = subscriptions.length ? await fetchWatchProviderMap(region) : new Map();
    const providerIds = [...new Set(subscriptions.flatMap(name =>
        (providerMap.get(normalizePlatformName(name)) || '').split('|').filter(Boolean)
    ))].join('|');
    const broad = [{ monetization: 'flatrate|free|ads' }];
    const preferred = providerIds ? [
        { providers: providerIds, monetization: 'flatrate' },
        { monetization: 'free|ads' }
    ] : broad;
    const mediaTypes = timeSlot === 'movie' ? ['movie'] : timeSlot === 'quick' ? ['tv'] : ['movie', 'tv'];
    const rounds = [
        { page, options: preferred, preferLightSeries: timeSlot === 'quick' },
        { page: timeSlot === 'quick' ? page : page + 1, options: preferred },
        { page: providerIds ? page : page + 2, options: broad }
    ];
    const checked = new Set();
    const picks = [];
    let succeeded = false;
    let lastError;

    for (const round of rounds) {
        const results = await Promise.allSettled(mediaTypes.flatMap(type => round.options.map(async option => {
            const params = {
                watch_region: region,
                with_watch_monetization_types: option.monetization,
                sort_by: 'popularity.desc',
                page: String(round.page)
            };
            if (option.providers) params.with_watch_providers = option.providers;
            if (isFamilySafe) params.without_genres = TONIGHT_FAMILY_EXCLUDED_GENRES.join(',');
            if (round.preferLightSeries) params.with_genres = '35|16|10751|10762|10767';
            if (timeSlot === 'binge' && type === 'tv') params.with_genres = TONIGHT_BINGE_TV_GENRES.join('|');
            const titles = await fetchTonightTitles(`/discover/${type}`, params, type);
            return filterTonightCandidates(titles, timeSlot, isFamilySafe);
        })));
        const batch = new Map();
        for (const result of results) {
            if (result.status === 'rejected') {
                lastError = result.reason;
                continue;
            }
            const available = result.value.filter(item => {
                const key = getTonightTitleKey(item);
                return item.poster && !checked.has(key) && !batch.has(key) && !isExcluded(item);
            });
            for (const item of available.slice(0, Math.ceil(16 / results.length))) batch.set(getTonightTitleKey(item), item);
        }
        if (results.every(result => result.status === 'rejected')) continue;
        try {
            picks.push(...await enrichTonightPool([...batch.values()], region, subscriptions));
            batch.forEach((item, key) => checked.add(key));
            succeeded = true;
            if (picks.length >= 6) break;
        } catch (error) {
            lastError = error;
        }
    }
    if (!succeeded) throw lastError;
    return filterTonightCandidates(picks, timeSlot, isFamilySafe).slice(0, 12);
}

async function loadTonightTaste(region, seeds, preferences, isExcluded) {
    const requests = seeds.map(seed => fetchTonightTitles(`/${seed.mediaType}/${encodeURIComponent(seed.id)}/recommendations`, { page: '1' }, seed.mediaType));
    if (!requests.length) {
        for (const type of ['movie', 'tv']) {
            const params = { watch_region: region, with_watch_monetization_types: 'flatrate|free|ads', sort_by: 'popularity.desc', 'vote_count.gte': '5' };
            const genre = TRENDING_GENRE_IDS[preferences.genres[0]]?.[type];
            if (genre) params.with_genres = String(genre);
            if (preferences.languages[0]) params.with_original_language = preferences.languages[0];
            requests.push(fetchTonightTitles(`/discover/${type}`, params, type));
        }
    }
    const results = await Promise.allSettled(requests);
    if (results.every(result => result.status === 'rejected')) throw results[0].reason;
    return enrichTonightPool(results.flatMap(result => result.status === 'fulfilled' ? result.value.filter(item => !isExcluded(item)).slice(0, 8) : []), region);
}

function loadTonightCacheEntry(cache, key, read, write, request, force) {
    if (cache.pending.has(key) || (!force && (cache.failed.has(key) || (read() && Date.now() - read().time < TONIGHT_CACHE_TTL)))) return;
    cache.pending.add(key);
    cache.failed.delete(key);
    request().then(picks => {
        if (tonightHomeCache !== cache) return;
        write({ picks, time: Date.now() });
        try { localStorage.setItem(cache.key, JSON.stringify(cache.data)); } catch (error) { /* Keep the results in memory. */ }
    }).catch(error => {
        cache.failed.add(key);
        if (tonightHomeCache === cache) console.warn('Could not refresh Tonight picks.', error);
    }).finally(() => {
        cache.pending.delete(key);
        if (tonightHomeCache === cache) {
            renderTonightHome();
        }
    });
}

// Look up local streaming options for saved titles and friends' picks.
function loadTonightSavedAvailability(items = currentWatchlistItems) {
    if (currentViewName !== 'tonight' || !currentUser || !useTonightMyOtts()) return;
    const uid = currentUser.uid;
    const region = getActiveRegion();
    const titles = items.filter(item => item.tmdbId && !isItemWatchedForCurrentUser(item) &&
        scoreTonightSituation(item, tonightTimeSlot, tonightFamilySafe) &&
        getItemPlatformRegion(item) !== region && !tonightSavedAvailability.has(`${region}:${getTonightTitleKey(item)}`)
    ).slice(0, 12);
    for (const item of titles) {
        const key = `${region}:${getTonightTitleKey(item)}`;
        if (tonightSavedAvailability.has(key)) continue;
        tonightSavedAvailability.set(key, null);
        fetchCandidatePlatforms(item.mediaType || item.type, item.tmdbId, region).then(availability => {
            if (currentUser?.uid !== uid) return;
            tonightSavedAvailability.set(key, availability);
            renderTonightHome();
        });
    }
}

function loadTonightSituationPicks(cache, visibleCount, force) {
    const key = getTonightSituationKey();
    const requestKey = `situation:${key}`;
    const entry = cache.data.situations[key];
    const cachedPicks = getTonightCachePicks(entry);
    const hasCurrentEntry = entry && Date.now() - entry.time < TONIGHT_CACHE_TTL;
    if (visibleCount >= 4) cache.attemptedFallbacks.delete(key);
    const needsFallback = visibleCount < 4 && !cache.attemptedFallbacks.has(key);
    if (cache.pending.has(requestKey) || (!force && !needsFallback && (hasCurrentEntry || cache.failed.has(requestKey)))) return;

    cache.attemptedFallbacks.add(key);
    const timeSlot = tonightTimeSlot;
    const isFamilySafe = tonightFamilySafe;
    const uid = currentUser.uid;
    const listId = activeListId;
    const library = currentWatchlistItems;
    const dismissed = new Set(userProfile.dismissedIds);
    const cachedKeys = new Set(cachedPicks.map(getTonightTitleKey));
    const isExcluded = item => {
        const activeLibrary = currentUser?.uid === uid && activeListId === listId ? currentWatchlistItems : library;
        return dismissed.has(String(item.id)) || isRecommendationInWatchlist(item, activeLibrary) ||
            (!force && cachedKeys.has(getTonightTitleKey(item)));
    };
    const page = hasCurrentEntry ? entry.page + 1 : 1;
    loadTonightCacheEntry(cache, requestKey, () => entry, result => {
        const keepCached = cachedPicks.length > 0 && (!force || result.picks.length < 4);
        const picks = keepCached ? [...result.picks, ...cachedPicks] : result.picks;
        const unique = new Map(picks.map(item => [getTonightTitleKey(item), item]));
        cache.data.situations[key] = {
            page,
            time: keepCached ? entry.time : result.time,
            picks: [...unique.values()].slice(0, 18)
        };
        for (const [oldKey, oldEntry] of Object.entries(cache.data.situations)) {
            if (Date.now() - oldEntry.time >= TONIGHT_CACHE_TTL) delete cache.data.situations[oldKey];
        }
    }, () => fetchTonightSituationFallback(timeSlot, isFamilySafe, { page, isExcluded }), true);
}

function updateTonightHome(force = false) {
    if (!currentUser || currentViewName !== 'tonight' || userProfileUid !== currentUser.uid) return;
    if (force) resetTonightHeroDeck();
    const cache = getTonightCache();
    const region = getActiveRegion();
    const library = currentWatchlistItems;
    const dismissed = new Set(userProfile.dismissedIds);
    const isExcluded = item => dismissed.has(String(item.id)) || isRecommendationInWatchlist(item, library);
    syncTonightListListeners();

    const preferences = { genres: userProfile.genres, languages: userProfile.languages };
    const recent = currentWatchlistItems.slice().sort((a, b) => Number(b.watchedAt || b.addedAt || 0) - Number(a.watchedAt || a.addedAt || 0));
    const librarySeeds = recent.filter(item => item.tmdbId).map(item => ({
        id: item.tmdbId, mediaType: item.type, watched: isItemWatchedForCurrentUser(item)
    }));
    const seeds = [...librarySeeds.filter(seed => seed.watched), ...userProfile.tasteSeedMovies, ...librarySeeds]
        .filter(seed => seed.mediaType === 'movie' || seed.mediaType === 'tv');
    const uniqueSeeds = [...new Map(seeds.map(seed => [getTonightTitleKey(seed), seed])).values()].slice(0, 2);
    if (currentWatchlistItems.length || uniqueSeeds.length || preferences.genres.length || preferences.languages.length) {
        const preferenceKey = getTonightPreferenceKey();
        const loadPersonalized = (layer, request) => {
            loadTonightCacheEntry(cache, `${layer}:${preferenceKey}`, () =>
                cache.data[layer]?.preferenceKey === preferenceKey ? cache.data[layer] : null, entry => {
                if (getTonightPreferenceKey() === preferenceKey) cache.data[layer] = { ...entry, preferenceKey };
            }, request, force);
        };
        loadPersonalized('taste', () => loadTonightTaste(region, uniqueSeeds, preferences, isExcluded));
        loadPersonalized('ai', async () => {
            const picks = await requestTasteRecommendations(buildCompressedTastePayload(library));
            return enrichTonightPool(picks.filter(item => !isExcluded(item)), region);
        });
    }
    loadTonightSavedAvailability();
    renderTonightHome(force);
}
