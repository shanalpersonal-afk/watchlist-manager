# Project Context: Watchlist Studio

**Current version and status.** PlayNext v2.25.6 is implemented in the browser source. Live GitHub Pages verification and confirmation of deployed Firestore rules are pending.

### v2.25.6 Filter Loved by Your Circle to 4–5 stars

- `isFourPlusStarPick()` in `discover.js` checks the numeric rating. `getTonightCirclePicks()` applies it to incoming `friendPicks` and Shared List reviews before ranking and deduplication. `buildTonightHeroPool()` applies the same check to Circle picks before assigning the Hero Spotlight source.
- `buildCompressedTastePayload()` excludes titles the current user rated 1–3 stars from `lovedTitles`, including watched titles and matching Taste Wizard seeds.
- **Next steps.** Pause feature work and gather real tester analytics on PlayNext, then build 📷 Photo / Screenshot-to-Watchlist.

### v2.25.5 Mark Taste Wizard picks as private watched titles

- `saveTasteSeedsAsWatched()` in `store.js` checks the user's personal watchlist for duplicates and batch-writes new Taste Wizard picks with `watched: true`, including when a Shared List is active. These writes go exclusively to the personal watchlist and skip `friendPicks`.
- Tonight and Discover, including Because You Watched, exclude titles that match the saved Taste Wizard seed IDs.
- **Next steps.** Pause feature work and gather real tester analytics on PlayNext, then build 📷 Photo / Screenshot-to-Watchlist.

### v2.25.4 Share recent All Friends picks with new friends

- `publishFriendPick()` records `shareScope` as `all_friends` or `selected` from the verdict sheet.
- `backfillAllFriendsPicks()` runs after accepting a friendship and when the friendship listener loads accepted friends. It queries the signed-in user's picks by sender and extends the audience of every pick tagged `all_friends` in Firestore batches of up to 500 writes. Selected and untagged picks keep their original audiences.
- **Loved by Your Circle** shows newest entries first, using the pick's original `createdAt` or the Shared List review's `watchedAt`.
- **Next steps.** Pause feature work and gather real tester analytics on PlayNext.

### v2.25.3 Friendship request permissions fix

- `sendFriendRequest()` creates friendship documents with a plain Firestore `.set({ ... })`. It writes the sorted UID pair and sets `requestedBy` to the signed-in user UID.
- **Status.** Implemented in browser source. GitHub Pages and deployed Firestore rules verification are pending.

### v2.25.2 Mark Watched from Tonight and add friends to Shared Lists

- **Watch This Tonight** and its title preview offer **✓ Watched** for saved titles and unsaved Fresh and Circle picks. The verdict sheet supports an optional rating, note, and sharing with accepted friends. **Just Mark Watched** skips those options. A new watched title saves to the active Library with regional streaming availability, and Tonight moves past the watched pick.
- In Circle's **Shared Lists** tab, select accepted friends while creating a list or tap a friend pill on an existing list to add them directly. Members already added are labeled on each card. The six-character invite code and **Copy Link** remain available.
- `markTonightTitleWatched()` in `modals.js` opens the verdict flow. `addFriendToSharedList()` in `store.js` updates list membership and the member profile together.
- On GitHub Pages, check the watched flow in both personal and shared Libraries, and verify that deployed Firestore rules support direct adds by owners and members with two tester accounts.
- **Next steps.** Pause and gather real tester analytics on PlayNext, then build 📷 Photo / Screenshot-to-Watchlist.

### v2.25.1 PlayNext rebrand

- Updated user-facing app identity and tagline to **PlayNext** and **“Stop scrolling. Know what to watch next.”** across `index.html`, `manifest.json`, `tour.js`, share text, and `README.md`. Added the v2.25.1 What's New entry dated 2026-12-02.
- **Release status.** v2.25.1 was implemented in the browser source.
- Repository and GitHub Pages URL `/watchlist-manager/`, Firestore collection names, localStorage keys, and existing DOM IDs remain unchanged.
- **Next steps.** Pause and gather real tester analytics on PlayNext, then build 📷 Photo / Screenshot-to-Watchlist.

### v2.25.0 Friends directory and audience sharing

- Circle opens with **Friends** and **Shared Lists** tabs. The Friends tab searches `publicProfiles` by name prefix and lists incoming requests, sent requests, and accepted friends. The Circle button dots on desktop and mobile indicate incoming requests. The Library's Share / Join Lists shortcut opens the Shared Lists tab.
- Sign-in publishes the user's UID, display name, lowercase name, and avatar URL. `friendships` stores one document per sorted UID pair. Only the recipient can accept a pending request. Decline, Cancel, and Remove require confirmation. Both Circle listeners unsubscribe on sign-out or account change.
- Marking a title watched from the personal Library, a shared list, or Tonight opens the verdict sheet. Ratings and one-line notes are optional. The sharing switch starts off. Turning it on lets the user send to all accepted friends or choose specific friends. Just Mark Watched skips the verdict and sharing. Shared Lists still track selected watchers in `watchedBy` and save the review in `reviews`. The watched update and any `friendPicks` write commit together.
- Tonight merges audience-targeted picks with recent four- and five-star Shared List reviews in **Loved by Your Circle** and **Watch This Tonight**. Friend picks exclude watched, saved, and dismissed titles, and each incoming pick is checked against the current accepted friends. Unfriending removes friend picks from both Tonight surfaces on the friendship update. Shared List reviews follow list membership. Friend picks use the viewer's regional streaming availability in the hero when My OTTs is on.
- `store.js` adds `syncPublicProfile()`, `searchPublicProfiles()`, `getFriendshipPairId()`, `getOtherFriendProfile()`, `getAcceptedFriendProfiles()`, `loadFriendships()`, `sendFriendRequest()`, `acceptFriendRequest()`, `removeFriendship()`, `loadIncomingFriendPicks()`, `clearCircleSubscriptions()`, `publishFriendPick()`, and `saveWatchVerdict()`. It updates `initializeAuthStateListener()`, `getTonightCirclePicks()`, and `saveSharedWatchVerdict()`.
- `modals.js` adds `openCircleModal()`, `selectCircleTab()`, `scheduleFriendSearch()`, `renderFriendSearchResults()`, `renderCircleFriends()`, `createFriendProfileRow()`, and `renderWatchVerdictAudience()`. It now owns `closeSharedListsModal()` and updates `openWatchVerdictModal()`, `submitWatchVerdict()`, and the title preview. `app.js` wires the Circle and verdict controls. `library.js` routes watched actions through the verdict sheet. `discover.js` updates `renderTonightHome()`, `renderTonightHero()`, `renderTonightRow()`, and `loadTonightSavedAvailability()`. `tour.js` updates `APP_UPDATES` and the Circle tour step.
- Confirm that deployed Firestore rules permit signed-in directory search and owner-only profile writes with the four public fields, restrict friendship queries and changes to participants with recipient-only acceptance, and restrict friend-pick writes to the sender and reads to the intended audience. The client applies the live friendship filter to recommendations. Test with separate accounts on GitHub Pages, including a recipient outside the selected audience and unfriending while Tonight is open.
- **Next roadmap steps.** Pause feature work and gather analytics and feedback from real testers. Then build 📷 Photo / Screenshot-to-Watchlist to identify a title and preview the match before adding it.

