// Firebase setup, user profiles, shared lists, and watchlist changes.

// Firebase setup uses the compat scripts already loaded by the page.
const firebaseConfig = window.APP_CONFIG?.firebaseConfig;
if (typeof firebase !== 'undefined' && firebaseConfig && firebase.apps.length === 0) firebase.initializeApp(firebaseConfig);
const firebaseReady = typeof firebase !== 'undefined' && firebase.apps.length > 0;
const db = firebaseReady ? firebase.firestore() : null;
if (db) db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
const auth = firebaseReady ? firebase.auth() : null;
const GOOGLE_SIGN_IN_BROWSER_TIP = 'If you opened this inside WhatsApp or Instagram, tap ⋯ → Open in Safari / Chrome to sign in.';
let analytics = null;
let appErrorLogsThisSession = 0;
const APP_ERROR_SESSION_KEY = 'watchlist_app_error_count_v2';
try { appErrorLogsThisSession = Number(sessionStorage.getItem(APP_ERROR_SESSION_KEY)) || 0; } catch (error) { /* Keep the in-memory cap if session storage is blocked. */ }
try {
    if (firebaseReady && firebase.analytics && firebaseConfig?.measurementId) analytics = firebase.analytics();
} catch (error) {
    analytics = null;
}

// Send a browser analytics event without interrupting the app if analytics is unavailable.
function trackEvent(eventName, params = {}) {
    try { analytics?.logEvent(eventName, params); } catch (error) { /* Analytics is optional. */ }
}

