// Modal controls, toasts, title previews, and Pick Tonight.

let activePreviewSaved = false;
let activeWatchVerdict = null;
let modalLockObserver = null;
let tonightFreshPicks = [];
let tonightFreshLoadToken = 0;
let friendSearchTimer = null;
let friendSearchToken = 0;
let friendSearchProfiles = [];
// Select accepted friends when creating a shared list.
const selectedSharedListFriendUids = new Set();

function getSelectedSharedListFriendProfiles() {
    return getAcceptedFriendProfiles().filter(profile => selectedSharedListFriendUids.has(profile.uid));
}

function clearSelectedSharedListFriendProfiles() {
    selectedSharedListFriendUids.clear();
    renderCreateSharedListFriendPills();
}

function renderCreateSharedListFriendPills() {
    const container = document.getElementById('createSharedListFriendInvites');
    const pills = document.getElementById('createSharedListFriendPills');
    if (!container || !pills) return;
    const friends = getAcceptedFriendProfiles();
    selectedSharedListFriendUids.forEach(uid => {
        if (!acceptedFriendUids.has(uid)) selectedSharedListFriendUids.delete(uid);
    });
    container.classList.toggle('hidden', !friends.length);
    pills.replaceChildren(...friends.map(friend => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'min-h-11 max-w-full break-words rounded-full border border-slate-300 px-3 text-xs font-semibold aria-pressed:border-sky-500 aria-pressed:bg-sky-100 dark:border-slate-700 dark:aria-pressed:bg-sky-950';
        const updatePill = () => {
            const selected = selectedSharedListFriendUids.has(friend.uid);
            pill.setAttribute('aria-pressed', String(selected));
            pill.textContent = `${selected ? '✓ ' : ''}${friend.name}`;
        };
        updatePill();
        pill.addEventListener('click', () => {
            if (selectedSharedListFriendUids.has(friend.uid)) selectedSharedListFriendUids.delete(friend.uid);
            else selectedSharedListFriendUids.add(friend.uid);
            updatePill();
        });
        return pill;
    }));
}

// Lock background scrolling while any modal is visible.
function initModalScrollLock() {
    modalLockObserver = new MutationObserver(syncModalBodyScroll);
    document.querySelectorAll('[data-modal-lock]').forEach(modal => modalLockObserver.observe(modal, { attributes: true, attributeFilter: ['class'] }));
    syncModalBodyScroll();
}

function syncModalBodyScroll() {
    const anyModalOpen = [...document.querySelectorAll('[data-modal-lock]')].some(modal => !modal.classList.contains('hidden'));
    document.body.classList.toggle('overflow-hidden', anyModalOpen);
}

function showModal(id) {
    document.getElementById(id)?.classList.remove('hidden');
    syncModalBodyScroll();
}

function hideModal(id) {
    document.getElementById(id)?.classList.add('hidden');
    syncModalBodyScroll();
}

// Build the subscription chips for the selected country.
function renderRegionSubscriptions(regionCode, subscriptions = getUserSubscriptions()) {
    const container = document.getElementById('profileSubscriptionOptions');
    if (!container) return;
    container.replaceChildren(...getRegionConfig(regionCode).otts.map(service => {
        const label = document.createElement('label');
        label.className = 'profile-option cursor-pointer';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.className = 'sr-only text-base md:text-sm';
        input.dataset.profileGroup = 'subscriptions';
        input.dataset.profileValue = service;
        input.checked = subscriptions.includes(service);
        const chip = document.createElement('span');
        chip.className = 'option-chip';
        chip.textContent = service;
        label.append(input, chip);
        return label;
    }));
}

// Toggle the responsive Filter & Sort sheet.
function toggleFilterDrawer() {
    const drawer = document.getElementById('filterDrawer');
    const button = document.getElementById('toggleFilterDrawerBtn');
    if (!drawer) return;
    const isOpening = drawer.classList.contains('hidden');
    if (isOpening) showModal('filterDrawer');
    else hideModal('filterDrawer');
    if (button) button.setAttribute('aria-expanded', String(isOpening));
}

function toggleAccountMenu(forceOpen) {
    const menu = document.getElementById('accountMenuModal');
    if (!menu) return;
    const open = typeof forceOpen === 'boolean' ? forceOpen : menu.classList.contains('hidden');
    if (open) showModal('accountMenuModal');
    else hideModal('accountMenuModal');
}

// Keep the Library shortcut on Shared Lists and open Friends from navigation.
function openCircleModal(tabId = 'circleFriendsTab') {
    document.getElementById('sharedListsStatus').textContent = '';
    selectCircleTab(document.getElementById(tabId));
    renderCircleFriends();
    renderCreateSharedListFriendPills();
    showModal('sharedListModal');
    document.getElementById(tabId).focus();
}

function closeSharedListsModal() {
    document.getElementById('friendSearchInput').value = '';
    scheduleFriendSearch();
    hideModal('sharedListModal');
}

function selectCircleTab(selectedTab) {
    document.querySelectorAll('[data-circle-tab]').forEach(tab => {
        const selected = tab === selectedTab;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).classList.toggle('hidden', !selected);
    });
}

function scheduleFriendSearch() {
    clearTimeout(friendSearchTimer);
    const searchToken = ++friendSearchToken;
    const query = document.getElementById('friendSearchInput').value.trim();
    const status = document.getElementById('friendSearchStatus');
    friendSearchProfiles = [];
    renderFriendSearchResults();
    status.textContent = query ? 'Searching…' : '';
    if (!query) return;
    friendSearchTimer = setTimeout(async () => {
        try {
            const profiles = await searchPublicProfiles(query);
            if (searchToken !== friendSearchToken) return;
            friendSearchProfiles = profiles;
            status.textContent = profiles.length ? '' : 'No matching users.';
            renderFriendSearchResults();
        } catch (error) {
            if (searchToken !== friendSearchToken) return;
            status.textContent = 'Could not search the directory.';
            logAppError('public_profile_search', error);
        }
    }, 300);
}