### v2.24.4 Weighted Tonight Spotlight

- The Hero draws without replacement from Circle, Watchlist, and Fresh at weights of 1.0, 0.8, and 0.5. An eligible Circle title takes one of the first two slots. Watchlist pools of up to three titles cannot take consecutive slots. When a participating trusted source runs out, Fresh fills the remaining slots while available. Next Pick stops at the end of the deck.
- Circle scores five-star reviews ahead of four-star reviews, with recency as the tiebreaker. Watchlist favors titles on subscribed OTTs, then recent additions. Fresh favors preferred languages and genres and TMDB ratings of 7.0 or higher. Watchlist and Fresh use small random tiebreakers.
- Hero Trailer, Watched, and Add clicks log `hero_converted` with the source and action.
- The splash, four-step guided tour, taste setup, Library empty state, and README use the new “Know what to watch tonight” positioning. The guided tour highlights the visible Add and Shared controls on each screen size.
- `discover.js` adds `scoreHeroCandidates()`, `buildTonightHeroPool()`, `getTonightHeroDeck()`, `getTonightCircleHeroPicks()`, and `resetTonightHeroDeck()` and updates `renderTonightHero()` and `renderTonightHome()`. `store.js` adds `compareTonightCircleReviews()` and applies it in `getTonightCirclePicks()`. `tour.js` adds `getWatchlistTourTarget()` and updates `WATCHLIST_TOUR_STEPS` and `APP_UPDATES`. `library.js` updates the empty state in `renderWatchlist()`.
- **Next roadmap item.** 📷 Photo / Screenshot-to-Watchlist (“Shazam for TV & Reels”). Identify a title from a photo or screenshot and preview it before adding.

### v2.24.1 Tonight controls and Fresh Picks

- Tonight uses two rows that fit a 375 px phone. A four-column Time selector offers All, 30m, ~2h, and 2h+. Family Safe and My OTTs are independent toggles that work with every time slot.
- Fresh picks use media type and genre, applying movie runtime limits when TMDB supplies a runtime. Family Safe filters out Horror, Crime, Thriller, and War. When fewer than four picks qualify, Tonight searches additional matching TMDB Discover pages in the active region, checks streaming availability, and displays up to six eligible cards.
- The 24-hour regional cache keys batches by time slot, Family Safe, and the active OTT filter. Hero Spotlight and Ready From Your List use the selected controls. Loved by Your Circle continues to show recent friend reviews.
- `discover.js` adds `filterTonightCandidates()`, `fetchTonightSituationFallback()`, `getTonightSituationKey()`, and `loadTonightSituationPicks()`. It updates `initTonightHome()`, `resetTonightHome()`, `scoreTonightSituation()`, `getTonightCache()`, `getTonightReadyPicks()`, `getTonightFreshPicks()`, `renderTonightHome()`, `mapTrendingResult()`, `loadTonightCacheEntry()`, and `updateTonightHome()`. `loadTonightSavedAvailability()` handles saved titles missing streaming data for the active region. `tour.js` updates the release notes and the Tonight tour step.
- **Next roadmap item.** 📷 Photo / Screenshot-to-Watchlist (“Shazam for TV & Reels”). Identify a title from a photo or screenshot and show a preview for confirmation before adding.

### v2.24.0 ✨ Tonight