// Save up to five signed-in browser errors per page session for troubleshooting.
function logAppError(source, error) {
    if (!currentUser || !db || appErrorLogsThisSession >= 5) return;
    appErrorLogsThisSession += 1;
    try { sessionStorage.setItem(APP_ERROR_SESSION_KEY, String(appErrorLogsThisSession)); } catch (storageError) { /* Keep the in-memory cap for this page. */ }
    const message = String(error?.message || error?.reason?.message || error?.reason || error || 'Unknown browser error');
    try {
        db.collection('errorLogs').add({
            message,
            source: String(source || 'unknown'),
            version: 'v2.25.2',
            userAgent: navigator.userAgent,
            uid: currentUser.uid,
            timestamp: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(() => { /* Error logging must never interrupt the app. */ });
    } catch (loggingError) {
        /* Ignore logging failures so the original browser error stays primary. */
    }
}

window.addEventListener('error', event => logAppError('window.error', event.error || event.message));
window.addEventListener('unhandledrejection', event => logAppError('unhandledrejection', event.reason));

// Keep the existing Google sign-in gate and handle shared list and title links after sign-in.
function initializeAuthStateListener() {
    if (isInAppBrowser()) showGoogleSignInMessage(GOOGLE_SIGN_IN_BROWSER_TIP);
    if (!auth) return;
    auth.onAuthStateChanged(user => {
        const splash = document.getElementById('splashScreen');
        const dashboard = document.getElementById('appDashboard');
        if (user) {
            if (currentUser?.uid !== user.uid) {
                clearCircleSubscriptions();
                closeSharedListsModal();
                closeWatchVerdictModal();
                closeDetailPreview();
                resetTonightHome();
                clearTonightListListeners();
                currentWatchlistItems = [];
                activeListId = 'personal';
                userSharedLists = [];
            }
            currentUser = user;
            if (splash) splash.classList.add('hidden');
            if (dashboard) dashboard.classList.remove('hidden');
            document.getElementById('userNameDisplay').textContent = user.displayName || user.email;
            if (user.photoURL) document.getElementById('userAvatar').src = user.photoURL;
            setupFirebaseListener();
            switchView('tonight');
            loadSharedLists();
            syncPublicProfile().catch(error => logAppError('public_profile_sync', error));
            loadFriendships();
            loadIncomingFriendPicks();
            const params = new URLSearchParams(window.location.search);
            const addCode = params.get('add');
            if (addCode) {
                const cleanUrl = new URL(window.location.href);
                cleanUrl.searchParams.delete('add');
                window.history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
                userProfileLoadPromise.then(() => {
                    if (currentUser?.uid === user.uid) openIncomingAddPreview(addCode);
                });
            }
            const joinCode = new URLSearchParams(window.location.search).get('join');
            if (joinCode) {
                const cleanUrl = new URL(window.location.href);
                cleanUrl.searchParams.delete('join');
                window.history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
                joinSharedList(joinCode).then(joined => {
                    if (joined && currentUser?.uid === user.uid) switchView('library');
                });
            }
        } else {
            currentUser = null;
            clearCircleSubscriptions();
            clearTonightListListeners();
            resetTonightHome();
            if (unsubscribeWatchlist) { unsubscribeWatchlist(); unsubscribeWatchlist = null; }
            if (unsubscribeSharedLists) { unsubscribeSharedLists(); unsubscribeSharedLists = null; }
            userSharedLists = [];
            activeListId = 'personal';
            closeSharedListsModal();
            closeSharedListConfirmModal();
            closeWatchVerdictModal();
            closeDetailPreview();
            renderSharedLists();
            updateActiveListControls();
            currentWatchlistItems = [];
            selectedDocIds.clear();
            renderWatchlist();
            renderFriendsActivityFeed();
            if (splash) splash.classList.remove('hidden');
            if (dashboard) dashboard.classList.add('hidden');
        }
    });
}

// Resolve a shared title link and open the normal add-to-watchlist preview.
async function openIncomingAddPreview(value) {
    const match = /^(movie|tv):(\d+)$/.exec(String(value || ''));
    if (!match) { showToast('This shared title link is not valid.', 'error'); return; }
    try {
        const candidate = await fetchTMDBTitleById(match[1], match[2]);
        Object.assign(candidate, await fetchCandidatePlatforms(candidate.mediaType, candidate.id));
        openDetailPreview(candidate, false);
    } catch (error) {
        showToast('Could not open the shared title.', 'error');
    }
}

function getUserProfileStorageKey(uid = currentUser?.uid) {
    return `watchlist_profile_${uid || 'guest'}`;
}

function normalizeUserProfile(profile) {
    const source = profile && typeof profile === 'object' ? profile : {};
    const { code: region, otts } = getRegionConfig(source.region);
    return {
        region,
        subscriptions: Array.isArray(source.subscriptions) ? [...new Set(source.subscriptions.filter(value => otts.includes(value)))] : [],
        languages: Array.isArray(source.languages) ? [...new Set(source.languages.filter(value => Object.prototype.hasOwnProperty.call(LANGUAGE_NAMES, value)))] : [],
        genres: Array.isArray(source.genres) ? [...new Set(source.genres.filter(value => Object.prototype.hasOwnProperty.call(TRENDING_GENRE_IDS, value)))] : [],
        dismissedIds: Array.isArray(source.dismissedIds) ? [...new Set(source.dismissedIds.map(String))] : [],
        dismissedTitles: Array.isArray(source.dismissedTitles) ? [...new Set(source.dismissedTitles.map(value => String(value || '').trim()).filter(Boolean))] : [],
        dismissedItems: Array.isArray(source.dismissedItems) ? source.dismissedItems
            .filter(item => item && item.id != null && (item.mediaType === 'movie' || item.mediaType === 'tv'))
            .map(item => ({
                id: String(item.id),
                mediaType: item.mediaType,
                title: String(item.title || '').trim(),
                year: String(item.year || 'N/A').split('-')[0]
            })) : [],
        hasCompletedTour: source.hasCompletedTour === true,
        hasCompletedTasteOnboarding: source.hasCompletedTasteOnboarding === true,
        tasteSeedMovies: Array.isArray(source.tasteSeedMovies) ? source.tasteSeedMovies.filter(seed => seed && seed.id && (seed.mediaType === 'movie' || seed.mediaType === 'tv')).map(seed => ({ id: seed.id, mediaType: seed.mediaType, title: String(seed.title || ''), poster: seed.poster || null })) : []
    };
}

function getUserSubscriptions() {
    return currentUser && userProfileUid === currentUser.uid ? userProfile.subscriptions : [];
}

async function loadUserProfile() {
    if (!currentUser) return;
    const uid = currentUser.uid;
    let localProfile;
    try {
        localProfile = normalizeUserProfile(JSON.parse(localStorage.getItem(getUserProfileStorageKey(uid)) || '{}'));
    } catch (error) {
        localProfile = normalizeUserProfile(null);
    }
    if (!currentUser || currentUser.uid !== uid) return;
    const regionChanged = userProfileUid !== uid || getActiveRegion() !== localProfile.region;
    userProfile = localProfile;
    userProfileUid = uid;
    if (regionChanged) refreshRegionViews();
    else {
        applyProfileDefaultsToDiscover();
        updateWatchableNowButton();
        renderWatchlist();
    }

    try {
        if (db) {
            const snapshot = await db.collection('users').doc(uid).get();
            if (currentUser?.uid === uid && snapshot.exists) {
                const previousRegion = getActiveRegion();
                userProfile = normalizeUserProfile({ ...userProfile, ...snapshot.data() });
                if (getActiveRegion() !== previousRegion) refreshRegionViews();
                try { localStorage.setItem(getUserProfileStorageKey(uid), JSON.stringify(userProfile)); } catch (error) { /* Keep the Firestore profile in memory. */ }
            }
        }
    } catch (error) {
        // Profile reads may be blocked until Firestore rules are configured; local preferences still work.
    }
    if (currentUser?.uid === uid) {
        applyProfileDefaultsToDiscover();
        updateWatchableNowButton();
        renderWatchlist();
        updateTonightHome();
        const tourDoneLocally = localStorage.getItem(`watchlist_tour_done_${uid}`) === 'true';
        const tasteDoneLocally = localStorage.getItem(`watchlist_taste_done_${uid}`) === 'true';
        if (!userProfile.hasCompletedTour && !tourDoneLocally) {
            window.setTimeout(() => { if (currentUser?.uid === uid && !userProfile.hasCompletedTour) startWatchlistTour(); }, 600);
        } else {
            if (!userProfile.hasCompletedTour && tourDoneLocally) {
                userProfile.hasCompletedTour = true;
                persistUserProfileSilently();
            }
            if (!userProfile.hasCompletedTasteOnboarding && !tasteDoneLocally) {
                window.setTimeout(() => { if (currentUser?.uid === uid && userProfile.hasCompletedTour && !userProfile.hasCompletedTasteOnboarding) openTasteOnboardingModal(); }, 600);
            }
        }
    }
}

async function openProfileModal() {
    if (currentUser && userProfileUid !== currentUser.uid) {
        userProfileLoadPromise = loadUserProfile();
        await userProfileLoadPromise;
    } else {
        await userProfileLoadPromise;
    }
    const profile = userProfileUid === currentUser?.uid ? userProfile : normalizeUserProfile(null);
    const regionSelect = document.getElementById('profileRegionSelect');
    let selectedRegion = profile.region;
    const subscriptionDrafts = new Map();
    regionSelect.value = selectedRegion;
    renderRegionSubscriptions(selectedRegion, profile.subscriptions);
    regionSelect.onchange = () => {
        const checkedServices = [...document.querySelectorAll('#profileSubscriptionOptions input:checked')]
            .map(input => input.dataset.profileValue);
        subscriptionDrafts.set(selectedRegion, checkedServices);
        selectedRegion = regionSelect.value;
        renderRegionSubscriptions(selectedRegion, subscriptionDrafts.get(selectedRegion) || checkedServices);
    };
    const hiddenCount = document.getElementById('hiddenRecommendationsCount');
    if (hiddenCount) hiddenCount.textContent = String(profile.dismissedIds.length);
    document.querySelectorAll('#profileModal [data-profile-group]').forEach(input => {
        input.checked = profile[input.dataset.profileGroup]?.includes(input.dataset.profileValue) || false;
    });
    showModal('profileModal');
}

function closeProfileModal() {
    hideModal('profileModal');
    pendingWatchableActivation = false;
}

async function saveUserProfile() {
    if (!currentUser) return;
    const uid = currentUser.uid;
    const profile = {
        ...userProfile,
        region: document.getElementById('profileRegionSelect').value,
        subscriptions: [],
        languages: [],
        genres: []
    };
    document.querySelectorAll('#profileModal [data-profile-group]:checked').forEach(input => {
        profile[input.dataset.profileGroup].push(input.dataset.profileValue);
    });
    userProfile = normalizeUserProfile(profile);
    userProfileUid = uid;
    try { localStorage.setItem(getUserProfileStorageKey(uid), JSON.stringify(userProfile)); } catch (error) { console.warn('Could not save profile preferences in local storage.', error); }
    const shouldEnableWatchableNow = pendingWatchableActivation;
    hideModal('profileModal');
    if (shouldEnableWatchableNow) onlyWatchableNow = userProfile.subscriptions.length > 0;
    else if (userProfile.subscriptions.length === 0) onlyWatchableNow = false;
    pendingWatchableActivation = false;
    refreshRegionViews(true);
    await persistUserProfileSilently();
}

function refreshRegionViews(reloadDiscover = false) {
    trendingCache.clear();
    aiPicksCache.clear();
    trendingLoadToken += 1;
    const region = getActiveRegion();
    fetchWatchProviderMap(region);
    const heading = document.getElementById('trendingRegionHeading');
    if (heading) heading.textContent = `🔥 Trending & Discover in ${getRegionConfig(region).countryName}`;
    renderDiscoverPlatformFilters();
    populateFilterDropdowns();
    applyProfileDefaultsToDiscover();
    updateWatchableNowButton();
    renderWatchlist();
    updateTonightHome();
    const panel = document.getElementById('trendingPanel');
    if (panel?.open && (reloadDiscover || !document.getElementById('addView')?.classList.contains('hidden'))) {
        resetTrendingDiscover();
    } else {
        document.getElementById('discoverFreshnessNote')?.classList.add('hidden');
        document.getElementById('trendingShelf')?.replaceChildren();
        document.getElementById('loadMoreTrendingBtn')?.classList.add('hidden');
        const loadButton = document.getElementById('loadTrendingBtn');
        if (loadButton) loadButton.disabled = false;
    }
}

async function persistUserProfileSilently() {
    if (!currentUser || userProfileUid !== currentUser.uid) return;
    const uid = currentUser.uid;
    userProfile = normalizeUserProfile(userProfile);
    try { localStorage.setItem(getUserProfileStorageKey(uid), JSON.stringify(userProfile)); } catch (error) { /* Keep the current profile in memory. */ }
    try { if (db) await db.collection('users').doc(uid).set(userProfile, { merge: true }); } catch (error) { /* Local storage remains available. */ }
}

function isInAppBrowser() {
    return /FBAN|FBAV|Instagram|WhatsApp/i.test(navigator.userAgent);
}

function showGoogleSignInMessage(message) {
    const status = document.getElementById('googleSignInMessage');
    if (status) status.textContent = message;
}

async function loginWithGoogle() {
    const inAppBrowser = isInAppBrowser();
    if (!auth) {
        showGoogleSignInMessage(inAppBrowser ? GOOGLE_SIGN_IN_BROWSER_TIP : 'Google sign-in is unavailable. Refresh the page and try again.');
        return;
    }

    showGoogleSignInMessage(inAppBrowser ? GOOGLE_SIGN_IN_BROWSER_TIP : '');
    try {
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        // Open the popup directly from the sign-in click so the browser can allow it.
        await auth.signInWithPopup(provider);
    } catch (error) {
        if (inAppBrowser || error.code === 'auth/popup-blocked' ||
            error.code === 'auth/operation-not-supported-in-this-environment' ||
            /webview|embedded browser|disallowed[_ -]useragent|missing initial state/i.test(error.message)) {
            showGoogleSignInMessage(GOOGLE_SIGN_IN_BROWSER_TIP);
            return;
        }
        console.error('Google sign-in failed', error);
        showGoogleSignInMessage('Google sign-in could not finish. Please try again.');
    }
}

function logoutUser() {
    if (auth) auth.signOut();
}

// Publish the display fields used by the signed-in Circle directory.
async function syncPublicProfile() {
    if (!db || !currentUser) return;
    const { uid, displayName, photoURL } = currentUser;
    const name = displayName || 'User';
    await db.collection('publicProfiles').doc(uid).set({ uid, name, nameLower: name.toLowerCase(), photoURL: photoURL || '' });
}

async function searchPublicProfiles(query) {
    const uid = currentUser?.uid;
    const prefix = query.trim().toLowerCase();
    if (!db || !uid || !prefix) return [];
    const snapshot = await db.collection('publicProfiles').orderBy('nameLower')
        .where('nameLower', '>=', prefix).where('nameLower', '<=', `${prefix}\uf8ff`).limit(10).get();
    if (currentUser?.uid !== uid) return [];
    return snapshot.docs.filter(doc => doc.id !== uid).map(doc => {
        const { name, photoURL } = doc.data();
        return { uid: doc.id, name, photoURL };
    });
}

// One document per pair keeps requests mutual when both people send at once.
let unsubscribeFriendships = null;
let unsubscribeIncomingFriendPicks = null;
let incomingFriendPicks = [];
const friendshipsById = new Map();
const acceptedFriendUids = new Set();
let friendPickBackfillSession = { synced: new Set(), pending: new Set() };

function getFriendshipPairId(uidA, uidB) {
    return [uidA, uidB].sort().join('_');
}

function getOtherFriendProfile(friendship) {
    const uid = friendship.users.find(memberUid => memberUid !== currentUser?.uid);
    const profile = friendship.userProfiles?.[uid];
    return { uid, name: String(profile?.name || 'User'), photoURL: profile?.photoURL };
}

function getAcceptedFriendProfiles() {
    return [...friendshipsById.values()].filter(friendship => friendship.status === 'accepted')
        .map(getOtherFriendProfile).sort((a, b) => a.name.localeCompare(b.name));
}

function clearCircleSubscriptions() {
    unsubscribeFriendships?.();
    unsubscribeIncomingFriendPicks?.();
    unsubscribeFriendships = null;
    unsubscribeIncomingFriendPicks = null;
    friendshipsById.clear();
    acceptedFriendUids.clear();
    friendPickBackfillSession = { synced: new Set(), pending: new Set() };
    incomingFriendPicks = [];
    document.getElementById('friendshipsStatus').textContent = '';
    renderCircleFriends();
    clearSelectedSharedListFriendProfiles();
}

function loadFriendships() {
    unsubscribeFriendships?.();
    const uid = currentUser.uid;
    const updateFriendships = (docs, message = '') => {
        friendshipsById.clear();
        acceptedFriendUids.clear();
        docs.forEach(doc => {
            const data = doc.data();
            if (!Array.isArray(data.users) || data.users.length !== 2 || !data.users.includes(uid)) return;
            const friendship = { ...data, id: doc.id };
            friendshipsById.set(doc.id, friendship);
            if (friendship.status === 'accepted') acceptedFriendUids.add(getOtherFriendProfile(friendship).uid);
        });
        renderCircleFriends();
        renderCreateSharedListFriendPills();
        renderSharedLists();
        document.getElementById('friendshipsStatus').textContent = message;
        renderWatchVerdictAudience();
        updateTonightHome();
    };
    const unsubscribe = db.collection('friendships').where('users', 'array-contains', uid)
        .onSnapshot({ includeMetadataChanges: true }, snapshot => {
            if (currentUser?.uid !== uid || unsubscribeFriendships !== unsubscribe) return;
            updateFriendships(snapshot.docs);
            if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) {
                void backfillAllFriendsPicks(acceptedFriendUids);
            }
        }, error => {
            if (currentUser?.uid !== uid || unsubscribeFriendships !== unsubscribe) return;
            updateFriendships([], 'Could not load friendships.');
            logAppError('friendships_listener', error);
        });
    unsubscribeFriendships = unsubscribe;
}

async function sendFriendRequest(targetUser) {
    const user = currentUser;
    if (!db || !user || !targetUser?.uid || targetUser.uid === user.uid) return;
    if (currentUser?.uid !== user.uid) return;
    const pair = [currentUser.uid, targetUser.uid].sort();
    const ref = db.collection("friendships").doc(getFriendshipPairId(...pair));
    await ref.set({
        users: pair,
        status: "pending",
        requestedBy: currentUser.uid,
        userProfiles: {
            [currentUser.uid]: { name: currentUser.displayName || "User", photoURL: currentUser.photoURL || "" },
            [targetUser.uid]: { name: targetUser.name || "User", photoURL: targetUser.photoURL || "" }
        },
        updatedAt: Date.now()
    });
}

async function acceptFriendRequest(pairId) {
    const uid = currentUser?.uid;
    if (!db || !uid) return;
    const ref = db.collection('friendships').doc(pairId);
    const session = friendPickBackfillSession;
    const friendUid = await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const data = snapshot.data();
        if (currentUser?.uid !== uid || data?.status !== 'pending' || !data.users.includes(uid) || data.requestedBy === uid) {
            throw new Error('This friend request is no longer available.');
        }
        transaction.update(ref, { status: 'accepted', updatedAt: Date.now() });
        return data.users.find(userUid => userUid !== uid);
    });
    if (currentUser?.uid === uid && friendPickBackfillSession === session && friendUid) {
        void backfillAllFriendsPicks(new Set([...acceptedFriendUids, friendUid]), pairId);
    }
}