function renderFriendSearchResults() {
    const results = document.getElementById('friendSearchResults');
    if (!currentUser) return results.replaceChildren();
    results.replaceChildren(...friendSearchProfiles.map(profile => {
        const friendship = friendshipsById.get(getFriendshipPairId(currentUser.uid, profile.uid));
        if (!friendship) return createFriendProfileRow(profile, [['+ Add', () => sendFriendRequest(profile)]]);
        const state = friendship.status === 'accepted' ? 'Friends' : 'Pending';
        return createFriendProfileRow(profile, [], state);
    }));
}

function renderCircleFriends() {
    const pending = [...friendshipsById.values()].filter(friendship => friendship.status === 'pending');
    const incoming = pending.filter(friendship => friendship.requestedBy !== currentUser?.uid);
    const outgoing = pending.filter(friendship => friendship.requestedBy === currentUser?.uid);
    const accepted = getAcceptedFriendProfiles();
    document.querySelectorAll('[data-friend-request-dot]').forEach(dot => {
        dot.classList.toggle('hidden', !incoming.length);
        dot.parentElement.setAttribute('aria-label', incoming.length ? `Circle, ${incoming.length} pending friend requests` : 'Circle');
    });
    document.getElementById('incomingFriendRequests').replaceChildren(...incoming.map(friendship =>
        createFriendProfileRow(getOtherFriendProfile(friendship), [
            ['Accept', () => acceptFriendRequest(friendship.id)],
            ['Decline', () => removeFriendship(friendship.id)]
        ])
    ));
    document.getElementById('outgoingFriendRequests').replaceChildren(...outgoing.map(friendship =>
        createFriendProfileRow(getOtherFriendProfile(friendship), [['Cancel', () => removeFriendship(friendship.id)]])
    ));
    document.getElementById('myFriendsList').replaceChildren(...accepted.map(profile =>
        createFriendProfileRow(profile, [['Remove', () => removeFriendship(getFriendshipPairId(currentUser.uid, profile.uid))]])
    ));
    document.getElementById('noIncomingFriendRequests').classList.toggle('hidden', Boolean(incoming.length));
    document.getElementById('outgoingFriendRequestsSection').classList.toggle('hidden', !outgoing.length);
    document.getElementById('noAcceptedFriends').classList.toggle('hidden', Boolean(accepted.length));
    renderFriendSearchResults();
}

function createFriendProfileRow(profile, actions, state = '') {
    const row = document.createElement('li');
    row.className = 'flex flex-wrap items-center justify-between gap-x-2 rounded-lg bg-slate-50 px-2 dark:bg-slate-950';
    const name = profile.name || 'User';
    const avatar = typeof profile.photoURL === 'string' && /^https:\/\//i.test(profile.photoURL)
        ? `<img src="${escapeHtml(profile.photoURL)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="h-9 w-9 rounded-full object-cover">`
        : '<span aria-hidden="true">👤</span>';
    row.innerHTML = `<div class="flex min-w-0 flex-1 items-center gap-2 py-1">
        <div class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-200 dark:bg-slate-800">${avatar}</div>
        <span class="break-all text-sm font-semibold">${escapeHtml(name)}</span>
    </div>`;
    const controls = document.createElement('div');
    controls.className = 'flex shrink-0 items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-300';
    controls.textContent = state;
    const buttons = actions.map(([label, action]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'min-h-11 rounded-lg px-2 hover:bg-sky-100 disabled:opacity-60 dark:hover:bg-sky-950';
        button.textContent = label;
        button.setAttribute('aria-label', `${label === '+ Add' ? 'Add' : label} ${name}`);
        button.addEventListener('click', async () => {
            const uid = currentUser?.uid;
            const status = document.getElementById('friendshipsStatus');
            status.textContent = '';
            buttons.forEach(control => { control.disabled = true; });
            try {
                await action();
            } catch (error) {
                if (currentUser?.uid !== uid) return;
                status.textContent = `Could not update friendship: ${error.message}`;
                logAppError('friendship_update', error);
            } finally {
                buttons.forEach(control => { control.disabled = false; });
            }
        });
        return button;
    });
    controls.append(...buttons);
    row.appendChild(controls);
    return row;
}

// Open the paste-list dialog without navigating away from Add Titles.
function openBulkUploadModal() {
    showModal('bulkUploadModal');
    document.getElementById('bulkTitles')?.focus();
}

// Close the paste-list dialog.
function closeBulkUploadModal() {
    hideModal('bulkUploadModal');
}

// Show a brief success, info, or error message without blocking the screen.
function showToast(message, variant = 'success', action = null) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    const variantClasses = {
        success: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
        error: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200',
        info: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200'
    };
    toast.className = `rounded-xl border px-4 py-3 text-sm font-semibold shadow-xl ${variantClasses[variant] || variantClasses.success}`;
    toast.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.textContent = message;
    toast.appendChild(text);
    if (action?.label && typeof action.onClick === 'function') {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = action.label;
        button.className = 'ml-3 underline underline-offset-2';
        button.addEventListener('click', () => { action.onClick(); toast.remove(); });
        toast.appendChild(button);
    }
    container.appendChild(toast);
    window.setTimeout(() => {
        toast.classList.add('opacity-0', 'translate-y-2', 'transition-all');
        window.setTimeout(() => toast.remove(), 250);
    }, 3200);
}