- Tonight opens after sign-in. Desktop navigation includes Tonight, My Library, and Add Titles. Mobile navigation adds a fourth SVG tab while retaining safe-area padding and the soft active tint. Incoming add links still open a title preview. Successful invite links open the joined Library.
- The greeting follows the local clock. A single scrollable row offers All, 30m Meal, ~2h Movie, 2h+ Binge, Family, and My OTTs. My OTTs starts enabled when subscriptions are configured and includes free and ad-supported services.
- The spotlight starts with an eligible unwatched title from the active Library and uses a Fresh pick when the Library has no matches. It offers Trailer, Watched or Add, and Next Pick. Ready From Your List and Loved by Your Circle hide when empty. The Circle shelf shows recent four- and five-star reviews from all joined lists over the past 30 days and omits watched and dismissed titles.
- Fresh For You has three layers covering regional streaming trends, TMDB taste or seed matches, and Gemini picks. A cold profile starts with regional trends. Library titles or taste preferences activate the personalized layers. The shelves render from local data first. Fresh picks use a 24-hour cache at `watchlist_tonight_cache_${uid}_${region}`, with a refresh control and separate regional batches for each situation and OTT selection.
- Taste compression sends up to four genres, four languages, 12 loved anchors, 20 dismissed titles, and 60 exclusions. The browser checks the full current list before displaying a recommendation. The Worker caps incoming lists and requests 8–10 picks. New saved titles carry available genre and runtime data. Personal watched actions record recency. Tonight looks up missing runtimes and region availability in bounded batches.
- `discover.js` adds `initTonightHome()`, `resetTonightHome()`, `getTonightGreeting()`, `scoreTonightSituation()`, `updateTonightHome()`, `renderTonightHome()`, `renderTonightHero()`, `renderTonightRow()`, `getTonightReadyPicks()`, `getTonightFreshPicks()`, `getTonightCache()`, `loadTonightCacheEntry()`, `loadTonightTrending()`, `loadTonightTaste()`, `loadTonightMissingMetadata()`, `buildCompressedTastePayload()`, and `requestTasteRecommendations()`. It updates `loadAIPicksRecommendations()`, `saveTasteOnboarding()`, and `mapTrendingResult()`.
- `store.js` adds `syncTonightListListeners()`, `clearTonightListListeners()`, `readWatchlistSnapshot()`, and `getTonightCirclePicks()`. It updates `initializeAuthStateListener()`, `loadUserProfile()`, `refreshRegionViews()`, `loadSharedLists()`, `joinSharedList()`, `switchActiveList()`, `setupFirebaseListener()`, `isItemWatchedForCurrentUser()`, `toggleWatched()`, `saveCandidateToWatchlist()`, and the dismiss and undo actions.
- `api.js` updates `mapTMDBTitle()` and `searchTMDBCandidates()`. `library.js` updates `isAlreadyInWatchlist()`. `modals.js` updates `openDetailPreview()`, `renderDetailFriendReviews()`, `isCandidateStreamableForUser()`, and `fetchTonightAvailability()`. `app.js` updates `switchView()` and startup wiring. `worker.js` updates `handleAiRecommendations()` and `buildAiRecommendationPrompt()`. `tour.js` updates `APP_UPDATES`, `WATCHLIST_TOUR_STEPS`, `showWatchlistTourStep()`, and `positionTourTooltip()`.
- **Next roadmap item.** 📷 Photo / Screenshot-to-Watchlist (“Shazam for TV & Reels”). Resolve a candidate from a photo or screenshot, show the match in a title preview, and let the user confirm before adding.

### v2.23.0 4-Friend Watch Circle

- Shared Lists store member names and photo URLs in `memberProfiles`. Each shared title tracks individual watchers in `watchedBy` and the latest verdict from each reviewer in `reviews`. Personal titles keep the one-tap watched toggle.
- `#watchVerdictModal` lets members select who watched and optionally leave a 1–5 star rating and a 120-character verdict. `#friendsActivityFeed` starts collapsed, sorts current friends’ reviews by time, and opens title previews with a Friends’ Takes section. Unwatching removes the member’s watched state and retains their review.
- Firestore uses synchronized-tab offline persistence when supported. Candidate platform lookups are cached in memory by region, media type, and title ID. Regional provider maps are cached in local storage for seven days. Library and Discover posters load lazily and decode asynchronously. Review markup escapes names, notes, and titles with `escapeHtml()`. List names and added-by labels use `textContent`.
- `api.js` adds `escapeHtml()` and `requestCandidatePlatforms()`, and updates `fetchWatchProviderMap()`, `fetchCandidatePlatforms()`, and `fetchTMDBDetails()`. Refresh Metadata requests fresh availability.
- `store.js` adds `getSharedListMemberProfile()`, `getActiveSharedList()`, `isItemWatchedForCurrentUser()`, and `saveSharedWatchVerdict()`. It updates `initializeAuthStateListener()`, `loadSharedLists()`, `createSharedList()`, `joinSharedList()`, `confirmLeaveOrDeleteSharedList()`, `switchActiveList()`, `updateActiveListControls()`, `setupFirebaseListener()`, `saveCandidateToWatchlist()`, `toggleWatched()`, and the release tag in `logAppError()`.
- `library.js` adds `getFriendReviews()`, `formatReviewStars()`, `formatFriendReviewTime()`, and `renderFriendsActivityFeed()`. It updates `getGroupKey()`, `surpriseMe()`, `renderWatchlist()`, `renderGroupCards()`, and `renderCandidateResults()`. `discover.js` updates `loadAIPicksRecommendations()`, `loadPersonalizedRecommendations()`, `renderTasteTitleGrid()`, and `renderTrendingShelf()`.
- `modals.js` adds `openWatchVerdictModal()`, `closeWatchVerdictModal()`, `submitWatchVerdict()`, and `renderDetailFriendReviews()`. It updates `openDetailPreview()`, `handleDetailPreviewAction()`, `renderTonightWatchlistPicks()`, and `generateTonightFreshPicks()`. `app.js` wires the verdict sheet and `index.html` contains the new UI. `tour.js` adds the release to `APP_UPDATES` and tracks read releases by version in `openWhatsNewModal()` and `updateWhatsNewDot()`.
- **Known issues and next steps.** Older lists backfill each member’s profile when that member signs in. Converting a legacy shared title on its first unwatch requires a connection for the Firestore transaction. On GitHub Pages, exercise create, join, leave, cross-account verdicts, and offline reload with real testers. Confirm that the deployed Firestore rules enforce list membership and allow the new fields. Observe Firebase Analytics and `errorLogs` during testing.

### v2.22.1 Mobile-native UX