async function removeFriendship(pairId) {
    const uid = currentUser?.uid;
    const friendship = friendshipsById.get(pairId);
    if (!db || !uid || !friendship) return;
    const name = getOtherFriendProfile(friendship).name || 'this user';
    const message = friendship.status === 'accepted' ? `Remove ${name} from your friends?`
        : friendship.requestedBy === uid ? `Cancel your friend request to ${name}?` : `Decline the friend request from ${name}?`;
    if (!window.confirm(message)) return;
    const ref = db.collection('friendships').doc(pairId);
    await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (currentUser?.uid !== uid || !snapshot.exists) return;
        const data = snapshot.data();
        if (!data.users.includes(uid) || data.status !== friendship.status || data.requestedBy !== friendship.requestedBy || data.updatedAt !== friendship.updatedAt) {
            throw new Error('This friendship changed. Check the new status and try again.');
        }
        transaction.delete(ref);
    });
}

function loadIncomingFriendPicks() {
    unsubscribeIncomingFriendPicks?.();
    const uid = currentUser.uid;
    const unsubscribe = db.collection('friendPicks').where('audience', 'array-contains', uid).onSnapshot(snapshot => {
        if (currentUser?.uid !== uid || unsubscribeIncomingFriendPicks !== unsubscribe) return;
        incomingFriendPicks = snapshot.docs.map(doc => doc.data());
        updateTonightHome();
    }, error => {
        if (currentUser?.uid !== uid || unsubscribeIncomingFriendPicks !== unsubscribe) return;
        incomingFriendPicks = [];
        updateTonightHome();
        logAppError('friend_picks_listener', error);
    });
    unsubscribeIncomingFriendPicks = unsubscribe;
}

