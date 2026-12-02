// Shared app state, theme and view controls, and page startup.

if (!window.APP_CONFIG) {
    console.error('Application configuration is missing. Make sure config.js loads before app.js.');
}

let unsubscribeWatchlist = null;
let activeListId = 'personal';
let userSharedLists = [];
let unsubscribeSharedLists = null;
let isCreatingList = false;
let currentWatchlistItems = [];
let currentUser = null;
let userProfile = { subscriptions: [], languages: [], genres: [], dismissedIds: [], dismissedTitles: [], dismissedItems: [], hasCompletedTour: false, hasCompletedTasteOnboarding: false, tasteSeedMovies: [] };
let userProfileUid = null;
let userProfileLoadPromise = Promise.resolve();
const selectedDocIds = new Set();
let activeTourStep = -1;
let tourOpenedBulkPanel = false;
let tourOpenedFilterDrawer = false;
let tourTarget = null;
let tourOriginalStyles = null;
let tourStartingView = null;
let currentViewName = 'tonight';
let candidateSearchDebounce = null;
let candidateSearchToken = 0;
let activePreviewItem = null;
let pendingSharedListActionId = null;
let onlyWatchableNow = false;
let pendingWatchableActivation = false;
let trendingLoadToken = 0;
let trendingPage = 1;
let displayedTrendingIds = new Set();
let discoverMode = 'trending';
let tasteSelectedLanguages = new Set();
let tasteSelectedGenres = new Set();
let tasteSelectedSeeds = new Map();
let tasteSearchTimer = null;
let tasteSearchToken = 0;
let tastePopularItems = [];
let tasteSteps = [];
let tasteStepIndex = 0;
let tastePage = 1;
let tastePairItems = [];
let tastePairSeen = new Set();
const trendingCache = new Map();
let indiaWatchProviderMapPromise = null;
const OTT_SERVICES = ['Netflix', 'Prime Video', 'Disney+ Hotstar', 'JioCinema', 'Zee5', 'SonyLIV'];
const TRENDING_GENRE_IDS = {
    Action: { movie: 28, tv: 10759 },
    Comedy: { movie: 35, tv: 35 },
    Drama: { movie: 18, tv: 18 },
    Crime: { movie: 80, tv: 80 },
    Thriller: { movie: 53, tv: 9648 },
    Romance: { movie: 10749, tv: 10749 },
    'Sci-Fi': { movie: 878, tv: 10765 },
    Horror: { movie: 27, tv: 9648 },
    Animation: { movie: 16, tv: 16 },
    Documentary: { movie: 99, tv: 99 }
};

function initTheme() {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'light') {
        document.documentElement.classList.remove('dark');
    } else {
        document.documentElement.classList.add('dark');
    }
}

function toggleTheme() {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
}