// Open a quick preview with title details and the right add or watched action.
async function openDetailPreview(item, isSaved = Boolean(item?.docId), reviewList = getActiveSharedList(), friendPickReview = null) {
    if (!item) return;
    showModal('detailPreviewModal');
    activePreviewItem = item;
    activePreviewSaved = isSaved;
    const poster = document.getElementById('detailPreviewPoster');
    const fallback = document.getElementById('detailPreviewPosterFallback');
    const title = document.getElementById('detailPreviewTitle');
    const metadata = document.getElementById('detailPreviewMeta');
    const platforms = document.getElementById('detailPreviewPlatforms');
    const overview = document.getElementById('detailPreviewOverview');
    const aiReason = document.getElementById('detailPreviewAIReason');
    const action = document.getElementById('detailPreviewActionBtn');
    const watchedAction = document.getElementById('detailPreviewWatchedBtn');
    const manageActions = document.getElementById('detailPreviewManageActions');
    const trailerButton = document.getElementById('detailPreviewTrailerBtn');
    const shareButton = document.getElementById('detailPreviewShareBtn');
    const mediaType = item.mediaType || item.type;
    const tmdbId = item.id || item.tmdbId;
    const canShareTitle = Boolean(tmdbId && (mediaType === 'movie' || mediaType === 'tv'));
    const surpriseBadge = document.getElementById('detailPreviewSurpriseBadge');
    surpriseBadge?.classList.toggle('hidden', !item.tonightPick);
    trailerButton?.classList.toggle('hidden', !canShareTitle);
    shareButton?.classList.toggle('hidden', !canShareTitle);
    if (canShareTitle) {
        trailerButton.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${item.title || ''} trailer`)}`;
        loadPreviewTrailer(item);
    }
    const showHideSuggestion = !isSaved && Boolean(tmdbId);
    document.getElementById('hideSuggestionBtn').classList.toggle('hidden', !showHideSuggestion);
    const isWatched = isSaved && isItemWatchedForCurrentUser(item);
    action.classList.toggle('hidden', isSaved && !isWatched);
    watchedAction.classList.toggle('col-span-2', showHideSuggestion || (isSaved && !isWatched));
    watchedAction.disabled = isWatched;
    const imageUrl = item.poster || null;
    poster.classList.toggle('hidden', !imageUrl);
    fallback.classList.toggle('hidden', Boolean(imageUrl));
    fallback.classList.toggle('flex', !imageUrl);
    if (imageUrl) {
        poster.src = imageUrl.replace('/w200/', '/w500/');
        poster.alt = `Poster for ${item.title || 'title'}`;
    } else poster.removeAttribute('src');
    title.textContent = item.title || 'Untitled';
    metadata.textContent = `${item.year || 'N/A'} · ${item.typeLabel || (item.mediaType === 'tv' || item.type === 'tv' ? '📺 TV Show' : '🎬 Movie')} · ⭐ ${item.rating || 'N/A'} · ${item.language || 'Unknown Language'}`;
    overview.textContent = item.overview || 'No synopsis is available for this title.';
    aiReason?.classList.toggle('hidden', !item.aiReason);
    if (aiReason) aiReason.textContent = item.aiReason ? `🤖 AI Pick: ${item.aiReason}` : '';
    renderDetailFriendReviews(item, reviewList, friendPickReview);
    const region = getActiveRegion();
    const renderProviders = (availability, providerRegion) => {
        const paid = availability.platforms || (availability.platform && !availability.platform.startsWith('Not Streaming') && !availability.platform.startsWith('Free: ') ? [availability.platform] : []);
        const free = availability.freePlatforms || [];
        const services = [
            paid.length ? `Subscription OTTs: ${paid.join(', ')}` : '',
            free.length ? `🆓 Free / With Ads: ${free.join(', ')}` : ''
        ].filter(Boolean);
        platforms.textContent = services.length
            ? `${getRegionConfig(providerRegion).label} · ${services.join(' · ')}`
            : `Not Streaming in ${providerRegion}`;
    };
    const savedRegion = isSaved ? getItemPlatformRegion(item) : item.platformRegion;
    renderProviders(item, savedRegion || region);
    action.textContent = isSaved ? '↩️ Mark To Watch' : '+ Add to Watchlist';
    manageActions?.classList.toggle('hidden', !isSaved);
    if (tmdbId && (savedRegion !== region || !Array.isArray(item.platforms) || !Array.isArray(item.freePlatforms))) {
        platforms.textContent = `Loading streaming availability for ${getRegionConfig(region).countryName}…`;
        const availability = await fetchCandidatePlatforms(mediaType, tmdbId, region);
        if (activePreviewItem === item && getActiveRegion() === region) {
            if (availability.platformRegion) renderProviders(availability, region);
            else platforms.textContent = `Could not load streaming availability for ${getRegionConfig(region).countryName}.`;
        }
    }
}

function renderDetailFriendReviews(item, list, friendPickReview) {
    const section = document.getElementById('detailPreviewFriendsTakes');
    const reviews = getFriendReviews(item, list).sort((left, right) => right.watchedAt - left.watchedAt);
    if (friendPickReview) reviews.unshift(friendPickReview);
    section.classList.toggle('hidden', reviews.length === 0);
    document.getElementById('detailPreviewFriendReviews').innerHTML = reviews.map(review => {
        const label = [review.name || 'Friend', formatReviewStars(review.stars)].filter(Boolean).map(escapeHtml).join(' • ');
        const note = review.note ? `<p class="mt-0.5 break-words text-slate-500 dark:text-slate-400">${escapeHtml(review.note)}</p>` : '';
        return `<li><p class="break-words font-semibold">${label}</p>${note}</li>`;
    }).join('');
}

// Load a trailer only when its title preview is opened.
async function loadPreviewTrailer(item) {
    const mediaType = item.mediaType || item.type;
    const tmdbId = item.id || item.tmdbId;
    if (!tmdbId || !['movie', 'tv'].includes(mediaType)) return;
    const trailerUrl = await fetchTMDBTrailerUrl(mediaType, tmdbId);
    const button = document.getElementById('detailPreviewTrailerBtn');
    if (activePreviewItem === item && button) button.href = trailerUrl;
}