- Mobile form controls use 16px text to prevent iOS Safari auto-zoom. The sticky glass header, bottom navigation, and modal action rows account for device safe areas.
- Library uses a shorter Pick label on phones, compact SVG search and filter buttons, and more room for the active list name. Library and Add Titles use the full content width on phones. The bottom navigation uses SVG icons and a soft tint for the active view.
- Modal headers use circular SVG close buttons. Profile subscription, language, and genre options wrap as chips using their existing checkbox bindings.
- Discover modes scroll in one row. The Active summary shows applied custom filters, and cards use smaller add and dismiss controls with year, media type, and rating in one line.
- Updated `switchView()`, `renderRegionSubscriptions()`, `copyShareUrl()`, `renderPillFilterGroup()`, `renderCheckboxDropdown()`, `renderGroupCards()`, `updateDiscoverFilterUI()`, `renderTrendingSkeletons()`, `updateTrendingPlatformBadge()`, and `renderTrendingShelf()`. Updated Discover sheet event wiring and added the release to `APP_UPDATES`.

### v2.22.0 Multi-region streaming

- **Status.** Implemented in the browser and Cloudflare Worker source. Live GitHub Pages and Worker verification is pending deployment.
- **Profile.** Profile & Preferences offers India (IN), United States (US), Canada (CA), and Germany (DE). Subscription checkboxes follow the selected country's services. The active region and subscriptions are saved to `users/{uid}` and its local storage fallback. Profiles without a region default to India.
- **Streaming and Discover.** TMDB provider maps are cached per region. Title lookups include paid, free, and ad-supported services where applicable. Discover and Pick Tonight use the selected region. Saving preferences clears Discover and AI Picks caches. Library cards keep their saved availability, marked with its country code when it differs from the active country. Legacy cards use India, and Refresh Metadata saves providers for the active region.
- **AI Curator.** Discover sends the active region to `POST /ai/recommend`. The Worker maps supported codes to country names and asks Gemini to use the corresponding catalog and streaming context.
- **API and storage functions.** `api.js` defines `REGION_CONFIG`, `getRegionConfig()`, `getActiveRegion()`, `fetchWatchProviderMap()`, `fetchCandidatePlatforms()`, and `mapTMDBTitle()`. It updates `normalizePlatformName()`, `getPlatformBadgeClass()`, `fetchTMDBDetails()`, and `fetchTMDBTitleById()`. `store.js` adds `refreshRegionViews()` and updates `normalizeUserProfile()`, `loadUserProfile()`, `openProfileModal()`, `saveUserProfile()`, `openIncomingAddPreview()`, `saveCandidateToWatchlist()`, and `refreshMetadata()`.
- **Browser and Worker functions.** `library.js` adds `getItemPlatformRegion()` and `renderDiscoverPlatformFilters()`, and updates `itemIsOnSubscribedOTT()`, `initMultiSelectFilters()`, `populateFilterDropdowns()`, and `renderGroupCards()`. `modals.js` adds `renderRegionSubscriptions()` and updates `openDetailPreview()`, `renderTonightWatchlistPicks()`, `fetchTonightAvailability()`, `setTonightAvailabilityBadge()`, `generateTonightPicks()`, `generateTonightFreshPicks()`, and `renderTonightFreshPicks()`. `discover.js` updates `loadTrendingDiscover()`, `loadPersonalizedRecommendations()`, `loadAIPicksRecommendations()`, and `updateTrendingPlatformBadge()`. `worker.js` updates `handleAiRecommendations()` and `buildAiRecommendationPrompt()`. `tour.js` includes the release in `APP_UPDATES`.
- **Next steps.** Deploy the Worker with the GitHub Pages update. Check region persistence, subscription chips, Refresh Metadata on a pre-v2.22.0 title, Discover, Pick Tonight, and AI Picks across all four countries. The next backlog item is **v2.23.0 4-Friend Watch Circle**.

### v2.21.7 Mobile Google sign-in

- **Root cause.** Firebase's redirect flow needs initial sign-in state to survive the round trip to Google. Mobile browsers and embedded WebViews can block access to that state, causing the missing initial state error.
- **Fix.** `loginWithGoogle()` uses `auth.signInWithPopup()` with Google's account chooser. The inspected `store.js` already used a popup and had no `signInWithRedirect()` branch or `getRedirectResult()` call to remove. The splash screen now gives Safari or Chrome instructions for blocked popups and unsupported WebViews, and shows the tip up front in detected Facebook, Instagram, and WhatsApp browsers.
- **Store functions.** Updated `loginWithGoogle()` and `initializeAuthStateListener()`. Added `isInAppBrowser()` and `showGoogleSignInMessage()`.
- **Status and next steps.** v2.21.7 is implemented. After GitHub Pages publishes the update, verify account selection in mobile Safari and Chrome and confirm that links opened inside WhatsApp or Instagram show the tip before sign-in. Test the same guidance with popups blocked.

### v2.21.6 Browser UI refactor

- Moved Library filtering, rendering, batch management, title search, and bulk import to `library.js`.
- Moved shared modal controls, toasts, detail previews, and Pick Tonight to `modals.js`. `app.js` holds shared state, theme and view controls, and startup wiring.

### v2.21.5 Pick Tonight India streaming filters

- **Change:** Fresh For Your Taste now checks each candidate's India `IN.flatrate`, `IN.free`, and `IN.ads` availability before rendering. With subscriptions configured, only titles on a subscribed OTT or on a free/ad-supported source are eligible; without subscriptions, any India paid, free, or ad-supported source is eligible.
- Tier 1 expands a candidate pool of up to 16 from taste queries, cached AI picks, and TMDB recommendations, then resolves provider availability in parallel. If fewer than two remain, Tier 2 queries India movies and TV with matching TMDB provider/monetization constraints, then rechecks each result through provider details before rendering.
- From Your Watchlist now resolves missing India availability, puts titles on subscribed OTTs or free sources first, and falls back to other unwatched saved titles only when none qualify.
- New helper: `isCandidateStreamableForUser`; supporting helpers: `setTonightAvailabilityBadge`, `fetchTonightIndiaAvailability`.
- Current version/status: **v2.21.5**.