// Extend only picks the sender explicitly shared with All Friends.
async function backfillAllFriendsPicks(friendUids, justAcceptedPairId) {
    const uid = currentUser?.uid;
    if (!db || !uid) return;
    const session = friendPickBackfillSession;
    const unsynced = [...friendUids].filter(friendUid =>
        friendUid && friendUid !== uid && !session.synced.has(friendUid) && !session.pending.has(friendUid));
    if (!unsynced.length) return;
    unsynced.forEach(friendUid => session.pending.add(friendUid));

    try {
        const snapshot = await db.collection('friendPicks').where('fromUid', '==', uid).get();
        if (currentUser?.uid !== uid || friendPickBackfillSession !== session || snapshot.metadata.fromCache) return;
        // The acceptance transaction can finish before the friendship listener catches up.
        const isEligible = friendUid => {
            const justAccepted = friendshipsById.get(justAcceptedPairId);
            return acceptedFriendUids.has(friendUid) ||
                (justAccepted?.status === 'pending' && justAccepted.users.includes(friendUid));
        };
        let eligible = unsynced.filter(isEligible);
        const updates = snapshot.docs.map(doc => ({ ref: doc.ref, data: doc.data() }))
            .filter(({ data }) => data.shareScope === 'all_friends')
            .map(({ ref, data }) => ({
                ref, missingUids: eligible.filter(friendUid => !data.audience?.includes(friendUid))
            }))
            .filter(({ missingUids }) => missingUids.length);
        for (let start = 0; start < updates.length; start += 500) {
            if (currentUser?.uid !== uid || friendPickBackfillSession !== session) return;
            eligible = eligible.filter(isEligible);
            if (!eligible.length) return;
            const recipients = new Set(eligible);
            const batch = db.batch();
            updates.slice(start, start + 500).forEach(({ ref, missingUids }) => {
                const audience = missingUids.filter(friendUid => recipients.has(friendUid));
                if (audience.length) {
                    batch.update(ref, { audience: firebase.firestore.FieldValue.arrayUnion(...audience) });
                }
            });
            await batch.commit();
        }
        eligible.forEach(friendUid => session.synced.add(friendUid));
    } catch (error) {
        if (currentUser?.uid === uid && friendPickBackfillSession === session) {
            logAppError('friend_picks_backfill', error);
        }
    } finally {
        unsynced.forEach(friendUid => session.pending.delete(friendUid));
    }
}

// Stage a pick alongside the watched update when a batch is provided.
async function publishFriendPick(item, stars, note, audienceUids, shareScope = 'selected', batch = null) {
    const user = currentUser;
    if (!db || !user) throw new Error('Sign in before sharing a pick.');
    if (shareScope !== 'all_friends' && shareScope !== 'selected') throw new Error('Choose a sharing audience.');
    const audience = [...new Set(shareScope === 'all_friends' ? acceptedFriendUids : audienceUids)];
    if (!audience.length || audience.some(uid => !acceptedFriendUids.has(uid))) {
        throw new Error('Choose friends who can receive this pick.');
    }
    const { platforms, freePlatforms } = getTonightStreamingOptions(item);
    const pick = {
        fromUid: user.uid,
        fromName: user.displayName || 'User',
        tmdbId: item.tmdbId || item.id || null,
        mediaType: item.mediaType || item.type || 'movie',
        title: item.title || 'Untitled',
        poster: item.poster || null,
        year: item.year ?? 'N/A',
        rating: item.rating ?? 'N/A',
        genre: item.genre || 'General',
        language: item.language || 'Unknown Language',
        platforms,
        freePlatforms,
        stars,
        note: note.trim().slice(0, 120),
        audience,
        shareScope,
        createdAt: Date.now()
    };
    const collection = db.collection('friendPicks');
    if (batch) batch.set(collection.doc(), pick);
    else await collection.add(pick);
}

// Keep a display profile on the list so members can identify each other.
function getSharedListMemberProfile(user) {
    return { name: user.displayName || user.name || user.email || 'User', photoURL: user.photoURL || '' };
}

function getActiveSharedList() {
    return userSharedLists.find(list => list.id === activeListId);
}

function loadSharedLists() {
    if (unsubscribeSharedLists) {
        unsubscribeSharedLists();
        unsubscribeSharedLists = null;
    }
    if (!db || !currentUser) return;
    const user = currentUser;
    const pendingProfileBackfills = new Set();
    unsubscribeSharedLists = db.collection('lists')
        .where('members', 'array-contains', user.uid)
        .onSnapshot(snapshot => {
            if (currentUser?.uid !== user.uid) return;
            userSharedLists = [];
            const seenListIds = new Set();
            snapshot.docs.forEach(doc => {
                if (seenListIds.has(doc.id)) return;
                seenListIds.add(doc.id);
                const list = { id: doc.id, ...doc.data() };
                if (!list.memberProfiles?.[user.uid] && !pendingProfileBackfills.has(doc.id)) {
                    pendingProfileBackfills.add(doc.id);
                    doc.ref.update({ [`memberProfiles.${user.uid}`]: getSharedListMemberProfile(user) })
                        .catch(error => logAppError('shared_list_member_profile', error))
                        .finally(() => pendingProfileBackfills.delete(doc.id));
                }
                userSharedLists.push(list);
            });
            if (activeListId !== 'personal' && !getActiveSharedList()) switchActiveList('personal');
            updateActiveListControls();
            renderSharedLists();
            renderFriendsActivityFeed();
            updateTonightHome();
        }, error => {
            console.error('Could not load shared lists.', error);
            const status = document.getElementById('sharedListsStatus');
            if (status) status.textContent = 'Shared lists could not be loaded. Check your Firestore access rules.';
        });
}

async function createSharedList() {
    const nameInput = document.getElementById('newSharedListName');
    const createButton = document.getElementById('createSharedListBtn');
    const status = document.getElementById('sharedListsStatus');
    const name = nameInput?.value.trim();
    if (isCreatingList || !currentUser || !db) return;
    if (!name) {
        if (status) status.textContent = 'Enter a name for your shared list.';
        return;
    }
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let inviteCode = '';
    if (window.crypto?.getRandomValues) {
        const randomValues = new Uint32Array(6);
        window.crypto.getRandomValues(randomValues);
        inviteCode = [...randomValues].map(value => alphabet[value % alphabet.length]).join('');
    } else {
        inviteCode = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    }
    isCreatingList = true;
    if (createButton) createButton.disabled = true;
    try {
        const user = currentUser;
        const invitedProfiles = getSelectedSharedListFriendProfiles();
        const list = {
            name,
            ownerId: user.uid,
            inviteCode,
            members: [user.uid, ...invitedProfiles.map(profile => profile.uid)],
            memberProfiles: {
                [user.uid]: getSharedListMemberProfile(user),
                ...Object.fromEntries(invitedProfiles.map(profile => [profile.uid, getSharedListMemberProfile(profile)]))
            }
        };
        const listRef = await db.collection('lists').add(list);
        if (currentUser?.uid !== user.uid) return;
        if (!userSharedLists.some(list => list.id === listRef.id)) {
            userSharedLists.push({ id: listRef.id, ...list });
        }
        updateActiveListControls();
        renderSharedLists();
        nameInput.value = '';
        clearSelectedSharedListFriendProfiles();
        if (status) status.textContent = 'Shared list created.';
        switchActiveList(listRef.id);
    } catch (error) {
        console.error('Could not create shared list.', error);
        if (status) status.textContent = 'Could not create the list. Check your Firestore access rules.';
    } finally {
        isCreatingList = false;
        if (createButton) createButton.disabled = false;
    }
}

// Add an accepted friend directly to a shared list.
async function addFriendToSharedList(listId, friendProfile) {
    const user = currentUser;
    const list = userSharedLists.find(entry => entry.id === listId);
    const friend = getAcceptedFriendProfiles().find(profile => profile.uid === friendProfile?.uid);
    if (!db || !user || !list || !friend ||
        (list.ownerId !== user.uid && !list.members?.includes(user.uid))) {
        throw new Error('This friend cannot be added to the list.');
    }
    if (list.members?.includes(friend.uid)) return;
    await db.collection('lists').doc(listId).update({
        members: firebase.firestore.FieldValue.arrayUnion(friend.uid),
        [`memberProfiles.${friend.uid}`]: getSharedListMemberProfile(friend)
    });
    if (currentUser?.uid === user.uid) showToast(`Added ${friend.name} to ${list.name || 'Shared List'}`);
}