// Share this title as a link that opens its add-to-watchlist preview.
async function shareActivePreview() {
    const item = activePreviewItem;
    if (!item) return;
    const mediaType = item.mediaType || item.type;
    const tmdbId = item.id || item.tmdbId;
    if (!tmdbId || !['movie', 'tv'].includes(mediaType)) return;
    const shareUrl = new URL(window.location.href);
    shareUrl.search = '';
    shareUrl.hash = '';
    shareUrl.searchParams.set('add', `${mediaType}:${tmdbId}`);
    try {
        if (navigator.share) await navigator.share({ title: item.title || 'PlayNext title', text: `Add ${item.title || 'this title'} to your PlayNext list`, url: shareUrl.href });
        else await copyShareUrl(shareUrl.href);
        trackEvent('title_shared', { media_type: mediaType });
    } catch (error) {
        if (error?.name === 'AbortError') return;
        try {
            await copyShareUrl(shareUrl.href);
            trackEvent('title_shared', { media_type: mediaType });
        } catch (copyError) {
            showToast('Could not copy the share link.', 'error');
        }
    }
}

// Copy a link with the Clipboard API and a browser textarea fallback.
async function copyShareUrl(url) {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
    else {
        const field = document.createElement('textarea');
        field.className = 'text-base md:text-sm';
        field.value = url;
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        if (!copied) throw new Error('Clipboard copy failed.');
    }
    showToast('Share link copied!', 'success');
}

// Close the title preview sheet.
function closeDetailPreview() {
    hideModal('detailPreviewModal');
    activePreviewItem = null;
}

// Add the previewed title or toggle its watched state.
async function handleDetailPreviewAction() {
    const preview = activePreviewItem;
    if (!preview) return;
    const savedItem = activePreviewSaved ? currentWatchlistItems.find(item => item.docId === preview.docId) : null;
    if (activePreviewSaved && !savedItem) return closeDetailPreview();
    const action = document.getElementById('detailPreviewActionBtn');
    if (action?.disabled) return;
    if (action) action.disabled = true;
    try {
        if (savedItem) {
            await toggleWatched(savedItem.docId);
            showToast('Moved back to To Watch.');
        } else {
            const saved = await saveCandidateToWatchlist(preview);
            showToast(saved ? 'Added to your watchlist.' : 'This title is already saved.', saved ? 'success' : 'info');
        }
        if (activePreviewItem === preview) closeDetailPreview();
    } catch (error) {
        showToast(`Could not update title: ${error.message}`, 'error');
    } finally {
        if (action) action.disabled = false;
    }
}

// Open the watched flow from the Hero or title preview.
function markTonightTitleWatched(item) {
    if (openWatchVerdictModal(item, true) && activePreviewItem === item) closeDetailPreview();
}

// Open the verdict sheet with sharing off by default.
function openWatchVerdictModal(item, allowUnsaved = false) {
    const user = currentUser;
    if (!user || !item) return;
    const savedItem = allowUnsaved ? findActiveWatchlistTitle(item)
        : currentWatchlistItems.find(entry => entry.docId === item.docId);
    if (!savedItem && !allowUnsaved) return;
    if (savedItem && isItemWatchedForCurrentUser(savedItem)) {
        if (allowUnsaved) showToast('This title is already watched.', 'info');
        return;
    }
    const targetItem = savedItem || item;
    const list = getActiveSharedList();
    const review = list ? savedItem?.reviews?.[user.uid] : savedItem?.watchVerdict;
    const verdict = {
        item: targetItem, docId: savedItem?.docId, listId: list?.id, scope: activeListId,
        uid: user.uid, memberIds: new Set([user.uid]), stars: review?.stars ?? null,
        allFriends: true, selectedFriendUids: new Set()
    };
    activeWatchVerdict = verdict;
    document.getElementById('watchVerdictItemTitle').textContent = targetItem.title || 'Untitled';
    document.getElementById('verdictNoteInput').value = review?.note || '';
    document.getElementById('watchVerdictStatus').classList.add('hidden');
    document.getElementById('saveWatchVerdictBtn').disabled = false;
    document.getElementById('skipWatchVerdictBtn').disabled = false;
    document.getElementById('shareWithFriendsToggle').checked = false;
    document.getElementById('watchVerdictMemberFieldset').classList.toggle('hidden', !list);
    document.getElementById('watchVerdictSharedListHint').classList.toggle('hidden', !list);
    renderWatchVerdictAudience();

    const members = document.getElementById('watchVerdictMembers');
    members.replaceChildren();
    const profiles = list ? { [user.uid]: getSharedListMemberProfile(user), ...list.memberProfiles } : {};
    for (const [uid, profile] of Object.entries(profiles)) {
        if (!list.members.includes(uid)) continue;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'min-h-10 max-w-full break-words rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold aria-pressed:border-sky-500 aria-pressed:bg-sky-100 aria-pressed:text-sky-800 dark:border-slate-700 dark:aria-pressed:bg-sky-950 dark:aria-pressed:text-sky-200';
        chip.textContent = uid === user.uid ? `You · ${profile.name || 'Member'}` : profile.name || 'Member';
        chip.setAttribute('aria-pressed', String(verdict.memberIds.has(uid)));
        chip.addEventListener('click', () => {
            if (verdict.memberIds.has(uid)) verdict.memberIds.delete(uid);
            else verdict.memberIds.add(uid);
            chip.setAttribute('aria-pressed', String(verdict.memberIds.has(uid)));
        });
        members.appendChild(chip);
    }

    const stars = document.getElementById('watchVerdictStars');
    stars.replaceChildren();
    const updateStars = () => {
        [...stars.children].forEach((button, index) => {
            const rating = index + 1;
            button.textContent = rating <= verdict.stars ? '★' : '☆';
            button.setAttribute('aria-pressed', String(rating === verdict.stars));
        });
    };
    for (let rating = 1; rating <= 5; rating += 1) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'h-10 w-10 rounded-lg text-2xl text-amber-600 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-950';
        button.setAttribute('aria-label', `${rating} ${rating === 1 ? 'star' : 'stars'}`);
        button.addEventListener('click', () => {
            verdict.stars = verdict.stars === rating ? null : rating;
            updateStars();
        });
        stars.appendChild(button);
    }
    updateStars();
    showModal('watchVerdictModal');
    document.getElementById('closeWatchVerdictBtn').focus();
    return true;
}