### v2.21.4 Pick Tonight recommendation recovery

- **Root cause:** `buildTMDBUrl()`, `Promise.allSettled()` unwrapping, and `normalizeTonightCandidate()` were already wired consistently. The failure path was the overly narrow fallback: it queried only flatrate movies, used `vote_count.gte=10`, and could still have every result removed by saved/dismissed filtering or card metadata requirements. Taste query rejections were only sent to `console.warn`, which hid useful diagnostics. Profile languages are stored as ISO codes and genres as names; the query now explicitly validates/converts those forms and accepts numeric genre IDs too.
- **Fix:** `generateTonightFreshPicks()` now merges eligible seed recommendations and cached AI picks into Tier 1, then runs a two-type India Discover fallback (`/discover/movie` and `/discover/tv`) with `watch_region=IN`, popularity sorting, and `vote_count.gte=5`. All tiers normalize candidates, require title/year/rating/poster, and exclude saved and typed-dismissed titles. Provider lookup still runs for each rendered card so the India OTT badge is populated independently of Discover.
- `normalizeTonightCandidate()` now accepts finite zero ratings; `isAlreadyInWatchlist()` safely handles absent candidates, watchlist arrays, and item properties.
- Pick Tonight query and generation errors now use `console.error` and `logAppError('pick_tonight', err)`.
- Current version/status: **v2.21.4**.

### v2.21.2 Pick Tonight

- **Root cause:** the previous Surprise Me control was a small, unlabeled 40px `🎲` icon inside the Library toolbar, making the feature easy to miss and limiting discoverability on mobile.
- **Fix:** replaced it with a prominent labeled gradient `#pickTonightBtn` in `#libraryView` and added a hybrid `#pickTonightModal` bottom sheet.
- Section A uses up to two random unwatched active-watchlist titles, prioritizing subscription and free platform matches. It is hidden when there are no unwatched titles.
- Section B queries TMDB using the user's taste languages and genres, excludes watchlist and dismissed titles, and falls back to broad Discover results so fresh picks remain available.
- Fresh cards include poster, title, year, rating, India OTT badge, trailer, and one-tap add controls. `#rerollTonightBtn` refreshes both sections and analytics is tracked for open and re-roll actions.
- Current version: **v2.21.2**.

## 1. Project Vision

Watchlist Studio is a personal media discovery and tracking app. It helps users collect movie and TV recommendations, find streaming availability in India, the US, Canada, and Germany, and track ratings, genres, language, and watched status.

## 2. Current Stack and Files