async function joinSharedList(code) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const status = document.getElementById('sharedListsStatus');
    if (!currentUser || !db) return;
    const user = currentUser;
    if (!/^[A-Z0-9]{6}$/.test(cleanCode)) {
        if (status) status.textContent = 'Enter a valid six-character invite code.';
        return;
    }
    try {
        const snapshot = await db.collection('lists').where('inviteCode', '==', cleanCode).limit(1).get();
        if (currentUser?.uid !== user.uid) return;
        if (snapshot.empty) {
            if (status) status.textContent = 'No shared list was found for that code.';
            return;
        }
        const listDoc = snapshot.docs[0];
        const profile = getSharedListMemberProfile(user);
        await listDoc.ref.update({
            members: firebase.firestore.FieldValue.arrayUnion(user.uid),
            [`memberProfiles.${user.uid}`]: profile
        });
        if (currentUser?.uid !== user.uid) return;
        const list = userSharedLists.find(entry => entry.id === listDoc.id) || listDoc.data();
        const joinedList = {
            ...list,
            id: listDoc.id,
            members: [...new Set([...(list.members || []), user.uid])],
            memberProfiles: { ...list.memberProfiles, [user.uid]: profile }
        };
        userSharedLists = [...userSharedLists.filter(list => list.id !== listDoc.id), joinedList];
        updateActiveListControls();
        renderSharedLists();
        document.getElementById('joinInviteCodeInput').value = '';
        if (status) status.textContent = `Joined ${listDoc.data().name || 'shared list'}.`;
        trackEvent('shared_list_joined', { list_id: listDoc.id });
        switchActiveList(listDoc.id);
        return true;
    } catch (error) {
        console.error('Could not join shared list.', error);
        if (status) status.textContent = 'Could not join the list. Check your Firestore access rules.';
    }
}

function leaveOrDeleteSharedList(listId) {
    const list = userSharedLists.find(item => item.id === listId);
    if (!db || !currentUser || !list) return;
    const isOwner = list.ownerId === currentUser.uid;
    pendingSharedListActionId = listId;
    document.getElementById('sharedListConfirmTitle').textContent = isOwner ? 'Delete shared list?' : 'Leave shared list?';
    document.getElementById('sharedListConfirmMessage').textContent = isOwner
        ? 'This removes the list and all its titles. This cannot be undone.'
        : 'You will no longer see this shared list. You can join again with its invite code.';
    document.getElementById('confirmSharedListActionBtn').textContent = isOwner ? 'Delete List' : 'Leave List';
    showModal('sharedListConfirmModal');
}

async function confirmLeaveOrDeleteSharedList() {
    const listId = pendingSharedListActionId;
    const list = userSharedLists.find(item => item.id === listId);
    if (!db || !currentUser || !list) return closeSharedListConfirmModal();
    const isOwner = list.ownerId === currentUser.uid;
    closeSharedListConfirmModal();
    try {
        if (isOwner) {
            const snapshot = await db.collection('watchlist').where('listId', '==', listId).get();
            for (let start = 0; start < snapshot.docs.length; start += 500) {
                const batch = db.batch();
                snapshot.docs.slice(start, start + 500).forEach(doc => batch.delete(doc.ref));
                await batch.commit();
            }
            await db.collection('lists').doc(listId).delete();
        } else {
            await db.collection('lists').doc(listId).update({
                members: firebase.firestore.FieldValue.arrayRemove(currentUser.uid),
                [`memberProfiles.${currentUser.uid}`]: firebase.firestore.FieldValue.delete()
            });
        }
        if (activeListId === listId) switchActiveList('personal');
    } catch (error) {
        console.error('Could not update shared list membership.', error);
        const status = document.getElementById('sharedListsStatus');
        if (status) status.textContent = 'Could not update this list. Check your Firestore access rules.';
    }
}

function closeSharedListConfirmModal() {
    pendingSharedListActionId = null;
    hideModal('sharedListConfirmModal');
}

function switchActiveList(listId) {
    const isAvailable = listId === 'personal' || userSharedLists.some(list => list.id === listId);
    if (activeListId !== (isAvailable ? listId : 'personal')) {
        currentWatchlistItems = [];
        closeWatchVerdictModal();
        closeDetailPreview();
    }
    activeListId = isAvailable ? listId : 'personal';
    updateActiveListControls();
    selectedDocIds.clear();
    renderWatchlist();
    renderFriendsActivityFeed();
    setupFirebaseListener();
    updateTonightHome();
}

function updateActiveListControls() {
    const picker = document.getElementById('activeListSelect');
    if (picker) {
        picker.replaceChildren();
        const personalOption = document.createElement('option');
        personalOption.value = 'personal';
        personalOption.textContent = '👤 My Private List';
        picker.appendChild(personalOption);
        userSharedLists.forEach(list => {
            const option = document.createElement('option');
            option.value = list.id;
            option.textContent = `👨‍👩‍👧‍👦 ${list.name || 'Shared List'}`;
            picker.appendChild(option);
        });
        picker.value = activeListId;
    }
    const activeList = getActiveSharedList();
    const badge = document.getElementById('addingTargetBadge');
    if (badge) badge.textContent = activeList ? `Adding to: 👨‍👩‍👧‍👦 ${activeList.name || 'Shared List'}` : 'Adding to: 👤 My Private List';
    const banner = document.getElementById('sharedListBanner');
    const bannerText = document.getElementById('sharedListBannerText');
    if (banner) banner.classList.toggle('hidden', !activeList);
    if (bannerText && activeList) bannerText.textContent = `Code: ${activeList.inviteCode || 'Unavailable'}`;
    document.getElementById('deleteAllBtn')?.classList.toggle('hidden', activeListId !== 'personal');
}

async function copyActiveSharedListValue(kind) {
    const list = userSharedLists.find(item => item.id === activeListId);
    if (!list) return;
    const value = kind === 'link'
        ? `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(list.inviteCode || '')}`
        : list.inviteCode || '';
    try {
        await navigator.clipboard.writeText(value);
        showToast(kind === 'link' ? 'Invite link copied.' : 'Invite code copied.');
    } catch (error) {
        showToast('Clipboard access is unavailable in this browser.', 'error');
    }
}