function renderWatchVerdictAudience() {
    const verdict = activeWatchVerdict;
    if (!verdict) return;
    const friends = getAcceptedFriendProfiles();
    const sharing = document.getElementById('watchVerdictSharing');
    const toggle = document.getElementById('shareWithFriendsToggle');
    const group = document.getElementById('watchVerdictAudience');
    const saveButton = document.getElementById('saveWatchVerdictBtn');
    sharing.classList.toggle('hidden', !friends.length);
    if (!friends.length) toggle.checked = false;
    group.classList.toggle('hidden', !toggle.checked);
    saveButton.textContent = toggle.checked ? 'Save & Share' : verdict.docId ? 'Save' : 'Save & Mark Watched';
    group.replaceChildren();
    for (const uid of verdict.selectedFriendUids) {
        if (!acceptedFriendUids.has(uid)) verdict.selectedFriendUids.delete(uid);
    }
    if (!toggle.checked) return;

    const updatePills = () => {
        [...group.children].forEach((button, index) => {
            const friend = friends[index - 1];
            const selected = friend ? !verdict.allFriends && verdict.selectedFriendUids.has(friend.uid) : verdict.allFriends;
            button.setAttribute('aria-pressed', String(selected));
            button.textContent = `${selected ? '✓ ' : ''}${friend ? friend.name || 'User' : 'All Friends'}`;
        });
    };
    [null, ...friends].forEach(friend => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'min-h-11 max-w-full break-words rounded-full border border-slate-300 px-3 text-xs font-semibold aria-pressed:border-sky-500 aria-pressed:bg-sky-100 aria-pressed:text-sky-800 dark:border-slate-700 dark:aria-pressed:bg-sky-950 dark:aria-pressed:text-sky-200';
        pill.addEventListener('click', () => {
            if (friend) {
                if (verdict.allFriends) verdict.selectedFriendUids.clear();
                verdict.allFriends = false;
                if (verdict.selectedFriendUids.has(friend.uid)) verdict.selectedFriendUids.delete(friend.uid);
                else verdict.selectedFriendUids.add(friend.uid);
            } else {
                verdict.allFriends = true;
                verdict.selectedFriendUids.clear();
            }
            updatePills();
        });
        group.appendChild(pill);
    });
    updatePills();
}

function closeWatchVerdictModal() {
    activeWatchVerdict = null;
    hideModal('watchVerdictModal');
}

async function submitWatchVerdict(event, skipReview = false) {
    event.preventDefault();
    const verdict = activeWatchVerdict;
    const saveButton = document.getElementById('saveWatchVerdictBtn');
    const skipButton = document.getElementById('skipWatchVerdictBtn');
    if (!verdict || saveButton.disabled) return;
    const status = document.getElementById('watchVerdictStatus');
    status.classList.add('hidden');
    saveButton.disabled = true;
    skipButton.disabled = true;
    try {
        if (currentUser?.uid !== verdict.uid || activeListId !== verdict.scope) throw new Error('The active list changed. Open the title again.');
        const memberIds = [...verdict.memberIds];
        if (skipReview && !memberIds.length) memberIds.push(currentUser.uid);
        const share = !skipReview && document.getElementById('shareWithFriendsToggle').checked;
        const shareScope = verdict.allFriends ? 'all_friends' : 'selected';
        const audience = share ? [...(verdict.allFriends ? acceptedFriendUids : verdict.selectedFriendUids)] : [];
        if (share && !audience.length) throw new Error('Select at least one friend to share with.');
        if (share && verdict.listId && !verdict.memberIds.has(currentUser.uid)) throw new Error('Select yourself as a watcher to share this title.');
        const note = document.getElementById('verdictNoteInput').value;
        if (verdict.docId) {
            await saveWatchVerdict(verdict.docId, memberIds, verdict.stars, note, audience, skipReview, shareScope);
        } else {
            await saveNewWatchedTitle(verdict.item, memberIds, verdict.stars, note, audience, skipReview, shareScope);
        }
        if (currentUser?.uid === verdict.uid && activeListId === verdict.scope &&
            memberIds.includes(verdict.uid)) advanceTonightAfterWatched(verdict.item);
        if (activeWatchVerdict === verdict) {
            closeWatchVerdictModal();
            showToast(share ? 'Marked watched and shared.' : 'Marked as watched.');
        }
    } catch (error) {
        if (activeWatchVerdict === verdict) {
            status.textContent = `Could not save: ${error.message}`;
            status.classList.remove('hidden');
            saveButton.disabled = false;
            skipButton.disabled = false;
        }
    }
}

// Pick Tonight recommendations and rendering.
function shuffleTonightItems(items) {
    const shuffled = [...(Array.isArray(items) ? items : [])];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }
    return shuffled;
}