- **Frontend:** Vanilla HTML, CSS, and browser JavaScript. No bundler or ES module imports.
- **UI:** Tailwind CSS via CDN with class-based dark mode and custom platform badge styles.
- **Backend:** Firebase Authentication and Cloud Firestore using the compat SDK.
- **Metadata and discovery:** TMDB `/search/multi`, `/discover`, `/trending`, and `/watch/providers` endpoints.
- **Hosting:** [GitHub Pages](https://shanalpersonal-afk.github.io/watchlist-manager/).
- **Main files:** `index.html`, `config.js`, `api.js`, `store.js`, `discover.js`, `tour.js`, `library.js`, `modals.js`, `app.js`, and the Cloudflare Worker reference `worker.js`. `style.css` is legacy and currently unused.
- **Installable web app:** `manifest.json` and Apple web app metadata support standalone installation. The splash screen and dashboard footer show Save as App steps for iPhone, Android, and desktop.

`config.js` assigns `window.APP_CONFIG` with the Firebase web configuration and Cloudflare Worker URL. The page loads classic scripts in this order: `config.js` → `api.js` → `store.js` → `discover.js` → `tour.js` → `library.js` → `modals.js` → `app.js`. The code stays in vanilla browser JavaScript with no modules, Node.js, or bundler; the TMDB API key is a Worker secret.

## 3. Completed Features Through v2.21.0

### v2.19.0 AI Curator

- Added `POST /ai/recommend` to `worker.js`, which calls Gemini 3.8 Flash with the user's liked titles, languages, genres, subscriptions, exclusions, and optional mood.
- Added the **🤖 AI Picks** chip and optional mood prompt to Discover. AI suggestions are matched through TMDB for poster, streaming, quick add, hide, and preview behavior; preview sheets include the AI pitch.

### v2.19.1 Taste Wizard and Gemini curator

- Reworked `#tasteOnboardingModal` into a language and genre preference step followed by one poster screen per selected pair, with search, pagination, and early finish.
- Added persisted `dismissedTitles` as negative curator signals alongside separate loved and saved-to-watch buckets.
- Upgraded the Gemini prompt to return 12 picks across direct matches, recent releases, and hidden gems / cross-language discoveries.
- This release set the current version to **v2.19.1**.

### v2.20.0 Plain-JS modules, cached AI Picks, and India freshness

- Split browser code into `api.js` for TMDB, `store.js` for Firebase and data actions, `discover.js` for discovery and taste onboarding, `tour.js` for tour and release notes, and `app.js` for UI state and startup.
- AI Picks are cached in memory using mood, loved titles, and dismissed titles as the cache signature. The refresh button clears the cache and requests fresh Gemini picks.
- India Discover uses lower vote thresholds for Hindi and regional Indian languages, date windows without the theatrical release filter, and widens sparse six-month queries to twelve months.
- Current version is **v2.20.0**.
- At v2.20.0, the next planned items were **🎲 Pick For Me Tonight**, **▶ Watch Trailer**, **📤 1-Tap Share (`?add=...`)**, and **4-Friend Watch Circle**.

### Updated file structure

- `index.html`: page markup and ordered classic script tags.
- `config.js`: browser configuration; unchanged.
- `api.js`: TMDB requests, provider lookup, platform names, and social text parsing.
- `store.js`: Firebase setup, profiles, friendships, audience-targeted picks, shared lists, and watchlist data.
- `discover.js`: Discover, AI Picks caching, and taste onboarding.
- `tour.js`: guided tour and What's New release notes.
- `library.js`: Library filters, watchlist rendering, batch management, title search, and bulk import.
- `modals.js`: modal controls, Circle, watch verdicts, toasts, detail previews, and Pick Tonight.
- `app.js`: shared browser state, theme and view controls, and DOM startup.
- `worker.js`: Cloudflare Worker reference, including TMDB transient-error retries.

### v2.21.0 Reliability, analytics, Surprise Me, and sharing

- Added one retry after 250 ms for transient TMDB Worker network and gateway failures. Video endpoints support movie and TV trailer lookups.
- Discover movie and TV query results settle independently so one transient failure does not drop results from the other media type.
- Added optional Firebase Analytics events and signed-in `errorLogs` capture, capped at five entries per browser session.
- Added 🎲 Surprise Me for filtered To Watch items, trailer and share actions in title previews, and sign-in handling for `?add=movie:ID` / `?add=tv:ID` links.
- Added the account menu feedback link and deleted unused `style.css`.
- Current version is **v2.21.0**.
- Remaining roadmap: **v2.22.0 US + India Region Switcher** and **v2.23.0 4-Friend Watch Circle**.

### New functions

- `fetchWithRetry()` retries transient TMDB Worker failures once.
- `fetchTMDBTrailerUrl()` and `fetchTMDBTitleById()` support trailers and shared title links.
- `trackEvent()` and `logAppError()` wrap analytics and browser error logging.
- `initializeAuthStateListener()` and `openIncomingAddPreview()` preserve the sign-in gate and resolve shared title links.
- `getFilteredLibraryItems()` and `surpriseMe()` choose a random filtered To Watch title.
- `loadPreviewTrailer()`, `shareActivePreview()`, and `copyShareUrl()` power trailer and share actions.

## Previous release notes

### v2.18.0 taste based discovery and free India OTTs

- India provider lookups now include free and ad supported services. Free only titles show a green 🆓 badge, and title previews list subscription and free / ad supported services separately.
- Added Spotify style `#tasteOnboardingModal` for language and genre preferences plus favorite title seeds. It follows the first walkthrough, appears once for existing users who have not completed it, and can be reset from Profile & OTTs.
- **Because You Watched** recommendations use watched titles first, then titles to watch, then taste seeds. The For Me action falls back to profile based Discover when there are no seeds.

### v2.17.3 combined release

- Discover recommendations can be hidden from poster cards or title previews. Hidden TMDB IDs are saved in the user profile, Undo is available from a toast, and Profile & OTTs can reset the hidden list.
- First-time signed-in users automatically see the guided tour after the dashboard loads. Tour completion is saved in the user profile and local storage.
- Added a seven-day **What's New (Last 7 Days)** modal backed by `APP_UPDATES`, with an unread dot in the account menu.

### v2.17.1 mobile modal ergonomics and Discover state

- Standardized mobile sheets with a 75vh height cap, fixed headers and footers, an independently scrolling body, compact filter pills, and 44×44 px close targets. Background scrolling locks while a modal is open and restores after the final modal closes.
- Discover mode chips now show a clear active state. Custom filters show their count and a one-line active summary with a Clear action that returns to Trending.

### v2.17.0 mobile-first minimalist redesign

- Replaced the crowded header with a single-line Watchlist header, centered desktop navigation, and one avatar button that opens the `#accountMenuModal` bottom sheet/popover for Profile & OTTs, theme, tour, and sign out.
- Simplified the Library controls to one list/search/filter row, removed the quick-filter strip, and moved Watchable Now, grouping, sorting, filter pills, and Manage / Batch Delete into the filter sheet.
- Redesigned Library cards around a 2:3 poster, compact OTT and rating badges, one-line title, and watched state; metadata refresh, delete, language, year, all OTTs, and synopsis now live in `#detailPreviewModal`.
- Reduced Discover to Trending, For Me, and Filter chips with a responsive two-column mobile poster grid. The mobile bottom navigation remains in place.
- Updated the guided tour to four steps: active list, Library filters, title search, and the avatar account menu.
- New modal/helper: `#accountMenuModal` and `toggleAccountMenu()`.

### v2.16.3 mobile preview and faster Discover

- Restyled `#detailPreviewModal` as a mobile bottom sheet with a compact poster and stacked synopsis/action, while retaining a centered desktop modal and backdrop dismissal.
- Added six animated poster skeletons for Discover and a compact candidate search loading row.
- Discover now renders posters immediately after `/discover` returns and fills OTT badges progressively as India provider lookups resolve.

### v2.16.1 Discover initialization fix

- Defined `initDiscoverPresets()` and use it to connect each Discover preset chip to `applyDiscoverPreset()`, preventing the DOMContentLoaded ReferenceError and restoring the 1-tap preset actions.

### v2.16.0 Modern Mobile & Web UX Polish

- Library quick-filter pills cover movie/TV type, popular India platforms, and Hindi, English, and Korean. Filters open in a responsive bottom sheet on phones and centered modal on desktop, with tappable chips and Clear All / Done actions.
- Group By defaults to **No Grouping**; **Tuck Watched at bottom** remains checked by default.
- Candidate search runs after 450 ms of typing, includes inline clear and loading affordances, and still supports Enter. Add Titles now opens bulk list/caption import in `#bulkUploadModal`.
- Replaced non-destructive browser alerts with floating `showToast` messages.
- Discover now offers one-tap Fresh on OTT, My Profile, Hindi Movies, Korean, Netflix, Prime Video, and Comedy presets, plus a custom filter sheet.
- Search, Discover, and Library posters open `#detailPreviewModal` with TMDB overview and India OTT details. Discover uses poster-first 2:3 cards with a circular add control.
- Added the fixed mobile Library / Add / Shared bottom navigation and extra dashboard bottom padding.
- New helpers and UI names: `showToast`, `openDetailPreview`, `#bulkUploadModal`, and `#detailPreviewModal`.

### v2.15.1 usability fixes

- Prevented duplicate shared-list creation with an in-progress guard and button disable; shared-list snapshots rebuild a deduplicated list picker and list panel.
- Added candidate-search and library-search clear controls. Closing the library search panel also clears its query.
- Replaced primary/secondary grouping controls with `#groupBySelect` and `#tuckWatchedToggle`, saved as `watchlist_group_by` and `watchlist_tuck_watched`. Watched titles can stay grouped at the bottom, collapsed by default.
- Added `#sharedListBanner` with the active list's invite code and copy-code/copy-link actions.

### v2.15.0 Shared/Family Watchlists — Iteration 1

- Added a `lists` collection for shared lists, each with an owner, member UIDs, and a six-character uppercase alphanumeric invite code.
- Users can create a list, join by code, copy a `?join=` invite link, leave a list, or delete a list they own. Invite links are handled after sign-in and cleaned from the address bar.
- The active-list picker switches between the private list and joined shared lists. Watchlist reads use `userId` for private items and `listId` for shared items; private reads filter out records with a `listId` field.
- New shared-list items include `listId` and show their `addedBy` attribution. Delete All is hidden and guarded while a shared list is active; deleting an owned list removes its shared titles.
- New shared-list functions: `loadSharedLists`, `createSharedList`, `joinSharedList`, `leaveOrDeleteSharedList`, and `switchActiveList`.

### v2.14.0 installable web app

- Added `manifest.json` with Watchlist Studio app identity, standalone display mode, and theme/background colors.
- Added manifest and Apple web app metadata to `index.html`; updated the page title and dashboard version badge to v2.14.0.
- Added collapsible Save as App instructions below Google Sign-In on the splash screen and in the dashboard footer beside the TMDB/JustWatch credit.

### Authentication and private libraries

- Google Sign-In gates the dashboard behind `#splashScreen` and `#appDashboard`.
- Watchlist documents are queried with `userId == currentUser.uid`. Listener cleanup prevents duplicate or stale Firestore listeners.
- New single-candidate and bulk-added documents include `userId`, `addedBy`, and watched state.

### Two-view dashboard

- **My Library** and **Add Titles** views switch through `switchView(viewName)` and synchronize `window.location.hash`.
- My Library has a compact Search / Filters / Manage / Watchable Now toolbar. Search, filters, and batch management are hidden until opened; card selection controls appear only in Manage mode.
- Grouping choices are remembered in local storage. Group By defaults to **No Grouping**, with **Tuck Watched at bottom** enabled so unwatched titles appear first.
- An empty library offers a shortcut to Add Titles.

### Candidate search and smart bulk upload

- Candidate lookup uses TMDB `/search/multi`, prioritizes exact case-insensitive title matches, and returns up to four candidates ordered by popularity.
- Candidate cards show poster, title, year, movie/TV type, language, rating, and duplicate status. Saving a candidate fetches its exact movie/TV India provider data and stores its TMDB ID.
- Smart Bulk Upload (Option A) searches each title sequentially. It auto-adds a clear winner (single result or at least 2.5 times the second result’s popularity), skips already-saved matches, reports titles not found, and queues ambiguous matches in a review panel.
- Review choices use the same candidate save flow and remove the review row after a successful add.
- The **Smart Social Text Parser** cleans messy Instagram, YouTube, WhatsApp, and Reddit captions/lists into ordered, deduplicated titles. It strips links, hashtags, emojis, bullets, common CTA lines, and trailing platform/year/language tags before users review and upload the extracted list.

### India discovery and profile preferences

- Add Titles contains an on-demand **Trending & Discover in India** panel with type, genre, language, platform, freshness, and sort controls.
- Discovery always uses TMDB India `/discover/movie` and/or `/discover/tv` queries with flat-rate availability and a minimum vote count. The default **Last 6 Months** filter uses movie digital/OTT release dates (release type 4) and TV air dates; **All-Time Popular** removes the date window.
- Platform discovery fetches the India movie provider list once per browser session, normalizes provider names, and maps each service to pipe-separated TMDB provider IDs. Results from movie and TV queries merge by the selected popularity or newest-first sort.
- Results are capped at 12 and cached by all six filters. The dashboard footer credits TMDB and JustWatch for streaming availability.
- A clickable avatar and name open **Profile & Preferences**, with checkbox groups for OTT subscriptions, preferred languages, and preferred genres.
- Profile preferences load from `users/{uid}` in Firestore and fall back to `watchlist_profile_<uid>` in local storage. Firestore permission failures leave local preferences available.
- Discover can default to **My Subscriptions** and **My Languages**. It combines provider IDs for all selected services and queries each preferred language, then interleaves and deduplicates results for balanced recommendations.
- **Watchable Now** filters the library to subscribed normalized platforms; matching cards show an “On Your OTT” marker. If no subscriptions are saved, the profile modal opens first.

### TMDB API proxy

- Browser requests to TMDB use `buildTMDBUrl(endpointPath, queryParams)` and the configured `tmdbProxyUrl`; the TMDB API key is no longer stored in `config.js` or sent by browser code.
- `worker.js` is the Cloudflare Worker reference. It restricts allowed origins and TMDB paths, reads the secret `TMDB_API_KEY` Worker variable, and forwards TMDB JSON responses with CORS headers.
- Set the Worker secret `TMDB_API_KEY` in Cloudflare so the proxy can authenticate its upstream TMDB requests.
- The configured proxy URL is `https://tmdb-proxy.shanalgr8.workers.dev`; the Worker allows the GitHub Pages origin `https://shanalpersonal-afk.github.io` and localhost/127.0.0.1 origins on any port for Live Server.

### Discover freshness and platform badges

- Six-month Discover freshness applies to every movie/TV and `my_subs`/`my_langs` query: movies use a six-month India digital release window plus a twelve-month primary-release cutoff, and TV uses a six-month first-air-date window. Queries use India availability, flat-rate streaming, popularity/newest sorting, and at least 10 votes.
- Discover tiles show India streaming platform badges. Provider results are normalized and cached on each candidate; `my_subs` prioritizes an available service from the user's subscriptions.

### v2.13.0 mobile and discovery updates

- The header wraps on narrow screens, keeps its action buttons on one line, and hides the profile name on extra-small screens while preserving the profile avatar trigger.
- Discover removes already-saved titles before display.
- Library Type, Platform, Genre, and Language filters and Discover Platform, Genre, and Language filters use compact checkbox dropdowns. Library selections survive Firestore snapshot refreshes; Discover supports multiple provider IDs, genres, and interleaved language queries.
- Discover pagination adds a **Load More** control, fetches subsequent TMDB pages, and omits titles already saved or already shown.

### Other library features

- Live search, type/platform/genre/language filters, sorting, one- and two-level collapsible grouping, watched status, metadata refresh, per-card selection, and confirmed batch deletion.
- The guided tour covers Library navigation and filters, primary grouping, candidate search, and bulk upload. It opens the relevant view/panel and restores the starting view and any panel it opened.
- Light/dark theme toggle, responsive filter drawer, real-time Firestore updates, and India platform normalization.

## 4. Key Files and Functions

### Files

- `config.js` — `window.APP_CONFIG` Firebase configuration and the Cloudflare Worker URL; it contains no TMDB API key.
- `worker.js` — Cloudflare Worker source; keeps the TMDB API key server-side and retries transient TMDB failures.
- `manifest.json` — installable web app name, launch URL, standalone display mode, and colors.
- `index.html` — splash, dashboard views, controls, modals, feedback link, and ordered classic scripts.
- `api.js` — TMDB URL and details helpers, title searches, trailers, platform aliases, and regional provider lookups.
- `store.js` — Firebase initialization, auth, public and private profiles, friendships, friend picks, shared lists, analytics, and watchlist mutations.
- `discover.js` — regional discovery, taste wizard, and in-memory AI Picks cache.
- `tour.js` — guided tour and What's New release history.
- `library.js` — Library filters, watchlist rendering, batch management, title search, and bulk import.
- `modals.js` — modal controls, Circle, watch verdicts, toasts, detail previews, and Pick Tonight.
- `app.js` — shared state, theme and view controls, and startup wiring.
- `style.css` — removed in v2.21.0 because the app does not use it.

### Key functions by file

- API: `buildTMDBUrl`, `searchTMDBCandidates`, `fetchTMDBDetails`, `fetchTMDBTrailerUrl`, `fetchTMDBTitleById`, `getActiveRegion`, `fetchWatchProviderMap`, `fetchCandidatePlatforms`.
- Store: `initializeAuthStateListener`, `setupFirebaseListener`, `loadUserProfile`, `saveUserProfile`, `saveCandidateToWatchlist`, `saveTasteSeedsAsWatched`, `joinSharedList`, `trackEvent`, `logAppError`, `openIncomingAddPreview`.
- Discover: `loadTrendingDiscover`, `loadPersonalizedRecommendations`, `loadAIPicksRecommendations`, `openTasteOnboardingModal`, `loadTastePairPage`, `resetTrendingDiscover`.
- Tour: `startWatchlistTour`, `showWatchlistTourStep`, `endWatchlistTour`, `APP_UPDATES`, `getRecentUpdates`, `openWhatsNewModal`.
- UI and library: `switchView`, `showToast`, `openDetailPreview`, `shareActivePreview`, `surpriseMe`, `getFilteredLibraryItems`, `populateFilterDropdowns`, `renderWatchlist`, `renderGroupedCards`, `renderGroupCards`, `bulkUploadItems`.
- Pick Tonight: `openPickTonightModal`, `generateTonightPicks`, `generateTonightFreshPicks`, `rerollTonightPicks`, `renderTonightWatchlistPicks`, `renderTonightFreshPicks`, `normalizeTonightCandidate`, `isTonightCandidateRenderable`, `isCandidateStreamableForUser`, `setTonightAvailabilityBadge`, `fetchTonightAvailability`, `isAlreadyInWatchlist`.
- Pick Tonight DOM IDs: `#pickTonightBtn`, `#pickTonightModal`, `#pickTonightBody`, `#tonightWatchlistSection`, `#tonightWatchlistResults`, `#tonightFreshResults`, `#rerollTonightBtn`, `#closePickTonightBtn`, `#closePickTonightBackdrop`.

## 5. Remaining Next Steps

- Pause feature work and gather real tester analytics on PlayNext, then build 📷 Photo / Screenshot-to-Watchlist.
- **Known issues.** Pick Tonight can return fewer than two fresh picks when the regional catalog is sparse, titles lack card metadata, or the available titles are already saved or dismissed. TMDB and JustWatch coverage varies by country and service.
- Verify Tonight on GitHub Pages with cold and cached profiles, all four regions, both deep-link types, and a 500-title Library. Measure warm first-render latency on a phone and deploy the updated Worker for the compressed AI prompt.
- Verify shared list access and verdict writes with real testers. Observe Firebase Analytics and `errorLogs`.


## 6. Working Rules

- Keep the app in vanilla browser JavaScript with Firebase compat scripts and Tailwind CDN; do not introduce Node.js, npm build steps, React, or ES module imports.
- Work incrementally and keep changes easy to review.
- Preserve the splash screen and Google Sign-In flow unless a task explicitly requests a change.