function renderSharedLists() {
    const container = document.getElementById('sharedListsContainer');
    if (!container) return;
    container.replaceChildren();
    if (!userSharedLists.length) {
        const empty = document.createElement('p');
        empty.className = 'rounded-lg bg-slate-50 dark:bg-slate-950 p-3 text-xs text-slate-500 dark:text-slate-400';
        empty.textContent = 'You have not joined any shared lists yet.';
        container.appendChild(empty);
        return;
    }
    const acceptedFriends = getAcceptedFriendProfiles();
    userSharedLists.forEach(list => {
        const row = document.createElement('div');
        row.className = 'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3';
        const details = document.createElement('div');
        details.className = 'min-w-0';
        const name = document.createElement('p');
        name.className = 'truncate text-sm font-semibold';
        name.textContent = list.name || 'Shared List';
        const code = document.createElement('p');
        code.className = 'text-[10px] text-slate-500 dark:text-slate-400';
        code.textContent = `Invite code: ${list.inviteCode || 'Unavailable'}`;
        details.append(name, code);
        const actions = document.createElement('div');
        actions.className = 'flex gap-2';
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[10px] font-semibold hover:border-sky-400';
        copy.textContent = 'Copy Link';
        copy.addEventListener('click', async () => {
            const link = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(list.inviteCode || '')}`;
            try {
                await navigator.clipboard.writeText(link);
                showToast('Invite link copied.');
            } catch (error) {
                showToast('Clipboard access is unavailable in this browser.', 'error');
            }
        });
        const leave = document.createElement('button');
        leave.type = 'button';
        leave.className = 'rounded border border-rose-300 dark:border-rose-800 px-2 py-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400';
        leave.textContent = list.ownerId === currentUser?.uid ? 'Delete' : 'Leave';
        leave.addEventListener('click', () => leaveOrDeleteSharedList(list.id));
        actions.append(copy, leave);
        row.append(details, actions);
        if (acceptedFriends.length) row.append(createSharedListFriendRow(list, acceptedFriends));
        container.appendChild(row);
    });
}

// Show eligible friends and identify those already in the list.
function createSharedListFriendRow(list, acceptedFriends) {
    const addFriends = document.createElement('div');
    addFriends.className = 'w-full border-t border-slate-200 pt-2 dark:border-slate-800';
    const friendLabel = document.createElement('p');
    friendLabel.className = 'mb-1 text-xs font-semibold';
    friendLabel.textContent = 'Add Friends';
    addFriends.appendChild(friendLabel);
    const friendPills = document.createElement('div');
    friendPills.className = 'flex flex-wrap gap-1';
    const listName = list.name || 'Shared List';
    acceptedFriends.forEach(profile => {
        const isMember = list.members?.includes(profile.uid);
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.disabled = Boolean(isMember);
        pill.className = 'min-h-11 max-w-full break-words rounded-full border border-slate-300 px-3 text-xs font-semibold disabled:border-emerald-300 disabled:text-emerald-700 dark:border-slate-700 dark:disabled:border-emerald-900 dark:disabled:text-emerald-300';
        pill.textContent = isMember ? `✓ Added · ${profile.name}` : `+ ${profile.name}`;
        pill.setAttribute('aria-label', isMember ? `${profile.name} is already in ${listName}` : `Add ${profile.name} to ${listName}`);
        pill.addEventListener('click', async () => {
            pill.disabled = true;
            try {
                await addFriendToSharedList(list.id, profile);
            } catch (error) {
                pill.disabled = false;
                showToast(`Could not add ${profile.name} to ${listName}.`, 'error');
            }
        });
        friendPills.appendChild(pill);
    });
    addFriends.appendChild(friendPills);
    return addFriends;
}

const tonightListListeners = new Map();
const tonightSharedItems = new Map();
let tonightPersonalItems = [];

function clearTonightListListeners() {
    tonightListListeners.forEach(unsubscribe => unsubscribe());
    tonightListListeners.clear();
    tonightSharedItems.clear();
    tonightPersonalItems = [];
}

function syncTonightListListeners() {
    if (!db || !currentUser) return;
    const uid = currentUser.uid;
    const listIds = new Set(userSharedLists.filter(list => list.id !== activeListId).map(list => list.id));
    if (activeListId !== 'personal') listIds.add('personal');
    tonightListListeners.forEach((unsubscribe, listId) => {
        if (listIds.has(listId)) return;
        unsubscribe();
        tonightListListeners.delete(listId);
        tonightSharedItems.delete(listId);
    });
    listIds.forEach(listId => {
        if (tonightListListeners.has(listId)) return;
        const field = listId === 'personal' ? 'userId' : 'listId';
        const query = db.collection('watchlist').where(field, '==', listId === 'personal' ? uid : listId);
        const unsubscribe = query.onSnapshot(snapshot => {
            if (currentUser?.uid !== uid || tonightListListeners.get(listId) !== unsubscribe) return;
            const items = readWatchlistSnapshot(snapshot, listId);
            if (listId === 'personal') tonightPersonalItems = items;
            else tonightSharedItems.set(listId, items);
            renderTonightHome();
        }, error => logAppError('tonight_list', error));
        tonightListListeners.set(listId, unsubscribe);
    });
}

function readWatchlistSnapshot(snapshot, listId) {
    return snapshot.docs.map(doc => ({ ...doc.data(), docId: doc.id }))
        .filter(item => listId !== 'personal' || !item.listId);
}

function compareTonightCircleReviews(a, b) {
    return (b.stars || 0) - (a.stars || 0) || b.watchedAt - a.watchedAt;
}

function getTonightCirclePicks() {
    const shared = userSharedLists.flatMap(list => (list.id === activeListId ? currentWatchlistItems : tonightSharedItems.get(list.id) || [])
        .map(item => ({ item, list })));
    const personal = activeListId === 'personal' ? currentWatchlistItems : tonightPersonalItems;
    const library = [...personal, ...shared.map(entry => entry.item)];
    const watched = library.filter(isItemWatchedForCurrentUser);
    const dismissed = new Set(userProfile.dismissedIds);
    const cutoff = Date.now() - 30 * 86400000;
    const recent = shared.flatMap(({ item, list }) => {
        const candidate = normalizeTonightCandidate({
            ...item,
            genre: item.genre || 'General',
            language: item.language || 'Unknown Language'
        }, item.type);
        if (dismissed.has(String(candidate.id))) return [];
        const review = getFriendReviews(item, list)
            .filter(review => isFourPlusStarPick(review.stars) && review.watchedAt >= cutoff)
            .sort((a, b) => b.watchedAt - a.watchedAt)[0];
        return review ? [{ item, list, review, candidate, createdAt: review.watchedAt }] : [];
    });
    const friendPicks = incomingFriendPicks.flatMap(pick => {
        if (!isFourPlusStarPick(pick.stars)) return [];
        if (!acceptedFriendUids.has(pick.fromUid) || !['movie', 'tv'].includes(pick.mediaType) || !Number.isFinite(pick.createdAt)) return [];
        const candidate = normalizeTonightCandidate({
            tmdbId: pick.tmdbId,
            mediaType: pick.mediaType,
            title: pick.title,
            poster: typeof pick.poster === 'string' && pick.poster.startsWith('https://image.tmdb.org/') ? pick.poster : null,
            year: pick.year,
            rating: pick.rating,
            genre: pick.genre || 'General',
            language: pick.language || 'Unknown Language',
            platforms: Array.isArray(pick.platforms) ? pick.platforms : [],
            freePlatforms: Array.isArray(pick.freePlatforms) ? pick.freePlatforms : [],
            platformRegion: null
        });
        if (dismissed.has(String(candidate.id)) || isRecommendationInWatchlist(candidate, library)) return [];
        const review = { name: pick.fromName, stars: pick.stars, note: pick.note, watchedAt: pick.createdAt };
        return [{ item: candidate, candidate, review, fromUid: pick.fromUid, createdAt: pick.createdAt }];
    });
    const seen = new Set();
    return [...recent, ...friendPicks].sort((a, b) => b.createdAt - a.createdAt)
        .filter(({ candidate }) => {
            const keys = getHeroTitleKeys(candidate);
            if (keys.some(key => seen.has(key)) || isRecommendationInWatchlist(candidate, watched)) return false;
            keys.forEach(key => seen.add(key));
            return true;
        }).slice(0, 16);
}

function setupFirebaseListener() {
    if (currentUser) userProfileLoadPromise = loadUserProfile();
    if (unsubscribeWatchlist) {
        unsubscribeWatchlist();
        unsubscribeWatchlist = null;
    }
    if (db && currentUser) {
        const listeningListId = activeListId;
        const listeningUserId = currentUser.uid;
        const query = listeningListId === 'personal'
            ? db.collection('watchlist').where('userId', '==', currentUser.uid)
            : db.collection('watchlist').where('listId', '==', listeningListId);
        unsubscribeWatchlist = query.onSnapshot(snapshot => {
                if (activeListId !== listeningListId || currentUser?.uid !== listeningUserId) return;
                currentWatchlistItems = readWatchlistSnapshot(snapshot, listeningListId);
                if (listeningListId === 'personal') tonightPersonalItems = currentWatchlistItems;
                const existingIds = new Set(currentWatchlistItems.map(item => item.docId));
                selectedDocIds.forEach(docId => {
                    if (!existingIds.has(docId)) selectedDocIds.delete(docId);
                });
                populateFilterDropdowns();
                renderWatchlist();
                renderFriendsActivityFeed();
                updateTonightHome();
            });
    }
}

const pendingWatchlistTitleSaves = new Set();

function findActiveWatchlistTitle(item) {
    const [identity, titleKey] = getHeroTitleKeys(item);
    return currentWatchlistItems.find(entry => item.docId && entry.docId === item.docId) ||
        currentWatchlistItems.find(entry => getTonightTitleKey(entry) === identity) ||
        currentWatchlistItems.find(entry => titleKey && getHeroTitleKeys(entry).includes(titleKey));
}

// Build the same watchlist record for To Watch and watched saves.
function buildWatchlistTitle(candidate, providers, user, listId) {
    return {
        tmdbId: candidate.id || null,
        type: candidate.mediaType,
        typeLabel: candidate.mediaType === 'tv' ? '📺 TV Show' : '🎬 Movie',
        title: candidate.title || 'Untitled',
        year: candidate.year ?? 'N/A',
        genre: candidate.genre || 'General',
        genreIds: candidate.genreIds || [],
        runtime: candidate.runtime || null,
        addedAt: Date.now(),
        rating: candidate.rating ?? 'N/A',
        language: candidate.language || 'Unknown Language',
        poster: candidate.poster || null,
        overview: candidate.overview || '',
        ...providers,
        watched: false,
        addedBy: user.displayName || user.email || 'User',
        userId: user.uid,
        ...(listId !== 'personal' ? { listId, watchedBy: [] } : {})
    };
}

async function saveCandidateToWatchlist(candidate, button = null) {
    const user = currentUser;
    const listId = activeListId;
    if (!user || !db) throw new Error('Please sign in before adding titles.');
    if (isAlreadyInWatchlist(candidate)) return false;
    const saveKey = JSON.stringify([user.uid, listId, getTonightTitleKey(candidate)]);
    if (pendingWatchlistTitleSaves.has(saveKey)) throw new Error('This title is already being saved.');
    pendingWatchlistTitleSaves.add(saveKey);
    if (button) {
        button.disabled = true;
        button.textContent = 'Adding...';
    }

    try {
        const providers = await fetchCandidatePlatforms(candidate.mediaType, candidate.id);
        if (currentUser?.uid !== user.uid) throw new Error('Your sign-in changed. Please search again.');
        await db.collection('watchlist').add(buildWatchlistTitle(candidate, providers, user, listId));
        trackEvent('title_added', { media_type: candidate.mediaType });
        if (button) button.textContent = '✓ Added';
        return true;
    } catch (error) {
        if (button) {
            button.disabled = false;
            button.textContent = '+ Add to Watchlist';
        }
        throw error;
    } finally {
        pendingWatchlistTitleSaves.delete(saveKey);
    }
}

async function saveTasteSeedsAsWatched(tasteSeedMovies) {
    if (!tasteSeedMovies.length) return;
    const user = currentUser;
    if (!user || !db) throw new Error('Please sign in before saving watched titles.');

    // Read the personal list directly even when a Shared List is open.
    const watchlist = db.collection('watchlist');
    const snapshot = await watchlist.where('userId', '==', user.uid).get({ source: 'server' });
    const existingKeys = new Set(readWatchlistSnapshot(snapshot, 'personal').flatMap(getHeroTitleKeys));
    const newSeeds = tasteSeedMovies.filter(seed => {
        const keys = getHeroTitleKeys(seed);
        if (keys.some(key => existingKeys.has(key))) return false;
        keys.forEach(key => existingKeys.add(key));
        return true;
    });

    // Write only personal watchlist documents. A retry checks for existing titles again.
    const watchedAt = Date.now();
    for (let offset = 0; offset < newSeeds.length; offset += 500) {
        if (currentUser?.uid !== user.uid) throw new Error('Your sign-in changed. Please try again.');
        const batch = db.batch();
        for (const seed of newSeeds.slice(offset, offset + 500)) {
            const title = buildWatchlistTitle(seed, { platform: '', platforms: [], freePlatforms: [] }, user, 'personal');
            batch.set(watchlist.doc(), { ...title, watched: true, watchedAt });
        }
        await batch.commit();
    }
}

async function refreshMetadata(docId) {
    const item = currentWatchlistItems.find(i => i.docId === docId);
    if (!db || !item) return;

    const uid = currentUser?.uid;
    const region = getActiveRegion();
    const metadata = await fetchTMDBDetails(item.title, item.type, item.tmdbId, region);
    if (currentUser?.uid !== uid) return;
    if (getActiveRegion() !== region) {
        showToast('Your streaming region changed. Refresh the title again.', 'info');
        return;
    }
    if (!metadata.valid) {
        showToast(metadata.error, 'error');
        return;
    }

    const { valid, ...updates } = metadata;
    await db.collection('watchlist').doc(docId).update(updates);
    if (activePreviewItem?.docId === docId) openDetailPreview({ ...activePreviewItem, ...updates }, true);
    showToast('Title details refreshed.');
}

async function deleteSelected() {
    const docIds = [...selectedDocIds];
    if (!db || docIds.length === 0) return;
    if (!confirm(`Delete ${docIds.length} selected title${docIds.length === 1 ? '' : 's'}? This cannot be undone.`)) return;

    for (let start = 0; start < docIds.length; start += 500) {
        const batch = db.batch();
        docIds.slice(start, start + 500).forEach(docId => batch.delete(db.collection('watchlist').doc(docId)));
        await batch.commit();
    }
    selectedDocIds.clear();
    updateBatchActionUI();
}

async function deleteAll() {
    if (activeListId !== 'personal' || !db || currentWatchlistItems.length === 0) return;
    if (!confirm(`Delete all ${currentWatchlistItems.length} titles in your watchlist? This cannot be undone.`)) return;

    const docIds = currentWatchlistItems.map(item => item.docId);
    for (let start = 0; start < docIds.length; start += 500) {
        const batch = db.batch();
        docIds.slice(start, start + 500).forEach(docId => batch.delete(db.collection('watchlist').doc(docId)));
        await batch.commit();
    }
    selectedDocIds.clear();
    updateBatchActionUI();
}

function isItemWatchedForCurrentUser(item) {
    if (!item.listId || !Array.isArray(item.watchedBy)) return Boolean(item.watched);
    return item.watchedBy.includes(currentUser?.uid);
}

// Add the selected watchers and save only the signed-in member's review.
function saveSharedWatchVerdict(batch, docId, memberIds, review) {
    const list = getActiveSharedList();
    const user = currentUser;
    const item = currentWatchlistItems.find(entry => entry.docId === docId);
    if (!db || !user || !list || item?.listId !== list.id) throw new Error('This title is no longer in the active list.');
    const watchers = memberIds.filter(uid => list.members.includes(uid));
    if (!watchers.length) throw new Error('Select at least one watcher.');
    const changes = { watchedBy: firebase.firestore.FieldValue.arrayUnion(...watchers) };
    if (review) changes[`reviews.${user.uid}`] = { ...review, name: getSharedListMemberProfile(user).name };
    batch.update(db.collection('watchlist').doc(docId), changes);
}

// Save the watched state and a shared pick in one Firestore commit.
async function saveWatchVerdict(docId, memberIds, stars, note, audienceUids, skipReview, shareScope) {
    const item = currentWatchlistItems.find(entry => entry.docId === docId);
    if (!db || !currentUser || !item) throw new Error('This title is no longer in the active list.');
    const watchedAt = Date.now();
    const review = skipReview ? null : { stars, note: note.trim().slice(0, 120), watchedAt };
    const batch = db.batch();
    if (item.listId) {
        saveSharedWatchVerdict(batch, docId, memberIds, review);
    } else {
        const changes = { watched: true, watchedAt };
        if (review && (review.stars || review.note)) changes.watchVerdict = review;
        batch.update(db.collection('watchlist').doc(docId), changes);
    }
    if (audienceUids.length) await publishFriendPick(item, stars, note, audienceUids, shareScope, batch);
    await batch.commit();
}

// Save a new watched title and any friend pick in one Firestore commit.
async function saveNewWatchedTitle(item, memberIds, stars, note, audienceUids, skipReview, shareScope) {
    const user = currentUser;
    if (!db || !user) throw new Error('Sign in before marking a title watched.');
    const listId = activeListId;
    const region = getActiveRegion();
    const candidate = { ...item, id: item.tmdbId || item.id, mediaType: item.mediaType || item.type };
    const saveKey = JSON.stringify([user.uid, listId, getTonightTitleKey(candidate)]);
    if (pendingWatchlistTitleSaves.has(saveKey)) throw new Error('This title is already being saved.');
    pendingWatchlistTitleSaves.add(saveKey);
    try {
        const existing = findActiveWatchlistTitle(item);
        if (existing) {
            if (!isItemWatchedForCurrentUser(existing)) {
                await saveWatchVerdict(existing.docId, memberIds, stars, note, audienceUids, skipReview, shareScope);
            }
            return;
        }

        const { platformRegion, platform, platforms, freePlatforms } = item;
        const hasAvailability = platformRegion === region && typeof platform === 'string' &&
            Array.isArray(platforms) && Array.isArray(freePlatforms);
        const providers = hasAvailability ? { platformRegion, platform, platforms, freePlatforms }
            : await fetchCandidatePlatforms(candidate.mediaType, candidate.id, region);
        if (currentUser?.uid !== user.uid || activeListId !== listId || getActiveRegion() !== region) {
            throw new Error('Your active list or streaming region changed. Open the title again.');
        }
        const savedDuringLookup = findActiveWatchlistTitle(item);
        if (savedDuringLookup) {
            if (!isItemWatchedForCurrentUser(savedDuringLookup)) {
                await saveWatchVerdict(savedDuringLookup.docId, memberIds, stars, note, audienceUids, skipReview, shareScope);
            }
            return;
        }

        const watchedAt = Date.now();
        const review = { stars, note: note.trim().slice(0, 120), watchedAt };
        const title = { ...buildWatchlistTitle(candidate, providers, user, listId), watched: true, watchedAt };
        if (listId !== 'personal') {
            const list = getActiveSharedList();
            if (!list) throw new Error('This shared list is no longer available.');
            title.watchedBy = memberIds.filter(uid => list.members.includes(uid));
            if (!title.watchedBy.length) throw new Error('Select at least one watcher.');
            if (!skipReview) title.reviews = { [user.uid]: { ...review, name: getSharedListMemberProfile(user).name } };
        } else if (!skipReview && (review.stars || review.note)) {
            title.watchVerdict = review;
        }

        const batch = db.batch();
        batch.set(db.collection('watchlist').doc(), title);
        if (audienceUids.length) await publishFriendPick(title, stars, note, audienceUids, shareScope, batch);
        await batch.commit();
        trackEvent('title_added', { media_type: candidate.mediaType });
    } finally {
        pendingWatchlistTitleSaves.delete(saveKey);
    }
}

async function toggleWatched(docId) {
    const item = currentWatchlistItems.find(entry => entry.docId === docId);
    if (!db || !item || !currentUser) return;
    const ref = db.collection('watchlist').doc(docId);
    if (activeListId === 'personal') {
        return ref.update({ watched: !item.watched, watchedAt: item.watched ? null : Date.now() });
    }
    const list = getActiveSharedList();
    const uid = currentUser.uid;
    if (!list || item.listId !== list.id || !isItemWatchedForCurrentUser(item)) return;
    const removeWatcher = firebase.firestore.FieldValue.arrayRemove(uid);
    if (Array.isArray(item.watchedBy)) return ref.update({ watchedBy: removeWatcher });

    // Preserve the other members' legacy watched state when first unwatching.
    return db.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) return;
        const latest = snapshot.data();
        const watchedBy = Array.isArray(latest.watchedBy) ? removeWatcher
            : latest.watched ? list.members.filter(memberId => memberId !== uid) : [];
        transaction.update(ref, { watchedBy });
    });
}

async function deleteItem(docId) {
    if (db && docId) {
        await db.collection('watchlist').doc(docId).delete();
    }
}

async function dismissRecommendation(tmdbId, title = 'Recommendation', mediaType = '', year = 'N/A') {
    if (!currentUser || userProfileUid !== currentUser.uid || tmdbId == null) return;
    const id = String(tmdbId);
    userProfile.dismissedIds = [...new Set([...(userProfile.dismissedIds || []), id])];
    const cleanTitle = String(title || '').trim();
    if (cleanTitle) userProfile.dismissedTitles = [...new Set([...(userProfile.dismissedTitles || []), cleanTitle])];
    if (mediaType === 'movie' || mediaType === 'tv') {
        const dismissedItems = Array.isArray(userProfile.dismissedItems) ? userProfile.dismissedItems : [];
        userProfile.dismissedItems = [
            ...dismissedItems.filter(item => !(String(item.id) === id && item.mediaType === mediaType)),
            { id, mediaType, title: cleanTitle, year: String(year || 'N/A').split('-')[0] }
        ];
    }
    trendingCache.clear();
    document.querySelector(`#trendingShelf article[data-tmdb-id="${CSS.escape(id)}"]`)?.remove();
    displayedTrendingIds.delete(id);
    const count = document.getElementById('hiddenRecommendationsCount');
    if (count) count.textContent = String(userProfile.dismissedIds.length);
    updateTonightHome();
    await persistUserProfileSilently();
    showToast(`Hidden ${title}.`, 'success', { label: 'Undo', onClick: () => undoDismissRecommendation(id, cleanTitle, mediaType) });
}

async function undoDismissRecommendation(tmdbId, title = '', mediaType = '') {
    const id = String(tmdbId);
    const dismissedItems = Array.isArray(userProfile.dismissedItems) ? userProfile.dismissedItems : [];
    userProfile.dismissedItems = dismissedItems.filter(item =>
        !(String(item.id) === id && (!mediaType || item.mediaType === mediaType))
    );
    if (!userProfile.dismissedItems.some(item => String(item.id) === id)) {
        userProfile.dismissedIds = (userProfile.dismissedIds || []).filter(value => String(value) !== id);
    }
    if (title && !userProfile.dismissedItems.some(item => item.title === title)) {
        userProfile.dismissedTitles = (userProfile.dismissedTitles || []).filter(value => value !== title);
    }
    trendingCache.clear();
    updateTonightHome();
    await persistUserProfileSilently();
    resetTrendingDiscover();
}

async function resetDismissedRecommendations() {
    userProfile.dismissedIds = [];
    userProfile.dismissedTitles = [];
    userProfile.dismissedItems = [];
    const count = document.getElementById('hiddenRecommendationsCount');
    if (count) count.textContent = '0';
    trendingCache.clear();
    updateTonightHome();
    await persistUserProfileSilently();
    resetTrendingDiscover();
}

async function resetTasteOnboarding() {
    if (!currentUser) return;
    userProfile.tasteSeedMovies = [];
    userProfile.hasCompletedTasteOnboarding = false;
    tasteSelectedSeeds.clear();
    try { localStorage.removeItem(`watchlist_taste_done_${currentUser.uid}`); } catch (error) { /* The profile still records the reset. */ }
    await persistUserProfileSilently();
    closeProfileModal();
    openTasteOnboardingModal();
}
