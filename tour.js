// Guided tour steps and release notes.

function getRecentUpdates(days = 7) {
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - Math.max(0, Number(days) || 0));
    const recent = APP_UPDATES.filter(update => new Date(`${update.date}T00:00:00`) >= cutoff);
    return recent.length ? recent : APP_UPDATES.slice(0, 1);
}

function openWhatsNewModal() {
    const body = document.getElementById('whatsNewBody');
    if (body) {
        body.replaceChildren();
        getRecentUpdates(7).forEach(update => {
            const section = document.createElement('section');
            section.className = 'mb-5 last:mb-0';
            const heading = document.createElement('div');
            heading.className = 'flex items-baseline justify-between gap-3';
            const title = document.createElement('h3');
            title.className = 'font-bold';
            title.textContent = `${update.version} · ${update.title}`;
            const date = document.createElement('time');
            date.className = 'shrink-0 text-xs text-slate-500';
            date.dateTime = update.date;
            date.textContent = update.date;
            heading.append(title, date);
            const list = document.createElement('ul');
            list.className = 'mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300';
            update.items.forEach(item => { const li = document.createElement('li'); li.textContent = item; list.appendChild(li); });
            section.append(heading, list);
            body.appendChild(section);
        });
    }
    const latest = APP_UPDATES[0];
    try { localStorage.setItem('watchlist_last_seen_update', latest.version); } catch (error) { /* The modal can still be read this session. */ }
    updateWhatsNewDot();
    showModal('whatsNewModal');
}

function updateWhatsNewDot() {
    const dot = document.getElementById('whatsNewDot');
    if (!dot || !APP_UPDATES.length) return;
    let seen = '';
    try { seen = localStorage.getItem('watchlist_last_seen_update') || ''; } catch (error) { /* Treat unavailable storage as unread. */ }
    dot.classList.toggle('hidden', seen === APP_UPDATES[0].version);
}

function startWatchlistTour() {
    endWatchlistTour(false);
    tourStartingView = currentViewName;
    activeTourStep = 0;
    showWatchlistTourStep();
}

function getWatchlistTourTarget(step) {
    const isMobile = step.mobileSelector && !window.matchMedia('(min-width: 768px)').matches;
    return document.querySelector(isMobile ? step.mobileSelector : step.selector);
}

function showWatchlistTourStep() {
    const step = WATCHLIST_TOUR_STEPS[activeTourStep];
    const tooltip = document.getElementById('tourTooltip');
    if (!step || !tooltip) return endWatchlistTour();

    if (tourTarget && tourOriginalStyles) {
        Object.assign(tourTarget.style, tourOriginalStyles);
    }
    if (step.view && step.view !== currentViewName) switchView(step.view);
    tourTarget = getWatchlistTourTarget(step);
    if (!tourTarget) return advanceWatchlistTour();

    tourOriginalStyles = {
        outline: tourTarget.style.outline,
        outlineOffset: tourTarget.style.outlineOffset,
        position: tourTarget.style.position,
        zIndex: tourTarget.style.zIndex
    };
    tourTarget.style.outline = '3px solid #38bdf8';
    tourTarget.style.outlineOffset = '4px';
    if (getComputedStyle(tourTarget).position === 'static') tourTarget.style.position = 'relative';
    tourTarget.style.zIndex = '40';

    document.getElementById('tourStepCount').textContent = `Step ${activeTourStep + 1} of ${WATCHLIST_TOUR_STEPS.length}`;
    document.getElementById('tourTitle').textContent = step.title;
    document.getElementById('tourDescription').textContent = step.description;
    const nextButton = document.getElementById('tourNextBtn');
    nextButton.textContent = activeTourStep === WATCHLIST_TOUR_STEPS.length - 1 ? 'Finish' : 'Next';
    tooltip.classList.remove('hidden');

    if (!step.mobileSelector) {
        tourTarget.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        window.setTimeout(positionTourTooltip, 350);
    }
    positionTourTooltip();
}

function positionTourTooltip() {
    if (activeTourStep < 0 || !tourTarget) return;
    const tooltip = document.getElementById('tourTooltip');
    if (!tooltip || tooltip.classList.contains('hidden')) return;

    const step = WATCHLIST_TOUR_STEPS[activeTourStep];
    if (step.mobileSelector && getWatchlistTourTarget(step) !== tourTarget) return showWatchlistTourStep();
    const targetRect = tourTarget.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const margin = 12;
    const left = Math.max(margin, Math.min(targetRect.left, window.innerWidth - tooltipRect.width - margin));
    const topBelow = targetRect.bottom + margin;
    const top = topBelow + tooltipRect.height <= window.innerHeight - margin
        ? topBelow
        : Math.max(margin, targetRect.top - tooltipRect.height - margin);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
}