// Section A: choose saved unwatched titles and prioritize subscription or free availability.
async function renderTonightWatchlistPicks() {
    const section = document.getElementById('tonightWatchlistSection');
    const container = document.getElementById('tonightWatchlistResults');
    if (!section || !container) return;
    const region = getActiveRegion();
    const unwatched = currentWatchlistItems.filter(item => item && !isItemWatchedForCurrentUser(item));
    if (!unwatched.length) {
        section.classList.add('hidden');
        container.replaceChildren();
        return;
    }
    const availableItems = await Promise.all(unwatched.map(async item => {
        const tmdbId = item.tmdbId || item.id;
        if (tmdbId && (getItemPlatformRegion(item) !== region || !Array.isArray(item.platforms) || !Array.isArray(item.freePlatforms))) {
            const availability = await fetchCandidatePlatforms(item.type === 'tv' ? 'tv' : 'movie', tmdbId, region);
            return { ...item, ...availability };
        }
        return item;
    }));
    if (getActiveRegion() !== region) return;
    const streamable = availableItems.filter(item => getItemPlatformRegion(item) === region && isCandidateStreamableForUser(item));
    const ranked = shuffleTonightItems(streamable.length ? streamable : availableItems);
    section.classList.remove('hidden');
    container.replaceChildren();
    ranked.slice(0, 2).forEach(item => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left dark:border-slate-800 dark:bg-slate-950';
        card.addEventListener('click', () => openDetailPreview(item, true));
        if (item.poster) {
            const poster = document.createElement('img');
            poster.src = item.poster.replace('/w200/', '/w500/');
            poster.alt = `Poster for ${item.title}`;
            poster.className = 'aspect-[2/3] w-full object-cover';
            card.appendChild(poster);
        } else {
            const fallback = document.createElement('div');
            fallback.className = 'flex aspect-[2/3] items-center justify-center bg-slate-200 text-3xl dark:bg-slate-800';
            fallback.textContent = '🎬';
            card.appendChild(fallback);
        }
        const label = document.createElement('span');
        label.className = 'block truncate px-2 py-2 text-xs font-bold';
        label.textContent = item.title || 'Untitled';
        card.appendChild(label);
        container.appendChild(card);
    });
}

// Keep Pick Tonight recommendations within the active region and the user's available services.
function isCandidateStreamableForUser(candidate, subscriptions = getUserSubscriptions()) {
    if (!candidate || typeof candidate !== 'object') return false;
    const platforms = (Array.isArray(candidate.platforms) ? candidate.platforms : []).map(normalizePlatformName);
    const freePlatforms = (Array.isArray(candidate.freePlatforms) ? candidate.freePlatforms : []).map(normalizePlatformName);
    const subscribed = subscriptions.map(normalizePlatformName);
    if (subscribed.length) return platforms.some(platform => subscribed.includes(platform)) || freePlatforms.length > 0;
    return platforms.length > 0 || freePlatforms.length > 0;
}

function setTonightAvailabilityBadge(candidate) {
    const subscriptions = (Array.isArray(userProfile?.subscriptions) ? userProfile.subscriptions : []).map(normalizePlatformName);
    const platforms = Array.isArray(candidate.platforms) ? candidate.platforms : [];
    const freePlatforms = Array.isArray(candidate.freePlatforms) ? candidate.freePlatforms : [];
    const subscribedPlatform = platforms.find(platform => subscriptions.includes(normalizePlatformName(platform)));
    candidate.platform = subscribedPlatform || (freePlatforms.length ? `🆓 Free: ${freePlatforms[0]}` : (platforms[0] || `Not Streaming in ${candidate.platformRegion || getActiveRegion()}`));
}

async function fetchTonightAvailability(candidates, region) {
    const settled = await Promise.allSettled(candidates.map(async candidate => {
        Object.assign(candidate, await fetchCandidatePlatforms(candidate.mediaType, candidate.id, region));
        setTonightAvailabilityBadge(candidate);
        return candidate;
    }));
    return settled.filter(result => result.status === 'fulfilled').map(result => result.value).filter(candidate => isCandidateStreamableForUser(candidate));
}

function normalizeTonightCandidate(item, fallbackMediaType = '') {
    if (!item || typeof item !== 'object') return null;
    const mediaType = item.mediaType || item.media_type || fallbackMediaType ||
        (item.first_air_date ? 'tv' : 'movie');
    const rawYear = item.year !== undefined
        ? String(item.year)
        : (item.release_date || item.first_air_date || '');
    const year = String(rawYear).split('-')[0] || 'N/A';
    let rating = 'N/A';
    if (typeof item.vote_average === 'number' && Number.isFinite(item.vote_average)) rating = item.vote_average.toFixed(1);
    else if (item.rating !== undefined && item.rating !== null && item.rating !== 'N/A') rating = String(item.rating);
    return {
        ...item,
        id: item.id || item.tmdbId,
        tmdbId: item.id || item.tmdbId,
        mediaType,
        title: item.title || item.name || 'Untitled',
        year: year === 'N/A' ? 'N/A' : year,
        rating,
        poster: item.poster || (item.poster_path ? `https://image.tmdb.org/t/p/w200${item.poster_path}` : null),
        overview: item.overview || ''
    };
}

