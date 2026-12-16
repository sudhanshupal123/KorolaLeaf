(function () {
    const DATA_URL = './Details/Json/data.json';
    const FRONT_IMG_DIR = './images/imgFront/';

    let ALL_FILMS = [];
    let FILMS = [];
    let NUM_FILMS = 0;
    let LOOP_LENGTH = 0;

    function applyFilterState(list) {
        FILMS = list;
        NUM_FILMS = FILMS.length;
        const repeatCount = NUM_FILMS > 0 && NUM_FILMS < 1 ? 10 : 1;
        LOOP_LENGTH = NUM_FILMS * repeatCount;
        liftValues = new Float32Array(LOOP_LENGTH);
    }

    function normalizeFilmItem(item) {
        const rawQty = Number(item.Quantity ?? item.quantity);
        const maxQuantity = Number.isFinite(rawQty) && rawQty > 0 ? Math.floor(rawQty) : 1;
        return {
            id: item.id || '',
            title: (item.title || '').trim(),
            writer: item.writer || item.romaji || '',
            kanji: item.kanji || '',
            year: item.year || '',
            type: item.type || item.genre || '',
            pages: item.pages,
            minutes: item.minutes,
            price: item.price,
            maxQuantity,
            description: item.description || item.synopsis || '',
            coverUrl: item.imgFront ? FRONT_IMG_DIR + item.imgFront : '',
        };
    }

    function getFilmMaxQty(filmOrId) {
        if (filmOrId && typeof filmOrId === 'object' && Number.isFinite(filmOrId.maxQuantity)) {
            return filmOrId.maxQuantity;
        }
        const id = typeof filmOrId === 'string' ? filmOrId : (filmOrId && filmOrId.id);
        const found = ALL_FILMS.find(f => f.id === id);
        return found && Number.isFinite(found.maxQuantity) ? found.maxQuantity : 1;
    }

    function redirectToOffline404() {
        try {
            sessionStorage.setItem('offlineReturnUrl', window.location.href);
        } catch (_) { }
        window.location.replace('./404.html?offline=1');
    }

    window.addEventListener('offline', redirectToOffline404);

    async function loadFilmsData() {
        const res = await fetch(DATA_URL);
        if (!res.ok) {
            throw new Error('Failed to load ' + DATA_URL + ': ' + res.status);
        }
        const raw = await res.json();

        ALL_FILMS = Array.isArray(raw) ? raw.map(normalizeFilmItem) : [];
        applyFilterState(ALL_FILMS.slice());
    }



    const INK_BLOBS = [
        { id: 1, cx: 150, cy: 330, delay: 0 },
        { id: 2, cx: 340, cy: 600, delay: 120 },
        { id: 3, cx: 250, cy: 120, delay: 220 },
        { id: 4, cx: 90, cy: 760, delay: 300 },
        { id: 5, cx: 400, cy: 250, delay: 360 },
        { id: 6, cx: 260, cy: 860, delay: 420 },
        { id: 7, cx: 230, cy: 470, delay: 180 },
    ];


    //  MATH
    function smoothstep(x) {
        const t = Math.max(0, Math.min(1, x));
        return t * t * (3 - 2 * t);
    }

    function B(r) {
        if (Math.abs(r) < 1) return (r + Math.sin(Math.PI * r) / Math.PI) / 2;
        return r >= 1 ? 0.5 : -0.5;
    }

    function calcTapeX(r, ws, d, gap) {
        const spacing = d + Math.max(36, gap * 3.5);
        return r * spacing;
    }

    function calcRelativeIndex(v, s, loopLength) {
        loopLength = loopLength || LOOP_LENGTH;
        let diff = (v - s) % loopLength;
        while (diff > loopLength / 2) diff -= loopLength;
        while (diff < -loopLength / 2) diff += loopLength;
        return diff;
    }

    function normaliseScroll(s, T, loopLength) {
        loopLength = loopLength || LOOP_LENGTH;
        const maxDrift = 4 * loopLength;
        if (Math.abs(s) > maxDrift) {
            const shift = Math.round(s / loopLength) * loopLength;
            return { s: s - shift, T: T - shift };
        }
        return { s, T };
    }

    function getShortestTarget(currentTarget, destFilmIndex, totalFilms) {
        totalFilms = totalFilms || NUM_FILMS;
        const rounded = Math.round(currentTarget);
        const currentMod = ((rounded % totalFilms) + totalFilms) % totalFilms;
        let d = destFilmIndex - currentMod;
        if (d > totalFilms / 2) d -= totalFilms;
        if (d < -totalFilms / 2) d += totalFilms;
        return rounded + d;
    }

    function calcInkBlobRadius(elapsedMs, delayMs, durationMs, maxR) {
        durationMs = durationMs || 1250;
        maxR = maxR || 720;
        if (elapsedMs <= delayMs) return 0;
        const p = Math.min(1, Math.max(0, (elapsedMs - delayMs) / durationMs));
        const easeOutCubic = 1 - Math.pow(1 - p, 3);
        return maxR * easeOutCubic;
    }

    function getBackgroundStyle(imageUrl) {
        return {
            backgroundImage: imageUrl ? 'url("' + imageUrl + '")' : 'none',
            backgroundSize: '100% 100%',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
        };
    }

    function applyBgStyle(el, style) {
        el.style.backgroundImage = style.backgroundImage;
        el.style.backgroundSize = style.backgroundSize;
        el.style.backgroundPosition = style.backgroundPosition;
        el.style.backgroundRepeat = style.backgroundRepeat;
    }

    // ═══════════════════════════════════════════════════════════════
    //  STATE
    // ═══════════════════════════════════════════════════════════════
    let s = 17;
    let target = 17;
    let activeFilmIndex = 5;
    let isDetailOpen = false;
    let hoverIndex = -1;
    let liftValues = new Float32Array(0);

    // Dimensions
    let H = 400, ws = 67.6, d = 210.6, gap = 12;

    // Drag
    let isDragging = false, dragStartX = 0, dragStartT = 17, didDrag = false;

    // ═══════════════════════════════════════════════════════════════
    //  SCROLL SPEED CONTROLLER (100 ms per image scroll)
    // ═══════════════════════════════════════════════════════════════
    const SCROLL_SECONDS_PER_IMAGE = 0.05; // 0.1 = 100 ms per image scroll
    const IMAGES_PER_SECOND = 20 / SCROLL_SECONDS_PER_IMAGE;
    let lastWheelStepTime = 0;
    let isScrollAnimating = false;
    let scrollAnimStartS = 0;
    let scrollAnimTargetS = 0;
    let scrollAnimStartTime = 0;

    // Wheel
    let wheelTimer = null;

    // RAF
    let lastTime = 0;
    let rafId = null;

    // Detail modal
    let inkRafId = null;
    let inkStartTime = 0;

    // ═══════════════════════════════════════════════════════════════
    //  ELEMENTS
    // ═══════════════════════════════════════════════════════════════
    const stage = document.getElementById('stage');
    const shelfSection = document.getElementById('shelf-section');
    const playRing = document.getElementById('play-ring');
    const captionTitle = document.getElementById('caption-title');
    const captionSubtitle = document.getElementById('caption-subtitle');
    const captionYear = document.getElementById('caption-year');
    const arrowPrev = document.getElementById('arrow-prev');
    const arrowNext = document.getElementById('arrow-next');
    const searchInput = document.getElementById('search-input');
    const btnSearchClear = document.getElementById('btn-search-clear');
    const probeEl = document.getElementById('probe');
    const detailModal = document.getElementById('detail-modal');
    const btnClose = document.getElementById('btn-close');
    const modalImg = document.getElementById('modal-img');
    const modalTitleTxt = document.getElementById('modal-title-txt');
    const modalRomaji = document.getElementById('modal-romaji');
    const modalKanji = document.getElementById('modal-kanji');
    const modalYear = document.getElementById('modal-year');
    const modalGenre = document.getElementById('modal-genre');
    const modalRuntime = document.getElementById('modal-runtime');
    const modalSynopsis = document.getElementById('modal-synopsis');
    const modalPrice = document.getElementById('modal-price');
    const btnCart = document.getElementById('btn-cart');
    const cartCountBadge = document.getElementById('cart-count-badge');
    const modalQtyEl = document.querySelector('.modal-quantity');
    const modalAddBtn = document.querySelector('.modal-add');
    const modalMinusBtn = document.querySelector('.modal-minus');
    const modalCartBtn = document.querySelector('.modal-cart');
    const modalCartFeedback = document.getElementById('modal-cart-feedback');
    const cartModal = document.getElementById('cart-modal');
    const btnCartClose = document.getElementById('btn-cart-close');
    const cartHeaderCount = document.getElementById('cart-header-count');
    const cartUserSelect = document.getElementById('cart-user-select');
    const cartNewUserForm = document.getElementById('cart-new-user-form');
    const cartNewUserInput = document.getElementById('cart-new-user-input');
    const cartItemsList = document.getElementById('cart-items-list');
    const cartTotalPrice = document.getElementById('cart-total-price');
    const btnClearCart = document.getElementById('btn-clear-cart');
    const btnCheckout = document.getElementById('btn-checkout');

    // ═══════════════════════════════════════════════════════════════
    //  PER-USER CART STATE
    // ═══════════════════════════════════════════════════════════════
    const STORAGE_USERS_KEY = 'books_cart_users_v1';
    const STORAGE_ACTIVE_USER_KEY = 'books_cart_active_user_v1';
    const STORAGE_CARTS_KEY = 'books_cart_by_user_v1';

    let cartUsers = [];
    let activeUserId = '';
    let cartsByUser = {};
    let currentDetailFilm = null;
    let detailQuantity = 1;
    let feedbackTimer = null;

    function generatePersonalUserId() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return 'user_' + window.crypto.randomUUID();
        }
        return 'user_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    }

    function getCartApiUrl(query) {
        const base = window.location.port === '5000' ? '/api/cart' : 'http://127.0.0.1:5000/api/cart';
        return query ? base + query : base;
    }

    function loadCartStore() {
        try {
            const rawUsers = localStorage.getItem(STORAGE_USERS_KEY);
            const rawActive = localStorage.getItem(STORAGE_ACTIVE_USER_KEY);
            const rawCarts = localStorage.getItem(STORAGE_CARTS_KEY);

            if (rawUsers) {
                const parsedUsers = JSON.parse(rawUsers);
                if (Array.isArray(parsedUsers)) {
                    cartUsers = parsedUsers;
                }
            }
            if (rawCarts) {
                const parsedCarts = JSON.parse(rawCarts);
                if (parsedCarts && typeof parsedCarts === 'object') {
                    cartsByUser = parsedCarts;
                }
            }
            if (rawActive && rawActive !== 'guest') {
                activeUserId = rawActive;
            } else {
                activeUserId = generatePersonalUserId();
            }
            if (!cartUsers.some(u => u.id === activeUserId)) {
                cartUsers.push({ id: activeUserId, name: activeUserId });
            }
            if (!Array.isArray(cartsByUser[activeUserId])) {
                cartsByUser[activeUserId] = [];
            }
            localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(cartUsers));
            localStorage.setItem(STORAGE_ACTIVE_USER_KEY, activeUserId);
            localStorage.setItem(STORAGE_CARTS_KEY, JSON.stringify(cartsByUser));
        } catch (err) {
            console.warn('Failed to load cart store:', err);
            if (!activeUserId) activeUserId = generatePersonalUserId();
        }
    }

    function saveCartStore() {
        try {
            localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(cartUsers));
            localStorage.setItem(STORAGE_ACTIVE_USER_KEY, activeUserId);
            localStorage.setItem(STORAGE_CARTS_KEY, JSON.stringify(cartsByUser));
        } catch (err) {
            console.warn('Failed to save cart store:', err);
        }
    }

    function getActiveUser() {
        return cartUsers.find(u => u.id === activeUserId) || cartUsers[0];
    }

    function getActiveCart() {
        if (!Array.isArray(cartsByUser[activeUserId])) {
            cartsByUser[activeUserId] = [];
        }
        return cartsByUser[activeUserId];
    }

    function updateCartBadge() {
        const cart = getActiveCart();
        const totalQty = cart.reduce((sum, item) => sum + (item.quantity || 0), 0);
        if (cartCountBadge) {
            cartCountBadge.textContent = String(totalQty);
        }
        if (cartHeaderCount) {
            cartHeaderCount.textContent = totalQty + (totalQty === 1 ? ' ITEM' : ' ITEMS');
        }
    }

    function renderUserSelect() {
        if (!cartUserSelect) return;
        cartUserSelect.innerHTML = '';
        cartUsers.forEach(user => {
            const opt = document.createElement('option');
            opt.value = user.id;
            const userCart = Array.isArray(cartsByUser[user.id]) ? cartsByUser[user.id] : [];
            const count = userCart.reduce((sum, item) => sum + (item.quantity || 0), 0);
            opt.textContent = user.name + ' (' + count + ')';
            if (user.id === activeUserId) opt.selected = true;
            cartUserSelect.appendChild(opt);
        });
    }

    function renderCartModal() {
        renderUserSelect();
        updateCartBadge();
        if (!cartItemsList || !cartTotalPrice) return;

        const cart = getActiveCart();
        cartItemsList.innerHTML = '';

        if (cart.length === 0) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'cart-empty';
            emptyEl.textContent = 'Your cart is empty.';
            cartItemsList.appendChild(emptyEl);
            cartTotalPrice.innerHTML = '&#x20B9;0';
            return;
        }

        let totalAmount = 0;
        
        cart.forEach(item => {
            const unitPrice = Number(item.price) || 0;
            const subtotal = unitPrice * item.quantity;
            totalAmount += subtotal;

            const row = document.createElement('div');
            row.className = 'cart-item';

            const matchedFilm = ALL_FILMS.find(
                f => f.id === item.id || (item.title && f.title === item.title)
            );
            const fallbackUrls = [
                item.coverUrl,
                matchedFilm && matchedFilm.coverUrl,
            ].filter(Boolean);

            const img = document.createElement('img');
            img.className = 'cart-item-img';
            img.alt = item.title || 'Book cover';
            img.loading = 'lazy';
            let imgAttempt = 0;
            if (fallbackUrls.length > 0) {
                img.src = fallbackUrls[0];
                img.onerror = () => {
                    imgAttempt += 1;
                    if (imgAttempt < fallbackUrls.length) {
                        img.src = fallbackUrls[imgAttempt];
                    } else {
                        img.onerror = null;
                        img.style.visibility = 'hidden';
                    }
                };
            } else {
                img.style.visibility = 'hidden';
            }

            const info = document.createElement('div');
            info.className = 'cart-item-info';

            const title = document.createElement('div');
            title.className = 'cart-item-title';
            title.textContent = item.title;

            const meta = document.createElement('div');
            meta.className = 'cart-item-meta';
            meta.innerHTML = (item.writer ? item.writer + ' · ' : '') + '&#x20B9;' + unitPrice;

            const controls = document.createElement('div');
            controls.className = 'cart-item-controls';

            const minusBtn = document.createElement('button');
            minusBtn.type = 'button';
            minusBtn.className = 'cart-qty-btn';
            minusBtn.textContent = '-';
            minusBtn.setAttribute('aria-label', 'Decrease quantity of ' + item.title);
            minusBtn.addEventListener('click', () => updateCartItemQty(item.id, -1));

            const qtyVal = document.createElement('span');
            qtyVal.className = 'cart-qty-val';
            qtyVal.textContent = String(item.quantity);

            const plusBtn = document.createElement('button');
            plusBtn.type = 'button';
            plusBtn.className = 'cart-qty-btn';
            plusBtn.textContent = '+';
            plusBtn.setAttribute('aria-label', 'Increase quantity of ' + item.title);
            plusBtn.addEventListener('click', () => updateCartItemQty(item.id, 1));

            controls.appendChild(minusBtn);
            controls.appendChild(qtyVal);
            controls.appendChild(plusBtn);

            info.appendChild(title);
            info.appendChild(meta);
            info.appendChild(controls);

            const right = document.createElement('div');
            right.className = 'cart-item-right';

            const subEl = document.createElement('div');
            subEl.className = 'cart-item-subtotal';
            subEl.innerHTML = '&#x20B9;' + subtotal;

            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'cart-item-remove';
            removeBtn.textContent = 'Remove';
            removeBtn.addEventListener('click', () => removeCartItem(item.id));

            right.appendChild(subEl);
            right.appendChild(removeBtn);

            row.appendChild(img);
            row.appendChild(info);
            row.appendChild(right);
            cartItemsList.appendChild(row);
        });

        cartTotalPrice.innerHTML = '&#x20B9;' + totalAmount;
    }

    function addToUserCart(film, quantity) {
        if (!film || quantity < 1) return { added: 0, maxQty: 1 };
        const maxQty = getFilmMaxQty(film);
        const cart = getActiveCart();
        const existing = cart.find(item => item.id === film.id);
        let added = 0;
        if (existing) {
            const nextQty = Math.min(maxQty, existing.quantity + quantity);
            added = Math.max(0, nextQty - existing.quantity);
            existing.quantity = nextQty;
        } else {
            const initialQty = Math.min(maxQty, quantity);
            added = initialQty;
            cart.push({
                id: film.id,
                title: film.title,
                writer: film.writer,
                price: Number(film.price) || 0,
                coverUrl: film.coverUrl,
                quantity: initialQty,
            });
        }
        saveCartStore();
        updateCartBadge();
        if (cartModal && !cartModal.hidden) {
            renderCartModal();
        }
        return { added, maxQty };
    }

    function updateCartItemQty(filmId, delta) {
        const cart = getActiveCart();
        const idx = cart.findIndex(item => item.id === filmId);
        if (idx === -1) return;
        const maxQty = getFilmMaxQty(filmId);
        const nextQty = cart[idx].quantity + delta;
        if (delta > 0 && nextQty > maxQty) {
            cart[idx].quantity = maxQty;
        } else {
            cart[idx].quantity = nextQty;
        }
        if (cart[idx].quantity <= 0) {
            cart.splice(idx, 1);
        }
        saveCartStore();
        renderCartModal();
    }

    function removeCartItem(filmId) {
        const cart = getActiveCart();
        cartsByUser[activeUserId] = cart.filter(item => item.id !== filmId);
        saveCartStore();
        renderCartModal();
    }

    function clearActiveCart() {
        cartsByUser[activeUserId] = [];
        saveCartStore();
        renderCartModal();
    }

    function switchUser(userId) {
        if (!cartUsers.some(u => u.id === userId)) return;
        activeUserId = userId;
        if (!Array.isArray(cartsByUser[activeUserId])) {
            cartsByUser[activeUserId] = [];
        }
        if (cartCheckoutMsg) cartCheckoutMsg.textContent = '';
        saveCartStore();
        renderCartModal();
    }

    function createAndSwitchUser(rawName) {
        const name = (rawName || '').trim();
        if (!name) return;
        const existing = cartUsers.find(u => u.name.toLowerCase() === name.toLowerCase());
        if (existing) {
            switchUser(existing.id);
            return;
        }
        const id = 'user_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        cartUsers.push({ id, name });
        cartsByUser[id] = [];
        activeUserId = id;
        if (cartCheckoutMsg) cartCheckoutMsg.textContent = '';
        saveCartStore();
        renderCartModal();
    }

    function openCartModal() {
        if (!cartModal) return;
        renderCartModal();
        cartModal.hidden = false;
    }

    function closeCartModal() {
        if (!cartModal) return;
        cartModal.hidden = true;
    }

    // ═══════════════════════════════════════════════════════════════
    //  MEASUREMENT
    // ═══════════════════════════════════════════════════════════════
    function measure() {
        H = probeEl.getBoundingClientRect().height || 400;
        ws = H * 142 / 1000;
        d = H * 474 / 800;
        gap = H * 0.06;
        stage.style.setProperty('--ws', ws + 'px');
        stage.style.setProperty('--d', d + 'px');
        // Also update root (for tape CSS vars to pick up)
        document.documentElement.style.setProperty('--ws', ws + 'px');
        document.documentElement.style.setProperty('--d', d + 'px');
    }

    // ═══════════════════════════════════════════════════════════════
    //  WINDOWED TAPE CREATION + LRU IMAGE/TAPE CACHE (MAX 100)
    // ═══════════════════════════════════════════════════════════════
    const PREFETCH_AHEAD = 3;
    const MAX_CACHED_IMAGES = 100;
    const MAX_CACHED_TAPES = 100;
    const activeTapeMap = new Map();
    const tapeCache = new Map();
    const downloadedImageCache = new Map();
    let lastSyncedS = null;
    let lastSyncedWidth = 0;

    function createFacePicture(url, altText, highPriority) {
        if (!url) return null;
        const picture = document.createElement('picture');
        picture.className = 'tape-picture';

        const source = document.createElement('source');
        source.srcset = url;
        source.type = 'image/webp';

        const img = document.createElement('img');
        img.src = url;
        img.alt = altText || '';
        img.loading = 'eager';
        img.decoding = 'async';
        img.draggable = false;
        if (highPriority) {
            img.setAttribute('fetchpriority', 'high');
        }

        picture.appendChild(source);
        picture.appendChild(img);
        return picture;
    }

    function createTapeElement(v, isHighPriority) {
        const filmIndex = v % NUM_FILMS;
        const film = FILMS[filmIndex];

        const tape = document.createElement('div');
        tape.className = 'tape';
        tape.dataset.tapeIndex = v;

        // 2D Front Cover only (imgFront)
        const cv = document.createElement('div');
        cv.className = 'cv';
        const cvPic = createFacePicture(film.coverUrl, film.title + ' cover', isHighPriority);
        if (cvPic) cv.appendChild(cvPic);
        const cvShade = document.createElement('div');
        cvShade.className = 'shade';
        cv.appendChild(cvShade);

        tape.appendChild(cv);

        // Events
        tape.addEventListener('pointerenter', () => { hoverIndex = v; });
        tape.addEventListener('pointerleave', () => { if (hoverIndex === v) hoverIndex = -1; });
        tape.addEventListener('click', (e) => handleTapeClick(v, e));

        return { el: tape, cv, cvShade };
    }

    function isTapeOnDisplay(v, centerS) {
        if (LOOP_LENGTH === 0) return false;
        const r = calcRelativeIndex(v, centerS, LOOP_LENGTH);
        const x = calcTapeX(r, ws, d, gap);
        const halfViewport = (window.innerWidth || 1200) / 2;
        const edgeBuffer = Math.max(d, ws * 1.5);
        return Math.abs(x) <= halfViewport + edgeBuffer;
    }

    function getVisibleWindowIndices(centerS) {
        const desired = new Set();
        if (LOOP_LENGTH === 0) return desired;
        for (let v = 0; v < LOOP_LENGTH; v++) {
            if (isTapeOnDisplay(v, centerS)) {
                desired.add(v);
            }
        }
        return desired;
    }

    function storeDownloadedImage(url, img) {
        if (!url) return;
        if (downloadedImageCache.has(url)) {
            downloadedImageCache.delete(url);
        }
        downloadedImageCache.set(url, img);
        while (downloadedImageCache.size > MAX_CACHED_IMAGES) {
            const oldestUrl = downloadedImageCache.keys().next().value;
            downloadedImageCache.delete(oldestUrl);
        }
    }

    function prefetchUrl(url) {
        if (!url) return;
        if (downloadedImageCache.has(url)) {
            const existing = downloadedImageCache.get(url);
            downloadedImageCache.delete(url);
            downloadedImageCache.set(url, existing);
            return;
        }
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        storeDownloadedImage(url, img);
        if (typeof img.decode === 'function') {
            img.decode().catch(() => {});
        }
    }

    function prefetchAround(centerS, desiredSet) {
        if (LOOP_LENGTH === 0 || NUM_FILMS === 0) return;
        const centerV = ((Math.round(centerS) % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH;
        const halfVisible = Math.ceil((desiredSet ? desiredSet.size : 10) / 2);

        for (let step = 1; step <= PREFETCH_AHEAD; step++) {
            const aheadV = ((centerV + halfVisible + step) % LOOP_LENGTH + LOOP_LENGTH) % LOOP_LENGTH;
            const behindV = ((centerV - halfVisible - step) % LOOP_LENGTH + LOOP_LENGTH) % LOOP_LENGTH;
            [aheadV, behindV].forEach((vIdx) => {
                const film = FILMS[vIdx % NUM_FILMS];
                if (!film) return;
                prefetchUrl(film.coverUrl);
            });
        }
    }

    function syncVisibleTapes(centerS, force = false) {
        if (LOOP_LENGTH === 0) return;
        const vw = window.innerWidth || 1200;
        if (
            !force &&
            lastSyncedS !== null &&
            Math.abs(centerS - lastSyncedS) < 0.15 &&
            lastSyncedWidth === vw &&
            activeTapeMap.size > 0
        ) {
            return;
        }
        lastSyncedS = centerS;
        lastSyncedWidth = vw;

        const desired = getVisibleWindowIndices(centerS);

        // Hide books outside the display (keep them stored in tapeCache instead of removing)
        for (const [v, tapeObj] of activeTapeMap.entries()) {
            if (!desired.has(v)) {
                if (hoverIndex === v) hoverIndex = -1;
                tapeObj.el.style.display = 'none';
                activeTapeMap.delete(v);
            }
        }

        // Show or create books entering the display and store them in tapeCache
        for (const v of desired) {
            if (activeTapeMap.has(v)) continue;

            let tapeObj = tapeCache.get(v);
            if (tapeObj) {
                tapeCache.delete(v);
                tapeCache.set(v, tapeObj);
                tapeObj.el.style.display = '';
            } else {
                const dist = Math.abs(calcRelativeIndex(v, centerS, LOOP_LENGTH));
                tapeObj = createTapeElement(v, dist <= 2);
                const film = FILMS[v % NUM_FILMS];
                if (film) {
                    prefetchUrl(film.coverUrl);
                }
                stage.appendChild(tapeObj.el);
                tapeCache.set(v, tapeObj);
            }
            activeTapeMap.set(v, tapeObj);
        }

        // When stored tapes exceed 100, remove oldest off-screen entries one by one
        if (tapeCache.size > MAX_CACHED_TAPES) {
            for (const [cachedV, cachedTape] of tapeCache.entries()) {
                if (tapeCache.size <= MAX_CACHED_TAPES) break;
                if (!desired.has(cachedV)) {
                    cachedTape.el.remove();
                    tapeCache.delete(cachedV);
                }
            }
        }

        prefetchAround(centerS, desired);
    }

    function buildTapes() {
        stage.innerHTML = '';
        activeTapeMap.clear();
        tapeCache.clear();
        hoverIndex = -1;
        lastSyncedS = null;
        syncVisibleTapes(s, true);
    }

    // ═══════════════════════════════════════════════════════════════
    //  CAPTION ANIMATION
    // ═══════════════════════════════════════════════════════════════
    function swapLine(slotEl, newText) {
        if (!slotEl) return;
        slotEl.innerHTML = '';
        const newSpan = document.createElement('span');
        newSpan.innerHTML = newText;
        slotEl.appendChild(newSpan);
    }

    function updateCaption(film, dir, skip) {
        if (!film) return;
        swapLine(captionTitle, film.title, dir, skip);
        swapLine(captionSubtitle, film.writer + (film.kanji ? '　' + film.kanji : ''), dir, skip);
        swapLine(captionYear, film.year + '', dir, skip);
    }

    // ═══════════════════════════════════════════════════════════════
    //  FILM NAVIGATION & SEARCH FILTER
    // ═══════════════════════════════════════════════════════════════
    function setTargetFilm(filmIndex) {
        if (NUM_FILMS === 0) return;
        const prevFilm = activeFilmIndex;
        activeFilmIndex = ((filmIndex % NUM_FILMS) + NUM_FILMS) % NUM_FILMS;
        target = getShortestTarget(target, activeFilmIndex);

        scrollAnimStartS = s;
        scrollAnimTargetS = target;
        scrollAnimStartTime = performance.now();
        isScrollAnimating = true;

        const dir = activeFilmIndex >= prevFilm ? 1 : -1;
        updateCaption(FILMS[activeFilmIndex], dir, false);
        updateCaption(FILMS[activeFilmIndex], dir, true);
    }

    function stepScroll(dir) {
        if (NUM_FILMS === 0) return;
        const now = performance.now();
        if (now - lastWheelStepTime < SCROLL_SECONDS_PER_IMAGE * 1000) return;
        lastWheelStepTime = now;

        const nextIdx = ((activeFilmIndex + dir) % NUM_FILMS + NUM_FILMS) % NUM_FILMS;
        setTargetFilm(nextIdx);
    }

    function prevFilm() {
        stepScroll(-1);
    }

    function nextFilm() {
        stepScroll(1);
    }

    function filterFilms(query) {
        const q = (query || '').trim().toLowerCase();
        if (btnSearchClear) {
            btnSearchClear.hidden = q.length === 0;
        }
        const filtered = q
            ? ALL_FILMS.filter(film =>
                film.title.toLowerCase().includes(q) ||
                film.writer.toLowerCase().includes(q)
            )
            : ALL_FILMS.slice();

        applyFilterState(filtered);
        buildTapes();

        if (NUM_FILMS === 0) {
            activeFilmIndex = 0;
            s = 0;
            target = 0;
            dragStartT = 0;
            swapLine(captionTitle, 'No matches found', 1, true);
            swapLine(captionSubtitle, '', 1, true);
            swapLine(captionYear, '', 1, true);
            return;
        }

        const initialIndex = q ? 0 : Math.min(Math.floor(NUM_FILMS / 2), NUM_FILMS - 1);
        activeFilmIndex = initialIndex;
        s = initialIndex;
        target = initialIndex;
        dragStartT = initialIndex;
        updateCaption(FILMS[activeFilmIndex], 1, true);
    }

    // ═══════════════════════════════════════════════════════════════
    //  DETAIL MODAL
    // ═══════════════════════════════════════════════════════════════
    function getActiveTapeRect() {
        // Find the active tape element at the center and get its cover face screen rect
        for (let v = 0; v < LOOP_LENGTH; v++) {
            const filmIndex = v % NUM_FILMS;
            if (filmIndex === activeFilmIndex && Math.abs(calcRelativeIndex(v, s, LOOP_LENGTH)) < 0.6) {
                const tapeObj = activeTapeMap.get(v);
                if (tapeObj) {
                    const rect = tapeObj.cv.getBoundingClientRect();
                    // May be zero if not rendered; fall back to center
                    if (rect.width > 1) return rect;
                }
            }
        }
        // Fallback center rect
        const W = window.innerWidth, Hv = window.innerHeight;
        return { left: W / 2 - d / 2, top: Hv / 2 - H / 2, width: d, height: H };
    }

    function openDetail(filmIndex) {
        if (isDetailOpen || !FILMS[filmIndex]) return;
        isDetailOpen = true;

        const film = FILMS[filmIndex];
        currentDetailFilm = film;
        detailQuantity = 1;
        if (modalQtyEl) modalQtyEl.textContent = '1';
        if (modalCartFeedback) modalCartFeedback.textContent = '';
        // Fill modal content
        modalImg.setAttribute('href', film.coverUrl);
        modalImg.setAttribute('x', 0);
        modalImg.setAttribute('y', 0);
        modalImg.setAttribute('width', 500);
        modalImg.setAttribute('height', 960);
        // reset SVG viewBox for correct aspect
        document.getElementById('modal-poster-svg').setAttribute('viewBox', '0 0 500 960');

        modalTitleTxt.textContent = film.title;
        modalRomaji.textContent = film.writer;
        modalKanji.textContent = film.kanji;
        modalYear.textContent = film.year;
        modalGenre.textContent = film.type;
        modalRuntime.textContent = film.pages ? film.pages + ' pages' : (film.minutes ? film.minutes + ' min' : '');
        modalSynopsis.textContent = film.description;
        modalPrice.innerHTML = '&#x20B9;' + film.price;

        // Reset ink blobs
        for (let i = 1; i <= 7; i++) {
            document.getElementById('ink-b' + i).setAttribute('r', 0);
        }

        // Get cover rect for clip-path animation
        const rect = getActiveTapeRect();
        const W = window.innerWidth, Hv = window.innerHeight;
        const t = rect.top, l = rect.left, b = Hv - rect.bottom, r = W - rect.right;
        const topPct = (t / Hv * 100).toFixed(2) + '%';
        const leftPct = (l / W * 100).toFixed(2) + '%';
        const bottomPct = (b / Hv * 100).toFixed(2) + '%';
        const rightPct = (r / W * 100).toFixed(2) + '%';

        detailModal.style.visibility = 'visible';
        detailModal.style.clipPath = 'inset(' + topPct + ' ' + rightPct + ' ' + bottomPct + ' ' + leftPct + ' round 3px)';

        // Animate clip-path to full
        const anim = detailModal.animate(
            [
                { clipPath: 'inset(' + topPct + ' ' + rightPct + ' ' + bottomPct + ' ' + leftPct + ' round 3px)' },
                { clipPath: 'inset(0% 0% 0% 0% round 0px)' }
            ],
            { duration: 680, easing: 'cubic-bezier(0.2,0.8,0.2,1)', fill: 'forwards' }
        );
        anim.onfinish = () => {
            detailModal.style.clipPath = 'inset(0% 0% 0% 0%)';
        };

        // Animate modal lines up
        const lines = document.querySelectorAll('#modal-info .modal-line');
        lines.forEach((line, idx) => {
            const inner = line.firstElementChild || line;
            inner.style.transform = 'translateY(24px)';
            inner.style.opacity = '0';
            setTimeout(() => {
                inner.animate(
                    [{ transform: 'translateY(24px)', opacity: 0 },
                    { transform: 'translateY(0px)', opacity: 1 }],
                    { duration: 500, delay: 0, easing: 'cubic-bezier(0.2,0.8,0.2,1)', fill: 'forwards' }
                );
            }, 620 + idx * 75);
        });

        // Start ink bleed animation
        inkStartTime = performance.now();
        if (inkRafId) cancelAnimationFrame(inkRafId);
        function animateInk() {
            const elapsed = performance.now() - inkStartTime;
            let allDone = true;
            INK_BLOBS.forEach((blob, i) => {
                const r = calcInkBlobRadius(elapsed, blob.delay, 1250, 720);
                document.getElementById('ink-b' + blob.id).setAttribute('r', r);
                if (r < 720) allDone = false;
            });
            if (!allDone) {
                inkRafId = requestAnimationFrame(animateInk);
            }
        }
        inkRafId = requestAnimationFrame(animateInk);
    }

    function closeDetail() {
        if (!isDetailOpen) return;

        const rect = getActiveTapeRect();
        const W = window.innerWidth, Hv = window.innerHeight;
        const t = rect.top, l = rect.left, b = Hv - rect.bottom, r = W - rect.right;
        const topPct = (t / Hv * 100).toFixed(2) + '%';
        const leftPct = (l / W * 100).toFixed(2) + '%';
        const bottomPct = (b / Hv * 100).toFixed(2) + '%';
        const rightPct = (r / W * 100).toFixed(2) + '%';

        const anim = detailModal.animate(
            [
                { clipPath: 'inset(0% 0% 0% 0% round 0px)' },
                { clipPath: 'inset(' + topPct + ' ' + rightPct + ' ' + bottomPct + ' ' + leftPct + ' round 3px)' }
            ],
            { duration: 480, easing: 'cubic-bezier(0.6,0,1,1)', fill: 'forwards' }
        );
        anim.onfinish = () => {
            isDetailOpen = false;
            detailModal.style.visibility = 'hidden';
            detailModal.style.clipPath = 'inset(50% 50% 50% 50%)';
            if (inkRafId) { cancelAnimationFrame(inkRafId); inkRafId = null; }
        };
    }

    function handleTapeClick(v, e) {
        if (didDrag || NUM_FILMS === 0) return;
        const filmIndex = v % NUM_FILMS;
        const r = calcRelativeIndex(v, s, LOOP_LENGTH);
        if (filmIndex === activeFilmIndex && Math.abs(r) < 0.6 && !isDetailOpen) {
            openDetail(filmIndex);
            return;
        }
        // Move the clicked book directly to the middle of the screen
        activeFilmIndex = filmIndex;
        target = Math.round(s) + Math.round(r);
        const dir = r >= 0 ? 1 : -1;
        updateCaption(FILMS[activeFilmIndex], dir, false);
    }

    // ═══════════════════════════════════════════════════════════════
    //  RAF LOOP
    // ═══════════════════════════════════════════════════════════════
    function raf(time) {
        rafId = requestAnimationFrame(raf);
        const dt = Math.min((time - lastTime) / 1000, 0.1);
        lastTime = time;
        if (dt <= 0) return;

        const W = window.innerWidth;
        const Hv = window.innerHeight;

        if (NUM_FILMS === 0 || LOOP_LENGTH === 0) {
            playRing.style.transform = 'scale(0)';
            return;
        }

        // Smooth eased scroll animation (ease-out cubic over SCROLL_SECONDS_PER_IMAGE)
        if (isDragging) {
            isScrollAnimating = false;
            s += (target - s) * (1 - Math.exp(-18 * dt));
        } else if (isScrollAnimating) {
            const durationMs = Math.max(50, SCROLL_SECONDS_PER_IMAGE * 1000);
            const progress = Math.min(1, Math.max(0, (time - scrollAnimStartTime) / durationMs));
            const eased = 1 - Math.pow(1 - progress, 3);
            s = scrollAnimStartS + (scrollAnimTargetS - scrollAnimStartS) * eased;
            if (progress >= 1) {
                s = scrollAnimTargetS;
                isScrollAnimating = false;
            }
        } else {
            s += (target - s) * (1 - Math.exp(-8 * dt));
        }

        // Normalise scroll
        const prevS = s;
        const ns = normaliseScroll(s, target, LOOP_LENGTH);
        const shift = ns.s - prevS;
        s = ns.s; target = ns.T;
        if (shift !== 0) {
            scrollAnimStartS += shift;
            scrollAnimTargetS += shift;
        }

        // Keep only 20 books rendered around current scroll position (+1 / -1)
        syncVisibleTapes(s);

        // Active film from s
        const sRound = ((Math.round(s) % NUM_FILMS) + NUM_FILMS) % NUM_FILMS;
        if (sRound !== activeFilmIndex && !isDragging) {
            // Film changed during inertia
            // (caption already updated via setTargetFilm)
        }

        // Shelf center Y (in viewport)
        const shelfCenterY = Hv / 2;

        // Loop over only the 20 rendered tapes in the active window
        for (const [v, tapeObj] of activeTapeMap.entries()) {
            const r = calcRelativeIndex(v, s, LOOP_LENGTH);
            const absR = Math.abs(r);

            tapeObj.el.style.display = '';

            // Lift spring
            const targetLift = (hoverIndex === v && !isDetailOpen) ? 1 : 0;
            liftValues[v] += (targetLift - liftValues[v]) * (1 - Math.exp(-10 * dt));
            const lift = liftValues[v] * H * 0.04;

            // X position & arched 2D layout matching stepped carousel design
            const x = calcTapeX(r, ws, d, gap);
            const clampedR = Math.min(absR, 4);
            const arcY = Math.pow(clampedR, 1.35) * 28 - 16;
            const cardScale = 1.12 - 0.10 * clampedR;
            const cardOpacity = Math.max(0.28, 1 - 0.19 * clampedR);

            // Apply 2D transform, opacity & stacking order
            tapeObj.el.style.zIndex = Math.round(1000 - absR * 100);
            tapeObj.el.style.opacity = cardOpacity.toFixed(3);
            tapeObj.el.style.transform =
                'translate3d(' + x.toFixed(2) + 'px,' + (arcY - lift).toFixed(2) + 'px,0)' +
                ' scale(' + cardScale.toFixed(4) + ')';

            // Subtle shade on outer cards
            const shadeOp = Math.min(0.28, Math.max(0, (absR - 2.5) * 0.1));
            tapeObj.cvShade.style.opacity = shadeOp;
        }

        // Play ring
        const activeR = calcRelativeIndex(
            ((Math.round(s) % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH, s, LOOP_LENGTH
        );
        const ringProgress = smoothstep(1 - Math.abs(activeR) * 2);
        const ringX = W / 2 + 0;
        const ringY = shelfCenterY - 40 + H * 0.36;
        playRing.style.left = (ringX - 21).toFixed(1) + 'px';
        playRing.style.top = (ringY - 21).toFixed(1) + 'px';
        playRing.style.transform = 'scale(' + ringProgress.toFixed(3) + ')';
    }

    // ═══════════════════════════════════════════════════════════════
    //  EVENTS
    // ═══════════════════════════════════════════════════════════════
    // Pointer move
    window.addEventListener('pointermove', (e) => {
        if (isDragging) {
            const dx = e.clientX - dragStartX;
            if (!didDrag && Math.abs(dx) > 4) {
                didDrag = true;
                try { shelfSection.setPointerCapture(e.pointerId); } catch (_) { }
            }
            if (didDrag) {
                const filmWidth = d + Math.max(24, gap * 2);
                target = dragStartT - dx / filmWidth;
            }
        }
    });

    // Pointer down on shelf
    shelfSection.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || NUM_FILMS === 0) return;
        isDragging = true;
        didDrag = false;
        dragStartX = e.clientX;
        dragStartT = target;
    });

    // Pointer up
    window.addEventListener('pointerup', (e) => {
        if (!isDragging) return;
        isDragging = false;
        if (!didDrag || NUM_FILMS === 0) return;
        // Snap target to nearest film
        target = Math.round(target);
        // Update active film from snapped target
        const fi = ((Math.round(target) % NUM_FILMS) + NUM_FILMS) % NUM_FILMS;
        if (fi !== activeFilmIndex) {
            const dir = fi > activeFilmIndex ? 1 : -1;
            activeFilmIndex = fi;
            updateCaption(FILMS[fi], dir, false);
        }
    });

    window.addEventListener('pointercancel', () => {
        if (isDragging) {
            isDragging = false;
            target = Math.round(target);
        }
    });

    // Wheel (1 second = 1 image scroll controller, shared with keyboard & arrow buttons)
    window.addEventListener('wheel', (e) => {
        const cm = document.getElementById('checkout-modal');
        if (isDetailOpen || (cartModal && !cartModal.hidden) || (cm && !cm.hidden) || NUM_FILMS === 0) return;
        e.preventDefault();
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (delta === 0) return;

        stepScroll(delta > 0 ? 1 : -1);
    }, { passive: false });

    // Keyboard
    window.addEventListener('keydown', (e) => {
        const cm = document.getElementById('checkout-modal');
        const activeTag = document.activeElement ? document.activeElement.tagName : '';
        if (
            document.activeElement === searchInput ||
            document.activeElement === cartNewUserInput ||
            document.activeElement === cartUserSelect ||
            (cm && !cm.hidden && (activeTag === 'INPUT' || activeTag === 'TEXTAREA'))
        ) {
            if (e.key === 'Escape') {
                document.activeElement.blur();
            }
            return;
        }
        if (e.key === 'Escape' && cm && !cm.hidden) {
            closeCheckoutModal();
            return;
        }
        if (cm && !cm.hidden) return;
        if (e.key === 'Escape' && cartModal && !cartModal.hidden) {
            closeCartModal();
            return;
        }
        if (cartModal && !cartModal.hidden) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); prevFilm(); }
        if (e.key === 'ArrowRight') { e.preventDefault(); nextFilm(); }
        if (e.key === 'Enter' && !isDetailOpen) { openDetail(activeFilmIndex); }
        if (e.key === 'Escape' && isDetailOpen) { closeDetail(); }
    });

    // Search filter
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            filterFilms(e.target.value);
        });
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                searchInput.blur();
            }
        });
    }
    if (btnSearchClear) {
        btnSearchClear.addEventListener('click', () => {
            if (searchInput) {
                searchInput.value = '';
                searchInput.focus();
            }
            filterFilms('');
        });
    }

    // Arrows
    arrowPrev.addEventListener('click', () => prevFilm());
    arrowNext.addEventListener('click', () => nextFilm());

    // Play ring
    playRing.addEventListener('click', () => {
        openDetail(activeFilmIndex);
    });

    // Close modal
    btnClose.addEventListener('click', () => closeDetail());
    detailModal.addEventListener('click', (e) => {
        if (e.target === detailModal) closeDetail();
    });

    // Detail modal quantity & add to cart
    if (modalAddBtn) {
        modalAddBtn.addEventListener('click', () => {
            const maxQty = getFilmMaxQty(currentDetailFilm);
            if (detailQuantity < maxQty) {
                detailQuantity += 1;
                if (modalQtyEl) modalQtyEl.textContent = String(detailQuantity);
            } else if (modalCartFeedback) {
                modalCartFeedback.textContent = 'MAX AVAILABLE QUANTITY: ' + maxQty;
                if (feedbackTimer) clearTimeout(feedbackTimer);
                feedbackTimer = setTimeout(() => {
                    if (modalCartFeedback) modalCartFeedback.textContent = '';
                }, 2500);
            }
        });
    }
    if (modalMinusBtn) {
        modalMinusBtn.addEventListener('click', () => {
            if (detailQuantity > 1) {
                detailQuantity -= 1;
                if (modalQtyEl) modalQtyEl.textContent = String(detailQuantity);
            }
        });
    }
    if (modalCartBtn) {
        modalCartBtn.addEventListener('click', () => {
            if (!currentDetailFilm) return;
            const result = addToUserCart(currentDetailFilm, detailQuantity);
            if (modalCartFeedback) {
                modalCartFeedback.textContent = result.added > 0
                    ? 'ADDED ' + result.added + ' × ' + currentDetailFilm.title
                    : 'MAX QUANTITY (' + result.maxQty + ') ALREADY IN CART';
                if (feedbackTimer) clearTimeout(feedbackTimer);
                feedbackTimer = setTimeout(() => {
                    if (modalCartFeedback) modalCartFeedback.textContent = '';
                }, 2500);
            }
            detailQuantity = 1;
            if (modalQtyEl) modalQtyEl.textContent = '1';
        });
    }

    // Home page cart button & cart modal events
    if (btnCart) {
        btnCart.addEventListener('click', () => openCartModal());
    }
    if (btnCartClose) {
        btnCartClose.addEventListener('click', () => closeCartModal());
    }
    if (cartModal) {
        cartModal.addEventListener('click', (e) => {
            if (e.target === cartModal) closeCartModal();
        });
    }
    if (cartUserSelect) {
        cartUserSelect.addEventListener('change', (e) => {
            switchUser(e.target.value);
        });
    }
    if (cartNewUserForm) {
        cartNewUserForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (!cartNewUserInput) return;
            createAndSwitchUser(cartNewUserInput.value);
            cartNewUserInput.value = '';
        });
    }
    if (btnClearCart) {
        btnClearCart.addEventListener('click', () => clearActiveCart());
    }
    let checkoutModal = null;
    let isOrderConfirmed = false;
    let orderJsonFileHandle = null;

    // Set window.KOROLALEAF_API_BASE (e.g. 'https://your-backend.onrender.com') when hosting frontend on GitHub Pages.
    const API_BASE_URL = (typeof window !== 'undefined' && window.KOROLALEAF_API_BASE)
        ? String(window.KOROLALEAF_API_BASE).replace(/\/+$/, '')
        : '';

    async function submitOrderToMongoBackend(payload) {
        const isGitHubPages = window.location.hostname.endsWith('github.io');
        const endpoints = [];
        if (API_BASE_URL) {
            endpoints.push(`${API_BASE_URL}/api/users`);
        } else if (!isGitHubPages) {
            endpoints.push(new URL('./api/users', window.location.href).href);
        }
        if (window.location.origin !== 'http://localhost:5500') {
            endpoints.push('http://localhost:5500/api/users');
        }

        let lastError = null;
        for (const url of endpoints) {
            try {
                const response = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify(payload),
                });
                const contentType = response.headers.get('content-type') || '';
                if (!contentType.includes('application/json')) {
                    lastError = new Error('Registration API is not available on this origin.');
                    continue;
                }
                const text = await response.text();
                if (!text || !text.trim()) {
                    lastError = new Error(`Empty response from server (HTTP ${response.status}).`);
                    continue;
                }
                const data = JSON.parse(text);
                if (!response.ok || !data.success) {
                    const firstFieldError = Array.isArray(data.errors) && data.errors[0] ? ` (${data.errors[0].message})` : '';
                    throw new Error((data.message || 'Registration could not be saved.') + firstFieldError);
                }
                return data.user || data.order || {};
            } catch (err) {
                lastError = err;
                if (err && err.message && !err.message.includes('Failed to fetch') && !err.message.includes('Registration API is not available')) {
                    throw err;
                }
            }
        }
        if (isGitHubPages && !API_BASE_URL) {
            throw new Error('GitHub Pages only hosts static files and cannot run the Node.js /api/users backend. Deploy backend/server.js (e.g. Render/Railway) and set window.KOROLALEAF_API_BASE, or run locally with: npm start');
        }
        throw lastError || new Error('Could not connect to backend server (http://localhost:5500). Start it with: npm start');
    }

    async function saveOrderDirectToJsonBrowser(payload) {
        if (typeof window.showOpenFilePicker !== 'function') {
            throw new Error('Order server is not running. Start node javaScripts/server.js or use Chrome/Edge.');
        }
        if (!orderJsonFileHandle) {
            const [picked] = await window.showOpenFilePicker({
                multiple: false,
                types: [{
                    description: 'Existing OrderData.json',
                    accept: { 'application/json': ['.json'] },
                }],
            });
            orderJsonFileHandle = picked;
        }
        const file = await orderJsonFileHandle.getFile();
        const text = await file.text();
        let orders = [];
        try {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) orders = parsed;
        } catch (_) {
            orders = [];
        }

        const lastIdx = orders.length > 0 ? Number(orders[orders.length - 1].indexNumber) : 0;
        const indexNumber = Number.isFinite(lastIdx) && lastIdx > 0 ? lastIdx + 1 : orders.length + 1;
        const items = Array.isArray(payload.items) ? payload.items : [];
        const totalQuantity = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
        const totalPrice = items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 0), 0);

        orders.push({
            indexNumber,
            fullName: payload.fullName,
            phone: payload.phone,
            city: payload.city,
            state: payload.state,
            pincode: payload.pincode,
            address: payload.address,
            items,
            totalQuantity,
            totalPrice,
            orderTime: payload.orderTime,
        });

        const writable = await orderJsonFileHandle.createWritable();
        await writable.write(JSON.stringify(orders, null, 2) + '\n');
        await writable.close();
        return indexNumber;
    }

    function closeCheckoutModal() {
        isOrderConfirmed = false;
        if (checkoutModal) {
            checkoutModal.hidden = true;
        }
    }

    function openCheckoutModal() {
        const cart = getActiveCart();
        if (cart.length === 0) return;
        isOrderConfirmed = false;

        if (!checkoutModal) {
            checkoutModal = document.createElement('div');
            checkoutModal.id = 'checkout-modal';
            checkoutModal.setAttribute('role', 'dialog');
            checkoutModal.setAttribute('aria-modal', 'true');
            checkoutModal.setAttribute('aria-label', 'Checkout');
            checkoutModal.hidden = true;
            document.body.appendChild(checkoutModal);

            checkoutModal.addEventListener('click', (e) => {
                if (e.target === checkoutModal && !isOrderConfirmed) closeCheckoutModal();
            });
        }

        let totalAmount = 0;
        const summaryRowsHtml = cart.map(item => {
            const unitPrice = Number(item.price) || 0;
            const subtotal = unitPrice * item.quantity;
            totalAmount += subtotal;
            return (
                '<div class="checkout-summary-row">' +
                '<span class="checkout-summary-name"></span>' +
                '<span class="checkout-summary-qty">QTY: ' + item.quantity + '</span>' +
                '<span class="checkout-summary-price">&#x20B9;' + subtotal + '</span>' +
                '</div>'
            );
        }).join('');

        checkoutModal.innerHTML =
            '<div id="checkout-panel">' +
            '  <div id="checkout-header">' +
            '    <span class="lbl checkout-check">CHECKOUT</span>' +
            '    <button id="btn-checkout-close" class="lbl" type="button">✕</button>' +
            '  </div>' +
            '  <div id="checkout-summary">' +
            summaryRowsHtml +
            '    <div class="checkout-summary-total">' +
            '      <span class="lbl">TOTAL</span>' +
            '      <span>&#x20B9;' + totalAmount + '</span>' +
            '    </div>' +
            '  </div>' +
            '  <form id="checkout-form">' +
            '    <div class="checkout-field">' +
            '      <label for="checkout-fullname" class="lbl">FULL NAME</label>' +
            '      <input id="checkout-fullname" type="text" required placeholder="Enter full name" />' +
            '    </div>' +
            '    <div class="checkout-field">' +
            '      <label for="checkout-age" class="lbl">AGE</label>' +
            '      <input id="checkout-age" type="number" min="1" max="120" required placeholder="Enter age" />' +
            '    </div>' +
            '    <div class="checkout-field">' +
            '      <label for="checkout-phone" class="lbl">PHONE NO</label>' +
            '      <input id="checkout-phone" minlength="10" maxlength="10" type="tel" required placeholder="Enter 10-digit phone number" />' +
            '    </div>' +
            '    <div class="checkout-field">' +
            '      <label for="checkout-gender" class="lbl">GENDER</label>' +
            '      <select id="checkout-gender" required>' +
            '        <option value="">Select gender</option>' +
            '        <option value="Male">Male</option>' +
            '        <option value="Female">Female</option>' +
            '        <option value="Other">Other</option>' +
            '      </select>' +
            '    </div>' +
            '    <div class="checkout-field">' +
            '      <label for="checkout-city" class="lbl">CITY</label>' +
            '      <input id="checkout-city" type="text" required placeholder="Enter city" />' +
            '    </div>' +
            '    <div class="checkout-field">' +
            '      <label for="checkout-district" class="lbl">DISTRICT</label>' +
            '      <input id="checkout-district" type="text" required placeholder="Enter district" />' +
            '    </div>' +
            '    <div class="checkout-field">' +
            '      <label for="checkout-address" class="lbl">ADDRESS</label>' +
            '      <textarea id="checkout-address" required placeholder="Enter full address"></textarea>' +
            '    </div>' +
            '    <p id="checkout-order-error" hidden></p>' +
            '    <button id="btn-order-place" type="submit">ORDER PLACE</button>' +
            '  </form>' +
            '</div>';

        const nameEls = checkoutModal.querySelectorAll('.checkout-summary-name');
        cart.forEach((item, idx) => {
            if (nameEls[idx]) nameEls[idx].textContent = item.title;
        });

        const btnCheckoutClose = checkoutModal.querySelector('#btn-checkout-close');
        if (btnCheckoutClose) {
            btnCheckoutClose.addEventListener('click', () => closeCheckoutModal());
        }

        const checkoutForm = checkoutModal.querySelector('#checkout-form');
        if (checkoutForm) {
            checkoutForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const fullName = checkoutModal.querySelector('#checkout-fullname').value.trim();
                const ageRaw = checkoutModal.querySelector('#checkout-age').value.trim();
                const age = Number(ageRaw);
                let phone = checkoutModal.querySelector('#checkout-phone').value.replace(/\D/g, '').trim();
                if (phone.length === 12 && phone.startsWith('91')) phone = phone.slice(2);
                if (phone.length === 11 && phone.startsWith('0')) phone = phone.slice(1);
                const gender = checkoutModal.querySelector('#checkout-gender').value.trim();
                const city = checkoutModal.querySelector('#checkout-city').value.trim();
                const district = checkoutModal.querySelector('#checkout-district').value.trim();
                const address = checkoutModal.querySelector('#checkout-address').value.trim();

                const placeBtn = checkoutModal.querySelector('#btn-order-place');
                const errorEl = checkoutModal.querySelector('#checkout-order-error');
                if (errorEl) {
                    errorEl.hidden = true;
                    errorEl.textContent = '';
                }

                const fieldErrors = [];
                if (fullName.length < 2) fieldErrors.push('Full Name (at least 2 characters)');
                if (!ageRaw || !Number.isInteger(age) || age < 1 || age > 120) fieldErrors.push('Age (1–120)');
                if (!/^[6-9]\d{9}$/.test(phone)) fieldErrors.push('Phone No (10-digit Indian mobile starting with 6–9)');
                if (!['Male', 'Female', 'Other'].includes(gender)) fieldErrors.push('Gender');
                if (city.length < 2) fieldErrors.push('City (at least 2 characters)');
                if (district.length < 2) fieldErrors.push('District (at least 2 characters)');
                if (address.length < 5) fieldErrors.push('Address (at least 5 characters)');

                if (fieldErrors.length > 0) {
                    if (errorEl) {
                        errorEl.hidden = false;
                        errorEl.textContent = 'Please check: ' + fieldErrors.join(', ') + '.';
                    }
                    return;
                }

                if (placeBtn) {
                    placeBtn.disabled = true;
                    placeBtn.textContent = 'PLACING ORDER...';
                }

                const orderItems = cart.map(item => ({
                    id: item.id,
                    title: item.title,
                    quantity: item.quantity,
                    price: Number(item.price) || 0,
                }));

                const payload = {
                    name: fullName,
                    age,
                    phone,
                    gender,
                    city,
                    district,
                    address,
                    dateTime: Date.now(),
                    orderItems,
                };

                let savedToDb = false;
                let savedOrder = null;
                let errorDetail = '';

                try {
                    savedOrder = await submitOrderToMongoBackend(payload);
                    savedToDb = true;
                } catch (apiErr) {
                    errorDetail = apiErr && apiErr.message ? apiErr.message : 'Could not save registration to MongoDB.';
                }

                if (!savedToDb) {
                    if (placeBtn) {
                        placeBtn.disabled = false;
                        placeBtn.textContent = 'ORDER PLACE';
                    }
                    const message = 'Order not saved: ' + (errorDetail || 'Unknown error');
                    if (errorEl) {
                        errorEl.hidden = false;
                        errorEl.textContent = message;
                    }
                    console.error(message);
                    return;
                }

                clearActiveCart();
                isOrderConfirmed = true;
                const panel = checkoutModal.querySelector('#checkout-panel');
                if (panel) {
                    const orderIdNote = savedOrder && (savedOrder.userId || savedOrder._id)
                        ? 'Registration ID #' + (savedOrder.userId || savedOrder._id) + ' saved to MongoDB.'
                        : 'Registration saved to MongoDB.';
                    const istNote = savedOrder && savedOrder.istDateTime
                        ? ' (' + savedOrder.istDateTime + ' IST)'
                        : '';
                    panel.innerHTML =
                        '<div id="checkout-header">' +
                        '  <span class="lbl">ORDER CONFIRMED</span>' +
                        '  <button id="btn-checkout-close" class="lbl" type="button">✕ Close</button>' +
                        '</div>' +
                        '<div id="checkout-confirmation">' +
                        '  <h3>Thank you, ' + fullName.replace(/</g, '&lt;') + '</h3>' +
                        '  <p>Your order (&#x20B9;' + totalAmount + ') has been placed for delivery to ' +
                        city.replace(/</g, '&lt;') + ', ' + district.replace(/</g, '&lt;') + '.</p>' +
                        '  <p>' + orderIdNote + istNote + '</p>' +
                        '  <button id="btn-order-done" class="lbl" type="button" style="width:100%;height:40px;border:1px solid var(--rule);background:var(--ink);color:var(--sheet);cursor:pointer;">DONE</button>' +
                        '</div>';
                    panel.querySelector('#btn-checkout-close').addEventListener('click', () => closeCheckoutModal());
                    panel.querySelector('#btn-order-done').addEventListener('click', () => closeCheckoutModal());
                }

            });
        }

        checkoutModal.hidden = false;
    }

    if (btnCheckout) {
        btnCheckout.addEventListener('click', () => {
            const cart = getActiveCart();
            if (cart.length === 0) {
                if (cartCheckoutMsg) cartCheckoutMsg.textContent = 'ADD ITEMS BEFORE CHECKOUT';
                return;
            }
            openCheckoutModal();
        });
    }

    // ═══════════════════════════════════════════════════════════════
    //  REFUND & RETURN POLICY MODAL
    // ═══════════════════════════════════════════════════════════════
    const POLICY_DATA_URL = './Details/Json/refund_policy.json';
    const policyLink = document.getElementById('btn-refund-policy');
    const policyModal = document.getElementById('policy-modal');
    const policyBody = document.getElementById('policy-body');
    const btnPolicyClose = document.getElementById('btn-policy-close');
    let cachedPolicyData = null;

    function closePolicyModal() {
        if (policyModal) {
            policyModal.hidden = true;
        }
    }

    function renderPolicyContent(data) {
        if (!policyBody) return;
        policyBody.innerHTML = '';

        const entries = Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []);
        if (entries.length === 0) {
            const emptyMsg = document.createElement('p');
            emptyMsg.className = 'policy-text';
            emptyMsg.textContent = 'No policy details available.';
            policyBody.appendChild(emptyMsg);
            return;
        }

        entries.forEach((entry) => {
            if (!entry || typeof entry !== 'object') return;
            Object.entries(entry).forEach(([key, value]) => {
                const section = document.createElement('div');
                section.className = 'policy-section';

                const heading = document.createElement('h3');
                heading.className = 'policy-heading';
                heading.textContent = key.replace(/_/g, ' ');

                const text = document.createElement('p');
                text.className = 'policy-text';
                text.textContent = String(value ?? '').trim();

                section.appendChild(heading);
                section.appendChild(text);
                policyBody.appendChild(section);
            });
        });
    }

    async function openPolicyModal() {
        if (!policyModal || !policyBody) return;
        policyModal.hidden = false;
        if (cachedPolicyData) {
            renderPolicyContent(cachedPolicyData);
            return;
        }
        policyBody.innerHTML = '<p class="policy-text">Loading policy...</p>';
        try {
            const res = await fetch(POLICY_DATA_URL);
            if (!res.ok) throw new Error('Failed to load policy (' + res.status + ')');
            cachedPolicyData = await res.json();
            renderPolicyContent(cachedPolicyData);
        } catch (err) {
            policyBody.innerHTML = '';
            const errEl = document.createElement('p');
            errEl.className = 'policy-text';
            errEl.textContent = 'Unable to load refund and return policy.';
            policyBody.appendChild(errEl);
            console.error('Error loading refund policy:', err);
        }
    }

    if (policyLink) {
        policyLink.addEventListener('click', (e) => {
            e.preventDefault();
            openPolicyModal();
        });
    }
    if (btnPolicyClose) {
        btnPolicyClose.addEventListener('click', () => closePolicyModal());
    }
    if (policyModal) {
        policyModal.addEventListener('click', (e) => {
            if (e.target === policyModal) closePolicyModal();
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && policyModal && !policyModal.hidden) {
            closePolicyModal();
        }
    });

    // Resize & orientation change
    function handleViewportResize() {
        measure();
    }
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 150));

    // ═══════════════════════════════════════════════════════════════
    //  PRELOAD IMAGES (INITIAL WINDOW + LOOKAHEAD ONLY)
    // ═══════════════════════════════════════════════════════════════
    function preloadImages() {
        const initial = getVisibleWindowIndices(s);
        for (const v of initial) {
            const film = FILMS[v % NUM_FILMS];
            if (!film) continue;
            prefetchUrl(film.coverUrl);
        }
        prefetchAround(s, initial);
    }

    // ═══════════════════════════════════════════════════════════════
    //  INIT
    // ═══════════════════════════════════════════════════════════════
    document.addEventListener('DOMContentLoaded', async () => {
        if (!navigator.onLine) {
            redirectToOffline404();
            return;
        }

        loadCartStore();
        updateCartBadge();

        try {
            await loadFilmsData();
        } catch (err) {
            console.error('Error loading films data:', err);
            redirectToOffline404();
            return;
        }

        if (NUM_FILMS === 0) return;

        // Pick initial centered film
        const initialIndex = Math.min(Math.floor(NUM_FILMS / 2), NUM_FILMS - 1);
        activeFilmIndex = initialIndex;
        s = initialIndex;
        target = initialIndex;
        dragStartT = initialIndex;

        // 1. Preload images
        preloadImages();

        // 2. Measure dimensions
        measure();

        // 3. Build tapes
        buildTapes();

        // 4. Set initial caption (no animation)
        updateCaption(FILMS[activeFilmIndex], 1, true);

        // 5. Start RAF
        lastTime = performance.now();
        rafId = requestAnimationFrame(raf);
    });

})();