function advanceWatchlistTour() {
    activeTourStep += 1;
    if (activeTourStep >= WATCHLIST_TOUR_STEPS.length) {
        endWatchlistTour();
        return;
    }
    showWatchlistTourStep();
}

async function endWatchlistTour(markCompleted = true, wasSkipped = false) {
    if (tourTarget && tourOriginalStyles) {
        Object.assign(tourTarget.style, tourOriginalStyles);
    }
    const tooltip = document.getElementById('tourTooltip');
    if (tooltip) {
        tooltip.classList.add('hidden');
        tooltip.style.left = '';
        tooltip.style.top = '';
    }
    if (tourStartingView) switchView(tourStartingView);

    activeTourStep = -1;
    tourTarget = null;
    tourOriginalStyles = null;
    tourStartingView = null;
    if (markCompleted) trackEvent(wasSkipped ? 'tour_skipped' : 'tour_completed');
    if (markCompleted && currentUser && userProfileUid === currentUser.uid) {
        userProfile.hasCompletedTour = true;
        try { localStorage.setItem(`watchlist_tour_done_${currentUser.uid}`, 'true'); } catch (error) { /* Keep tour completion in the profile. */ }
        await persistUserProfileSilently();
        if (!userProfile.hasCompletedTasteOnboarding && localStorage.getItem(`watchlist_taste_done_${currentUser.uid}`) !== 'true') window.setTimeout(() => {
            if (currentUser && !userProfile.hasCompletedTasteOnboarding) openTasteOnboardingModal();
        }, 350);
    }
}