// Section B: look for taste matches, then broaden to popular titles in the active region.
async function generateTonightFreshPicks() {
    const region = getActiveRegion();
    const profile = currentUser && userProfileUid === currentUser.uid
        ? userProfile
        : normalizeUserProfile(null);
    const languages = shuffleTonightItems((Array.isArray(profile.languages) ? profile.languages : []).filter(code => /^[a-z]{2,3}$/i.test(String(code)))).slice(0, 2);
    const genres = shuffleTonightItems(Array.isArray(profile.genres) ? profile.genres : []).slice(0, 2);
    const mediaTypes = ['movie', 'tv'];
    const watchlistItems = Array.isArray(currentWatchlistItems) ? currentWatchlistItems : [];
    const titleKey = item => `${String(item.mediaType || item.type || '').toLocaleLowerCase()}:${String(item.title || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase()}:${String(item.year || 'N/A').split('-')[0]}`;
    const identityKey = item => `${String(item.mediaType || item.type || '').toLocaleLowerCase()}:${String(item.id || item.tmdbId || '')}`;
    const watchlistIds = new Set(watchlistItems.map(identityKey).filter(key => !key.endsWith(':')));
    const watchlistTitleYears = new Set(watchlistItems.map(titleKey).filter(key => !key.startsWith(':')));
    // Legacy dismissedIds contain no media type, so only typed dismissal records are safe to match here.
    const dismissedItems = Array.isArray(profile.dismissedItems) ? profile.dismissedItems : [];
    const dismissedIds = new Set(dismissedItems.map(identityKey).filter(key => !key.endsWith(':')));
    const dismissedTitleYears = new Set(dismissedItems.map(titleKey).filter(key => !key.startsWith(':')));
    const isExcluded = candidate => {
        const id = identityKey(candidate);
        const titleYear = titleKey(candidate);
        return watchlistIds.has(id) || watchlistTitleYears.has(titleYear) || isAlreadyInWatchlist(candidate) ||
            dismissedIds.has(id) || dismissedTitleYears.has(titleYear);
    };

    const uniqueRenderable = items => [...new Map(items
        .map(item => normalizeTonightCandidate(item, item?.mediaType))
        .filter(isTonightCandidateRenderable)
        .filter(candidate => !isExcluded(candidate))
        .map(candidate => [`${candidate.mediaType}:${candidate.id}`, candidate])).values()];

    const languageJobs = languages.length ? languages : ['All'];
    const genreJobs = genres.length ? genres : ['All'];
    const jobs = mediaTypes.flatMap(mediaType =>
        languageJobs.flatMap(language => genreJobs.map(genre => ({ mediaType, language, genre })))
    ).slice(0, 8);
    if (!jobs.length) mediaTypes.forEach(mediaType => jobs.push({ mediaType, language: 'All', genre: 'All' }));

    const settled = await Promise.allSettled(jobs.map(async ({ mediaType, language, genre }) => {
        const params = new URLSearchParams({
            watch_region: region,
            with_watch_monetization_types: 'flatrate|free|ads',
            sort_by: 'popularity.desc',
            'vote_count.gte': '10',
            page: String(1 + Math.floor(Math.random() * 3))
        });
        if (language !== 'All') params.set('with_original_language', language);
        if (genre !== 'All') {
            const genreId = Number.isFinite(Number(genre)) ? Number(genre) : TRENDING_GENRE_IDS[genre]?.[mediaType];
            if (genreId) params.set('with_genres', String(genreId));
        }
        const response = await fetch(buildTMDBUrl(`/discover/${mediaType}`, params));
        if (!response.ok) throw new Error(`TMDB ${mediaType} discover returned ${response.status}.`);
        const data = await response.json();
        return (data.results || []).map(result => normalizeTonightCandidate(result, mediaType));
    }));
    settled.forEach((result, index) => {
        if (result.status === 'rejected') { console.error('Pick Tonight taste query failed.', jobs[index], result.reason); logAppError('pick_tonight', result.reason); }
    });

    let candidates = shuffleTonightItems(settled
        .filter(result => result.status === 'fulfilled')
        .flatMap(result => result.value)
        .map(candidate => normalizeTonightCandidate(candidate, candidate?.mediaType))
        .filter(isTonightCandidateRenderable)
        .filter(candidate => !isExcluded(candidate)));
    // Reuse already loaded AI picks and recommendations from watched or taste seed titles.
    if (typeof aiPicksCache !== 'undefined' && aiPicksCache instanceof Map) {
        candidates.push(...[...aiPicksCache.values()].flat());
    }
    const seeds = [
        ...watchlistItems.filter(item => isItemWatchedForCurrentUser(item) && item.tmdbId).map(item => ({ id: item.tmdbId, mediaType: item.type === 'tv' ? 'tv' : 'movie' })),
        ...(Array.isArray(profile.tasteSeedMovies) ? profile.tasteSeedMovies : [])
    ];
    const uniqueSeeds = [...new Map(seeds.filter(seed => seed?.id && ['movie', 'tv'].includes(seed.mediaType)).map(seed => [`${seed.mediaType}:${seed.id}`, seed])).values()].slice(0, 3);
    const recommendationResults = await Promise.allSettled(uniqueSeeds.map(async seed => {
        const response = await fetch(buildTMDBUrl(`/${seed.mediaType}/${encodeURIComponent(seed.id)}/recommendations`, { page: '1' }));
        if (!response.ok) throw new Error(`TMDB ${seed.mediaType} recommendations returned ${response.status}.`);
        const data = await response.json();
        return (data.results || []).map(result => normalizeTonightCandidate(result, seed.mediaType));
    }));
    recommendationResults.forEach(result => { if (result.status === 'rejected') { console.error('Pick Tonight recommendations failed.', result.reason); logAppError('pick_tonight', result.reason); } });
    candidates.push(...recommendationResults.filter(result => result.status === 'fulfilled').flatMap(result => result.value));
    candidates = shuffleTonightItems(uniqueRenderable(candidates)).slice(0, 16);
    candidates = await fetchTonightAvailability(candidates, region);

    // Query titles on subscribed or free services in the active region.
    if (candidates.length < 2) {
        const subscriptions = (Array.isArray(profile.subscriptions) ? profile.subscriptions : []).map(normalizePlatformName);
        const providerMap = subscriptions.length ? await fetchWatchProviderMap(region) : new Map();
        const subscribedProviderIds = [...new Set(subscriptions.flatMap(name => String(providerMap.get(name) || '').split('|').filter(Boolean)))].join('|');
        const monetizationQueries = subscriptions.length
            ? [
                ...(subscribedProviderIds ? [{ monetization: 'flatrate', providers: subscribedProviderIds }] : []),
                { monetization: 'free|ads', providers: '' }
            ]
            : [{ monetization: 'flatrate|free|ads', providers: '' }];
        const fallbackJobs = ['movie', 'tv'].flatMap(mediaType => monetizationQueries.map(query => ({ mediaType, query })));
        const fallbackSettled = await Promise.allSettled(fallbackJobs.map(async ({ mediaType, query }) => {
            const params = new URLSearchParams({ watch_region: region, with_watch_monetization_types: query.monetization, sort_by: 'popularity.desc', 'vote_count.gte': '5', page: '1' });
            if (query.providers) params.set('with_watch_providers', query.providers);
            const response = await fetch(buildTMDBUrl(`/discover/${mediaType}`, params));
            if (!response.ok) throw new Error(`TMDB ${region} ${mediaType} fallback returned ${response.status}.`);
            const data = await response.json();
            return (data.results || []).map(result => normalizeTonightCandidate(result, mediaType));
        }));
        fallbackSettled.forEach((result, index) => {
            if (result.status === 'rejected') { console.error(`Pick Tonight fallback query failed for ${region}.`, fallbackJobs[index], result.reason); logAppError('pick_tonight', result.reason); }
        });
        const fallback = fallbackSettled
            .filter(result => result.status === 'fulfilled')
            .flatMap(result => result.value)
            .map(candidate => normalizeTonightCandidate(candidate, candidate?.mediaType));
        const fallbackPool = [...uniqueRenderable([...candidates, ...shuffleTonightItems(fallback)])].slice(0, 16);
        candidates = await fetchTonightAvailability(fallbackPool, region);
        candidates = shuffleTonightItems(candidates).slice(0, 3);
        if (candidates.length < 2) console.warn(`Pick Tonight could not find two eligible cards in ${region}.`, { count: candidates.length });
    }
    return shuffleTonightItems(candidates).map(candidate => normalizeTonightCandidate(candidate, candidate?.mediaType))
        .filter(isTonightCandidateRenderable)
        .slice(0, 3);
}