function switchView(viewName) {
    if (!['tonight', 'library', 'add'].includes(viewName)) return;
    currentViewName = viewName;
    document.getElementById('tonightView')?.classList.toggle('hidden', viewName !== 'tonight');
    document.getElementById('libraryView')?.classList.toggle('hidden', viewName !== 'library');
    document.getElementById('addView')?.classList.toggle('hidden', viewName !== 'add');

    const desktopActiveClasses = ['bg-sky-500', 'text-white', 'border-sky-500'];
    const desktopInactiveClasses = ['bg-white', 'dark:bg-slate-900', 'text-slate-700', 'dark:text-slate-200', 'border-slate-300', 'dark:border-slate-800', 'hover:border-sky-400'];
    const mobileActiveClasses = ['bg-sky-500/15', 'text-sky-400'];
    const mobileInactiveClasses = ['text-slate-700', 'dark:text-slate-200'];
    [
        ['navTonightBtn', 'tonight', desktopActiveClasses, desktopInactiveClasses],
        ['mobileNavTonightBtn', 'tonight', mobileActiveClasses, mobileInactiveClasses],
        ['navLibraryBtn', 'library', desktopActiveClasses, desktopInactiveClasses],
        ['navAddBtn', 'add', desktopActiveClasses, desktopInactiveClasses],
        ['mobileNavLibraryBtn', 'library', mobileActiveClasses, mobileInactiveClasses],
        ['mobileNavAddBtn', 'add', mobileActiveClasses, mobileInactiveClasses]
    ].forEach(([buttonId, buttonView, activeClasses, inactiveClasses]) => {
        const button = document.getElementById(buttonId);
        if (!button) return;
        button.classList.remove(...activeClasses, ...inactiveClasses);
        button.classList.add(...(buttonView === viewName ? activeClasses : inactiveClasses));
        button.setAttribute('aria-current', buttonView === viewName ? 'page' : 'false');
    });

    const nextHash = `#${viewName}`;
    if (window.location.hash !== nextHash) window.location.hash = nextHash;
    if (viewName === 'tonight') updateTonightHome();
    if (viewName === 'add' && document.getElementById('trendingPanel')?.open) {
        if (discoverMode === 'ai') loadAIPicksRecommendations();
        else resetTrendingDiscover();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initModalScrollLock();
    document.getElementById('accountMenuBtn')?.addEventListener('click', () => toggleAccountMenu());
    document.getElementById('pickTonightBtn')?.addEventListener('click', openPickTonightModal);
    document.getElementById('rerollTonightBtn')?.addEventListener('click', rerollTonightPicks);
    document.getElementById('closePickTonightBtn')?.addEventListener('click', () => hideModal('pickTonightModal'));
    document.getElementById('closePickTonightBackdrop')?.addEventListener('click', () => hideModal('pickTonightModal'));
    document.getElementById('detailPreviewShareBtn')?.addEventListener('click', shareActivePreview);

    const googleBtn = document.getElementById('googleSignInBtn');
    if (googleBtn) googleBtn.addEventListener('click', loginWithGoogle);

    const signOutBtn = document.getElementById('signOutBtn');
    if (signOutBtn) signOutBtn.addEventListener('click', () => { toggleAccountMenu(false); logoutUser(); });

    const startTourBtn = document.getElementById('startTourBtn');
    if (startTourBtn) startTourBtn.addEventListener('click', () => { toggleAccountMenu(false); startWatchlistTour(); });
    const tourNextBtn = document.getElementById('tourNextBtn');
    if (tourNextBtn) tourNextBtn.addEventListener('click', advanceWatchlistTour);
    const tourSkipBtn = document.getElementById('tourSkipBtn');
    if (tourSkipBtn) tourSkipBtn.addEventListener('click', () => endWatchlistTour(true, true));
    document.getElementById('candidateSearchBtn')?.addEventListener('click', searchCandidateInput);
    document.getElementById('clearCandidateSearchBtn')?.addEventListener('click', clearCandidateSearch);
    document.getElementById('candidateSearchInput')?.addEventListener('input', event => {
        if (!event.target.value.trim()) {
            candidateSearchToken += 1;
            clearTimeout(candidateSearchDebounce);
            document.getElementById('candidateResults').replaceChildren();
            document.getElementById('candidateSearchSpinner')?.classList.add('hidden');
            document.getElementById('candidateSearchBtn')?.removeAttribute('disabled');
            document.getElementById('clearCandidateSearchBtn')?.classList.add('hidden');
            return;
        }
        document.getElementById('clearCandidateSearchBtn')?.classList.remove('hidden');
        candidateSearchToken += 1;
        clearTimeout(candidateSearchDebounce);
        document.getElementById('candidateSearchSpinner')?.classList.add('hidden');
        document.getElementById('candidateSearchBtn')?.removeAttribute('disabled');
        candidateSearchDebounce = window.setTimeout(searchCandidateInput, 450);
    });
    document.getElementById('clearLibrarySearchBtn')?.addEventListener('click', clearLibrarySearch);
    document.getElementById('candidateSearchInput')?.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            clearTimeout(candidateSearchDebounce);
            searchCandidateInput();
        }
    });
    document.getElementById('openBulkUploadBtn')?.addEventListener('click', event => { event.preventDefault(); openBulkUploadModal(); });
    ['closeBulkUploadBtn', 'closeBulkUploadBackdrop'].forEach(id => document.getElementById(id)?.addEventListener('click', closeBulkUploadModal));
    document.getElementById('openTrendingFiltersBtn')?.addEventListener('click', () => showModal('discoverFilterSheet'));
    document.getElementById('aiPicksChip')?.addEventListener('click', () => {
        discoverMode = 'ai';
        updateDiscoverFilterUI();
    });
    document.getElementById('askAiBtn')?.addEventListener('click', () => { trackEvent('ai_picks_requested'); loadAIPicksRecommendations(false); });
    document.getElementById('refreshAiPicksBtn')?.addEventListener('click', () => { trackEvent('ai_picks_requested'); loadAIPicksRecommendations(true); });
    ['closeTrendingFiltersBtn', 'closeTrendingFiltersBackdrop'].forEach(id => document.getElementById(id)?.addEventListener('click', () => hideModal('discoverFilterSheet')));
    document.getElementById('doneTrendingFiltersBtn')?.addEventListener('click', () => {
        hideModal('discoverFilterSheet');
        if (discoverMode !== 'custom') handleCustomDiscoverFilterChange();
    });
    document.getElementById('clearDiscoverFiltersBtn')?.addEventListener('click', () => applyDiscoverPreset('fresh'));
    document.querySelectorAll('[data-quick-scope="library"]').forEach(button => button.addEventListener('click', () => toggleQuickFilterPill(button)));
    document.getElementById('openProfileBtn')?.addEventListener('click', () => { toggleAccountMenu(false); openProfileModal(); });
    document.getElementById('closeProfileBtn')?.addEventListener('click', closeProfileModal);
    document.getElementById('saveProfileBtn')?.addEventListener('click', saveUserProfile);
    document.getElementById('resetDismissedRecommendationsBtn')?.addEventListener('click', resetDismissedRecommendations);
    document.getElementById('resetTasteOnboardingBtn')?.addEventListener('click', resetTasteOnboarding);
    document.getElementById('hideSuggestionBtn')?.addEventListener('click', () => {
        if (activePreviewItem) dismissRecommendation(
            activePreviewItem.id || activePreviewItem.tmdbId,
            activePreviewItem.title,
            activePreviewItem.mediaType || activePreviewItem.type,
            activePreviewItem.year
        );
    });
    document.getElementById('openWhatsNewBtn')?.addEventListener('click', () => { toggleAccountMenu(false); openWhatsNewModal(); });
    ['closeWhatsNewBtn', 'doneWhatsNewBtn', 'closeWhatsNewBackdrop'].forEach(id => document.getElementById(id)?.addEventListener('click', () => hideModal('whatsNewModal')));
    updateWhatsNewDot();
    ['closeTasteOnboardingBtn', 'skipTasteOnboardingBtn'].forEach(id => document.getElementById(id)?.addEventListener('click', completeTasteOnboarding));
    document.getElementById('tasteSearchInput')?.addEventListener('input', event => {
        const query = event.target.value.trim();
        clearTimeout(tasteSearchTimer);
        const token = ++tasteSearchToken;
        document.getElementById('tasteLoadMoreBtn')?.classList.toggle('hidden', Boolean(query));
        if (!query) { renderTasteTitleGrid(tastePairItems); return; }
        tasteSearchTimer = window.setTimeout(async () => {
            try {
                const results = await searchTMDBCandidates(query);
                if (token === tasteSearchToken) renderTasteTitleGrid(results);
            } catch (error) {
                if (token === tasteSearchToken) document.getElementById('tasteSearchResults').textContent = 'Search is unavailable right now.';
            }
        }, 350);
    });
    document.getElementById('saveTasteProfileBtn')?.addEventListener('click', saveTasteOnboarding);
    document.getElementById('tasteNextBtn')?.addEventListener('click', nextTasteStep);
    document.getElementById('tasteBackBtn')?.addEventListener('click', previousTasteStep);
    document.getElementById('tasteSkipStepBtn')?.addEventListener('click', skipTasteStep);
    document.getElementById('tasteLoadMoreBtn')?.addEventListener('click', () => loadTastePairPage(true));
    document.getElementById('profileModal')?.addEventListener('click', event => {
        if (event.target.id === 'profileModal') closeProfileModal();
    });
    document.getElementById('openSharedListsBtn')?.addEventListener('click', () => openCircleModal('circleSharedListsTab'));
    document.getElementById('closeSharedListsBtn')?.addEventListener('click', closeSharedListsModal);
    document.getElementById('sharedListModal')?.addEventListener('click', event => {
        if (event.target.id === 'sharedListModal') closeSharedListsModal();
    });
    document.getElementById('sharedListModal')?.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeSharedListsModal();
    });
    document.getElementById('circleTabs')?.addEventListener('click', event => {
        const tab = event.target.closest('[data-circle-tab]');
        if (tab) selectCircleTab(tab);
    });
    document.getElementById('circleTabs')?.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        const tab = document.querySelector('[data-circle-tab][aria-selected="false"]');
        event.preventDefault();
        selectCircleTab(tab);
        tab.focus();
    });
    document.getElementById('friendSearchInput')?.addEventListener('input', scheduleFriendSearch);
    document.getElementById('cancelSharedListActionBtn')?.addEventListener('click', closeSharedListConfirmModal);
    document.getElementById('closeSharedListConfirmBtn')?.addEventListener('click', closeSharedListConfirmModal);
    document.getElementById('confirmSharedListActionBtn')?.addEventListener('click', confirmLeaveOrDeleteSharedList);
    document.getElementById('activeListSelect')?.addEventListener('change', event => switchActiveList(event.target.value));
    document.getElementById('createSharedListBtn')?.addEventListener('click', createSharedList);
    document.getElementById('joinSharedListBtn')?.addEventListener('click', () => joinSharedList(document.getElementById('joinInviteCodeInput')?.value));
    document.getElementById('copySharedListCodeBtn')?.addEventListener('click', () => copyActiveSharedListValue('code'));
    document.getElementById('copySharedListLinkBtn')?.addEventListener('click', () => copyActiveSharedListValue('link'));
    document.getElementById('mobileNavSharedBtn')?.addEventListener('click', () => openCircleModal());
    ['closeDetailPreviewBtn', 'closeDetailPreviewBackdrop'].forEach(id => document.getElementById(id)?.addEventListener('click', closeDetailPreview));
    document.getElementById('detailPreviewActionBtn')?.addEventListener('click', handleDetailPreviewAction);
    document.getElementById('detailPreviewWatchedBtn')?.addEventListener('click', () => markTonightTitleWatched(activePreviewItem));
    ['closeWatchVerdictBtn', 'closeWatchVerdictBackdrop'].forEach(id => document.getElementById(id)?.addEventListener('click', closeWatchVerdictModal));
    document.getElementById('watchVerdictForm')?.addEventListener('submit', submitWatchVerdict);
    document.getElementById('skipWatchVerdictBtn')?.addEventListener('click', event => submitWatchVerdict(event, true));
    document.getElementById('shareWithFriendsToggle')?.addEventListener('change', renderWatchVerdictAudience);
    document.getElementById('watchVerdictModal')?.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeWatchVerdictModal();
    });
    document.getElementById('detailPreviewRefreshBtn')?.addEventListener('click', async () => {
        if (!activePreviewItem?.docId) return;
        await refreshMetadata(activePreviewItem.docId);
        closeDetailPreview();
    });
    document.getElementById('detailPreviewDeleteBtn')?.addEventListener('click', async () => {
        if (!activePreviewItem?.docId) return;
        await deleteItem(activePreviewItem.docId);
        closeDetailPreview();
    });
    document.getElementById('filterDrawer')?.addEventListener('keydown', event => {
        if (event.key === 'Escape') toggleFilterDrawer();
    });
    document.getElementById('trendingPanel')?.addEventListener('toggle', event => {
        if (event.currentTarget.open) resetTrendingDiscover();
    });
    initLibraryPreferences();
    initMultiSelectFilters();
    initDiscoverPresets();
    syncQuickFilterPills();
    updateWatchableNowButton();
    updateLibraryFilterIndicator();
    updateDiscoverFilterUI();
    initTonightHome();
    switchView('tonight');
    window.addEventListener('resize', positionTourTooltip);
    window.addEventListener('scroll', positionTourTooltip, { passive: true });

    initializeAuthStateListener();
});