const APP_UPDATES = [
    { version: 'v2.25.6', date: '2026-12-03', title: 'Circle picks require 4–5 stars', items: ['Loved by Your Circle and the Tonight spotlight now feature friend picks and Shared List reviews rated 4–5 stars.', 'Your 1–3-star ratings keep those titles out of the favorites used for AI picks.'] },
    { version: 'v2.25.5', date: '2026-12-03', title: 'Taste Wizard picks go to Watched', items: ['New Taste Wizard picks are saved privately in your personal Library under Watched.', 'Tonight and Discover skip your Taste Wizard picks.'] },
    { version: 'v2.25.4', date: '2026-12-03', title: 'All Friends picks reach new friends', items: ['New friends automatically receive recent picks you shared with All Friends.', 'Picks shared with specific friends stay with their original recipients.'] },
    { version: 'v2.25.2', date: '2026-12-03', title: 'Watched and shared in fewer taps', items: ['Mark any Tonight Spotlight pick watched, including titles you haven’t saved.', 'Add accepted friends to a Shared List without sending an invite code.'] },
    { version: 'v2.25.1', date: '2026-12-02', title: 'Meet PlayNext', items: ['Watchlist Studio is now PlayNext.', 'Stop scrolling. Know what to watch next.'] },
    { version: 'v2.25.0', date: '2026-12-02', title: 'Friends and hand-picked recommendations', items: ['Find friends by name, accept requests, and manage friendships from Circle.', 'Mark a title watched and choose whether to share it with all friends or selected friends.', 'See picks friends shared with you in Loved by Your Circle and Watch This Tonight.'] },
    { version: 'v2.24.4', date: '2026-12-02', title: 'Know what to watch tonight', items: ['Next Pick draws from friend favorites, your watchlist, and fresh picks without repeating a title.', 'The guided tour helps you pick something to watch, import titles, and share lists.'] },
    { version: 'v2.24.1', date: '2026-12-02', title: 'More fresh picks on Tonight', items: ['Choose a time slot and combine it with Family Safe or My OTTs.', 'Tonight searches more of your regional streaming catalog when fresh picks run low.'] },
    { version: 'v2.24.0', date: '2026-12-02', title: 'Tonight', items: ['Open Tonight for a pick from your list or a fresh recommendation.', 'Match picks to your plans and streaming subscriptions.', 'See recent four- and five-star recommendations from friends across your shared lists.'] },
    { version: 'v2.23.0', date: '2026-12-02', title: '4-Friend Watch Circle', items: ['Mark who watched a shared title and leave an optional star rating and one-line verdict.', 'See recent friend activity and read Friends’ Takes in title previews.', 'The Library uses an offline cache, streaming lookups are cached, and posters load as you scroll.'] },
    { version: 'v2.22.1', date: '2026-12-02', title: 'Mobile navigation and layouts', items: ['Mobile inputs stay at 16px to prevent Safari zoom.', 'The sticky header, bottom navigation, and modal actions respect screen safe areas.', 'Profile preferences use wrapping chips, and Discover has a scrollable mode row and cleaner posters.'] },
    { version: 'v2.22.0', date: '2026-12-02', title: 'Streaming in four countries', items: ['Choose India, the United States, Canada, or Germany in Profile & Preferences.', 'Subscription options, Discover, Pick Tonight, and AI Picks use your selected country.', 'Use Refresh Metadata on a saved title to update its streaming badges for your country.'] },
    { version: 'v2.21.5', date: '2026-11-27', title: 'Pick Tonight India streaming filters', items: ['Fresh picks now require India streaming availability.', 'When subscriptions are set, picks are limited to those OTTs or free and ad-supported sources.', 'Watchlist picks prioritize titles available on your OTTs or free sources.'] },
    { version: 'v2.21.3', date: '2026-11-27', title: 'Pick Tonight metadata fix', items: ['Normalized TMDB title, year, rating, poster, media type, and ID fields.', 'Kept Trailer and Add actions working with every Fresh For Your Taste card.', 'Added strict repository instructions for future browser-compatible changes.'] },
    { version: 'v2.21.2', date: '2026-11-27', title: 'Pick Tonight hybrid recommendations', items: ['Added a prominent labeled Pick Tonight button in the Library toolbar.', 'Combined saved watchlist picks with fresh Taste Profile recommendations.', 'Added re-roll, trailers, India OTT badges, and one-tap add actions.'] },
    { version: 'v2.21.0', date: '2026-11-27', title: 'Surprise, trailers, and sharing', items: ['Pick a random title from your To Watch list.', 'Open trailers and share add-to-watchlist links from previews.', 'Track browser errors and key app events.'] },
    { version: 'v2.20.0', date: '2026-11-27', title: 'Modular browser app and Discover refresh', items: ['Split the plain JavaScript app into focused browser files.', 'Keep AI Picks cached across views and refresh them on demand.', 'Show more Hindi and regional language titles in fresh India Discover.'] },
    { version: 'v2.19.1', date: '2026-11-27', title: 'Taste Wizard and smarter AI picks', items: ['Choose language and genre poster steps with more titles and Load More.', 'Gemini weighs loved, saved, and dismissed titles separately.'] },
    { version: 'v2.19.0', date: '2026-11-27', title: 'AI Picks', items: ['Ask Gemini for movie and TV recommendations based on your taste, subscriptions, and optional mood.', 'AI titles are matched through TMDB so India OTT details and quick add actions remain available.'] },
    { version: 'v2.18.0', date: '2026-11-27', title: 'Taste based picks and free streaming', items: ['Find free and ad supported India streaming options for titles.', 'Get recommendations based on titles you have watched or loved.', 'Set your taste profile with a guided movie and show picker.'] },
    { version: 'v2.17.3', date: '2026-11-27', title: 'Discover and onboarding', items: ['Hide Discover recommendations and undo the action; reset hidden titles from your profile.', 'New users are guided through the app automatically.', 'See recent changes in the new What’s New sheet.'] },
    { version: 'v2.17.2', date: '2026-11-26', title: 'Discover controls', items: ['Improved recommendation controls and account preferences.'] },
    { version: 'v2.17.1', date: '2026-11-20', title: 'Mobile modal improvements', items: ['Standardized mobile sheets and improved Discover filter state.'] },
    { version: 'v2.17.0', date: '2026-11-18', title: 'A simpler mobile Watchlist', items: ['Updated navigation, Library controls, Discover cards, and guided tour.'] },
    { version: 'v2.16.0', date: '2026-10-30', title: 'Mobile and discovery polish', items: ['Added discovery presets, title previews, and mobile navigation.'] }
];

const WATCHLIST_TOUR_STEPS = [
    { selector: '#tonightSituations', view: 'tonight', title: 'How much time do you have?', description: 'Tap 30m, ~2h, or Family Safe to match your mood right now.' },
    { selector: '#tonightHero', view: 'tonight', title: 'Your Tonight Spotlight', description: 'Blends your saved list, friend favorites, and fresh picks—tap Next Pick anytime.' },
    { selector: '#navAddBtn', mobileSelector: '#mobileNavAddBtn', view: 'add', title: 'Capture Reels & lists in 1 tap', description: 'Search any title or paste messy Instagram/WhatsApp lists.' },
    { selector: '#navSharedBtn', mobileSelector: '#mobileNavSharedBtn', title: 'Your Watch Circle', description: 'Find friends and share recommendations, or open Shared Lists to watch together.' }
];