function isTonightCandidateRenderable(candidate) {
    return Boolean(
        candidate?.id &&
        candidate.title &&
        candidate.title !== 'Untitled' &&
        candidate.year &&
        candidate.year !== 'N/A' &&
        candidate.rating &&
        candidate.rating !== 'N/A' &&
        candidate.poster
    );
}

async function renderTonightFreshPicks(candidates) {
    const container = document.getElementById('tonightFreshResults');
    if (!container) return;
    container.replaceChildren();
    if (!candidates.length) {
        const fallback = document.createElement('p');
        fallback.className = 'text-xs text-slate-500';
        fallback.textContent = 'Try a fresh pick again in a moment.';
        container.appendChild(fallback);
        return;
    }
    container.className = 'grid grid-cols-1 gap-2';
    candidates.forEach(rawCandidate => {
        const candidate = normalizeTonightCandidate(rawCandidate, rawCandidate?.mediaType);
        if (!candidate?.id) return;
        const card = document.createElement('article');
        card.className = 'flex min-w-0 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950';
        if (candidate.poster) {
            const poster = document.createElement('img');
            poster.src = candidate.poster.replace('/w200/', '/w500/');
            poster.alt = `Poster for ${candidate.title}`;
            poster.className = 'h-28 w-20 shrink-0 rounded-lg object-cover';
            card.appendChild(poster);
        } else {
            const fallback = document.createElement('div');
            fallback.className = 'flex h-28 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-2xl dark:bg-slate-800';
            fallback.textContent = '🎬';
            card.appendChild(fallback);
        }
        const details = document.createElement('div');
        details.className = 'min-w-0 flex-1';
        const title = document.createElement('h4');
        title.className = 'truncate text-sm font-bold';
        title.textContent = candidate.title;
        const meta = document.createElement('p');
        meta.className = 'mt-1 text-xs text-slate-500 dark:text-slate-400';
        meta.textContent = `${candidate.year || 'N/A'} · ⭐ ${candidate.rating || 'N/A'}`;
        const ott = document.createElement('p');
        ott.className = 'mt-2 truncate text-[11px] font-semibold text-sky-700 dark:text-sky-300';
        ott.textContent = candidate.platform || `Finding streaming availability for ${getActiveRegion()}…`;
        details.append(title, meta, ott);
        const actions = document.createElement('div');
        actions.className = 'mt-2 flex gap-2';
        const trailer = document.createElement('button');
        trailer.type = 'button';
        trailer.className = 'rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-bold dark:border-slate-700';
        trailer.textContent = '▶ Trailer';
        trailer.addEventListener('click', async () => {
            trailer.disabled = true;
            const url = await fetchTMDBTrailerUrl(candidate.mediaType, candidate.id);
            trailer.disabled = false;
            window.open(url, '_blank', 'noopener');
        });
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-white';
        add.textContent = '+ Add';
        add.addEventListener('click', async () => {
            try {
                const saved = await saveCandidateToWatchlist(candidate, add);
                if (saved) {
                    add.textContent = '✓ Added';
                    card.classList.add('opacity-75');
                    generateTonightPicks();
                }
            } catch (error) {
                showToast(error.message || 'Could not add this title.', 'error');
            }
        });
        actions.append(trailer, add);
        details.appendChild(actions);
        card.appendChild(details);
        container.appendChild(card);

        setTonightAvailabilityBadge(candidate);
        ott.textContent = candidate.platform;
    });
}

async function generateTonightPicks() {
    const region = getActiveRegion();
    const requestToken = ++tonightFreshLoadToken;
    await renderTonightWatchlistPicks();
    if (requestToken !== tonightFreshLoadToken || getActiveRegion() !== region) return;
    const container = document.getElementById('tonightFreshResults');
    if (container) {
        container.textContent = 'Finding fresh picks…';
        container.className = 'grid grid-cols-1 gap-2';
    }
    try {
        const candidates = await generateTonightFreshPicks();
        if (requestToken === tonightFreshLoadToken && getActiveRegion() === region) await renderTonightFreshPicks(candidates);
    } catch (error) {
        console.error('Could not generate Pick Tonight recommendations.', error);
        logAppError('pick_tonight', error);
        if (requestToken === tonightFreshLoadToken && getActiveRegion() === region) await renderTonightFreshPicks([]);
    }
}

function openPickTonightModal() {
    trackEvent('pick_tonight_used');
    showModal('pickTonightModal');
    generateTonightPicks();
}

function rerollTonightPicks() {
    trackEvent('pick_tonight_used');
    generateTonightPicks();
}
