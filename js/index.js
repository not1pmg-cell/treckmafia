(function () {
    "use strict";

    function showFatalError(msg) {
        try {
            console.error(msg);
            if (typeof isAdminUser !== "undefined" && !isAdminUser) {
                if (document.querySelector('[data-fatal-box="1"]')) return;
                const box = document.createElement("div");
                box.setAttribute("data-fatal-box", "1");
                box.style.cssText = "position:fixed; inset:0; z-index:99999; background:#0a0a0f; color:#f2f2f2; font-family:inherit; font-size:14px; padding:24px; display:flex; align-items:center; justify-content:center; text-align:center;";
                box.textContent = "⚠️ Nimadir xato ketdi. Iltimos, ilovani qayta oching.";
                document.body.appendChild(box);
                return;
            }
            const box = document.createElement("div");
            box.setAttribute("data-fatal-box", "1");
            box.style.cssText = "position:fixed; inset:0; z-index:99999; background:#0a0a0f; color:#ffb4b4; font-family:monospace; font-size:13px; padding:16px; overflow:auto; white-space:pre-wrap; word-break:break-word;";
            box.textContent = "⚠️ XATOLIK YUZ BERDI:\n\n" + msg;
            document.body.appendChild(box);
        } catch (e) {}
    }
    window.addEventListener("error", (e) => {
        showFatalError((e.message || "noma'lum xato") + "\n" + (e.filename || "") + ":" + (e.lineno || "") + ":" + (e.colno || "") + "\n\n" + ((e.error && e.error.stack) || ""));
    });
    window.addEventListener("unhandledrejection", (e) => {
        const reason = e.reason;
        showFatalError("Promise rejection: " + (reason && reason.message ? reason.message : String(reason)) + "\n\n" + ((reason && reason.stack) || ""));
    });

    try {
        const fontLink = document.createElement("link");
        fontLink.rel = "stylesheet";
        fontLink.href = "https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800;900&display=swap";
        document.head.appendChild(fontLink);
        const iconLink = document.createElement("link");
        iconLink.rel = "stylesheet";
        iconLink.href = "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css";
        document.head.appendChild(iconLink);
    } catch (e) {}

    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg) {
        try { tg.ready(); } catch (e) {}
        try { tg.expand(); } catch (e) {}
        try { tg.disableVerticalSwipes(); } catch (e) {}
        try { tg.setHeaderColor("#05080a"); } catch (e) {}
        try { tg.setBackgroundColor("#05080a"); } catch (e) {}
    }

    const initData = tg ? tg.initData : "";
    const tgUser = tg && tg.initDataUnsafe ? tg.initDataUnsafe.user : null;

    function dismissLoadingDiagBox() {
        try {
            const box = document.querySelector('[data-fatal-box="loading"]');
            if (box) box.remove();
        } catch (e) {}
    }
    window.__dismissLoadingDiagBox = dismissLoadingDiagBox;

    setTimeout(() => {
        try {
            const el = document.getElementById("sidebar-user-name");
            const stillLoading = el && (el.textContent === "" || el.textContent.indexOf("Yuklanmoqda") !== -1 || el.textContent === "webapp_loading");
            const hasFatalBox = document.querySelector('[data-fatal-box]');
            if (stillLoading && !hasFatalBox) {
                const diag = [
                    "window.Telegram mavjud: " + (!!window.Telegram),
                    "Telegram.WebApp mavjud: " + !!(window.Telegram && window.Telegram.WebApp),
                    "initData uzunligi: " + (initData ? initData.length : 0),
                    "User Agent: " + navigator.userAgent,
                ].join("\n");
                const box = document.createElement("div");
                box.setAttribute("data-fatal-box", "loading");
                box.style.cssText = "position:fixed; inset:0; z-index:99999; background:#0a0a0f; color:#ffd27a; font-family:monospace; font-size:13px; padding:16px; overflow:auto; white-space:pre-wrap; word-break:break-word;";
                box.textContent = "⏳ Ilova odatdagidan sekinroq yuklanmoqda (internet sekin bo'lishi mumkin) — kuting, agar yuklansa bu oyna o'zi yopiladi.\n\nDiagnostika:\n" + diag + "\n\nAgar juda uzoq kutsangiz, quyidagi tugmani bosing:";
                const btn = document.createElement("button");
                btn.textContent = "🔄 Qayta yuklash";
                btn.style.cssText = "margin-top:16px; padding:12px 20px; font-size:15px; background:#f0c419; color:#000; border:none; border-radius:8px; display:block;";
                btn.onclick = () => location.reload();
                box.appendChild(btn);
                document.body.appendChild(box);
            }
        } catch (e) {}
    }, 6000);

    let profileCache = null;
    let currentGroupChatId = null;
    let geroyLoaded = false;
    let geroyMarketLoaded = false;
    let nftMarketLoaded = false;
    let gamesLoaded = false;
    let geroyMarketPage = 1;
    let geroyMarketHasMore = false;
    let isAdminUser = false;
    let isSupportAdmin = false;
    let isTournamentManager = false;
    let tmManagerLang = null;
    let UI = {};

    function t(key, fallback) {
        return (UI && UI[key]) || fallback || key;
    }

    function isVideoUrl(url) {
        return !!url && /\.(mp4|webm|mov)(\?|$)/i.test(url);
    }

    function deriveVideoPoster(url) {
        return url.replace(/\.(mp4|webm|mov)(\?|$)/i, ".jpg$2");
    }

    function smoothScrollTo(el, targetLeft, duration) {
        const startLeft = el.scrollLeft;
        const delta = targetLeft - startLeft;
        if (!delta) return;
        const startTime = performance.now();
        const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
        function step(now) {
            const elapsed = now - startTime;
            const progress = Math.min(1, elapsed / duration);
            el.scrollLeft = startLeft + delta * ease(progress);
            if (progress < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }

    function runSlideshow(imgEl, gallery, timersArr) {
        if (!imgEl || !gallery.length) { if (imgEl) imgEl.style.display = "none"; return; }
        imgEl.src = gallery[0];
        imgEl.style.display = "";
        imgEl.style.opacity = "1";
        if (gallery.length < 2) return;

        const layerB = imgEl.cloneNode(false);
        layerB.removeAttribute("id");
        layerB.style.opacity = "0";
        imgEl.parentElement.insertBefore(layerB, imgEl.nextSibling);

        let idx = 0;
        let showingA = true;
        const timer = setInterval(() => {
            idx = (idx + 1) % gallery.length;
            const next = showingA ? layerB : imgEl;
            const cur = showingA ? imgEl : layerB;
            const doTransition = () => {
                next.style.opacity = "1";
                cur.style.opacity = "0";
            };
            next.onload = doTransition;
            next.src = gallery[idx];
            // Rasm keshdan darhol (sinxron) yuklansa "onload" hodisasi ba'zi brauzerlarda
            // qayta ishga tushmaydi — shu sabab slayd "qotib qolgan" ko'rinardi.
            if (next.complete) doTransition();
            showingA = !showingA;
        }, 4500);
        timersArr.push(timer);
    }

    function playWhenBuffered(video) {
        if (!video || video.dataset.playArmed) return;
        video.dataset.playArmed = "1";
        let started = false;
        const tryStart = () => {
            if (started) return;
            started = true;
            video.play().catch(() => {});
        };
        if (video.readyState >= 3) { tryStart(); return; }
        video.addEventListener("canplaythrough", tryStart, { once: true });
        video.addEventListener("canplay", () => { setTimeout(tryStart, 400); }, { once: true });
        setTimeout(tryStart, 3000);
    }

    function setMediaBanner(idPrefix, url) {
        const img = document.getElementById(idPrefix + "-img");
        const video = document.getElementById(idPrefix + "-video");
        const muteBtn = document.getElementById(idPrefix + "-mute");
        if (!video) {
            if (url) { img.src = url; img.style.display = ""; } else { img.style.display = "none"; }
            return;
        }
        if (url && isVideoUrl(url)) {
            video.poster = deriveVideoPoster(url);
            video.preload = "auto";
            video.src = url;
            video.muted = true;
            video.style.display = "";
            img.style.display = "none";
            if (muteBtn) {
                muteBtn.style.display = "flex";
                muteBtn.innerHTML = `<i class="fa-solid fa-volume-xmark"></i>`;
                muteBtn.onclick = (ev) => {
                    ev.stopPropagation();
                    ev.preventDefault();
                    video.muted = !video.muted;
                    muteBtn.innerHTML = video.muted ? `<i class="fa-solid fa-volume-xmark"></i>` : `<i class="fa-solid fa-volume-high"></i>`;
                };
            }
        } else if (url) {
            img.src = url; img.style.display = ""; video.style.display = "none";
            if (muteBtn) muteBtn.style.display = "none";
        } else {
            img.style.display = "none"; video.style.display = "none";
            if (muteBtn) muteBtn.style.display = "none";
        }
    }

    function showBannerPreview(url) {
        const img = document.getElementById("adm-t-banner-preview");
        if (!url) { img.style.display = "none"; return; }
        img.src = url; img.style.display = "";
    }

    function tf(key, params, fallback) {
        let str = t(key, fallback);
        if (params) {
            Object.keys(params).forEach((k) => {
                str = str.split("{" + k + "}").join(params[k]);
            });
        }
        return str;
    }

    function toast(msg, kind) {
        let el = document.querySelector(".wa-toast");
        if (!el) {
            el = document.createElement("div");
            el.className = "wa-toast";
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.className = "wa-toast show" + (kind ? " " + kind : "");
        clearTimeout(el._t);
        el._t = setTimeout(() => el.classList.remove("show"), 2200);
    }

    async function api(path, payload) {
        const res = await fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.assign({ initData: initData }, payload || {})),
        });
        const data = await res.json().catch(() => ({ ok: false, error: "bad_response" }));
        if (!res.ok || !data.ok) {
            throw new Error(data.error || "request_failed");
        }
        return data;
    }

    function fmt(n) {
        return (n || 0).toLocaleString("en-US");
    }

    // Telegram Stars to'lovi "paid" bo'lgach server to'lovni Telegram'dan tekshirib, balansga yozadi.
    async function confirmInvoice(res) {
        if (!res || !res.invoice_id) return null;
        try {
            const r = await api("/treck-webapp/api/invoice_confirm", { invoice_id: res.invoice_id });
            if (r.profile && typeof profileCache !== "undefined" && profileCache && profileCache.profile) {
                Object.assign(profileCache.profile, r.profile);
                try { renderUser(profileCache); } catch (e) {}
            }
            return r;
        } catch (e) { return null; }
    }

    const FALLBACK_CHAT_BG = "radial-gradient(circle at 50% 30%, rgba(34,197,94,.14), transparent 60%), linear-gradient(180deg, #14120f, #0d0a08)";

    function setChatWallpaper(box, userId) {
        if (!userId) { box.style.backgroundImage = FALLBACK_CHAT_BG; return; }
        const avatarUrl = `/treck-webapp/avatar/${userId}`;
        const probe = new Image();
        probe.onload = () => { box.style.backgroundImage = `linear-gradient(rgba(13,10,8,.88), rgba(13,10,8,.88)), url(${avatarUrl})`; };
        probe.onerror = () => { box.style.backgroundImage = FALLBACK_CHAT_BG; };
        box.style.backgroundImage = FALLBACK_CHAT_BG;
        probe.src = avatarUrl;
    }

    function tgConfirm(message) {
        // Telegram showConfirm ko'pi bilan 256 belgi qabul qiladi, aks holda
        // WebAppPopupParamInvalid tashlaydi — matn qisqartiriladi, xato bo'lsa oddiy confirm.
        const msg = String(message || "");
        return new Promise((resolve) => {
            if (tg && typeof tg.showConfirm === "function") {
                try {
                    tg.showConfirm(msg.length > 256 ? msg.slice(0, 253) + "…" : msg, (ok) => resolve(!!ok));
                    return;
                } catch (e) { /* pastdagi zaxira */ }
            }
            resolve(confirm(msg));
        });
    }

    function escapeHtml(s) {
        const d = document.createElement("div");
        d.textContent = s == null ? "" : String(s);
        return d.innerHTML;
    }

    // Ba'zi eski yozuvlarda ism allaqachon HTML-entity qilib saqlanib qolgan
    // (masalan "malio&#x27;s lover" — apostrof o'rniga tom matn). Ko'rsatishdan
    // oldin dekod qilib, keyin qayta to'g'ri escape qilamiz.
    function decodeHtmlEntities(s) {
        if (!s) return s;
        const d = document.createElement("div");
        d.innerHTML = s;
        return d.textContent;
    }

    const BANNER_COLORS = {
        qizil: "#f87171", pushti: "#f472b6", binafsha: "#c084fc", siyoh: "#818cf8",
        moviy: "#60a5fa", osmon: "#38bdf8", zumrad: "#2dd4bf", yashil: "#4ade80",
        limon: "#a3e635", sariq: "#facc15", oltin: "#fbbf24", apelsin: "#fb923c",
        jigar: "#d4a373", kulrang: "#cbd5e1",
    };
    const BANNER_SIZES = { kichik: "11px", normal: "14px", katta: "17px", jkatta: "21px" };

    /* [rang]matn[/rang] yoki [olcham]matn[/olcham] — ichma-ich ham bo'lishi mumkin.
       Yopilish tegi bo'lmasa (eski uslub), qatorning qolgan qismiga qo'llanadi. */
    function parseInlineMarkers(text) {
        let result = "";
        let i = 0;
        let plainStart = 0;
        const flushPlain = (end) => {
            if (end > plainStart) result += escapeHtml(text.slice(plainStart, end));
        };
        while (i < text.length) {
            const rest = text.slice(i);
            const openMatch = rest.match(/^\[(\w+)\]\s?/);
            if (openMatch && (BANNER_COLORS[openMatch[1]] || BANNER_SIZES[openMatch[1]])) {
                const name = openMatch[1];
                const afterOpen = i + openMatch[0].length;
                const closeTag = `[/${name}]`;
                const closeIdx = text.indexOf(closeTag, afterOpen);
                flushPlain(i);
                const styleAttr = BANNER_COLORS[name] ? `color:${BANNER_COLORS[name]};` : `font-size:${BANNER_SIZES[name]};`;
                if (closeIdx !== -1) {
                    const inner = text.slice(afterOpen, closeIdx);
                    result += `<span style="${styleAttr}">${parseInlineMarkers(inner)}</span>`;
                    i = closeIdx + closeTag.length;
                } else {
                    const inner = text.slice(afterOpen);
                    result += `<span style="${styleAttr}">${parseInlineMarkers(inner)}</span>`;
                    i = text.length;
                }
                plainStart = i;
                continue;
            }
            i++;
        }
        flushPlain(text.length);
        return result;
    }

    window.adminToggleBlock = async function (userId, isCurrentlyBlocked) {
        if (!(await tgConfirm(isCurrentlyBlocked ? t("admin_unblock_confirm") : t("admin_block_confirm")))) return;
        try {
            const endpoint = isCurrentlyBlocked ? "admin_unblock_user" : "admin_block_user";
            await api(`/treck-webapp/api/${endpoint}`, { user_id: userId });
            toast(t("admin_action_success"), "success");
            const res = await api("/treck-webapp/api/admin_search_user", { query: String(userId) });
            renderAdminUserCard(res.user);
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        }
    };

    window.trackTournamentClick = function (tournamentId) {
        if (!tournamentId) return;
        try {
            fetch("/treck-webapp/api/tournament_track_click", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ tournament_id: tournamentId }),
                keepalive: true,
            }).catch(() => {});
        } catch (e) {}
    };

    function formatBannerText(s) {
        const lines = String(s || "").split("\n");
        return lines.map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return `<div class="ban-gap"></div>`;
            return `<div class="ban-line">${parseInlineMarkers(trimmed)}</div>`;
        }).join("");
    }
    /* ---------------- navigation ---------------- */
    function goTo(target) {
        document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
        const view = document.getElementById("view-" + target);
        if (view) view.classList.add("active");

        document.querySelectorAll(".nav-item, .tab-item").forEach((el) => el.classList.remove("active"));
        document.querySelectorAll('[data-target="' + target + '"]').forEach((el) => el.classList.add("active"));

        closeSidebarDrawer();

        // Global'da yuqoridagi profil header (topbar) ortiqcha — Global'ning o'z hero'si bor
        const _topbar = document.querySelector(".topbar");
        if (_topbar) _topbar.style.display = (target === "global") ? "none" : "";
        if (target === "global") loadGlobal();
        if (target === "leaderboard" && !leaderboardLoaded) loadLeaderboard("wins");
        if (target === "history" && !historyLoaded) loadHistory();
        if (target === "groups" && !groupsLoaded) loadGroups();
        if (target === "groups" && !premiumTopLoaded) { premiumTopLoaded = true; loadPremiumTop(); }
        if (target === "admin" && !adminLoaded) { adminLoaded = true; loadAdminStats(); loadEconomyFull(); loadAdminAnalyticsExtra(); }
        if (target === "admin") refreshAdminSupportBadge();
        if (target === "admin-support") { showAdminSupportList(); loadOperators(); } else stopAdminSupportThreadPolling();
        if (target === "tournament" && !tournamentLoaded) { tournamentLoaded = true; loadTournament(); }
        if (target === "holiday" && !holidayLoaded) { holidayLoaded = true; loadHoliday(); }
        if (target === "tm-tournament") loadTMTournaments();
        if (target === "geroy") { if (!geroyLoaded) loadGeroy(); setupGeroyTop(); }
        if (target === "nft-market" && !nftMarketLoaded) { nftMarketLoaded = true; initNftMarket(); }
        if (target === "gchat") { initGchat(); gchatLoad(false); startGchatPolling(); } else stopGchatPolling();
        if (target === "games" && !gamesLoaded) { gamesLoaded = true; initGames(); }
        if (target === "games") { loadGamesState(); startGamesPolling(); } else stopGamesPolling();
        if (target === "games" && gamesTab === "pvpmatch" && pvpCode) { pvpRefresh(); pvpStartPolling(); }
        else if (target !== "games") pvpStopPolling();
        if (target === "galaxy") { loadGalaxyHub(); } else stopGalaxy();
        if (target === "support") startSupportChatPolling(); else stopSupportChatPolling();
        if (target === "overview") startOverviewPolling(); else stopOverviewPolling();

        const fab = document.getElementById("support-fab-btn");
        if (fab) fab.classList.toggle("hidden", target !== "overview");
    }

    let overviewPollTimer = null;
    function startOverviewPolling() {
        if (overviewPollTimer) return;
        overviewPollTimer = setInterval(() => {
            tournamentLoaded = true;
            safe(() => loadTournament(), "loadTournament");
        }, 15000);
    }
    function stopOverviewPolling() {
        if (overviewPollTimer) clearInterval(overviewPollTimer);
        overviewPollTimer = null;
    }

    function openSidebarDrawer() {
        document.getElementById("sidebar").classList.add("open");
        document.getElementById("sidebar-backdrop").classList.add("open");
        dismissMenuHint(true);
    }

    // Birinchi kirganda "menyu shu yerda" yo'l-yo'rig'i (bir marta).
    function dismissMenuHint(seen) {
        const hint = document.getElementById("menu-hint");
        if (hint) hint.remove();
        const btn = document.getElementById("menu-toggle-btn");
        if (btn) btn.classList.remove("pulse");
        if (seen) { try { localStorage.setItem("menuHintSeen", "1"); } catch (e) {} }
    }

    function maybeShowMenuHint() {
        const btn = document.getElementById("menu-toggle-btn");
        // Faqat mobil (tabbar ko'rinadigan) va bir marta.
        if (!btn || btn.offsetParent === null) return;
        let seen = false;
        try { seen = localStorage.getItem("menuHintSeen") === "1"; } catch (e) {}
        btn.classList.add("pulse");           // doimiy nozik puls — e'tibor tortadi
        if (seen) return;
        const bubble = document.createElement("div");
        bubble.id = "menu-hint";
        bubble.className = "menu-hint";
        bubble.innerHTML = `<span>${t("menu_hint", "👆 Barcha bo'limlar shu yerda")}</span><i class="menu-hint-arrow"></i>`;
        document.body.appendChild(bubble);
        const place = () => {
            const r = btn.getBoundingClientRect();
            bubble.style.left = Math.min(window.innerWidth - bubble.offsetWidth - 10,
                Math.max(10, r.left + r.width / 2 - bubble.offsetWidth / 2)) + "px";
            bubble.style.bottom = (window.innerHeight - r.top + 12) + "px";
        };
        place(); requestAnimationFrame(place);
        bubble.addEventListener("click", () => dismissMenuHint(true));
        setTimeout(() => dismissMenuHint(true), 9000);
    }
    function closeSidebarDrawer() {
        document.getElementById("sidebar").classList.remove("open");
        document.getElementById("sidebar-backdrop").classList.remove("open");
    }

    /* 🤖 Bizning botlar — turnir ma'lumotidan (bots + ownerlar) to'liq oyna */
    const OURBOTS_BASE = "/treck-webapp/turnir";
    const OURBOTS_CONTACT = String(window.TRECK_CONFIG?.supportUsername || "").replace(/^@/, "");   // "Bizga yozing" — bog'lanish uchun Telegram username

    function setupOurBots() {
        const btn = document.getElementById("ourbots-open-btn");
        if (btn) btn.addEventListener("click", openOurBots);
    }

    /* 📊 Mening natijam — shaxsiy "Wrapped" uslubidagi natija kartochkasi.
       Server PNG rasm chizadi (uploads/stats_cards/...), shu yerda ko'rsatiladi
       va Telegram Story'ga ulashiladi (qo'llab-quvvatlasa). */
    function setupStatsCard() {
        const openBtn = document.getElementById("stats-card-share-btn");
        const overlay = document.getElementById("stats-card-overlay");
        const closeBtn = document.getElementById("stats-card-close");
        const loading = document.getElementById("stats-card-loading");
        const img = document.getElementById("stats-card-img");
        const shareCta = document.getElementById("stats-card-share-cta");
        if (!openBtn || !overlay) return;

        let currentUrl = null;

        const close = () => {
            overlay.style.display = "none";
            img.style.display = "none";
            shareCta.style.display = "none";
            loading.style.display = "flex";
        };
        closeBtn.addEventListener("click", close);
        overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });

        openBtn.addEventListener("click", async () => {
            overlay.style.display = "flex";
            loading.style.display = "flex";
            img.style.display = "none";
            shareCta.style.display = "none";
            try {
                const res = await api("/treck-webapp/api/stats_card", {});
                currentUrl = location.origin + res.url;
                img.src = currentUrl + "?t=" + Date.now().toString().slice(-4);
                img.onload = () => {
                    loading.style.display = "none";
                    img.style.display = "block";
                    shareCta.style.display = "block";
                };
            } catch (e) {
                toast(t("toast_generic_error"), "error");
                close();
            }
        });

        shareCta.addEventListener("click", () => {
            if (!currentUrl) return;
            if (tg && typeof tg.shareToStory === "function") {
                tg.shareToStory(currentUrl, {
                    text: t("stats_card_story_caption", "Mening TRECK MAFIYA natijam! 🎮"),
                    widget_link: { url: location.href, name: t("stats_card_title", "Mening natijam") },
                });
            } else if (tg && typeof tg.openLink === "function") {
                tg.openLink(currentUrl);
            } else {
                window.open(currentUrl, "_blank");
            }
        });
    }

    async function openOurBots() {
        const old = document.getElementById("ourbots-modal"); if (old) old.remove();
        const ov = document.createElement("div");
        ov.id = "ourbots-modal"; ov.className = "ob-modal";
        ov.innerHTML = `
            <div class="ob-sheet">
                <div class="ob-head">
                    <span>🤖 ${escapeHtml(t("ourbots_title", "Bizning botlar"))}</span>
                    <button class="ob-close" type="button" aria-label="close">✕</button>
                </div>
                <div class="ob-body" id="ob-body"><div class="skeleton-list"></div></div>
                <a class="ob-contact" ${OURBOTS_CONTACT ? `href="https://t.me/${encodeURIComponent(OURBOTS_CONTACT)}"` : `hidden aria-disabled="true"`} target="_blank" rel="noopener">
                    ✉️ ${escapeHtml(t("ourbots_contact", "Biz bilan bog'lanish"))}
                </a>
            </div>`;
        const close = () => { ov.classList.remove("show"); setTimeout(() => ov.remove(), 220); };
        ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
        ov.querySelector(".ob-close").addEventListener("click", close);
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add("show"));
        haptic("light");
        const imgUrl = (p) => !p ? "" : (/^(https?:|\/)/.test(p) ? p : OURBOTS_BASE + "/" + p);
        const norm = (s) => (s || "").trim().toLowerCase();
        const isAll = (s) => { const n = norm(s); return !n || n === "barchasi" || n === "all" || n === "hammasi"; };
        const roleEmoji = (label) => {
            const l = (label || "").toLowerCase();
            if (/owner|egasi|founder|asoschi|boshliq/.test(l)) return "👑";
            if (/dastur|develop|coder|programm|kodchi/.test(l)) return "💻";
            if (/admin|moder/.test(l)) return "🛡";
            if (/design|dizayn/.test(l)) return "🎨";
            if (/manager|menejer/.test(l)) return "📊";
            return "⭐";
        };
        const isUsername = (tg) => tg && !/^-?\d+$/.test(String(tg).trim());
        const contactBtn = (tg, cls) => isUsername(tg)
            ? `<a class="ob-contact-mini ${cls || ""}" href="https://t.me/${encodeURIComponent(String(tg).replace(/^@/, ""))}" target="_blank" rel="noopener" onclick="event.stopPropagation()">✉️ ${escapeHtml(t("ourbots_write", "Yozish"))}</a>`
            : "";
        const avatarWrap = (photo, ph, big) => `<span class="ob-avwrap"><span class="ob-ava${big ? " lg" : ""}">${photo ? `<img src="${imgUrl(photo)}" onerror="this.parentElement.innerHTML='${ph}'">` : ph}</span><span class="ob-verified${big ? "" : " sm"}">✓</span></span>`;

        const body = document.getElementById("ob-body");
        if (!body) return;
        let allBots = [], people = [];
        try {
            const [bots, owners] = await Promise.all([
                fetch(OURBOTS_BASE + "/api/bots").then((r) => r.json()).catch(() => []),
                fetch(OURBOTS_BASE + "/api/owners").then((r) => r.json()).catch(() => []),
            ]);
            allBots = Array.isArray(bots) ? bots : [];
            // Odamlarni bittalab guruhlash (tg yoki ism bo'yicha): har birida qaysi botlarda ekani
            const pmap = new Map();
            (Array.isArray(owners) ? owners : []).forEach((o) => {
                const key = norm(o.tg || o.name);
                if (!key) return;
                let p = pmap.get(key);
                if (!p) { p = { name: o.name, label: o.label, gender: o.gender, tg: o.tg, photo: o.photo, bots: [] }; pmap.set(key, p); }
                const rawList = (Array.isArray(o.bots) && o.bots.length) ? o.bots : [o.bot];
                const bots2 = rawList.some(isAll) ? allBots.map((b) => b.name) : rawList;
                bots2.forEach((bn) => { if (bn && !p.bots.some((x) => norm(x) === norm(bn))) p.bots.push(bn); });
            });
            people = Array.from(pmap.values());
        } catch (e) {
            body.innerHTML = `<div class="pm-empty">${escapeHtml(t("ourbots_err", "Yuklab bo'lmadi"))}</div>`;
            return;
        }
        if (!people.length && !allBots.length) {
            body.innerHTML = `<div class="pm-empty">${escapeHtml(t("ourbots_empty", "Hozircha yo'q"))}</div>`;
            return;
        }

        const teamOf = (botName) => people.filter((p) => p.bots.some((bn) => norm(bn) === norm(botName)));
        const botsOf = (p) => allBots.filter((b) => p.bots.some((bn) => norm(bn) === norm(b.name)));
        const findBot = (botName) => allBots.find((b) => norm(b.name) === norm(botName)) || { name: botName };

        // ---- 1-bosqich: dasturchilar (odamlar) 2 qator ----
        function renderDevs() {
            body.innerHTML = `
                <div class="ob-crumbs"><span class="ob-crumb static">👥 ${escapeHtml(t("ourbots_devs", "Jamoamiz"))}</span></div>
                <div class="ob-people">${people.map((p, i) => `
                    <div class="ob-person" data-dev="${i}">
                        ${avatarWrap(p.photo, "👤", true)}
                        <span class="ob-person-name">${escapeHtml(p.name || "")}</span>
                        <span class="ob-person-role">${roleEmoji(p.label)} ${escapeHtml(p.label || "")}</span>
                        <span class="ob-person-count">🚀 ${botsOf(p).length} ${escapeHtml(t("ourbots_proj_count", "loyiha"))}</span>
                        ${contactBtn(p.tg)}
                    </div>`).join("")}
                </div>`;
            body.querySelectorAll("[data-dev]").forEach((el) => el.addEventListener("click", () => renderPersonBots(people[+el.dataset.dev])));
        }

        // ---- 2-bosqich: tanlangan dasturchining botlari ----
        function renderPersonBots(p) {
            const mine = botsOf(p);
            body.innerHTML = `
                <div class="ob-back" data-back="devs">← ${escapeHtml(t("ourbots_back", "Orqaga"))}</div>
                <div class="ob-hero">
                    ${avatarWrap(p.photo, "👤", true)}
                    <span class="ob-hero-name">${escapeHtml(p.name || "")}</span>
                    <span class="ob-hero-sub">${roleEmoji(p.label)} ${escapeHtml(p.label || "")}</span>
                    ${contactBtn(p.tg)}
                </div>
                <div class="ob-proj-label">${escapeHtml(t("ourbots_projects", "Loyihalari"))}</div>
                ${mine.length ? `<div class="ob-grid">${mine.map((b, i) => `
                    <div class="ob-card ob-bot" data-bot="${i}">
                        ${avatarWrap(b.photo || (b.username ? "api/tgphoto/" + b.username : ""), "🤖")}
                        <b class="ob-name">${escapeHtml(b.name || "")}</b>
                        ${b.username ? `<small class="ob-meta">@${escapeHtml(b.username)}</small>` : ""}
                        <span class="ob-open">${escapeHtml(t("ourbots_open_team", "Jamoa"))} →</span>
                    </div>`).join("")}</div>`
                : `<div class="ob-noproj">${escapeHtml(t("ourbots_no_proj", "Loyiha yo'q"))}</div>`}`;
            body.querySelector("[data-back]").addEventListener("click", renderDevs);
            body.querySelectorAll("[data-bot]").forEach((el) => el.addEventListener("click", () => renderBotTeam(mine[+el.dataset.bot], p)));
        }

        // ---- 3-bosqich: tanlangan botning jamoasi ----
        function renderBotTeam(b, fromPerson) {
            const team = teamOf(b.name);
            body.innerHTML = `
                <div class="ob-back" data-back="person">← ${escapeHtml(t("ourbots_back", "Orqaga"))}</div>
                <div class="ob-hero">
                    ${avatarWrap(b.photo || (b.username ? "api/tgphoto/" + b.username : ""), "🤖", true)}
                    <span class="ob-hero-name">${escapeHtml(b.name || "")}</span>
                    ${b.username ? `<a class="ob-hero-sub" href="https://t.me/${encodeURIComponent(b.username)}" target="_blank" rel="noopener">@${escapeHtml(b.username)} ↗</a>` : ""}
                </div>
                <div class="ob-proj-label">👥 ${escapeHtml(t("ourbots_team", "Jamoa"))}</div>
                ${team.length ? `<div class="ob-people">${team.map((m) => `
                    <div class="ob-person">
                        ${avatarWrap(m.photo, "👤", true)}
                        <span class="ob-person-name">${escapeHtml(m.name || "")}</span>
                        <span class="ob-person-role">${roleEmoji(m.label)} ${escapeHtml(m.label || "")}</span>
                        ${contactBtn(m.tg)}
                    </div>`).join("")}</div>`
                : `<div class="ob-noproj">${escapeHtml(t("ourbots_no_team", "Jamoa ko'rsatilmagan"))}</div>`}`;
            body.querySelector("[data-back]").addEventListener("click", () => fromPerson ? renderPersonBots(fromPerson) : renderDevs());
        }

        renderDevs();
    }

    /* ===================== ADMIN: Bizning botlar CRUD ===================== */
    let adminBotlarLoaded = false;
    let admBots = [];
    let admOwners = [];
    const obImg = (p) => !p ? "" : (/^(https?:|\/)/.test(p) ? p : OURBOTS_BASE + "/" + p);

    async function obAdminSave(key, arr) {
        const r = await fetch(OURBOTS_BASE + "/api/admin/" + key, {
            method: "PUT",
            headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData },
            body: JSON.stringify(arr),
        });
        if (!r.ok) throw new Error("save failed");
        return r.json();
    }

    async function obAdminUpload(file) {
        const fd = new FormData();
        fd.append("photo", file);
        const r = await fetch(OURBOTS_BASE + "/api/admin/upload", {
            method: "POST", headers: { "X-Telegram-Init-Data": initData }, body: fd,
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.path) throw new Error(j.error || "upload failed");
        return j.path;
    }

    async function loadAdminBotlar() {
        const botList = document.getElementById("adm-bot-list");
        if (botList) botList.innerHTML = `<div class="skeleton-list"></div>`;
        try {
            const [bots, owners] = await Promise.all([
                fetch(OURBOTS_BASE + "/api/bots").then((r) => r.json()).catch(() => []),
                fetch(OURBOTS_BASE + "/api/owners").then((r) => r.json()).catch(() => []),
            ]);
            admBots = Array.isArray(bots) ? bots : [];
            admOwners = Array.isArray(owners) ? owners : [];
            renderAdmBots();
            renderAdmOwners();
        } catch (e) {
            if (botList) botList.innerHTML = `<div class="pm-empty">${escapeHtml(t("ourbots_err", "Yuklab bo'lmadi"))}</div>`;
        }
        const nb = document.getElementById("adm-bot-new-btn");
        if (nb && !nb._wired) { nb._wired = true; nb.addEventListener("click", () => obBotForm(-1)); }
        const no = document.getElementById("adm-owner-new-btn");
        if (no && !no._wired) { no._wired = true; no.addEventListener("click", () => obOwnerForm(-1)); }
    }

    function renderAdmBots() {
        const list = document.getElementById("adm-bot-list");
        if (!list) return;
        if (!admBots.length) { list.innerHTML = `<div class="pm-empty">${escapeHtml(t("admin_bots_bot_empty", "Bot yo'q"))}</div>`; return; }
        list.innerHTML = admBots.map((b, i) => `
            <div class="admin-tlist-row">
                <span class="ob-ava sm obadm-thumb">${b.photo ? `<img src="${obImg(b.photo)}">` : "🤖"}</span>
                <span class="atl-info"><b>${escapeHtml(b.name || "")}</b>${b.username ? ` <span class="atl-meta">@${escapeHtml(b.username)}</span>` : ""}</span>
                <button data-obedit-bot="${i}">✏️</button>
                <button class="danger" data-obdel-bot="${i}">🗑</button>
            </div>`).join("");
        list.querySelectorAll("[data-obedit-bot]").forEach((b) => b.addEventListener("click", () => obBotForm(+b.dataset.obeditBot)));
        list.querySelectorAll("[data-obdel-bot]").forEach((b) => b.addEventListener("click", () => obBotDelete(+b.dataset.obdelBot)));
    }

    function renderAdmOwners() {
        const list = document.getElementById("adm-owner-list");
        if (!list) return;
        if (!admOwners.length) { list.innerHTML = `<div class="pm-empty">${escapeHtml(t("admin_bots_owner_empty", "A'zo yo'q"))}</div>`; return; }
        list.innerHTML = admOwners.map((o, i) => `
            <div class="admin-tlist-row">
                <span class="ob-ava sm obadm-thumb">${o.photo ? `<img src="${obImg(o.photo)}">` : "👤"}</span>
                <span class="atl-info"><b>${escapeHtml(o.name || "")}</b> <span class="atl-meta">${escapeHtml(o.label || "")}${(() => { const p = obIsAllBots(o) ? t("admin_bots_all_projects", "Barcha loyihalar") : obOwnerBots(o).join(", "); return p ? " · " + escapeHtml(p) : ""; })()}</span></span>
                <button data-obedit-owner="${i}">✏️</button>
                <button class="danger" data-obdel-owner="${i}">🗑</button>
            </div>`).join("");
        list.querySelectorAll("[data-obedit-owner]").forEach((b) => b.addEventListener("click", () => obOwnerForm(+b.dataset.obeditOwner)));
        list.querySelectorAll("[data-obdel-owner]").forEach((b) => b.addEventListener("click", () => obOwnerDelete(+b.dataset.obdelOwner)));
    }

    async function obBotDelete(i) {
        if (!(await tgConfirm(t("admin_bots_delete_confirm", "O'chirilsinmi?")))) return;
        const next = admBots.slice(); next.splice(i, 1);
        try { await obAdminSave("bots", next); admBots = next; renderAdmBots(); toast(t("admin_bots_deleted", "O'chirildi"), "success"); }
        catch (e) { toast(t("admin_bots_save_err", "Xatolik"), "error"); }
    }

    async function obOwnerDelete(i) {
        if (!(await tgConfirm(t("admin_bots_delete_confirm", "O'chirilsinmi?")))) return;
        const next = admOwners.slice(); next.splice(i, 1);
        try { await obAdminSave("owners", next); admOwners = next; renderAdmOwners(); toast(t("admin_bots_deleted", "O'chirildi"), "success"); }
        catch (e) { toast(t("admin_bots_save_err", "Xatolik"), "error"); }
    }

    // Umumiy tahrir bottom-sheet
    function obEditorSheet(titleTxt, innerHtml) {
        const old = document.getElementById("obadm-editor"); if (old) old.remove();
        const ov = document.createElement("div");
        ov.id = "obadm-editor"; ov.className = "ob-modal";
        ov.innerHTML = `
            <div class="ob-sheet">
                <div class="ob-head"><span>${escapeHtml(titleTxt)}</span><button class="ob-close" type="button" aria-label="close">✕</button></div>
                <div class="ob-body obadm-form">${innerHtml}</div>
            </div>`;
        const close = () => { ov.classList.remove("show"); setTimeout(() => ov.remove(), 220); };
        ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
        ov.querySelector(".ob-close").addEventListener("click", close);
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add("show"));
        haptic("light");
        return { ov, close };
    }

    const obNorm = (s) => (s || "").trim().toLowerCase();
    // A'zoning loyihalari: yangi `bots` massivi, eski `bot` (bitta) bilan mos ishlaydi
    const obOwnerBots = (o) => (Array.isArray(o.bots) && o.bots.length) ? o.bots : (o.bot ? [o.bot] : ["Barchasi"]);
    const obIsAllBots = (o) => obOwnerBots(o).some((b) => { const n = obNorm(b); return !n || n === "barchasi" || n === "all" || n === "hammasi"; });

    // @username / ID -> {name, username, tg, photo(proxy), has_photo}
    async function obTgResolve(query) {
        const r = await fetch(OURBOTS_BASE + "/api/admin/tg-resolve", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData },
            body: JSON.stringify({ query: query }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "not found");
        return j;
    }

    // Rasm bo'lsa <img>, bo'lmasa bo'sh — emoji CSS ::after (data-emoji) orqali chiqadi
    function obAvatarHtml(photo) {
        return photo ? `<img src="${obImg(photo)}" onerror="this.remove();this.parentElement.dataset.ph='1'">` : "";
    }

    /* ============ BOT FORMASI (professional, jamoa TG orqali) ============ */
    function obBotForm(idx) {
        const b = idx >= 0 ? admBots[idx] : { name: "", username: "", photo: "", tg: "" };
        const title = idx >= 0 ? t("admin_bots_bot_edit", "Botni tahrirlash") : t("admin_bots_bot_new", "Yangi bot");
        let team = idx >= 0
            ? admOwners.filter((o) => !obIsAllBots(o) && obOwnerBots(o).some((bn) => obNorm(bn) === obNorm(b.name))).map((o) => ({ ...o }))
            : [];
        let tSeq = 0; team.forEach((m) => { m._id = tSeq++; });
        const memberById = (id) => team.find((m) => m._id === id);

        const { close } = obEditorSheet(title, `
            <div class="obadm2">
                <div class="obadm2-hero">
                    <span class="obadm2-av" id="obf-bot-av" data-ph="${b.photo ? "" : "1"}" data-emoji="🤖">${obAvatarHtml(b.photo, "🤖")}</span>
                    <div class="obadm2-hero-name" id="obf-bot-heroname">${escapeHtml(b.name || t("admin_bots_bot_new", "Yangi bot"))}</div>
                    <div class="obadm2-hero-sub" id="obf-bot-herosub">${b.username ? "@" + escapeHtml(b.username) : escapeHtml(t("admin_bots_hero_hint", "Rasm Telegram'dan jonli olinadi"))}</div>
                </div>
                <label class="obadm-lbl">${escapeHtml(t("admin_bots_name", "Bot nomi"))}</label>
                <input type="text" id="obf-bot-name" value="${escapeHtml(b.name || "")}" placeholder="TRECK MAFIYA">
                <label class="obadm-lbl">${escapeHtml(t("admin_bots_username", "Username (@siz)"))} · ${escapeHtml(t("admin_bots_username_photo_hint", "rasm shu yerdan olinadi"))}</label>
                <div class="obadm2-tgrow">
                    <span class="obadm2-at">@</span>
                    <input type="text" id="obf-bot-username" value="${escapeHtml(b.username || "")}" placeholder="Bot username">
                    <button type="button" class="obadm2-fetch" id="obf-bot-fetch" title="Rasmni olib kel">🔄</button>
                </div>

                <div class="obadm2-sec">
                    <div class="obadm2-sec-head">👥 ${escapeHtml(t("admin_bots_team", "Jamoa"))} <span class="obadm2-count" id="obf-team-count"></span></div>
                    <div id="obf-team-list" class="obadm2-team"></div>
                    <div class="obadm2-addrow">
                        <span class="obadm2-at">@</span>
                        <input type="text" id="obf-team-input" placeholder="${escapeHtml(t("admin_bots_add_hint", "username yoki ID"))}" autocomplete="off">
                        <button type="button" class="obadm2-addbtn" id="obf-team-add">➕ ${escapeHtml(t("admin_bots_add_member", "Qo'shish"))}</button>
                    </div>
                </div>
                <button type="button" class="sub-cta obadm-save" id="obf-bot-save">💾 ${escapeHtml(t("admin_action_save", "Saqlash"))}</button>
            </div>
        `);

        const listEl = document.getElementById("obf-team-list");
        const countEl = document.getElementById("obf-team-count");
        const nameInp = document.getElementById("obf-bot-name");
        const userInp = document.getElementById("obf-bot-username");
        const heroName = document.getElementById("obf-bot-heroname");
        const heroSub = document.getElementById("obf-bot-herosub");
        const heroAv = document.getElementById("obf-bot-av");

        nameInp.addEventListener("input", () => heroName.textContent = nameInp.value.trim() || t("admin_bots_bot_new", "Yangi bot"));

        function setBotPhotoFrom(username) {
            const u = (username || "").trim().replace(/^@/, "");
            if (!u) return;
            b.tg = u; b.photo = "api/tgphoto/" + u;
            heroAv.dataset.ph = "";
            heroAv.innerHTML = obAvatarHtml(b.photo, "🤖");
            heroSub.textContent = "@" + u;
        }
        document.getElementById("obf-bot-fetch").addEventListener("click", () => setBotPhotoFrom(userInp.value));
        userInp.addEventListener("change", () => setBotPhotoFrom(userInp.value));

        function updCount() { countEl.textContent = team.length ? "· " + team.length : ""; }

        function memberHtml(m) {
            const g = m.gender === "female" ? "👩" : "👨";
            return `
                <div class="obadm2-member" data-id="${m._id}">
                    <span class="obadm2-mav" data-ph="${m.photo ? "" : "1"}" data-emoji="👤">${obAvatarHtml(m.photo, "👤")}</span>
                    <div class="obadm2-mbody">
                        <div class="obadm2-mname">${escapeHtml(m.name || "—")}</div>
                        <input type="text" class="obf-trole" data-id="${m._id}" value="${escapeHtml(m.label || "")}" placeholder="${escapeHtml(t("admin_bots_role", "Lavozimi (Dasturchi, Dizayner...)"))}">
                    </div>
                    <button type="button" class="obadm2-mg" data-tgender="${m._id}" title="Jinsi">${g}</button>
                    <button type="button" class="obadm2-mdel" data-tdel="${m._id}" title="O'chirish">✕</button>
                </div>`;
        }
        function bindMember(row) {
            const id = +row.dataset.id;
            row.querySelector("[data-tgender]").addEventListener("click", (e) => {
                const m = memberById(id); if (!m) return;
                m.gender = m.gender === "female" ? "male" : "female";
                e.currentTarget.textContent = m.gender === "female" ? "👩" : "👨"; haptic("light");
            });
            row.querySelector("[data-tdel]").addEventListener("click", () => {
                team = team.filter((m) => m._id !== id); row.remove(); updCount();
            });
        }
        function addMemberRow(m) {
            m._id = tSeq++; team.push(m);
            listEl.insertAdjacentHTML("beforeend", memberHtml(m));
            bindMember(listEl.lastElementChild); updCount();
        }
        function syncRoles() {
            listEl.querySelectorAll(".obf-trole").forEach((inp) => { const m = memberById(+inp.dataset.id); if (m) m.label = inp.value.trim(); });
        }

        team.forEach((m) => { listEl.insertAdjacentHTML("beforeend", memberHtml(m)); bindMember(listEl.lastElementChild); });
        updCount();

        const addInp = document.getElementById("obf-team-input");
        const addBtn = document.getElementById("obf-team-add");
        async function doAddMember() {
            const q = addInp.value.trim(); if (!q) { addInp.focus(); return; }
            addBtn.disabled = true; const old = addBtn.textContent; addBtn.textContent = "⏳";
            try {
                const info = await obTgResolve(q);
                addMemberRow({ name: info.name || q, label: "", gender: "male", tg: info.tg || q, photo: info.photo || "" });
                addInp.value = ""; addInp.focus();
                const last = listEl.querySelector(".obadm2-member:last-child .obf-trole"); if (last) last.focus();
            } catch (e) { toast(e.message === "not found" ? t("admin_bots_tg_notfound", "Topilmadi") : (e.message || t("admin_bots_tg_err", "Telegramdan olinmadi")), "error"); }
            addBtn.disabled = false; addBtn.textContent = old;
        }
        addBtn.addEventListener("click", doAddMember);
        addInp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doAddMember(); } });

        document.getElementById("obf-bot-save").addEventListener("click", async () => {
            const name = nameInp.value.trim();
            const username = userInp.value.trim().replace(/^@/, "");
            if (!name) { toast(t("admin_bots_name_req", "Nom kiriting"), "error"); return; }
            if (username && !b.tg) setBotPhotoFrom(username);
            syncRoles();
            const rec = { name: name, username: username, tg: b.tg || username || "", photo: b.photo || (username ? "api/tgphoto/" + username : "") };
            const oldName = b.name;
            const nextBots = admBots.slice();
            if (idx >= 0) nextBots[idx] = rec; else nextBots.push(rec);
            // Faqat SHU botga (yagona loyiha sifatida) bog'langan a'zolarni olib tashlaymiz;
            // ko'p loyihali va "Barcha loyihalar" a'zolar tegilmaydi (ular boshqa botlarda ham bor)
            const keep = admOwners.filter((o) => {
                const bl = obOwnerBots(o);
                const single = bl.length === 1 && !obIsAllBots(o);
                return !(single && (obNorm(bl[0]) === obNorm(oldName) || obNorm(bl[0]) === obNorm(rec.name)));
            });
            const newTeam = team.filter((m) => (m.name || "").trim())
                .map((m) => ({ name: m.name.trim(), label: (m.label || "").trim() || "Jamoa", bots: [rec.name], gender: m.gender || "male", tg: m.tg || "", photo: m.photo || "" }));
            try {
                await obAdminSave("bots", nextBots);
                await obAdminSave("owners", keep.concat(newTeam));
                admBots = nextBots; admOwners = keep.concat(newTeam);
                renderAdmBots(); renderAdmOwners(); close();
                toast(t("admin_bots_saved", "Saqlandi"), "success");
            } catch (e) { toast(t("admin_bots_save_err", "Xatolik"), "error"); }
        });
    }

    /* ============ A'ZO / DASTURCHI FORMASI (professional, TG orqali) ============ */
    function obOwnerForm(idx) {
        const o = idx >= 0 ? admOwners[idx] : { name: "", label: "", bots: ["Barchasi"], gender: "male", photo: "", tg: "" };
        const title = idx >= 0 ? t("admin_bots_owner_edit", "A'zoni tahrirlash") : t("admin_bots_owner_new", "Yangi a'zo");
        const rec = { ...o };
        const selAll = obIsAllBots(o);
        const selSet = new Set(obOwnerBots(o).map(obNorm));
        // Ko'p tanlovli: bitta a'zoni bir nechta botga biriktirish mumkin
        const botChecks = [`<label class="obadm-proj"><input type="checkbox" id="obf-ow-all" ${selAll ? "checked" : ""}> 🌐 ${escapeHtml(t("admin_bots_all_projects", "Barcha loyihalar"))}</label>`]
            .concat(admBots.map((b) => `<label class="obadm-proj"><input type="checkbox" class="obf-ow-bot" value="${escapeHtml(b.name)}"${(!selAll && selSet.has(obNorm(b.name))) ? " checked" : ""}${selAll ? " disabled" : ""}> ${escapeHtml(b.name)}</label>`)).join("");
        const { close } = obEditorSheet(title, `
            <div class="obadm2">
                <div class="obadm2-hero">
                    <span class="obadm2-av" id="obf-ow-av" data-ph="${o.photo ? "" : "1"}" data-emoji="👤">${obAvatarHtml(o.photo, "👤")}</span>
                    <div class="obadm2-hero-name" id="obf-ow-heroname">${escapeHtml(o.name || t("admin_bots_owner_new", "Yangi a'zo"))}</div>
                    <div class="obadm2-hero-sub">${escapeHtml(t("admin_bots_hero_hint", "Rasm Telegram'dan jonli olinadi"))}</div>
                </div>
                <label class="obadm-lbl">${escapeHtml(t("admin_bots_tg", "Telegram (@username yoki ID)"))}</label>
                <div class="obadm2-tgrow">
                    <span class="obadm2-at">@</span>
                    <input type="text" id="obf-ow-tg" value="${escapeHtml(o.tg || o.username || "")}" placeholder="${escapeHtml(t("admin_bots_add_hint", "username yoki ID"))}" autocomplete="off">
                    <button type="button" class="obadm2-fetch wide" id="obf-ow-fetch">${escapeHtml(t("admin_bots_fetch", "Olib kel"))}</button>
                </div>
                <label class="obadm-lbl">${escapeHtml(t("admin_bots_name", "Ismi"))}</label>
                <input type="text" id="obf-ow-name" value="${escapeHtml(o.name || "")}" placeholder="Islombek">
                <label class="obadm-lbl">${escapeHtml(t("admin_bots_role", "Roli / lavozimi"))}</label>
                <input type="text" id="obf-ow-label" value="${escapeHtml(o.label || "")}" placeholder="Owner / Dasturchi / Dizayner">
                <label class="obadm-lbl">${escapeHtml(t("admin_bots_project", "Loyihalari"))}</label>
                <div class="obadm-projs" id="obf-ow-bots">${botChecks}</div>
                <label class="obadm-lbl">${escapeHtml(t("admin_bots_gender", "Jinsi"))}</label>
                <select id="obf-ow-gender">
                    <option value="male"${o.gender !== "female" ? " selected" : ""}>👨 ${escapeHtml(t("admin_bots_male", "Erkak"))}</option>
                    <option value="female"${o.gender === "female" ? " selected" : ""}>👩 ${escapeHtml(t("admin_bots_female", "Ayol"))}</option>
                </select>
                <button type="button" class="sub-cta obadm-save" id="obf-ow-save">💾 ${escapeHtml(t("admin_action_save", "Saqlash"))}</button>
            </div>
        `);
        const nameInp = document.getElementById("obf-ow-name");
        const tgInp = document.getElementById("obf-ow-tg");
        const heroName = document.getElementById("obf-ow-heroname");
        const heroAv = document.getElementById("obf-ow-av");
        nameInp.addEventListener("input", () => heroName.textContent = nameInp.value.trim() || t("admin_bots_owner_new", "Yangi a'zo"));

        // "Barcha loyihalar" belgilansa — alohida botlar o'chiriladi va bloklanadi
        const allChk = document.getElementById("obf-ow-all");
        const botChkEls = Array.from(document.querySelectorAll(".obf-ow-bot"));
        const applyAll = () => botChkEls.forEach((c) => { c.disabled = allChk.checked; if (allChk.checked) c.checked = false; });
        allChk.addEventListener("change", applyAll);
        botChkEls.forEach((c) => c.addEventListener("change", () => { if (c.checked) allChk.checked = false; applyAll(); }));

        const fetchBtn = document.getElementById("obf-ow-fetch");
        fetchBtn.addEventListener("click", async () => {
            const q = tgInp.value.trim(); if (!q) { tgInp.focus(); return; }
            fetchBtn.disabled = true; const old = fetchBtn.textContent; fetchBtn.textContent = "⏳";
            try {
                const info = await obTgResolve(q);
                rec.tg = info.tg || q; rec.photo = info.photo || "";
                if (info.name && !nameInp.value.trim()) { nameInp.value = info.name; heroName.textContent = info.name; }
                heroAv.dataset.ph = rec.photo ? "" : "1";
                heroAv.innerHTML = obAvatarHtml(rec.photo, "👤");
            } catch (e) { toast(e.message === "not found" ? t("admin_bots_tg_notfound", "Topilmadi") : (e.message || t("admin_bots_tg_err", "Telegramdan olinmadi")), "error"); }
            fetchBtn.disabled = false; fetchBtn.textContent = old;
        });

        document.getElementById("obf-ow-save").addEventListener("click", async () => {
            const chosen = allChk.checked ? ["Barchasi"] : botChkEls.filter((c) => c.checked).map((c) => c.value);
            const out = {
                name: nameInp.value.trim(),
                label: document.getElementById("obf-ow-label").value.trim(),
                bots: chosen.length ? chosen : ["Barchasi"],  // hech biri tanlanmasa — barcha loyihalar
                gender: document.getElementById("obf-ow-gender").value,
                tg: rec.tg || tgInp.value.trim().replace(/^@/, ""),
                photo: rec.photo || "",
            };
            if (!out.name) { toast(t("admin_bots_name_req", "Ism kiriting"), "error"); return; }
            const next = admOwners.slice();
            if (idx >= 0) next[idx] = out; else next.push(out);
            try { await obAdminSave("owners", next); admOwners = next; renderAdmOwners(); close(); toast(t("admin_bots_saved", "Saqlandi"), "success"); }
            catch (e) { toast(t("admin_bots_save_err", "Xatolik"), "error"); }
        });
    }

    function setupNav() {
        document.querySelectorAll(".nav-item, .tab-item").forEach((btn) => {
            btn.addEventListener("click", () => {
                let target = btn.dataset.target;
                if (target === "support" && isSupportAdmin) target = "admin-support";
                if (target) goTo(target);
                const subtab = btn.dataset.adminSubtab;
                if (subtab) {
                    const segBtn = document.querySelector(`#admin-tabs .seg[data-admin-tab="${subtab}"]`);
                    if (segBtn) segBtn.click();
                }
            });
        });
        document.querySelectorAll(".home-quick .hq[data-target]").forEach((b) => {
            b.addEventListener("click", () => { const t = b.dataset.target; if (b.dataset.gxhub) pendingGxTab = b.dataset.gxhub; if (t) goTo(t); });
        });
        // Global hub ichidagi tugmalar (nav-item emas)
        document.querySelectorAll("#view-global [data-target]").forEach((b) => {
            b.addEventListener("click", () => { const t = b.dataset.target; if (t) goTo(t); });
        });
        // Global'dagi "Bizning botlar" — modalni ochadi
        document.querySelectorAll('#view-global [data-gl-action="ourbots"]').forEach((b) => {
            b.addEventListener("click", () => { if (typeof openOurBots === "function") openOurBots(); });
        });
        document.getElementById("menu-toggle-btn").addEventListener("click", openSidebarDrawer);
        document.getElementById("sidebar-backdrop").addEventListener("click", closeSidebarDrawer);

        const fab = document.getElementById("support-fab-btn");
        if (fab) fab.addEventListener("click", () => {
            goTo(isSupportAdmin ? "admin-support" : "support");
        });
    }

    let supportFabTimer = null;
    async function refreshSupportFabBadge() {
        const fabBadge = document.getElementById("support-fab-badge");
        const navBadge = document.getElementById("nav-support-badge");
        try {
            let unread = 0;
            if (isSupportAdmin) {
                const res = await api("/treck-webapp/api/admin_support_list");
                unread = (res.conversations || []).filter((c) => c.unread).length;
            } else {
                const res = await api("/treck-webapp/api/support_unread");
                unread = res.unread || 0;
            }
            [fabBadge, navBadge].forEach((badge) => {
                if (!badge) return;
                if (unread > 0) {
                    badge.textContent = unread > 99 ? "99+" : String(unread);
                    badge.style.display = "";
                } else {
                    badge.style.display = "none";
                }
            });
        } catch (e) { /* jim */ }
        if (!supportFabTimer) supportFabTimer = setInterval(refreshSupportFabBadge, 6000);
    }

    /* ---------------- overview ---------------- */
    function renderUser(data) {
        setTimeout(() => homeAuctionBanner(), 0);
        const u = data.user || {};
        document.getElementById("user-name").textContent = u.full_name || t("label_gamer");
        document.getElementById("user-username").textContent = u.username ? "@" + u.username : "";

        document.getElementById("sidebar-user-name").textContent = u.full_name || t("label_gamer");
        document.getElementById("sidebar-user-username").textContent = u.username ? "@" + u.username : "";

        if (u.user_id) {
            const avatarFallback = "/treck-webapp/images/default-avatar.svg";
            const proxyUrl = `/treck-webapp/avatar/${u.user_id}`;
            [document.getElementById("user-avatar"), document.getElementById("sidebar-user-avatar")].forEach((img) => {
                if (!img) return;
                img.onerror = () => {
                    if (img.src.includes(proxyUrl)) img.src = avatarFallback;
                    else if (u.photo_url && !img.src.includes(u.photo_url)) img.src = u.photo_url;
                    img.onerror = () => { img.src = avatarFallback; img.onerror = null; };
                };
                img.src = proxyUrl;
            });
        }

        const rank = data.rank || { title: t("label_gamer"), icon: "⭐️" };
        document.getElementById("rank-badge").innerHTML = `<i class="fa-solid fa-star"></i> ${escapeHtml(rank.title)}`;

        const games = data.profile.games_count || 0;
        const wins = data.profile.wins || 0;
        const pct = games > 0 ? Math.round((wins / games) * 100) : 0;
        document.getElementById("xp-pct-val").textContent = pct + "%";
        document.getElementById("xp-bar-fill").style.width = pct + "%";
        document.getElementById("stat-winrate").textContent = pct + "%";

        const LEVEL_XP_STEP = 500;
        const xpTotal = data.profile.xp || 0;
        const level = data.profile.level || 1;
        const xpInLevel = xpTotal % LEVEL_XP_STEP;
        const levelPct = Math.round((xpInLevel / LEVEL_XP_STEP) * 100);
        document.getElementById("level-title-val").textContent = tf("player_level_title", { level });
        document.getElementById("level-xp-val").textContent = `${xpInLevel}/${LEVEL_XP_STEP} XP`;
        document.getElementById("level-bar-fill").style.width = levelPct + "%";

        document.getElementById("bal-dollars").textContent = fmt(data.profile.dollar);
        document.getElementById("bal-diamonds").textContent = fmt(data.profile.diamond);

        const vipActive = !!(data.vip && data.vip.active);
        const vipText = vipActive ? `VIP — ${data.vip.days_left} ${t("label_days_short")}` : t("label_no_vip");
        document.getElementById("sidebar-vip-text").textContent = vipText;
        document.getElementById("avatar-ring").classList.toggle("vip", vipActive);
        // VIP oltin ramka beradi, lekin foydalanuvchi mavzu tanlagan bo'lsa
        // uning tanlovi ustun (CSS da theme-* qoidalari keyinroq turadi).
        document.body.classList.toggle("vip-active", vipActive);
        applyTheme(currentTheme());
        document.getElementById("vip-luxury-badge").style.display = vipActive ? "" : "none";

        if (data.can_manage_groups) {
            document.getElementById("nav-groups").style.display = "";
        }
        document.body.classList.toggle("is-owner", !!data.is_owner);
        if (data.is_admin) {
            document.getElementById("nav-admin").style.display = "";
            document.getElementById("nav-admin-tournament").style.display = "";
            document.getElementById("tournament-view-lang-row").style.display = "";
            document.getElementById("gm-tab-admin-btn").style.display = "";
            document.getElementById("nft-tab-admin-btn").style.display = "";
            isAdminUser = true;
        }
        if (data.is_support_admin) {
            isSupportAdmin = true;
        }
        if (data.tournament_manager_lang) {
            isTournamentManager = true;
            tmManagerLang = data.tournament_manager_lang;
            document.getElementById("nav-tm-tournament").style.display = "";
            document.getElementById("tm-topbar-badge").style.display = "";
        }
        refreshSupportFabBadge();

        renderOwnedSummary(data);
        renderDailyClaim(data);
    }

    const DAILY_STREAK_CAP = 30;
    // Jadval SERVERDAN keladi (`daily_claim.table`). Avval bu yerda alohida
    // nusxa bor edi va u backend bilan mos emas edi — 7-kunda 3 💎 ko'rsatib,
    // aslida 1 💎 berardi. Endi yagona manba: server.
    let dailyTable = {};
    function dailyRewardForDay(day) {
        return dailyTable[day] || { icon: "🎁", item: "", xp: 0 };
    }
    function dailyRewardText(r) {
        if (!r) return "🎁";
        if (r.diamond) return `${r.diamond}💎`;
        if (r.dollar) return `${fmt(r.dollar)}💵`;
        return r.icon || "🎁";
    }
    function dailyRewardLabel(r) { return dailyRewardText(r); }
    function dailyRewardLabelHtml(r) { return `<span class="dc-item">${dailyRewardText(r)}</span>`; }

    function renderDailyClaim(data) {
        const dc = data.daily_claim || { streak: 0, claimed_today: false, next_streak: 1 };
        if (dc.table) dailyTable = dc.table;
        if (!dc.next_reward) dc.next_reward = dailyRewardForDay(dc.next_streak || 1);
        const box = document.getElementById("daily-claim-days");
        let html = "";
        for (let day = 1; day <= DAILY_STREAK_CAP; day++) {
            const isDone = dc.claimed_today && day <= dc.streak;
            const isCurrent = !dc.claimed_today && day === dc.next_streak;
            const isMilestone = [7, 14, 21, 30].includes(day);
            html += `
                <div class="dc-day${isDone ? " done" : ""}${isCurrent ? " current" : ""}${isMilestone ? " milestone" : ""}">
                    <span class="dc-check">${isDone ? '<i class="fa-solid fa-check"></i>' : day}</span>
                    <span class="dc-amt">${dailyRewardLabelHtml(dailyRewardForDay(day))}</span>
                </div>
            `;
        }
        box.innerHTML = html;

        const btn = document.getElementById("daily-claim-btn");
        if (dc.claimed_today) {
            btn.textContent = t("daily_claim_done_btn");
            btn.disabled = true;
        } else {
            btn.textContent = `${t("daily_claim_btn")} (+${dailyRewardLabel(dc.next_reward)})`;
            btn.disabled = false;
        }
    }

    async function claimDaily() {
        const btn = document.getElementById("daily-claim-btn");
        if (btn.disabled) return;
        btn.disabled = true;
        try {
            const res = await api("/treck-webapp/api/claim_daily");
            profileCache.profile.dollar = res.dollar;
            profileCache.profile.diamond = res.diamond;
            profileCache.profile.xp = res.xp;
            profileCache.profile.level = res.level;
            profileCache.daily_claim = { streak: res.streak, claimed_today: true, next_streak: res.streak, next_reward: dailyRewardForDay(res.streak), table: dailyTable };
            renderUser(profileCache);
            toast(tf("daily_claim_success_v2", { reward: dailyRewardLabel(res.reward), streak: res.streak }), "success");
            if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
        } catch (e) {
            if (e && e.message === "not_subscribed") {
                // Kunlik mukofot uchun yangiliklar kanaliga a'zolik majburiy (2026-07).
                // Kanal manzili .env dagi CHANNEL_USERNAME bilan sinxron turishi kerak.
                toast(t("daily_sub_required"), "error");
                if (tg && tg.openTelegramLink && window.TRECK_CONFIG?.channelUsername) tg.openTelegramLink("https://t.me/" + encodeURIComponent(window.TRECK_CONFIG.channelUsername.replace(/^@/, "")));
            } else {
                toast(t("toast_generic_error"), "error");
            }
            btn.disabled = false;
        }
    }

    function renderOwnedSummary(data) {
        const box = document.getElementById("owned-summary-container");
        if (!box) return;
        const icons = {
            himoya: "🛡", hujjat: "📁", qotildan_himoya: "🔪",
            osishdan_himoya: "⚖️", miltiq: "😀", doridan_himoya: "➕",
            maska: "🎭", slip_himoya: "🪤", geroy_himoya: "🔰",
        };
        const labelKeys = {
            himoya: "item_himoya", hujjat: "item_hujjat", qotildan_himoya: "item_qotildan_himoya",
            osishdan_himoya: "item_osishdan_himoya", miltiq: "item_miltiq", doridan_himoya: "item_doridan_himoya",
            maska: "item_maska", slip_himoya: "item_slip_himoya", geroy_himoya: "item_geroy_himoya",
        };
        let html = "";
        Object.keys(icons).forEach((field) => {
            const count = data.profile[field] || 0;
            html += `<div class="owned-chip ${count > 0 ? "has" : ""}" title="${t(labelKeys[field])}"><span class="owned-icon">${icons[field]}</span><b>${count}</b></div>`;
        });
        html += `<div class="owned-chip ${data.has_geroy ? "has" : ""}" title="${t("item_geroy_field")}"><span class="owned-icon">🥷</span><b>${data.has_geroy ? "✓" : "0"}</b></div>`;
        const vipActive = !!(data.vip && data.vip.active);
        html += `<div class="owned-chip ${vipActive ? "has" : ""}" title="VIP"><span class="owned-icon">👑</span><b>${vipActive ? data.vip.days_left + " " + t("label_days_short") : t("label_no_vip")}</b></div>`;
        box.innerHTML = html;
    }

    function renderGlobalStats(data) {
        document.getElementById("global-active-games").textContent = fmt(data.global_stats.active_games);
        document.getElementById("global-total-users").textContent = fmt(data.global_stats.total_users);
    }

    /* ---------------- admin panel ---------------- */
    let adminLoaded = false;

    let adminGroupsLoaded = false;
    let homeCarouselTimers = [];
    let homeCarouselAutoTimer = null;
    let heroCarouselTimer = null;

    /* ---------------- tournament (public) ---------------- */
    let tournamentLoaded = false;
    let holidayLoaded = false;

    function renderNextUpList(list, boxId, idPrefix, timerTag, extraClass) {
        boxId = boxId || "tournament-nextup-list";
        idPrefix = idPrefix || "nextup-car-";
        timerTag = timerTag || "_nextup";
        extraClass = extraClass || "";

        homeCarouselTimers.filter((tm) => tm && typeof tm === "object" && tm.tag === timerTag).forEach((tm) => clearInterval(tm.id));
        homeCarouselTimers = homeCarouselTimers.filter((tm) => !(tm && typeof tm === "object" && tm.tag === timerTag));

        const box = document.getElementById(boxId);
        if (!box) return;
        if (!list.length) { box.innerHTML = ""; return; }

        box.innerHTML = list.map((u, i) => {
            const isFinished = u.cardStatus === "finished";
            const joinHtml = (!isFinished && u.contact_username) ? `
                <a href="https://t.me/${escapeHtml(u.contact_username.replace(/^@/, ""))}" target="_blank" rel="noopener" class="tournament-join-btn tournament-join-btn-inline" onclick="trackTournamentClick(${u.id})">
                    ${u.contact_user_id ? `<span class="tournament-join-avatar"><img src="/treck-webapp/avatar_chat/${u.contact_user_id}" alt="" onerror="this.parentElement.style.display='none';"></span>` : ""}
                    <i class="fa-brands fa-telegram"></i> ${escapeHtml(u.contact_button_text || t("tournament_join_btn"))}
                </a>` : "";
            const winnerHtml = (isFinished && (u.winner_name || u.winner_team)) ? `
                <div class="tournament-promo-text">🏆 ${escapeHtml(t("tournament_winner_label"))}: ${escapeHtml(u.winner_name || u.winner_team)}${u.winner_team && u.winner_name ? " (" + escapeHtml(u.winner_team) + ")" : ""}</div>
            ` : "";
            const isPersonal = u.cardStatus === "personal";
            const isActive = u.cardStatus === "active";
            const badgeCls = isFinished ? "tournament-promo-badge is-finished" : (isPersonal ? "tournament-promo-badge is-personal" : (isActive ? "tournament-promo-badge is-personal" : "tournament-promo-badge is-upcoming"));
            const badgeText = isFinished ? t("tournament_status_finished") : (isPersonal ? t("badge_personal_gift") : (isActive ? t("badge_holiday_active") : t("tournament_nextup_badge")));
            return `
                <div class="tournament-promo ${extraClass}" data-nextup-idx="${i}" style="cursor:pointer;" onclick="if(event.target.closest('.tournament-join-btn'))return; const t=this.querySelector('.tournament-promo-text'); if(t) t.classList.toggle('expanded');">
                    <div class="tournament-promo-imgwrap">
                        <img id="${idPrefix}${i}-img" src="" alt="" style="display:none;">
                        <div class="tournament-promo-imgfade"></div>
                        <span class="${badgeCls}">${escapeHtml(badgeText)}</span>
                    </div>
                    <div class="tournament-promo-body">
                        <div class="tournament-promo-title">${escapeHtml(u.title || "")}</div>
                        <div class="tournament-promo-text">${formatBannerText(u.banner_text || "")}</div>
                        ${u.event_date ? `<div class="tournament-promo-date">🗓 ${escapeHtml(u.event_date)}</div>` : ""}
                        ${winnerHtml}
                        ${joinHtml}
                    </div>
                </div>
            `;
        }).join("");

        list.forEach((u, i) => {
            const img = document.getElementById(idPrefix + i + "-img");
            const gallery = [u.banner_image, ...(u.banner_images || [])].filter(Boolean);
            const before = homeCarouselTimers.length;
            runSlideshow(img, gallery, homeCarouselTimers);
            if (homeCarouselTimers.length > before) {
                const rawId = homeCarouselTimers[homeCarouselTimers.length - 1];
                homeCarouselTimers[homeCarouselTimers.length - 1] = { id: rawId, tag: timerTag };
            }
        });
    }

    let lastHomeCarouselKey = null;
    function renderHomeCarousel(info, nextUpList, personal, holidays) {
        const wrap = document.getElementById("home-tournament-carousel-wrap");
        const track = document.getElementById("home-tournament-carousel");
        const slides = [];
        if (personal) slides.push(Object.assign({}, personal, { isPersonal: true }));
        (holidays || []).forEach((h) => slides.push(Object.assign({}, h, { isHoliday: true })));
        if (info && info.active) slides.push(Object.assign({}, info, { isUpcoming: info.status === "upcoming" }));
        (nextUpList || []).forEach((u) => slides.push(Object.assign({}, u, { isUpcoming: true })));

        // Bu funksiya har 15 soniyada (bosh sahifa polling) qayta chaqiriladi — agar reklamalar
        // ro'yxati aslida o'zgarmagan bo'lsa, karuselni qayta qurmaymiz, aks holda u har safar
        // 1-slaydga qaytib, aylanish hech qachon keyingi slaydlarga yetib bormas edi.
        const carouselKey = slides.map((s) => `${s.id}:${s.isPersonal ? "p" : s.isHoliday ? "h" : ""}`).join(",");
        if (carouselKey === lastHomeCarouselKey && wrap.style.display !== "none") {
            return;
        }
        lastHomeCarouselKey = carouselKey;

        if (!slides.length) {
            wrap.style.display = "none";
            return;
        }

        homeCarouselTimers.forEach((tm) => clearInterval(typeof tm === "object" ? tm.id : tm));
        homeCarouselTimers = [];
        if (homeCarouselAutoTimer) clearInterval(homeCarouselAutoTimer);

        track.innerHTML = slides.map((s, i) => {
            const badgeCls = s.isPersonal ? "tournament-promo-badge is-personal" : (s.isHoliday ? "tournament-promo-badge is-personal" : (s.isUpcoming ? "tournament-promo-badge is-upcoming" : "tournament-promo-badge"));
            const badgeText = s.isPersonal ? t("badge_personal_gift") : (s.isHoliday ? t("badge_holiday_active") : (s.isUpcoming ? t("tournament_nextup_badge") : t("tournament_status_live")));
            const joinHtml = s.contact_username ? `
                <a href="https://t.me/${escapeHtml(s.contact_username.replace(/^@/, ""))}" target="_blank" rel="noopener" class="tournament-join-btn tournament-join-btn-inline" onclick="event.stopPropagation(); trackTournamentClick(${s.id});">
                    ${s.contact_user_id ? `<span class="tournament-join-avatar"><img src="/treck-webapp/avatar_chat/${s.contact_user_id}" alt="" onerror="this.parentElement.style.display='none';"></span>` : ""}
                    <i class="fa-brands fa-telegram"></i> ${escapeHtml(s.contact_button_text || t("tournament_join_btn"))}
                </a>` : "";
            return `
                <div class="tournament-promo ${s.isHoliday ? "is-holiday" : ""}" data-slide-idx="${i}">
                    <div class="tournament-promo-imgwrap">
                        <img id="home-car-${i}-img" src="" alt="" style="display:none;">
                        <div class="tournament-promo-imgfade"></div>
                        <span class="${badgeCls}">${escapeHtml(badgeText)}</span>
                        <i class="fa-solid fa-chevron-right tournament-promo-arrow"></i>
                    </div>
                    <div class="tournament-promo-body">
                        <div class="tournament-promo-title">${escapeHtml(s.title || "")}</div>
                        <div class="tournament-promo-text">${formatBannerText(s.banner_text || "")}</div>
                        ${s.event_date ? `<div class="tournament-promo-date">🗓 ${escapeHtml(s.event_date)}</div>` : ""}
                        ${joinHtml}
                    </div>
                </div>
            `;
        }).join("");

        const IMAGE_DWELL_MS = 10000;
        const PERSONAL_SLIDE_DWELL_MS = 18000;
        const slideDurations = slides.map((s) => {
            if (s.isPersonal) return PERSONAL_SLIDE_DWELL_MS;
            const gallery = [s.banner_image, ...(s.banner_images || [])].filter(Boolean);
            const base = Math.max(1, gallery.length) * IMAGE_DWELL_MS;
            // Bayram alohida ajralib turishi uchun uzoqroq ko'rinadi
            return s.isHoliday ? Math.max(base, 8000) : base;
        });

        slides.forEach((s, i) => {
            const img = document.getElementById("home-car-" + i + "-img");
            const gallery = [s.banner_image, ...(s.banner_images || [])].filter(Boolean);
            runSlideshow(img, gallery, homeCarouselTimers);
        });

        track.querySelectorAll("[data-slide-idx]").forEach((el) => {
            el.addEventListener("click", (e) => {
                if (e.target.closest(".tournament-join-btn")) return;
                const textEl = el.querySelector(".tournament-promo-text");
                if (textEl) textEl.classList.toggle("expanded");
                syncTrackHeight(parseInt(el.dataset.slideIdx, 10));
            });
        });

        const syncTrackHeight = (idx) => {
            const el = track.querySelector(`[data-slide-idx="${idx}"]`);
            if (el && el.scrollHeight > 0) track.style.height = el.scrollHeight + "px";
        };
        // Slaydlar avtomatik almashganda pastdagi "Kunlik mukofot" kabi bloklar
        // sakramasligi uchun balandlik faqat matn qo'lda ochilganda o'zgaradi —
        // avtomatik aylanishda barcha slaydlarning eng kattasiga moslab qotiriladi.
        requestAnimationFrame(() => {
            let maxHeight = 0;
            track.querySelectorAll("[data-slide-idx]").forEach((el) => {
                if (el.scrollHeight > maxHeight) maxHeight = el.scrollHeight;
            });
            if (maxHeight > 0) track.style.height = maxHeight + "px";
        });

        if (slides.length > 1) {
            let activeIdx = 0;
            let userScrolled = false;
            let userScrollTimeout = null;
            track.addEventListener("scroll", () => {
                userScrolled = true;
                clearTimeout(userScrollTimeout);
                userScrollTimeout = setTimeout(() => { userScrolled = false; }, 4000);
                activeIdx = Math.round(track.scrollLeft / (track.clientWidth || 1));
            });

            const scheduleNext = () => {
                homeCarouselAutoTimer = setTimeout(() => {
                    if (!userScrolled) {
                        activeIdx = (activeIdx + 1) % slides.length;
                        const left = track.clientWidth * activeIdx;
                        smoothScrollTo(track, left, 900);
                    }
                    scheduleNext();
                }, slideDurations[activeIdx]);
            };
            scheduleNext();
        }

        wrap.style.display = "";
    }

    async function loadTournament() {
        try {
            const langSelect = document.getElementById("tournament-view-lang");
            const viewLang = (isAdminUser && langSelect) ? langSelect.value : "";
            const res = await api("/treck-webapp/api/tournament", viewLang ? { view_lang: viewLang } : {});
            const hasHistory = (res.history || []).length > 0;

            let homeHolidays = [];
            try {
                const hRes = await api("/treck-webapp/api/holiday");
                homeHolidays = [...(hRes.active || []), ...(hRes.upcoming || [])];
            } catch (e) { /* bayram yuklanmasa ham reklama ko'rsatilaveradi */ }

            renderHomeCarousel(res.info, res.next_up, res.personal, homeHolidays);
            document.getElementById("tournament-title").textContent = res.info.title || t("webapp_nav_tournament");

            const joinBtn = document.getElementById("tournament-join-btn");
            const joinAvatar = document.getElementById("tournament-join-avatar");
            if (res.info.active && res.info.contact_username) {
                joinBtn.href = "https://t.me/" + res.info.contact_username.replace(/^@/, "");
                joinBtn.onclick = () => trackTournamentClick(res.info.id);
                if (res.info.contact_user_id) {
                    joinAvatar.innerHTML = `<img src="/treck-webapp/avatar_chat/${res.info.contact_user_id}" alt="" onerror="this.parentElement.style.display='none';">`;
                    joinAvatar.style.display = "";
                } else {
                    joinAvatar.style.display = "none";
                }
                joinBtn.style.display = "flex";
            } else {
                joinBtn.style.display = "none";
            }

            const upcoming = (res.next_up || []).map((u) => Object.assign({}, u, { cardStatus: "upcoming" }));
            if (res.personal) upcoming.unshift(Object.assign({}, res.personal, { cardStatus: "personal" }));
            const finished = (res.history || []).map((h) => Object.assign({}, h, { cardStatus: "finished" }));
            renderNextUpList(upcoming, "tournament-nextup-list", "nextup-car-", "_nextup");
            renderNextUpList(finished, "tournament-finished-list", "finished-car-", "_finished");
            document.getElementById("tournament-upcoming-title").style.display = upcoming.length ? "" : "none";
            document.getElementById("tournament-finished-title").style.display = finished.length ? "" : "none";

            const hero = document.getElementById("tournament-hero");
            const heroDate = document.getElementById("tournament-hero-date");
            if (res.info.event_date) {
                heroDate.textContent = "🗓 " + res.info.event_date;
                heroDate.style.display = "";
            } else {
                heroDate.style.display = "none";
            }
            if (heroCarouselTimer) clearInterval(heroCarouselTimer);
            const heroGallery = [res.info.banner_image, ...(res.info.banner_images || [])].filter(Boolean);
            if (heroGallery.length > 0) {
                setMediaBanner("tournament-hero", heroGallery[0]);
                document.getElementById("tournament-hero-title").textContent = res.info.title || "";
                document.getElementById("tournament-hero-text").innerHTML = formatBannerText(res.info.banner_text || "");
                hero.style.display = "";
                document.getElementById("tournament-banner").textContent = "";

                if (heroGallery.length > 1) {
                    const heroImg = document.getElementById("tournament-hero-img");
                    const heroTimers = [];
                    runSlideshow(heroImg, heroGallery, heroTimers);
                    heroCarouselTimer = heroTimers[0] || null;
                }
            } else {
                hero.style.display = "none";
                document.getElementById("tournament-banner").innerHTML = formatBannerText(res.info.banner_text || "");
            }

        } catch (e) {
            toast(t("toast_generic_error"), "error");
        }
    }

    async function loadHoliday() {
        try {
            const res = await api("/treck-webapp/api/holiday");
            const current = [...(res.active || []), ...(res.upcoming || [])];
            renderNextUpList(current, "holiday-current-list", "holiday-car-", "_holiday", "is-holiday");
            document.getElementById("holiday-empty").style.display = current.length ? "none" : "";
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        }
    }

    async function loadAdminStats() {
        const box = document.getElementById("admin-stats-container");
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin_stats");
            const s = res.stats;
            // Asosiy kartalar — HAQIQIY (faollashgan) raqamlar, "ghost" (guruhda
            // passiv yozib qo'ygan, botdan foydalanmagan) qatorlarsiz.
            const cards = [
                [t("admin_stat_users"), fmt(s.activated_users), "fa-user-check", "blue"],
                [t("admin_stat_new_today"), fmt(s.new_activated_today), "fa-user-plus", "green"],
                [t("admin_stat_new_week"), fmt(s.new_activated_week), "fa-calendar-week", "green"],
                [t("admin_stat_new_month"), fmt(s.new_activated_month), "fa-calendar-days", "green"],
                [t("admin_stat_groups"), fmt(s.total_groups_active), "fa-people-group", "blue"],
                [t("admin_stat_active_games"), fmt(s.active_games), "fa-gamepad", "green"],
                [t("admin_stat_total_games"), fmt(s.total_games), "fa-trophy", "gold"],
                [t("admin_stat_vip"), fmt(s.vip_count), "fa-crown", "purple"],
                [t("admin_stat_total_dollar"), fmt(s.total_dollar), "fa-sack-dollar", "gold"],
                [t("admin_stat_total_diamond"), fmt(s.total_diamond), "fa-gem", "blue"],
                [t("admin_stat_dau"), fmt(s.dau_activated), "fa-user-clock", "green"],
                [t("admin_stat_wau"), fmt(s.wau_activated), "fa-calendar-check", "blue"],
                [t("admin_stat_mau"), fmt(s.mau_activated), "fa-calendar", "purple"],
                [t("admin_stat_retention_d1"), `${s.retention_d1_activated}%`, "fa-arrow-rotate-left", "gold"],
                [t("admin_stat_retention_d7"), `${s.retention_d7_activated}%`, "fa-arrow-rotate-left", "gold"],
            ];
            // Xom (ghost qatorlar bilan) raqamlar — shaffoflik uchun pastda, aniq
            // "jami ro'yxat" deb belgilab, alohida ko'rsatiladi.
            const rawCards = [
                [t("admin_stat_users_raw"), fmt(s.total_users), "fa-users", "muted"],
                [t("admin_stat_groups_raw"), fmt(s.total_groups), "fa-people-group", "muted"],
                [t("admin_stat_dau_raw"), fmt(s.dau), "fa-user-clock", "muted"],
                [t("admin_stat_wau_raw"), fmt(s.wau), "fa-calendar-check", "muted"],
                [t("admin_stat_mau_raw"), fmt(s.mau), "fa-calendar", "muted"],
                [t("admin_stat_retention_d1_raw"), `${s.retention_d1}%`, "fa-arrow-rotate-left", "muted"],
                [t("admin_stat_retention_d7_raw"), `${s.retention_d7}%`, "fa-arrow-rotate-left", "muted"],
            ];
            const cardHtml = (arr) => arr.map(([label, val, icon, color]) => `
                <div class="stat-card">
                    <div class="stat-icon ${color}"><i class="fa-solid ${icon}"></i></div>
                    <div><span class="stat-val">${val}</span><span class="stat-label">${escapeHtml(label)}</span></div>
                </div>
            `).join("");
            box.innerHTML = cardHtml(cards) +
                `<div class="admin-stat-raw-note">${escapeHtml(t("admin_stat_raw_note"))}</div>` +
                cardHtml(rawCards);
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    let economyFlowDays = 7;
    let economyTrendDays = 30;

    function economyUserRow(u, field) {
        const name = decodeHtmlEntities(u.full_name) || t("label_gamer");
        const icon = field === "dollar" ? "💵" : "💎";
        const label = u.username ? "@" + u.username : name;
        return `
            <div class="admin-tlist-row" title="${escapeHtml(name)}${u.username ? " · @" + escapeHtml(u.username) : ""} · ID: ${u.user_id}">
                <span class="atl-info">${escapeHtml(label)}</span>
                <span class="atl-meta">${icon} ${fmt(u[field])}</span>
            </div>
        `;
    }

    async function loadEconomyWealth() {
        const sumBox = document.getElementById("admin-economy-wealth-summary");
        const dBox = document.getElementById("admin-economy-top-dollar");
        const gBox = document.getElementById("admin-economy-top-diamond");
        if (!sumBox) return;
        sumBox.innerHTML = '<div class="skeleton-list"></div>';
        dBox.innerHTML = '<div class="skeleton-list"></div>';
        gBox.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/economy_wealth");
            const cards = [
                [t("admin_economy_avg_dollar"), fmt(res.avg_dollar), "fa-scale-balanced", "gold"],
                [t("admin_economy_avg_diamond"), fmt(res.avg_diamond), "fa-scale-balanced", "blue"],
                [t("admin_economy_median_dollar"), fmt(res.median_dollar), "fa-chart-simple", "gold"],
                [t("admin_economy_median_diamond"), fmt(res.median_diamond), "fa-chart-simple", "blue"],
            ];
            sumBox.innerHTML = cards.map(([label, val, icon, color]) => `
                <div class="stat-card">
                    <div class="stat-icon ${color}"><i class="fa-solid ${icon}"></i></div>
                    <div><span class="stat-val">${val}</span><span class="stat-label">${escapeHtml(label)}</span></div>
                </div>
            `).join("");
            dBox.innerHTML = (res.top_dollar || []).length ? res.top_dollar.map((u) => economyUserRow(u, "dollar")).join("") : `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
            gBox.innerHTML = (res.top_diamond || []).length ? res.top_diamond.map((u) => economyUserRow(u, "diamond")).join("") : `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
        } catch (e) {
            sumBox.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
            dBox.innerHTML = ""; gBox.innerHTML = "";
        }
    }

    async function loadEconomyGroups() {
        const box = document.getElementById("admin-economy-groups");
        if (!box) return;
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/economy_groups");
            const groups = res.groups || [];
            box.innerHTML = groups.length ? groups.map((g) => `
                <div class="admin-tlist-row">
                    <span class="atl-info">${escapeHtml(g.title)}</span>
                    <span class="atl-meta">💎 ${fmt(g.balance)}</span>
                </div>
            `).join("") : `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    async function loadEconomyFlow(days) {
        const box = document.getElementById("admin-economy-flow-list");
        if (!box) return;
        economyFlowDays = days || economyFlowDays;
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/economy_flow", { days: economyFlowDays });
            const series = (res.series || []).slice().reverse();
            box.innerHTML = series.length ? series.map((d) => `
                <div class="admin-tlist-row" style="flex-direction:column; align-items:stretch; gap:4px;">
                    <span class="atl-info">${escapeHtml(d.date)}</span>
                    <span class="atl-meta">💵 ${t("admin_economy_flow_in")} ${fmt(d.dollar_in)} / ${t("admin_economy_flow_out")} ${fmt(d.dollar_out)} · 💎 ${t("admin_economy_flow_in")} ${fmt(d.diamond_in)} / ${t("admin_economy_flow_out")} ${fmt(d.diamond_out)}</span>
                </div>
            `).join("") : `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    async function loadEconomyItems() {
        const box = document.getElementById("admin-economy-items");
        if (!box) return;
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/economy_items");
            const items = res.items || [];
            box.innerHTML = items.length ? items.map((it) => {
                const def = ADMIN_ITEM_DEFS.find((d) => d.field === it.item_key);
                const label = def ? `${def.icon} ${def.label}` : it.item_key;
                return `
                    <div class="admin-tlist-row">
                        <span class="atl-info">${escapeHtml(label)}</span>
                        <span class="atl-meta">${fmt(it.count)} ${t("admin_economy_times_bought")}</span>
                    </div>
                `;
            }).join("") : `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }


    // ================= O'yinlar jurnali (admin) =================
    let gamesLogCur = "dollar", gamesLogDays = 7, gamesLogSetup = false;
    const GL_ICONS = { roulette: "🎯", duel: "⚔️", guess: "🔢", chest: "🎁",
                       coin: "🪙", dice: "🎲", wheel: "🎡", mines: "💣" };

    function glIco() { return gamesLogCur === "diamond" ? "💎" : "💵"; }

    function glUserRow(u, kind) {
        const per = (u.games || []).slice(0, 4).map((g) =>
            `${GL_ICONS[g.game] || "🎮"} ${fmt(Math.abs(g.net))}`).join(" · ");
        return `<div class="gl-row">
            <div class="gl-main">
                <div class="gl-name">${escapeHtml(u.name)}${u.username ? ` <span class="gl-meta">@${escapeHtml(u.username)}</span>` : ""}</div>
                <div class="gl-meta">${u.plays} ${t("admin_games_log_plays")} · ${per}</div>
            </div>
            <span class="gl-net ${kind}">${u.net > 0 ? "+" : ""}${fmt(u.net)} ${glIco()}</span>
        </div>`;
    }

    async function loadGamesLog() {
        const sum = document.getElementById("admin-games-log-summary");
        if (!sum) return;
        const boxes = ["games", "losers", "winners", "recent"].map(
            (k) => document.getElementById("admin-games-log-" + k));
        sum.innerHTML = '<div class="skeleton-list"></div>';
        boxes.forEach((b) => { if (b) b.innerHTML = '<div class="skeleton-list"></div>'; });
        try {
            const res = await api("/treck-webapp/api/admin/games_log",
                                  { days: gamesLogDays, currency: gamesLogCur });
            const tt = res.totals || {};
            sum.innerHTML = [
                [t("admin_games_log_staked"), fmt(tt.staked), "fa-coins", "gold"],
                [t("admin_games_log_paid"), fmt(tt.paid), "fa-hand-holding-dollar", "blue"],
                [t("admin_games_log_house"), fmt(tt.house), "fa-scale-balanced", "gold"],
                [t("admin_games_log_yours"), fmt(tt.to_owner), "fa-vault", "green"],
                [t("admin_games_log_pool"), fmt(tt.pool), "fa-piggy-bank", "blue"],
                [t("admin_games_log_rtp"), (tt.rtp || 0) + "%", "fa-percent", "gold"],
            ].map(([label, val, icon, color]) => `
                <div class="stat-card">
                    <div class="stat-icon ${color}"><i class="fa-solid ${icon}"></i></div>
                    <div><span class="stat-val">${val}</span><span class="stat-label">${escapeHtml(label)}</span></div>
                </div>`).join("");

            const noteEl = document.getElementById("admin-games-log-note");
            if (noteEl) noteEl.textContent = t("admin_games_log_note")
                .replace("{pool}", fmt(tt.pool))
                .replace("{all}", fmt(tt.pool_paid_all));

            const none = `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
            const [gBox, lBox, wBox, rBox] = boxes;

            gBox.innerHTML = (res.games || []).length ? res.games.map((g) => `
                <div class="gl-row">
                    <div class="gl-main">
                        <div class="gl-name">${GL_ICONS[g.game] || "🎮"} ${escapeHtml(t("games_tab_" + g.game) || g.game)}</div>
                        <div class="gl-meta">${g.plays} ${t("admin_games_log_plays")} · ${g.players} ${t("admin_games_log_players")} · RTP ${g.rtp}%</div>
                    </div>
                    <span class="gl-net ${g.net < 0 ? "minus" : "plus"}">${g.net > 0 ? "+" : ""}${fmt(-g.net)} ${glIco()}</span>
                </div>`).join("") : none;

            lBox.innerHTML = (res.losers || []).length
                ? res.losers.map((u) => glUserRow(u, "minus")).join("") : none;
            wBox.innerHTML = (res.winners || []).length
                ? res.winners.map((u) => glUserRow(u, "plus")).join("") : none;

            rBox.innerHTML = (res.recent || []).length ? res.recent.map((r) => {
                const win = r.net > 0;
                return `<div class="gl-row">
                    <div class="gl-main">
                        <div class="gl-name">${GL_ICONS[r.game] || "🎮"} ${escapeHtml(r.name)}</div>
                        <div class="gl-meta">${r.plays} ${t("admin_games_log_plays")} · ${new Date(r.ts * 1000).toLocaleString()}</div>
                    </div>
                    <span class="gl-badge">${escapeHtml(win ? t("admin_games_log_won") : t("admin_games_log_lost"))}</span>
                    <span class="gl-net ${win ? "plus" : "minus"}">${win ? "+" : ""}${fmt(r.net)}</span>
                </div>`;
            }).join("") : none;
        } catch (e) {
            sum.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
            boxes.forEach((b) => { if (b) b.innerHTML = ""; });
        }

        if (!gamesLogSetup) {
            gamesLogSetup = true;
            document.querySelectorAll("#admin-games-log-cur .seg").forEach((b) => {
                b.addEventListener("click", () => {
                    document.querySelectorAll("#admin-games-log-cur .seg").forEach((x) => x.classList.remove("active"));
                    b.classList.add("active");
                    gamesLogCur = b.dataset.gcur;
                    loadGamesLog();
                });
            });
            document.querySelectorAll("#admin-games-log-days .seg").forEach((b) => {
                b.addEventListener("click", () => {
                    document.querySelectorAll("#admin-games-log-days .seg").forEach((x) => x.classList.remove("active"));
                    b.classList.add("active");
                    gamesLogDays = parseInt(b.dataset.gdays, 10);
                    loadGamesLog();
                });
            });
        }
    }

    let economyFullSetup = false;
    function loadEconomyFull() {
        loadGamesLog();
        loadEconomyWealth();
        loadEconomyGroups();
        loadEconomyFlow(economyFlowDays);
        loadEconomyItems();
        loadEconomyTrend(economyTrendDays);
        if (!economyFullSetup) {
            economyFullSetup = true;
            document.querySelectorAll("#admin-economy-flow-period .seg").forEach((btn) => {
                btn.addEventListener("click", () => {
                    document.querySelectorAll("#admin-economy-flow-period .seg").forEach((b) => b.classList.remove("active"));
                    btn.classList.add("active");
                    loadEconomyFlow(parseInt(btn.dataset.days, 10));
                });
            });
            document.querySelectorAll("#admin-economy-trend-period .seg").forEach((btn) => {
                btn.addEventListener("click", () => {
                    document.querySelectorAll("#admin-economy-trend-period .seg").forEach((b) => b.classList.remove("active"));
                    btn.classList.add("active");
                    loadEconomyTrend(parseInt(btn.dataset.days, 10));
                });
            });
        }
    }

    function normalizeSeries(values) {
        const min = Math.min(...values);
        const max = Math.max(...values);
        const range = max - min;
        if (!range) return values.map(() => 50);
        return values.map((v) => 100 - ((v - min) / range) * 100);
    }
    function buildSvgPath(normValues, width, height) {
        if (normValues.length < 2) return "";
        const stepX = width / (normValues.length - 1);
        return normValues.map((v, i) => `${i === 0 ? "M" : "L"}${(i * stepX).toFixed(2)},${((v / 100) * height).toFixed(2)}`).join(" ");
    }
    async function loadEconomyTrend(days) {
        const chartBox = document.getElementById("admin-economy-trend-chart");
        if (!chartBox) return;
        economyTrendDays = days || economyTrendDays;
        chartBox.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/economy_trend", { days: economyTrendDays });
            const points = res.points || [];
            if (points.length < 2) {
                chartBox.innerHTML = `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
            } else {
                const W = 600, H = 160;
                const dollarNorm = normalizeSeries(points.map((p) => p.total_dollar));
                const diamondNorm = normalizeSeries(points.map((p) => p.total_diamond));
                const dollarPath = buildSvgPath(dollarNorm, W, H);
                const diamondPath = buildSvgPath(diamondNorm, W, H);
                chartBox.innerHTML = `
                    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
                        <path d="${dollarPath}" fill="none" stroke="var(--gold-bright)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>
                        <path d="${diamondPath}" fill="none" stroke="var(--diamond)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>
                    </svg>
                `;
            }
            const last = points[points.length - 1];
            document.getElementById("admin-economy-trend-total-dollar").textContent = last ? fmt(last.total_dollar) : "0";
            document.getElementById("admin-economy-trend-total-diamond").textContent = last ? fmt(last.total_diamond) : "0";
            document.getElementById("admin-economy-trend-date-start").textContent = points.length ? points[0].date : "—";
            document.getElementById("admin-economy-trend-date-end").textContent = points.length ? points[points.length - 1].date : "—";
        } catch (e) {
            chartBox.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    async function loadHealthScore() {
        const box = document.getElementById("admin-health-score-body");
        if (!box) return;
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/health_score");
            const o = res.overall;
            const color = o >= 80 ? "🟢" : o >= 50 ? "🟡" : "🔴";
            const b = res.breakdown || {};
            box.innerHTML = `
                <div style="font-size:34px; font-weight:800; margin-bottom:14px;">${color} ${o}/100</div>
                <div class="grid grid-4">
                    ${[
                        [t("admin_health_growth"), b.growth, "fa-arrow-trend-up", "green"],
                        [t("admin_health_retention"), b.retention, "fa-arrow-rotate-left", "gold"],
                        [t("admin_health_economy"), b.economy, "fa-scale-balanced", "blue"],
                        [t("admin_health_gameplay"), b.gameplay, "fa-gamepad", "purple"],
                        [t("admin_health_server"), b.server, "fa-server", "green"],
                    ].map(([label, val, icon, cls]) => `
                        <div class="stat-card">
                            <div class="stat-icon ${cls}"><i class="fa-solid ${icon}"></i></div>
                            <div><span class="stat-val">${val}</span><span class="stat-label">${escapeHtml(label)}</span></div>
                        </div>
                    `).join("")}
                </div>
            `;
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    async function loadFunnel() {
        const box = document.getElementById("admin-funnel-list");
        if (!box) return;
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/funnel");
            const steps = res.steps || [];
            box.innerHTML = steps.length ? steps.map((s) => `
                <div class="admin-tlist-row">
                    <span class="atl-info">${escapeHtml(t("admin_funnel_step_" + s.key))}</span>
                    <span class="atl-meta">${fmt(s.count)} · ${s.pct_of_prev}% (${s.pct_of_total}% ${t("admin_stat_users").toLowerCase()})</span>
                </div>
            `).join("") : `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    async function loadTopRoles() {
        const box = document.getElementById("admin-top-roles-list");
        if (!box) return;
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/top_roles");
            const roles = res.roles || [];
            box.innerHTML = roles.length ? roles.map((r, i) => `
                <div class="admin-tlist-row">
                    <span class="atl-info">${i + 1}. ${escapeHtml(r.role)}</span>
                    <span class="atl-meta">${fmt(r.games)} ${t("admin_top_roles_games")} · ${r.win_rate}% ${t("admin_top_roles_winrate")}</span>
                </div>
            `).join("") : `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    function renderSingleSeriesChart(chartId, startId, endId, points, valueKey) {
        const chartBox = document.getElementById(chartId);
        if (!chartBox) return;
        if (points.length < 2) {
            chartBox.innerHTML = `<span class="inv-empty">${t("admin_economy_no_data")}</span>`;
        } else {
            const W = 600, H = 160;
            const norm = normalizeSeries(points.map((p) => p[valueKey]));
            const path = buildSvgPath(norm, W, H);
            chartBox.innerHTML = `
                <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
                    <path d="${path}" fill="none" stroke="var(--gold-bright)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>
                </svg>
            `;
        }
        const startEl = document.getElementById(startId);
        const endEl = document.getElementById(endId);
        if (startEl) startEl.textContent = points.length ? points[0].date : "—";
        if (endEl) endEl.textContent = points.length ? points[points.length - 1].date : "—";
    }

    let vipGrowthDays = 30;
    async function loadVipGrowth(days) {
        const chartBox = document.getElementById("admin-vip-growth-chart");
        if (!chartBox) return;
        vipGrowthDays = days || vipGrowthDays;
        chartBox.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/vip_growth", { days: vipGrowthDays });
            renderSingleSeriesChart("admin-vip-growth-chart", "admin-vip-growth-date-start", "admin-vip-growth-date-end", res.points || [], "value");
        } catch (e) {
            chartBox.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    let userGrowthDays = 30;
    async function loadUserGrowth(days) {
        const chartBox = document.getElementById("admin-user-growth-chart");
        if (!chartBox) return;
        userGrowthDays = days || userGrowthDays;
        chartBox.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/user_growth", { days: userGrowthDays });
            renderSingleSeriesChart("admin-user-growth-chart", "admin-user-growth-date-start", "admin-user-growth-date-end", res.points || [], "value");
        } catch (e) {
            chartBox.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    async function loadRevenue() {
        const sumBox = document.getElementById("admin-revenue-summary");
        const chartBox = document.getElementById("admin-revenue-chart");
        if (!sumBox) return;
        sumBox.innerHTML = '<div class="skeleton-list"></div>';
        chartBox.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin/revenue");
            const cards = [
                [t("admin_revenue_today"), fmt(res.today), "fa-star", "gold"],
                [t("admin_revenue_week"), fmt(res.week), "fa-star", "gold"],
                [t("admin_revenue_month"), fmt(res.month), "fa-star", "gold"],
            ];
            sumBox.innerHTML = cards.map(([label, val, icon, color]) => `
                <div class="stat-card">
                    <div class="stat-icon ${color}"><i class="fa-solid ${icon}"></i></div>
                    <div><span class="stat-val">${val}</span><span class="stat-label">${escapeHtml(label)}</span></div>
                </div>
            `).join("");
            const points = res.series || [];
            renderSingleSeriesChart("admin-revenue-chart", null, null, points, "stars");
        } catch (e) {
            sumBox.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
            chartBox.innerHTML = "";
        }
    }

    let adminAnalyticsExtraSetup = false;
    function loadAdminAnalyticsExtra() {
        loadHealthScore();
        loadFunnel();
        loadTopRoles();
        loadVipGrowth(vipGrowthDays);
        loadUserGrowth(userGrowthDays);
        loadRevenue();
        if (!adminAnalyticsExtraSetup) {
            adminAnalyticsExtraSetup = true;
            document.querySelectorAll("#admin-vip-growth-period .seg").forEach((btn) => {
                btn.addEventListener("click", () => {
                    document.querySelectorAll("#admin-vip-growth-period .seg").forEach((b) => b.classList.remove("active"));
                    btn.classList.add("active");
                    loadVipGrowth(parseInt(btn.dataset.days, 10));
                });
            });
            document.querySelectorAll("#admin-user-growth-period .seg").forEach((btn) => {
                btn.addEventListener("click", () => {
                    document.querySelectorAll("#admin-user-growth-period .seg").forEach((b) => b.classList.remove("active"));
                    btn.classList.add("active");
                    loadUserGrowth(parseInt(btn.dataset.days, 10));
                });
            });
        }
    }

    const ADMIN_ITEM_DEFS = [
        { field: "himoya", icon: "🛡", get label() { return t("item_himoya"); } },
        { field: "hujjat", icon: "📁", get label() { return t("item_hujjat"); } },
        { field: "qotildan_himoya", icon: "🔪", get label() { return t("item_qotildan_himoya"); } },
        { field: "osishdan_himoya", icon: "⚖️", get label() { return t("item_osishdan_himoya"); } },
        { field: "miltiq", icon: "😀", get label() { return t("item_miltiq"); } },
        { field: "doridan_himoya", icon: "➕", get label() { return t("item_doridan_himoya"); } },
        { field: "maska", icon: "🎭", get label() { return t("item_maska"); } },
        { field: "slip_himoya", icon: "🪤", get label() { return t("item_slip_himoya"); } },
        { field: "geroy_himoya", icon: "🔰", get label() { return t("item_geroy_himoya"); } },
        { field: "qora_materiya", icon: "🌑", get label() { return t("item_qora_materiya"); } },
        { field: "virus", icon: "🦠", get label() { return t("item_virus"); } },
    ];

    function renderAdminItemsGrid(u) {
        const box = document.getElementById("admin-items-grid");
        if (!box) return;
        box.innerHTML = ADMIN_ITEM_DEFS.map((def) => `
            <div class="admin-item-row">
                <span class="admin-item-label">${def.icon} ${escapeHtml(def.label)}</span>
                <span class="admin-item-val">${fmt(u[def.field] || 0)}</span>
                <input type="text" class="admin-item-input" data-field="${def.field}" placeholder="0" inputmode="numeric">
                <button class="admin-item-btn add" data-field="${def.field}" data-sign="1">➕</button>
                <button class="admin-item-btn sub" data-field="${def.field}" data-sign="-1">➖</button>
            </div>
        `).join("");
        box.querySelectorAll(".admin-item-btn").forEach((btn) => {
            btn.addEventListener("click", async () => {
                const field = btn.dataset.field;
                const sign = parseInt(btn.dataset.sign, 10);
                const input = box.querySelector(`.admin-item-input[data-field="${field}"]`);
                const amt = parseInt(input.value, 10);
                if (!amt) return;
                input.value = "";
                const userId = document.getElementById("admin-user-result").dataset.userId;
                if (!userId) return;
                try {
                    await api("/treck-webapp/api/admin_adjust_balance", { user_id: userId, item_deltas: { [field]: sign * amt } });
                    toast(t("admin_action_success"), "success");
                    const res = await api("/treck-webapp/api/admin_search_user", { query: userId });
                    renderAdminUserCard(res.user);
                } catch (e) {
                    toast(t("toast_generic_error"), "error");
                }
            });
        });
    }

    function renderAdminUserCard(u) {
        const card = document.getElementById("admin-user-card");
        const name = u.full_name || t("label_gamer");
        const initial = name.trim().charAt(0).toUpperCase() || "?";
        card.innerHTML = `
            <div class="auc-head">
                <div class="auc-avatar"><img src="/treck-webapp/avatar/${u.user_id}" alt="" onerror="var p=this.parentElement; this.remove(); if(p) p.textContent='${escapeHtml(initial)}';"></div>
                <div>
                    <div class="auc-name">${escapeHtml(name)}</div>
                    <div class="auc-meta">${u.username ? "@" + escapeHtml(u.username) + " · " : ""}ID: ${u.user_id}</div>
                </div>
            </div>
            <div class="auc-chips">
                <span class="auc-chip">💵 ${fmt(u.dollar)}</span>
                <span class="auc-chip">💎 ${fmt(u.diamond)}</span>
                <span class="auc-chip">🏆 ${fmt(u.wins)}</span>
                <span class="auc-chip">🎮 ${fmt(u.games_count)}</span>
                <span class="auc-chip ${u.vip_active ? "vip-on" : "vip-off"}">👑 ${u.vip_active ? t("admin_vip_active_label") : t("admin_vip_none_label")}</span>
                ${u.geroy_level != null ? `<span class="auc-chip">🥷 ${tf("admin_geroy_level_suffix", { n: fmt(u.geroy_level) })}</span>` : ""}
                ${ADMIN_ITEM_DEFS.map((def) => `<span class="auc-chip">${def.icon} ${fmt(u[def.field] || 0)}</span>`).join("")}
                <span class="auc-chip ${u.is_blocked ? "vip-off" : ""}" style="cursor:pointer;" onclick="adminToggleBlock(${u.user_id}, ${!!u.is_blocked})">${u.is_blocked ? t("admin_unblock_btn") : t("admin_block_btn")}</span>
            </div>
        `;
        document.getElementById("admin-user-result").style.display = "";
        document.getElementById("admin-user-result").dataset.userId = u.user_id;
        renderAdminItemsGrid(u);
        document.getElementById("admin-geroy-level-val").textContent = u.geroy_level != null ? u.geroy_level : "—";

        const tmStatus = document.getElementById("admin-tm-status");
        const tmLangSelect = document.getElementById("admin-tm-lang");
        if (u.tournament_manager_lang) {
            tmStatus.textContent = tf("admin_tm_status_active", { lang: u.tournament_manager_lang.toUpperCase() });
            tmLangSelect.value = u.tournament_manager_lang;
        } else {
            tmStatus.textContent = t("admin_tm_status_none");
        }
    }

    let adminGroupsCache = [];
    let adminTournamentLoaded = false;
    let adminSelectedTournamentId = null;
    let adminTournamentsCache = [];
    let adminExtraImagesCache = [];
    let adminHolidayLoaded = false;
    let adminBirthdayLoaded = false;
    let adminTurnirLoaded = false;
    let adminSelectedHolidayId = null;
    let adminHolidaysCache = [];
    let adminHolidayExtraImagesCache = [];

    function renderAdminExtraImages() {
        const box = document.getElementById("adm-t-extra-preview-list");
        if (!adminExtraImagesCache.length) { box.innerHTML = ""; return; }
        box.innerHTML = adminExtraImagesCache.map((url, i) => `
            <div class="admin-tlist-row">
                <span class="atl-info"><img src="${url}" alt="" style="width:36px; height:36px; border-radius:6px; object-fit:cover; vertical-align:middle; margin-right:8px;">${tf("admin_image_n_suffix", { n: i + 1 })}</span>
                <button data-remove-extra="${i}">${t("admin_action_delete")}</button>
            </div>
        `).join("");
        box.querySelectorAll("[data-remove-extra]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const idx = parseInt(btn.dataset.removeExtra, 10);
                adminExtraImagesCache.splice(idx, 1);
                document.getElementById("adm-t-banner-images").value = JSON.stringify(adminExtraImagesCache);
                renderAdminExtraImages();
            });
        });
    }

    function renderAdminHolidayExtraImages() {
        const box = document.getElementById("adm-h-extra-preview-list");
        if (!adminHolidayExtraImagesCache.length) { box.innerHTML = ""; return; }
        box.innerHTML = adminHolidayExtraImagesCache.map((url, i) => `
            <div class="admin-tlist-row">
                <span class="atl-info"><img src="${url}" alt="" style="width:36px; height:36px; border-radius:6px; object-fit:cover; vertical-align:middle; margin-right:8px;">${tf("admin_image_n_suffix", { n: i + 1 })}</span>
                <button data-remove-h-extra="${i}">${t("admin_action_delete")}</button>
            </div>
        `).join("");
        box.querySelectorAll("[data-remove-h-extra]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const idx = parseInt(btn.dataset.removeHExtra, 10);
                adminHolidayExtraImagesCache.splice(idx, 1);
                document.getElementById("adm-h-banner-images").value = JSON.stringify(adminHolidayExtraImagesCache);
                renderAdminHolidayExtraImages();
            });
        });
    }

    function showHolidayBannerPreview(url) {
        const img = document.getElementById("adm-h-banner-preview");
        if (!url) { img.style.display = "none"; return; }
        img.src = url; img.style.display = "";
    }

    function resetHolidayForm() {
        adminSelectedHolidayId = null;
        document.getElementById("adm-h-form-title").textContent = t("admin_holiday_new_title");
        document.getElementById("adm-h-title").value = "";
        document.getElementById("adm-h-banner").value = "";
        autoGrowBannerTextarea("adm-h-banner");
        document.getElementById("adm-h-event-date").value = "";
        document.getElementById("adm-h-banner-image").value = "";
        showHolidayBannerPreview("");
        document.getElementById("adm-h-banner-images").value = "";
        adminHolidayExtraImagesCache = [];
        renderAdminHolidayExtraImages();
        document.getElementById("adm-h-lang").value = "";
        document.getElementById("adm-h-status").value = "upcoming";
    }

    function selectHolidayForEdit(id) {
        const h = adminHolidaysCache.find((x) => x.id === id);
        if (!h) return;
        adminSelectedHolidayId = id;
        document.getElementById("adm-h-form-title").textContent = h.title;
        document.getElementById("adm-h-title").value = h.title || "";
        document.getElementById("adm-h-banner").value = h.banner_text || "";
        autoGrowBannerTextarea("adm-h-banner");
        document.getElementById("adm-h-event-date").value = h.event_date || "";
        document.getElementById("adm-h-banner-image").value = h.banner_image || "";
        showHolidayBannerPreview(h.banner_image);
        adminHolidayExtraImagesCache = Array.isArray(h.banner_images) ? h.banner_images.slice() : [];
        document.getElementById("adm-h-banner-images").value = JSON.stringify(adminHolidayExtraImagesCache);
        renderAdminHolidayExtraImages();
        document.getElementById("adm-h-lang").value = h.lang || "";
        document.getElementById("adm-h-status").value = h.status || "upcoming";
    }

    function renderAdminHolidaysList() {
        const box = document.getElementById("adm-h-list");
        if (!adminHolidaysCache.length) {
            box.innerHTML = `<span class="inv-empty">${t("admin_holiday_empty")}</span>`;
            return;
        }
        box.innerHTML = adminHolidaysCache.map((h) => `
            <div class="admin-tlist-row">
                <span class="atl-info">${escapeHtml(h.title)}<span class="atl-meta">${t("tournament_status_" + (h.status === "active" ? "live" : h.status))} · ${h.lang ? h.lang.toUpperCase() : "🌐"}</span></span>
                <span style="display:flex; gap:6px;">
                    <button data-edit-h="${h.id}" style="background:rgba(255,209,102,.14); color:var(--dollar-gold);">${t("tournament_edit_btn")}</button>
                    <button data-del-h="${h.id}">${t("admin_action_delete")}</button>
                </span>
            </div>
        `).join("");

        box.querySelectorAll("[data-edit-h]").forEach((btn) => {
            btn.addEventListener("click", () => selectHolidayForEdit(parseInt(btn.dataset.editH, 10)));
        });
        box.querySelectorAll("[data-del-h]").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    await api("/treck-webapp/api/admin_holiday_delete", { id: btn.dataset.delH });
                    toast(t("admin_action_success"), "success");
                    if (adminSelectedHolidayId === parseInt(btn.dataset.delH, 10)) resetHolidayForm();
                    loadAdminHolidays();
                    holidayLoaded = true;
                    safe(() => loadHoliday(), "loadHoliday");
                } catch (e) {
                    toast(t("toast_generic_error"), "error");
                }
            });
        });
    }

    async function loadAdminHolidays() {
        try {
            const res = await api("/treck-webapp/api/admin_holidays_list");
            adminHolidaysCache = res.holidays || [];
            renderAdminHolidaysList();
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        }
    }

    let adminSelectedBirthdayAdId = null;
    let adminBirthdayAdExtraImagesCache = [];

    function resetBirthdayAdForm() {
        adminSelectedBirthdayAdId = null;
        document.getElementById("adm-bd-form-title").textContent = t("admin_birthday_new_title");
        setTargetUserSelected("adm-bd", null);
        document.getElementById("adm-bd-target-query").value = "";
        document.getElementById("adm-bd-target-results").style.display = "none";
        document.getElementById("adm-bd-title").value = "";
        document.getElementById("adm-bd-banner").value = "";
        autoGrowBannerTextarea("adm-bd-banner");
        document.getElementById("adm-bd-banner-image").value = "";
        document.getElementById("adm-bd-banner-preview").style.display = "none";
        document.getElementById("adm-bd-banner-images").value = "";
        adminBirthdayAdExtraImagesCache = [];
        renderAdminBirthdayAdExtraImages();
        document.getElementById("adm-bd-status").value = "active";
    }

    function renderAdminBirthdayAdExtraImages() {
        const box = document.getElementById("adm-bd-extra-preview-list");
        if (!adminBirthdayAdExtraImagesCache.length) { box.innerHTML = ""; return; }
        box.innerHTML = adminBirthdayAdExtraImagesCache.map((url, i) => `
            <div class="admin-tlist-row">
                <span class="atl-info"><img src="${url}" alt="" style="width:36px; height:36px; border-radius:6px; object-fit:cover; vertical-align:middle; margin-right:8px;">${tf("admin_image_n_suffix", { n: i + 1 })}</span>
                <button data-remove-bd-extra="${i}">${t("admin_action_delete")}</button>
            </div>
        `).join("");
        box.querySelectorAll("[data-remove-bd-extra]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const idx = parseInt(btn.dataset.removeBdExtra, 10);
                adminBirthdayAdExtraImagesCache.splice(idx, 1);
                document.getElementById("adm-bd-banner-images").value = JSON.stringify(adminBirthdayAdExtraImagesCache);
                renderAdminBirthdayAdExtraImages();
            });
        });
    }

    function renderAdminBirthdayAdsList() {
        const box = document.getElementById("adm-bd-list");
        if (!box) return;
        const items = adminTournamentsCache.filter((tr) => !!tr.target_user_id);
        if (!items.length) {
            box.innerHTML = `<span class="inv-empty">${t("admin_birthday_empty")}</span>`;
            return;
        }
        box.innerHTML = items.map((tr) => `
            <div class="admin-tlist-row">
                <span class="atl-info">🎯 ${escapeHtml(tr.title)}<span class="atl-meta">${t("tournament_status_" + (tr.status === "active" ? "live" : tr.status))} · ${escapeHtml(tr.target_full_name || tr.target_username || String(tr.target_user_id))}</span></span>
                <span style="display:flex; gap:6px;">
                    <button data-edit-bd="${tr.id}" style="background:rgba(255,209,102,.14); color:var(--dollar-gold);">${t("tournament_edit_btn")}</button>
                    <button data-del-bd="${tr.id}">${t("admin_action_delete")}</button>
                </span>
            </div>
        `).join("");

        box.querySelectorAll("[data-edit-bd]").forEach((btn) => {
            btn.addEventListener("click", () => selectBirthdayAdForEdit(parseInt(btn.dataset.editBd, 10)));
        });
        box.querySelectorAll("[data-del-bd]").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    await api("/treck-webapp/api/admin_tournament_delete", { entity: "tournament", id: btn.dataset.delBd });
                    toast(t("admin_action_success"), "success");
                    if (adminSelectedBirthdayAdId === parseInt(btn.dataset.delBd, 10)) resetBirthdayAdForm();
                    loadAdminTournament();
                } catch (e) {
                    toast(t("toast_generic_error"), "error");
                }
            });
        });
    }

    function selectBirthdayAdForEdit(id) {
        const tr = adminTournamentsCache.find((x) => x.id === id);
        if (!tr) return;
        adminSelectedBirthdayAdId = id;
        document.getElementById("adm-bd-form-title").textContent = tr.title;
        setTargetUserSelected("adm-bd", tr.target_user_id, tr.target_full_name, tr.target_username);
        document.getElementById("adm-bd-title").value = tr.title || "";
        document.getElementById("adm-bd-banner").value = tr.banner_text || "";
        autoGrowBannerTextarea("adm-bd-banner");
        document.getElementById("adm-bd-banner-image").value = tr.banner_image || "";
        const bdImg = document.getElementById("adm-bd-banner-preview");
        if (tr.banner_image) { bdImg.src = tr.banner_image; bdImg.style.display = ""; } else { bdImg.style.display = "none"; }
        adminBirthdayAdExtraImagesCache = Array.isArray(tr.banner_images) ? tr.banner_images.slice() : [];
        document.getElementById("adm-bd-banner-images").value = JSON.stringify(adminBirthdayAdExtraImagesCache);
        renderAdminBirthdayAdExtraImages();
        document.getElementById("adm-bd-status").value = tr.status === "finished" ? "finished" : "active";
    }

    function autoGrowBannerTextarea(textareaId) {
        const el = document.getElementById(textareaId || "adm-t-banner");
        if (!el) return;
        el.style.height = "auto";
        el.style.height = Math.max(el.scrollHeight, 140) + "px";
    }

    function resetTournamentForm() {
        adminSelectedTournamentId = null;
        document.getElementById("adm-t-form-title").textContent = t("tournament_new_btn");
        document.getElementById("adm-t-title").value = "";
        document.getElementById("adm-t-banner").value = "";
        autoGrowBannerTextarea();
        document.getElementById("adm-t-event-date").value = "";
        document.getElementById("adm-t-contact-username").value = "";
        document.getElementById("adm-t-contact-btn-text").value = "";
        document.getElementById("adm-t-contact-preview").style.display = "none";
        document.getElementById("adm-t-banner-image").value = "";
        document.getElementById("adm-t-banner-preview").style.display = "none";
        document.getElementById("adm-t-banner-images").value = "";
        adminExtraImagesCache = [];
        renderAdminExtraImages();
        document.getElementById("adm-t-lang").value = "";
        document.getElementById("adm-t-status").value = "upcoming";
        document.getElementById("adm-t-winner-row").style.display = "none";
        document.getElementById("adm-t-winner-name").value = "";
        document.getElementById("adm-t-winner-team").value = "";
        document.getElementById("adm-t-winner-uid").value = "";
    }

    function setTargetUserSelected(prefix, userId, fullName, username) {
        document.getElementById(`${prefix}-target-user-id`).value = userId || "";
        const box = document.getElementById(`${prefix}-target-selected`);
        if (!userId) { box.style.display = "none"; return; }
        const name = fullName || username || String(userId);
        const initial = name.trim().charAt(0).toUpperCase() || "?";
        box.innerHTML = `
            <div class="auc-head">
                <div class="auc-avatar"><img src="/treck-webapp/avatar_chat/${userId}" alt="" onerror="var p=this.parentElement; this.remove(); if(p) p.textContent='${escapeHtml(initial)}';"></div>
                <div>
                    <div class="auc-name">${escapeHtml(name)}</div>
                    <div class="auc-meta">${username ? "@" + escapeHtml(username) + " · " : ""}ID: ${userId}</div>
                </div>
                <button class="sub-cta" type="button" id="${prefix}-target-clear-btn" style="margin-left:auto;">✕</button>
            </div>
        `;
        box.style.display = "";
        document.getElementById(`${prefix}-target-clear-btn`).addEventListener("click", () => setTargetUserSelected(prefix, null));
    }

    async function searchTargetUser(prefix) {
        const q = document.getElementById(`${prefix}-target-query`).value.trim();
        const box = document.getElementById(`${prefix}-target-results`);
        if (!q) { box.style.display = "none"; return; }
        try {
            const res = await api("/treck-webapp/api/admin_search_users_list", { query: q });
            const users = res.users || [];
            if (!users.length) {
                box.innerHTML = `<span class="inv-empty">Topilmadi</span>`;
                box.style.display = "";
                return;
            }
            box.innerHTML = users.map((u) => `
                <div class="admin-tlist-row" data-target-uid="${u.user_id}" style="cursor:pointer;">
                    <span class="atl-info">${escapeHtml(u.full_name || u.username || String(u.user_id))}<span class="atl-meta">${u.username ? "@" + escapeHtml(u.username) + " · " : ""}ID: ${u.user_id}</span></span>
                </div>
            `).join("");
            box.querySelectorAll("[data-target-uid]").forEach((row) => {
                row.addEventListener("click", () => {
                    const u = users.find((x) => x.user_id === parseInt(row.dataset.targetUid, 10));
                    if (!u) return;
                    setTargetUserSelected(prefix, u.user_id, u.full_name, u.username);
                    box.style.display = "none";
                    document.getElementById(`${prefix}-target-query`).value = "";
                });
            });
            box.style.display = "";
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        }
    }

    async function refreshTournamentContactPreview(query, prefix) {
        const box = document.getElementById(`${prefix}-contact-preview`);
        if (!box) return;
        const q = (query || "").trim().replace(/^@/, "");
        if (!q) { box.style.display = "none"; return; }
        try {
            const res = await api("/treck-webapp/api/admin_resolve_contact", { username: q });
            if (!res.found) {
                box.innerHTML = `<span class="inv-empty">❌ @${escapeHtml(q)} ${t("admin_contact_not_found")}</span>`;
                box.style.display = "";
                return;
            }
            const name = res.title || q;
            const initial = name.trim().charAt(0).toUpperCase() || "?";
            box.innerHTML = `
                <div class="auc-head">
                    <div class="auc-avatar"><img src="/treck-webapp/avatar_chat/${res.id}" alt="" onerror="var p=this.parentElement; this.remove(); if(p) p.textContent='${escapeHtml(initial)}';"></div>
                    <div>
                        <div class="auc-name">${escapeHtml(name)}</div>
                        <div class="auc-meta">@${escapeHtml(q)} · ID: ${res.id}</div>
                    </div>
                </div>
            `;
            box.style.display = "";
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">🔗 https://t.me/${escapeHtml(q)} (${t("admin_contact_group_hint")})</span>`;
            box.style.display = "";
        }
    }

    let contactPreviewTimer = null;
    function setupTournamentContactPreview() {
        document.getElementById("adm-t-contact-username").addEventListener("input", (e) => {
            clearTimeout(contactPreviewTimer);
            contactPreviewTimer = setTimeout(() => refreshTournamentContactPreview(e.target.value, "adm-t"), 400);
        });
        const tmInput = document.getElementById("tm-t-contact-username");
        if (tmInput) {
            tmInput.addEventListener("input", (e) => {
                clearTimeout(contactPreviewTimer);
                contactPreviewTimer = setTimeout(() => refreshTournamentContactPreview(e.target.value, "tm-t"), 400);
            });
        }
        const trInput = document.getElementById("adm-tr-contact-username");
        if (trInput) {
            trInput.addEventListener("input", (e) => {
                clearTimeout(contactPreviewTimer);
                contactPreviewTimer = setTimeout(() => refreshTournamentContactPreview(e.target.value, "adm-tr"), 400);
            });
        }
    }

    function renderAdminTournamentsList() {
        const box = document.getElementById("adm-t-list");
        const items = adminTournamentsCache.filter((tr) => !tr.target_user_id && tr.kind !== "tournament");
        if (!items.length) {
            box.innerHTML = `<span class="inv-empty">${t("tournament_empty")}</span>`;
            return;
        }
        box.innerHTML = items.map((tr) => `
            <div class="admin-tlist-row">
                <span class="atl-info">${escapeHtml(tr.title)}<span class="atl-meta">${t("tournament_status_" + (tr.status === "active" ? "live" : tr.status))} · ${tr.lang ? tr.lang.toUpperCase() : "🌐"}</span></span>
                <span style="display:flex; gap:6px;">
                    <button data-edit-tr="${tr.id}" style="background:rgba(255,209,102,.14); color:var(--dollar-gold);">${t("tournament_edit_btn")}</button>
                    <button data-del-tr="${tr.id}">${t("admin_action_delete")}</button>
                </span>
            </div>
        `).join("");

        box.querySelectorAll("[data-edit-tr]").forEach((btn) => {
            btn.addEventListener("click", () => selectTournamentForEdit(parseInt(btn.dataset.editTr, 10)));
        });
        box.querySelectorAll("[data-del-tr]").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    await api("/treck-webapp/api/admin_tournament_delete", { entity: "tournament", id: btn.dataset.delTr });
                    toast(t("admin_action_success"), "success");
                    if (adminSelectedTournamentId === parseInt(btn.dataset.delTr, 10)) resetTournamentForm();
                    loadAdminTournament();
                    tournamentLoaded = true;
                    safe(() => loadTournament(), "loadTournament");
                } catch (e) {
                    toast(t("toast_generic_error"), "error");
                }
            });
        });
    }

    let adminSelectedTurnirId = null;
    let adminTurnirExtraImagesCache = [];

    function resetTurnirForm() {
        adminSelectedTurnirId = null;
        document.getElementById("adm-tr-form-title").textContent = t("admin_tournament_new_title");
        document.getElementById("adm-tr-title").value = "";
        document.getElementById("adm-tr-banner").value = "";
        autoGrowBannerTextarea("adm-tr-banner");
        document.getElementById("adm-tr-event-date").value = "";
        document.getElementById("adm-tr-contact-username").value = "";
        document.getElementById("adm-tr-contact-btn-text").value = "";
        document.getElementById("adm-tr-contact-preview").style.display = "none";
        document.getElementById("adm-tr-banner-image").value = "";
        document.getElementById("adm-tr-banner-preview").style.display = "none";
        document.getElementById("adm-tr-banner-images").value = "";
        adminTurnirExtraImagesCache = [];
        renderAdminTurnirExtraImages();
        document.getElementById("adm-tr-lang").value = "";
        document.getElementById("adm-tr-status").value = "upcoming";
        document.getElementById("adm-tr-winner-row").style.display = "none";
        document.getElementById("adm-tr-winner-name").value = "";
        document.getElementById("adm-tr-winner-team").value = "";
        document.getElementById("adm-tr-winner-uid").value = "";
    }

    function renderAdminTurnirExtraImages() {
        const box = document.getElementById("adm-tr-extra-preview-list");
        if (!adminTurnirExtraImagesCache.length) { box.innerHTML = ""; return; }
        box.innerHTML = adminTurnirExtraImagesCache.map((url, i) => `
            <div class="admin-tlist-row">
                <span class="atl-info"><img src="${url}" alt="" style="width:36px; height:36px; border-radius:6px; object-fit:cover; vertical-align:middle; margin-right:8px;">${tf("admin_image_n_suffix", { n: i + 1 })}</span>
                <button data-remove-tr-extra="${i}">${t("admin_action_delete")}</button>
            </div>
        `).join("");
        box.querySelectorAll("[data-remove-tr-extra]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const idx = parseInt(btn.dataset.removeTrExtra, 10);
                adminTurnirExtraImagesCache.splice(idx, 1);
                document.getElementById("adm-tr-banner-images").value = JSON.stringify(adminTurnirExtraImagesCache);
                renderAdminTurnirExtraImages();
            });
        });
    }

    function renderAdminTurnirList() {
        const box = document.getElementById("adm-tr-list");
        const items = adminTournamentsCache.filter((tr) => !tr.target_user_id && tr.kind === "tournament");
        if (!items.length) {
            box.innerHTML = `<span class="inv-empty">${t("tournament_empty")}</span>`;
            return;
        }
        box.innerHTML = items.map((tr) => `
            <div class="admin-tlist-row">
                <span class="atl-info">${escapeHtml(tr.title)}<span class="atl-meta">${t("tournament_status_" + (tr.status === "active" ? "live" : tr.status))} · ${tr.lang ? tr.lang.toUpperCase() : "🌐"}</span></span>
                <span style="display:flex; gap:6px;">
                    <button data-edit-turnir="${tr.id}" style="background:rgba(255,209,102,.14); color:var(--dollar-gold);">${t("tournament_edit_btn")}</button>
                    <button data-del-turnir="${tr.id}">${t("admin_action_delete")}</button>
                </span>
            </div>
        `).join("");

        box.querySelectorAll("[data-edit-turnir]").forEach((btn) => {
            btn.addEventListener("click", () => selectTurnirForEdit(parseInt(btn.dataset.editTurnir, 10)));
        });
        box.querySelectorAll("[data-del-turnir]").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    await api("/treck-webapp/api/admin_tournament_delete", { entity: "tournament", id: btn.dataset.delTurnir });
                    toast(t("admin_action_success"), "success");
                    if (adminSelectedTurnirId === parseInt(btn.dataset.delTurnir, 10)) resetTurnirForm();
                    loadAdminTournament();
                    tournamentLoaded = true;
                    safe(() => loadTournament(), "loadTournament");
                } catch (e) {
                    toast(t("toast_generic_error"), "error");
                }
            });
        });
    }

    function selectTurnirForEdit(id) {
        const tr = adminTournamentsCache.find((x) => x.id === id);
        if (!tr) return;
        adminSelectedTurnirId = id;
        document.getElementById("adm-tr-form-title").textContent = tr.title;
        document.getElementById("adm-tr-title").value = tr.title || "";
        document.getElementById("adm-tr-banner").value = tr.banner_text || "";
        autoGrowBannerTextarea("adm-tr-banner");
        document.getElementById("adm-tr-event-date").value = tr.event_date || "";
        document.getElementById("adm-tr-contact-username").value = tr.contact_username || "";
        document.getElementById("adm-tr-contact-btn-text").value = tr.contact_button_text || "";
        refreshTournamentContactPreview(tr.contact_username, "adm-tr");
        document.getElementById("adm-tr-banner-image").value = tr.banner_image || "";
        const trPrevImg = document.getElementById("adm-tr-banner-preview");
        if (tr.banner_image) { trPrevImg.src = tr.banner_image; trPrevImg.style.display = ""; } else { trPrevImg.style.display = "none"; }
        adminTurnirExtraImagesCache = Array.isArray(tr.banner_images) ? tr.banner_images.slice() : [];
        document.getElementById("adm-tr-banner-images").value = JSON.stringify(adminTurnirExtraImagesCache);
        renderAdminTurnirExtraImages();
        document.getElementById("adm-tr-lang").value = tr.lang || "";
        document.getElementById("adm-tr-status").value = tr.status || "upcoming";
        document.getElementById("adm-tr-winner-row").style.display = tr.status === "finished" ? "" : "none";
        document.getElementById("adm-tr-winner-name").value = tr.winner_name || "";
        document.getElementById("adm-tr-winner-team").value = tr.winner_team || "";
        document.getElementById("adm-tr-winner-uid").value = tr.winner_user_id || "";
    }

    async function selectTournamentForEdit(id) {
        const tr = adminTournamentsCache.find((x) => x.id === id);
        if (!tr) return;
        adminSelectedTournamentId = id;
        document.getElementById("adm-t-form-title").textContent = tr.title;
        document.getElementById("adm-t-title").value = tr.title || "";
        document.getElementById("adm-t-banner").value = tr.banner_text || "";
        autoGrowBannerTextarea();
        document.getElementById("adm-t-event-date").value = tr.event_date || "";
        document.getElementById("adm-t-contact-username").value = tr.contact_username || "";
        document.getElementById("adm-t-contact-btn-text").value = tr.contact_button_text || "";
        refreshTournamentContactPreview(tr.contact_username, "adm-t");
        document.getElementById("adm-t-banner-image").value = tr.banner_image || "";
        showBannerPreview(tr.banner_image);
        adminExtraImagesCache = Array.isArray(tr.banner_images) ? tr.banner_images.slice() : [];
        document.getElementById("adm-t-banner-images").value = JSON.stringify(adminExtraImagesCache);
        renderAdminExtraImages();
        document.getElementById("adm-t-lang").value = tr.lang || "";
        document.getElementById("adm-t-status").value = tr.status || "upcoming";
        document.getElementById("adm-t-winner-row").style.display = tr.status === "finished" ? "" : "none";
        document.getElementById("adm-t-winner-name").value = tr.winner_name || "";
        document.getElementById("adm-t-winner-team").value = tr.winner_team || "";
        document.getElementById("adm-t-winner-uid").value = tr.winner_user_id || "";
    }

    async function loadAdminTournament() {
        try {
            const res = await api("/treck-webapp/api/admin_tournaments_list");
            adminTournamentsCache = res.tournaments || [];
            renderAdminTournamentsList();
            renderAdminTurnirList();
            renderAdminBirthdayAdsList();
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        }
        loadTMManagersList();
    }

    async function loadTMManagersList() {
        const box = document.getElementById("adm-tm-managers-list");
        if (!box) return;
        try {
            const res = await api("/treck-webapp/api/admin_tournament_managers_list");
            const managers = res.managers || [];
            if (!managers.length) {
                box.innerHTML = `<span class="inv-empty">${t("admin_tm_none_assigned")}</span>`;
                return;
            }
            box.innerHTML = managers.map((m) => `
                <div class="admin-tlist-row">
                    <span class="atl-info">${escapeHtml(m.full_name || t("label_gamer"))}${m.username ? " · @" + escapeHtml(m.username) : ""} · ID: ${m.user_id} · <b>${m.lang.toUpperCase()}</b></span>
                    <button class="sub-cta danger" data-tm-revoke-uid="${m.user_id}" style="width:auto; padding:4px 12px; font-size:12px;">${t("admin_tm_revoke_btn")}</button>
                </div>
            `).join("");
            box.querySelectorAll("[data-tm-revoke-uid]").forEach((btn) => {
                btn.addEventListener("click", async () => {
                    try {
                        await api("/treck-webapp/api/admin_revoke_tournament_manager", { user_id: btn.dataset.tmRevokeUid });
                        toast(t("admin_action_success"), "success");
                        loadTMManagersList();
                    } catch (e) {
                        toast(t("toast_generic_error"), "error");
                    }
                });
            });
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    function renderAdminGroupsList(groups) {
        const box = document.getElementById("admin-groups-container");
        if (!groups.length) {
            box.innerHTML = `<span class="inv-empty">${t("admin_groups_empty")}</span>`;
            return;
        }
        box.innerHTML = groups.map((g) => `
            <div class="admin-group-card-wrap">
                <div class="admin-group-card"${g.invite_link ? ` data-link="${escapeHtml(g.invite_link)}"` : ""} data-chat="${g.chat_id}">
                    <div class="agc-avatar"><img src="/treck-webapp/avatar_chat/${g.chat_id}" alt="" onerror="this.remove();"></div>
                    <div class="agc-info">
                        <div class="agc-title">${escapeHtml(g.title)}</div>
                        <div class="agc-meta">👥 ${fmt(g.member_count)} · ${g.games_count} ${t("admin_group_games")}</div>
                    </div>
                    <button type="button" class="agc-premium-btn${g.is_premium ? " is-premium" : ""}" data-chat="${g.chat_id}"><i class="fa-solid fa-star"></i></button>
                    ${g.invite_link ? `<i class="fa-solid fa-arrow-up-right-from-square agc-link-icon" data-link="${escapeHtml(g.invite_link)}"></i>` : ""}
                    <span class="agc-dot${g.active ? " active" : ""}"></span>
                </div>
                <div class="admin-group-premium-panel" id="agc-premium-${g.chat_id}" style="display:none;"></div>
            </div>
        `).join("");
        box.querySelectorAll(".agc-link-icon").forEach((icon) => {
            icon.addEventListener("click", (e) => {
                e.stopPropagation();
                const link = icon.dataset.link;
                if (tg && tg.openTelegramLink) tg.openTelegramLink(link);
                else window.open(link, "_blank");
            });
        });
        box.querySelectorAll(".agc-premium-btn").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                toggleAdminGroupPremium(btn.dataset.chat);
            });
        });
    }

    async function toggleAdminGroupPremium(chatId) {
        const panel = document.getElementById("agc-premium-" + chatId);
        if (!panel) return;
        if (panel.style.display !== "none") {
            panel.style.display = "none";
            return;
        }
        panel.style.display = "";
        panel.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/group_premium_status", { chat_id: Number(chatId) });
            renderAdminGroupPremiumPanel(chatId, res);
        } catch (e) {
            panel.innerHTML = `<div class="hist-empty">${t("toast_load_error")}</div>`;
        }
    }

    function renderAdminGroupPremiumPanel(chatId, res) {
        const panel = document.getElementById("agc-premium-" + chatId);
        if (!panel) return;
        const statusLine = res.is_premium
            ? `<div class="premium-status on">⭐ ${t("webapp_premium_active")} (${tf("webapp_premium_days_left", { days: res.days_left })})</div>`
            : `<div class="premium-status off">${t("webapp_premium_inactive")}</div>`;
        panel.innerHTML = `
            ${statusLine}
            <div class="premium-balance-row">💎 ${t("webapp_premium_balance")}: <b>${res.balance}</b></div>
            <div class="premium-buy-row">
                <button type="button" class="sub-cta" data-period="week">${tf("webapp_premium_buy_week", { price: res.prices.week })}</button>
                <button type="button" class="sub-cta" data-period="month">${tf("webapp_premium_buy_month", { price: res.prices.month })}</button>
                <button type="button" class="sub-cta sub-cta-danger" id="agc-reset-balance-${chatId}">${t("webapp_premium_reset_balance")}</button>
            </div>
        `;
        panel.querySelectorAll("button[data-period]").forEach((btn) => {
            btn.addEventListener("click", async () => {
                if (btn.disabled) return;
                btn.disabled = true;
                const oldText = btn.textContent;
                btn.textContent = "...";
                try {
                    const buyRes = await api("/treck-webapp/api/buy_group_premium", { chat_id: Number(chatId), period: btn.dataset.period });
                    toast(t("toast_premium_bought"), "success");
                    if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
                    const status = await api("/treck-webapp/api/group_premium_status", { chat_id: Number(chatId) });
                    renderAdminGroupPremiumPanel(chatId, status);
                } catch (e) {
                    const msg = e.message === "not_enough_balance" ? t("toast_premium_not_enough") : t("toast_generic_error");
                    toast(msg, "error");
                    btn.disabled = false;
                    btn.textContent = oldText;
                }
            });
        });
        const resetBtn = document.getElementById(`agc-reset-balance-${chatId}`);
        if (resetBtn) {
            resetBtn.addEventListener("click", async () => {
                if (resetBtn.disabled) return;
                const confirmMsg = t("webapp_premium_reset_confirm");
                const proceed = (tg && tg.showConfirm)
                    ? await new Promise((resolve) => tg.showConfirm(confirmMsg, resolve))
                    : window.confirm(confirmMsg);
                if (!proceed) return;
                resetBtn.disabled = true;
                try {
                    const resetRes = await api("/treck-webapp/api/admin_reset_group_balance", { chat_id: Number(chatId) });
                    toast(t("toast_balance_reset"), "success");
                    const status = await api("/treck-webapp/api/group_premium_status", { chat_id: Number(chatId) });
                    renderAdminGroupPremiumPanel(chatId, status);
                } catch (e) {
                    toast(t("toast_generic_error"), "error");
                    resetBtn.disabled = false;
                }
            });
        }
    }

    const ADMIN_GIVE_FIELD_LABELS = {
        get dollar() { return ["💵", t("admin_give_field_dollar")]; },
        get diamond() { return ["💎", t("admin_give_field_diamond")]; },
        get vip_days() { return ["👑", t("admin_give_field_vip_days")]; },
        get vip_revoke() { return ["❌", t("admin_give_field_vip_revoke")]; },
        get role() { return ["🎭", t("admin_give_field_role")]; },
        get geroy_level() { return ["🥷", t("admin_give_field_geroy_level")]; },
        get tournament_manager() { return ["🏆", t("admin_give_field_tm")]; },
        get tournament_manager_revoke() { return ["❌", t("admin_give_field_tm_revoke")]; },
    };
    function adminGiveFieldLabel(field) {
        if (ADMIN_GIVE_FIELD_LABELS[field]) return ADMIN_GIVE_FIELD_LABELS[field];
        const def = ADMIN_ITEM_DEFS.find((d) => d.field === field);
        return def ? [def.icon, def.label] : ["📦", field];
    }

    async function loadAdminBirthdays() {
        const box = document.getElementById("admin-birthdays-list");
        if (!box) return;
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin_todays_birthdays");
            const list = res.birthdays || [];
            if (!list.length) {
                box.innerHTML = `<span class="inv-empty">${t("admin_no_birthdays_today")}</span>`;
                return;
            }
            box.innerHTML = list.map((b) => `
                <div class="admin-tlist-row">
                    <span class="atl-info">🎂 ${escapeHtml(b.full_name || t("label_gamer"))}${b.username ? " · @" + escapeHtml(b.username) : ""} · ID: ${b.user_id}</span>
                    <span style="display:flex; gap:6px; align-items:center; flex-shrink:0;">
                        ${b.already_greeted ? "" : `<input type="text" inputmode="numeric" placeholder="💎0" data-gift-uid="${b.user_id}" style="width:52px; padding:5px 6px; border-radius:8px; background:var(--bg-1); border:1px solid var(--border); color:var(--text-0); font-size:12px;">`}
                        <button data-greet-uid="${b.user_id}" ${b.already_greeted ? "disabled" : ""}>${b.already_greeted ? t("admin_birthday_greeted") : t("admin_birthday_greet_btn")}</button>
                    </span>
                </div>
            `).join("");
            box.querySelectorAll("[data-greet-uid]").forEach((btn) => {
                btn.addEventListener("click", async () => {
                    const giftInput = box.querySelector(`[data-gift-uid="${btn.dataset.greetUid}"]`);
                    const diamondGift = giftInput ? (parseInt(giftInput.value, 10) || 0) : 0;
                    try {
                        await api("/treck-webapp/api/admin_greet_birthday", { user_id: btn.dataset.greetUid, diamond_gift: diamondGift });
                        toast(t("admin_action_success"), "success");
                        loadAdminBirthdays();
                    } catch (e) {
                        toast(t("toast_generic_error"), "error");
                    }
                });
            });
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    async function loadAdminActivity() {
        const pBox = document.getElementById("admin-purchases-list");
        const cBox = document.getElementById("admin-daily-claims-list");
        const gBox = document.getElementById("admin-gives-list");
        pBox.innerHTML = '<div class="skeleton-list"></div>';
        cBox.innerHTML = '<div class="skeleton-list"></div>';
        gBox.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin_activity");
            const purchases = res.purchases || [];
            pBox.innerHTML = purchases.length ? purchases.map((p) => {
                const name = p.full_name || t("label_gamer");
                const initial = name.trim().charAt(0).toUpperCase() || "?";
                const isDollar = p.kind === "dollar";
                const icon = isDollar ? "💵" : "💎";
                return `
                    <div class="admin-activity-card kind-${p.kind}">
                        <div class="admin-activity-avatar"><img src="/treck-webapp/avatar/${p.user_id}" alt="" onerror="var e=this.parentElement; e.innerHTML=''; e.textContent='${escapeHtml(initial)}';"></div>
                        <div class="admin-activity-info">
                            <div class="admin-activity-name">${escapeHtml(name)}</div>
                            <div class="admin-activity-meta">${p.username ? "@" + escapeHtml(p.username) + " · " : ""}ID: ${p.user_id}<br>🕐 ${escapeHtml(p.date)} · ${p.source === "webapp" ? "📱 WebApp" : "🤖 Bot"}</div>
                        </div>
                        <div class="admin-activity-badges">
                            <span class="admin-activity-pill ${isDollar ? "dollar" : "diamond"}">${icon} ${fmt(p.amount)}</span>
                            <span class="admin-activity-pill stars">⭐ ${fmt(p.stars)}</span>
                        </div>
                    </div>
                `;
            }).join("") : `<span class="inv-empty">Hali xarid yo'q</span>`;

            const claims = res.daily_claims || [];
            cBox.innerHTML = claims.length ? claims.map((c) => {
                const name = c.full_name || t("label_gamer");
                const initial = name.trim().charAt(0).toUpperCase() || "?";
                return `
                    <div class="admin-activity-card">
                        <div class="admin-activity-avatar"><img src="/treck-webapp/avatar/${c.user_id}" alt="" onerror="var e=this.parentElement; e.innerHTML=''; e.textContent='${escapeHtml(initial)}';"></div>
                        <div class="admin-activity-info">
                            <div class="admin-activity-name">${escapeHtml(name)}</div>
                            <div class="admin-activity-meta">${c.username ? "@" + escapeHtml(c.username) + " · " : ""}ID: ${c.user_id}</div>
                        </div>
                        <div class="admin-activity-badges">
                            <span class="admin-activity-pill streak">🔥 ${tf("admin_streak_days_suffix", { n: fmt(c.streak) })}</span>
                        </div>
                    </div>
                `;
            }).join("") : `<span class="inv-empty">Bugun hali hech kim olmagan</span>`;

            const gives = res.admin_gives || [];
            gBox.innerHTML = gives.length ? gives.map((g) => {
                const [icon, label] = adminGiveFieldLabel(g.field);
                const amountText = g.amount ? `${g.amount > 0 ? "+" : ""}${fmt(g.amount)}` : "";
                return `
                    <div class="admin-activity-card">
                        <div class="admin-activity-avatar"><img src="/treck-webapp/avatar/${g.admin_user_id}" alt="" onerror="var e=this.parentElement; e.innerHTML=''; e.textContent='👮';"></div>
                        <div class="admin-activity-info">
                            <div class="admin-activity-name">${escapeHtml(g.admin_name)} → ${escapeHtml(g.target_name)}</div>
                            <div class="admin-activity-meta">🕐 ${escapeHtml(g.date)} · ${g.source === "webapp" ? "📱 WebApp" : "🤖 Bot"}${g.extra ? " · " + escapeHtml(g.extra) : ""}</div>
                        </div>
                        <div class="admin-activity-badges">
                            <span class="admin-activity-pill diamond">${icon} ${amountText || label}</span>
                        </div>
                    </div>
                `;
            }).join("") : `<span class="inv-empty">Hali admin harakati yo'q</span>`;
        } catch (e) {
            pBox.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
            cBox.innerHTML = "";
            gBox.innerHTML = "";
        }
    }

    /* ---------------- admin: support chat ---------------- */
    let adminSupportThreadTimer = null;
    let adminSupportOpenCustomerId = null;
    let adminSupportThreadLastId = 0;
    let adminSupportListTimer = null;

    function stopAdminSupportThreadPolling() {
        if (adminSupportThreadTimer) clearInterval(adminSupportThreadTimer);
        adminSupportThreadTimer = null;
        adminSupportOpenCustomerId = null;
        if (adminSupportListTimer) clearInterval(adminSupportListTimer);
        adminSupportListTimer = null;
    }

    async function uploadSupportImage(file) {
        const fd = new FormData();
        fd.append("initData", initData);
        fd.append("file", file);
        const res = await fetch("/treck-webapp/api/support_upload_image", { method: "POST", body: fd });
        const data = await res.json();
        if (!data.ok) throw new Error(data.error || "upload_failed");
        return data.url;
    }

    async function refreshAdminSupportBadge() {
        const badge = document.getElementById("admin-support-badge");
        if (!badge) return;
        try {
            const res = await api("/treck-webapp/api/admin_support_list");
            const unread = (res.conversations || []).filter((c) => c.unread).length;
            if (unread > 0) {
                badge.textContent = unread > 99 ? "99+" : String(unread);
                badge.style.display = "";
            } else {
                badge.style.display = "none";
            }
        } catch (e) { /* jim */ }
    }

    async function showAdminSupportList() {
        stopAdminSupportThreadPolling();
        document.getElementById("admin-support-thread-panel").style.display = "none";
        document.getElementById("admin-support-list-panel").style.display = "";
        const box = document.getElementById("admin-support-list");
        box.innerHTML = '<div class="skeleton-list"></div>';
        const load = async () => {
            try {
                const res = await api("/treck-webapp/api/admin_support_list");
                const convos = res.conversations || [];
                box.innerHTML = convos.length ? convos.map((c) => {
                    const name = c.full_name || t("label_gamer");
                    return `
                        <div class="admin-support-convo${c.unread ? " unread" : ""}" data-cid="${c.customer_user_id}">
                            <div class="auc-avatar" style="width:40px;height:40px;flex-shrink:0;">
                                <img src="/treck-webapp/avatar/${c.customer_user_id}" alt="" onerror="this.remove();">
                            </div>
                            <div class="admin-support-convo-info">
                                <div class="admin-support-convo-name">${escapeHtml(name)}${c.username ? " · @" + escapeHtml(c.username) : ""}${c.unread ? `<span class="admin-support-convo-new-tag">${t("admin_support_new_tag")}</span>` : ""}</div>
                                <div class="admin-support-convo-preview">${c.last_from_admin ? t("admin_support_you_prefix") : ""}${escapeHtml(c.last_text)}</div>
                            </div>
                            <div class="admin-support-convo-time">${escapeHtml((c.date || "").split(" ").pop())}</div>
                        </div>
                    `;
                }).join("") : `<span class="inv-empty">${t("admin_support_no_conversations")}</span>`;
                box.querySelectorAll(".admin-support-convo").forEach((el) => {
                    el.addEventListener("click", () => openAdminSupportThread(parseInt(el.dataset.cid, 10)));
                });
                refreshAdminSupportBadge();
            } catch (e) {
                box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
            }
        };
        await load();
        if (adminSupportListTimer) clearInterval(adminSupportListTimer);
        adminSupportListTimer = setInterval(() => {
            if (adminSupportOpenCustomerId) return;
            load();
        }, 5000);
    }

    function renderAdminSupportThread(messages, append) {
        const box = document.getElementById("admin-support-thread-messages");
        if (!append) box.innerHTML = "";
        messages.forEach((m) => {
            if (m.id <= adminSupportThreadLastId) return;
            adminSupportThreadLastId = Math.max(adminSupportThreadLastId, m.id);
            const el = document.createElement("div");
            el.className = "support-msg " + (m.is_from_admin ? "mine" : "theirs");
            const img = m.image_url ? `<img class="support-msg-img" src="${escapeHtml(m.image_url)}" alt="" onclick="window.open(this.src,'_blank')">` : "";
            const ticks = m.is_from_admin ? `<i class="fa-solid ${m.is_read ? "fa-check-double read" : "fa-check"} support-msg-ticks${m.is_read ? " read" : ""}"></i>` : "";
            el.innerHTML = `${img}${m.text ? escapeHtml(m.text) : ""}<span class="support-msg-time">${escapeHtml((m.date || "").split(" ").pop())}${ticks}</span>`;
            box.appendChild(el);
        });
        box.scrollTop = box.scrollHeight;
    }

    function renderAdminSupportCustomerCard(customer) {
        const card = document.getElementById("admin-support-customer-card");
        const messagesBox = document.getElementById("admin-support-thread-messages");
        if (!customer) { card.innerHTML = ""; return; }
        const name = customer.full_name || t("label_gamer");
        card.innerHTML = `
            <img class="admin-support-customer-avatar" src="/treck-webapp/avatar/${customer.user_id}" alt="" onerror="this.style.display='none';">
            <div class="admin-support-customer-info">
                <div class="admin-support-customer-name">${escapeHtml(name)}</div>
                <div class="admin-support-customer-meta">${customer.username ? "@" + escapeHtml(customer.username) + " · " : ""}ID: ${customer.user_id}</div>
            </div>
        `;
        if (messagesBox) {
            messagesBox.style.backgroundSize = "cover";
            messagesBox.style.backgroundPosition = "center";
            messagesBox.style.backgroundRepeat = "no-repeat";
            setChatWallpaper(messagesBox, tgUser && tgUser.id);
        }
    }

    async function openAdminSupportThread(customerId) {
        adminSupportOpenCustomerId = customerId;
        adminSupportThreadLastId = 0;
        document.getElementById("admin-support-list-panel").style.display = "none";
        document.getElementById("admin-support-thread-panel").style.display = "";
        const box = document.getElementById("admin-support-thread-messages");
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin_support_thread", { customer_user_id: customerId });
            adminSupportThreadLastId = 0;
            renderAdminSupportCustomerCard(res.customer);
            renderAdminSupportThread(res.messages || [], false);
            refreshSupportFabBadge();
            refreshAdminSupportBadge();
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
        if (adminSupportThreadTimer) clearInterval(adminSupportThreadTimer);
        adminSupportThreadTimer = setInterval(async () => {
            if (adminSupportOpenCustomerId !== customerId) return;
            try {
                const res = await api("/treck-webapp/api/admin_support_thread", { customer_user_id: customerId });
                renderAdminSupportThread((res.messages || []).filter((m) => m.id > adminSupportThreadLastId), true);
                refreshSupportFabBadge();
            } catch (e) { /* jim */ }
        }, 4000);
    }


    // ---- Support operatorlari (faqat bosh admin boshqaradi) ----
    async function loadOperators() {
        if (!isAdminUser) return;
        const panel = document.getElementById("admin-operators-panel");
        const box = document.getElementById("admin-operators-list");
        if (!panel || !box) return;
        panel.style.display = "";
        try {
            const res = await api("/treck-webapp/api/admin_operators_list", {});
            const ops = res.operators || [];
            if (!ops.length) {
                box.innerHTML = `<div class="admin-support-empty">${t("admin_operators_empty")}</div>`;
                return;
            }
            box.innerHTML = ops.map((o) => `
                <div class="admin-support-search-result" data-uid="${o.user_id}">
                    <div>
                        <div class="admin-support-search-result-name">${escapeHtml(o.full_name || String(o.user_id))}</div>
                        <div class="admin-support-search-result-sub">${o.username ? "@" + escapeHtml(o.username) + " · " : ""}ID: ${o.user_id}</div>
                    </div>
                    <button class="sub-cta admin-operator-remove" data-uid="${o.user_id}" type="button"><i class="fa-solid fa-xmark"></i></button>
                </div>
            `).join("");
            box.querySelectorAll(".admin-operator-remove").forEach((btn) => {
                btn.addEventListener("click", async (e) => {
                    e.stopPropagation();
                    if (!(await tgConfirm(t("admin_operators_remove_confirm")))) return;
                    try {
                        await api("/treck-webapp/api/admin_operator_remove", { user_id: parseInt(btn.dataset.uid, 10) });
                        toast(t("admin_action_success"), "success");
                        loadOperators();
                    } catch (err) {
                        toast(t("toast_generic_error"), "error");
                    }
                });
            });
        } catch (e) {
            box.innerHTML = `<div class="admin-support-empty">${t("toast_generic_error")}</div>`;
        }
    }

    function setupOperatorsPanel() {
        const input = document.getElementById("admin-operator-search-input");
        const btn = document.getElementById("admin-operator-search-btn");
        const resultsBox = document.getElementById("admin-operator-search-results");
        if (!input || !btn || !resultsBox) return;
        let debounce = null;

        const doSearch = async () => {
            const query = input.value.trim();
            if (!query) { resultsBox.style.display = "none"; return; }
            try {
                // Bosh admin qidiruvi — operatorlar bu endpointga kira olmaydi.
                const res = await api("/treck-webapp/api/admin_search_users_list", { query });
                const users = res.users || [];
                if (!users.length) {
                    resultsBox.innerHTML = `<div class="admin-support-empty">${t("admin_operators_not_found")}</div>`;
                } else {
                    resultsBox.innerHTML = users.map((u) => `
                        <div class="admin-support-search-result" data-uid="${u.user_id}">
                            <div>
                                <div class="admin-support-search-result-name">${escapeHtml(u.full_name || String(u.user_id))}</div>
                                <div class="admin-support-search-result-sub">${u.username ? "@" + escapeHtml(u.username) + " · " : ""}ID: ${u.user_id}</div>
                            </div>
                        </div>
                    `).join("");
                    resultsBox.querySelectorAll(".admin-support-search-result").forEach((el) => {
                        el.addEventListener("click", async () => {
                            resultsBox.style.display = "none";
                            input.value = "";
                            try {
                                await api("/treck-webapp/api/admin_operator_add", { user_id: parseInt(el.dataset.uid, 10) });
                                toast(t("admin_action_success"), "success");
                                loadOperators();
                            } catch (err) {
                                toast(t("toast_generic_error"), "error");
                            }
                        });
                    });
                }
                resultsBox.style.display = "";
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        };

        btn.addEventListener("click", doSearch);
        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); doSearch(); }
        });
        input.addEventListener("input", () => {
            if (debounce) clearTimeout(debounce);
            if (!input.value.trim()) { resultsBox.style.display = "none"; return; }
            debounce = setTimeout(doSearch, 350);
        });
        document.addEventListener("click", (e) => {
            if (!resultsBox.contains(e.target) && e.target !== input) resultsBox.style.display = "none";
        });
    }

    function setupAdminSupportChat() {
        document.getElementById("admin-support-back-btn").addEventListener("click", showAdminSupportList);
        const searchInput = document.getElementById("admin-support-search-input");
        const searchBtn = document.getElementById("admin-support-search-btn");
        const resultsBox = document.getElementById("admin-support-search-results");
        let searchDebounce = null;

        const renderSearchResults = (users) => {
            if (!users.length) {
                resultsBox.innerHTML = `<div class="admin-support-search-empty">${t("admin_support_search_empty")}</div>`;
            } else {
                resultsBox.innerHTML = users.map((u) => `
                    <div class="admin-support-search-result" data-uid="${u.user_id}">
                        <img src="/treck-webapp/avatar/${u.user_id}" alt="" onerror="this.remove();">
                        <div>
                            <div class="admin-support-search-result-name">${escapeHtml(u.full_name || t("label_gamer"))}</div>
                            <div class="admin-support-search-result-sub">${u.username ? "@" + escapeHtml(u.username) + " · " : ""}ID: ${u.user_id}</div>
                        </div>
                    </div>
                `).join("");
                resultsBox.querySelectorAll(".admin-support-search-result").forEach((el) => {
                    el.addEventListener("click", () => {
                        resultsBox.style.display = "none";
                        searchInput.value = "";
                        openAdminSupportThread(parseInt(el.dataset.uid, 10));
                    });
                });
            }
            resultsBox.style.display = "";
        };

        const doSearch = async () => {
            const query = searchInput.value.trim();
            if (!query) { resultsBox.style.display = "none"; return; }
            try {
                const res = await api("/treck-webapp/api/admin_support_search_users", { query });
                renderSearchResults(res.users || []);
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        };
        searchBtn.addEventListener("click", doSearch);
        searchInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); doSearch(); }
        });
        searchInput.addEventListener("input", () => {
            if (searchDebounce) clearTimeout(searchDebounce);
            const query = searchInput.value.trim();
            if (!query) { resultsBox.style.display = "none"; return; }
            searchDebounce = setTimeout(doSearch, 350);
        });
        document.addEventListener("click", (e) => {
            if (!resultsBox.contains(e.target) && e.target !== searchInput) resultsBox.style.display = "none";
        });
        document.getElementById("admin-support-delete-btn").addEventListener("click", async () => {
            if (!adminSupportOpenCustomerId) return;
            if (!(await tgConfirm(t("admin_support_delete_confirm")))) return;
            try {
                await api("/treck-webapp/api/admin_support_delete_conversation", { customer_user_id: adminSupportOpenCustomerId });
                toast(t("admin_action_success"), "success");
                showAdminSupportList();
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });
        const input = document.getElementById("admin-support-reply-input");
        const replyBtn = document.getElementById("admin-support-reply-btn");
        const photoBtn = document.getElementById("admin-support-photo-btn");
        const photoInput = document.getElementById("admin-support-photo-input");
        const send = async (imageUrl) => {
            const text = input.value.trim();
            if ((!text && !imageUrl) || !adminSupportOpenCustomerId) return;
            input.value = "";
            try {
                const res = await api("/treck-webapp/api/admin_support_reply", { customer_user_id: adminSupportOpenCustomerId, text, image_url: imageUrl || "" });
                renderAdminSupportThread([res.message], true);
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        };
        replyBtn.addEventListener("click", () => send());
        photoBtn.addEventListener("click", () => photoInput.click());
        photoInput.addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file || !adminSupportOpenCustomerId) return;
            photoBtn.classList.add("uploading");
            try {
                const url = await uploadSupportImage(file);
                await send(url);
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                photoBtn.classList.remove("uploading");
                e.target.value = "";
            }
        });
    }

    let adminGroupsPremiumOnly = false;
    let adminGroupsLangFilter = "";

    function applyAdminGroupsFilter() {
        const q = document.getElementById("admin-groups-search").value.trim().toLowerCase();
        let list = adminGroupsCache.filter((g) => g.title.toLowerCase().includes(q));
        if (adminGroupsPremiumOnly) list = list.filter((g) => g.balance > 0 || g.is_premium);
        if (adminGroupsLangFilter) list = list.filter((g) => g.lang === adminGroupsLangFilter);
        renderAdminGroupsList(list);
    }

    function setupAdminGroupsLangSelect() {
        const sel = document.getElementById("admin-groups-lang-select");
        if (sel.dataset.ready) return;
        sel.dataset.ready = "1";
        const allOpt = document.createElement("option");
        allOpt.value = "";
        allOpt.textContent = t("webapp_premium_all_langs", "🌐 Barcha tillar");
        sel.appendChild(allOpt);
        LANGUAGES.forEach((l) => {
            const opt = document.createElement("option");
            opt.value = l.code;
            opt.textContent = l.label;
            sel.appendChild(opt);
        });
        sel.addEventListener("change", () => {
            adminGroupsLangFilter = sel.value;
            applyAdminGroupsFilter();
        });
    }

    async function loadAdminGroups() {
        const box = document.getElementById("admin-groups-container");
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/admin_groups");
            adminGroupsCache = res.groups || [];
            renderAdminGroupsList(adminGroupsCache);
            setupAdminGroupsLangSelect();
            document.getElementById("admin-groups-search").addEventListener("input", applyAdminGroupsFilter);
            const allBtn = document.getElementById("admin-groups-filter-all");
            const premBtn = document.getElementById("admin-groups-filter-premium");
            allBtn.addEventListener("click", () => {
                adminGroupsPremiumOnly = false;
                allBtn.classList.add("active");
                premBtn.classList.remove("active");
                applyAdminGroupsFilter();
            });
            premBtn.addEventListener("click", () => {
                adminGroupsPremiumOnly = true;
                premBtn.classList.add("active");
                allBtn.classList.remove("active");
                applyAdminGroupsFilter();
            });
        } catch (e) {
            box.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
        }
    }

    function setupAdminPanel() {
        setupTournamentContactPreview();
        setupAdminSupportChat();
        setupOperatorsPanel();
        document.querySelectorAll(".admin-collapse-toggle").forEach((toggle) => {
            toggle.addEventListener("click", () => {
                toggle.closest(".admin-collapsible").classList.toggle("collapsed");
            });
        });
        document.querySelectorAll("#admin-tabs .seg").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("#admin-tabs .seg").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                const tabKey = btn.dataset.adminTab;
                document.querySelectorAll(".admin-tab-panel").forEach((p) => p.style.display = "none");
                document.getElementById("admin-tab-" + tabKey).style.display = "";
                if (tabKey === "groups" && !adminGroupsLoaded) {
                    adminGroupsLoaded = true;
                    loadAdminGroups();
                }
                if (tabKey === "tournament" && !adminTournamentLoaded) {
                    adminTournamentLoaded = true;
                    resetTournamentForm();
                    loadAdminTournament();
                }
                if (tabKey === "turnir" && !adminTurnirLoaded) {
                    adminTurnirLoaded = true;
                    resetTurnirForm();
                    if (!adminTournamentLoaded) { adminTournamentLoaded = true; loadAdminTournament(); }
                }
                if (tabKey === "holiday" && !adminHolidayLoaded) {
                    adminHolidayLoaded = true;
                    resetHolidayForm();
                    loadAdminHolidays();
                }
                if (tabKey === "birthday" && !adminBirthdayLoaded) {
                    adminBirthdayLoaded = true;
                    loadAdminBirthdays();
                    resetBirthdayAdForm();
                    if (!adminTournamentLoaded) { adminTournamentLoaded = true; loadAdminTournament(); }
                }
                if (tabKey === "activity") {
                    loadAdminActivity();
                }
                if (tabKey === "botlar" && !adminBotlarLoaded) {
                    adminBotlarLoaded = true;
                    loadAdminBotlar();
                }
            });
        });

        const adminSearchResultsBox = document.getElementById("admin-search-results");

        async function selectAdminSearchUser(userId) {
            adminSearchResultsBox.style.display = "none";
            try {
                const res = await api("/treck-webapp/api/admin_search_user", { query: String(userId) });
                renderAdminUserCard(res.user);
            } catch (e) {
                toast(t("admin_user_not_found"), "error");
                document.getElementById("admin-user-result").style.display = "none";
            }
        }

        async function doAdminSearch() {
            const query = document.getElementById("admin-search-input").value.trim();
            if (!query) return;
            adminSearchResultsBox.style.display = "none";
            try {
                const res = await api("/treck-webapp/api/admin_search_user", { query });
                await selectAdminSearchUser(res.user.user_id);
            } catch (e) {
                try {
                    const res2 = await api("/treck-webapp/api/admin_search_users_list", { query });
                    const users = res2.users || [];
                    if (users.length === 1) {
                        await selectAdminSearchUser(users[0].user_id);
                    } else if (users.length > 1) {
                        adminSearchResultsBox.innerHTML = users.map((u) => `
                            <div class="admin-support-search-result" data-uid="${u.user_id}">
                                <img src="/treck-webapp/avatar/${u.user_id}" alt="" onerror="this.remove();">
                                <div>
                                    <div class="admin-support-search-result-name">${escapeHtml(u.full_name || t("label_gamer"))}</div>
                                    <div class="admin-support-search-result-sub">${u.username ? "@" + escapeHtml(u.username) + " · " : ""}ID: ${u.user_id}</div>
                                </div>
                            </div>
                        `).join("");
                        adminSearchResultsBox.querySelectorAll(".admin-support-search-result").forEach((el) => {
                            el.addEventListener("click", () => selectAdminSearchUser(parseInt(el.dataset.uid, 10)));
                        });
                        adminSearchResultsBox.style.display = "";
                    } else {
                        toast(t("admin_user_not_found"), "error");
                        document.getElementById("admin-user-result").style.display = "none";
                    }
                } catch (e2) {
                    toast(t("admin_user_not_found"), "error");
                    document.getElementById("admin-user-result").style.display = "none";
                }
            }
        }
        document.getElementById("admin-search-btn").addEventListener("click", doAdminSearch);
        document.getElementById("admin-search-input").addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); doAdminSearch(); }
        });
        document.addEventListener("click", (e) => {
            if (!adminSearchResultsBox.contains(e.target) && e.target.id !== "admin-search-input") adminSearchResultsBox.style.display = "none";
        });

        async function refreshAdminUser() {
            const userId = document.getElementById("admin-user-result").dataset.userId;
            if (!userId) return;
            const res = await api("/treck-webapp/api/admin_search_user", { query: userId });
            renderAdminUserCard(res.user);
        }

        async function applyBalanceDelta(dollarDelta, diamondDelta) {
            const userId = document.getElementById("admin-user-result").dataset.userId;
            if (!userId) return;
            try {
                await api("/treck-webapp/api/admin_adjust_balance", { user_id: userId, dollar_delta: dollarDelta, diamond_delta: diamondDelta });
                toast(t("admin_action_success"), "success");
                await refreshAdminUser();
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        }

        document.getElementById("admin-dollar-add-btn").addEventListener("click", () => {
            const amt = parseInt(document.getElementById("admin-dollar-amount").value, 10);
            if (!amt) return;
            document.getElementById("admin-dollar-amount").value = "";
            applyBalanceDelta(amt, 0);
        });
        document.getElementById("admin-dollar-sub-btn").addEventListener("click", () => {
            const amt = parseInt(document.getElementById("admin-dollar-amount").value, 10);
            if (!amt) return;
            document.getElementById("admin-dollar-amount").value = "";
            applyBalanceDelta(-amt, 0);
        });
        document.getElementById("admin-diamond-add-btn").addEventListener("click", () => {
            const amt = parseInt(document.getElementById("admin-diamond-amount").value, 10);
            if (!amt) return;
            document.getElementById("admin-diamond-amount").value = "";
            applyBalanceDelta(0, amt);
        });
        document.getElementById("admin-diamond-sub-btn").addEventListener("click", () => {
            const amt = parseInt(document.getElementById("admin-diamond-amount").value, 10);
            if (!amt) return;
            document.getElementById("admin-diamond-amount").value = "";
            applyBalanceDelta(0, -amt);
        });
        document.getElementById("admin-geroy-level-add-btn").addEventListener("click", async () => {
            const amt = parseInt(document.getElementById("admin-geroy-level-amount").value, 10);
            if (!amt) return;
            document.getElementById("admin-geroy-level-amount").value = "";
            const userId = document.getElementById("admin-user-result").dataset.userId;
            if (!userId) return;
            try {
                await api("/treck-webapp/api/admin_adjust_balance", { user_id: userId, geroy_level_delta: amt });
                toast(t("admin_action_success"), "success");
                await refreshAdminUser();
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });
        document.getElementById("admin-geroy-level-sub-btn").addEventListener("click", async () => {
            const amt = parseInt(document.getElementById("admin-geroy-level-amount").value, 10);
            if (!amt) return;
            document.getElementById("admin-geroy-level-amount").value = "";
            const userId = document.getElementById("admin-user-result").dataset.userId;
            if (!userId) return;
            try {
                await api("/treck-webapp/api/admin_adjust_balance", { user_id: userId, geroy_level_delta: -amt });
                toast(t("admin_action_success"), "success");
                await refreshAdminUser();
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("admin-grant-vip-btn").addEventListener("click", async () => {
            const userId = document.getElementById("admin-user-result").dataset.userId;
            if (!userId) return;
            const days = parseInt(document.getElementById("admin-vip-days").value, 10);
            if (!days) return;
            try {
                await api("/treck-webapp/api/admin_grant_vip", { user_id: userId, days });
                toast(t("admin_action_success"), "success");
                document.getElementById("admin-vip-days").value = "";
                await refreshAdminUser();
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("admin-revoke-vip-btn").addEventListener("click", async () => {
            const userId = document.getElementById("admin-user-result").dataset.userId;
            if (!userId) return;
            try {
                await api("/treck-webapp/api/admin_revoke_vip", { user_id: userId });
                toast(t("admin_action_success"), "success");
                await refreshAdminUser();
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        let selectedRoleKey = null;
        const roleKeyInput = document.getElementById("admin-role-key");
        const roleSuggest = document.getElementById("admin-role-suggest");
        document.body.appendChild(roleSuggest);

        function positionRoleSuggest() {
            const rect = roleKeyInput.getBoundingClientRect();
            roleSuggest.style.left = rect.left + "px";
            roleSuggest.style.top = (rect.bottom + 4) + "px";
            roleSuggest.style.width = rect.width + "px";
        }

        roleKeyInput.addEventListener("input", () => {
            selectedRoleKey = null;
            const q = roleKeyInput.value.trim().toLowerCase();
            const allRoles = (profileCache && profileCache.roles) ? profileCache.roles.filter((r) => r.team !== "anjom") : [];
            if (!q) { roleSuggest.classList.remove("open"); return; }
            const matches = allRoles.filter((r) => r.name.toLowerCase().includes(q)).slice(0, 25);
            if (!matches.length) { roleSuggest.classList.remove("open"); roleSuggest.innerHTML = ""; return; }
            roleSuggest.innerHTML = matches.map((r) => `<div class="admin-role-suggest-item" data-role-key="${escapeHtml(r.role_key)}">${escapeHtml(r.name)}</div>`).join("");
            positionRoleSuggest();
            roleSuggest.classList.add("open");
        });
        roleSuggest.addEventListener("click", (e) => {
            const item = e.target.closest(".admin-role-suggest-item");
            if (!item) return;
            selectedRoleKey = item.dataset.roleKey;
            roleKeyInput.value = item.textContent;
            roleSuggest.classList.remove("open");
        });
        document.addEventListener("click", (e) => {
            if (!roleSuggest.contains(e.target) && e.target !== roleKeyInput) roleSuggest.classList.remove("open");
        });

        document.getElementById("admin-grant-role-btn").addEventListener("click", async () => {
            const userId = document.getElementById("admin-user-result").dataset.userId;
            if (!userId) return;
            const role = selectedRoleKey || roleKeyInput.value.trim();
            if (!role) return;
            try {
                await api("/treck-webapp/api/admin_grant_role", { user_id: userId, role: role });
                toast(t("admin_action_success"), "success");
                roleKeyInput.value = "";
                selectedRoleKey = null;
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("admin-tm-grant-btn").addEventListener("click", async () => {
            const userId = document.getElementById("admin-user-result").dataset.userId;
            if (!userId) return;
            const lang = document.getElementById("admin-tm-lang").value;
            try {
                await api("/treck-webapp/api/admin_grant_tournament_manager", { user_id: userId, lang });
                toast(t("admin_action_success"), "success");
                const res = await api("/treck-webapp/api/admin_search_user", { query: userId });
                renderAdminUserCard(res.user);
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });
        document.getElementById("admin-tm-revoke-btn").addEventListener("click", async () => {
            const userId = document.getElementById("admin-user-result").dataset.userId;
            if (!userId) return;
            try {
                await api("/treck-webapp/api/admin_revoke_tournament_manager", { user_id: userId });
                toast(t("admin_action_success"), "success");
                const res = await api("/treck-webapp/api/admin_search_user", { query: userId });
                renderAdminUserCard(res.user);
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("admin-broadcast-btn").addEventListener("click", async () => {
            const text = document.getElementById("admin-broadcast-text").value.trim();
            if (!text) return;
            if (!(await tgConfirm(t("admin_broadcast_confirm")))) return;
            const btn = document.getElementById("admin-broadcast-btn");
            btn.disabled = true;
            try {
                const res = await api("/treck-webapp/api/admin_broadcast", { text: text });
                toast(tf("admin_broadcast_queued", { count: res.queued }), "success");
                document.getElementById("admin-broadcast-text").value = "";
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.disabled = false;
            }
        });

        document.querySelectorAll(".adm-t-emoji-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                const strip = btn.closest("[data-textarea]");
                const textarea = document.getElementById(strip ? strip.dataset.textarea : "adm-t-banner");
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const val = textarea.value;
                const emoji = btn.textContent;
                textarea.value = val.slice(0, start) + emoji + val.slice(end);
                textarea.focus();
                textarea.selectionStart = textarea.selectionEnd = start + emoji.length;
            });
        });

        document.getElementById("adm-t-banner").addEventListener("input", () => autoGrowBannerTextarea("adm-t-banner"));
        document.getElementById("tm-t-banner").addEventListener("input", () => autoGrowBannerTextarea("tm-t-banner"));
        document.getElementById("adm-tr-banner").addEventListener("input", () => autoGrowBannerTextarea("adm-tr-banner"));
        document.getElementById("adm-h-banner").addEventListener("input", () => autoGrowBannerTextarea("adm-h-banner"));
        document.getElementById("adm-bd-banner").addEventListener("input", () => autoGrowBannerTextarea("adm-bd-banner"));

        function wrapSelectionWithMarker(textareaId, name) {
            const textarea = document.getElementById(textareaId);
            const start = textarea.selectionStart;
            const end = textarea.selectionEnd;
            const val = textarea.value;
            const selected = val.slice(start, end);
            const openTag = `[${name}]`;
            const closeTag = `[/${name}]`;
            textarea.value = val.slice(0, start) + openTag + selected + closeTag + val.slice(end);
            textarea.focus();
            if (selected) {
                textarea.selectionStart = start + openTag.length;
                textarea.selectionEnd = start + openTag.length + selected.length;
            } else {
                const pos = start + openTag.length;
                textarea.selectionStart = textarea.selectionEnd = pos;
            }
            autoGrowBannerTextarea(textareaId);
        }

        function clearMarkersInSelection(textareaId) {
            const textarea = document.getElementById(textareaId);
            const start = textarea.selectionStart;
            const end = textarea.selectionEnd;
            const val = textarea.value;
            const selected = val.slice(start, end);
            const cleaned = selected.replace(/\[\/?\w+\]\s?/g, "");
            textarea.value = val.slice(0, start) + cleaned + val.slice(end);
            textarea.focus();
            textarea.selectionStart = start;
            textarea.selectionEnd = start + cleaned.length;
            autoGrowBannerTextarea(textareaId);
        }

        document.querySelectorAll(".adm-t-color-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                const strip = btn.closest("[data-textarea]");
                const textareaId = strip ? strip.dataset.textarea : "adm-t-banner";
                const name = btn.dataset.colorName;
                if (name === "oq") clearMarkersInSelection(textareaId);
                else wrapSelectionWithMarker(textareaId, name);
            });
        });

        document.querySelectorAll(".adm-t-size-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                const strip = btn.closest("[data-textarea]");
                const textareaId = strip ? strip.dataset.textarea : "adm-t-banner";
                const name = btn.dataset.sizeName;
                if (name === "normal") clearMarkersInSelection(textareaId);
                else wrapSelectionWithMarker(textareaId, name);
            });
        });

        document.getElementById("adm-t-new-btn").addEventListener("click", resetTournamentForm);

        document.getElementById("adm-h-new-btn").addEventListener("click", resetHolidayForm);

        document.getElementById("adm-h-save-btn").addEventListener("click", async () => {
            const payload = {
                title: document.getElementById("adm-h-title").value.trim(),
                banner_text: document.getElementById("adm-h-banner").value.trim(),
                event_date: document.getElementById("adm-h-event-date").value.trim(),
                banner_image: document.getElementById("adm-h-banner-image").value.trim(),
                banner_images: JSON.stringify(adminHolidayExtraImagesCache),
                lang: document.getElementById("adm-h-lang").value,
                status: document.getElementById("adm-h-status").value,
            };
            if (!payload.title) return;
            if (adminSelectedHolidayId) payload.id = adminSelectedHolidayId;
            try {
                const res = await api("/treck-webapp/api/admin_holiday_save", payload);
                adminSelectedHolidayId = res.id;
                toast(t("admin_action_success"), "success");
                await loadAdminHolidays();
                holidayLoaded = true;
                safe(() => loadHoliday(), "loadHoliday");
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("adm-h-upload-btn").addEventListener("click", () => {
            document.getElementById("adm-h-upload-input").click();
        });

        document.getElementById("adm-h-upload-input").addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const btn = document.getElementById("adm-h-upload-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const fd = new FormData();
                fd.append("initData", initData);
                fd.append("file", file);
                const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                const data = await res.json();
                if (!data.ok) throw new Error(data.error || "upload_failed");
                document.getElementById("adm-h-banner-image").value = data.url;
                showHolidayBannerPreview(data.url);
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });

        document.getElementById("adm-h-upload-extra-btn").addEventListener("click", () => {
            document.getElementById("adm-h-upload-extra-input").click();
        });

        document.getElementById("adm-h-upload-extra-input").addEventListener("change", async (e) => {
            const files = Array.from(e.target.files || []);
            if (!files.length) return;
            const btn = document.getElementById("adm-h-upload-extra-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const urls = adminHolidayExtraImagesCache.slice();
                for (const file of files) {
                    const fd = new FormData();
                    fd.append("initData", initData);
                    fd.append("file", file);
                    const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                    const data = await res.json();
                    if (data.ok) urls.push(data.url);
                }
                adminHolidayExtraImagesCache = urls;
                document.getElementById("adm-h-banner-images").value = JSON.stringify(urls);
                renderAdminHolidayExtraImages();
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });

        document.getElementById("adm-bd-target-search-btn").addEventListener("click", () => searchTargetUser("adm-bd"));
        document.getElementById("adm-bd-target-query").addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); searchTargetUser("adm-bd"); }
        });

        document.getElementById("adm-bd-new-btn").addEventListener("click", resetBirthdayAdForm);

        document.getElementById("adm-bd-save-btn").addEventListener("click", async () => {
            const targetUserId = document.getElementById("adm-bd-target-user-id").value.trim();
            if (!targetUserId) { toast(t("admin_birthday_select_target"), "error"); return; }
            const payload = {
                entity: "tournament",
                kind: "ad",
                target_user_id: targetUserId,
                title: document.getElementById("adm-bd-title").value.trim(),
                banner_text: document.getElementById("adm-bd-banner").value.trim(),
                banner_image: document.getElementById("adm-bd-banner-image").value.trim(),
                banner_images: JSON.stringify(adminBirthdayAdExtraImagesCache),
                lang: "",
                status: document.getElementById("adm-bd-status").value,
            };
            if (!payload.title) return;
            if (adminSelectedBirthdayAdId) payload.id = adminSelectedBirthdayAdId;
            try {
                const res = await api("/treck-webapp/api/admin_tournament_save", payload);
                adminSelectedBirthdayAdId = res.id;
                toast(t("admin_action_success"), "success");
                await loadAdminTournament();
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("adm-bd-upload-btn").addEventListener("click", () => {
            document.getElementById("adm-bd-upload-input").click();
        });

        document.getElementById("adm-bd-upload-input").addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const btn = document.getElementById("adm-bd-upload-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const fd = new FormData();
                fd.append("initData", initData);
                fd.append("file", file);
                const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                const data = await res.json();
                if (!data.ok) throw new Error(data.error || "upload_failed");
                document.getElementById("adm-bd-banner-image").value = data.url;
                const bdImg = document.getElementById("adm-bd-banner-preview");
                bdImg.src = data.url; bdImg.style.display = "";
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });

        document.getElementById("adm-bd-upload-extra-btn").addEventListener("click", () => {
            document.getElementById("adm-bd-upload-extra-input").click();
        });

        document.getElementById("adm-bd-upload-extra-input").addEventListener("change", async (e) => {
            const files = Array.from(e.target.files || []);
            if (!files.length) return;
            const btn = document.getElementById("adm-bd-upload-extra-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const urls = adminBirthdayAdExtraImagesCache.slice();
                for (const file of files) {
                    const fd = new FormData();
                    fd.append("initData", initData);
                    fd.append("file", file);
                    const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                    const data = await res.json();
                    if (data.ok) urls.push(data.url);
                }
                adminBirthdayAdExtraImagesCache = urls;
                document.getElementById("adm-bd-banner-images").value = JSON.stringify(urls);
                renderAdminBirthdayAdExtraImages();
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });

        document.getElementById("adm-t-status").addEventListener("change", (e) => {
            document.getElementById("adm-t-winner-row").style.display = e.target.value === "finished" ? "" : "none";
        });

        document.getElementById("adm-t-info-save-btn").addEventListener("click", async () => {
            const payload = {
                entity: "tournament",
                kind: "ad",
                title: document.getElementById("adm-t-title").value.trim(),
                banner_text: document.getElementById("adm-t-banner").value.trim(),
                event_date: document.getElementById("adm-t-event-date").value.trim(),
                contact_username: document.getElementById("adm-t-contact-username").value.trim().replace(/^@/, ""),
                contact_button_text: document.getElementById("adm-t-contact-btn-text").value.trim(),
                banner_image: document.getElementById("adm-t-banner-image").value.trim(),
                banner_images: JSON.stringify(adminExtraImagesCache),
                lang: document.getElementById("adm-t-lang").value,
                status: document.getElementById("adm-t-status").value,
                winner_name: document.getElementById("adm-t-winner-name").value.trim(),
                winner_team: document.getElementById("adm-t-winner-team").value.trim(),
                winner_user_id: document.getElementById("adm-t-winner-uid").value.trim(),
            };
            if (!payload.title) return;
            if (adminSelectedTournamentId) payload.id = adminSelectedTournamentId;
            try {
                const res = await api("/treck-webapp/api/admin_tournament_save", payload);
                adminSelectedTournamentId = res.id;
                toast(t("admin_action_success"), "success");
                await loadAdminTournament();
                tournamentLoaded = true;
                safe(() => loadTournament(), "loadTournament");
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("adm-t-preview-btn").addEventListener("click", () => {
            goTo("tournament");
        });

        document.getElementById("adm-t-upload-btn").addEventListener("click", () => {
            document.getElementById("adm-t-upload-input").click();
        });

        document.getElementById("adm-t-upload-input").addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const btn = document.getElementById("adm-t-upload-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const fd = new FormData();
                fd.append("initData", initData);
                fd.append("file", file);
                const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                const data = await res.json();
                if (!data.ok) throw new Error(data.error || "upload_failed");
                document.getElementById("adm-t-banner-image").value = data.url;
                showBannerPreview(data.url);
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });

        document.getElementById("adm-t-upload-extra-btn").addEventListener("click", () => {
            document.getElementById("adm-t-upload-extra-input").click();
        });

        document.getElementById("adm-t-upload-extra-input").addEventListener("change", async (e) => {
            const files = Array.from(e.target.files || []);
            if (!files.length) return;
            const btn = document.getElementById("adm-t-upload-extra-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const urls = adminExtraImagesCache.slice();
                for (const file of files) {
                    const fd = new FormData();
                    fd.append("initData", initData);
                    fd.append("file", file);
                    const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                    const data = await res.json();
                    if (data.ok) urls.push(data.url);
                }
                adminExtraImagesCache = urls;
                document.getElementById("adm-t-banner-images").value = JSON.stringify(urls);
                renderAdminExtraImages();
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });

        document.getElementById("adm-tr-new-btn").addEventListener("click", resetTurnirForm);

        document.getElementById("adm-tr-status").addEventListener("change", (e) => {
            document.getElementById("adm-tr-winner-row").style.display = e.target.value === "finished" ? "" : "none";
        });

        document.getElementById("adm-tr-info-save-btn").addEventListener("click", async () => {
            const payload = {
                entity: "tournament",
                kind: "tournament",
                title: document.getElementById("adm-tr-title").value.trim(),
                banner_text: document.getElementById("adm-tr-banner").value.trim(),
                event_date: document.getElementById("adm-tr-event-date").value.trim(),
                contact_username: document.getElementById("adm-tr-contact-username").value.trim().replace(/^@/, ""),
                contact_button_text: document.getElementById("adm-tr-contact-btn-text").value.trim(),
                banner_image: document.getElementById("adm-tr-banner-image").value.trim(),
                banner_images: JSON.stringify(adminTurnirExtraImagesCache),
                lang: document.getElementById("adm-tr-lang").value,
                status: document.getElementById("adm-tr-status").value,
                winner_name: document.getElementById("adm-tr-winner-name").value.trim(),
                winner_team: document.getElementById("adm-tr-winner-team").value.trim(),
                winner_user_id: document.getElementById("adm-tr-winner-uid").value.trim(),
            };
            if (!payload.title) return;
            if (adminSelectedTurnirId) payload.id = adminSelectedTurnirId;
            try {
                const res = await api("/treck-webapp/api/admin_tournament_save", payload);
                adminSelectedTurnirId = res.id;
                toast(t("admin_action_success"), "success");
                await loadAdminTournament();
                tournamentLoaded = true;
                safe(() => loadTournament(), "loadTournament");
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("adm-tr-preview-btn").addEventListener("click", () => {
            goTo("tournament");
        });

        document.getElementById("adm-tr-upload-btn").addEventListener("click", () => {
            document.getElementById("adm-tr-upload-input").click();
        });

        document.getElementById("adm-tr-upload-input").addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const btn = document.getElementById("adm-tr-upload-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const fd = new FormData();
                fd.append("initData", initData);
                fd.append("file", file);
                const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                const data = await res.json();
                if (!data.ok) throw new Error(data.error || "upload_failed");
                document.getElementById("adm-tr-banner-image").value = data.url;
                const trImg = document.getElementById("adm-tr-banner-preview");
                trImg.src = data.url; trImg.style.display = "";
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });

        document.getElementById("adm-tr-upload-extra-btn").addEventListener("click", () => {
            document.getElementById("adm-tr-upload-extra-input").click();
        });

        document.getElementById("adm-tr-upload-extra-input").addEventListener("change", async (e) => {
            const files = Array.from(e.target.files || []);
            if (!files.length) return;
            const btn = document.getElementById("adm-tr-upload-extra-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const urls = adminTurnirExtraImagesCache.slice();
                for (const file of files) {
                    const fd = new FormData();
                    fd.append("initData", initData);
                    fd.append("file", file);
                    const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                    const data = await res.json();
                    if (data.ok) urls.push(data.url);
                }
                adminTurnirExtraImagesCache = urls;
                document.getElementById("adm-tr-banner-images").value = JSON.stringify(urls);
                renderAdminTurnirExtraImages();
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });

    }

    const VIP_PLANS = [
        { days: 7, diamond: 8, stars: 50 },
        { days: 14, diamond: 15, stars: 100 },
        { days: 30, diamond: 30, stars: 200 },
    ];

    function renderSubs(data) {
        const box = document.getElementById("subs-container");
        const vip = data.vip || { active: false, days_left: 0 };
        const diamond = data.profile.diamond || 0;
        box.innerHTML = "";
        if (vip.active) {
            const card = document.createElement("div");
            card.className = "sub-card active";
            card.innerHTML = `
                <div>
                    <div class="sub-title">💎 ${t("webapp_vip_title")}</div>
                    <div class="sub-desc">${tf("vip_active_status", { days: vip.days_left })}</div>
                </div>
                <button class="sub-cta" disabled>${t("btn_active")}</button>
            `;
            box.appendChild(card);
            return;
        }
        VIP_PLANS.forEach((plan) => {
            const canAfford = diamond >= plan.diamond;
            const card = document.createElement("div");
            card.className = "sub-card";
            card.innerHTML = `
                <div>
                    <div class="sub-title">💎 ${tf("vip_plan_days", { days: plan.days })}</div>
                    <div class="sub-desc">${t("vip_plan_desc")}</div>
                    <div class="sub-cta-row">
                        <button class="sub-cta" data-days="${plan.days}"${canAfford ? "" : " disabled"}>💎 ${plan.diamond} ${t("label_via")}</button>
                        <button class="sub-cta stars" data-days="${plan.days}">⭐️ ${plan.stars} ${t("label_via")}</button>
                    </div>
                </div>
            `;
            const [diaBtn, starBtn] = card.querySelectorAll(".sub-cta");
            diaBtn.addEventListener("click", () => buyVip(diaBtn, plan.days));
            starBtn.addEventListener("click", () => buyVipWithStars(starBtn, plan.days));
            box.appendChild(card);
        });
    }

    async function buyVip(btn, days) {
        if (btn.disabled) return;
        btn.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = "...";
        try {
            const res = await api("/treck-webapp/api/buy_vip", { days });
            profileCache.profile.diamond = res.profile.diamond;
            profileCache.vip = res.vip;
            renderUser(profileCache);
            renderSubs(profileCache);
            toast(t("toast_vip_activated"), "success");
            if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
        } catch (e) {
            const msg = e.message === "not_enough_balance" ? t("toast_not_enough_balance") : e.message === "already_vip" ? t("toast_already_vip") : t("toast_generic_error");
            toast(msg, "error");
            btn.disabled = false;
            btn.textContent = oldText;
        }
    }

    async function buyVipWithStars(btn, days) {
        if (btn.disabled || !tg) return;
        btn.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = "...";
        try {
            const res = await api("/treck-webapp/api/vip_invoice", { days });
            tg.openInvoice(res.link, async (status) => {
                btn.disabled = false;
                btn.textContent = oldText;
                if (status === "paid") {
                    await confirmInvoice(res);
                    profileCache.vip = { active: true, days_left: days };
                    renderSubs(profileCache);
                    toast(t("toast_vip_activated"), "success");
                    if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
                }
            });
        } catch (e) {
            const msg = e.message === "already_vip" ? t("toast_already_vip") : t("toast_generic_error");
            toast(msg, "error");
            btn.disabled = false;
            btn.textContent = oldText;
        }
    }

    function renderStats(data) {
        document.getElementById("stat-games").textContent = fmt(data.profile.games_count);
        document.getElementById("stat-wins").textContent = fmt(data.profile.wins);
        document.getElementById("stat-losses").textContent = fmt(data.profile.losses);
    }

    /* ---------------- roles ---------------- */
    function formatRoleDesc(text) {
        const lines = String(text || "").split("\n");
        let html = "";
        lines.forEach((raw) => {
            const line = raw.trim();
            if (!line) { html += `<div class="role-gap"></div>`; return; }
            const headerMatch = line.match(/^━+\s*(.+?)\s*━+$/);
            if (headerMatch) {
                html += `<div class="role-section-head">${escapeHtml(headerMatch[1])}</div>`;
                return;
            }
            const abilityMatch = line.match(/^(\p{Emoji_Presentation}|\p{Extended_Pictographic}|[☀-➿️‍]+)\s*([^:]{1,60}):\s*(.+)$/u);
            if (abilityMatch) {
                html += `<div class="role-ability"><span class="ra-icon">${escapeHtml(abilityMatch[1])}</span><span class="ra-body"><b class="ra-name">${escapeHtml(abilityMatch[2].trim())}:</b> ${escapeHtml(abilityMatch[3].trim())}</span></div>`;
                return;
            }
            html += `<div class="role-line">${escapeHtml(line)}</div>`;
        });
        return html;
    }

    function renderRoles(data) {
        const box = document.getElementById("roles-container");
        box.innerHTML = "";
        const groups = [
            { key: "mafia", label: t("webapp_roles_group_mafia") },
            { key: "tinch", label: t("webapp_roles_group_tinch") },
            { key: "yakka", label: t("webapp_roles_group_yakka") },
            { key: "anjom", label: t("webapp_roles_group_items") },
        ];
        groups.forEach((g) => {
            const roles = data.roles.filter((r) => r.team === g.key);
            if (!roles.length) return;
            const head = document.createElement("div");
            head.className = "roles-group-head";
            head.textContent = g.label;
            box.appendChild(head);
            const grid = document.createElement("div");
            grid.className = "roles-grid";
            const NEW_ROLE_KEYS = ["🤵🏻 Don", "👹 Bosh Don", "🔩 Transformer"];
            roles.forEach((r) => {
                const item = document.createElement("div");
                const isNew = NEW_ROLE_KEYS.includes(r.role_key);
                item.className = "role-item team-" + g.key + (r.elite ? " shop-card-elite" : "") + (isNew ? " shop-card-new" : "");
                item.innerHTML = `${r.elite ? `<div class="shop-elite-badge">${t("label_elite")}</div>` : ""}${isNew ? `<div class="shop-new-badge">NEW</div>` : ""}<div class="role-name">${escapeHtml(r.name)}</div><div class="role-desc">${formatRoleDesc(r.description)}</div>`;
                item.addEventListener("click", () => item.classList.toggle("open"));
                grid.appendChild(item);
            });
            box.appendChild(grid);
        });

        document.getElementById("roles-search").addEventListener("input", (e) => {
            const q = e.target.value.trim().toLowerCase();
            box.querySelectorAll(".role-item").forEach((el) => {
                const name = el.querySelector(".role-name").textContent.toLowerCase();
                el.style.display = name.includes(q) ? "" : "none";
            });
        });
    }

    /* ---------------- para ---------------- */
    function renderPara(data) {
        const box = document.getElementById("para-container");
        const para = data.para;
        const transferPanel = document.getElementById("para-transfer-panel");
        if (!para) {
            // Tasodifiy para tugmasi olib tashlandi — endi "💘 Taqdir" bozori bor.
            box.innerHTML = `
                <div class="para-empty">💔 ${t("webapp_para_empty")}</div>
                <div class="geroy-buy-row">
                    <button class="sub-cta" id="go-taqdir-btn">💘 ${t("para_mk_nav", "Taqdir")}</button>
                </div>
            `;
            const goBtn = document.getElementById("go-taqdir-btn");
            if (goBtn) goBtn.addEventListener("click", () => {
                const tab = document.querySelector('#para-top-tabs [data-para-top="taqdir"]');
                if (tab) tab.click();
            });
            transferPanel.style.display = "none";
            return;
        }
        transferPanel.style.display = "";
        let daysTogether = "";
        if (para.since) {
            const start = new Date(para.since);
            const diff = Math.max(0, Math.floor((Date.now() - start.getTime()) / 86400000));
            daysTogether = diff + " " + t("label_days_together");
        }
        const avatarInner = para.user_id
            ? `<img src="/treck-webapp/avatar/${para.user_id}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'💞'}))">`
            : "💞";
        box.innerHTML = `
            <div class="para-card">
                <div class="para-avatar">${avatarInner}</div>
                <div class="para-info">
                    <div class="para-name">${escapeHtml(para.full_name || t("label_unknown"))}</div>
                    ${para.username ? `<span class="para-username">@${escapeHtml(para.username)}</span>` : ""}
                    <span class="para-badge">💑 ${t("webapp_para_partner")}</span>
                </div>
            </div>
            <div class="para-bio">${para.bio ? escapeHtml(para.bio) : t("webapp_para_no_bio")}</div>
            <div class="geroy-stats-grid para-stats-grid">
                <div class="geroy-stat"><b>${escapeHtml(para.since || "—")}</b><span>${t("webapp_para_since")}</span></div>
                <div class="geroy-stat"><b>${daysTogether || "—"}</b><span>${t("webapp_para_days_together")}</span></div>
            </div>
            <button class="para-break-btn" id="para-break-main">${t("para_mk_break_para", "💔 Parani bekor qilish")}</button>
        `;
        const breakBtn = document.getElementById("para-break-main");
        if (breakBtn) breakBtn.addEventListener("click", () => {
            const q = t("para_mk_break_confirm_free", "Ajralishni tasdiqlaysizmi?");
            const go = async () => {
                breakBtn.disabled = true;
                try {
                    const r = await api("/treck-webapp/api/para_break", {});
                    hapticResult(r.refunded ? "warning" : "success");
                    toast(t("para_cancelled", "Bekor qilindi"), "success");
                    // Profilni yangilaymiz — para endi yo'q.
                    try { const d = await api("/treck-webapp/api/profile"); profileCache = d; renderPara(d); } catch (e) {}
                } catch (e) {
                    const msg = e && e.message === "need_refund"
                        ? t("para_mk_err_need_refund", "Ajralish uchun olmos yetarli emas")
                        : t("para_mk_err_generic", "Xatolik");
                    toast(msg, "error"); hapticResult("error"); breakBtn.disabled = false;
                }
            };
            try { if (tg && tg.showConfirm) { tg.showConfirm(q, (ok) => { if (ok) go(); }); return; } } catch (e) {}
            if (window.confirm(q)) go();
        });
    }

    /* ---------------- protections ---------------- */
    function renderProtections(data) {
        const box = document.getElementById("protections-container");
        box.innerHTML = "";
        (data.protections || []).forEach((p) => {
            const row = document.createElement("div");
            row.className = "protection-row";
            row.innerHTML = `
                <span class="prot-label">${escapeHtml(p.label)}</span>
                <span class="toggle-switch${p.on ? " on" : ""}"></span>
            `;
            const sw = row.querySelector(".toggle-switch");
            sw.addEventListener("click", () => toggleProtection(p.field, sw));
            box.appendChild(row);
        });
    }

    function renderActiveRoleToggles(data) {
        const panel = document.getElementById("active-role-toggle-panel");
        const box = document.getElementById("active-role-toggle-container");
        box.innerHTML = "";
        const owned = data.owned_active_roles || [];
        if (!owned.length) { panel.style.display = "none"; return; }
        panel.style.display = "";
        owned.forEach((r) => {
            const row = document.createElement("div");
            row.className = "protection-row";
            row.innerHTML = `
                <span class="prot-label">${escapeHtml(r.name)}</span>
                <span class="toggle-switch${r.is_active ? " on" : ""}"></span>
            `;
            const sw = row.querySelector(".toggle-switch");
            sw.addEventListener("click", () => toggleActiveRole(r.id, sw));
            box.appendChild(row);
        });
    }

    async function toggleActiveRole(id, sw) {
        sw.style.pointerEvents = "none";
        try {
            const res = await api("/treck-webapp/api/toggle_active_role", { id: id });
            sw.classList.toggle("on", res.is_active);
            if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred("light");
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        } finally {
            sw.style.pointerEvents = "";
        }
    }

    async function toggleProtection(field, sw) {
        sw.style.pointerEvents = "none";
        try {
            const res = await api("/treck-webapp/api/toggle_protection", { field: field });
            sw.classList.toggle("on", res.on);
            if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred("light");
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        } finally {
            sw.style.pointerEvents = "";
        }
    }

    /* ---------------- inventory ---------------- */
    const INVENTORY_ITEM_ICONS = {
        himoya: "🛡", hujjat: "📁", qotildan_himoya: "🔪",
        osishdan_himoya: "⚖️", miltiq: "😀", doridan_himoya: "➕",
        maska: "🎭", slip_himoya: "🪤", geroy_himoya: "🔰",
        qora_materiya: "🌑", virus: "🦠",
    };
    const INVENTORY_ITEM_LABEL_KEYS = {
        himoya: "item_himoya", hujjat: "item_hujjat", qotildan_himoya: "item_qotildan_himoya",
        osishdan_himoya: "item_osishdan_himoya", miltiq: "item_miltiq", doridan_himoya: "item_doridan_himoya",
        maska: "item_maska", slip_himoya: "item_slip_himoya", geroy_himoya: "item_geroy_himoya",
        qora_materiya: "item_qora_materiya", virus: "item_virus",
    };
    const INVENTORY_ITEM_DESC_KEYS = {
        himoya: "item_desc_himoya", hujjat: "item_desc_hujjat", qotildan_himoya: "item_desc_qotildan_himoya",
        osishdan_himoya: "item_desc_osishdan_himoya", miltiq: "item_desc_miltiq", doridan_himoya: "item_desc_doridan_himoya",
        maska: "item_desc_maska", slip_himoya: "item_desc_slip_himoya", geroy_himoya: "item_desc_geroy_himoya",
        qora_materiya: "item_desc_qora_materiya", virus: "item_desc_virus",
    };

    function renderInventory(data) {
        const box = document.getElementById("inventory-container");
        box.innerHTML = "";
        const hasRoles = data.active_roles && data.active_roles.length > 0;
        const ownedItems = Object.keys(INVENTORY_ITEM_ICONS).filter((f) => (data.profile[f] || 0) > 0);

        if (!hasRoles && !ownedItems.length) {
            box.innerHTML = `<span class="inv-empty">${t("webapp_inventory_empty")}</span>`;
            return;
        }

        if (hasRoles) {
            const head = document.createElement("div");
            head.className = "roles-group-head";
            head.textContent = t("webapp_nav_active_shop");
            box.appendChild(head);
            const grid = document.createElement("div");
            grid.className = "roles-grid";
            const grouped = [];
            const groupIndex = new Map();
            data.active_roles.forEach((role) => {
                const key = role.name + "|" + role.description;
                if (groupIndex.has(key)) {
                    grouped[groupIndex.get(key)].count += 1;
                } else {
                    groupIndex.set(key, grouped.length);
                    grouped.push({ name: role.name, description: role.description, team: role.team, count: 1 });
                }
            });
            grouped.forEach((role) => {
                const item = document.createElement("div");
                item.className = "role-item team-" + (role.team || "yakka");
                const countSuffix = role.count > 1 ? ` — <b>${role.count}</b>` : "";
                item.innerHTML = `<div class="role-name"><i class="fa-solid fa-star"></i> ${escapeHtml(role.name)}${countSuffix}</div><div class="role-desc">${formatRoleDesc(role.description)}</div>`;
                item.addEventListener("click", () => item.classList.toggle("open"));
                grid.appendChild(item);
            });
            box.appendChild(grid);
        }

        if (ownedItems.length) {
            const head = document.createElement("div");
            head.className = "roles-group-head";
            head.textContent = t("webapp_roles_group_items");
            box.appendChild(head);
            const grid = document.createElement("div");
            grid.className = "roles-grid";
            ownedItems.forEach((field) => {
                const card = document.createElement("div");
                card.className = "role-item team-anjom";
                card.innerHTML = `<div class="role-name">${INVENTORY_ITEM_ICONS[field]} ${escapeHtml(t(INVENTORY_ITEM_LABEL_KEYS[field]))} — <b>${data.profile[field]}</b></div><div class="role-desc">${formatRoleDesc(t(INVENTORY_ITEM_DESC_KEYS[field]))}</div>`;
                card.addEventListener("click", () => card.classList.toggle("open"));
                grid.appendChild(card);
            });
            box.appendChild(grid);
        }
    }

    /* ---------------- shop ---------------- */
    function splitIconLabel(label) {
        const m = /^(\S+)\s+(.*)$/.exec(label || "");
        return m ? { icon: m[1], text: m[2] } : { icon: "🛒", text: label || "" };
    }

    function renderShop(data) {
        const box = document.getElementById("shop-container");
        box.innerHTML = "";
        data.shop_items.forEach((item) => {
            const card = document.createElement("div");
            card.className = "shop-card" + (item.elite ? " shop-card-elite" : "");
            const currencyIcon = item.currency === "diamond" ? "💎" : "$";
            const { icon, text } = splitIconLabel(item.label);
            card.innerHTML = `
                ${item.elite ? `<div class="shop-elite-badge">${t("label_elite")}</div>` : ""}
                <div class="shop-card-banner">${icon}</div>
                <div class="shop-label">${escapeHtml(text)}</div>
                <div class="shop-price">${item.price} ${currencyIcon}</div>
                <button type="button"><i class="fa-solid fa-cart-shopping"></i> ${t("btn_buy")}</button>
            `;
            const btn = card.querySelector("button");
            btn.addEventListener("click", () => buyItem(item.key, btn));
            box.appendChild(card);
        });
        if ((data.active_role_shop || []).length) {
            const head = document.createElement("div");
            head.className = "roles-group-head";
            head.style.gridColumn = "1 / -1";
            head.textContent = t("webapp_nav_active_shop");
            box.appendChild(head);
        }
        (data.active_role_shop || []).forEach((item) => {
            const card = document.createElement("div");
            card.className = "shop-card" + (item.elite ? " shop-card-elite" : "");
            const currencyIcon = item.currency === "diamond" ? "💎" : "$";
            const { icon, text } = splitIconLabel(item.label);
            card.innerHTML = `
                ${item.elite ? `<div class="shop-elite-badge">${t("label_elite")}</div>` : ""}
                <div class="shop-card-banner">${icon}</div>
                <div class="shop-label">${escapeHtml(text)}</div>
                <div class="shop-price">${item.price} ${currencyIcon}</div>
                <button type="button"><i class="fa-solid fa-cart-shopping"></i> ${t("btn_buy")}</button>
            `;
            const btn = card.querySelector("button");
            btn.addEventListener("click", () => buyActiveRole(item.role, btn));
            box.appendChild(card);
        });
    }

    async function buyItem(itemKey, btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = "...";
        try {
            const res = await api("/treck-webapp/api/buy", { item_key: itemKey });
            Object.assign(profileCache.profile, res.profile);
            renderUser(profileCache);
            toast(t("toast_purchase_success"), "success");
            if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
        } catch (e) {
            const msg = e.message === "not_enough_balance" ? t("toast_not_enough_balance") : t("toast_generic_error");
            toast(msg, "error");
            if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("error");
        } finally {
            btn.disabled = false;
            btn.textContent = oldText;
        }
    }

    async function buyActiveRole(role, btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = "...";
        try {
            const res = await api("/treck-webapp/api/buy_active_role", { role: role });
            Object.assign(profileCache.profile, res.profile);
            profileCache.active_roles = res.active_roles;
            renderUser(profileCache);
            renderInventory(profileCache);
            toast(t("toast_active_role_bought"), "success");
            if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
        } catch (e) {
            const msg = e.message === "not_enough_balance" ? t("toast_not_enough_balance") : t("toast_generic_error");
            toast(msg, "error");
        } finally {
            btn.disabled = false;
            btn.textContent = oldText;
        }
    }

    /* ---------------- leaderboard ---------------- */
    let leaderboardLoaded = false;
    const LB_ICONS = { wins: "🏆", games_count: "🎮" };

    function setupLeaderboardTabs() {
        document.querySelectorAll("#lb-tabs .seg").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("#lb-tabs .seg").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                loadLeaderboard(btn.dataset.cat);
            });
        });
    }

    // ---- Global hub uchun SVG chizuvchilar ----
    const GL_PAL = ["#a855f7", "#22d3ee", "#4ade80", "#ffd166", "#ff5470"];
    function glActivityChart(el, data) {
        if (!el) return;
        const w = 300, h = 150, pad = 22;
        const vals = data.map((d) => d.n);
        const max = Math.max(1, ...vals);
        const bw = (w - pad * 2) / data.length;
        const pts = data.map((d, i) => {
            const x = pad + bw * i + bw / 2;
            const y = h - 26 - ((h - 52) * d.n) / max;
            return [x, y];
        });
        const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
        const area = line + ` L${pts[pts.length - 1][0].toFixed(1)} ${h - 26} L${pts[0][0].toFixed(1)} ${h - 26} Z`;
        el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
          <defs>
            <linearGradient id="glAreaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a855f7" stop-opacity=".45"/><stop offset="1" stop-color="#a855f7" stop-opacity="0"/></linearGradient>
            <linearGradient id="glLineG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a855f7"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
          </defs>
          ${[0.25, 0.5, 0.75].map((g) => `<line x1="${pad}" y1="${(26 + (h - 52) * g).toFixed(0)}" x2="${w - pad}" y2="${(26 + (h - 52) * g).toFixed(0)}" stroke="rgba(255,255,255,.06)"/>`).join("")}
          <path d="${area}" fill="url(#glAreaG)"/>
          <path d="${line}" fill="none" stroke="url(#glLineG)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 0 5px rgba(168,85,247,.6))"/>
          ${pts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="#fff"/><text x="${p[0].toFixed(1)}" y="${h - 8}" fill="#8b8397" font-size="10" text-anchor="middle">${escapeHtml(data[i].label)}</text>`).join("")}
        </svg>`;
    }
    function glDonut(el, legendEl, dist) {
        if (!el) return;
        const total = dist.reduce((s, d) => s + d.n, 0) || 1;
        let a0 = -Math.PI / 2;
        const R = 52, r = 32, cx = 60, cy = 60;
        const arcs = dist.map((d, i) => {
            const frac = d.n / total;
            const a1 = a0 + frac * Math.PI * 2;
            const large = frac > 0.5 ? 1 : 0;
            const p = (ang, rad) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
            const [x0, y0] = p(a0, R), [x1, y1] = p(a1, R), [x2, y2] = p(a1, r), [x3, y3] = p(a0, r);
            a0 = a1;
            return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} A${r} ${r} 0 ${large} 0 ${x3.toFixed(1)} ${y3.toFixed(1)} Z" fill="${GL_PAL[i % GL_PAL.length]}" opacity=".92"/>`;
        }).join("");
        el.innerHTML = `<svg viewBox="0 0 120 120"><g style="filter:drop-shadow(0 0 6px rgba(168,85,247,.35))">${arcs}</g>
          <text x="60" y="56" fill="#fff" font-size="20" font-weight="800" text-anchor="middle">${total}</text>
          <text x="60" y="72" fill="#8b8397" font-size="9" text-anchor="middle">${escapeHtml(t("global_games", "o'yin"))}</text></svg>`;
        if (legendEl) legendEl.innerHTML = dist.map((d, i) =>
            `<div class="gl-leg"><i style="background:${GL_PAL[i % GL_PAL.length]};color:${GL_PAL[i % GL_PAL.length]}"></i>${escapeHtml(d.mode)}<b>${Math.round(d.n / total * 100)}%</b></div>`).join("");
    }
    function glWorldMap(el, nodeCount) {
        if (!el) return;
        const cx = 150, cy = 95, R = 72, D = Math.PI / 180;
        // Parallellar (statik)
        let parallels = "";
        for (const lat of [-60, -30, 0, 30, 60]) {
            const rx = R * Math.cos(lat * D), ry = rx * 0.30, yy = cy - R * Math.sin(lat * D);
            const w = lat === 0 ? 1.2 : 0.7, op = lat === 0 ? 0.55 : 0.26;
            parallels += `<ellipse cx="${cx}" cy="${yy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" stroke="rgba(34,211,238,${op})" stroke-width="${w}"/>`;
        }
        // Meridianlar — aylanuvchi guruh (globus aylanayotgandek)
        let meridians = "";
        for (const lon of [0, 36, 72, 108, 144]) {
            const rx = R * Math.abs(Math.cos(lon * D));
            meridians += `<ellipse cx="${cx}" cy="${cy}" rx="${(rx || 0.5).toFixed(1)}" ry="${R}" fill="none" stroke="rgba(168,85,247,0.28)" stroke-width="0.7"/>`;
        }
        // Nuqtalar
        const geo = [[35, -40], [50, 25], [18, 65], [-22, 15], [42, -10], [-8, 48]];
        const n = Math.max(3, Math.min(geo.length, nodeCount || 5));
        const pts = geo.slice(0, n).map(([la, lo]) => [cx + R * Math.cos(la * D) * Math.sin(lo * D), cy - R * Math.sin(la * D)]);
        const hub = [cx, cy - 6];
        // Bog'lovchi yoylar + ular bo'ylab yuruvchi ma'lumot pulsi
        const arcs = pts.map((d, i) => {
            const mx = (d[0] + hub[0]) / 2, my = Math.min(d[1], hub[1]) - 20;
            const path = `M${d[0].toFixed(1)} ${d[1].toFixed(1)} Q${mx.toFixed(0)} ${my.toFixed(0)} ${hub[0]} ${hub[1]}`;
            return `<path id="glarc${i}" d="${path}" fill="none" stroke="rgba(34,211,238,.28)" stroke-width="0.8"/>
              <circle r="1.8" fill="#7dffff"><animateMotion dur="${(2.4 + i * 0.4).toFixed(1)}s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="linear"><mpath href="#glarc${i}"/></animateMotion><animate attributeName="opacity" values="0;1;1;0" dur="${(2.4 + i * 0.4).toFixed(1)}s" repeatCount="indefinite"/></circle>`;
        }).join("");
        // Nuqta + tarqaluvchi halqa (pulse ring)
        const nodes = pts.map((d, i) => {
            const c = GL_PAL[i % 3];
            return `<circle cx="${d[0].toFixed(1)}" cy="${d[1].toFixed(1)}" r="3.5" fill="${c}" style="filter:drop-shadow(0 0 6px ${c})"/>
              <circle cx="${d[0].toFixed(1)}" cy="${d[1].toFixed(1)}" fill="none" stroke="${c}" stroke-width="1">
                <animate attributeName="r" values="3;13" dur="2.2s" begin="${(i * 0.35).toFixed(2)}s" repeatCount="indefinite"/>
                <animate attributeName="opacity" values="0.7;0" dur="2.2s" begin="${(i * 0.35).toFixed(2)}s" repeatCount="indefinite"/>
              </circle>`;
        }).join("");
        el.innerHTML = `<svg viewBox="0 0 300 190" preserveAspectRatio="xMidYMid meet">
          <defs>
            <radialGradient id="glAtmo"><stop offset="55%" stop-color="transparent"/><stop offset="88%" stop-color="rgba(34,211,238,.18)"/><stop offset="100%" stop-color="transparent"/></radialGradient>
            <radialGradient id="glSphere" cx="38%" cy="32%"><stop offset="0" stop-color="rgba(124,58,237,.28)"/><stop offset="60%" stop-color="rgba(20,14,40,.55)"/><stop offset="100%" stop-color="rgba(6,5,16,.85)"/></radialGradient>
            <linearGradient id="glSweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#22d3ee" stop-opacity="0"/><stop offset="100%" stop-color="#22d3ee" stop-opacity=".5"/></linearGradient>
          </defs>
          <circle cx="${cx}" cy="${cy}" r="${R + 10}" fill="url(#glAtmo)"/>
          <circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#glSphere)"/>
          <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="rgba(34,211,238,.6)" stroke-width="1.3" style="filter:drop-shadow(0 0 7px rgba(34,211,238,.55))"/>
          ${parallels}
          <g>${meridians}<animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="26s" repeatCount="indefinite"/></g>
          <g opacity="0.5"><line x1="${cx}" y1="${cy}" x2="${cx + R}" y2="${cy}" stroke="url(#glSweep)" stroke-width="2"><animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="4s" repeatCount="indefinite"/></line></g>
          ${arcs}
          ${nodes}
        </svg>`;
    }

    function glCountUp(el, target) {
        if (!el) return;
        const dur = 900, t0 = performance.now(), from = 0;
        const step = (now) => {
            const p = Math.min(1, (now - t0) / dur);
            const val = Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3)));
            el.textContent = val.toLocaleString("en-US");
            if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }
    function glSpark(el, vals) {
        if (!el) return;
        const w = 120, h = 22, max = Math.max(1, ...vals), min = Math.min(...vals);
        const rng = Math.max(1, max - min);
        const pts = vals.map((v, i) => [i * (w / (vals.length - 1)), h - 2 - (h - 4) * (v - min) / rng]);
        const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
        el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="${line}" fill="none" stroke="#4ade80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 0 3px rgba(74,222,128,.6))"/><circle cx="${pts[pts.length - 1][0].toFixed(1)}" cy="${pts[pts.length - 1][1].toFixed(1)}" r="2.5" fill="#fff"/></svg>`;
    }
    function glTrend(el, delta) {
        if (!el) return;
        if (delta > 0) { el.textContent = "+" + delta; el.classList.remove("zero"); }
        else { el.textContent = "0"; el.classList.add("zero"); }
    }
    function glBrain(el) {
        if (!el || el.dataset.done) return; el.dataset.done = "1";
        const nodes = [[48, 20], [26, 40], [70, 40], [18, 66], [48, 54], [80, 66], [34, 84], [64, 84], [48, 74]];
        const links = [[0, 1], [0, 2], [1, 4], [2, 4], [1, 3], [2, 5], [4, 6], [4, 7], [3, 6], [5, 7], [6, 8], [7, 8], [4, 8]];
        const syn = links.map((l) => `<line class="gl-syn" x1="${nodes[l[0]][0]}" y1="${nodes[l[0]][1]}" x2="${nodes[l[1]][0]}" y2="${nodes[l[1]][1]}" stroke="rgba(232,121,249,.5)" stroke-width="1"/>`).join("");
        const nd = nodes.map((n, i) => `<circle class="gl-neuron" style="animation-delay:${(i * 0.2).toFixed(1)}s" cx="${n[0]}" cy="${n[1]}" r="${i === 4 ? 5 : 3.2}" fill="${i === 4 ? "#f0abfc" : "#c084fc"}"/>`).join("");
        el.innerHTML = `<svg viewBox="0 0 96 100"><g>${syn}</g><g style="filter:drop-shadow(0 0 4px rgba(232,121,249,.8))">${nd}</g></svg>`;
    }
    let glTermTimer = null;
    function glTerminal(el, lines) {
        if (!el) return;
        if (glTermTimer) { clearInterval(glTermTimer); glTermTimer = null; }
        el.innerHTML = "";
        let li = 0, ci = 0, cur = null;
        glTermTimer = setInterval(() => {
            if (li >= lines.length) { clearInterval(glTermTimer); glTermTimer = null; return; }
            if (!cur) { cur = document.createElement("div"); cur.className = "ln"; el.appendChild(cur); }
            const txt = lines[li];
            cur.textContent = txt.slice(0, ci + 1);
            ci++;
            if (ci >= txt.length) { li++; ci = 0; cur = null; }
        }, 22);
    }
    function glAgo(sec) {
        if (sec < 60) return t("global_ago_now", "hozir");
        const m = Math.floor(sec / 60);
        if (m < 60) return m + " " + t("global_ago_min", "daq oldin");
        const h = Math.floor(m / 60);
        if (h < 24) return h + " " + t("global_ago_hour", "soat oldin");
        return Math.floor(h / 24) + " " + t("global_ago_day", "kun oldin");
    }

    function renderGlobalWalletDaily() {
        const numf = (n) => { try { return Number(n || 0).toLocaleString("en-US"); } catch (e) { return String(n); } };
        const pc = (typeof profileCache !== "undefined" && profileCache) ? profileCache : null;
        if (!pc || !pc.profile) return;
        // Hamyon
        const sd = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        sd("gl-w-dollar", numf(pc.profile.dollar));
        sd("gl-w-diamond", numf(pc.profile.diamond));
        const vip = pc.vip && pc.vip.active;
        const vipEl = document.getElementById("gl-w-vip");
        if (vipEl) {
            vipEl.classList.toggle("off", !vip);
            sd("gl-w-viptxt", vip ? (pc.vip.days_left + " " + t("label_days_short", "kun")) : t("label_no_vip", "VIP yo'q"));
        }
        // Daily bonus
        const dc = pc.daily_claim || { streak: 0, claimed_today: false, next_streak: 1 };
        const sub = document.getElementById("gl-daily-sub");
        const btn = document.getElementById("gl-daily-btn");
        if (sub) {
            const rewTxt = (dc.next_reward && typeof dailyRewardLabel === "function") ? dailyRewardLabel(dc.next_reward) : "";
            sub.innerHTML = dc.claimed_today
                ? `🔥 ${dc.streak} ${t("global_daily_streak", "kunlik seriya")} · ${t("global_daily_done", "bugun olindi")}`
                : `🔥 ${dc.streak || 0} ${t("global_daily_streak", "kunlik seriya")}${rewTxt ? " · " + escapeHtml(rewTxt) : ""}`;
        }
        if (btn) {
            btn.disabled = !!dc.claimed_today;
            btn.textContent = dc.claimed_today ? t("global_daily_claimed", "✓ Olindi") : t("global_daily_claim", "Olish");
        }
        // Streak strip (7 kun)
        const strip = document.getElementById("gl-streak");
        if (strip) {
            const cap = 7, streak = dc.streak || 0, todayIdx = dc.claimed_today ? streak : streak + 1;
            let h = "";
            for (let d = 1; d <= cap; d++) {
                const cls = d <= streak ? "done" : (d === todayIdx && !dc.claimed_today ? "today" : "");
                const rew = (typeof dailyRewardForDay === "function") ? dailyRewardForDay(d) : { icon: "🎁" };
                h += `<div class="d ${cls}">${rew.icon || "🎁"}<small>${d}${t("global_daily_d", "-kun")}</small></div>`;
            }
            strip.innerHTML = h;
        }
    }
    let _glDailyWired = false;
    function wireGlobalDaily() {
        if (_glDailyWired) return; _glDailyWired = true;
        const btn = document.getElementById("gl-daily-btn");
        if (!btn) return;
        btn.addEventListener("click", async () => {
            if (btn.disabled) return;
            btn.disabled = true;
            try {
                const res = await api("/treck-webapp/api/claim_daily");
                if (profileCache && profileCache.profile) {
                    profileCache.profile.dollar = res.dollar; profileCache.profile.diamond = res.diamond;
                    profileCache.profile.xp = res.xp; profileCache.profile.level = res.level;
                    profileCache.daily_claim = { streak: res.streak, claimed_today: true, next_streak: res.streak, next_reward: (typeof dailyRewardForDay === "function" ? dailyRewardForDay(res.streak + 1) : null) };
                }
                renderGlobalWalletDaily();
                if (typeof renderUser === "function" && profileCache) renderUser(profileCache);
                toast(tf ? tf("daily_claim_success_v2", { reward: (typeof dailyRewardLabel === "function" ? dailyRewardLabel(res.reward) : ""), streak: res.streak }) : "OK", "success");
                if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
            } catch (e) {
                btn.disabled = false;
                if (e && e.message === "not_subscribed") { toast(t("daily_sub_required", "Kanalga a'zo bo'ling"), "error"); if (tg && tg.openTelegramLink && window.TRECK_CONFIG?.channelUsername) tg.openTelegramLink("https://t.me/" + encodeURIComponent(window.TRECK_CONFIG.channelUsername.replace(/^@/, ""))); }
                else if (e && e.message === "already_claimed") { toast(t("daily_already", "Bugun allaqachon olingan"), "error"); btn.disabled = true; }
                else toast(t("admin_bots_save_err", "Xatolik"), "error");
            }
        });
    }

    async function loadAiInsights() {
        const ai = document.getElementById("gl-ai-lines");
        if (!ai) return;
        try {
            const r = await api("/treck-webapp/api/ai_insights", {});
            if (!r.has_data) {
                ai.innerHTML = `<div class="gl-ai-empty">${escapeHtml(t("global_ai_nodata", "Tahlil uchun avval bir necha o'yin o'ynang."))}</div>`;
                return;
            }
            const act7 = Math.min(100, (r.games_7d || 0) * 12);
            const hasBest = (r.best_rate != null);
            const lines = [
                { l: t("global_ai_winrate", "Umumiy g'alaba"), v: r.win_rate || 0, show: (r.win_rate || 0) + "%" },
                hasBest
                    ? { l: t("global_ai_best", "Eng zo'r rol") + ": " + (r.best_role || "—"), v: r.best_rate, show: r.best_rate + "%" }
                    : { l: t("global_ai_fav", "Favorit rol") + ": " + (r.fav_role || "—"), v: Math.min(100, Math.round((r.fav_games || 0) / Math.max(1, r.total_games) * 100)), show: (r.fav_games || 0) + " " + t("global_games", "o'yin") },
                { l: t("global_ai_active7", "So'nggi 7 kun faollik"), v: act7, show: (r.games_7d || 0) + " " + t("global_games", "o'yin") },
            ];
            // Yuqorida — faqat foizli barlar
            ai.innerHTML = lines.map((x) => `<div class="gl-ai-line"><div class="lbl">${escapeHtml(x.l)} <b>${escapeHtml(x.show)}</b></div><div class="gl-ai-track"><div class="gl-ai-fill" style="width:0"></div></div></div>`).join("");
            requestAnimationFrame(() => ai.querySelectorAll(".gl-ai-fill").forEach((f, i) => { f.style.width = lines[i].v + "%"; }));
            // Mahorat gauge (yarim doira) + daraja + o'rin
            const sk = document.getElementById("gl-ai-skill");
            if (sk && r.skill_label) {
                const pct = r.skill_pct || 0, ang = -90 + pct / 100 * 180;
                sk.innerHTML = `
                  <div class="gl-gauge">
                    <svg viewBox="0 0 120 66">
                      <path d="M10 60 A50 50 0 0 1 110 60" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="9" stroke-linecap="round"/>
                      <path id="gl-gauge-fg" d="M10 60 A50 50 0 0 1 110 60" fill="none" stroke="url(#glGauge)" stroke-width="9" stroke-linecap="round" stroke-dasharray="157" stroke-dashoffset="157" style="transition:stroke-dashoffset 1.1s cubic-bezier(.22,1,.36,1);filter:drop-shadow(0 0 5px var(--violet,#a855f7))"/>
                      <defs><linearGradient id="glGauge" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs>
                      <line x1="60" y1="60" x2="60" y2="20" stroke="#fff" stroke-width="2" stroke-linecap="round" transform="rotate(${ang.toFixed(1)} 60 60)" style="filter:drop-shadow(0 0 4px #fff)"/>
                      <circle cx="60" cy="60" r="4" fill="#fff"/>
                    </svg>
                    <div class="gl-gauge-lbl"><b>${escapeHtml(r.skill_label)}</b><small>${t("global_ai_rank", "O'rin")}: #${(r.rank||0).toLocaleString("en-US")} · ${t("global_ai_top", "top")} ${r.percentile||100}%</small></div>
                  </div>`;
                requestAnimationFrame(() => { const g = document.getElementById("gl-gauge-fg"); if (g) g.style.strokeDashoffset = String(157 - 157 * pct / 100); });
            }
            // Pastda — to'liq "Master Akademiya"
            const coach = document.getElementById("gl-ai-coach");
            if (coach) {
                const chips = (arr, cls) => (arr || []).map((s) => `<span class="gl-chip2 ${cls}">${escapeHtml(s)}</span>`).join("");
                const guides = (r.guides || []).map((g, i) => `
                    <details class="gl-guide"${i === 0 ? " open" : ""}>
                      <summary><span class="gl-guide-role">${escapeHtml(g.role)}</span><span class="gl-guide-n">${g.games} ${t("global_games", "o'yin")}</span></summary>
                      <div class="gl-guide-tip">${escapeHtml(g.tip)}</div>
                    </details>`).join("");
                const lessons = (r.lessons || []).map((l) => `
                    <div class="gl-lesson"><div class="gl-lesson-t">${escapeHtml(l.title)}</div><div class="gl-lesson-x">${escapeHtml(l.text)}</div></div>`).join("");
                const tipHtml = (r.tip || "").split("\n\n").map((p) => `<div>${escapeHtml(p)}</div>`).join("");
                coach.innerHTML = `
                  <div class="gl-acad-head">🎓 ${escapeHtml(t("global_ai_academy", "Master Akademiya"))}</div>
                  <div class="gl-sf">
                    <div class="gl-sf-col"><div class="gl-sf-h gl-sf-str">💪 ${escapeHtml(t("global_ai_strong", "Kuchli tomon"))}</div>${chips(r.strengths, "str")}</div>
                    <div class="gl-sf-col"><div class="gl-sf-h gl-sf-foc">🎯 ${escapeHtml(t("global_ai_focus", "E'tibor ber"))}</div>${chips(r.focus, "foc")}</div>
                  </div>
                  <div class="gl-acad-sub">👑 ${escapeHtml(t("global_ai_master", "Master murabbiy"))} · <b>${escapeHtml(r.tip_role || "")}</b></div>
                  <div class="gl-ai-rec2">${tipHtml}</div>
                  <div class="gl-acad-sub">📚 ${escapeHtml(t("global_ai_yourroles", "Sizning rollaringiz"))}</div>
                  ${guides}
                  <div class="gl-acad-sub">💡 ${escapeHtml(t("global_ai_lessons", "Bugungi darslar"))}</div>
                  ${lessons}`;
            }
            // Terminal — tushunarli, to'liq gaplar bilan
            const favTxt = r.fav_role ? `${r.fav_role} (${r.fav_games} marta)` : "—";
            glTerminal(document.getElementById("gl-term"), [
                t("global_term_scan", "O'yin tarixingiz tahlil qilinmoqda..."),
                `Jami ${r.total_games} o'yin o'ynadingiz, ${r.wins || 0} tasida yutdingiz (${r.win_rate || 0}%).`,
                `Eng ko'p o'ynagan rolingiz: ${favTxt}.`,
                `So'nggi 7 kunda ${r.games_7d} o'yin, ${r.roles_played} xil rolda o'ynadingiz.`,
                t("global_term_ok", "Tahlil tayyor. Master maslahat pastda 👇"),
            ]);
        } catch (e) {
            ai.innerHTML = `<div class="gl-ai-empty">${escapeHtml(t("ourbots_err", "Yuklab bo'lmadi"))}</div>`;
        }
    }

    async function loadAchievements() {
        const grid = document.getElementById("gl-ach-grid");
        try {
            const r = await api("/treck-webapp/api/achievements", {});
            if (!r.has_data) { if (grid) grid.innerHTML = `<div class="gl-empty">${escapeHtml(t("global_ai_nodata", "Avval bir necha o'yin o'ynang."))}</div>`; return; }
            const cnt = document.getElementById("gl-ach-count");
            if (cnt) cnt.textContent = `${r.unlocked}/${r.total_ach}`;
            if (grid) {
                grid.innerHTML = (r.achievements || []).map((a) => `
                    <div class="gl-ach ${a.unlocked ? "on" : "off"}">
                        <div class="gl-ach-ic">${a.icon}</div>
                        <div class="gl-ach-nm">${escapeHtml(a.name)}</div>
                        ${a.unlocked ? `<div class="gl-ach-done">✓</div>` : `<div class="gl-ach-bar"><div style="width:${a.pct}%"></div></div><div class="gl-ach-prog">${a.cur.toLocaleString("en-US")}/${a.goal.toLocaleString("en-US")}</div>`}
                    </div>`).join("");
            }
            // Keyingi level sovg'asi
            const nl = r.next_level;
            const nlp = document.getElementById("gl-nextlvl");
            if (nl && nlp) {
                nlp.hidden = false;
                document.getElementById("gl-nl-ic").textContent = nl.icon || "🎁";
                document.getElementById("gl-nl-t").textContent = `${t("global_nl_title", "Keyingi daraja")} ${nl.level} ${t("global_nl_reward", "sovg'asi")}`;
                document.getElementById("gl-nl-s").textContent = nl.reward;
            }
            // Raqiblar
            const rp = document.getElementById("gl-rivals-panel"), rl = document.getElementById("gl-rivals");
            if (rp && rl) {
                if (r.rivals && r.rivals.length) {
                    rp.hidden = false;
                    rl.innerHTML = r.rivals.map((v) => `
                        <div class="row gl-rv-row">
                            <div class="avw"><img class="av" src="/treck-webapp/avatar/${v.user_id}" alt="" onerror="this.style.visibility='hidden'"></div>
                            <div class="nm">${escapeHtml(v.full_name || "?")}</div>
                            <div class="gl-rv-delta">+${v.delta} <span>✅</span></div>
                        </div>`).join("");
                } else {
                    rp.hidden = false;
                    rl.innerHTML = `<div class="gl-empty">👑 ${escapeHtml(t("global_rv_top", "Siz eng cho'qqidasiz!"))}</div>`;
                }
            }
        } catch (e) {
            if (grid) grid.innerHTML = `<div class="gl-empty">${escapeHtml(t("ourbots_err", "Yuklab bo'lmadi"))}</div>`;
        }
    }

    async function loadGlobal() {
        const num = (n) => { try { return Number(n).toLocaleString("en-US"); } catch (e) { return String(n); } };
        glBrain(document.getElementById("gl-brain"));
        renderGlobalWalletDaily();
        wireGlobalDaily();
        loadAchievements();
        // Hero — joriy profildan (ring, avatar, level)
        try {
            const pc = (typeof profileCache !== "undefined" && profileCache) ? profileCache : null;
            if (pc && pc.profile) {
                const lvl = pc.profile.level || 1;
                const xpIn = (pc.profile.xp || 0) % 500;
                const pct = Math.min(100, Math.round(xpIn / 500 * 100));
                const ring = document.getElementById("gl-ring-fg");
                if (ring) ring.style.strokeDashoffset = String(327 - 327 * pct / 100);
                const lv = document.getElementById("gl-hero-lvl"); if (lv) lv.textContent = "LVL " + lvl;
                const nm = document.getElementById("gl-hero-name"); if (nm && pc.user) nm.textContent = pc.user.full_name || "TRECK MAFIYA";
                const av = document.getElementById("gl-hero-av"); if (av && pc.user) { av.src = "/treck-webapp/avatar/" + pc.user.user_id; av.onerror = () => { av.style.visibility = "hidden"; }; }
                const rb = document.getElementById("gl-rankbar");
                if (rb) {
                    rb.hidden = false;
                    document.getElementById("gl-rank-cur").textContent = "LVL " + lvl;
                    document.getElementById("gl-rank-nxt").textContent = "LVL " + (lvl + 1);
                    requestAnimationFrame(() => { const f = document.getElementById("gl-rank-fill"); if (f) f.style.width = pct + "%"; });
                }
            }
        } catch (e) {}
        // 1) Umumiy statistika + top + grafik + donut + AI
        try {
            const r = await api("/treck-webapp/api/global_overview", {});
            glCountUp(document.getElementById("gl-st-players"), r.total_players || 0);
            glCountUp(document.getElementById("gl-st-live"), r.live_games || 0);
            glCountUp(document.getElementById("gl-st-online"), (r.online != null ? r.online : r.players_in_game) || 0);
            glCountUp(document.getElementById("gl-st-games"), r.total_games || 0);
            glTrend(document.getElementById("gl-tr-players"), r.players_today || 0);
            glTrend(document.getElementById("gl-tr-games"), r.games_today || 0);
            if (r.activity && r.activity.length) {
                glSpark(document.getElementById("gl-spark-players"), r.activity.map((a) => a.n));
                glSpark(document.getElementById("gl-spark-games"), r.activity.map((a) => a.n));
            }
            // So'nggi faoliyat tasmasi
            const rb = document.getElementById("gl-recent-body");
            if (rb) {
                const modeIc = { classic: "🎭", "classic:vs": "⚔️", sherif: "🤠" };
                rb.innerHTML = (r.recent && r.recent.length)
                    ? r.recent.map((g) => {
                        const stTxt = g.status === "active" ? t("global_st_active", "ketyapti") : g.status === "upcoming" ? t("global_st_wait", "kutilmoqda") : t("global_st_done", "tugadi");
                        return `<div class="gl-rec">
                            <div class="ic">${modeIc[g.mode] || "🎮"}</div>
                            <div class="tx"><div class="tt">${escapeHtml(g.title || "—")}</div><div class="sb">${escapeHtml(g.mode || "classic")} · <span class="st ${g.status}">${escapeHtml(stTxt)}</span></div></div>
                            <div class="ago">${escapeHtml(glAgo(g.ago || 0))}</div>
                        </div>`;
                    }).join("")
                    : `<div class="gl-empty">${escapeHtml(t("efir_none", "Hozircha o'yin yo'q"))}</div>`;
            }
            // AI terminal — haqiqiy sonlardan
            glTerminal(document.getElementById("gl-term"), [
                t("global_term_scan", "Tarmoq skaner qilinmoqda...") ,
                `${t("global_term_players", "Faol o'yinchilar")}: ${r.total_players || 0}`,
                `${t("global_term_live", "Jonli o'yinlar")}: ${r.live_games || 0} · online: ${(r.online || 0)}`,
                `${t("global_term_today", "Bugun")}: +${r.players_today || 0} ${t("global_stat_players", "o'yinchi")}, +${r.games_today || 0} ${t("global_games", "o'yin")}`,
                t("global_term_ok", "Barcha tizimlar barqaror. Buyruq kutilmoqda_"),
            ]);

            const me = document.getElementById("gl-hero-me");
            if (me) {
                me.innerHTML = r.me
                    ? `<span class="chip">🏆 <b>#${num(r.me.rank)}</b> ${escapeHtml(t("global_stat_rank", "o'rin"))}</span>
                       <span class="chip">✅ <b>${num(r.me.wins)}</b> ${escapeHtml(t("global_wins", "g'alaba"))}</span>
                       <span class="chip">🎮 <b>${num(r.me.games_count)}</b> ${escapeHtml(t("global_games", "o'yin"))}</span>`
                    : "";
            }
            if (r.activity && r.activity.length) glActivityChart(document.getElementById("gl-activity"), r.activity);
            if (r.dist && r.dist.length) glDonut(document.getElementById("gl-donut"), document.getElementById("gl-donut-legend"), r.dist);
            glWorldMap(document.getElementById("gl-map"), r.active_games || r.live_games);
            const mc = document.getElementById("gl-map-count"); if (mc) mc.textContent = (r.live_games || 0) + " " + t("efir_active", "faol");

            loadAiInsights();

            const tb = document.getElementById("gl-top-body");
            if (tb) {
                tb.innerHTML = (r.top && r.top.length)
                    ? r.top.map((p) => `
                        <div class="gl-top-row r${p.rank}${p.is_me ? " me" : ""}">
                            <div class="rk">${p.rank}</div>
                            <div class="av-wrap">
                                ${p.user_id ? `<img class="av" src="/treck-webapp/avatar/${p.user_id}" alt="" onerror="this.style.visibility='hidden'">` : `<div class="av"></div>`}
                                <span class="on-dot ${p.online ? "on" : "off"}"></span>
                            </div>
                            <div class="nm">${escapeHtml(p.full_name || "?")}${p.level ? `<span class="lvl-chip">LVL ${p.level}</span>` : ""}</div>
                            <div class="w">✅ ${num(p.wins)}</div>
                        </div>`).join("")
                    : `<div class="gl-empty">${escapeHtml(t("leaderboard_empty", "Hali reyting yo'q"))}</div>`;
                const onCnt = (r.top || []).filter((p) => p.online).length;
                const oc = document.getElementById("gl-crew-online");
                if (oc) oc.textContent = onCnt ? `${onCnt} ${t("global_online_now", "online")}` : "";
            }
        } catch (e) {
            const tb = document.getElementById("gl-top-body");
            if (tb) tb.innerHTML = `<div class="gl-empty">${escapeHtml(t("ourbots_err", "Yuklab bo'lmadi"))}</div>`;
        }
    }

    async function loadLeaderboard(category) {
        const box = document.getElementById("lb-container");
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/leaderboard", { category: category });
            leaderboardLoaded = true;
            if (!res.leaderboard.length) {
                box.innerHTML = `<div class="lb-empty">${t("leaderboard_empty")}</div>`;
                return;
            }
            const icon = LB_ICONS[category] || "";
            box.innerHTML = "";

            const top3 = res.leaderboard.filter((r) => r.rank <= 3);
            const rest = res.leaderboard.filter((r) => r.rank > 3);

            if (top3.length) {
                const podium = document.createElement("div");
                podium.className = "lb-podium";
                const order = [2, 1, 3];
                podium.innerHTML = order.map((rank) => {
                    const row = top3.find((r) => r.rank === rank);
                    if (!row) return `<div class="lb-podium-spot lb-podium-empty"></div>`;
                    const medal = rank === 1 ? "🥇" : rank === 2 ? "🥈" : "🥉";
                    const crown = rank === 1 ? `<div class="lb-crown">👑</div>` : "";
                    return `
                        <div class="lb-podium-spot lb-podium-${rank}${row.is_me ? " me" : ""}">
                            ${crown}
                            <div class="lb-podium-avatar">${row.user_id ? `<img src="/treck-webapp/avatar/${row.user_id}" alt="" onerror="this.remove();">` : ""}</div>
                            <div class="lb-podium-medal">${medal}</div>
                            <div class="lb-podium-name">${escapeHtml(row.full_name)}</div>
                            <div class="lb-podium-value">${fmt(row[category])} ${icon}</div>
                            <div class="lb-podium-bar"></div>
                        </div>
                    `;
                }).join("");
                box.appendChild(podium);
            }

            rest.forEach((row) => {
                const el = document.createElement("div");
                el.className = "lb-row" + (row.is_me ? " me" : "");
                el.innerHTML = `
                    <div class="lb-rank">${row.rank}</div>
                    <div class="lb-avatar">${row.user_id ? `<img src="/treck-webapp/avatar/${row.user_id}" alt="" onerror="this.remove();">` : ""}</div>
                    <div class="lb-name">${escapeHtml(row.full_name)}</div>
                    <div class="lb-value">${fmt(row[category])} ${icon}</div>
                `;
                box.appendChild(el);
            });
        } catch (e) {
            box.innerHTML = '<div class="lb-empty">' + t("toast_load_error") + '</div>';
        }
    }

    /* ---------------- history ---------------- */
    let historyLoaded = false;

    /* ---------------- support chat (foydalanuvchi) ---------------- */
    let supportChatTimer = null;
    let supportChatLastId = 0;

    function renderSupportMessages(messages, append) {
        const box = document.getElementById("support-chat-messages");
        if (!append) box.innerHTML = "";
        if (!messages.length && !append && supportChatLastId === 0) {
            box.innerHTML = `<div class="support-chat-empty">${escapeHtml(t("webapp_support_empty_hint"))}</div>`;
            return;
        }
        if (messages.length) {
            const emptyHint = box.querySelector(".support-chat-empty");
            if (emptyHint) emptyHint.remove();
        }
        messages.forEach((m) => {
            if (m.id <= supportChatLastId) return;
            supportChatLastId = Math.max(supportChatLastId, m.id);
            const el = document.createElement("div");
            el.className = "support-msg " + (m.is_from_admin ? "theirs" : "mine");
            const img = m.image_url ? `<img class="support-msg-img" src="${escapeHtml(m.image_url)}" alt="" onclick="window.open(this.src,'_blank')">` : "";
            const ticks = !m.is_from_admin ? `<i class="fa-solid ${m.is_read ? "fa-check-double read" : "fa-check"} support-msg-ticks${m.is_read ? " read" : ""}"></i>` : "";
            el.innerHTML = `${img}${m.text ? escapeHtml(m.text) : ""}<span class="support-msg-time">${escapeHtml((m.date || "").split(" ").pop())}${ticks}</span>`;
            box.appendChild(el);
            if (m.is_from_admin) updateSupportChatHeader(m.admin_user_id, m.admin_name);
        });
        box.scrollTop = box.scrollHeight;
    }

    function updateSupportChatHeader(adminUserId, adminName) {
        const header = document.getElementById("support-chat-header");
        const messagesBox = document.getElementById("support-chat-messages");
        if (!adminUserId) { header.style.display = "none"; return; }
        header.style.display = "";
        header.innerHTML = `
            <img class="admin-support-customer-avatar" src="/treck-webapp/avatar/${adminUserId}" alt="" onerror="this.style.display='none';">
            <div class="admin-support-customer-info">
                <div class="admin-support-customer-name">🎧 ${escapeHtml(adminName || t("support_operator_fallback"))}</div>
            </div>
        `;
        if (messagesBox) setChatWallpaper(messagesBox, tgUser && tgUser.id);
    }

    async function loadSupportChatHistory() {
        try {
            const res = await api("/treck-webapp/api/support_history");
            supportChatLastId = 0;
            renderSupportMessages(res.messages || [], false);
            refreshSupportFabBadge();
        } catch (e) { /* jim */ }
    }

    async function pollSupportChat() {
        try {
            const res = await api("/treck-webapp/api/support_history");
            renderSupportMessages((res.messages || []).filter((m) => m.id > supportChatLastId), true);
        } catch (e) { /* jim */ }
    }

    function startSupportChatPolling() {
        loadSupportChatHistory();
        if (supportChatTimer) clearInterval(supportChatTimer);
        supportChatTimer = setInterval(pollSupportChat, 4000);
    }
    function stopSupportChatPolling() {
        if (supportChatTimer) clearInterval(supportChatTimer);
        supportChatTimer = null;
    }

    function setupSupportChat() {
        const input = document.getElementById("support-chat-input");
        const sendBtn = document.getElementById("support-chat-send-btn");
        const photoBtn = document.getElementById("support-chat-photo-btn");
        const photoInput = document.getElementById("support-chat-photo-input");
        const clearBtn = document.getElementById("support-chat-clear-btn");

        const messagesBox = document.getElementById("support-chat-messages");
        messagesBox.style.backgroundSize = "cover";
        messagesBox.style.backgroundPosition = "center";
        messagesBox.style.backgroundRepeat = "no-repeat";
        setChatWallpaper(messagesBox, tgUser && tgUser.id);

        clearBtn.addEventListener("click", async () => {
            if (!(await tgConfirm(t("webapp_support_clear_confirm")))) return;
            try {
                await api("/treck-webapp/api/support_clear_chat", {});
                supportChatLastId = 0;
                renderSupportMessages([], false);
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });
        const send = async (imageUrl) => {
            const text = input.value.trim();
            if (!text && !imageUrl) return;
            input.value = "";
            input.style.height = "auto";
            try {
                const res = await api("/treck-webapp/api/support_send", { text, image_url: imageUrl || "" });
                const toRender = res.auto_reply ? [res.message, res.auto_reply] : [res.message];
                renderSupportMessages(toRender, true);
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        };
        sendBtn.addEventListener("click", () => send());
        input.addEventListener("input", () => {
            input.style.height = "auto";
            input.style.height = input.scrollHeight + "px";
        });
        photoBtn.addEventListener("click", () => photoInput.click());
        photoInput.addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            photoBtn.classList.add("uploading");
            try {
                const url = await uploadSupportImage(file);
                await send(url);
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                photoBtn.classList.remove("uploading");
                e.target.value = "";
            }
        });
    }

    async function loadHistory() {
        const box = document.getElementById("history-container");
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/history");
            historyLoaded = true;
            if (!res.history.length) {
                box.innerHTML = `<div class="hist-empty">${t("webapp_history_empty")}</div>`;
                return;
            }
            box.innerHTML = "";
            const typeIcon = { dollar: "💵", diamond: "💎" };
            const reasonMap = { admin: t("webapp_history_reason_admin"), webapp: t("webapp_history_reason_webapp") };
            res.history.forEach((row) => {
                const isIn = row.direction === "in";
                const el = document.createElement("div");
                el.className = "hist-row";
                const idLine = [
                    row.counterparty_username ? "@" + row.counterparty_username : null,
                    row.counterparty_user_id ? "ID: " + row.counterparty_user_id : null,
                ].filter(Boolean).join(" · ");
                const reason = row.caption ? (reasonMap[row.caption] || row.caption) : "";
                const initial = (row.counterparty || "?").trim().charAt(0).toUpperCase() || "?";
                const avatarHtml = row.counterparty_user_id
                    ? `<img src="/treck-webapp/avatar/${row.counterparty_user_id}" alt="" onerror="var p=this.parentElement; this.remove(); if(p) p.textContent='${escapeHtml(initial)}';">`
                    : escapeHtml(initial);
                el.innerHTML = `
                    <div class="hist-avatar">${avatarHtml}</div>
                    <div class="hist-info">
                        <div class="hist-role">
                            <span class="hist-dir ${isIn ? "win" : "lose"}"><i class="fa-solid ${isIn ? "fa-arrow-down" : "fa-arrow-up"}"></i></span>
                            ${isIn ? t("webapp_history_received") : t("webapp_history_sent")} — ${escapeHtml(row.counterparty)}
                        </div>
                        ${idLine ? `<div class="hist-id">${escapeHtml(idLine)}</div>` : ""}
                        <div class="hist-meta">${escapeHtml(row.date)}${reason ? " · " + escapeHtml(reason) : ""}</div>
                    </div>
                    <div class="hist-badge ${isIn ? "win" : "lose"}">${isIn ? "+" : "-"}${fmt(row.amount)} ${typeIcon[row.type] || ""}</div>
                `;
                box.appendChild(el);
            });
        } catch (e) {
            box.innerHTML = '<div class="hist-empty">' + t("toast_load_error") + '</div>';
        }
    }

    /* ---------------- group settings ---------------- */
    let groupsLoaded = false;
    let premiumTopLoaded = false;

    async function loadGroups() {
        try {
            const res = await api("/treck-webapp/api/my_groups");
            groupsLoaded = true;
            const sel = document.getElementById("group-select");
            sel.innerHTML = "";
            if (!res.groups.length) {
                sel.innerHTML = '<option>' + t("groups_not_found") + '</option>';
                return;
            }
            res.groups.forEach((g) => {
                const opt = document.createElement("option");
                opt.value = g.chat_id;
                opt.textContent = g.title;
                sel.appendChild(opt);
            });
            sel.addEventListener("change", () => loadGroupSettings(sel.value));
            currentGroupChatId = res.groups[0].chat_id;
            loadGroupSettings(currentGroupChatId);
        } catch (e) {
            toast(t("toast_groups_load_error"), "error");
        }
    }

    async function loadGroupSettings(chatId) {
        currentGroupChatId = chatId;
        loadGroupPremium(chatId);
        const weaponsBox = document.getElementById("group-weapons-container");
        const moreBox = document.getElementById("group-more-container");
        weaponsBox.innerHTML = '<div class="skeleton-list"></div>';
        moreBox.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/group_settings", { chat_id: Number(chatId) });
            weaponsBox.innerHTML = "";
            res.weapons.forEach((w) => {
                const row = document.createElement("div");
                row.className = "toggle-row";
                row.innerHTML = `<span class="toggle-label">${escapeHtml(w.label)}</span><span class="toggle-switch${w.on ? " on" : ""}"></span>`;
                const sw = row.querySelector(".toggle-switch");
                sw.addEventListener("click", () => toggleGroupField("weapons", w.field, sw));
                weaponsBox.appendChild(row);
            });
            moreBox.innerHTML = "";
            res.more.forEach((m) => {
                const row = document.createElement("div");
                row.className = "toggle-row";
                row.innerHTML = `<span class="toggle-label">${escapeHtml(m.label)}</span><span class="toggle-switch${m.on ? " on" : ""}"></span>`;
                const sw = row.querySelector(".toggle-switch");
                sw.addEventListener("click", () => toggleGroupField("more", m.field, sw));
                moreBox.appendChild(row);
            });
        } catch (e) {
            weaponsBox.innerHTML = '<div class="hist-empty">' + t("toast_load_error") + '</div>';
            moreBox.innerHTML = "";
        }
    }

    async function toggleGroupField(groupKey, field, sw) {
        sw.style.pointerEvents = "none";
        try {
            const res = await api("/treck-webapp/api/group_toggle", { chat_id: Number(currentGroupChatId), group: groupKey, field: field });
            sw.classList.toggle("on", res.on);
            if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred("light");
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        } finally {
            sw.style.pointerEvents = "";
        }
    }

    async function loadGroupPremium(chatId) {
        const box = document.getElementById("group-premium-container");
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/group_premium_status", { chat_id: Number(chatId) });
            const statusLine = res.is_premium
                ? `<div class="premium-status on">⭐ ${t("webapp_premium_active")} (${tf("webapp_premium_days_left", { days: res.days_left })})</div>`
                : `<div class="premium-status off">${t("webapp_premium_inactive")}</div>`;
            box.innerHTML = `
                ${statusLine}
                <div class="premium-balance-row">💎 ${t("webapp_premium_balance")}: <b>${res.balance}</b></div>
                <div class="premium-gsend-hint">${t("webapp_premium_gsend_hint")}</div>
                <div class="premium-buy-row">
                    <button type="button" class="sub-cta" id="premium-buy-week">${tf("webapp_premium_buy_week", { price: res.prices.week })}</button>
                    <button type="button" class="sub-cta" id="premium-buy-month">${tf("webapp_premium_buy_month", { price: res.prices.month })}</button>
                </div>
            `;
            document.getElementById("premium-buy-week").addEventListener("click", (e) => buyGroupPremium("week", e.target));
            document.getElementById("premium-buy-month").addEventListener("click", (e) => buyGroupPremium("month", e.target));
        } catch (e) {
            box.innerHTML = '<div class="hist-empty">' + t("toast_load_error") + '</div>';
        }
    }

    async function buyGroupPremium(period, btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = "...";
        try {
            await api("/treck-webapp/api/buy_group_premium", { chat_id: Number(currentGroupChatId), period: period });
            toast(t("toast_premium_bought"), "success");
            if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
            loadGroupPremium(currentGroupChatId);
        } catch (e) {
            const msg = e.message === "not_enough_balance" ? t("toast_premium_not_enough") : t("toast_generic_error");
            toast(msg, "error");
            btn.disabled = false;
            btn.textContent = oldText;
        }
    }

    function setupPremiumTopLangSelect() {
        const sel = document.getElementById("premium-top-lang-select");
        if (sel.dataset.ready) return;
        sel.dataset.ready = "1";
        const allOpt = document.createElement("option");
        allOpt.value = "";
        allOpt.textContent = t("webapp_premium_all_langs", "🌐 Barcha tillar");
        sel.appendChild(allOpt);
        LANGUAGES.forEach((l) => {
            const opt = document.createElement("option");
            opt.value = l.code;
            opt.textContent = l.label;
            sel.appendChild(opt);
        });
        sel.addEventListener("change", () => loadPremiumTop(sel.value));
    }

    async function loadPremiumTop(langFilter) {
        setupPremiumTopLangSelect();
        const box = document.getElementById("premium-top-container");
        box.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/premium_groups_top", langFilter ? { lang: langFilter } : {});
            if (!res.groups.length) {
                box.innerHTML = '<div class="hist-empty">' + t("webapp_premium_top_empty") + '</div>';
                return;
            }
            box.innerHTML = "";
            res.groups.forEach((g, i) => {
                const row = document.createElement("div");
                row.className = "premium-top-row";
                row.innerHTML = `
                    <span class="premium-top-rank">${i + 1}.</span>
                    <span class="premium-top-title">${escapeHtml(g.title)}</span>
                    <span class="premium-top-balance">💎 ${g.balance}</span>
                    ${g.invite_link ? `<a href="${g.invite_link}" target="_blank" class="premium-top-join"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ""}
                `;
                box.appendChild(row);
            });
        } catch (e) {
            box.innerHTML = '<div class="hist-empty">' + t("toast_load_error") + '</div>';
        }
    }

    /* ---------------- geroy ---------------- */
    const ITEM_ICONS = {
        himoya: "🛡", hujjat: "📁", qotildan_himoya: "🔪",
        osishdan_himoya: "⚖️", miltiq: "😀", doridan_himoya: "➕",
        maska: "🎭", slip_himoya: "🪤", geroy_himoya: "🔰",
    };
    const ITEM_LABEL_KEYS = {
        himoya: "item_himoya", hujjat: "item_hujjat", qotildan_himoya: "item_qotildan_himoya",
        osishdan_himoya: "item_osishdan_himoya", miltiq: "item_miltiq", doridan_himoya: "item_doridan_himoya",
        maska: "item_maska", slip_himoya: "item_slip_himoya", geroy_himoya: "item_geroy_himoya",
    };
    function getItemLabels() {
        const out = {};
        Object.keys(ITEM_ICONS).forEach((field) => {
            out[field] = ITEM_ICONS[field] + " " + t(ITEM_LABEL_KEYS[field]);
        });
        return out;
    }

    async function loadGeroy() {
        const box = document.getElementById("geroy-container");
        try {
            const res = await api("/treck-webapp/api/geroy_status");
            geroyLoaded = true;
            renderGeroy(res);
        } catch (e) {
            box.innerHTML = '<div class="hist-empty">' + t("toast_load_error") + '</div>';
        }
    }

    function renderGeroy(res) {
        const box = document.getElementById("geroy-container");
        if (!res.has_geroy) {
            box.innerHTML = `
                <div class="panel geroy-empty-card">
                    <img class="geroy-empty-img" src="/treck-webapp/assets/geroy-avatar.svg" alt="Hero">
                    <div class="sub-title">${t("webapp_geroy_no_hero")}</div>
                    <div class="sub-desc">Shaxsiy Geroy sotib olib, jangda ishlatishingiz mumkin</div>
                    <div class="geroy-buy-row">
                        <button class="sub-cta" id="geroy-buy-diamond">💎 ${res.diamond_price} ${t("label_via")}</button>
                        <button class="sub-cta stars" id="geroy-buy-stars">⭐️ ${res.stars_price} ${t("label_via")}</button>
                    </div>
                </div>
            `;
            box.querySelector("#geroy-buy-diamond").addEventListener("click", (e) => buyGeroy(e.target));
            box.querySelector("#geroy-buy-stars").addEventListener("click", (e) => buyGeroyWithStars(e.target));
            return;
        }
        const g = res.geroy;
        box.innerHTML = `
            <div class="panel geroy-card">
                <div class="geroy-header">
                    <div class="geroy-avatar geroy-avatar-editable" id="geroy-avatar-upload">
                        <img src="${g.photo_url || "/treck-webapp/assets/geroy-avatar.svg"}" alt="Hero">
                        <span class="geroy-avatar-edit-badge">📷</span>
                    </div>
                    <input type="file" id="geroy-photo-input" accept="image/*" style="display:none;">
                    <div>
                        <h3 class="geroy-header-name">${escapeHtml(g.name)}</h3>
                        <span class="geroy-header-level">${tf("geroy_level", { level: g.level })}</span>
                    </div>
                </div>
                <div class="geroy-stats-grid">
                    <div class="geroy-stat"><b>${g.patron}/10</b><span>${t("geroy_charge")}</span></div>
                    <div class="geroy-stat"><b>${g.himoya}/${g.max_himoya}</b><span>${t("item_himoya")}</span></div>
                    <div class="geroy-stat"><b>${fmt(g.ball)}</b><span>${t("geroy_ball_label")}</span></div>
                    <div class="geroy-stat"><b>${fmt(g.next_level_ball)}</b><span>${t("geroy_next_level")}</span></div>
                </div>
                <div class="geroy-action-row">
                    <button class="geroy-action-btn" id="geroy-reload"><span class="gab-icon">🩸</span><span class="gab-label">${t("webapp_geroy_reload")}</span><span class="gab-price">${fmt(g.reload_price)} $</span></button>
                    <button class="geroy-action-btn" id="geroy-shield"><span class="gab-icon">🛡</span><span class="gab-label">${t("item_himoya")}</span><span class="gab-price">${fmt(g.shield_price)} $</span></button>
                    <button class="geroy-action-btn" id="geroy-ball"><span class="gab-icon">➕</span><span class="gab-label">${t("geroy_ball_action")}</span><span class="gab-price">${g.ball_price} 💎</span></button>
                </div>
                <div class="geroy-name-input">
                    <input type="text" id="geroy-name-input" placeholder="${tf("geroy_name_placeholder", { price: fmt(g.name_price) })}" maxlength="60">
                    <button class="sub-cta" id="geroy-rename">${t("btn_change")}</button>
                </div>
            </div>
        `;
        box.querySelector("#geroy-reload").addEventListener("click", (e) => geroyAction("reload", e.target));
        box.querySelector("#geroy-shield").addEventListener("click", (e) => geroyAction("shield", e.target));
        box.querySelector("#geroy-ball").addEventListener("click", (e) => geroyAction("ball", e.target));
        box.querySelector("#geroy-rename").addEventListener("click", (e) => {
            const name = document.getElementById("geroy-name-input").value;
            geroyAction("rename", e.target, { name });
        });

        const photoInput = document.getElementById("geroy-photo-input");
        box.querySelector("#geroy-avatar-upload").addEventListener("click", () => photoInput.click());
        photoInput.addEventListener("change", async () => {
            const file = photoInput.files[0];
            if (!file) return;
            const avatarBox = document.getElementById("geroy-avatar-upload");
            avatarBox.classList.add("uploading");
            try {
                const photoUrl = await uploadGeroyPhoto(file);
                const res = await api("/treck-webapp/api/geroy_action", { action: "photo", photo_url: photoUrl });
                toast(t("toast_action_done"), "success");
                renderGeroy({ ok: true, has_geroy: true, geroy: res.geroy });
            } catch (e) {
                toast(t("toast_generic_error"), "error");
                avatarBox.classList.remove("uploading");
            }
        });
    }

    async function uploadGeroyPhoto(file) {
        const fd = new FormData();
        fd.append("initData", initData);
        fd.append("file", file);
        const res = await fetch("/treck-webapp/api/support_upload_image", { method: "POST", body: fd });
        const data = await res.json();
        if (!data.ok) throw new Error(data.error || "upload_failed");
        return data.url;
    }

    async function buyGeroy(btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        try {
            const res = await api("/treck-webapp/api/buy_geroy");
            profileCache.profile.diamond = res.profile.diamond;
            renderUser(profileCache);
            toast(t("toast_geroy_bought"), "success");
            loadGeroy();
        } catch (e) {
            const msg = e.message === "not_enough_balance" ? t("toast_not_enough_balance") : t("toast_generic_error");
            toast(msg, "error");
            btn.disabled = false;
        }
    }

    async function buyGeroyWithStars(btn) {
        if (btn.disabled || !tg) return;
        btn.disabled = true;
        try {
            const res = await api("/treck-webapp/api/geroy_invoice");
            tg.openInvoice(res.link, async (status) => {
                btn.disabled = false;
                if (status === "paid") {
                    await confirmInvoice(res);
                    toast(t("toast_geroy_bought"), "success");
                    loadGeroy();
                }
            });
        } catch (e) {
            toast(t("toast_generic_error"), "error");
            btn.disabled = false;
        }
    }

    async function geroyAction(action, btn, extra) {
        if (btn.disabled) return;
        btn.disabled = true;
        try {
            const res = await api("/treck-webapp/api/geroy_action", Object.assign({ action }, extra || {}));
            Object.assign(profileCache.profile, res.profile);
            renderUser(profileCache);
            toast(t("toast_action_done"), "success");
            renderGeroy({ ok: true, has_geroy: true, geroy: res.geroy });
        } catch (e) {
            const msg = e.message === "not_enough_balance" ? t("toast_not_enough_balance") : e.message === "already_max" ? t("toast_already_max") : t("toast_generic_error");
            toast(msg, "error");
        } finally {
            btn.disabled = false;
        }
    }

    /* ---------------- geroy market ---------------- */
    async function confirmAction(msgKey) {
        const msg = t(msgKey);
        return (tg && tg.showConfirm)
            ? await new Promise((resolve) => tg.showConfirm(msg, resolve))
            : window.confirm(msg);
    }

    let geroyTopInited = false;
    function setupGeroyTop() {
        if (geroyTopInited) return;
        geroyTopInited = true;
        document.querySelectorAll("#geroy-top-tabs [data-geroy-top]").forEach((b) => {
            b.addEventListener("click", () => {
                const which = b.dataset.geroyTop;
                document.querySelectorAll("#geroy-top-tabs .seg").forEach((x) => x.classList.toggle("active", x === b));
                const main = document.getElementById("geroy-top-main");
                const market = document.getElementById("geroy-top-market");
                if (main) main.style.display = which === "main" ? "" : "none";
                if (market) market.style.display = which === "market" ? "" : "none";
                sfx("click"); haptic("light");
                if (which === "market" && !geroyMarketLoaded) { geroyMarketLoaded = true; initGeroyMarket(); }
            });
        });
    }

    function initGeroyMarket() {
        document.querySelectorAll('#geroy-market-tabs [data-gm-tab]').forEach((btn) => {
            btn.addEventListener("click", () => {
                const tab = btn.dataset.gmTab;
                document.querySelectorAll('#geroy-market-tabs [data-gm-tab]').forEach((b) => b.classList.toggle("active", b === btn));
                document.getElementById("gm-panel-browse").style.display = tab === "browse" ? "" : "none";
                document.getElementById("gm-panel-mine").style.display = tab === "mine" ? "" : "none";
                document.getElementById("gm-panel-admin").style.display = tab === "admin" ? "" : "none";
                document.getElementById("gm-panel-auction").style.display = tab === "auction" ? "" : "none";
                if (tab === "browse") loadGeroyMarketBrowse();
                if (tab === "mine") loadGeroyMarketMine();
                if (tab === "admin") loadGeroyMarketAdminList();
                if (tab === "auction") loadGeroyAuctions();
            });
        });
        document.getElementById("gm-admin-create-btn").addEventListener("click", createAdminGeroyListing);
        document.querySelectorAll("#gm-admin-mode [data-gm-mode]").forEach((b) => {
            b.addEventListener("click", () => {
                document.querySelectorAll("#gm-admin-mode [data-gm-mode]").forEach((x) => x.classList.remove("active"));
                b.classList.add("active");
                gmAdminMode = b.dataset.gmMode;
                document.getElementById("gm-admin-auction-row").style.display =
                    gmAdminMode === "auction" ? "" : "none";
                const price = document.getElementById("gm-admin-price");
                price.min = gmAdminMode === "auction" ? 1 : 20;
                price.placeholder = t(gmAdminMode === "auction"
                    ? "geroy_auction_start_price" : "geroy_market_price_placeholder");
                document.getElementById("gm-admin-create-btn").textContent =
                    t(gmAdminMode === "auction" ? "geroy_auction_create_btn" : "geroy_market_admin_create_btn");
                // Davomiylik ro'yxatini bir marta to'ldiramiz
                const sel = document.getElementById("gm-admin-hours");
                if (sel && !sel.options.length) {
                    sel.innerHTML = [1, 3, 6, 12, 24].map(
                        (h) => `<option value="${h}"${h === 6 ? " selected" : ""}>${h} ${t("geroy_auction_hours")}</option>`).join("");
                }
            });
        });
        document.getElementById("ga-create-btn").addEventListener("click", createGeroyAuction);
        loadGeroyMarketBrowse();
    }


    // ===================== GEROY AUKSIONI =====================
    let gaTimer = null, gaState = null;
    let gmAdminMode = "sale";

    function gaFmtLeft(secs) {
        if (secs <= 0) return "0:00";
        const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s2 = secs % 60;
        return h ? `${h}:${String(m).padStart(2, "0")}:${String(s2).padStart(2, "0")}`
                 : `${m}:${String(s2).padStart(2, "0")}`;
    }

    function gaCardHtml(a, mine) {
        const g = a.geroy;
        const bid = a.current_bid
            ? `<b>💎 ${fmt(a.current_bid)}</b> <span>${t("geroy_auction_leader")}: ${escapeHtml(a.leader_name || "—")}</span>`
            : `<b>💎 ${fmt(a.start_price)}</b> <span>${t("geroy_auction_no_bids")}</span>`;
        return `
            <div class="ga-card${a.you_lead ? " leading" : ""}" data-auction="${a.id}">
                <div class="ga-top">
                    <div class="geroy-avatar gm-avatar-lg"><img src="${g.photo_url || "/treck-webapp/assets/geroy-avatar.svg"}" alt="Hero"></div>
                    <div style="flex:1; min-width:0;">
                        <div class="ga-name">${escapeHtml(g.name)} <span class="geroy-header-level">${tf("geroy_level", { level: g.level })}</span></div>
                        <div class="ga-meta">🩸 ${g.patron}/10 · 🛡 ${g.himoya}/${g.max_himoya} · ⭐ ${fmt(g.ball)}</div>
                        <div class="ga-meta">${t("geroy_market_seller_label")}: ${escapeHtml(a.seller_name)}</div>
                    </div>
                    <span class="ga-timer" data-ends="${a.ends_in}">${gaFmtLeft(a.ends_in)}</span>
                </div>
                <div class="ga-bid-line">${bid}${a.you_lead ? ` <span class="ga-lead">${t("geroy_auction_you_lead")}</span>` : ""}</div>
                ${mine
                    ? `<button class="sub-cta danger" data-ga-cancel="${a.id}">${t("geroy_auction_cancel_btn")}</button>`
                    : `<div class="ga-row">
                          <input type="number" class="games-input" id="ga-bid-${a.id}" min="${a.min_bid}" value="${a.min_bid}">
                          <button class="sub-cta" data-ga-bid="${a.id}">${t("geroy_auction_bid_btn")}</button>
                       </div>
                       <div class="ga-meta">${t("geroy_auction_min_bid")}: 💎 ${fmt(a.min_bid)}</div>`}
            </div>`;
    }

    function gaTick() {
        document.querySelectorAll("#gm-panel-auction .ga-timer").forEach((el) => {
            let left = parseInt(el.dataset.ends, 10) - 1;
            if (left < 0) left = 0;
            el.dataset.ends = String(left);
            el.textContent = gaFmtLeft(left);
            el.classList.toggle("soon", left <= 60);
        });
    }

    async function loadGeroyAuctions() {
        const listBox = document.getElementById("ga-list-container");
        const mineBox = document.getElementById("ga-mine-container");
        listBox.innerHTML = '<div class="skeleton-list"></div>';
        try {
            const res = await api("/treck-webapp/api/geroy_auction/list");
            gaState = res;

            const sel = document.getElementById("ga-hours");
            if (sel && !sel.options.length) {
                sel.innerHTML = (res.durations || [6]).map(
                    (h) => `<option value="${h}"${h === 6 ? " selected" : ""}>${h} ${t("geroy_auction_hours")}</option>`).join("");
            }
            // Panelni JIMGINA yashirmaymiz — nega qo'ya olmasligini aytamiz.
            const canCreate = res.has_geroy && !(res.my || []).length && !res.in_market;
            const blockKey = !res.has_geroy ? "geroy_auction_need_geroy"
                : (res.my || []).length ? "geroy_auction_have_active"
                : res.in_market ? "geroy_auction_in_market" : null;
            document.getElementById("ga-create-panel").style.display = "";
            document.getElementById("ga-create-form").style.display = canCreate ? "" : "none";
            const blockEl = document.getElementById("ga-create-block");
            blockEl.style.display = canCreate ? "none" : "";
            if (blockKey) blockEl.textContent = t(blockKey);

            mineBox.innerHTML = (res.my || []).map((a) => gaCardHtml(a, true)).join("");
            const others = (res.auctions || []).filter((a) => !a.is_yours);
            listBox.innerHTML = others.length
                ? others.map((a) => gaCardHtml(a, false)).join("")
                : `<span class="inv-empty">${t("geroy_auction_empty")}</span>`;

            document.querySelectorAll("#gm-panel-auction [data-ga-bid]").forEach((b) => {
                b.addEventListener("click", () => placeGeroyBid(parseInt(b.dataset.gaBid, 10)));
            });
            document.querySelectorAll("#gm-panel-auction [data-ga-cancel]").forEach((b) => {
                b.addEventListener("click", () => cancelGeroyAuction(parseInt(b.dataset.gaCancel, 10)));
            });

            if (gaTimer) clearInterval(gaTimer);
            gaTimer = setInterval(gaTick, 1000);
        } catch (e) {
            listBox.innerHTML = `<span class="inv-empty">${t("toast_generic_error")}</span>`;
            mineBox.innerHTML = "";
        }
    }

    async function createGeroyAuction() {
        const hint = document.getElementById("ga-create-hint");
        const price = parseInt(document.getElementById("ga-start-price").value, 10);
        const hours = parseInt(document.getElementById("ga-hours").value, 10);
        if (!Number.isFinite(price) || price < 1) {
            hint.className = "games-hint err";
            hint.textContent = t("geroy_auction_err_bad_price");
            return;
        }
        try {
            const res = await api("/treck-webapp/api/geroy_auction/create",
                                  { start_price: price, hours });
            if (!res || !res.ok) {
                hint.className = "games-hint err";
                hint.textContent = t("geroy_auction_err_" + ((res && res.error) || "generic")) || t("toast_generic_error");
                return;
            }
            hint.textContent = "";
            haptic("medium");
            loadGeroyAuctions();
        } catch (e) {
            hint.className = "games-hint err";
            hint.textContent = t("geroy_auction_err_" + ((e && e.data && e.data.error) || "generic")) || t("toast_generic_error");
        }
    }

    async function placeGeroyBid(id) {
        const input = document.getElementById("ga-bid-" + id);
        const amount = parseInt(input && input.value, 10);
        if (!Number.isFinite(amount) || amount < 1) return;
        try {
            const res = await api("/treck-webapp/api/geroy_auction/bid",
                                  { auction_id: id, amount });
            if (!res || !res.ok) {
                toast(t("geroy_auction_err_" + ((res && res.error) || "generic")) || t("toast_generic_error"), "error");
                return;
            }
            hapticResult("success");
            if (res.extended) toast(t("geroy_auction_extended"), "success");
            loadGeroyAuctions();
        } catch (e) {
            const err = (e && e.data && e.data.error) || "generic";
            toast(t("geroy_auction_err_" + err) || t("toast_generic_error"), "error");
        }
    }

    async function cancelGeroyAuction(id) {
        try {
            const res = await api("/treck-webapp/api/geroy_auction/cancel", { auction_id: id });
            if (res && res.ok) { haptic("light"); loadGeroyAuctions(); }
        } catch (e) { toast(t("toast_generic_error"), "error"); }
    }

    function geroyMarketCardHtml(listing) {
        const g = listing.geroy;
        const sellerLabel = listing.is_own ? t("geroy_market_own_label") : escapeHtml(listing.seller_name);
        return `
            <div class="panel gm-card gm-card-compact">
                <div class="gm-card-top">
                    <div class="geroy-avatar gm-avatar-lg"><img src="${g.photo_url || "/treck-webapp/assets/geroy-avatar.svg"}" alt="Hero"></div>
                    <div class="gm-card-info">
                        <div class="gm-card-name-row">
                            <h3 class="geroy-header-name">${escapeHtml(g.name)}</h3>
                            <span class="geroy-header-level">${tf("geroy_level", { level: g.level })}</span>
                        </div>
                        <div class="gm-chip-row">
                            <span class="gm-chip">🩸 ${g.patron}/10</span>
                            <span class="gm-chip">🛡 ${g.himoya}/${g.max_himoya}</span>
                            <span class="gm-chip">⭐ ${fmt(g.ball)}</span>
                        </div>
                        <div class="gm-seller-line">${t("geroy_market_seller_label")}: <b>${sellerLabel}</b></div>
                    </div>
                </div>
                <div class="gm-buy-row">
                    <span class="gm-price">💎 ${fmt(listing.price)}</span>
                    ${listing.is_own
                        ? ""
                        : `<button class="sub-cta" data-listing-id="${listing.id}">${t("geroy_market_buy_btn")}</button>`}
                </div>
            </div>
        `;
    }

    async function loadGeroyMarketBrowse(page) {
        geroyMarketPage = page || 1;
        const box = document.getElementById("geroy-market-browse-container");
        try {
            const res = await api("/treck-webapp/api/geroy_market/list", { page: geroyMarketPage });
            geroyMarketHasMore = !!res.has_more;
            if (!res.listings.length) {
                box.innerHTML = `<div class="hist-empty">${t("geroy_market_empty")}</div>`;
                return;
            }
            box.innerHTML = res.listings.map(geroyMarketCardHtml).join("") +
                (geroyMarketHasMore ? `<button class="sub-cta" id="gm-load-more">➕</button>` : "");
            box.querySelectorAll("[data-listing-id]").forEach((btn) => {
                btn.addEventListener("click", () => buyGeroyListing(parseInt(btn.dataset.listingId, 10), btn));
            });
            const moreBtn = document.getElementById("gm-load-more");
            if (moreBtn) moreBtn.addEventListener("click", () => loadGeroyMarketBrowse(geroyMarketPage + 1));
        } catch (e) {
            box.innerHTML = `<div class="hist-empty">${t("toast_load_error")}</div>`;
        }
    }

    async function buyGeroyListing(listingId, btn) {
        if (btn.disabled) return;
        if (!(await confirmAction("geroy_market_buy_confirm"))) return;
        btn.disabled = true;
        try {
            const res = await api("/treck-webapp/api/geroy_market/buy", { listing_id: listingId });
            profileCache.profile.diamond = res.profile.diamond;
            renderUser(profileCache);
            toast(t("toast_geroy_market_bought"), "success");
            loadGeroyMarketBrowse(geroyMarketPage);
        } catch (e) {
            const map = {
                sold_or_not_exist: "geroy_sold_or_not_exist", cannot_buy_own: "geroy_cannot_buy_own",
                not_enough_diamond: "toast_not_enough_balance", already_have_one: "geroy_already_have_one",
            };
            toast(t(map[e.message] || "toast_generic_error"), "error");
            btn.disabled = false;
        }
    }

    function geroyMarketMineListingHtml(listing) {
        const statusKey = { active: "geroy_market_status_active", sold: "geroy_market_status_sold", cancelled: "geroy_market_status_cancelled" }[listing.status] || listing.status;
        return `<div class="admin-tlist-row"><span class="atl-info">${escapeHtml(listing.geroy.name)} — 💎 ${fmt(listing.price)}<span class="atl-meta">${t(statusKey)}</span></span></div>`;
    }

    async function loadGeroyMarketMine() {
        const box = document.getElementById("geroy-market-mine-container");
        try {
            const res = await api("/treck-webapp/api/geroy_market/my");
            const active = res.listings.find((l) => l.status === "active");
            let html = "";
            if (active) {
                html += `
                    <div class="panel gm-card gm-card-compact">
                        <div class="panel-head"><h3>${t("geroy_market_active_listing_title")}</h3></div>
                        <div class="gm-card-top">
                            <div class="geroy-avatar gm-avatar-lg"><img src="${active.geroy.photo_url || "/treck-webapp/assets/geroy-avatar.svg"}" alt="Hero"></div>
                            <div class="gm-card-info">
                                <div class="gm-card-name-row"><h3 class="geroy-header-name">${escapeHtml(active.geroy.name)}</h3></div>
                                <span class="gm-price">💎 ${fmt(active.price)}</span>
                            </div>
                        </div>
                        <div class="admin-action-row">
                            <input type="number" id="gm-mine-new-price" data-i18n-placeholder="geroy_market_price_placeholder" placeholder="${t("geroy_market_price_placeholder")}" min="20">
                            <button class="sub-cta" id="gm-mine-update-price-btn">${t("geroy_market_update_price_btn")}</button>
                        </div>
                        <div class="admin-action-row">
                            <button class="sub-cta danger" id="gm-mine-cancel-btn">${t("geroy_market_cancel_btn_webapp")}</button>
                        </div>
                    </div>
                `;
            } else if (res.has_geroy && res.geroy) {
                html += `
                    <div class="panel gm-card">
                        <div class="gm-seller-row"><span>${escapeHtml(res.geroy.name)}</span></div>
                        <div class="admin-action-row">
                            <input type="number" id="gm-mine-price" data-i18n-placeholder="geroy_market_price_placeholder" placeholder="${t("geroy_market_price_placeholder")}" min="20">
                            <button class="sub-cta" id="gm-mine-list-btn">${t("geroy_market_list_btn")}</button>
                        </div>
                    </div>
                `;
            } else {
                html += `<div class="hist-empty">${t("geroy_market_no_hero")}</div>`;
            }

            const history = res.listings.filter((l) => l.status !== "active");
            if (history.length) {
                html += `<div class="panel" style="margin-top:16px;"><div class="panel-head"><h3>${t("geroy_market_history_title")}</h3></div><div>${history.map(geroyMarketMineListingHtml).join("")}</div></div>`;
            }
            box.innerHTML = html;

            const listBtn = document.getElementById("gm-mine-list-btn");
            if (listBtn) listBtn.addEventListener("click", () => createGeroyListing(document.getElementById("gm-mine-price").value, listBtn));
            const updateBtn = document.getElementById("gm-mine-update-price-btn");
            if (updateBtn) updateBtn.addEventListener("click", () => updateGeroyListingPrice(active.id, document.getElementById("gm-mine-new-price").value, updateBtn));
            const cancelBtn = document.getElementById("gm-mine-cancel-btn");
            if (cancelBtn) cancelBtn.addEventListener("click", () => cancelGeroyListing(active.id, cancelBtn));
        } catch (e) {
            box.innerHTML = `<div class="hist-empty">${t("toast_load_error")}</div>`;
        }
    }

    async function createGeroyListing(priceStr, btn) {
        if (btn.disabled) return;
        const price = parseInt(priceStr, 10);
        if (!price || price < 20) { toast(t("toast_geroy_market_bad_price"), "error"); return; }
        btn.disabled = true;
        try {
            await api("/treck-webapp/api/geroy_market/create", { price });
            toast(t("toast_geroy_market_listed"), "success");
            loadGeroyMarketMine();
        } catch (e) {
            const map = { already_in_market: "toast_geroy_market_already_listed", no_geroy: "toast_geroy_market_no_hero", bad_price: "toast_geroy_market_bad_price" };
            toast(t(map[e.message] || "toast_generic_error"), "error");
            btn.disabled = false;
        }
    }

    async function cancelGeroyListing(listingId, btn) {
        if (btn.disabled) return;
        if (!(await confirmAction("geroy_market_cancel_confirm"))) return;
        btn.disabled = true;
        try {
            await api("/treck-webapp/api/geroy_market/cancel", { listing_id: listingId });
            toast(t("toast_geroy_market_cancelled"), "success");
            loadGeroyMarketMine();
        } catch (e) {
            toast(t("toast_generic_error"), "error");
            btn.disabled = false;
        }
    }

    async function updateGeroyListingPrice(listingId, priceStr, btn) {
        if (btn.disabled) return;
        const price = parseInt(priceStr, 10);
        if (!price || price < 20) { toast(t("toast_geroy_market_bad_price"), "error"); return; }
        btn.disabled = true;
        try {
            await api("/treck-webapp/api/geroy_market/update_price", { listing_id: listingId, price });
            toast(t("toast_geroy_market_price_updated"), "success");
            loadGeroyMarketMine();
        } catch (e) {
            toast(t("toast_generic_error"), "error");
            btn.disabled = false;
        }
    }

    async function loadGeroyMarketAdminList() {
        const box = document.getElementById("geroy-market-admin-list");
        try {
            const res = await api("/treck-webapp/api/geroy_market/admin/list");
            if (!res.listings.length) {
                box.innerHTML = `<div class="hist-empty">${t("geroy_market_empty")}</div>`;
                return;
            }
            box.innerHTML = res.listings.map((l) => `
                <div class="admin-tlist-row">
                    <span class="atl-info">${escapeHtml(l.geroy.name)} — 💎 ${fmt(l.price)}<span class="atl-meta">${escapeHtml(l.seller_name)}</span></span>
                    <button class="sub-cta danger" data-admin-cancel-id="${l.id}" style="width:auto; padding:0 14px;">${t("geroy_market_cancel_btn_webapp")}</button>
                </div>
            `).join("");
            box.querySelectorAll("[data-admin-cancel-id]").forEach((btn) => {
                btn.addEventListener("click", async () => {
                    if (btn.disabled) return;
                    if (!(await confirmAction("geroy_market_cancel_confirm"))) return;
                    btn.disabled = true;
                    try {
                        await api("/treck-webapp/api/geroy_market/admin/cancel", { listing_id: parseInt(btn.dataset.adminCancelId, 10) });
                        toast(t("toast_geroy_market_cancelled"), "success");
                        loadGeroyMarketAdminList();
                    } catch (e) {
                        toast(t("toast_generic_error"), "error");
                        btn.disabled = false;
                    }
                });
            });
        } catch (e) {
            box.innerHTML = `<div class="hist-empty">${t("toast_load_error")}</div>`;
        }
    }

    async function createAdminGeroyListing() {
        const btn = document.getElementById("gm-admin-create-btn");
        if (btn.disabled) return;
        const name = document.getElementById("gm-admin-name").value.trim();
        const level = parseInt(document.getElementById("gm-admin-level").value, 10) || 1;
        const price = parseInt(document.getElementById("gm-admin-price").value, 10);
        const isAuction = gmAdminMode === "auction";
        const minPrice = isAuction ? 1 : 20;
        if (!name || !price || price < minPrice) { toast(t("toast_geroy_market_bad_price"), "error"); return; }
        const hours = parseInt(document.getElementById("gm-admin-hours").value, 10) || 6;
        btn.disabled = true;
        try {
            await api("/treck-webapp/api/geroy_market/admin/create",
                      { name, level, price, mode: gmAdminMode, hours });
            toast(t(isAuction ? "toast_geroy_auction_listed" : "toast_geroy_market_listed"), "success");
            document.getElementById("gm-admin-name").value = "";
            document.getElementById("gm-admin-price").value = "";
            if (isAuction) loadGeroyAuctions(); else loadGeroyMarketAdminList();
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        } finally {
            btn.disabled = false;
        }
    }

    /* ---------------- NFT Market ---------------- */
    const nftLottieInstances = [];

    function renderNftSticker(container, stickerPath) {
        if (!stickerPath || !container) return;
        // .jpg — oddiy statik rasm (yengil, tez). .json — Lottie animatsiya
        // (og'ir, faqat rasm topilmagan taqdirda zaxira sifatida ishlatiladi).
        if (stickerPath.endsWith(".jpg")) {
            const img = document.createElement("img");
            img.src = stickerPath;
            img.style.width = "100%";
            img.style.height = "100%";
            img.style.objectFit = "contain";
            container.appendChild(img);
            return;
        }
        if (typeof lottie === "undefined") return;
        try {
            const anim = lottie.loadAnimation({
                container, renderer: "svg", loop: false, autoplay: false,
                path: stickerPath,
            });
            anim.addEventListener("DOMLoaded", () => anim.goToAndStop(0, true));
            nftLottieInstances.push(anim);
        } catch (e) { /* animatsiya yuklanmasa ham karta ko'rinib tursin */ }
    }

    function clearNftLottieInstances() {
        nftLottieInstances.forEach((a) => { try { a.destroy(); } catch (e) {} });
        nftLottieInstances.length = 0;
    }

    /* ---------------- MAVZU (Yashil / Oltin / Pushti) ---------------- */
    // Tanlov qurilmada saqlanadi (localStorage) — serverga so'rov kerak emas.
    // Barcha professional mavzular — kalit, ko'rinish rangi (gradient nuqta), i18n kaliti
    const THEMES = [
        { key: "cyber",    a: "#a855f7", b: "#22d3ee", k: "theme_cyber",    d: "Cyber" },
        { key: "",         a: "#34d17a", b: "#0c3b23", k: "theme_green",    d: "Zumrad" },
        { key: "gold",     a: "#f0c419", b: "#4d3208", k: "theme_gold",     d: "Oltin" },
        { key: "pink",     a: "#ff6fae", b: "#45123a", k: "theme_pink",     d: "Atirgul" },
        { key: "sapphire", a: "#4d8dff", b: "#0e2350", k: "theme_sapphire", d: "Zangori" },
        { key: "violet",   a: "#a06bff", b: "#2a1350", k: "theme_violet",   d: "Binafsha" },
        { key: "ruby",     a: "#ff4d5e", b: "#4a0f1c", k: "theme_ruby",     d: "Yoqut" },
        { key: "teal",     a: "#2dd4bf", b: "#0a3b38", k: "theme_teal",     d: "Turkuaz" },
        { key: "platinum", a: "#d8dee8", b: "#20242e", k: "theme_platinum", d: "Platina" },
    ];
    const THEME_KEYS = THEMES.map((x) => x.key).filter(Boolean);

    function applyTheme(name) {
        THEME_KEYS.forEach((k) => document.body.classList.remove("theme-" + k));
        if (name) document.body.classList.add("theme-" + name);
    }

    function currentTheme() {
        // Yangi foydalanuvchilar uchun asosiy mavzu — "cyber" (hech narsa tanlanmagan bo'lsa).
        // Foydalanuvchi boshqasini (jumladan Zumrad "") tanlagan bo'lsa — o'shani hurmat qilamiz.
        try {
            const v = localStorage.getItem("treck_theme");
            return v === null ? "cyber" : v;
        } catch (e) { return "cyber"; }
    }

    function openThemeSheet() {
        const cur = currentTheme();
        const old = document.getElementById("theme-sheet");
        if (old) old.remove();
        const ov = document.createElement("div");
        ov.id = "theme-sheet";
        ov.className = "theme-sheet";
        const cards = THEMES.map((th) => `
            <button class="theme-card${(th.key || "") === (cur || "") ? " active" : ""}" data-theme="${th.key}">
                <span class="theme-swatch" style="background:linear-gradient(135deg, ${th.a}, ${th.b});">
                    <span class="theme-check">✓</span>
                </span>
                <span class="theme-card-name">${escapeHtml(t(th.k, th.d))}</span>
            </button>`).join("");
        ov.innerHTML = `
            <div class="theme-sheet-inner" role="dialog" aria-modal="true">
                <div class="theme-sheet-grip"></div>
                <div class="theme-sheet-title">🎨 ${escapeHtml(t("theme_title", "Mavzu"))}</div>
                <div class="theme-grid">${cards}</div>
            </div>`;
        const close = () => { ov.classList.remove("show"); setTimeout(() => ov.remove(), 240); };
        ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
        ov.querySelectorAll(".theme-card").forEach((c) => {
            c.addEventListener("click", () => {
                const name = c.dataset.theme || "";
                try { localStorage.setItem("treck_theme", name); } catch (e) {}
                applyTheme(name);
                ov.querySelectorAll(".theme-card").forEach((x) => x.classList.toggle("active", x === c));
                try { window.Telegram.WebApp.HapticFeedback.impactOccurred("light"); } catch (e) {}
                try { if (typeof sfx === "function") sfx("click"); } catch (e) {}
                setTimeout(close, 180);
                // Cyber mavzusi tanlanganda Global bo'limini ko'rsatamiz
                if (name === "cyber") setTimeout(() => { try { goTo("global"); } catch (e) {} }, 220);
            });
        });
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add("show"));
        try { window.Telegram.WebApp.HapticFeedback.impactOccurred("light"); } catch (e) {}
    }

    function setupThemeSwitcher() {
        const btn = document.getElementById("theme-switcher-btn");
        if (!btn) return;
        applyTheme(currentTheme());
        btn.addEventListener("click", (e) => { e.stopPropagation(); openThemeSheet(); });
    }


    /* ═══════════════ 💫 SEVGI GALAKTIKASI ═══════════════ */
    let gxRaf = null, gxStars = [], gxCtx = null, gxCanvas = null;
    let gxSprites = {}, gxMeIdx = -1, gxT0 = 0, gxLoaded = false;
    let gxDpr = 1, gxW = 0, gxH = 0, gxField = null, gxFieldR = 0, gxTheta = 0;
    const GX_SQUASH = 0.62;   // disk qiyaligi (haqiqiy galaktika kabi)

    function gxHash(n) { n = (n * 2654435761) >>> 0; return (n % 100000) / 100000; }
    function gxGauss(rnd) { return (rnd() + rnd() + rnd() - 1.5) / 1.5; }  // ~normal [-1,1]
    function gxRng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

    // Logaritmik spiral: u∈[0,1] → {r(0..1), ang}. Ikki qanotli, ichkariga zichroq.
    function gxSpiral(u, arm, rnd, scatterMul) {
        const r = Math.pow(u, 0.62);
        const windings = 2.15;
        let ang = arm * Math.PI + windings * 2 * Math.PI * r;
        ang += gxGauss(rnd) * 0.28 * (0.22 + 0.78 * r) * (scatterMul || 1);
        const rr = Math.min(1.02, r + gxGauss(rnd) * 0.02);
        return { r: rr, ang };
    }

    // Fon uchun minglab mayda yulduzli statik "starfield" (bir marta chiziladi).
    function gxBuildField(R) {
        const size = Math.ceil(R * 2.3);
        const cv = document.createElement("canvas");
        cv.width = cv.height = size;
        const x = cv.getContext("2d");
        const cx = size / 2, cy = size / 2;
        x.globalCompositeOperation = "lighter";
        const rnd = gxRng(20260912);
        const N = 2600;
        for (let i = 0; i < N; i++) {
            const halo = rnd() < 0.30;              // 30% tarqoq halo, 70% qanotlarda
            let r, ang;
            if (halo) { r = Math.pow(rnd(), 0.5); ang = rnd() * 6.283; }
            else { const sp = gxSpiral(rnd(), Math.floor(rnd() * 2), rnd, 1); r = sp.r; ang = sp.ang; }
            const px = cx + Math.cos(ang) * r * R;
            const py = cy + Math.sin(ang) * r * R;
            // rang: markaz iliq oq → tashqarida pushti/ko'k
            let col;
            const tone = rnd();
            if (r < 0.28) col = [255, 244, 214];
            else if (r < 0.6) col = tone < 0.5 ? [255, 214, 190] : [255, 236, 210];
            else col = tone < 0.5 ? [255, 168, 205] : [186, 198, 255];
            const a = (0.22 + 0.5 * rnd()) * (r < 0.28 ? 1.1 : 0.9);
            const sz = 0.5 + rnd() * (r < 0.3 ? 1.3 : 1.0);
            const g = x.createRadialGradient(px, py, 0, px, py, sz * 3);
            g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${a})`);
            g.addColorStop(0.4, `rgba(${col[0]},${col[1]},${col[2]},${a * 0.5})`);
            g.addColorStop(1, "rgba(0,0,0,0)");
            x.fillStyle = g;
            x.fillRect(px - sz * 3, py - sz * 3, sz * 6, sz * 6);
        }
        // zich markaziy bulge
        const bulge = x.createRadialGradient(cx, cy, 0, cx, cy, R * 0.34);
        bulge.addColorStop(0, "rgba(255,246,220,.9)");
        bulge.addColorStop(0.35, "rgba(255,214,170,.35)");
        bulge.addColorStop(1, "rgba(255,190,190,0)");
        x.fillStyle = bulge; x.fillRect(0, 0, size, size);
        return cv;
    }

    function gxMakeGlow(inner, outer) {
        // Oq-issiq o'tkir yadro + rangli nur (xira dog' emas)
        const S = 64, c = document.createElement("canvas"); c.width = c.height = S;
        const x = c.getContext("2d");
        const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.10, inner);
        g.addColorStop(0.32, outer);
        g.addColorStop(1, "rgba(0,0,0,0)");
        x.fillStyle = g; x.fillRect(0, 0, S, S);
        return c;
    }

    function gxMakeFlare(color) {
        // Yaltirash nurlari (4 nurli) — yorqin yulduz effekti
        const S = 128, c = document.createElement("canvas"); c.width = c.height = S;
        const x = c.getContext("2d"); const m = S / 2;
        for (const horiz of [true, false]) {
            const g = horiz ? x.createLinearGradient(0, m, S, m) : x.createLinearGradient(m, 0, m, S);
            g.addColorStop(0, "rgba(0,0,0,0)");
            g.addColorStop(0.5, color);
            g.addColorStop(1, "rgba(0,0,0,0)");
            x.fillStyle = g;
            if (horiz) x.fillRect(0, m - 1, S, 2); else x.fillRect(m - 1, 0, 2, S);
        }
        return c;
    }

    function gxBuildSprites() {
        gxSprites = {
            0: gxMakeGlow("rgba(255,150,205,1)", "rgba(255,80,160,.85)"),   // yangi — pushti
            1: gxMakeGlow("rgba(255,170,215,1)", "rgba(255,110,180,.9)"),
            2: gxMakeGlow("rgba(255,210,170,1)", "rgba(255,160,90,.9)"),    // o'rta — atirgul-oltin
            3: gxMakeGlow("rgba(255,245,205,1)", "rgba(255,200,90,.95)"),   // uzoq — oltin
            me: gxMakeGlow("rgba(255,255,255,1)", "rgba(255,90,190,.95)"),
            flare: gxMakeFlare("rgba(255,240,220,.9)"),
            flareMe: gxMakeFlare("rgba(255,200,235,1)"),
        };
    }

    function gxBuild(st) {
        // st — {available, showMe} holatidan yulduzlar (bo'sh yuraklar).
        st = st || {};
        const available = Math.max(0, st.available | 0);
        const N = Math.min(420, available);
        const list = [];
        for (let i = 0; i < N; i++) list.push({ id: i + 3, tier: (i % 6 === 0 ? 1 : 0), me: false });
        if (st.showMe) list.push({ id: 1, tier: 2, me: true });
        const M = Math.max(1, list.length);
        gxStars = list.map((p, i) => {
            const rnd = gxRng(p.id * 2654435761 + 12345);
            const u = 0.06 + 0.92 * Math.pow(rnd(), 0.8);
            const sp = gxSpiral(u, Math.floor(rnd() * 2), rnd, 0.7);
            const base = 3 + p.tier * 1.8 + (p.me ? 7 : 0);
            return { p, r: sp.r, a0: sp.ang, base,
                     tw: gxHash(p.id * 13 + 7) * 6.283, sx: 0, sy: 0, cur: base };
        });
        gxMeIdx = gxStars.findIndex((s) => s.p.me);
    }

    function gxResize() {
        if (!gxCanvas) return;
        const st = document.getElementById("galaxy-stage");
        gxDpr = Math.min(2, window.devicePixelRatio || 1);
        gxW = st.clientWidth; gxH = st.clientHeight;
        gxCanvas.width = gxW * gxDpr; gxCanvas.height = gxH * gxDpr;
        gxCanvas.style.width = gxW + "px"; gxCanvas.style.height = gxH + "px";
        gxCtx.setTransform(gxDpr, 0, 0, gxDpr, 0, 0);
        const R = Math.round(Math.min(gxW, gxH) * 0.44);
        if (R > 0 && Math.abs(R - gxFieldR) > 6) { gxField = gxBuildField(R); gxFieldR = R; }
    }

    function gxFrame(ts) {
        if (!gxCtx) return;
        if (!gxT0) gxT0 = ts;
        const time = (ts - gxT0) / 1000;
        const cx = gxW / 2, cy = gxH / 2;
        const R = Math.min(gxW, gxH) * 0.44;
        const theta = time * 0.05;
        gxTheta = theta;
        gxCtx.setTransform(gxDpr, 0, 0, gxDpr, 0, 0);
        gxCtx.clearRect(0, 0, gxW, gxH);
        // chuqur kosmik fon
        let bg = gxCtx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.7);
        bg.addColorStop(0, "rgba(48,24,66,.35)");
        bg.addColorStop(0.55, "rgba(22,12,36,.14)");
        bg.addColorStop(1, "rgba(0,0,0,0)");
        gxCtx.fillStyle = bg; gxCtx.fillRect(0, 0, gxW, gxH);

        // statik starfield — aylanuvchi va qiya disk sifatida
        if (gxField) {
            gxCtx.save();
            gxCtx.translate(cx, cy);
            gxCtx.scale(1, GX_SQUASH);
            gxCtx.rotate(theta);
            gxCtx.globalCompositeOperation = "lighter";
            gxCtx.drawImage(gxField, -gxField.width / 2, -gxField.height / 2);
            gxCtx.restore();
        }

        // qahramon juft-yulduzlar (ekran koordinatalarida — dumaloq, tiniq)
        gxCtx.globalCompositeOperation = "lighter";
        const cosT = Math.cos(theta), sinT = Math.sin(theta);
        for (const s of gxStars) {
            const wx = Math.cos(s.a0) * s.r * R, wy = Math.sin(s.a0) * s.r * R;
            const x = cx + (wx * cosT - wy * sinT);
            const y = cy + (wx * sinT + wy * cosT) * GX_SQUASH;
            const tw = 0.7 + 0.3 * Math.sin(time * 2.4 + s.tw);
            const sz = s.base * (0.85 + 0.3 * tw) * (s.p.me ? 1.35 + 0.15 * Math.sin(time * 3) : 1);
            s.sx = x; s.sy = y; s.cur = sz;
            if (s.p.me || s.p.tier >= 2) {
                const fl = gxSprites[s.p.me ? "flareMe" : "flare"];
                const fs = sz * (s.p.me ? 5 : 3.2);
                gxCtx.globalAlpha = (s.p.me ? 0.95 : 0.45) * tw;
                gxCtx.drawImage(fl, x - fs, y - fs, fs * 2, fs * 2);
            }
            const sp = gxSprites[s.p.me ? "me" : s.p.tier] || gxSprites[0];
            gxCtx.globalAlpha = s.p.me ? 1 : Math.min(1, 0.72 + 0.28 * tw);
            gxCtx.drawImage(sp, x - sz, y - sz, sz * 2, sz * 2);
            gxCtx.globalAlpha = s.p.me ? 1 : 0.55 * tw;
            gxCtx.drawImage(sp, x - sz * 0.42, y - sz * 0.42, sz * 0.84, sz * 0.84);
        }
        gxCtx.globalAlpha = 1;
        gxCtx.globalCompositeOperation = "source-over";

        // "me" yulduzi — halqa + yorliq
        if (gxMeIdx >= 0) {
            const s = gxStars[gxMeIdx];
            const pr = s.cur + 9 + 3 * Math.sin(time * 3);
            gxCtx.beginPath(); gxCtx.arc(s.sx, s.sy, pr, 0, 6.283);
            gxCtx.strokeStyle = "rgba(255,255,255,.9)"; gxCtx.lineWidth = 2; gxCtx.stroke();
            gxCtx.font = "700 12px Outfit, sans-serif";
            gxCtx.fillStyle = "rgba(255,255,255,.96)"; gxCtx.textAlign = "center";
            gxCtx.fillText(t("galaxy_you_here", "Siz shu yerda 💖"), s.sx, s.sy - pr - 6);
        }
        gxRaf = requestAnimationFrame(gxFrame);
    }

    let gxState = null, gxBusy = false;

    function gxNudge() {
        // Yulduzga bosilsa — tasodifiy tugmani yaltiratamiz (yo'l-yo'riq).
        const btn = document.getElementById("galaxy-random");
        if (btn) { btn.classList.remove("flash"); void btn.offsetWidth; btn.classList.add("flash"); }
        haptic("light");
    }

    function gxUpdateState() {
        const btn = document.getElementById("galaxy-random");
        const line = document.getElementById("galaxy-state");
        const badge = document.getElementById("galaxy-badge");
        const s = gxState || {};
        if (badge) badge.textContent = `💞 ${fmt(s.available || 0)} ${t("galaxy_free", "bo'sh yulduz")}`;
        let msg = "", enabled = true;
        if (!s.gender) { msg = t("galaxy_no_gender", "Avval jinsingizni tanlang"); enabled = true; }
        else if (s.has_para) { msg = t("galaxy_have_para", "Sizda allaqachon para bor 💞"); enabled = false; }
        else if (s.pending_minutes > 0) { msg = `${t("galaxy_pending", "So'rov yuborilgan · javob kutilmoqda")} · ${s.pending_minutes} ${t("galaxy_min", "daq")}`; enabled = false; }
        else if ((s.available || 0) <= 0) { msg = t("galaxy_no_free", "Hozircha faol bo'sh odam yo'q"); enabled = false; }
        else if ((s.remaining || 0) <= 0) {
            // Bepul tugadi — qo'shimcha urinish olmosga
            msg = `${t("galaxy_paid_next", "Keyingisi")} ${s.price || 1}💎`; enabled = true;
        } else { msg = `${s.remaining} ${t("galaxy_tries_left", "urinish qoldi")}`; enabled = true; }
        if (line) line.textContent = msg;
        if (btn) { btn.disabled = !enabled; btn.classList.toggle("off", !enabled); }
    }

    async function gxRefreshState(retry) {
        try {
            gxState = await api("/treck-webapp/api/love_galaxy", {});
            if (!gxLoaded || (gxStars.length === 0)) {
                gxBuild({ available: gxState.available, showMe: gxState.gender && !gxState.has_para });
                gxLoaded = true;
            }
            gxUpdateState();
        } catch (e) {
            const line = document.getElementById("galaxy-state");
            if (line) line.textContent = t("galaxy_err", "Yuklab bo'lmadi");
            // qisqa uzilishда (masalan restart) — avtomatik qayta urinish
            if ((retry || 0) < 3) setTimeout(() => gxRefreshState((retry || 0) + 1), 2000);
        }
    }

    function gxBurst() {
        // yorqin portlash — muvaffaqiyatli so'rovда
        const st = document.getElementById("galaxy-stage");
        if (!st) return;
        const b = document.createElement("div");
        b.className = "galaxy-burst"; b.textContent = "💖";
        st.appendChild(b);
        setTimeout(() => b.remove(), 1100);
    }

    function gxErrMsg(code) {
        const map = {
            no_gender: t("galaxy_no_gender", "Avval jinsingizni tanlang"),
            daily_limit: t("galaxy_limit", "Bugungi urinishlar tugadi"),
            pending_request: t("galaxy_pending", "Avvalgi so'rov javobini kuting"),
            already_has_para: t("galaxy_have_para", "Sizda allaqachon para bor"),
            no_match: t("galaxy_no_free", "Hozircha faol bo'sh odam topilmadi"),
            target_gone: t("galaxy_gone", "U band bo'ldi — boshqasini top"),
            need_diamonds: t("galaxy_need_diamonds", "Olmos yetmaydi"),
            bot_unavailable: t("galaxy_err", "Vaqtincha imkonsiz"),
        };
        return map[code] || t("galaxy_err", "Xatolik");
    }

    // Kimga tushganini ochib ko'rsatadi — "Yuborish" (bepul) yoki "Boshqasi" (spin)
    function gxReveal(target, nextPaid, price) {
        const old = document.getElementById("gx-reveal"); if (old) old.remove();
        const ov = document.createElement("div");
        ov.id = "gx-reveal"; ov.className = "gx-pop";
        const uid = target.user_id, name = target.name || "?";
        const sendLabel = `💌 ${t("galaxy_send", "Yuborish")}`;
        const rerollLabel = nextPaid ? `🔄 ${t("galaxy_reroll", "Boshqasi")} (${price || 1}💎)` : `🔄 ${t("galaxy_reroll", "Boshqasi")}`;
        ov.innerHTML = `
            <div class="gx-pop-card me">
                <div class="gx-reveal-badge">🎲 ${escapeHtml(t("galaxy_matched", "Sizga tushdi"))}</div>
                <div class="gx-pop-avas">
                    <span class="gx-pop-ava big"><img src="/treck-webapp/avatar/${uid}" onerror="this.remove()"></span>
                </div>
                <div class="gx-pop-names">${escapeHtml(name)}</div>
                <div class="gx-pop-days">${escapeHtml(t("galaxy_like_q", "Yoqdimi? So'rov yuboraymi?"))}</div>
                <div class="gx-reveal-acts">
                    <button class="gx-reveal-send" type="button">${escapeHtml(sendLabel)}</button>
                    <button class="gx-reveal-reroll" type="button">${escapeHtml(rerollLabel)}</button>
                </div>
                <button class="gx-pop-close" type="button">${escapeHtml(t("para_mk_close", "Yopish"))}</button>
            </div>`;
        const close = () => { ov.classList.remove("show"); setTimeout(() => ov.remove(), 200); };
        ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
        ov.querySelector(".gx-pop-close").addEventListener("click", close);
        ov.querySelector(".gx-reveal-reroll").addEventListener("click", () => { close(); galaxyRandom(); });
        ov.querySelector(".gx-reveal-send").addEventListener("click", () => gxConfirm(uid, ov));
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add("show"));
        haptic("medium");
    }

    async function gxConfirm(uid, ov) {
        if (gxBusy) return;
        gxBusy = true;
        const sendBtn = ov.querySelector(".gx-reveal-send");
        if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = "…"; }
        try {
            const r = await api("/treck-webapp/api/find_random_para", { target: uid });
            sfx("win"); hapticResult("success"); gxBurst();
            if (typeof r.remaining === "number" && gxState) gxState.remaining = r.remaining;
            toast(t("galaxy_sent", "💌 So'rov yuborildi! Javobini kuting"), "success");
            if (r.paid && typeof loadProfile === "function") loadProfile();  // olmos balansini yangilash
            ov.classList.remove("show"); setTimeout(() => ov.remove(), 200);
        } catch (e) {
            const code = (e && e.message) || "generic";
            toast(gxErrMsg(code), "error"); hapticResult("error");
            ov.classList.remove("show"); setTimeout(() => ov.remove(), 200);
            if (code === "target_gone") setTimeout(() => galaxyRandom(), 300);  // avtomatik boshqasini top
        } finally {
            gxBusy = false;
            gxRefreshState();
        }
    }

    // Jins tanlash oynasi (Galaktika va Taqdir uchun kerak)
    function askGender(after) {
        const old = document.getElementById("gx-gender"); if (old) old.remove();
        const ov = document.createElement("div");
        ov.id = "gx-gender"; ov.className = "gx-pop";
        ov.innerHTML = `<div class="gx-pop-card me">
                <div class="gx-pop-names">${escapeHtml(t("galaxy_choose_gender", "Jinsingizni tanlang"))}</div>
                <div class="gx-reveal-acts">
                    <button class="gx-reveal-send" type="button" data-g="m">${escapeHtml(t("galaxy_male", "👨 Yigit"))}</button>
                    <button class="gx-reveal-send" type="button" data-g="f">${escapeHtml(t("galaxy_female", "👩 Qiz"))}</button>
                </div>
                <button class="gx-pop-close" type="button">${escapeHtml(t("para_mk_close", "Yopish"))}</button>
            </div>`;
        const close = () => { ov.classList.remove("show"); setTimeout(() => ov.remove(), 200); };
        ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
        ov.querySelector(".gx-pop-close").addEventListener("click", close);
        ov.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", async () => {
            try {
                await api("/treck-webapp/api/set_gender", { gender: b.dataset.g });
                if (profileCache) profileCache.gender = b.dataset.g;
                close(); hapticResult("success");
                if (after) after();
            } catch (e) { toast(t("toast_generic_error"), "error"); }
        }));
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add("show"));
    }
    window.treckAskGender = askGender;

    async function galaxyRandom() {
        if (gxBusy) return;
        const s = gxState || {};
        if (!s.gender) { askGender(() => { gxLoaded = false; gxRefreshState(); }); return; }
        if (s.has_para) { toast(t("galaxy_have_para", "Sizda allaqachon para bor"), "error"); return; }
        gxBusy = true;
        const btn = document.getElementById("galaxy-random");
        if (btn) btn.disabled = true;
        haptic("medium");
        try {
            const r = await api("/treck-webapp/api/find_random_para", { preview: 1 });
            if (r.target) {
                sfx("click");
                if (r.charged && typeof loadProfile === "function") loadProfile();  // spin uchun olmos yechildi
                gxReveal(r.target, r.next_paid, r.price);
            } else toast(t("galaxy_no_free", "Hozircha faol bo'sh odam yo'q"), "error");
        } catch (e) {
            toast(gxErrMsg((e && e.message) || "generic"), "error"); hapticResult("error");
        } finally {
            gxBusy = false;
            gxRefreshState();
        }
    }

    async function openGalaxy() {
        gxCanvas = document.getElementById("galaxy-canvas");
        if (!gxCanvas) return;
        gxCtx = gxCanvas.getContext("2d");
        if (!Object.keys(gxSprites).length) gxBuildSprites();
        const badge = document.getElementById("galaxy-badge");
        if (badge && !gxLoaded) badge.textContent = t("galaxy_loading", "Osmon yuklanmoqda…");
        await gxRefreshState();
        gxResize();
        gxCanvas.onclick = () => gxNudge();
        const btn = document.getElementById("galaxy-random");
        if (btn) btn.onclick = galaxyRandom;
        window.removeEventListener("resize", gxResize);
        window.addEventListener("resize", gxResize);
        if (!gxRaf) { gxT0 = 0; gxRaf = requestAnimationFrame(gxFrame); }
    }

    function stopGalaxy() {
        if (gxRaf) cancelAnimationFrame(gxRaf);
        gxRaf = null;
        window.removeEventListener("resize", gxResize);
    }

    /* ── Galaxy HUB: Galaktika / Taqdir / Bashorat bir menyuda ── */
    let pendingGxTab = null, gxHubReady = false, gxHubInited = false, gxHubTab = "finder";

    function gxHubRelocate() {
        if (gxHubReady) return;
        gxHubReady = true;
        const taqdir = document.getElementById("para-top-taqdir");
        const dst1 = document.getElementById("gx-tab-taqdir");
        if (taqdir && dst1) { taqdir.style.display = ""; dst1.appendChild(taqdir); }
        const fate = document.getElementById("view-fate");
        const dst2 = document.getElementById("gx-tab-bashorat");
        if (fate && dst2) {
            Array.from(fate.children).forEach((c) => {
                if (!c.classList || !c.classList.contains("view-head")) dst2.appendChild(c);
            });
        }
    }

    function gxHubShow(which) {
        gxHubTab = which;
        document.querySelectorAll("#gx-hub-tabs .seg").forEach((x) => x.classList.toggle("active", x.dataset.gxhub === which));
        ["finder", "taqdir", "bashorat"].forEach((k) => {
            const el = document.getElementById("gx-tab-" + k);
            if (el) el.style.display = k === which ? "" : "none";
        });
        if (which === "finder") openGalaxy(); else stopGalaxy();
        if (which === "taqdir") { try { loadParaMarket(); } catch (e) {} }
        if (which === "bashorat") { try { initFate(); } catch (e) {} }
    }

    function loadGalaxyHub() {
        gxHubRelocate();
        if (!gxHubInited) {
            gxHubInited = true;
            document.querySelectorAll("#gx-hub-tabs [data-gxhub]").forEach((b) => {
                b.addEventListener("click", () => { sfx("click"); haptic("light"); gxHubShow(b.dataset.gxhub); });
            });
        }
        const tab = pendingGxTab || gxHubTab || "finder";
        pendingGxTab = null;
        gxHubShow(tab);
    }

    /* ═══════════════ 🔮 TAQDIR BASHORATI ═══════════════ */
    let fateInited = false, fateBusy = false;

    function initFate() {
        if (fateInited) return;
        fateInited = true;
        const go = document.getElementById("fate-go");
        const q = document.getElementById("fate-q");
        if (go) go.addEventListener("click", fateRun);
        if (q) q.addEventListener("keydown", (e) => { if (e.key === "Enter") fateRun(); });
    }

    function fateColor(score) {
        return score >= 85 ? "#ffcf5a" : score >= 65 ? "#ff6fae" :
               score >= 45 ? "#a06bff" : score >= 30 ? "#ff9f43" : "#ff5b6e";
    }

    async function fateRun() {
        if (fateBusy) return;
        const inp = document.getElementById("fate-q");
        const stage = document.getElementById("fate-stage");
        const q = (inp && inp.value || "").trim();
        if (!q) { toast(t("fate_empty", "@username yoki ID kiriting"), "error"); return; }
        fateBusy = true; haptic("medium"); sfx("click");
        stage.innerHTML = `<div class="fate-spin"><div class="fate-orb">🔮</div>
            <div class="fate-spin-txt">${escapeHtml(t("fate_spinning", "Taqdir g'ildiragi aylanmoqda…"))}</div></div>`;
        try {
            const [r] = await Promise.all([
                api("/treck-webapp/api/fate", { q }),
                new Promise((res) => setTimeout(res, 1700)),   // g'ildirak aylanishi
            ]);
            fateReveal(r);
        } catch (e) {
            const code = (e && e.message) || "generic";
            const map = {
                empty: t("fate_empty", "@username yoki ID kiriting"),
                not_found: t("fate_not_found", "Odam topilmadi"),
                self: t("fate_self", "O'zingiz bilan bo'lmaydi 😄"),
            };
            stage.innerHTML = `<div class="fate-err">${escapeHtml(map[code] || t("fate_err", "Xatolik"))}</div>`;
            hapticResult("error");
        } finally {
            fateBusy = false;
        }
    }

    function fateReveal(r) {
        const stage = document.getElementById("fate-stage");
        const score = r.score | 0, col = fateColor(score);
        const m = r.metrics || {};
        const verdict = t("fate_" + (r.verdict || "t3"), "Moslik");
        const reason = t("fate_rel_" + (r.rel || "neutral"), "Raqamlaringiz shunday deydi.");
        const C = 326.7;   // 2πr, r=52
        const metricRow = (icon, key, val) => `
            <div class="fate-metric">
                <div class="fate-metric-top"><span>${icon} ${escapeHtml(t(key, key))}</span><b>${val}%</b></div>
                <div class="fate-mbar"><span data-w="${val}"></span></div>
            </div>`;
        const numCol = (p) => `
            <div class="fate-num-col">
                <div class="fate-num-name">${escapeHtml(p.name)}</div>
                <div class="fate-numrow"><span>🌟 ${escapeHtml(t("fate_life_num", "Hayot yo'li"))}</span><b>${p.life_num}</b><i>${escapeHtml(t("fate_num_" + p.life_num, ""))}</i></div>
                <div class="fate-numrow"><span>🔤 ${escapeHtml(t("fate_name_num", "Ism raqami"))}</span><b>${p.name_num}</b><i>${escapeHtml(t("fate_num_" + p.name_num, ""))}</i></div>
                <div class="fate-numrow"><span>💗 ${escapeHtml(t("fate_soul_num", "Jon raqami"))}</span><b>${p.soul_num}</b><i>${escapeHtml(t("fate_num_" + p.soul_num, ""))}</i></div>
            </div>`;
        const birthHint = (!r.a.has_birth || !r.b.has_birth)
            ? `<div class="fate-birthhint">ℹ️ ${escapeHtml(t("fate_birth_hint", "Tug'ilgan kun kiritilsa hayot yo'li aniqroq bo'ladi"))}</div>` : "";
        stage.innerHTML = `
            <div class="fate-result">
                <div class="fate-avatars">
                    <span class="fate-ava"><img src="/treck-webapp/avatar/${r.a.user_id}" onerror="this.remove()"></span>
                    <span class="fate-heart" style="color:${col}">❤</span>
                    <span class="fate-ava"><img src="/treck-webapp/avatar/${r.b.user_id}" onerror="this.remove()"></span>
                </div>
                <div class="fate-names">${escapeHtml(r.a.name)} <span>&</span> ${escapeHtml(r.b.name)}</div>
                <div class="fate-ring">
                    <svg viewBox="0 0 120 120">
                        <circle cx="60" cy="60" r="52" class="fate-track"></circle>
                        <circle cx="60" cy="60" r="52" class="fate-prog" id="fate-prog"
                                stroke="${col}" stroke-dasharray="${C}" stroke-dashoffset="${C}"></circle>
                    </svg>
                    <div class="fate-pct" id="fate-pct" style="color:${col}">0%</div>
                </div>
                <div class="fate-verdict" style="color:${col}">${escapeHtml(verdict)}</div>
                <div class="fate-reason">“${escapeHtml(reason)}”</div>
                <div class="fate-nums">${numCol(r.a)}${numCol(r.b)}</div>
                ${birthHint}
                <div class="fate-metrics">
                    ${metricRow("💗", "fate_m_heart", m.heart | 0)}
                    ${metricRow("💬", "fate_m_talk", m.talk | 0)}
                    ${metricRow("🔥", "fate_m_passion", m.passion | 0)}
                </div>
                <button class="fate-retry" id="fate-retry">🔄 ${escapeHtml(t("fate_again", "Boshqa odam"))}</button>
            </div>`;
        // animatsiya: halqa, raqam, barlar
        requestAnimationFrame(() => {
            const prog = document.getElementById("fate-prog");
            if (prog) prog.style.strokeDashoffset = String(C * (1 - score / 100));
            stage.querySelectorAll(".fate-mbar span").forEach((s) => { s.style.width = (s.dataset.w || 0) + "%"; });
        });
        // raqam sanash
        const pct = document.getElementById("fate-pct");
        let cur = 0;
        const step = Math.max(1, Math.round(score / 28));
        const tmr = setInterval(() => {
            cur = Math.min(score, cur + step);
            if (pct) pct.textContent = cur + "%";
            if (cur >= score) { clearInterval(tmr); }
        }, 40);
        sfx("win"); hapticResult("success");
        const retry = document.getElementById("fate-retry");
        if (retry) retry.addEventListener("click", () => {
            const inp = document.getElementById("fate-q");
            if (inp) { inp.value = ""; inp.focus(); }
            stage.innerHTML = "";
        });
    }

    /* ═══════════════ 🏙 OLMOS SHAHRI ═══════════════ */
    let cityInited = false, cityBusy = false, cityTab = "mine", cityData = null;

    function initCity() {
        if (cityInited) return;
        cityInited = true;
        document.querySelectorAll("#city-tabs [data-city-tab]").forEach((b) => {
            b.addEventListener("click", () => {
                cityTab = b.dataset.cityTab;
                document.querySelectorAll("#city-tabs .seg").forEach((x) => x.classList.toggle("active", x === b));
                document.getElementById("city-mine").style.display = cityTab === "mine" ? "" : "none";
                document.getElementById("city-explore").style.display = cityTab === "explore" ? "" : "none";
                sfx("click"); haptic("light");
                if (cityTab === "explore") cityLoadExplore();
            });
        });
    }

    function citySky(level) { return level >= 9 ? 3 : level >= 5 ? 2 : 1; }

    function cityScene(p, big) {
        const stars = citySky(p.level) === 3 ? '<span class="city-stars"></span>' : "";
        const items = (p.items || []).map((it) =>
            `<span class="city-yitem"${big ? ` data-remove="${it.key}"` : ""}>${it.icon}</span>`).join("");
        return `<div class="city-scene sky${citySky(p.level)}${big ? " big" : ""}">
                ${stars}<span class="city-sun"></span>
                <span class="city-house">${p.house}</span>
                <span class="city-lvl">⭐${p.level}</span>
                <div class="city-yard">${items}</div>
            </div>`;
    }

    async function loadCity() {
        initCity();
        const box = document.getElementById("city-mine");
        try {
            cityData = await api("/treck-webapp/api/city_state", {});
            cityRenderMine(cityData);
        } catch (e) {
            box.innerHTML = `<div class="pm-empty">${escapeHtml(t("city_err", "Yuklab bo'lmadi"))}</div>`;
        }
    }

    function cityRenderMine(s) {
        const box = document.getElementById("city-mine");
        const me = s.me;
        const full = (me.items || []).length >= s.max_items;
        const upBtn = s.next_cost == null
            ? `<div class="city-max">🏆 ${escapeHtml(t("city_max", "Maksimal daraja!"))}</div>`
            : `<button class="city-up" id="city-up">⬆️ ${escapeHtml(t("city_upgrade", "Darajani oshirish"))} · ${fmt(s.next_cost)}💎</button>`;
        const shop = (s.catalog || []).map((c) => `
            <button class="city-shop-item${full ? " off" : ""}" data-buy="${c.key}">
                <span class="city-shop-ic">${c.icon}</span>
                <span class="city-shop-pr">${fmt(c.price)}💎</span>
            </button>`).join("");
        const partner = s.partner ? `
            <div class="city-partner">
                <div class="city-sub-h">💖 ${escapeHtml(t("city_partner", "Juftingizning uyi"))} — ${escapeHtml(s.partner.owner)}</div>
                ${cityScene(s.partner)}
            </div>` : "";
        box.innerHTML = `
            <div class="city-card">
                ${cityScene(me, true)}
                <div class="city-owner">
                    <div class="city-oname" id="city-name">${escapeHtml(me.name || me.owner)} <span class="city-edit" id="city-rename">✏️</span></div>
                    <div class="city-meta">🏅 #${s.rank} · 🏠 ${escapeHtml(t("city_level", "Daraja"))} ${me.level} · 💎 ${fmt(me.invested)}</div>
                </div>
                ${upBtn}
                <div class="city-hint">${escapeHtml(full ? t("city_full", "Hovli to'ldi — bezakni olib joy oching") : t("city_place_hint", "Bezakni bosib qo'ying · qo'yilganini bosib oling"))}</div>
                <div class="city-shop">${shop}</div>
            </div>
            ${partner}`;
        const up = document.getElementById("city-up");
        if (up) up.addEventListener("click", cityUpgrade);
        box.querySelectorAll("[data-buy]").forEach((b) => b.addEventListener("click", () => cityBuy(b.dataset.buy)));
        box.querySelectorAll(".city-card [data-remove]").forEach((b) => b.addEventListener("click", () => cityRemove(b.dataset.remove)));
        const rn = document.getElementById("city-rename");
        if (rn) rn.addEventListener("click", cityRename);
    }

    async function cityUpgrade() {
        if (cityBusy) return; cityBusy = true; haptic("medium");
        const up = document.getElementById("city-up"); if (up) up.disabled = true;
        try {
            const r = await api("/treck-webapp/api/city_upgrade", {});
            sfx("win"); hapticResult("success"); cityData = r; cityRenderMine(r);
            toast(t("city_upgraded", "🎉 Uy yangilandi!"), "success");
            if (typeof loadProfile === "function") loadProfile();
        } catch (e) {
            toast(cityErr((e && e.message) || "generic"), "error"); hapticResult("error");
        } finally { cityBusy = false; }
    }

    async function cityBuy(key) {
        if (cityBusy) return; cityBusy = true; haptic("light");
        try {
            const r = await api("/treck-webapp/api/city_buy", { key });
            sfx("click"); cityData = r; cityRenderMine(r);
            if (typeof loadProfile === "function") loadProfile();
        } catch (e) {
            toast(cityErr((e && e.message) || "generic"), "error"); hapticResult("error");
        } finally { cityBusy = false; }
    }

    async function cityRemove(key) {
        if (cityBusy) return; cityBusy = true;
        try {
            const r = await api("/treck-webapp/api/city_remove", { key });
            sfx("click"); haptic("light"); cityData = r; cityRenderMine(r);
        } catch (e) { toast(cityErr((e && e.message) || "generic"), "error"); }
        finally { cityBusy = false; }
    }

    function cityRename() {
        const cur = (cityData && cityData.me && cityData.me.name) || "";
        const go = async (val) => {
            try { const r = await api("/treck-webapp/api/city_rename", { name: val || "" }); cityData = r; cityRenderMine(r); }
            catch (e) { toast(cityErr((e && e.message) || "generic"), "error"); }
        };
        try {
            if (tg && tg.showPopup) { /* fallback to prompt */ }
        } catch (e) {}
        const val = window.prompt(t("city_rename_q", "Uy nomi:"), cur);
        if (val !== null) go(val.trim().slice(0, 40));
    }

    async function cityLoadExplore() {
        const box = document.getElementById("city-explore");
        box.innerHTML = `<div class="skeleton-list"></div>`;
        try {
            const r = await api("/treck-webapp/api/city_explore", {});
            const rows = r.plots || [];
            if (!rows.length) { box.innerHTML = `<div class="pm-empty">🌆 ${escapeHtml(t("city_empty", "Hali uylar yo'q"))}</div>`; return; }
            box.innerHTML = `<div class="city-explore-head">🌆 ${fmt(r.total)} ${escapeHtml(t("city_houses", "uy"))}</div>` +
                rows.map((p) => `
                    <div class="city-erow${p.me ? " me" : ""}${p.is_partner ? " partner" : ""}">
                        <div class="city-erank">${p.rank <= 3 ? ["🥇", "🥈", "🥉"][p.rank - 1] : "#" + p.rank}</div>
                        ${cityScene(p)}
                        <div class="city-einfo">
                            <div class="city-ename">${escapeHtml(p.name || p.owner)}${p.is_partner ? " 💖" : ""}${p.me ? ' <span class="city-you">' + escapeHtml(t("galaxy_you", "siz")) + "</span>" : ""}</div>
                            <div class="city-emeta">🏠 ${escapeHtml(t("city_level", "Daraja"))} ${p.level} · 💎 ${fmt(p.invested)} · ${(p.items || []).length} 🎍</div>
                        </div>
                    </div>`).join("");
        } catch (e) {
            box.innerHTML = `<div class="pm-empty">${escapeHtml(t("city_err", "Yuklab bo'lmadi"))}</div>`;
        }
    }

    function cityErr(code) {
        const map = {
            need_diamonds: t("city_need_diamonds", "Olmos yetmaydi"),
            max_level: t("city_max", "Maksimal daraja!"),
            full: t("city_full", "Hovli to'ldi"),
            bad_item: t("city_err", "Xatolik"),
        };
        return map[code] || t("city_err", "Xatolik");
    }

    /* ---------------- GLOBAL CHAT ---------------- */
    let gchatLastId = 0;
    let gchatPollTimer = null;
    let gchatCanModerate = false;
    let gchatInited = false;

    function initSupportTabs() {
        // Tablar UCHTA ko'rinishda bor: oddiy Yordam, admin Support va Global chat.
        // Admin "Yordam" bosganda `admin-support` ga yo'naltiriladi, shuning uchun
        // tab shu yerda ham bo'lishi shart — aks holda operator global chatga
        // umuman o'ta olmaydi.
        document.querySelectorAll("[data-goto-gchat]").forEach((btn) => {
            btn.addEventListener("click", () => goTo("gchat"));
        });
        document.querySelectorAll("[data-goto-support]").forEach((btn) => {
            // Operator/admin uchun Yordam = suhbatlar ro'yxati (admin-support),
            // oddiy o'yinchi uchun = o'z chati. Navigatsiyadagi bilan bir xil qoida.
            btn.addEventListener("click", () => goTo(isSupportAdmin ? "admin-support" : "support"));
        });
    }

    function initGchat() {
        if (gchatInited) return;
        gchatInited = true;
        const input = document.getElementById("gchat-input");
        document.getElementById("gchat-send-btn").addEventListener("click", gchatSend);
        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); gchatSend(); }
        });
    }

    let gchatReplyTo = null;

    function gchatAvatar(uid, name) {
        const initial = (name || "?").trim().charAt(0).toUpperCase() || "?";
        return `<div class="gc-av" data-uid="${uid}">
            <span>${escapeHtml(initial)}</span>
            <img src="/treck-webapp/avatar/${uid}" alt="" loading="lazy"
                 onload="this.classList.add('ok')" onerror="this.remove()">
        </div>`;
    }

    function gchatRender(msgs, append) {
        const box = document.getElementById("gchat-messages");
        if (!box) return;
        // Pastda turgan bo'lsagina avtomatik pastga suramiz — odam yuqorini
        // o'qiyotgan bo'lsa, yangi xabar uni tortib ketmasligi kerak.
        const wasAtBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;

        if (!append) box.innerHTML = "";
        if (!append && !msgs.length) {
            box.innerHTML = `<div class="gchat-empty">${t("gchat_empty")}</div>`;
            return;
        }
        const empty = box.querySelector(".gchat-empty");
        if (empty) empty.remove();

        msgs.forEach((m) => {
            const mine = m.user_id === gchatMe;
            // Ketma-ket bir odamning xabarlari guruhlanadi (Telegramdagi kabi):
            // takroriy avatar va ism ko'rsatilmaydi.
            const prev = box.lastElementChild;
            const grouped = prev && prev.dataset && prev.dataset.uid === String(m.user_id)
                && (m.ts - parseInt(prev.dataset.ts || "0", 10)) < 300;

            const el = document.createElement("div");
            el.className = "gc-row" + (mine ? " mine" : "") + (grouped ? " grouped" : "");
            el.dataset.uid = String(m.user_id);
            el.dataset.ts = String(m.ts);
            el.dataset.mid = String(m.id);

            const time = new Date(m.ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            const reply = m.reply ? `
                <div class="gc-reply">
                    <div class="gc-reply-name">${escapeHtml(m.reply.name)}</div>
                    <div class="gc-reply-text">${escapeHtml(m.reply.text)}</div>
                </div>` : "";

            el.innerHTML = `
                ${!mine && !grouped ? gchatAvatar(m.user_id, m.name) : '<div class="gc-av-sp"></div>'}
                <div class="gc-bubble">
                    ${!mine && !grouped ? `<div class="gc-name">${escapeHtml(m.name)}</div>` : ""}
                    ${reply}
                    <div class="gc-text">${escapeHtml(m.text)}</div>
                    <div class="gc-meta">
                        <span class="gc-time">${time}</span>
                        <button class="gc-act gc-reply-btn" title="${t("gchat_reply")}"><i class="fa-solid fa-reply"></i></button>
                        ${gchatCanModerate ? `
                            <button class="gc-act gc-mute-btn" title="${t("gchat_mute")}"><i class="fa-solid fa-volume-xmark"></i></button>
                            <button class="gc-act gc-del-btn" title="${t("gchat_delete")}"><i class="fa-solid fa-trash-can"></i></button>` : ""}
                    </div>
                </div>`;
            box.appendChild(el);
            if (m.id > gchatLastId) gchatLastId = m.id;

            el.querySelector(".gc-reply-btn").addEventListener("click", () => {
                gchatReplyTo = { id: m.id, name: m.name, text: m.text };
                gchatRenderReplyBar();
                document.getElementById("gchat-input").focus();
            });
            const delBtn = el.querySelector(".gc-del-btn");
            if (delBtn) delBtn.addEventListener("click", async () => {
                try {
                    await api("/treck-webapp/api/global_chat_delete", { message_id: m.id });
                    el.remove();
                } catch (e) { toast(t("toast_generic_error"), "error"); }
            });
            const muteBtn = el.querySelector(".gc-mute-btn");
            if (muteBtn) muteBtn.addEventListener("click", async () => {
                if (!(await tgConfirm(t("gchat_mute_confirm").replace("{name}", m.name)))) return;
                try {
                    await api("/treck-webapp/api/global_chat_mute", { user_id: m.user_id, minutes: 30 });
                    toast(t("gchat_muted").replace("{name}", m.name), "success");
                } catch (e) { toast(t("toast_generic_error"), "error"); }
            });
        });

        if (wasAtBottom || !append) box.scrollTop = box.scrollHeight;
    }

    function gchatRenderReplyBar() {
        const bar = document.getElementById("gchat-reply-bar");
        if (!bar) return;
        if (!gchatReplyTo) { bar.style.display = "none"; bar.innerHTML = ""; return; }
        bar.style.display = "";
        bar.innerHTML = `
            <div class="gc-reply-strip">
                <div>
                    <div class="gc-reply-name">${escapeHtml(gchatReplyTo.name)}</div>
                    <div class="gc-reply-text">${escapeHtml(gchatReplyTo.text.slice(0, 80))}</div>
                </div>
                <button class="gc-act" id="gchat-reply-cancel"><i class="fa-solid fa-xmark"></i></button>
            </div>`;
        document.getElementById("gchat-reply-cancel").addEventListener("click", () => {
            gchatReplyTo = null;
            gchatRenderReplyBar();
        });
    }

    let gchatMe = 0;
    async function gchatLoad(incremental) {
        try {
            const res = await api("/treck-webapp/api/global_chat_history",
                { after_id: incremental ? gchatLastId : 0 });
            if (!res || !res.ok) return;
            gchatMe = res.me;
            gchatCanModerate = !!res.can_moderate;
            if (!incremental) gchatLastId = 0;
            if (res.messages.length || !incremental) gchatRender(res.messages, !!incremental);
        } catch (e) { /* keyingi pollingda qayta urinadi */ }
    }

    async function gchatSend() {
        const input = document.getElementById("gchat-input");
        const hint = document.getElementById("gchat-hint");
        const text = (input.value || "").trim();
        if (!text) return;
        try {
            const res = await api("/treck-webapp/api/global_chat_send",
                { text, reply_to: gchatReplyTo ? gchatReplyTo.id : 0 });
            if (res && res.ok) {
                input.value = "";
                gchatReplyTo = null;
                gchatRenderReplyBar();
                hint.textContent = "";
                hint.className = "gchat-hint";
                await gchatLoad(true);
            } else {
                hint.className = "gchat-hint err";
                hint.textContent = t("gchat_err_" + ((res && res.error) || "generic")) || t("toast_generic_error");
            }
        } catch (e) {
            hint.className = "gchat-hint err";
            hint.textContent = t("toast_generic_error");
        }
    }

    function startGchatPolling() {
        stopGchatPolling();
        gchatPollTimer = setInterval(() => gchatLoad(true), 4000);
    }
    function stopGchatPolling() {
        if (gchatPollTimer) { clearInterval(gchatPollTimer); gchatPollTimer = null; }
    }

    /* ---------------- O'YINLAR (TRECK MAFIYA) ---------------- */
    // Ovozlar Web Audio bilan JOYIDA sintez qilinadi — hech qanday audio fayl
    // yuklanmaydi, ya'ni qo'shimcha so'rov ham, kechikish ham yo'q.
    let gamesAudioCtx = null;

    function sfx(kind) {
        try {
            if (!gamesAudioCtx) {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return;
                gamesAudioCtx = new AC();
            }
            const ctx = gamesAudioCtx;
            if (ctx.state === "suspended") ctx.resume();
            const now = ctx.currentTime;

            const tone = (freq, start, dur, type, vol) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = type || "sine";
                osc.frequency.setValueAtTime(freq, now + start);
                gain.gain.setValueAtTime(0, now + start);
                gain.gain.linearRampToValueAtTime(vol == null ? 0.14 : vol, now + start + 0.012);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
                osc.connect(gain); gain.connect(ctx.destination);
                osc.start(now + start); osc.stop(now + start + dur + 0.02);
            };

            if (kind === "click") tone(520, 0, 0.06, "triangle", 0.07);
            else if (kind === "bet") { tone(440, 0, 0.09, "triangle"); tone(660, 0.07, 0.12, "triangle"); }
            else if (kind === "win") {
                [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.3, "sine", 0.15));
            } else if (kind === "lose") {
                tone(300, 0, 0.18, "sawtooth", 0.1); tone(190, 0.14, 0.32, "sawtooth", 0.1);
            } else if (kind === "spin") {
                for (let i = 0; i < 9; i++) tone(300 + i * 45, i * 0.075, 0.06, "square", 0.05);
            } else if (kind === "flip") {
                for (let i = 0; i < 12; i++) tone(600 + (i % 2 ? 180 : 0), i * 0.075, 0.045, "triangle", 0.05);
            }
        } catch (e) { /* ovoz ishlamasa o'yin baribir ishlayveradi */ }
    }

    function haptic(style) {
        try { window.Telegram.WebApp.HapticFeedback.impactOccurred(style || "medium"); } catch (e) {}
    }
    function hapticResult(type) {
        try { window.Telegram.WebApp.HapticFeedback.notificationOccurred(type); } catch (e) {}
    }

    let gamesCurrency = "dollar";
    let gamesTab = null;
    let gamesPollTimer = null;
    let gamesState = null;
    let guessChoice = null;
    let gamesBusy = false;

    const gamesFmt = (n) => (n || 0).toLocaleString("ru-RU").replace(/,/g, " ");
    const gamesIco = () => "🎟";

    const GAMES_LIST = ["roulette", "duel", "guess", "chest", "coin", "dice", "wheel", "mines", "pvp", "pvpmatch"];

    /** `key` berilsa o'sha o'yin ochiladi, null bo'lsa lobbiga qaytadi. */
    function gamesOpen(key) {
        gamesTab = key;
        // "pvp-chess" kabi kalitlar bitta umumiy "pvp" paneliga tushadi.
        const isPvp = !!key && key.indexOf("pvp-") === 0;
        if (isPvp) pvpGame = key.slice(4);
        if (key !== "pvpmatch") { pvpStopPolling(); pvpCode = null; pvpView = null; }
        const panelKey = isPvp ? "pvp" : key;
        GAMES_LIST.forEach((k) => {
            const p = document.getElementById("games-panel-" + k);
            if (p) p.style.display = k === panelKey ? "" : "none";
        });
        const lobby = document.getElementById("games-lobby");
        const bar = document.getElementById("games-back-bar");
        const sw = document.getElementById("games-cur-switch");
        if (lobby) lobby.style.display = key ? "none" : "";
        if (bar) bar.style.display = key ? "" : "none";
        if (sw) sw.style.display = key && key !== "chest" && key !== "pvpmatch" ? "" : "none";
        if (key) {
            const card = document.querySelector(`#games-lobby [data-games-tab="${key}"] .games-card-name`);
            document.getElementById("games-back-title").textContent = card ? card.textContent : "";
        }
        if (isPvp) { renderPvpCreate(); pvpLoadMine(); }
        renderGames();
    }

    function initGames() {
        document.querySelectorAll("#games-lobby [data-games-tab]").forEach((btn) => {
            btn.addEventListener("click", () => {
                gamesOpen(btn.dataset.gamesTab);
                sfx("click"); haptic("light");
            });
        });
        document.getElementById("games-back-btn").addEventListener("click", () => {
            // O'yin doskasidan orqaga — o'sha o'yinning taklif sahifasiga.
            gamesOpen(gamesTab === "pvpmatch" ? "pvp-" + (pvpView ? pvpView.game : pvpGame) : null);
            sfx("click"); haptic("light");
        });

        document.querySelectorAll("#games-cur-switch [data-cur]").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("#games-cur-switch [data-cur]").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                gamesCurrency = btn.dataset.cur;
                sfx("click"); haptic("light");
                renderGames();
            });
        });

        document.getElementById("games-roulette-btn").addEventListener("click", gamesPlaceRouletteBet);
        document.getElementById("games-duel-btn").addEventListener("click", gamesCreateDuel);
        document.getElementById("games-guess-btn").addEventListener("click", gamesPlayGuess);

        buildGuessGrid();
        setupSimpleGames();
        pvpInit();
        loadGamesState();
    }

    // --- Yangi yakka o'yinlar: tanga, zar, chark, mina ---
    let coinChoice = null, diceChoice = null, minePicks = 1;

    function gamesPickRow(rowId, attr, onPick) {
        document.querySelectorAll(`#${rowId} [data-${attr}]`).forEach((b) => {
            b.addEventListener("click", () => {
                document.querySelectorAll(`#${rowId} [data-${attr}]`).forEach((x) => x.classList.remove("sel"));
                b.classList.add("sel");
                onPick(b.dataset[attr]);
                sfx("click"); haptic("light");
            });
        });
    }

    function buildMinesUi() {
        const grid = document.getElementById("games-mines-grid");
        const row = document.getElementById("games-mines-choice");
        if (!grid || !row) return;
        grid.innerHTML = "";
        for (let i = 0; i < 9; i++) {
            const t = document.createElement("div");
            t.className = "games-mine-tile";
            t.dataset.i = String(i);
            t.textContent = "";
            grid.appendChild(t);
        }
        const mults = (gamesState && gamesState.single && gamesState.single.mines) || {};
        row.innerHTML = Object.keys(mults).map((k) =>
            `<button class="games-choice${k === "1" ? " sel" : ""}" data-picks="${k}">${k} · ×${mults[k]}</button>`).join("");
        row.querySelectorAll("[data-picks]").forEach((b) => {
            b.addEventListener("click", () => {
                row.querySelectorAll("[data-picks]").forEach((x) => x.classList.remove("sel"));
                b.classList.add("sel");
                minePicks = parseInt(b.dataset.picks, 10);
                document.getElementById("games-mines-mult").textContent = "×" + mults[minePicks];
                sfx("click"); haptic("light");
            });
        });
        if (mults[1]) document.getElementById("games-mines-mult").textContent = "×" + mults[1];
    }

    function gamesShowResult(boxId, won, text) {
        const box = document.getElementById(boxId);
        box.style.display = "";
        box.className = "games-result " + (won ? "win" : "lose");
        box.textContent = (won ? "🏆 " : "💀 ") + text;
        if (won) { sfx("win"); hapticResult("success"); }
        else { sfx("lose"); hapticResult("error"); }
    }

    async function gamesPlaySimple(path, payload, hintId, boxId, onResult, delay) {
        if (gamesBusy) return;
        gamesBusy = true;
        document.getElementById(boxId).style.display = "none";
        try {
            const res = await api(path, Object.assign({ currency: gamesCurrency }, payload));
            if (!res || !res.ok) { gamesError(hintId, res); gamesBusy = false; return; }
            sfx("spin"); haptic("medium");
            setTimeout(async () => {
                onResult(res);
                document.getElementById(hintId).textContent = "";
                await loadGamesState();
                gamesBusy = false;
            }, delay || 700);
        } catch (e) { gamesError(hintId, e && e.data); gamesBusy = false; }
    }

    function setupSimpleGames() {
        gamesPickRow("games-coin-choice", "coin", (v) => { coinChoice = v; });
        gamesPickRow("games-dice-choice", "dice", (v) => { diceChoice = v; });

        document.getElementById("games-coin-btn").addEventListener("click", () => {
            const amount = gamesReadAmount("games-coin-amount");
            if (!coinChoice) { const h = document.getElementById("games-coin-hint"); h.className = "games-hint err"; h.textContent = t("games_pick_first"); return; }
            if (!amount) return;
            document.getElementById("games-coin2").classList.add("flipping");
            gamesPlaySimple("/treck-webapp/api/games_coin", { amount, choice: coinChoice },
                "games-coin-hint", "games-coin-result", (res) => {
                    document.getElementById("games-coin2").classList.remove("flipping");
                    document.getElementById("games-coin2-face").textContent = res.won ? "🏆" : "💀";
                    gamesShowResult("games-coin-result", res.won,
                        res.won ? t("games_you_won").replace("{amount}", gamesFmt(res.payout) + " " + gamesIco())
                                : t("games_result_was").replace("{result}", t("games_coin_" + (res.result === "bosh" ? "heads" : "tails"))));
                }, 1100);
        });

        document.getElementById("games-dice-btn").addEventListener("click", () => {
            const amount = gamesReadAmount("games-dice-amount");
            if (!diceChoice) { const h = document.getElementById("games-dice-hint"); h.className = "games-hint err"; h.textContent = t("games_pick_first"); return; }
            if (!amount) return;
            document.getElementById("games-dice-face").classList.add("rolling");
            gamesPlaySimple("/treck-webapp/api/games_dice", { amount, choice: diceChoice },
                "games-dice-hint", "games-dice-result", (res) => {
                    const el = document.getElementById("games-dice-face");
                    el.classList.remove("rolling");
                    el.textContent = ["⚀","⚁","⚂","⚃","⚄","⚅"][res.result - 1] || "🎲";
                    gamesShowResult("games-dice-result", res.won,
                        res.won ? t("games_you_won").replace("{amount}", gamesFmt(res.payout) + " " + gamesIco())
                                : t("games_result_was").replace("{result}", res.result));
                }, 850);
        });

        document.getElementById("games-wheel-btn").addEventListener("click", () => {
            const amount = gamesReadAmount("games-wheel-amount");
            if (!amount) return;
            const w = document.getElementById("games-wheel2");
            w.classList.add("spinning");
            gamesPlaySimple("/treck-webapp/api/games_wheel", { amount },
                "games-wheel-hint", "games-wheel-result", (res) => {
                    w.classList.remove("spinning");
                    document.getElementById("games-wheel-mult").textContent = "×" + res.multiplier;
                    gamesShowResult("games-wheel-result", res.won,
                        res.won ? t("games_you_won").replace("{amount}", gamesFmt(res.payout) + " " + gamesIco())
                                : t("games_you_lost"));
                }, 1500);
        });

        document.getElementById("games-mines-btn").addEventListener("click", () => {
            const amount = gamesReadAmount("games-mines-amount");
            if (!amount) return;
            document.querySelectorAll("#games-mines-grid .games-mine-tile").forEach((t) => {
                t.className = "games-mine-tile"; t.textContent = "";
            });
            gamesPlaySimple("/treck-webapp/api/games_mines", { amount, picks: minePicks },
                "games-mines-hint", "games-mines-result", (res) => {
                    (res.opened || []).forEach((i) => {
                        const el = document.querySelector(`#games-mines-grid [data-i="${i}"]`);
                        if (!el) return;
                        const boom = (res.hit || []).includes(i);
                        el.classList.add(boom ? "boom" : "safe");
                        el.textContent = boom ? "💣" : "💎";
                    });
                    gamesShowResult("games-mines-result", res.won,
                        res.won ? t("games_you_won").replace("{amount}", gamesFmt(res.payout) + " " + gamesIco())
                                : t("games_you_lost"));
                }, 800);
        });
    }

    function buildGuessGrid() {
        const grid = document.getElementById("games-guess-grid");
        if (!grid) return;
        const n = (gamesState && gamesState.guess && gamesState.guess.options) || 6;
        grid.innerHTML = "";
        for (let i = 1; i <= n; i++) {
            const card = document.createElement("div");
            card.className = "games-guess-card";
            card.textContent = String(i);
            card.dataset.n = String(i);
            card.addEventListener("click", () => {
                if (gamesBusy) return;
                grid.querySelectorAll(".games-guess-card").forEach((c) => c.classList.remove("sel", "hit", "miss"));
                card.classList.add("sel");
                guessChoice = i;
                sfx("click"); haptic("light");
            });
            grid.appendChild(card);
        }
    }

    async function loadGamesState() {
        try {
            gamesState = await api("/treck-webapp/api/games_state", {});
            renderGames();
        } catch (e) { /* jim — keyingi pollingda qayta urinadi */ }
    }

    function renderGames() {
        if (!gamesState) return;
        const b = gamesState.balance || {};
        document.getElementById("games-bal-dollar").textContent = gamesFmt(b.chips != null ? b.chips : b.dollar);
        const bonusEl = document.getElementById("games-bal-diamond");
        if (bonusEl) bonusEl.textContent = gamesState.chests_left != null ? gamesState.chests_left : "—";

        const g = gamesState.guess || {};
        const multEl = document.getElementById("games-guess-mult");
        if (multEl && g.multiplier) multEl.textContent = "×" + g.multiplier;

        renderRoulette();
        renderDuels();
        renderChests();
        buildMinesUi();
        if (gamesTab && gamesTab.indexOf("pvp-") === 0) renderPvpCreate();
    }

    function renderRoulette() {
        const r = (gamesState.rounds || {})[gamesCurrency];
        if (!r) return;
        document.getElementById("games-pot").textContent = gamesFmt(r.pot) + " " + gamesIco();
        const secs = r.ends_in || 0;
        document.getElementById("games-timer").textContent =
            secs > 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : "—";

        const wheel = document.getElementById("games-wheel");
        if (wheel) wheel.classList.toggle("spinning", secs > 0 && secs <= 10);

        const btn = document.getElementById("games-roulette-btn");
        const hint = document.getElementById("games-roulette-hint");
        if (r.you_in) {
            btn.disabled = true;
            hint.className = "games-hint win";
            hint.textContent = t("games_you_are_in");
        } else {
            btn.disabled = false;
            hint.className = "games-hint";
            const lim = (gamesState.limits || {})[gamesCurrency] || {};
            hint.textContent = t("games_limits_hint")
                .replace("{min}", gamesFmt(lim.min)).replace("{max}", gamesFmt(lim.max));
        }

        const box = document.getElementById("games-roulette-players");
        const players = r.players || [];
        if (!players.length) {
            box.innerHTML = `<div class="games-empty">${t("games_no_players")}</div>`;
        } else {
            const total = players.reduce((s, p) => s + p.amount, 0) || 1;
            box.innerHTML = players.map((p) => `
                <div class="games-row">
                    <div>
                        <div class="games-row-name">${escapeHtml(p.name)}</div>
                        <div class="games-row-sub">${((p.amount / total) * 100).toFixed(1)}%</div>
                    </div>
                    <div class="games-row-amt">${gamesFmt(p.amount)} ${gamesIco()}</div>
                </div>
            `).join("");
        }

        const last = gamesState.last_round;
        const lastBox = document.getElementById("games-last-winner");
        if (last) {
            lastBox.style.display = "";
            lastBox.innerHTML = "🏆 " + t("games_last_winner")
                .replace("{name}", escapeHtml(last.winner))
                .replace("{amount}", gamesFmt(last.payout) + " 🎟");
        } else {
            lastBox.style.display = "none";
        }
    }

    // Standart emoji'da xazina sandig'i yo'q (🥉🎁 sandiqqa o'xshamaydi),
    // shuning uchun har bir darajani o'z metalida SVG qilib chizamiz.
    const CHEST_COLORS = {
        bronze:   ["#e8b183", "#b5762f", "#5e3a12"],
        silver:   ["#f2f3f7", "#b9bcc4", "#6f747d"],
        gold:     ["#ffe89a", "#f0c419", "#8c6d06"],
        platinum: ["#f4f9fd", "#c2ced8", "#71818f"],
        diamond:  ["#c9f4ff", "#5cd8ff", "#186c88"],
        elite:    ["#f6c2ff", "#b44cff", "#4d1478"],
    };

    function chestSvg(key) {
        const c = CHEST_COLORS[key] || ["#ddd", "#999", "#555"];
        const i = "chg-" + key;
        return `
        <svg class="chest-svg" viewBox="0 0 64 54" role="img" aria-hidden="true">
            <defs>
                <linearGradient id="${i}" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="${c[0]}"/>
                    <stop offset=".5" stop-color="${c[1]}"/>
                    <stop offset="1" stop-color="${c[2]}"/>
                </linearGradient>
                <linearGradient id="${i}-b" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="${c[1]}"/>
                    <stop offset="1" stop-color="${c[2]}"/>
                </linearGradient>
            </defs>
            <path d="M7 25 A25 19 0 0 1 57 25 Z" fill="url(#${i})" stroke="${c[2]}" stroke-width="1.5" stroke-linejoin="round"/>
            <path d="M13 22 A19 14 0 0 1 39 14" fill="none" stroke="${c[0]}" stroke-width="2.2" stroke-linecap="round" opacity=".65"/>
            <rect x="7" y="25" width="50" height="24" rx="3" fill="url(#${i})" stroke="${c[2]}" stroke-width="1.5"/>
            <path d="M18 8.5 L18 49" stroke="url(#${i}-b)" stroke-width="3.4" opacity=".9"/>
            <path d="M46 8.5 L46 49" stroke="url(#${i}-b)" stroke-width="3.4" opacity=".9"/>
            <rect x="5" y="22.5" width="54" height="5.4" rx="2.7" fill="url(#${i}-b)" stroke="${c[2]}" stroke-width=".8"/>
            <rect x="26.5" y="23.5" width="11" height="14" rx="2.4" fill="url(#${i}-b)" stroke="${c[2]}" stroke-width="1"/>
            <circle cx="32" cy="29" r="2.2" fill="${c[2]}"/>
            <rect x="31.1" y="29" width="1.9" height="4.8" rx=".95" fill="${c[2]}"/>
            <circle cx="11" cy="45" r="1.5" fill="${c[0]}" opacity=".8"/>
            <circle cx="53" cy="45" r="1.5" fill="${c[0]}" opacity=".8"/>
        </svg>`;
    }

    function renderChests() {
        const grid = document.getElementById("games-chest-grid");
        if (!grid) return;
        const chests = gamesState.chests || [];
        grid.innerHTML = chests.map((c) => `
            <div class="games-chest-tile ${c.currency === "diamond" ? "rich" : ""}" data-chest="${c.key}">
                <div class="ico">${chestSvg(c.key)}</div>
                <div class="nm">${t("games_chest_" + c.key)}</div>
                <div class="ct">${t("games_chest_count").replace("{n}", c.count)}</div>
                <div class="pr">${gamesFmt(c.price)} 🎟</div>
                <div class="lt">${c.loot.join(" ")}</div>
            </div>
        `).join("");
        grid.querySelectorAll("[data-chest]").forEach((el) => {
            el.addEventListener("click", () => gamesOpenChest(el.dataset.chest));
        });
    }

    async function gamesOpenChest(key) {
        if (gamesBusy) return;
        gamesBusy = true;
        const box = document.getElementById("games-chest-open");
        box.style.display = "none";
        try {
            const res = await api("/treck-webapp/api/games_chest_open", { chest: key });
            if (!res || !res.ok) {
                toast(t("games_err_" + ((res && res.error) || "generic")) || t("toast_generic_error"), "error");
                sfx("lose"); hapticResult("error");
                gamesBusy = false;
                return;
            }
            sfx("spin"); haptic("heavy");
            setTimeout(async () => {
                box.style.display = "";
                box.innerHTML = `
                    <div class="won">${res.items.map((i) => i.icon).join(" ")}</div>
                    <div class="lbl">${t("games_chest_won")}</div>`;
                sfx("win"); hapticResult("success");
                await loadGamesState();
                gamesBusy = false;
            }, 650);
        } catch (e) {
            toast(t("toast_generic_error"), "error");
            gamesBusy = false;
        }
    }

    function renderDuels() {
        const box = document.getElementById("games-duel-list");
        if (!box) return;
        const duels = (gamesState.duels || []).filter((d) => d.currency === gamesCurrency);
        if (!duels.length) {
            box.innerHTML = `<div class="games-empty">${t("games_no_duels")}</div>`;
            return;
        }
        const ico = "🎟";
        box.innerHTML = duels.map((d) => `
            <div class="games-row ${d.is_yours ? "you" : ""}">
                <div>
                    <div class="games-row-name">${escapeHtml(d.creator)}</div>
                    <div class="games-row-sub">${gamesFmt(d.amount)} ${ico}</div>
                </div>
                <button class="games-mini-cta ${d.is_yours ? "danger" : ""}" data-duel="${d.id}" data-own="${d.is_yours ? 1 : 0}">
                    ${d.is_yours ? t("games_duel_cancel") : t("games_duel_join")}
                </button>
            </div>
        `).join("");
        box.querySelectorAll("[data-duel]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const id = parseInt(btn.dataset.duel, 10);
                if (btn.dataset.own === "1") gamesCancelDuel(id); else gamesJoinDuel(id);
            });
        });
    }

    function gamesReadAmount(inputId) {
        const el = document.getElementById(inputId);
        const v = parseInt((el.value || "").replace(/\s/g, ""), 10);
        return Number.isFinite(v) && v > 0 ? v : 0;
    }

    function gamesError(hintId, res) {
        const hint = document.getElementById(hintId);
        const key = "games_err_" + (res && res.error ? res.error : "generic");
        hint.className = "games-hint err";
        hint.textContent = t(key) || t("toast_generic_error");
        sfx("lose"); hapticResult("error");
    }

    async function gamesPlaceRouletteBet() {
        if (gamesBusy) return;
        const amount = gamesReadAmount("games-roulette-amount");
        if (!amount) return;
        gamesBusy = true;
        try {
            const res = await api("/treck-webapp/api/games_roulette_bet",
                { currency: gamesCurrency, amount });
            if (res && res.ok) {
                sfx("bet"); haptic("medium");
                document.getElementById("games-roulette-amount").value = "";
                await loadGamesState();
            } else gamesError("games-roulette-hint", res);
        } catch (e) { gamesError("games-roulette-hint", e && e.data); }
        gamesBusy = false;
    }

    async function gamesCreateDuel() {
        if (gamesBusy) return;
        const amount = gamesReadAmount("games-duel-amount");
        if (!amount) return;
        gamesBusy = true;
        try {
            const res = await api("/treck-webapp/api/games_duel_create",
                { currency: gamesCurrency, amount });
            if (res && res.ok) {
                sfx("bet"); haptic("medium");
                document.getElementById("games-duel-amount").value = "";
                document.getElementById("games-duel-hint").textContent = "";
                await loadGamesState();
            } else gamesError("games-duel-hint", res);
        } catch (e) { gamesError("games-duel-hint", e && e.data); }
        gamesBusy = false;
    }

    async function gamesCancelDuel(id) {
        try {
            const res = await api("/treck-webapp/api/games_duel_cancel", { duel_id: id });
            if (res && res.ok) { sfx("click"); haptic("light"); await loadGamesState(); }
            else gamesError("games-duel-hint", res);
        } catch (e) { gamesError("games-duel-hint", e && e.data); }
    }

    async function gamesJoinDuel(id) {
        if (gamesBusy) return;
        gamesBusy = true;
        const coin = document.getElementById("games-coin");
        const hint = document.getElementById("games-duel-hint");
        try {
            const res = await api("/treck-webapp/api/games_duel_join", { duel_id: id });
            if (!res || !res.ok) { gamesError("games-duel-hint", res); gamesBusy = false; return; }

            // Natija darhol ma'lum, lekin tangani aylantirib ko'rsatamiz.
            coin.classList.add("flipping");
            sfx("flip"); haptic("heavy");
            setTimeout(async () => {
                coin.classList.remove("flipping");
                const ico = "🎟";
                document.getElementById("games-coin-face").textContent = res.you_won ? "🏆" : "💀";
                hint.className = "games-hint " + (res.you_won ? "win" : "err");
                hint.textContent = res.you_won
                    ? t("games_duel_won").replace("{amount}", gamesFmt(res.payout) + " " + ico)
                    : t("games_duel_lost");
                if (res.you_won) { sfx("win"); hapticResult("success"); }
                else { sfx("lose"); hapticResult("error"); }
                await loadGamesState();
                gamesBusy = false;
            }, 1100);
        } catch (e) {
            gamesError("games-duel-hint", e && e.data);
            gamesBusy = false;
        }
    }

    async function gamesPlayGuess() {
        if (gamesBusy) return;
        const amount = gamesReadAmount("games-guess-amount");
        const hint = document.getElementById("games-guess-hint");
        if (!guessChoice) {
            hint.className = "games-hint err";
            hint.textContent = t("games_guess_pick_first");
            return;
        }
        if (!amount) return;

        gamesBusy = true;
        const box = document.getElementById("games-guess-result");
        box.style.display = "none";
        try {
            const res = await api("/treck-webapp/api/games_guess",
                { currency: gamesCurrency, amount, choice: guessChoice });
            if (!res || !res.ok) { gamesError("games-guess-hint", res); gamesBusy = false; return; }

            sfx("spin"); haptic("medium");
            const grid = document.getElementById("games-guess-grid");
            setTimeout(() => {
                grid.querySelectorAll(".games-guess-card").forEach((c) => {
                    const n = parseInt(c.dataset.n, 10);
                    c.classList.remove("sel");
                    if (n === res.result) c.classList.add("hit");
                    else if (n === guessChoice) c.classList.add("miss");
                });
                const ico = "🎟";
                box.style.display = "";
                box.className = "games-result " + (res.won ? "win" : "lose");
                box.textContent = res.won
                    ? "🏆 " + t("games_guess_won").replace("{amount}", gamesFmt(res.payout) + " " + ico)
                    : "💀 " + t("games_guess_lost").replace("{n}", res.result);
                hint.textContent = "";
                if (res.won) { sfx("win"); hapticResult("success"); }
                else { sfx("lose"); hapticResult("error"); }
                loadGamesState();
                gamesBusy = false;
            }, 700);
        } catch (e) {
            gamesError("games-guess-hint", e && e.data);
            gamesBusy = false;
        }
    }

    function startGamesPolling() {
        stopGamesPolling();
        gamesPollTimer = setInterval(() => {
            if (!gamesBusy) loadGamesState();
        }, 5000);
    }

    function stopGamesPolling() {
        if (gamesPollTimer) { clearInterval(gamesPollTimer); gamesPollTimer = null; }
    }
    /* ================= NFT MARKET ================= */
    // Telegramdagidek: sovg'alar qimirlab turadi (faqat ekranda ko'ringanlari —
    // telefon qotmasligi uchun), Collectibles o'z fon rangi va naqshi bilan.
    const NM = {
        tab: "gifts", adminTab: "overview", historyTab: "gifts",
        gifts: [], resaleTypes: [], resaleType: null, resalePage: 1, resaleItems: [],
        aGifts: [], aTypes: [], aRate: null, aFilter: "all", aSearch: "", aType: null, aPage: 1, aItems: [],
        aPremium: [], budget: null,
    };
    const nmAnims = new Map();
    let nmObserver = null;

    const NFT_STATUS_LABELS = {
        get sent() { return t("nft_status_sent"); },
        get refunded() { return t("nft_status_refunded"); },
        get pending() { return t("nft_status_pending"); },
    };

    function nmErr(e) {
        const code = e && e.message;
        const map = {
            username_required: "nft_username_required",
            not_enough_diamond: "nft_not_enough_diamond",
            stars_balance_low: "nft_stars_balance_low",
            not_available: "nm_not_available",
            bad_username: "nm_bad_username",
            user_not_found_tg: "nm_user_not_found",
            owner_cannot_buy: "nm_owner_cannot",
            one_per_user_limit: "nft_one_per_user_limit",
            too_many_attempts: "nm_too_many",
            not_transferable_yet: "nm_not_transferable",
            bid_too_low: "nm_bid_too_low",
            auction_ended: "nm_auction_ended",
        };
        toast(map[code] ? t(map[code]) : t("toast_generic_error"), "error");
        if (code === "user_not_found_tg") nmSetWallet();
    }

    function nmSetWallet() {
        const el = document.getElementById("nm-wallet-diamond");
        if (el && profileCache && profileCache.profile) el.textContent = fmt(profileCache.profile.diamond);
    }

    function nmAfterBuy(res) {
        if (res && res.profile && profileCache && profileCache.profile) {
            profileCache.profile.diamond = res.profile.diamond;
            renderUser(profileCache);
        }
        nmSetWallet();
    }

    /* ---------- animatsiyalar ---------- */
    function nmObs() {
        if (nmObserver) return nmObserver;
        nmObserver = new IntersectionObserver((entries) => {
            entries.forEach((en) => {
                const el = en.target;
                if (en.isIntersecting) {
                    if (!el.dataset.loaded) { el.dataset.loaded = "1"; nmLoadArt(el); }
                    const a = nmAnims.get(el);
                    if (a) a.play();
                } else {
                    const a = nmAnims.get(el);
                    if (a) a.pause();
                }
            });
        }, { rootMargin: "120px" });
        return nmObserver;
    }

    function nmLoadArt(el) {
        const poster = el.dataset.poster, anim = el.dataset.anim;
        if (poster && /\.(jpe?g|png|webp)$/i.test(poster)) {
            const img = document.createElement("img");
            img.src = poster; img.alt = ""; img.loading = "lazy";
            el.appendChild(img);
        }
        const path = anim || (poster && poster.endsWith(".json") ? poster : null);
        if (!path || typeof lottie === "undefined") return;
        try {
            const box = document.createElement("div");
            box.className = "nm-lottie";
            el.appendChild(box);
            const a = lottie.loadAnimation({ container: box, renderer: "svg", loop: true, autoplay: true, path });
            a.addEventListener("DOMLoaded", () => { el.classList.add("nm-anim-ready"); });
            nmAnims.set(el, a);
        } catch (e) { /* rasm ko'rinib qolaveradi */ }
    }

    function nmClearAnims(root) {
        for (const [el, a] of nmAnims) {
            if (!root || root.contains(el)) {
                try { a.destroy(); } catch (e) {}
                nmAnims.delete(el);
                if (nmObserver) nmObserver.unobserve(el);
            }
        }
    }

    function nmWatchArts(root) {
        root.querySelectorAll(".nm-art:not([data-watched])").forEach((el) => {
            el.dataset.watched = "1";
            nmObs().observe(el);
        });
    }

    function nmArt(poster, anim, extraClass) {
        return `<div class="nm-art ${extraClass || ""}" data-poster="${escapeHtml(poster || "")}" data-anim="${escapeHtml(anim || "")}"></div>`;
    }

    // Collectible foni: Telegramdagidek markazdan chetga rang o'tishi + naqsh belgilari
    function nmBackdrop(attrs, patternPath) {
        const c = (attrs && attrs.colors) || null;
        const bg = c ? `background: radial-gradient(circle at 50% 42%, ${c[0]} 0%, ${c[1]} 78%);` : "";
        let pattern = "";
        if (patternPath && c) {
            const spots = [[14, 16], [50, 8], [86, 16], [8, 50], [92, 50], [14, 84], [50, 92], [86, 84]];
            pattern = spots.map(([x, y]) => `<i class="nm-sym" style="left:${x}%; top:${y}%; background:${c[2]}; -webkit-mask-image:url('${patternPath}'); mask-image:url('${patternPath}');"></i>`).join("");
        }
        return { style: bg, pattern };
    }

    function nmRarity(p) {
        if (p == null) return "";
        return `${(p / 10).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
    }

    /* ---------- bottom sheet ---------- */
    function nmOpenSheet(html, onReady) {
        const sheet = document.getElementById("nm-sheet");
        const body = document.getElementById("nm-sheet-body");
        nmClearAnims(body);
        body.innerHTML = html;
        sheet.hidden = false;
        requestAnimationFrame(() => sheet.classList.add("open"));
        nmWatchArts(body);
        if (onReady) onReady(body);
    }

    function nmCloseSheet() {
        if (NM.poll) { clearInterval(NM.poll); NM.poll = null; }
        const sheet = document.getElementById("nm-sheet");
        sheet.classList.remove("open");
        setTimeout(() => { sheet.hidden = true; nmClearAnims(document.getElementById("nm-sheet-body")); }, 220);
    }

    function nmBuySheet(opts) {
        // opts: {art, title, sub, chips:[str], rows:[[k,v]], price, onBuy(to), onDone}
        const own = tgUser && tgUser.username ? tgUser.username : null;
        const bal = profileCache && profileCache.profile ? profileCache.profile.diamond || 0 : 0;
        const enough = bal >= opts.price;
        const rows = opts.attrs ? nmAttrTiles(opts.attrs)
            : (opts.rows || []).map(([k, v]) => `<div class="nm-attr"><span>${escapeHtml(k)}</span><b>${v}</b></div>`).join("");
        const chips = (opts.chips || []).map((c) => `<span class="nm-schip">${c}</span>`).join("");
        nmOpenSheet(`
            <div class="nm-sheet-art">${opts.art}</div>
            <div class="nm-sheet-title">${opts.title}</div>
            ${opts.sub ? `<div class="nm-sheet-sub">${opts.sub}</div>` : ""}
            ${chips ? `<div class="nm-schips">${chips}</div>` : ""}
            ${rows ? (opts.attrs ? rows : `<div class="nm-attrs">${rows}</div>`) : ""}

            <div class="nm-sec-label">${t("nm_to_label", "Kimga")}</div>
            <div class="nm-to-opts">
                <button class="nm-to-opt ${own ? "active" : ""}" data-to="me" type="button" ${own ? "" : "disabled"}>
                    <span class="nm-to-ic"><i class="fa-solid fa-user"></i></span>
                    <span class="nm-to-tx"><b>${t("nm_to_me", "O'zimga")}</b><small>${own ? "@" + escapeHtml(own) : "—"}</small></span>
                    <i class="fa-solid fa-circle-check nm-to-tick"></i>
                </button>
                <button class="nm-to-opt ${own ? "" : "active"}" data-to="friend" type="button">
                    <span class="nm-to-ic nm-to-ic-gift"><i class="fa-solid fa-gift"></i></span>
                    <span class="nm-to-tx"><b>${t("nm_to_friend", "Do'stimga")}</b><small>@username</small></span>
                    <i class="fa-solid fa-circle-check nm-to-tick"></i>
                </button>
            </div>
            ${own ? "" : `<div class="nm-warn-box"><i class="fa-solid fa-triangle-exclamation"></i><span>${t("nm_no_username_buy")}</span></div>`}
            <div class="nm-friend" ${own ? "hidden" : ""}>
                <label class="nm-at">
                    <span class="nm-at-sign">@</span>
                    <input id="nm-to-input" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${t("nm_friend_ph", "Do'stingizning @username")}">
                </label>
                <div class="nm-friend-hint"><i class="fa-solid fa-pen-nib"></i>${t("nm_friend_hint", "Izohda sovg'a sizdan ekani yoziladi")}</div>
            </div>

            <div class="nm-summary">
                <div><span>${t("nm_price_label", "Narx")}</span><b class="nm-dia">💎 ${fmt(opts.price)}</b></div>
                <div><span>${t("nm_balance_label", "Balansingiz")}</span><b class="${enough ? "" : "nm-low"}">💎 ${fmt(bal)}</b></div>
            </div>
            <button class="nm-buy-btn" id="nm-sheet-buy" type="button" ${enough ? "" : "disabled"}>
                ${enough ? `<span id="nm-buy-label">${own ? t("nft_buy_btn") : t("nm_send_btn", "Yuborish")}</span>` : t("nft_not_enough_diamond")}
            </button>
        `, (body) => {
            let mode = own ? "me" : "friend";
            const btn = body.querySelector("#nm-sheet-buy");
            const input = body.querySelector("#nm-to-input");
            const label = body.querySelector("#nm-buy-label");
            body.querySelectorAll("[data-to]").forEach((b) => b.addEventListener("click", () => {
                mode = b.dataset.to;
                body.querySelectorAll("[data-to]").forEach((x) => x.classList.toggle("active", x === b));
                body.querySelector(".nm-friend").hidden = mode !== "friend";
                if (label) label.textContent = mode === "me" ? t("nft_buy_btn") : t("nm_send_btn", "Yuborish");
                if (mode === "friend") setTimeout(() => input.focus(), 60);
            }));
            input.addEventListener("input", () => { input.value = input.value.replace(/^@+/, "").replace(/\s+/g, ""); });
            btn.addEventListener("click", async () => {
                let to = null;
                if (mode === "friend") {
                    to = (input.value || "").trim().replace(/^@+/, "");
                    if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(to)) {
                        toast(t("nm_bad_username", "Username noto'g'ri"), "error");
                        input.closest(".nm-at").classList.add("nm-shake");
                        setTimeout(() => input.closest(".nm-at").classList.remove("nm-shake"), 400);
                        input.focus();
                        return;
                    }
                }
                const question = to
                    ? tf("nm_confirm_friend", { price: fmt(opts.price), user: "@" + to }, "💎 {price} evaziga {user} ga yuborilsinmi?")
                    : tf("nm_confirm_self", { price: fmt(opts.price) }, "💎 {price} evaziga sotib olinsinmi?");
                if (!(await tgConfirm(question))) return;
                btn.disabled = true;
                btn.classList.add("loading");
                try {
                    const res = await opts.onBuy(to);
                    nmAfterBuy(res);
                    toast(t("nft_buy_success"), "success");
                    nmCloseSheet();
                    if (opts.onDone) opts.onDone();
                } catch (e) {
                    nmErr(e);
                    btn.disabled = false;
                    btn.classList.remove("loading");
                }
            });
        });
    }

    function nmEmpty(icon, text) {
        return `<div class="nm-empty"><div class="nm-empty-i">${icon}</div><div>${text}</div></div>`;
    }

    function nmSkeleton(n) {
        return `<div class="nm-grid">${Array.from({ length: n || 6 }, () => `<div class="nm-card nm-skel"></div>`).join("")}</div>`;
    }

    function nmListSkeleton(n) {
        return `<div class="nm-list">${`<div class="nm-row-item nm-skel"></div>`.repeat(n || 4)}</div>`;
    }

    function nmMoreButton(box, onClick) {
        const more = document.createElement("button");
        more.className = "nm-btn nm-more";
        more.type = "button";
        more.textContent = t("load_more_btn");
        more.addEventListener("click", () => { more.disabled = true; onClick(); });
        box.appendChild(more);
    }

    /* ---------- tablar ---------- */
    function nmShowTab(tab) {
        NM.tab = tab;
        document.querySelectorAll("#nm-tabs [data-nm-tab]").forEach((b) => b.classList.toggle("active", b.dataset.nmTab === tab));
        ["gifts", "resale", "auction", "premium", "mine", "admin"].forEach((k) => {
            document.getElementById(`nm-p-${k}`).hidden = k !== tab;
        });
        document.getElementById("nm-mine-btn").classList.toggle("active", tab === "mine");
        nmClearAnims(document.getElementById("view-nft-market"));
        if (tab === "auction") nmLoadAuctions();
        if (tab === "gifts") nmLoadGifts();
        if (tab === "resale") nmLoadResaleTypes();
        if (tab === "premium") nmLoadPremium();
        if (tab === "mine") nmLoadMine();
        if (tab === "admin") nmShowAdmin(NM.adminTab);
    }

    function initNftMarket() {
        nmSetWallet();
        document.querySelectorAll("#nm-tabs [data-nm-tab]").forEach((b) => b.addEventListener("click", () => nmShowTab(b.dataset.nmTab)));
        document.querySelectorAll("#nm-sheet [data-nm-close]").forEach((el) => el.addEventListener("click", nmCloseSheet));
        document.getElementById("nm-mine-btn").addEventListener("click", () => nmShowTab("mine"));
        setInterval(nmTickTimers, 1000);
        document.getElementById("nm-resale-back").addEventListener("click", () => {
            nmClearAnims(document.getElementById("nm-resale-items"));
            document.getElementById("nm-resale-detail").hidden = true;
            document.getElementById("nm-resale-types").hidden = false;
            nmWatchArts(document.getElementById("nm-resale-types"));
        });
        nmInitAdmin();
        nmShowTab(NM.pendingTab || "gifts");
        NM.pendingTab = null;
    }

    /* ---------- Sovg'alar ---------- */
    async function nmLoadGifts() {
        const box = document.getElementById("nm-gifts");
        box.innerHTML = nmSkeleton(6);
        nmLoadFeed();
        try {
            const res = await api("/treck-webapp/api/nft_market_list", {});
            NM.gifts = res.items || [];
            if (!NM.gifts.length) { box.innerHTML = nmEmpty("🎁", t("nft_empty_store")); return; }
            box.innerHTML = `<div class="nm-grid">${NM.gifts.map((g) => `
                <button class="nm-card" data-gift="${g.id}" type="button">
                    ${g.limited ? `<span class="nm-ribbon">${t("nm_limited", "Cheklangan")}</span>` : ""}
                    <div class="nm-card-stage">${nmArt(g.sticker_path, g.anim_path)}</div>
                    ${g.stock != null ? `<span class="nm-stock">${t("nm_left_label", "Qoldi")}: ${fmt(g.stock)}</span>` : ""}
                    <span class="nm-price">💎 ${fmt(g.diamond_price)}</span>
                </button>`).join("")}</div>`;
            nmWatchArts(box);
            box.querySelectorAll("[data-gift]").forEach((el) => el.addEventListener("click", () => {
                const g = NM.gifts.find((x) => String(x.id) === el.dataset.gift);
                if (!g) return;
                const chips = [];
                if (g.stock != null) chips.push(`<i class="fa-solid fa-box"></i> ${t("nm_left_label", "Qoldi")}: ${fmt(g.stock)}`);
                else if (g.limited && g.total) chips.push(`<i class="fa-solid fa-fire"></i> ${fmt(g.remains)} / ${fmt(g.total)}`);
                nmBuySheet({
                    art: `<div class="nm-card-stage nm-stage-lg nm-glow">${nmArt(g.sticker_path, g.anim_path)}</div>`,
                    title: t("nm_gift_title", "Telegram sovg'asi"), chips, price: g.diamond_price,
                    onBuy: (to) => api("/treck-webapp/api/nft_market_buy", { id: g.id, to }),
                    onDone: nmLoadGifts,
                });
            }));
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    /* ---------- Collectibles ---------- */
    async function nmLoadOwnSale() {
        const box = document.getElementById("nm-own-sale");
        box.innerHTML = "";
        try {
            const res = await api("/treck-webapp/api/own_nft_list", {});
            const items = (res.items || []).filter((x) => x.status === "sale");
            NM.ownSale = items;
            if (!items.length) return;
            box.innerHTML = `<div class="nm-sec-title"><i class="fa-solid fa-star"></i> ${t("nm_special", "Maxsus NFT'lar")}</div>
                <div class="nm-grid">${items.map((it) => nmCollectibleCard(Object.assign({}, it, { diamond_price: it.price }))).join("")}</div>`;
            nmWatchArts(box);
            box.querySelectorAll("[data-item]").forEach((el) => el.addEventListener("click", () => {
                const it = NM.ownSale.find((x) => String(x.id) === el.dataset.item);
                if (it) nmOwnBuySheet(it);
            }));
        } catch (e) { /* bo'lim ko'rinmay qoladi */ }
    }

    function nmAttrRows(a) {
        const rows = [];
        if (a.model) rows.push([t("nm_model", "Model"), `${escapeHtml(a.model)} <em>${nmRarity(a.model_rarity)}</em>`]);
        if (a.backdrop) rows.push([t("nm_backdrop", "Fon"), `${escapeHtml(a.backdrop)} <em>${nmRarity(a.backdrop_rarity)}</em>`]);
        if (a.symbol) rows.push([t("nm_symbol", "Belgi"), `${escapeHtml(a.symbol)} <em>${nmRarity(a.symbol_rarity)}</em>`]);
        return rows;
    }

    function nmBigCollArt(it) {
        const bd = nmBackdrop(it.attrs, it.pattern_path);
        const c = (it.attrs && it.attrs.colors) || null;
        return `<div class="nm-hero-art" style="${c ? `--nm-glow:${c[0]};` : ""}">
            <div class="nm-card-stage nm-coll-stage nm-stage-lg" style="${bd.style}">${bd.pattern}${nmArt(it.sticker_path, it.anim_path)}</div>
        </div>`;
    }

    // Noyoblik darajasi (Telegram permille): <=5 = afsonaviy, <=20 = epik, <=50 = noyob
    function nmTier(p) {
        if (p == null) return "";
        return p <= 5 ? "t-leg" : p <= 20 ? "t-epic" : p <= 50 ? "t-rare" : "";
    }

    function nmAttrTiles(a) {
        a = a || {};
        const tiles = [
            ["fa-cube", t("nm_model", "Model"), a.model, a.model_rarity],
            ["fa-palette", t("nm_backdrop", "Fon"), a.backdrop, a.backdrop_rarity],
            ["fa-shapes", t("nm_symbol", "Belgi"), a.symbol, a.symbol_rarity],
        ].filter((x) => x[2]);
        if (!tiles.length) return "";
        return `<div class="nm-tiles">${tiles.map(([ic, k, v, r]) => `
            <div class="nm-tile ${nmTier(r)}">
                <span class="nm-tile-k"><i class="fa-solid ${ic}"></i>${escapeHtml(k)}</span>
                <b class="nm-tile-v">${escapeHtml(v)}</b>
                ${r != null ? `<span class="nm-tile-r">${nmRarity(r)}</span>` : ""}
            </div>`).join("")}</div>`;
    }

    function nmTitleHtml(it) {
        return `<div class="nm-sheet-title">${escapeHtml(it.title)}${it.num ? ` <span class="nm-num-badge">#${fmt(it.num)}</span>` : ""}</div>`;
    }

    function nmLockedAt(it) {
        return it.can_transfer_at && it.can_transfer_at > Date.now() / 1000 + (NM.skew || 0);
    }

    function nmOwnBuySheet(it) {
        nmBuySheet({
            art: nmBigCollArt(it),
            title: `${escapeHtml(it.title)}${it.num ? ` <span class="nm-num-badge">#${fmt(it.num)}</span>` : ""}`,
            chips: [`<i class="fa-solid fa-star"></i> ${t("nm_special", "Maxsus NFT'lar")}`].concat(nmLockedAt(it)
                ? [`<i class="fa-regular fa-calendar"></i> ${tf("nm_delivery_at", { date: nmDate(it.can_transfer_at) }, "{date} da yetkaziladi")}`] : []),
            sub: nmLockedAt(it) ? tf("nm_presale_note", { date: nmDate(it.can_transfer_at) }, "") : "",
            attrs: it.attrs || {}, price: it.price,
            onBuy: (to) => api("/treck-webapp/api/own_nft_buy", { id: it.id, to }),
            onDone: nmLoadOwnSale,
        });
    }

    /* ---------- Auksion ---------- */
    function nmLeft(sec) {
        if (sec <= 0) return t("nm_ended", "Yakunlandi");
        const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s2 = Math.floor(sec % 60);
        if (d) return `${d}d ${h}h ${m}m`;
        if (h) return `${h}h ${String(m).padStart(2, "0")}m`;
        return `${String(m).padStart(2, "0")}:${String(s2).padStart(2, "0")}`;
    }

    function nmTickTimers() {
        const now = Date.now() / 1000;
        document.querySelectorAll("#view-nft-market [data-ends], #nm-sheet [data-ends]").forEach((el) => {
            const left = Number(el.dataset.ends) - (now + (NM.skew || 0));
            el.textContent = nmLeft(left);
            el.classList.toggle("nm-urgent", left > 0 && left < 120);
        });
    }

    // "So'nggi xaridlar" — kim nimani olgani (hammaga ko'rinadi)
    async function nmLoadFeed() {
        const box = document.getElementById("nm-feed");
        if (!box) return;
        try {
            const res = await api("/treck-webapp/api/nft_market_feed", {});
            const items = res.items || [];
            if (!items.length) { box.innerHTML = ""; return; }
            const kindLabel = { gift: t("nm_feed_gift", "Sovg'a"), resale: "Collectible", premium: "Premium",
                auction: t("nm_feed_auction", "Auksion"), sale: t("nm_special", "Maxsus NFT") };
            box.innerHTML = `
                <div class="nm-win-head">
                    <div><div class="nm-feed-h"><span class="nm-live-dot"></span>${t("nm_feed_head", "So'nggi xaridlar")}</div>
                    <small>${t("nm_feed_sub", "Kim nimani oldi — jonli")}</small></div>
                </div>
                <div class="nm-win-list">${items.map((x) => {
                    const bd = nmBackdrop(x.attrs || {}, x.pattern_path);
                    const what = x.kind === "premium" ? `👑 Premium · ${fmt(x.months)} ${t("premium_months_unit")}`
                        : `${escapeHtml(x.title || kindLabel[x.kind] || "NFT")}${x.num ? ` <span class="nm-soon-num">#${fmt(x.num)}</span>` : ""}`;
                    const art = x.kind === "premium" ? `<div class="nm-own-art nm-feed-prem">👑</div>`
                        : `<div class="nm-own-art" style="${bd.style}">${bd.pattern}${nmArt(x.sticker_path, x.anim_path)}</div>`;
                    return `<div class="nm-win-row nm-feed-row">
                        ${art}
                        <span class="nm-row-t"><b>${what}</b>
                            <small><i class="fa-solid fa-user"></i> ${escapeHtml(x.name)}${x.friend ? ` · 🎁 ${t("nm_feed_friend", "do'stiga")}` : ""}</small>
                            <small><span class="nm-feed-kind k-${x.kind}">${kindLabel[x.kind] || ""}</span> · ${nmDate(x.at)}</small></span>
                        <span class="nm-row-r"><b class="nm-dia">💎 ${fmt(x.price)}</b></span>
                    </div>`;
                }).join("")}</div>`;
            nmWatchArts(box);
        } catch (e) { box.innerHTML = ""; }
    }

    // Bosh oynadagi jonli auksion banneri — ilovaga kirgan odam darhol ko'radi
    let homeAucTimer = null, homeAucLoadedAt = 0;
    async function homeAuctionBanner(force) {
        const el = document.getElementById("home-auction-banner");
        if (!el) return;
        if (!force && Date.now() - homeAucLoadedAt < 30000) return;
        homeAucLoadedAt = Date.now();
        try {
            const res = await api("/treck-webapp/api/own_nft_list", {});
            const all = res.items || [];
            const live = all.filter((x) => x.status === "auction");
            if (!live.length) { el.hidden = true; el.innerHTML = ""; return; }
            const skew = all[0].now - Date.now() / 1000;
            const it = live.slice().sort((a, b) => (a.ends_at || 0) - (b.ends_at || 0))[0];
            const bd = nmBackdrop(it.attrs, it.pattern_path);
            el.innerHTML = `
                <button class="home-auc" type="button">
                    <div class="home-auc-art" style="${bd.style}">${bd.pattern}${nmArt(it.sticker_path, it.anim_path)}</div>
                    <div class="home-auc-body">
                        <span class="home-auc-pill"><span class="nm-live-dot"></span>${t("nm_live_badge", "JONLI")}${live.length > 1 ? ` · ${fmt(live.length)}` : ""}</span>
                        <b>${escapeHtml(it.title)} <span class="nm-soon-num">#${fmt(it.num)}</span></b>
                        <span class="home-auc-meta"><span class="nm-dia">💎 ${fmt(it.cur_bid || it.start_price)}</span>
                            <span><i class="fa-regular fa-clock"></i> <span data-ends="${it.ends_at}">—</span></span>
                            <span>🔨 ${fmt(it.bid_count)}</span></span>
                    </div>
                </button>`;
            el.hidden = false;
            nmWatchArts(el);
            el.querySelector(".home-auc").addEventListener("click", () => {
                NM.pendingTab = "auction";
                if (nftMarketLoaded) nmShowTab("auction");
                goTo("nft-market");
            });
            const tick = () => el.querySelectorAll("[data-ends]").forEach((s) => { s.textContent = nmLeft(Number(s.dataset.ends) - (Date.now() / 1000 + skew)); });
            tick();
            if (homeAucTimer) clearInterval(homeAucTimer);
            homeAucTimer = setInterval(tick, 1000);
        } catch (e) { /* banner ko'rinmaydi */ }
    }
    setInterval(() => homeAuctionBanner(true), 60000);

    async function nmLoadAuctions() {
        const box = document.getElementById("nm-auctions");
        box.innerHTML = nmListSkeleton(3);
        try {
            const [res, win] = await Promise.all([
                api("/treck-webapp/api/own_nft_list", {}),
                api("/treck-webapp/api/own_nft_winners", {}).catch(() => ({ items: [] })),
            ]);
            const all = res.items || [];
            const winners = win.items || [];
            const items = all.filter((x) => x.status === "auction");
            const soon = all.filter((x) => x.status === "soon");
            if (all.length) NM.skew = all[0].now - Date.now() / 1000;
            NM.auctions = items;
            NM.soon = soon;
            const winnersHtml = winners.length ? `
                <div class="nm-win-head">
                    <div><div class="nm-win-h">🏆 ${t("nm_winners_head", "So'nggi g'oliblar")}</div>
                    <small>${t("nm_winners_sub", "Tugagan auksionlar natijalari")}</small></div>
                </div>
                <div class="nm-win-list">${winners.map((w) => {
                    const bd = nmBackdrop(w.attrs, w.pattern_path);
                    return `<div class="nm-win-row">
                        <div class="nm-own-art" style="${bd.style}">${bd.pattern}${nmArt(w.sticker_path, w.anim_path)}</div>
                        <span class="nm-row-t"><b>${escapeHtml(w.title)} <span class="nm-soon-num">#${fmt(w.num)}</span></b>
                            <small><i class="fa-solid fa-crown"></i> ${escapeHtml(w.winner)} · 🔨 ${fmt(w.bids)} · ${nmDate(w.at)}</small></span>
                        <span class="nm-row-r"><b class="nm-dia">💎 ${fmt(w.price)}</b></span>
                    </div>`;
                }).join("")}</div>` : "";
            if (!items.length && !soon.length && !winners.length) { box.innerHTML = nmEmpty("🔨", t("nm_empty_auction", "Hozircha auksion yo'q")); return; }
            const soonHtml = soon.length ? `
                <div class="nm-soon-head">
                    <div><div class="nm-soon-h"><span class="nm-live-dot nm-dot-violet"></span>${t("nm_soon_badge", "Tez orada auksionda")}</div>
                    <small>${t("nm_soon_sub", "Birinchilardan bo'lib xabar oling")}</small></div>
                    <span class="nm-soon-count">${fmt(soon.length)}</span>
                </div>
                <div class="nm-soon-list">${soon.map((it) => nmSoonCard(it)).join("")}</div>` : "";
            const liveHtml = items.length ? `
                <div class="nm-live-head">
                    <div><div class="nm-live-h"><span class="nm-live-dot"></span>${t("nm_live_head", "Jonli auksionlar")}</div>
                    <small>${t("nm_live_sub", "Taklif bering — eng yuqori taklif yutadi")}</small></div>
                    <span class="nm-live-count">${fmt(items.length)}</span>
                </div>
                <div class="nm-live-list">${items.map((it) => {
                const bd = nmBackdrop(it.attrs, it.pattern_path);
                const a = it.attrs || {};
                const best = [[a.model, a.model_rarity], [a.backdrop, a.backdrop_rarity], [a.symbol, a.symbol_rarity]]
                    .filter((x) => x[0]).sort((x, y) => (x[1] ?? 999) - (y[1] ?? 999))[0];
                return `<div class="nm-live-card ${it.is_top ? "is-top" : ""}" data-auc="${it.id}" role="button" tabindex="0">
                    <div class="nm-live-art" style="${bd.style}">
                        ${bd.pattern}
                        <div class="nm-float">${nmArt(it.sticker_path, it.anim_path)}</div>
                        <span class="nm-shine"></span>
                        <span class="nm-live-pill"><span class="nm-live-dot"></span>${t("nm_live_badge", "JONLI")}</span>
                        <span class="nm-live-bids"><i class="fa-solid fa-gavel"></i> ${fmt(it.bid_count)}</span>
                    </div>
                    <div class="nm-live-info">
                        <div class="nm-live-t">
                            <b>${escapeHtml(it.title)}${it.num ? ` <span class="nm-soon-num">#${fmt(it.num)}</span>` : ""}</b>
                            ${best ? `<span class="nm-rar ${nmTier(best[1])}">${escapeHtml(best[0])} · ${nmRarity(best[1])}</span>` : ""}
                        </div>
                        <div class="nm-live-stats">
                            <div><small>${it.cur_bid ? t("nm_cur_bid", "Joriy taklif") : t("nm_start_price", "Boshlang'ich narx")}</small><b class="nm-live-price">💎 ${fmt(it.cur_bid || it.start_price)}</b></div>
                            <div><small>${t("nm_ends_in", "Tugashiga")}</small><b class="nm-live-timer"><i class="fa-regular fa-clock"></i> <span data-ends="${it.ends_at}">—</span></b></div>
                        </div>
                        ${it.is_top ? `<div class="nm-top-banner"><i class="fa-solid fa-crown"></i> ${t("nm_you_top", "Siz yetakchisiz")}</div>` : ""}
                        <span class="nm-live-cta"><i class="fa-solid fa-gavel"></i> ${t("nm_bid_btn", "Taklif berish")}</span>
                    </div>
                </div>`;
            }).join("")}</div>` : "";
            box.innerHTML = `${liveHtml}${soonHtml}${winnersHtml}`;
            nmWatchArts(box);
            nmTickTimers();
            box.querySelectorAll("[data-auc]").forEach((el) => el.addEventListener("click", () => nmAuctionSheet(el.dataset.auc)));
            box.querySelectorAll("[data-soon]").forEach((el) => el.addEventListener("click", (ev) => {
                if (ev.target.closest("[data-watch]")) return;
                const it = NM.soon.find((x) => String(x.id) === el.dataset.soon);
                if (it) nmSoonSheet(it);
            }));
            box.querySelectorAll("[data-watch]").forEach((b) => b.addEventListener("click", (ev) => {
                ev.stopPropagation();
                const it = NM.soon.find((x) => String(x.id) === b.dataset.watch);
                if (it) nmToggleWatch(it, b);
            }));
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    function nmAuctionBody(d) {
        const own = tgUser && tgUser.username ? tgUser.username : null;
        const bal = profileCache && profileCache.profile ? profileCache.profile.diamond || 0 : 0;
        const bids = (d.bids || []).map((b, i) => `
            <div class="nm-bid ${i === 0 ? "lead" : ""} ${b.me ? "me" : ""}">
                <span class="nm-bid-n">${i === 0 ? "🏆" : i + 1}</span>
                <span class="nm-bid-name">${escapeHtml(b.name)}</span>
                <b>💎 ${fmt(b.amount)}</b>
            </div>`).join("");
        return `
            <div class="nm-auc-live">
                <div><small>${d.cur_bid ? t("nm_cur_bid", "Joriy taklif") : t("nm_start_price", "Boshlang'ich narx")}</small><b class="nm-dia">💎 ${fmt(d.cur_bid || d.start_price)}</b></div>
                <div><small>${t("nm_ends_in", "Tugashiga")}</small><b class="nm-timer-big" data-ends="${d.ends_at}">—</b></div>
            </div>
            ${d.is_top ? `<div class="nm-top-banner"><i class="fa-solid fa-crown"></i> ${t("nm_you_top", "Siz yetakchisiz")}</div>` : ""}
            <div class="nm-sec-label">${t("nm_bid_label", "Sizning taklifingiz")}</div>
            <label class="nm-at nm-bid-input"><span class="nm-at-sign">💎</span><input id="nm-bid-input" type="text" inputmode="numeric" value="${d.min_bid}"></label>
            <div class="nm-quick">
                ${[5, 10, 25].map((k) => `<button type="button" data-pct="${k}">+${k}%</button>`).join("")}
            </div>
            <div class="nm-friend-hint"><i class="fa-solid fa-lock"></i>${t("nm_bid_hold", "Taklif olmosi ushlab turiladi. Kimdir oshirsa — to'liq qaytadi.")}</div>
            ${nmLockedAt(d) ? `<div class="nm-friend-hint"><i class="fa-regular fa-calendar"></i>${tf("nm_presale_note", { date: nmDate(d.can_transfer_at) }, "")}</div>` : ""}
            ${own ? `<div class="nm-friend-hint"><i class="fa-solid fa-paper-plane"></i>${tf("nm_win_note", { user: escapeHtml(own) }, "G'olib bo'lsangiz NFT @{user} ga yuboriladi")}</div>` : ""}
            <div class="nm-summary"><div><span>${t("nm_balance_label", "Balansingiz")}</span><b>💎 ${fmt(bal)}</b></div></div>
            ${own ? "" : `<div class="nm-warn-box"><i class="fa-solid fa-triangle-exclamation"></i><span>${t("nft_username_required")}</span></div>`}
            <button class="nm-buy-btn nm-bid-btn" id="nm-bid-btn" type="button" ${own ? "" : "disabled"}>${own ? t("nm_bid_btn", "Taklif berish") : "🔒 " + t("nm_username_btn")}</button>
            <div class="nm-sec-label">${t("nm_bids", "Takliflar")} · ${fmt(d.bid_count)}</div>
            <div class="nm-bids">${bids || `<div class="nm-no-bids">${t("nm_no_bids", "Hali taklif yo'q — birinchi bo'ling!")}</div>`}</div>`;
    }

    function nmWatchBtnHtml(it, big) {
        const on = !!it.watching;
        return `<button class="nm-watch ${on ? "on" : ""} ${big ? "big" : ""}" data-watch="${it.id}" type="button">
            <i class="fa-solid ${on ? "fa-bell-slash" : "fa-bell"}"></i>
            <span>${on ? t("nm_notify_on", "Xabar beramiz") : t("nm_notify_btn", "Xabar berish")}</span>
        </button>`;
    }

    function nmSoonCard(it) {
        const bd = nmBackdrop(it.attrs, it.pattern_path);
        const a = it.attrs || {};
        const c = a.colors || null;
        const best = [["model", a.model, a.model_rarity], ["backdrop", a.backdrop, a.backdrop_rarity], ["symbol", a.symbol, a.symbol_rarity]]
            .filter((x) => x[1]).sort((x, y) => (x[2] ?? 999) - (y[2] ?? 999))[0];
        return `
        <div class="nm-soon-card2" data-soon="${it.id}" role="button" tabindex="0" style="${c ? `--nm-glow:${c[0]};--nm-edge:${c[1]};` : ""}">
            <div class="nm-soon-art" style="${bd.style}">
                ${bd.pattern}
                <div class="nm-float">${nmArt(it.sticker_path, it.anim_path)}</div>
                <span class="nm-shine"></span>
                <span class="nm-soon-pill"><span class="nm-live-dot nm-dot-violet"></span>${t("nm_soon_short", "Tez orada")}</span>
            </div>
            <div class="nm-soon-info">
                <div class="nm-soon-t">
                    <b>${escapeHtml(it.title)}${it.num ? ` <span class="nm-soon-num">#${fmt(it.num)}</span>` : ""}</b>
                    ${best ? `<span class="nm-rar ${nmTier(best[2])}">${escapeHtml(best[1])} · ${nmRarity(best[2])}</span>` : ""}
                </div>
                ${nmWatchBtnHtml(it)}
                ${it.watchers ? `<span class="nm-watchers"><i class="fa-solid fa-user-group"></i> ${tf("nm_watchers", { n: fmt(it.watchers) }, "{n} kishi kutmoqda")}</span>` : ""}
            </div>
        </div>`;
    }

    async function nmToggleWatch(it, btn) {
        const on = !it.watching;
        btn.disabled = true;
        try {
            const r = await api("/treck-webapp/api/own_nft_watch", { uid: it.uid, on });
            it.watching = r.watching;
            it.watchers = r.watchers;
            document.querySelectorAll(`[data-watch="${it.id}"]`).forEach((b) => { b.outerHTML = nmWatchBtnHtml(it, b.classList.contains("big")); });
            document.querySelectorAll(`[data-watch="${it.id}"]`).forEach((b) => b.addEventListener("click", (ev) => { ev.stopPropagation(); nmToggleWatch(it, b); }));
            const wc = document.querySelector(`[data-soon="${it.id}"] .nm-watchers`);
            if (wc) wc.innerHTML = `<i class="fa-solid fa-user-group"></i> ${tf("nm_watchers", { n: fmt(it.watchers) }, "{n} kishi kutmoqda")}`;
            if (on && tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
            if (on && r.dm === false) toast(t("nm_notify_start_bot", "Xabar olish uchun avval botga /start yuboring"), "error");
            else toast(on ? t("nm_notify_sent", "Botdan tasdiq xabari yuborildi 🔔") : t("nm_notify_off", "Xabarnoma o'chirildi"), "success");
        } catch (e) { nmErr(e); btn.disabled = false; }
    }

    function nmSoonSheet(it) {
        nmOpenSheet(`
            <div class="nm-sheet-art">${nmBigCollArt(it)}</div>
            ${nmTitleHtml(it)}
            <div class="nm-schips"><span class="nm-schip nm-schip-soon"><span class="nm-live-dot nm-dot-violet"></span> ${t("nm_soon_badge", "Tez orada auksionda")}</span></div>
            ${nmAttrTiles(it.attrs)}
            <div class="nm-soon-cta">
                <div class="nm-soon-cta-ic"><i class="fa-solid fa-gavel"></i></div>
                <div class="nm-soon-cta-t">
                    <b>${t("nm_soon_desc", "Bu NFT tez orada auksionga qo'yiladi — kuzatib boring!")}</b>
                    <small>${t("nm_notify_hint", "Auksion boshlanishi bilan bot sizga xabar yuboradi")}</small>
                </div>
            </div>
            ${nmWatchBtnHtml(it, true)}
            ${it.watchers ? `<div class="nm-watchers-line"><i class="fa-solid fa-user-group"></i> ${tf("nm_watchers", { n: fmt(it.watchers) }, "{n} kishi kutmoqda")}</div>` : ""}
        `, (body) => {
            const b = body.querySelector("[data-watch]");
            if (b) b.addEventListener("click", () => nmToggleWatch(it, b));
        });
    }

    async function nmAuctionSheet(id) {
        let d;
        try { d = await api("/treck-webapp/api/own_nft_detail", { id }); } catch (e) { nmErr(e); nmLoadAuctions(); return; }
        NM.skew = d.now - Date.now() / 1000;
        nmOpenSheet(`
            <div class="nm-sheet-art">${nmBigCollArt(d)}</div>
            ${nmTitleHtml(d)}
            <div class="nm-schips"><span class="nm-schip nm-schip-red"><span class="nm-live-dot"></span> ${t("nm_auction_badge", "AUKSION")}</span></div>
            ${nmAttrTiles(d.attrs)}
            <div id="nm-auc-live-box">${nmAuctionBody(d)}</div>
        `, (body) => {
            const bind = (dd) => {
                const box = body.querySelector("#nm-auc-live-box");
                const input = box.querySelector("#nm-bid-input");
                box.querySelectorAll("[data-pct]").forEach((b) => b.addEventListener("click", () => {
                    const base = dd.cur_bid || dd.start_price;
                    input.value = Math.max(dd.min_bid, Math.ceil(base * (1 + Number(b.dataset.pct) / 100)));
                }));
                input.addEventListener("input", () => { input.value = input.value.replace(/\D+/g, ""); });
                box.querySelector("#nm-bid-btn").addEventListener("click", async (ev) => {
                    const btn = ev.currentTarget;
                    const amount = parseInt(input.value, 10);
                    if (!Number.isFinite(amount) || amount < dd.min_bid) {
                        toast(`${t("nm_bid_too_low", "Taklif juda kichik")} · min 💎 ${fmt(dd.min_bid)}`, "error");
                        return;
                    }
                    if (!(await tgConfirm(tf("nm_bid_confirm", { amount: fmt(amount) }, "💎 {amount} taklif berilsinmi?")))) return;
                    btn.disabled = true; btn.classList.add("loading");
                    try {
                        const r = await api("/treck-webapp/api/own_nft_bid", { id: dd.id, amount });
                        nmAfterBuy(r);
                        toast(r.extended ? `${t("nm_bid_ok", "Taklif qabul qilindi")} · ${t("nm_extended", "Muddat 2 daqiqaga uzaytirildi")}` : t("nm_bid_ok", "Taklif qabul qilindi"), "success");
                        await refresh(true);
                    } catch (e) { nmErr(e); btn.disabled = false; btn.classList.remove("loading"); await refresh(true); }
                });
            };
            let last = d;
            const refresh = async (force) => {
                try {
                    const nd = await api("/treck-webapp/api/own_nft_detail", { id });
                    const box = body.querySelector("#nm-auc-live-box");
                    if (!box) return;
                    const typing = document.activeElement && document.activeElement.id === "nm-bid-input";
                    if (force || nd.cur_bid !== last.cur_bid || nd.bid_count !== last.bid_count || nd.ends_at !== last.ends_at) {
                        const keep = typing ? box.querySelector("#nm-bid-input").value : null;
                        box.innerHTML = nmAuctionBody(nd);
                        if (keep && parseInt(keep, 10) >= nd.min_bid) box.querySelector("#nm-bid-input").value = keep;
                        bind(nd);
                        nmTickTimers();
                    }
                    last = nd;
                } catch (e) {
                    if (e.message === "not_available") { nmCloseSheet(); nmLoadAuctions(); }
                }
            };
            bind(d);
            nmTickTimers();
            if (NM.poll) clearInterval(NM.poll);
            NM.poll = setInterval(() => refresh(false), 4000);
        });
    }

    async function nmLoadResaleTypes() {
        nmLoadOwnSale();
        const box = document.getElementById("nm-resale-types");
        document.getElementById("nm-resale-detail").hidden = true;
        box.hidden = false;
        box.innerHTML = nmSkeleton(6);
        try {
            const res = await api("/treck-webapp/api/resale_market_types", {});
            NM.resaleTypes = res.items || [];
            if (!NM.resaleTypes.length) { box.innerHTML = nmEmpty("💠", t("resale_empty_store")); return; }
            box.innerHTML = `<div class="nm-grid">${NM.resaleTypes.map((x) => `
                <button class="nm-card" data-type="${x.gift_id}" type="button">
                    <span class="nm-ribbon nm-ribbon-blue">${fmt(x.count)}</span>
                    <div class="nm-card-stage">${nmArt(x.sticker_path, x.anim_path)}</div>
                    <span class="nm-card-name">${escapeHtml(x.title)}</span>
                    <span class="nm-price">💎 ${fmt(x.min_diamond)}+</span>
                </button>`).join("")}</div>`;
            nmWatchArts(box);
            box.querySelectorAll("[data-type]").forEach((el) => el.addEventListener("click", () => nmOpenResaleType(el.dataset.type)));
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    async function nmOpenResaleType(giftId) {
        const type = NM.resaleTypes.find((x) => x.gift_id === giftId);
        NM.resaleType = type;
        NM.resalePage = 1;
        NM.resaleItems = [];
        nmClearAnims(document.getElementById("nm-resale-types"));
        document.getElementById("nm-resale-types").hidden = true;
        document.getElementById("nm-resale-detail").hidden = false;
        document.getElementById("nm-resale-title").textContent = type ? type.title : "";
        document.getElementById("nm-resale-count").textContent = "";
        document.getElementById("nm-resale-items").innerHTML = nmSkeleton(6);
        await nmLoadResalePage();
    }

    function nmCollectibleCard(it, adminFooter) {
        const bd = nmBackdrop(it.attrs, it.pattern_path);
        return `
            <div class="nm-card nm-coll" data-item="${it.id}" role="button" tabindex="0">
                <div class="nm-card-stage nm-coll-stage" style="${bd.style}">
                    ${bd.pattern}
                    ${nmArt(it.sticker_path, it.anim_path)}
                    ${it.num ? `<span class="nm-num">#${fmt(it.num)}</span>` : ""}
                </div>
                ${adminFooter ? adminFooter(it) : `<span class="nm-price">💎 ${fmt(it.diamond_price)}</span>`}
            </div>`;
    }

    async function nmLoadResalePage() {
        const box = document.getElementById("nm-resale-items");
        const type = NM.resaleType;
        if (!type) return;
        try {
            const res = await api("/treck-webapp/api/resale_market_list", { gift_id: type.gift_id, page: NM.resalePage });
            const items = res.items || [];
            NM.resaleItems = NM.resaleItems.concat(items);
            document.getElementById("nm-resale-count").textContent = tf("nm_count", { n: fmt(res.total || 0) }, "{n} ta");
            if (!NM.resaleItems.length) { box.innerHTML = nmEmpty("💠", t("resale_empty_store")); return; }
            if (NM.resalePage === 1) box.innerHTML = `<div class="nm-grid" id="nm-resale-grid"></div>`;
            const grid = document.getElementById("nm-resale-grid");
            const old = box.querySelector(".nm-more");
            if (old) old.remove();
            grid.insertAdjacentHTML("beforeend", items.map((it) => nmCollectibleCard(it)).join(""));
            nmWatchArts(grid);
            grid.querySelectorAll("[data-item]:not([data-bound])").forEach((el) => {
                el.dataset.bound = "1";
                el.addEventListener("click", () => nmResaleSheet(el.dataset.item));
            });
            if (res.has_more) nmMoreButton(box, () => { NM.resalePage += 1; nmLoadResalePage(); });
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    function nmResaleSheet(id) {
        const it = NM.resaleItems.find((x) => String(x.id) === String(id));
        if (!it) return;
        const a = it.attrs || {};
        const bd = nmBackdrop(a, it.pattern_path);
        void bd;
        nmBuySheet({
            art: nmBigCollArt(it),
            title: `${escapeHtml(it.title)}${it.num ? ` <span class="nm-num-badge">#${fmt(it.num)}</span>` : ""}`,
            attrs: a, price: it.diamond_price,
            onBuy: (to) => api("/treck-webapp/api/resale_market_buy", { id: it.id, to }),
            onDone: () => {
                NM.resaleItems = NM.resaleItems.filter((x) => x.id !== it.id);
                const el = document.querySelector(`#nm-resale-grid [data-item="${it.id}"]`);
                if (el) { nmClearAnims(el); el.remove(); }
            },
        });
    }

    /* ---------- Premium ---------- */
    async function nmLoadPremium() {
        const box = document.getElementById("nm-premium");
        box.innerHTML = nmListSkeleton(3);
        try {
            const res = await api("/treck-webapp/api/premium_market_list", {});
            const items = res.items || [];
            if (!items.length) { box.innerHTML = nmEmpty("👑", t("premium_empty_store")); return; }
            box.innerHTML = `<div class="nm-list">${items.map((it) => `
                <button class="nm-prem" data-prem="${it.id}" type="button">
                    <span class="nm-prem-i">👑</span>
                    <span class="nm-prem-t"><b>Telegram Premium</b><small>${it.months} ${t("premium_months_unit")}${it.stock != null ? ` · ${t("nm_left_label", "Qoldi")}: ${fmt(it.stock)}` : ""}</small></span>
                    <span class="nm-price">💎 ${fmt(it.diamond_price)}</span>
                </button>`).join("")}</div>`;
            box.querySelectorAll("[data-prem]").forEach((el) => el.addEventListener("click", () => {
                const it = items.find((x) => String(x.id) === el.dataset.prem);
                nmBuySheet({
                    art: `<div class="nm-prem-art">👑</div>`,
                    title: "Telegram Premium", sub: `${it.months} ${t("premium_months_unit")}`, price: it.diamond_price,
                    onBuy: (to) => api("/treck-webapp/api/premium_market_buy", { id: it.id, to }),
                });
            }));
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    /* ---------- Xaridlarim ---------- */
    function nmImgThumb(path, style) {
        const img = path && /\.(jpe?g|png|webp)$/i.test(path) ? `<img src="${escapeHtml(path)}" alt="" loading="lazy">` : "🎁";
        return `<span class="nm-thumb" style="${style || ""}">${img}</span>`;
    }

    async function nmLoadMine() {
        const box = document.getElementById("nm-mine");
        box.innerHTML = nmListSkeleton(4);
        try {
            const res = await api("/treck-webapp/api/nft_market_my_purchases", {});
            const items = res.items || [];
            if (!items.length) { box.innerHTML = nmEmpty("🛍️", t("nft_empty_purchases_mine")); return; }
            box.innerHTML = `<div class="nm-list">${items.map((it) => {
                let thumb, name;
                if (it.kind === "premium") {
                    thumb = `<span class="nm-thumb nm-thumb-emoji">👑</span>`;
                    name = `Telegram Premium · ${it.months} ${t("premium_months_unit")}`;
                } else if (it.kind === "own") {
                    thumb = nmImgThumb(it.sticker_path, nmBackdrop(it.attrs, null).style);
                    name = `${escapeHtml(it.title || "")}${it.num ? " #" + fmt(it.num) : ""}`;
                } else if (it.kind === "resale") {
                    thumb = nmImgThumb(it.sticker_path, nmBackdrop(it.attrs, null).style);
                    name = `${escapeHtml(it.title || "")}${it.num ? " #" + fmt(it.num) : ""}`;
                } else {
                    thumb = nmImgThumb(it.sticker_path);
                    name = t("nm_gift_title", "Telegram sovg'asi");
                }
                return `<div class="nm-row-item">
                    ${thumb}
                    <span class="nm-row-t"><b>${name}</b><small>${it.recipient ? `→ @${escapeHtml(it.recipient)} · ` : ""}${it.status === "reserved" && it.deliver_at
                        ? "📅 " + tf("nm_delivery_at", { date: nmDate(it.deliver_at) }, "{date} da yetkaziladi") : escapeHtml(it.date)}</small></span>
                    <span class="nm-row-r"><b>💎 ${fmt(it.diamond_price)}</b><span class="nm-status nm-st-${it.status}">${it.status === "reserved" ? t("nm_status_reserved", "Band qilindi") : (NFT_STATUS_LABELS[it.status] || it.status)}</span></span>
                </div>`;
            }).join("")}</div>`;
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    /* ================= ADMIN ================= */
    function nmInitAdmin() {
        document.querySelectorAll("#nm-admin-seg [data-nm-admin]").forEach((b) => b.addEventListener("click", () => nmShowAdmin(b.dataset.nmAdmin)));
        document.getElementById("nm-a-budget-save").addEventListener("click", async (ev) => {
            const btn = ev.currentTarget;
            const raw = document.getElementById("nm-a-budget-input").value.trim();
            btn.disabled = true;
            try {
                await api("/treck-webapp/api/admin_nft_set_budget", { budget: raw || null });
                toast(t("admin_action_success"), "success");
                loadNftStarsBalance();
            } catch (e) { toast(t("toast_generic_error"), "error"); }
            btn.disabled = false;
        });
        document.querySelectorAll("[data-nm-sync]").forEach((btn) => btn.addEventListener("click", async () => {
            const url = { gifts: "admin_nft_sync", resale: "admin_nft_resale_sync", premium: "admin_premium_sync" }[btn.dataset.nmSync];
            btn.disabled = true;
            btn.classList.add("loading");
            try {
                const res = await api(`/treck-webapp/api/${url}`, {});
                toast(`Yangilandi: ${fmt(res.count)} ta`, "success");
                NM.aTypes = [];
                loadNftStarsBalance();
            } catch (e) { toast(t("toast_generic_error"), "error"); }
            btn.disabled = false;
            btn.classList.remove("loading");
        }));
        const rateInput = document.getElementById("nm-a-rate");
        rateInput.addEventListener("input", nmRateExample);
        document.getElementById("nm-a-rate-save").addEventListener("click", async (ev) => {
            const btn = ev.currentTarget;
            btn.disabled = true;
            try {
                const res = await api("/treck-webapp/api/admin_resale_rate_set", { rate: rateInput.value.trim() || null });
                NM.aRate = res.rate;
                toast(t("admin_action_success"), "success");
                nmLoadAdminTypes(true);
            } catch (e) { toast(e.message === "bad_rate" ? "Kurs noto'g'ri (masalan 1.25)" : t("toast_generic_error"), "error"); }
            btn.disabled = false;
        });
        document.getElementById("nm-a-resale-search").addEventListener("input", (e) => { NM.aSearch = e.target.value.trim().toLowerCase(); nmRenderAdminTypes(); });
        document.querySelectorAll("#nm-a-resale-filter [data-f]").forEach((b) => b.addEventListener("click", () => {
            NM.aFilter = b.dataset.f;
            document.querySelectorAll("#nm-a-resale-filter [data-f]").forEach((x) => x.classList.toggle("active", x === b));
            nmRenderAdminTypes();
        }));
        document.getElementById("nm-a-resale-back").addEventListener("click", () => {
            nmClearAnims(document.getElementById("nm-a-resale-items"));
            nmLoadAdminTypes(true);
        });
        document.getElementById("nm-own-sync").addEventListener("click", async (ev) => {
            const btn = ev.currentTarget;
            btn.disabled = true; btn.classList.add("loading");
            try {
                const r = await api("/treck-webapp/api/admin_own_nft_sync", {});
                toast(`Yangilandi: ${fmt(r.count)} ta NFT`, "success");
                nmLoadOwnAdmin();
            } catch (e) { toast(t("toast_generic_error"), "error"); }
            btn.disabled = false; btn.classList.remove("loading");
        });
        document.querySelectorAll("#nm-a-history-seg [data-h]").forEach((b) => b.addEventListener("click", () => {
            NM.historyTab = b.dataset.h;
            document.querySelectorAll("#nm-a-history-seg [data-h]").forEach((x) => x.classList.toggle("active", x === b));
            nmLoadHistory();
        }));
    }

    function nmShowAdmin(tab) {
        NM.adminTab = tab;
        document.querySelectorAll("#nm-admin-seg [data-nm-admin]").forEach((b) => b.classList.toggle("active", b.dataset.nmAdmin === tab));
        ["overview", "gifts", "resale", "premium", "own"].forEach((k) => { document.getElementById(`nm-a-${k}`).hidden = k !== tab; });
        if (tab === "overview") { loadNftStarsBalance(); nmLoadHistory(); }
        if (tab === "own") nmLoadOwnAdmin();
        if (tab === "gifts") nmLoadAdminGifts();
        if (tab === "resale") nmLoadAdminTypes();
        if (tab === "premium") nmLoadAdminPremium();
    }

    async function loadNftStarsBalance() {
        if (!isAdminUser) return;
        try {
            const res = await api("/treck-webapp/api/admin_nft_stars_balance", {});
            NM.budget = res;
            document.getElementById("nm-a-effective").textContent = `⭐ ${fmt(res.balance)}`;
            document.getElementById("nm-a-budget").textContent = res.budget != null ? `⭐ ${fmt(res.budget)}` : "Cheksiz";
            document.getElementById("nm-a-real").textContent = `⭐ ${fmt(res.real_balance)}`;
            document.getElementById("nm-a-budget-card").hidden = !res.can_edit_budget;
            const ownBtn = document.querySelector('#nm-admin-seg [data-nm-admin="own"]');
            if (ownBtn) ownBtn.style.display = res.can_edit_budget ? "" : "none";
            if (res.can_edit_budget) document.getElementById("nm-a-budget-input").value = res.budget != null ? res.budget : "";
        } catch (e) {
            document.getElementById("nm-a-effective").textContent = "Ulanmagan";
        }
    }

    // Narx qatori (Sovg'alar va Premium uchun umumiy): narx, soni, Saqlash / Olish
    function nmStockText(stock) {
        return stock == null ? "Cheksiz" : stock > 0 ? `${fmt(stock)} ta qoldi` : "Tugadi";
    }

    function nmPriceRow(thumb, title, sub, item) {
        const listed = !!item.diamond_price && item.stock !== 0;
        return `
            <div class="nm-type-row nm-edit ${listed ? "is-on" : ""}" data-id="${item.id}">
                <div class="nm-type-top">
                    ${thumb}
                    <span class="nm-row-t"><b>${title}</b><small>${sub}</small></span>
                    <span class="nm-chip ${listed ? "on" : ""}">${!item.diamond_price ? "Sotuvda emas" : nmStockText(item.stock)}</span>
                </div>
                <div class="nm-fields">
                    <label class="nm-field"><span>Narx 💎</span><input class="nm-input" data-price inputmode="numeric" value="${item.diamond_price || ""}" placeholder="—"></label>
                    <label class="nm-field"><span>Soni</span><input class="nm-input" data-stock inputmode="numeric" value="${item.stock != null ? item.stock : ""}" placeholder="Cheksiz"></label>
                </div>
                <div class="nm-actions">
                    <button class="nm-btn nm-btn-primary nm-btn-sm" data-save type="button">Saqlash</button>
                    ${item.diamond_price ? `<button class="nm-btn nm-btn-danger nm-btn-sm" data-off type="button">Do'kondan olish</button>` : ""}
                </div>
            </div>`;
    }

    function nmBindPriceRows(box, endpoint, reload) {
        box.querySelectorAll(".nm-edit").forEach((row) => {
            const id = row.dataset.id;
            const saveBtn = row.querySelector("[data-save]");
            saveBtn.addEventListener("click", async () => {
                const val = parseInt(row.querySelector("[data-price]").value, 10);
                const stockRaw = row.querySelector("[data-stock]").value.trim();
                if (!Number.isFinite(val) || val <= 0) { toast(t("nft_price_required"), "error"); return; }
                if (stockRaw && !/^\d+$/.test(stockRaw)) { toast("Soni noto'g'ri", "error"); return; }
                saveBtn.disabled = true;
                try {
                    await api(endpoint, { id, diamond_price: val, stock: stockRaw || null, is_active: true });
                    toast(t("admin_action_success"), "success");
                    reload();
                } catch (e) { toast(t("toast_generic_error"), "error"); saveBtn.disabled = false; }
            });
            const off = row.querySelector("[data-off]");
            if (off) off.addEventListener("click", async () => {
                off.disabled = true;
                try {
                    await api(endpoint, { id, diamond_price: "" });
                    toast("Do'kondan olindi", "success");
                    reload();
                } catch (e) { toast(t("toast_generic_error"), "error"); off.disabled = false; }
            });
        });
    }

    async function nmLoadAdminGifts() {
        const box = document.getElementById("nm-a-gifts-list");
        box.innerHTML = nmListSkeleton(5);
        try {
            const res = await api("/treck-webapp/api/admin_nft_list", {});
            NM.aGifts = res.items || [];
            if (!NM.aGifts.length) { box.innerHTML = nmEmpty("🎁", "Katalog bo'sh — «Umumiy» bo'limida yangilang"); return; }
            box.innerHTML = `<div class="nm-list">${NM.aGifts.map((g) => nmPriceRow(
                nmImgThumb(g.sticker_path), `⭐ ${fmt(g.stars_price)}`,
                g.availability_total ? `Cheklangan · ${fmt(g.availability_remains)} qoldi` : "Oddiy sovg'a", g,
            )).join("")}</div>`;
            nmBindPriceRows(box, "/treck-webapp/api/admin_nft_set_price", nmLoadAdminGifts);
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    async function nmLoadAdminPremium() {
        const box = document.getElementById("nm-a-premium-list");
        box.innerHTML = nmListSkeleton(3);
        try {
            const res = await api("/treck-webapp/api/admin_premium_list", {});
            NM.aPremium = res.items || [];
            if (!NM.aPremium.length) { box.innerHTML = nmEmpty("👑", "Bo'sh — «Umumiy» bo'limida Premium'ni yangilang"); return; }
            box.innerHTML = `<div class="nm-list">${NM.aPremium.map((p) => nmPriceRow(
                `<span class="nm-thumb nm-thumb-emoji">👑</span>`, `${p.months} ${t("premium_months_unit")}`, `⭐ ${fmt(p.stars_price)}`, p,
            )).join("")}</div>`;
            nmBindPriceRows(box, "/treck-webapp/api/admin_premium_set_price", nmLoadAdminPremium);
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    function nmRateExample() {
        const r = parseFloat(String(document.getElementById("nm-a-rate").value).replace(",", "."));
        const el = document.getElementById("nm-a-rate-example");
        el.textContent = Number.isFinite(r) && r > 0
            ? `Misol: 500 ⭐ → 💎 ${fmt(Math.ceil(500 * r))} · 1000 ⭐ → 💎 ${fmt(Math.ceil(1000 * r))}`
            : "Kurs qo'yilmaguncha Collectibles do'konda ko'rinmaydi.";
    }

    async function nmLoadAdminTypes(force) {
        document.getElementById("nm-a-resale-detail").hidden = true;
        document.getElementById("nm-a-resale-main").hidden = false;
        const box = document.getElementById("nm-a-resale-types");
        if (NM.aTypes.length && !force) { nmRenderAdminTypes(); return; }
        box.innerHTML = nmListSkeleton(6);
        try {
            const res = await api("/treck-webapp/api/admin_resale_types", {});
            NM.aTypes = res.items || [];
            NM.aRate = res.rate;
            document.getElementById("nm-a-rate").value = res.rate != null ? res.rate : "";
            nmRateExample();
            nmRenderAdminTypes();
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    function nmRenderAdminTypes() {
        const box = document.getElementById("nm-a-resale-types");
        let list = NM.aTypes;
        if (NM.aFilter === "on") list = list.filter((x) => x.enabled);
        if (NM.aSearch) list = list.filter((x) => (x.title || "").toLowerCase().includes(NM.aSearch));
        if (!list.length) {
            box.innerHTML = nmEmpty("💠", NM.aTypes.length ? "Hech narsa topilmadi" : "Bo'sh — «Umumiy» bo'limida Collectibles'ni yangilang");
            return;
        }
        box.innerHTML = `<div class="nm-list">${list.map((x) => `
            <div class="nm-type-row ${x.enabled ? "is-on" : ""}" data-gid="${x.gift_id}">
                <div class="nm-type-top">
                    ${nmImgThumb(x.sticker_path)}
                    <span class="nm-row-t">
                        <b>${escapeHtml(x.title)}</b>
                        <small>⭐ ${fmt(x.min_stars)}+${x.min_diamond ? ` → 💎 ${fmt(x.min_diamond)}+` : ""} · ${fmt(x.tg_total != null ? x.tg_total : x.count)} ta sotuvda${x.picked ? ` · <span class="nm-picked-txt">✓ ${fmt(x.picked)} ta tanlangan</span>` : ""}</small>
                    </span>
                    <label class="nm-switch"><input type="checkbox" data-toggle ${x.enabled ? "checked" : ""}><span></span></label>
                </div>
                <div class="nm-type-bottom">
                    <span class="nm-type-lbl">Nechta ko'rinsin</span>
                    <input class="nm-input nm-input-sm" data-limit inputmode="numeric" value="${x.limit || ""}" placeholder="Hammasi">
                    <button class="nm-btn nm-btn-primary nm-btn-sm" data-save type="button">Saqlash</button>
                    <button class="nm-btn nm-btn-sm" data-view type="button">Ko'rish <i class="fa-solid fa-chevron-right"></i></button>
                </div>
            </div>`).join("")}</div>`;
        box.querySelectorAll(".nm-type-row").forEach((row) => {
            const gid = row.dataset.gid;
            const item = NM.aTypes.find((x) => x.gift_id === gid);
            const save = async (payload, okMsg) => {
                try {
                    await api("/treck-webapp/api/admin_resale_type_set", Object.assign({ gift_id: gid }, payload));
                    if ("enabled" in payload) item.enabled = payload.enabled;
                    if ("limit" in payload) item.limit = payload.limit ? parseInt(payload.limit, 10) : null;
                    row.classList.toggle("is-on", item.enabled);
                    toast(okMsg, "success");
                    return true;
                } catch (e) { toast(e.message === "bad_limit" ? "Son noto'g'ri" : t("toast_generic_error"), "error"); return false; }
            };
            row.querySelector("[data-toggle]").addEventListener("change", async (e) => {
                const on = e.target.checked;
                const ok = await save({ enabled: on }, on
                    ? (NM.aRate ? "Do'konga qo'yildi" : "Qo'yildi — lekin avval kurs qo'ying, aks holda ko'rinmaydi")
                    : "Do'kondan olindi");
                if (!ok) e.target.checked = !on;
            });
            row.querySelector("[data-save]").addEventListener("click", () => save({ limit: row.querySelector("[data-limit]").value.trim() || null }, t("admin_action_success")));
            row.querySelector("[data-view]").addEventListener("click", () => nmOpenAdminType(gid));
        });
    }

    async function nmOpenAdminType(gid) {
        NM.aType = NM.aTypes.find((x) => x.gift_id === gid);
        NM.aPage = 1;
        NM.aOffset = "";
        NM.aLiveDone = false;
        NM.aItems = [];
        document.getElementById("nm-a-resale-main").hidden = true;
        document.getElementById("nm-a-resale-detail").hidden = false;
        document.getElementById("nm-a-resale-title").textContent = NM.aType ? NM.aType.title : "";
        document.getElementById("nm-a-resale-count").textContent = "";
        document.getElementById("nm-a-resale-items").innerHTML = nmSkeleton(6);
        const gid0 = NM.aType && NM.aType.gift_id;
        // 1) Bazadagi nusxalar darhol (tez), 2) Telegram'dan jonli ro'yxat orqa fonda — kelgach almashtiriladi.
        try {
            const cached = await api("/treck-webapp/api/admin_resale_listings", { gift_id: gid0, page: 1 });
            if (NM.aType && NM.aType.gift_id === gid0 && !NM.aLiveDone && (cached.items || []).length) {
                nmRenderAdminItems(cached, true);
            }
        } catch (e) { /* jonli ro'yxat baribir keladi */ }
        await nmLoadAdminItems();
    }

    function nmRenderPickBar(count) {
        const bar = document.getElementById("nm-pick-bar");
        if (!bar) return;
        if (NM.aType) NM.aType.picked = count;
        bar.classList.toggle("on", count > 0);
        bar.innerHTML = count > 0
            ? `<span><b>${fmt(count)} ta tanlandi</b><small>Do'konda faqat tanlanganlar ko'rinadi</small></span>
               <button class="nm-btn nm-btn-sm" id="nm-pick-clear" type="button">Tozalash</button>`
            : `<span><b>Tanlash</b><small>NFT ustiga bosing — do'konda faqat tanlanganlar chiqadi. Hech biri tanlanmasa, eng arzonlari avtomatik ko'rinadi.</small></span>`;
        const clr = document.getElementById("nm-pick-clear");
        if (clr) clr.addEventListener("click", async () => {
            clr.disabled = true;
            try {
                await api("/treck-webapp/api/admin_resale_listing_pick", { gift_id: NM.aType.gift_id, clear: true });
                NM.aItems.forEach((x) => { x.picked = false; });
                document.querySelectorAll("#nm-a-grid .is-picked").forEach((c) => c.classList.remove("is-picked"));
                nmRenderPickBar(0);
                toast("Tanlov tozalandi", "success");
            } catch (e) { toast(t("toast_generic_error"), "error"); clr.disabled = false; }
        });
    }

    async function nmLoadAdminItems() {
        const box = document.getElementById("nm-a-resale-items");
        const gid = NM.aType && NM.aType.gift_id;
        const first = !NM.aLiveDone;
        try {
            const res = await api("/treck-webapp/api/admin_resale_listings", { gift_id: gid, tg_offset: NM.aOffset || "" });
            if (!NM.aType || NM.aType.gift_id !== gid) return;  // boshqa turga o'tib ketilgan
            if (first) { NM.aItems = []; NM.aPage = 1; }
            NM.aLiveDone = true;
            nmRenderAdminItems(res, false);
        } catch (e) {
            if (!NM.aItems.length) box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
            else toast("Telegram'dan yangilab bo'lmadi — bazadagi ro'yxat ko'rsatilmoqda", "error");
        }
    }

    function nmRenderAdminItems(res, cachedOnly) {
        const box = document.getElementById("nm-a-resale-items");
        {
            const seenIds = new Set(NM.aItems.map((x) => x.id));
            const items = (res.items || []).filter((x) => !seenIds.has(x.id));
            const fresh = cachedOnly || NM.aPage === 1 && !seenIds.size;
            NM.aItems = NM.aItems.concat(items);
            if (!cachedOnly) NM.aOffset = res.next_offset || "";
            document.getElementById("nm-a-resale-count").innerHTML = cachedOnly
                ? `${fmt(NM.aItems.length)} ta · <span class="nm-syncing"><i class="fa-solid fa-rotate"></i> Telegram'dan yangilanmoqda…</span>`
                : `Telegram'da ${fmt(res.total)} ta · eng arzonidan · ${fmt(NM.aItems.length)} ta yuklandi`;
            if (!NM.aItems.length) { box.innerHTML = nmEmpty("💠", "Bu turda nusxa yo'q"); return; }
            if (fresh) {
                nmClearAnims(box);
                box.innerHTML = `<div class="nm-pick-bar" id="nm-pick-bar"></div><div class="nm-grid" id="nm-a-grid"></div>`;
                nmRenderPickBar(res.picked || 0);
            }
            const grid = document.getElementById("nm-a-grid");
            const old = box.querySelector(".nm-more");
            if (old) old.remove();
            grid.insertAdjacentHTML("beforeend", items.map((it) => nmCollectibleCard(it, (x) => `
                <span class="nm-admin-meta">⭐ ${fmt(x.stars_price)}${x.diamond_price ? ` · 💎 ${fmt(x.diamond_price)}` : ""}</span>
                <span class="nm-card-btns">
                    <button class="nm-btn nm-btn-sm nm-soon-btn ${x.soon ? "on" : ""}" data-soonl="${x.id}" type="button" title="Tez orada auksionda">🔜</button>
                    <button class="nm-btn nm-btn-sm" data-toown="${x.id}" data-stars="${x.stars_price}" type="button" title="Sotib olmasdan sotuv/auksion">🔨</button>
                    <button class="nm-btn nm-btn-sm ${x.hidden ? "" : "nm-btn-danger"}" data-hide="${x.id}" data-hidden="${x.hidden ? 1 : 0}" type="button">${x.hidden ? "Qaytarish" : "Yashirish"}</button>
                </span>`,
            )).join(""));
            items.forEach((it) => {
                const card = grid.querySelector(`[data-item="${it.id}"]`);
                if (!card) return;
                card.classList.toggle("is-hidden", !!it.hidden);
                card.classList.toggle("is-picked", !!it.picked);
                card.querySelector(".nm-coll-stage").insertAdjacentHTML("beforeend", `<span class="nm-check"><i class="fa-solid fa-check"></i></span>`);
            });
            grid.querySelectorAll("[data-item]:not([data-pick-bound])").forEach((card) => {
                card.dataset.pickBound = "1";
                card.addEventListener("click", async () => {
                    const it = NM.aItems.find((x) => String(x.id) === card.dataset.item);
                    if (!it || card.classList.contains("busy")) return;
                    const pick = !it.picked;
                    card.classList.add("busy");
                    try {
                        const r = await api("/treck-webapp/api/admin_resale_listing_pick", { id: it.id, picked: pick });
                        it.picked = pick;
                        if (pick) { it.hidden = false; card.classList.remove("is-hidden"); }
                        card.classList.toggle("is-picked", pick);
                        if (pick && NM.aType) NM.aType.enabled = true;
                        nmRenderPickBar(r.picked);
                    } catch (e) { toast(t("toast_generic_error"), "error"); }
                    card.classList.remove("busy");
                });
            });
            nmWatchArts(grid);
            grid.querySelectorAll("[data-soonl]:not([data-bound])").forEach((b) => {
                b.dataset.bound = "1";
                b.addEventListener("click", async (ev) => {
                    ev.stopPropagation();
                    const it = NM.aItems.find((x) => String(x.id) === b.dataset.soonl);
                    const on = !(it && it.soon);
                    b.disabled = true;
                    try {
                        await api("/treck-webapp/api/admin_resale_listing_soon", { id: b.dataset.soonl, soon: on });
                        if (it) it.soon = on;
                        b.classList.toggle("on", on);
                        toast(on ? "Auksion tabida \"Tez orada\" deb ko'rsatildi" : "\"Tez orada\"dan olindi", "success");
                    } catch (e) { toast(e.message === "owner_only" ? "Faqat ega uchun" : t("toast_generic_error"), "error"); }
                    b.disabled = false;
                });
            });
            nmBindToOwn(grid);
            grid.querySelectorAll("[data-hide]:not([data-bound])").forEach((b) => {
                b.dataset.bound = "1";
                b.addEventListener("click", async (ev) => {
                    ev.stopPropagation();
                    const id = b.dataset.hide;
                    const hide = b.dataset.hidden !== "1";
                    b.disabled = true;
                    try {
                        await api("/treck-webapp/api/admin_resale_listing_hide", { id, hidden: hide });
                        const it = NM.aItems.find((x) => String(x.id) === id);
                        if (it) it.hidden = hide;
                        b.dataset.hidden = hide ? "1" : "0";
                        b.textContent = hide ? "Qaytarish" : "Olib tashlash";
                        b.classList.toggle("nm-btn-danger", !hide);
                        b.closest(".nm-card").classList.toggle("is-hidden", hide);
                        toast(hide ? "Do'kondan olib tashlandi" : "Do'konga qaytarildi", "success");
                    } catch (e) { toast(t("toast_generic_error"), "error"); }
                    b.disabled = false;
                });
            });
            NM.aPage += cachedOnly ? 0 : 1;
            if (!cachedOnly && res.has_more) nmMoreButton(box, () => { nmLoadAdminItems(); });
        }
    }

    const NM_OWN_STATUS = { soon: "Tez orada", idle: "Sotuvda emas", sale: "Sotuvda", auction: "Auksionda", reserved: "Band qilindi", transferring: "O'tkazilmoqda", failed: "Xato — qayta qo'yish mumkin", sold: "Sotilgan" };
    const NM_DURATIONS = [[60, "1 soat"], [360, "6 soat"], [1440, "1 kun"], [4320, "3 kun"], [10080, "7 kun"]];

    function nmDate(ts) {
        const d = new Date(ts * 1000), z = (x) => String(x).padStart(2, "0");
        return `${z(d.getDate())}.${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`;
    }

    async function nmLoadOwnSoonAdmin() {
        const box = document.getElementById("nm-own-soon");
        try {
            const res = await api("/treck-webapp/api/admin_own_soon_list", {});
            const items = res.items || [];
            if (!items.length) { box.innerHTML = ""; return; }
            box.innerHTML = `
                <div class="nm-sec-label">🔜 Tez orada deb ko'rsatilganlar · ${fmt(items.length)}</div>
                <div class="nm-list">${items.map((x) => {
                    if (x.kind === "own") {
                        return `<div class="nm-soon-own">${nmOwnRow(x)}
                            <div class="nm-soon-own-foot"><i class="fa-solid fa-user-group"></i> ${fmt(x.watchers)} kishi kutmoqda — boshlashingiz bilan hammasiga xabar boradi</div></div>`;
                    }
                    const bd = nmBackdrop(x.attrs, x.pattern_path);
                    return `<div class="nm-type-row nm-soonadm" data-kind="${x.kind}" data-id="${x.id}">
                        <div class="nm-type-top">
                            <div class="nm-own-art" style="${bd.style}">${bd.pattern}${nmArt(x.sticker_path, null)}</div>
                            <span class="nm-row-t">
                                <b>${escapeHtml(x.title)} #${fmt(x.num)}</b>
                                <small>${x.kind === "own" ? "✅ Hisobingizda" : `Collectible · ⭐ ${fmt(x.stars_price)}`}</small>
                                <small class="nm-picked-txt"><i class="fa-solid fa-user-group"></i> ${fmt(x.watchers)} kishi kutmoqda</small>
                            </span>
                        </div>
                        <div class="nm-actions">
                            ${x.kind === "own"
                                ? `<button class="nm-btn nm-btn-primary nm-btn-sm" data-goto-own="${x.id}" type="button"><i class="fa-solid fa-gavel"></i> Auksion / Sotuvga qo'yish</button>`
                                : `<button class="nm-btn nm-btn-primary nm-btn-sm" data-toown="${x.id}" data-stars="${x.stars_price}" type="button"><i class="fa-solid fa-gavel"></i> Sotib olmasdan sotuv / auksion</button>
                                   <button class="nm-btn nm-btn-sm" data-buyself="${x.id}" data-price="${x.stars_price}" type="button"><i class="fa-solid fa-star"></i> ${fmt(x.stars_price)} — Hisobimga sotib olish</button>
                                   <button class="nm-btn nm-btn-sm" data-unsoon="${x.id}" type="button">Olib tashlash</button>`}
                        </div>
                    </div>`;
                }).join("")}</div>`;
            nmWatchArts(box);
            nmTickTimers();
            box.querySelectorAll(".nm-soon-own .nm-own").forEach((row) => {
                const it = items.find((x) => x.kind === "own" && String(x.id) === row.dataset.id);
                nmBindOwnRow(row, it);
                const m = row.querySelector('.nm-own-mode [data-m="auction"]');
                if (m) m.click();
            });
            box.querySelectorAll("[data-goto-own]").forEach((b) => b.addEventListener("click", () => {
                const row = document.querySelector(`#nm-own-list .nm-own[data-id="${b.dataset.gotoOwn}"]`);
                if (!row) return;
                row.scrollIntoView({ behavior: "smooth", block: "center" });
                row.classList.add("nm-flash");
                setTimeout(() => row.classList.remove("nm-flash"), 1600);
                const m = row.querySelector('.nm-own-mode [data-m="auction"]');
                if (m) m.click();
            }));
            box.querySelectorAll("[data-unsoon]").forEach((b) => b.addEventListener("click", async () => {
                b.disabled = true;
                try {
                    await api("/treck-webapp/api/admin_resale_listing_soon", { id: b.dataset.unsoon, soon: false });
                    toast("\"Tez orada\"dan olindi", "success");
                    nmLoadOwnSoonAdmin();
                } catch (e) { toast(t("toast_generic_error"), "error"); b.disabled = false; }
            }));
            nmBindToOwn(box);
            box.querySelectorAll("[data-buyself]").forEach((b) => b.addEventListener("click", async () => {
                if (!(await tgConfirm(`⭐ ${fmt(b.dataset.price)} Stars evaziga bu NFT hisobingizga sotib olinsinmi?\n\nKeyin u "NFT'larim"da paydo bo'ladi va ~16 kundan keyin o'tkazish mumkin bo'ladi (auksion/oldindan sotuvni darhol qo'ysa bo'ladi).`))) return;
                b.disabled = true; b.classList.add("loading");
                try {
                    await api("/treck-webapp/api/admin_resale_buy_self", { id: b.dataset.buyself });
                    toast("Sotib olindi — NFT'larim ro'yxatida", "success");
                    nmLoadOwnAdmin();
                } catch (e) {
                    const m = { stars_balance_low: "Stars byudjeti yetarli emas", price_changed: "Narx o'zgargan — ro'yxatni yangilang", not_available: "Bu NFT allaqachon sotilgan" }[e.message];
                    toast(m || t("toast_generic_error"), "error");
                    b.disabled = false; b.classList.remove("loading");
                }
            }));
        } catch (e) { box.innerHTML = ""; }
    }

    // Bozordagi Collectible'ni SOTIB OLMASDAN sotuv/auksionga qo'shish: sotilganda akkaunt
    // uni Stars'dan to'lab to'g'ridan-to'g'ri g'olibga yuboradi.
    function nmBindToOwn(root) {
        root.querySelectorAll("[data-toown]:not([data-bound])").forEach((b) => {
            b.dataset.bound = "1";
            b.addEventListener("click", async (ev) => {
                ev.stopPropagation();
                if (!(await tgConfirm(`Sotib olinmaydi — "NFT'larim"ga qo'shiladi, narx qo'yib sotuv/auksionga chiqarasiz.\n\nKimdir olsa yoki yutsa, akkauntingiz uni ⭐ ${fmt(b.dataset.stars)} Stars'dan to'lab o'shanga yuboradi. Davom etaymi?`))) return;
                b.disabled = true;
                try {
                    const r = await api("/treck-webapp/api/admin_resale_to_own", { id: b.dataset.toown });
                    toast("Qo'shildi — narx qo'yib sotuv/auksionga chiqaring", "success");
                    await nmLoadOwnAdmin();
                    setTimeout(() => {
                        const row = document.querySelector(`.nm-own[data-id="${r.own_id}"]`);
                        if (row) { row.scrollIntoView({ behavior: "smooth", block: "center" }); row.classList.add("nm-flash"); setTimeout(() => row.classList.remove("nm-flash"), 1600); }
                    }, 600);
                } catch (e) {
                    const m = { not_available: "Bu nusxa allaqachon sotilgan", already_added: "Bu NFT allaqachon ro'yxatda", owner_only: "Faqat ega uchun" }[e.message];
                    toast(m || t("toast_generic_error"), "error");
                    b.disabled = false;
                }
            });
        });
    }

    async function nmLoadOwnAdmin() {
        nmLoadOwnSoonAdmin();
        const box = document.getElementById("nm-own-list");
        box.innerHTML = nmListSkeleton(2);
        try {
            const res = await api("/treck-webapp/api/admin_own_nft_list", {});
            const all = res.items || [];
            NM.ownAdmin = all;
            if (all.length) NM.skew = all[0].now - Date.now() / 1000;
            const items = all.filter((x) => x.status !== "soon");  // "Tez orada"dagilar yuqoridagi ro'yxatda boshqariladi
            box.innerHTML = items.length ? `<div class="nm-list">${items.map(nmOwnRow).join("")}</div>`
                : all.length ? ""
                : nmEmpty("💠", "Hisobda noyob NFT topilmadi — «Hisobdan yangilash»ni bosing");
            nmWatchArts(box);
            nmTickTimers();
            box.querySelectorAll(".nm-own").forEach(nmBindOwnRow);
            const sold = res.sold || [];
            document.getElementById("nm-own-sold").innerHTML = sold.length ? `
                <div class="nm-sec-label">Sotuvlar tarixi · jami ${fmt(res.sold_total || sold.length)} ta · 💎 ${fmt(res.sold_sum || 0)} (oxirgi ${fmt(sold.length)})</div>
                <div class="nm-list">${sold.map((x) => `<div class="nm-row-item">
                    ${nmImgThumb(x.sticker_path)}
                    <span class="nm-row-t"><b>${escapeHtml(x.title)} #${fmt(x.num)}</b>
                        <small>${x.kind === "auction" ? `🔨 Auksion · ${fmt(x.bids || 0)} taklif` : "🏷 Sotuv"}${x.source === "resale" ? " · 🛒 bozordan" : ""}</small>
                        <small>🏆 ${escapeHtml(x.winner)}${x.to ? " → @" + escapeHtml(x.to) : ""}${x.at ? " · " + nmDate(x.at) : ""}</small></span>
                    <span class="nm-row-r"><b>💎 ${fmt(x.price)}</b>${x.stars ? `<small>⭐ ${fmt(x.stars)}</small>` : ""}</span></div>`).join("")}</div>` : "";
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    function nmOwnRow(n) {
        const bd = nmBackdrop(n.attrs, n.pattern_path);
        const now = Date.now() / 1000 + (NM.skew || 0);
        const locked = n.can_transfer_at && n.can_transfer_at > now;
        const active = n.status === "sale" || n.status === "auction";
        const isSoon = n.status === "soon";
        let statusLine = NM_OWN_STATUS[n.status] || n.status;
        if (n.status === "sale") statusLine += ` · 💎 ${fmt(n.price)}`;
        if (n.status === "auction") statusLine += ` · 💎 ${fmt(n.cur_bid || n.start_price)}${n.cur_bidder_name ? " — " + escapeHtml(n.cur_bidder_name) : ""}`;
        if (isSoon) statusLine = "🔜 Tez orada deb ko'rsatilmoqda";
        if (n.status === "reserved") statusLine = `Band qilindi · 💎 ${fmt(n.sold_price)} — ${escapeHtml(n.winner_name || "")}${n.deliver_to ? " → @" + escapeHtml(n.deliver_to) : ""}`;
        const info = n.source === "resale" ? `🛒 Bozorda (hisobda emas) · sotilganda ⭐ ${fmt(n.transfer_stars)} Stars'ingizdan to'lanadi` : [
            n.transfer_stars ? `O'tkazish: ⭐ ${fmt(n.transfer_stars)}` : "O'tkazish bepul",
            locked ? `📅 ${nmDate(n.can_transfer_at)} dan o'tkaziladi` : "",
        ].filter(Boolean).join(" · ");
        const mode = n.status === "auction" ? "auction" : "sale";
        return `
        <div class="nm-own nm-type-row ${active ? "is-on" : ""}" data-id="${n.id}" data-mode="${mode}">
            <div class="nm-type-top">
                <div class="nm-own-art" style="${bd.style}">${bd.pattern}${nmArt(n.sticker_path, n.anim_path)}</div>
                <span class="nm-row-t">
                    <b>${escapeHtml(n.title)} #${fmt(n.num)}</b>
                    <small class="nm-own-st st-${n.status}">${statusLine}</small>
                    ${n.status === "auction" ? `<small><i class="fa-regular fa-clock"></i> <span data-ends="${n.ends_at}">—</span> · ${fmt(n.bid_count)} taklif</small>` : ""}
                    <small>${info}</small>
                    ${n.error_text ? `<small class="nm-err">${escapeHtml(n.error_text)}</small>` : ""}
                </span>
            </div>
            ${active ? `
            <div class="nm-actions"><button class="nm-btn nm-btn-danger nm-btn-sm" data-stop type="button">${n.status === "auction" && n.cur_bidder ? "Bekor qilish (olmos qaytadi)" : "Sotuvdan olish"}</button></div>`
            : (n.status === "transferring" || n.status === "reserved") ? "" : `
            ${isSoon ? `<div class="nm-actions"><button class="nm-btn nm-btn-danger nm-btn-sm" data-stop type="button">"Tez orada"ni olib tashlash</button></div>` : ""}
            ${n.source === "resale" && !isSoon ? `<div class="nm-actions"><button class="nm-btn nm-btn-sm" data-remove type="button">Ro'yxatdan olib tashlash</button></div>` : ""}
            <div class="nm-seg nm-seg-sm nm-own-mode">
                <button class="${mode === "sale" ? "active" : ""}" data-m="sale" type="button"><i class="fa-solid fa-tag"></i> Sotuv</button>
                <button class="${mode === "auction" ? "active" : ""}" data-m="auction" type="button"><i class="fa-solid fa-gavel"></i> Auksion</button>
                ${isSoon ? "" : `<button data-m="soon" type="button"><i class="fa-solid fa-hourglass-half"></i> Tez orada</button>`}
            </div>
            <div class="nm-own-f" data-f="soon" hidden>
                <div class="nm-soon-preview"><span>🔜</span><div><b>Tez orada auksionda</b><small>Foydalanuvchilar Auksion tabida shunday ko'radi — har kim o'z tilida. Taklif berib bo'lmaydi.</small></div></div>
                <div class="nm-actions"><button class="nm-btn nm-btn-primary nm-btn-sm" data-soon type="button">Ko'rsatish</button></div>
            </div>
            <div class="nm-own-f" data-f="sale">
                <div class="nm-fields"><label class="nm-field"><span>Narx 💎</span><input class="nm-input" data-price inputmode="numeric" value="${n.price || ""}" placeholder="Masalan: 900"></label></div>
                ${locked ? `<p class="nm-info" style="margin:8px 0 0"><i class="fa-regular fa-calendar"></i> Oldindan sotuv: xaridor hozir to'laydi, NFT ${nmDate(n.can_transfer_at)} da avtomatik yuboriladi.</p>` : ""}
                <div class="nm-actions"><button class="nm-btn nm-btn-primary nm-btn-sm" data-sale type="button">Sotuvga qo'yish</button></div>
            </div>
            <div class="nm-own-f" data-f="auction" hidden>
                <div class="nm-fields nm-fields-1">
                    <label class="nm-field"><span>Boshlang'ich narx 💎</span><input class="nm-input" data-start inputmode="numeric" value="${n.start_price || ""}" placeholder="500"></label>
                </div>
                <div class="nm-dur">${NM_DURATIONS.map(([m, l], i) => `<button type="button" data-min="${m}" class="${i === 2 ? "active" : ""}">${l}</button>`).join("")}</div>
                <div class="nm-hint nm-dur-end" style="margin:8px 0 0"></div>
                <div class="nm-actions"><button class="nm-btn nm-btn-primary nm-btn-sm" data-auction type="button">Auksionni boshlash</button></div>
            </div>`}
        </div>`;
    }

    function nmBindOwnRow(row, item) {
        const id = row.dataset.id;
        const n = item || (NM.ownAdmin || []).find((x) => String(x.id) === id);
        const send = async (payload, okMsg, btn) => {
            if (btn) btn.disabled = true;
            try {
                await api("/treck-webapp/api/admin_own_nft_set", Object.assign({ id }, payload));
                toast(okMsg, "success");
                nmLoadOwnAdmin();
            } catch (e) {
                const m = { not_transferable_yet: "Hali o'tkazib bo'lmaydi", bad_price: "Narx noto'g'ri", bad_step: "Qadam noto'g'ri",
                    bad_duration: "Muddat noto'g'ri", auction_has_bids: "Auksionda takliflar bor", busy: "Hozir o'tkazilmoqda" }[e.message];
                toast(m || t("toast_generic_error"), "error");
                if (btn) btn.disabled = false;
            }
        };
        const stop = row.querySelector("[data-stop]");
        if (stop) stop.addEventListener("click", async () => {
            const msg = n && n.status === "auction" && n.cur_bidder ? "Auksion bekor qilinsinmi? Yetakchining olmosi qaytariladi."
                : n && n.status === "soon" ? "\"Tez orada\" belgisi olib tashlansinmi?" : "Sotuvdan olinsinmi?";
            if (!(await tgConfirm(msg))) return;
            send({ mode: "stop" }, "Sotuvdan olindi", stop);
        });
        const modeBtns = row.querySelectorAll(".nm-own-mode [data-m]");
        const showMode = (m) => {
            modeBtns.forEach((b) => b.classList.toggle("active", b.dataset.m === m));
            row.querySelectorAll(".nm-own-f").forEach((f) => { f.hidden = f.dataset.f !== m; });
        };
        modeBtns.forEach((b) => b.addEventListener("click", () => showMode(b.dataset.m)));
        if (modeBtns.length) showMode(row.dataset.mode);
        let minutes = 1440;
        const endHint = row.querySelector(".nm-dur-end");
        const updEnd = () => {
            if (!endHint) return;
            const end = Date.now() / 1000 + (NM.skew || 0) + minutes * 60;
            const bad = n && n.can_transfer_at && end < n.can_transfer_at;
            endHint.innerHTML = `Tugaydi: <b>${nmDate(end)}</b>${bad ? `<br><span class="nm-info"><i class="fa-regular fa-calendar"></i> G'olibga NFT ${nmDate(n.can_transfer_at)} da avtomatik yuboriladi</span>` : ""}`;
        };

        row.querySelectorAll(".nm-dur [data-min]").forEach((b) => b.addEventListener("click", () => {
            minutes = Number(b.dataset.min);
            row.querySelectorAll(".nm-dur [data-min]").forEach((x) => x.classList.toggle("active", x === b));
            updEnd();
        }));
        updEnd();
        const saleBtn = row.querySelector("[data-sale]");
        if (saleBtn) saleBtn.addEventListener("click", () => {
            const price = parseInt(row.querySelector("[data-price]").value, 10);
            if (!Number.isFinite(price) || price <= 0) { toast("Narx kiriting", "error"); return; }
            send({ mode: "sale", price }, n && n.status === "soon" ? "Sotuvga qo'yildi — obunachilarga xabar yuborilmoqda 🔔" : "Sotuvga qo'yildi", saleBtn);
        });
        const rmBtn = row.querySelector("[data-remove]");
        if (rmBtn) rmBtn.addEventListener("click", async () => {
            if (!(await tgConfirm("Bu bozor nusxasi ro'yxatdan olib tashlansinmi? U do'konga qaytadi."))) return;
            send({ mode: "remove" }, "Olib tashlandi", rmBtn);
        });
        const soonBtn = row.querySelector("[data-soon]");
        if (soonBtn) soonBtn.addEventListener("click", () => {
            send({ mode: "soon" }, "Tez orada deb ko'rsatildi", soonBtn);
        });
        const aucBtn = row.querySelector("[data-auction]");
        if (aucBtn) aucBtn.addEventListener("click", async () => {
            const start = parseInt(row.querySelector("[data-start]").value, 10);
            if (!Number.isFinite(start) || start <= 0) { toast("Boshlang'ich narx kiriting", "error"); return; }
            if (!(await tgConfirm(`Auksion boshlansinmi?\nBoshlang'ich narx: 💎 ${fmt(start)}`))) return;
            send({ mode: "auction", start_price: start, step: 1, minutes }, n && n.status === "soon" ? "Auksion boshlandi — obunachilarga xabar yuborilmoqda 🔔" : "Auksion boshlandi", aucBtn);
        });
    }

    async function nmLoadHistory() {
        const box = document.getElementById("nm-a-history-list");
        const tab = NM.historyTab;
        const url = { gifts: "admin_nft_purchase_history", resale: "admin_nft_resale_purchase_history", premium: "admin_premium_purchase_history" }[tab];
        box.innerHTML = nmListSkeleton(4);
        try {
            const res = await api(`/treck-webapp/api/${url}`, {});
            const items = res.items || [];
            if (!items.length) { box.innerHTML = nmEmpty("🧾", "Bugun xarid bo'lmadi"); return; }
            const initial = (s) => escapeHtml(s ? String(s).trim().charAt(0).toUpperCase() : "?");
            box.innerHTML = `<div class="nm-list">${items.map((it) => {
                const what = tab === "premium" ? `👑 ${it.months} ${t("premium_months_unit")}`
                    : tab === "resale" ? escapeHtml(it.title || "") : "🎁 Sovg'a";
                return `<div class="nm-row-item">
                    <span class="nm-thumb nm-avatar" data-initial="${initial(it.buyer_name)}"><img src="/treck-webapp/avatar/${it.buyer_user_id}" alt="" onerror="this.parentElement.textContent=this.parentElement.dataset.initial"></span>
                    <span class="nm-row-t">
                        <b>${escapeHtml(it.buyer_name || "")}${it.buyer_username ? ` <em>@${escapeHtml(it.buyer_username)}</em>` : ""}</b>
                        <small>${what}${it.recipient ? ` → @${escapeHtml(it.recipient)}` : ""} · ${escapeHtml(it.date || "")}</small>
                        ${it.error_text ? `<small class="nm-err">${escapeHtml(it.error_text)}</small>` : ""}
                    </span>
                    <span class="nm-row-r"><b>💎 ${fmt(it.diamond_price)}</b><span class="nm-status nm-st-${it.status}">${NFT_STATUS_LABELS[it.status] || it.status}</span></span>
                </div>`;
            }).join("")}</div>`;
        } catch (e) {
            box.innerHTML = nmEmpty("⚠️", t("toast_generic_error"));
        }
    }

    /* ---------------- currency shop ---------------- */
    function buildCustomAmountCard(kind, icon, baseRate, minCount) {
        const card = document.createElement("div");
        card.className = "pack-card pack-card-custom";
        card.innerHTML = `
            <div class="pack-amount">${icon} <span data-i18n="custom_amount_label">${t("custom_amount_label")}</span></div>
            <input type="number" class="custom-amount-input" min="${minCount}" step="1" placeholder="${minCount}+">
            <div class="pack-price custom-amount-price">⭐️ —</div>
            <button class="sub-cta stars" disabled>${t("btn_buy")}</button>
        `;
        const input = card.querySelector(".custom-amount-input");
        const priceEl = card.querySelector(".custom-amount-price");
        const btn = card.querySelector("button");
        input.addEventListener("input", () => {
            const val = parseInt(input.value, 10);
            if (!val || val < minCount) {
                priceEl.textContent = "⭐️ —";
                btn.disabled = true;
                return;
            }
            const stars = Math.max(1, Math.ceil(val * baseRate));
            priceEl.textContent = `⭐️ ${fmt(stars)}`;
            btn.disabled = false;
        });
        btn.addEventListener("click", (e) => {
            const val = parseInt(input.value, 10);
            if (!val || val < minCount) return;
            buyCurrencyStars(kind, val, e.target);
        });
        return card;
    }

    // Ayirboshlash kurslari — server bilan bir xil (utils/others.py:
    // DOLLAR_BUY_OPTIONS va DIAMOND_PRICE_DOLLAR). Hisob serverda qilinadi,
    // bu yerdagi raqamlar faqat ko'rsatish uchun.
    const EXCHANGE_SELL_RATE = 1275;
    const EXCHANGE_BUY_RATE = 1300;

    function renderExchange() {
        const rates = (typeof profileCache !== "undefined" && profileCache && profileCache.exchange_rates) || {};
        const dirs = [
            { box: "exchange-sell-container", url: "sell_diamond_for_dollar", rate: rates.sell || EXCHANGE_SELL_RATE, packs: [1, 5, 10, 20], sell: true },
            { box: "exchange-buy-container", url: "buy_diamond_with_dollar", rate: rates.buy || EXCHANGE_BUY_RATE, packs: [1, 5, 10, 30], sell: false },
        ];
        dirs.forEach((d) => {
            const box = document.getElementById(d.box);
            if (!box) return;
            box.innerHTML = "";
            // sotishda: olmos beriladi, dollar olinadi; olishda teskari
            const give = (n) => (d.sell ? `💎 ${fmt(n)}` : `💵 ${fmt(n * d.rate)}`);
            const get = (n) => (d.sell ? `💵 ${fmt(n * d.rate)}` : `💎 ${fmt(n)}`);
            d.packs.forEach((n) => {
                const card = document.createElement("div");
                card.className = "pack-card";
                card.innerHTML = `<div class="pack-amount">${get(n)}</div><div class="pack-price">${give(n)}</div><button class="sub-cta">${t("btn_exchange", "Almashtirish")}</button>`;
                card.querySelector("button").addEventListener("click", (e) => exchangeCurrency(d.url, n, e.target));
                box.appendChild(card);
            });
            const card = document.createElement("div");
            card.className = "pack-card pack-card-custom";
            card.innerHTML = `
                <div class="pack-amount">💎 <span>${t("custom_amount_label")}</span></div>
                <input type="number" class="custom-amount-input" min="1" step="1" placeholder="1+">
                <div class="pack-price custom-amount-price">—</div>
                <button class="sub-cta" disabled>${t("btn_exchange", "Almashtirish")}</button>
            `;
            const input = card.querySelector(".custom-amount-input");
            const priceEl = card.querySelector(".custom-amount-price");
            const btn = card.querySelector("button");
            input.addEventListener("input", () => {
                const val = parseInt(input.value, 10);
                const ok = val >= 1 && val <= 10000;
                priceEl.textContent = ok ? `${give(val)} ➜ ${get(val)}` : "—";
                btn.disabled = !ok;
            });
            btn.addEventListener("click", (e) => {
                const val = parseInt(input.value, 10);
                if (!(val >= 1 && val <= 10000)) return;
                exchangeCurrency(d.url, val, e.target);
            });
            box.appendChild(card);
        });
    }

    async function exchangeCurrency(url, count, btn) {
        if (btn.disabled) return;
        btn.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = "...";
        try {
            const res = await api(`/treck-webapp/api/${url}`, { count });
            Object.assign(profileCache.profile, res.profile);
            renderUser(profileCache);
            toast(t("toast_exchange_success", "✅ Almashtirildi!"), "success");
            if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
        } catch (e) {
            const msg = e.message === "not_enough_balance" ? t("toast_not_enough_balance") : t("toast_generic_error");
            toast(msg, "error");
            if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("error");
        } finally {
            btn.disabled = false;
            btn.textContent = oldText;
        }
    }

    function renderCurrencyPacks() {
        renderExchange();
        const diaStarsBox = document.getElementById("diamond-stars-container");
        const dolBox = document.getElementById("dollar-packs-container");
        diaStarsBox.innerHTML = "";
        dolBox.innerHTML = "";

        const starDiamondPrices = { 10: 70, 30: 200, 70: 450, 250: 1300 };
        Object.keys(starDiamondPrices).forEach((countStr) => {
            const count = Number(countStr);
            const card = document.createElement("div");
            card.className = "pack-card";
            card.innerHTML = `<div class="pack-amount">💎 ${fmt(count)}</div><div class="pack-price">⭐️ ${fmt(starDiamondPrices[count])}</div><button class="sub-cta stars">${t("btn_buy")}</button>`;
            card.querySelector("button").addEventListener("click", (e) => buyCurrencyStars("diamond", count, e.target));
            diaStarsBox.appendChild(card);
        });
        diaStarsBox.appendChild(buildCustomAmountCard("diamond", "💎", 7, 1));

        const starDollarPacks = { 1275: 7, 12750: 70, 38250: 200 };
        Object.keys(starDollarPacks).forEach((countStr) => {
            const count = Number(countStr);
            const card = document.createElement("div");
            card.className = "pack-card";
            card.innerHTML = `<div class="pack-amount">💵 ${fmt(count)}</div><div class="pack-price">⭐️ ${fmt(starDollarPacks[count])}</div><button class="sub-cta stars">${t("btn_buy")}</button>`;
            card.querySelector("button").addEventListener("click", (e) => buyCurrencyStars("dollar", count, e.target));
            dolBox.appendChild(card);
        });
        dolBox.appendChild(buildCustomAmountCard("dollar", "💵", 7 / 1275, 100));
    }

    async function buyCurrencyStars(kind, count, btn) {
        if (btn.disabled || !tg) return;
        btn.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = "...";
        try {
            const res = await api("/treck-webapp/api/currency_invoice", { kind, count });
            tg.openInvoice(res.link, async (status) => {
                btn.disabled = false;
                btn.textContent = oldText;
                if (status === "paid") {
                    await confirmInvoice(res);
                    toast(t("toast_purchase_success"), "success");
                }
            });
        } catch (e) {
            toast(t("toast_generic_error"), "error");
            btn.disabled = false;
            btn.textContent = oldText;
        }
    }

    /* ---------------- gift vip ---------------- */
    function setupGiftVip() {
        let giftDays = 7;
        let giftTargetType = "username";
        const diaBtn = document.getElementById("gift-vip-diamond-btn");
        const starBtn = document.getElementById("gift-vip-stars-btn");
        const plans = { 7: { diamond: 8, stars: 50 }, 14: { diamond: 15, stars: 100 }, 30: { diamond: 30, stars: 200 } };

        function refreshLabels() {
            diaBtn.textContent = `💎 ${plans[giftDays].diamond} ${t("label_via")}`;
            starBtn.textContent = `⭐️ ${plans[giftDays].stars} ${t("label_via")}`;
        }

        document.querySelectorAll("#gift-vip-plan-tabs .seg").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("#gift-vip-plan-tabs .seg").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                giftDays = Number(btn.dataset.days);
                refreshLabels();
            });
        });

        const giftTargetPreview = wireTargetPreview({
            usernameInputId: "gift-vip-username",
            idInputId: "gift-vip-target-id",
            previewBoxId: "gift-vip-target-preview",
            getTargetType: () => giftTargetType,
        });

        document.querySelectorAll("#gift-vip-target-tabs .seg").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("#gift-vip-target-tabs .seg").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                giftTargetType = btn.dataset.targetType;
                document.getElementById("gift-vip-username").style.display = giftTargetType === "username" ? "" : "none";
                document.getElementById("gift-vip-target-id").style.display = giftTargetType === "id" ? "" : "none";
                giftTargetPreview.refresh();
            });
        });

        function buildTargetBody() {
            const body = { target_type: giftTargetType };
            if (giftTargetType === "username") {
                const val = document.getElementById("gift-vip-username").value.trim();
                if (!val) { toast(t("toast_enter_username"), "error"); return null; }
                body.username = val;
            } else if (giftTargetType === "id") {
                const val = document.getElementById("gift-vip-target-id").value.trim();
                if (!val) { toast(t("toast_enter_friend_id"), "error"); return null; }
                body.target_user_id = val;
            }
            return body;
        }

        diaBtn.addEventListener("click", async () => {
            const targetBody = buildTargetBody();
            if (!targetBody || diaBtn.disabled) return;
            diaBtn.disabled = true;
            try {
                const res = await api("/treck-webapp/api/gift_vip", Object.assign({ days: giftDays }, targetBody));
                profileCache.profile.diamond = res.profile.diamond;
                renderUser(profileCache);
                toast(t("toast_vip_gifted"), "success");
            } catch (e) {
                const errMap = { not_enough_balance: t("toast_not_enough_balance"), target_not_found: t("toast_user_not_found"), already_vip: t("toast_friend_already_vip"), self_transfer: t("toast_self_gift"), no_para: t("toast_no_para") };
                toast(errMap[e.message] || t("toast_generic_error"), "error");
            } finally {
                diaBtn.disabled = false;
            }
        });

        starBtn.addEventListener("click", async () => {
            const targetBody = buildTargetBody();
            if (!targetBody || starBtn.disabled || !tg) return;
            starBtn.disabled = true;
            try {
                const res = await api("/treck-webapp/api/gift_vip_invoice", Object.assign({ days: giftDays }, targetBody));
                tg.openInvoice(res.link, async (status) => {
                    starBtn.disabled = false;
                    if (status === "paid") { await confirmInvoice(res); toast(t("toast_vip_gifted"), "success"); }
                });
            } catch (e) {
                const errMap = { target_not_found: t("toast_user_not_found"), already_vip: t("toast_friend_already_vip"), self_transfer: t("toast_self_gift"), no_para: t("toast_no_para") };
                toast(errMap[e.message] || t("toast_generic_error"), "error");
                starBtn.disabled = false;
            }
        });

        return { refreshLabels };
    }

    /* ---------------- transfer ---------------- */
    function setupParaTransfer() {
        let kind = "dollar";
        document.querySelectorAll("#para-transfer-kind-tabs .seg").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("#para-transfer-kind-tabs .seg").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                kind = btn.dataset.kind;
                document.getElementById("para-transfer-amount-row").style.display = kind === "item" ? "none" : "";
                document.getElementById("para-transfer-item-row").style.display = kind === "item" ? "" : "none";
                const note = document.getElementById("para-transfer-fee-note");
                note.textContent = kind === "dollar" ? (t("webapp_transfer_commission") + ": 10 $") : kind === "diamond" ? t("webapp_transfer_no_commission") : t("webapp_transfer_item_note");
            });
        });

        const itemSelect = document.getElementById("para-transfer-item-field");
        itemSelect.innerHTML = "";
        const _itemLabels = getItemLabels();
        Object.keys(_itemLabels).forEach((field) => {
            const opt = document.createElement("option");
            opt.value = field;
            opt.textContent = _itemLabels[field];
            itemSelect.appendChild(opt);
        });

        document.getElementById("para-transfer-submit-btn").addEventListener("click", async (e) => {
            const btn = e.target;
            if (btn.disabled) return;
            const body = { target_type: "para", kind };
            if (kind === "item") {
                body.field = itemSelect.value;
            } else {
                const amt = document.getElementById("para-transfer-amount").value.trim();
                if (!amt) { toast(t("toast_enter_amount"), "error"); return; }
                body.amount = amt;
            }
            btn.disabled = true;
            const oldText = btn.textContent;
            btn.textContent = "...";
            try {
                const res = await api("/treck-webapp/api/transfer", body);
                if (res.profile) Object.assign(profileCache.profile, res.profile);
                renderUser(profileCache);
                toast(t("toast_transfer_to_para"), "success");
                document.getElementById("para-transfer-amount").value = "";
                if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
            } catch (err) {
                const errMap = { not_enough_balance: t("toast_not_enough_balance"), no_para: t("toast_no_para") };
                toast(errMap[err.message] || t("toast_generic_error"), "error");
            } finally {
                btn.disabled = false;
                btn.textContent = oldText;
            }
        });
    }

    function wireTargetPreview({ usernameInputId, idInputId, previewBoxId, getTargetType }) {
        const previewBox = document.getElementById(previewBoxId);
        const usernameInput = document.getElementById(usernameInputId);
        const idInput = document.getElementById(idInputId);
        let lookupTimer = null;

        function clearPreview() {
            previewBox.style.display = "none";
            previewBox.className = "target-preview";
            previewBox.innerHTML = "";
        }

        async function runLookup(body) {
            try {
                const res = await api("/treck-webapp/api/lookup_user", body);
                const u = res.user;
                previewBox.className = "target-preview";
                previewBox.innerHTML = `
                    <img src="/treck-webapp/avatar/${u.user_id}" alt="" onerror="this.style.display='none'">
                    <div>
                        <div class="target-preview-name">${escapeHtml(u.full_name || t("label_unknown"))}</div>
                        <div class="target-preview-id">ID: ${u.user_id}${u.is_self ? " (" + t("label_this_is_you") + ")" : ""}</div>
                    </div>
                `;
                previewBox.style.display = "flex";
            } catch (e) {
                previewBox.className = "target-preview not-found";
                previewBox.innerHTML = `<div class="target-preview-name">${t("toast_user_not_found")}</div>`;
                previewBox.style.display = "flex";
            }
        }

        function refresh() {
            clearTimeout(lookupTimer);
            const targetType = getTargetType();
            if (targetType === "para") { clearPreview(); return; }
            const val = targetType === "username" ? usernameInput.value.trim() : idInput.value.trim();
            if (!val) { clearPreview(); return; }
            lookupTimer = setTimeout(() => {
                const body = targetType === "username" ? { target_type: "username", username: val } : { target_type: "id", target_user_id: val };
                runLookup(body);
            }, 500);
        }

        usernameInput.addEventListener("input", refresh);
        idInput.addEventListener("input", refresh);

        return { refresh, clear: clearPreview };
    }

    function setupTransferForm() {
        let targetType = "username";
        let kind = "dollar";

        const targetPreview = wireTargetPreview({
            usernameInputId: "transfer-target-username",
            idInputId: "transfer-target-id",
            previewBoxId: "transfer-target-preview",
            getTargetType: () => targetType,
        });

        document.querySelectorAll("#transfer-target-tabs .seg").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("#transfer-target-tabs .seg").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                targetType = btn.dataset.targetType;
                document.getElementById("transfer-target-username").style.display = targetType === "username" ? "" : "none";
                document.getElementById("transfer-target-id").style.display = targetType === "id" ? "" : "none";
                targetPreview.refresh();
            });
        });

        document.querySelectorAll("#transfer-kind-tabs .seg").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("#transfer-kind-tabs .seg").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                kind = btn.dataset.kind;
                document.getElementById("transfer-amount-row").style.display = kind === "item" ? "none" : "";
                document.getElementById("transfer-item-row").style.display = kind === "item" ? "" : "none";
                const note = document.getElementById("transfer-fee-note");
                note.textContent = kind === "dollar" ? (t("webapp_transfer_commission") + ": 10 $") : kind === "diamond" ? t("webapp_transfer_no_commission") : t("webapp_transfer_item_note");
            });
        });

        const itemSelect = document.getElementById("transfer-item-field");
        itemSelect.innerHTML = "";
        const _itemLabels = getItemLabels();
        Object.keys(_itemLabels).forEach((field) => {
            const opt = document.createElement("option");
            opt.value = field;
            opt.textContent = _itemLabels[field];
            itemSelect.appendChild(opt);
        });

        document.getElementById("transfer-submit-btn").addEventListener("click", async (e) => {
            const btn = e.target;
            if (btn.disabled) return;
            const body = { target_type: targetType, kind };
            if (targetType === "id") {
                const idVal = document.getElementById("transfer-target-id").value.trim();
                if (!idVal) { toast(t("toast_enter_id"), "error"); return; }
                body.target_user_id = idVal;
            }
            if (targetType === "username") {
                const uname = document.getElementById("transfer-target-username").value.trim();
                if (!uname) { toast(t("toast_enter_username_plain"), "error"); return; }
                body.username = uname;
            }
            if (kind === "item") {
                body.field = itemSelect.value;
            } else {
                const amt = document.getElementById("transfer-amount").value.trim();
                if (!amt) { toast(t("toast_enter_amount"), "error"); return; }
                body.amount = amt;
            }
            btn.disabled = true;
            const oldText = btn.textContent;
            btn.textContent = "...";
            try {
                const res = await api("/treck-webapp/api/transfer", body);
                if (res.profile) Object.assign(profileCache.profile, res.profile);
                renderUser(profileCache);
                toast(t("toast_transfer_success"), "success");
                document.getElementById("transfer-amount").value = "";
                if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
            } catch (err) {
                const errMap = {
                    not_enough_balance: t("toast_not_enough_balance"),
                    target_not_found: t("toast_user_not_found"),
                    no_para: t("toast_no_para"),
                    self_transfer: t("toast_cant_self"),
                    bad_target: t("toast_bad_id"),
                    min_amount_dollar: t("toast_min_transfer_dollar"),
                };
                toast(errMap[err.message] || t("toast_generic_error"), "error");
            } finally {
                btn.disabled = false;
                btn.textContent = oldText;
            }
        });
    }

    /* ---------------- turnir menejeri (cheklangan reklama boshqaruvi) ---------------- */
    let tmTournamentsCache = [];
    let tmCurrentTab = "all";
    let tmSelectedId = null;
    let tmExtraImagesCache = [];

    function renderTMExtraImages() {
        const box = document.getElementById("tm-t-extra-preview-list");
        if (!box) return;
        if (!tmExtraImagesCache.length) { box.innerHTML = ""; return; }
        box.innerHTML = tmExtraImagesCache.map((url, i) => `
            <div class="admin-tlist-row">
                <span class="atl-info"><img src="${url}" alt="" style="width:36px; height:36px; border-radius:6px; object-fit:cover; vertical-align:middle; margin-right:8px;">${tf("admin_image_n_suffix", { n: i + 1 })}</span>
                <button data-tm-remove-extra="${i}">${t("admin_action_delete")}</button>
            </div>
        `).join("");
        box.querySelectorAll("[data-tm-remove-extra]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const idx = parseInt(btn.dataset.tmRemoveExtra, 10);
                tmExtraImagesCache.splice(idx, 1);
                document.getElementById("tm-t-banner-images").value = JSON.stringify(tmExtraImagesCache);
                renderTMExtraImages();
            });
        });
    }

    let tmSearchQuery = "";

    function renderTMTournamentList() {
        const box = document.getElementById("tm-t-list");
        if (!box) return;
        let filtered = tmCurrentTab === "all" ? tmTournamentsCache : tmTournamentsCache.filter((tr) => tr.status === tmCurrentTab);
        if (tmSearchQuery) {
            const q = tmSearchQuery.toLowerCase();
            filtered = filtered.filter((tr) => (tr.title || "").toLowerCase().includes(q));
        }
        if (!filtered.length) {
            box.innerHTML = `<span class="inv-empty">Bu bo'limda reklama yo'q</span>`;
            return;
        }
        box.innerHTML = filtered.map((tr) => `
            <div class="admin-tlist-row">
                <span class="atl-info" data-tm-id="${tr.id}" style="cursor:pointer;">${tr.banner_image ? `<img src="${tr.banner_image}" alt="" style="width:36px;height:36px;border-radius:6px;object-fit:cover;vertical-align:middle;margin-right:8px;">` : ""}${escapeHtml(tr.title)}<span class="atl-meta">👆 ${tr.contact_clicks || 0} bosilgan</span></span>
                <button data-tm-dup="${tr.id}" title="Nusxalash">📋</button>
            </div>
        `).join("");
        box.querySelectorAll("[data-tm-id]").forEach((el) => {
            el.addEventListener("click", () => tmSelectTournament(parseInt(el.dataset.tmId, 10)));
        });
        box.querySelectorAll("[data-tm-dup]").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                tmDuplicateTournament(parseInt(btn.dataset.tmDup, 10));
            });
        });
    }

    function tmDuplicateTournament(id) {
        const tr = tmTournamentsCache.find((x) => x.id === id);
        if (!tr) return;
        tmSelectTournament(id);
        tmSelectedId = null;
        document.getElementById("tm-t-form-title").textContent = t("admin_tm_copy_form_title");
        document.getElementById("tm-t-title").value = tf("admin_copy_suffix", { title: tr.title || "" });
        document.getElementById("tm-t-delete-btn").style.display = "none";
        toast(t("admin_tm_copy_ready_toast"), "success");
    }

    async function loadTMTournaments() {
        try {
            const res = await api("/treck-webapp/api/admin_tournaments_list");
            tmTournamentsCache = res.tournaments || [];
            renderTMTournamentList();
            const byStatus = (s) => tmTournamentsCache.filter((tr) => tr.status === s).length;
            document.getElementById("tm-stat-total").textContent = tmTournamentsCache.length;
            document.getElementById("tm-stat-active").textContent = byStatus("active");
            document.getElementById("tm-stat-upcoming").textContent = byStatus("upcoming");
            document.getElementById("tm-stat-finished").textContent = byStatus("finished");
        } catch (e) {
            toast(t("toast_generic_error"), "error");
        }
        const badge = document.getElementById("tm-lang-badge");
        if (badge && tmManagerLang) {
            const flagMap = { uz: "🇺🇿", ru: "🇷🇺", en: "🇺🇸", ar: "🇸🇦", id: "🇮🇩", kk: "🇰🇿", tr: "🇹🇷", ko: "🇰🇷" };
            badge.textContent = `${flagMap[tmManagerLang] || "🌐"} Til: ${tmManagerLang.toUpperCase()}`;
        }
    }

    function resetTMTournamentForm() {
        tmSelectedId = null;
        document.getElementById("tm-t-form-title").textContent = "➕ Yangi reklama";
        document.getElementById("tm-t-title").value = "";
        document.getElementById("tm-t-banner").value = "";
        document.getElementById("tm-t-event-date").value = "";
        document.getElementById("tm-t-contact-username").value = "";
        document.getElementById("tm-t-contact-btn-text").value = "";
        document.getElementById("tm-t-banner-image").value = "";
        document.getElementById("tm-t-banner-preview").style.display = "none";
        document.getElementById("tm-t-status").value = "upcoming";
        document.getElementById("tm-t-winner-row").style.display = "none";
        document.getElementById("tm-t-winner-name").value = "";
        document.getElementById("tm-t-winner-team").value = "";
        document.getElementById("tm-t-winner-uid").value = "";
        document.getElementById("tm-t-delete-btn").style.display = "none";
        tmExtraImagesCache = [];
        document.getElementById("tm-t-banner-images").value = "";
        renderTMExtraImages();
    }

    function tmSelectTournament(id) {
        const tr = tmTournamentsCache.find((x) => x.id === id);
        if (!tr) return;
        tmSelectedId = id;
        document.getElementById("tm-t-form-title").textContent = "✏️ Tahrirlash";
        document.getElementById("tm-t-title").value = tr.title || "";
        document.getElementById("tm-t-banner").value = tr.banner_text || "";
        document.getElementById("tm-t-event-date").value = tr.event_date || "";
        document.getElementById("tm-t-contact-username").value = tr.contact_username || "";
        document.getElementById("tm-t-contact-btn-text").value = tr.contact_button_text || "";
        document.getElementById("tm-t-banner-image").value = tr.banner_image || "";
        const preview = document.getElementById("tm-t-banner-preview");
        if (tr.banner_image) { preview.src = tr.banner_image; preview.style.display = ""; } else { preview.style.display = "none"; }
        document.getElementById("tm-t-status").value = tr.status || "upcoming";
        document.getElementById("tm-t-winner-row").style.display = tr.status === "finished" ? "" : "none";
        document.getElementById("tm-t-winner-name").value = tr.winner_name || "";
        document.getElementById("tm-t-winner-team").value = tr.winner_team || "";
        document.getElementById("tm-t-winner-uid").value = tr.winner_user_id || "";
        document.getElementById("tm-t-delete-btn").style.display = "";
        tmExtraImagesCache = Array.isArray(tr.banner_images) ? tr.banner_images.slice() : [];
        document.getElementById("tm-t-banner-images").value = JSON.stringify(tmExtraImagesCache);
        renderTMExtraImages();
    }

    function setupTMTournamentForm() {
        document.querySelectorAll('#tm-status-tabs .seg').forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll('#tm-status-tabs .seg').forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                tmCurrentTab = btn.dataset.tmTab;
                renderTMTournamentList();
            });
        });

        document.getElementById("tm-t-status").addEventListener("change", (e) => {
            document.getElementById("tm-t-winner-row").style.display = e.target.value === "finished" ? "" : "none";
        });

        document.getElementById("tm-t-search").addEventListener("input", (e) => {
            tmSearchQuery = e.target.value.trim();
            renderTMTournamentList();
        });

        document.getElementById("tm-t-new-btn").addEventListener("click", resetTMTournamentForm);

        document.getElementById("tm-t-save-btn").addEventListener("click", async () => {
            const payload = {
                entity: "tournament",
                title: document.getElementById("tm-t-title").value.trim(),
                banner_text: document.getElementById("tm-t-banner").value,
                event_date: document.getElementById("tm-t-event-date").value.trim(),
                contact_username: document.getElementById("tm-t-contact-username").value.trim().replace(/^@/, ""),
                contact_button_text: document.getElementById("tm-t-contact-btn-text").value.trim(),
                banner_image: document.getElementById("tm-t-banner-image").value.trim(),
                banner_images: JSON.stringify(tmExtraImagesCache),
                status: document.getElementById("tm-t-status").value,
                winner_name: document.getElementById("tm-t-winner-name").value.trim(),
                winner_team: document.getElementById("tm-t-winner-team").value.trim(),
                winner_user_id: document.getElementById("tm-t-winner-uid").value.trim(),
            };
            if (!payload.title) return;
            if (tmSelectedId) payload.id = tmSelectedId;
            try {
                await api("/treck-webapp/api/admin_tournament_save", payload);
                toast(t("admin_action_success"), "success");
                resetTMTournamentForm();
                loadTMTournaments();
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("tm-t-preview-btn").addEventListener("click", () => {
            goTo("tournament");
        });

        document.getElementById("tm-t-delete-btn").addEventListener("click", async () => {
            if (!tmSelectedId) return;
            if (!(await tgConfirm(t("admin_tm_delete_confirm")))) return;
            try {
                await api("/treck-webapp/api/admin_tournament_delete", { entity: "tournament", id: tmSelectedId });
                toast(t("admin_action_success"), "success");
                resetTMTournamentForm();
                loadTMTournaments();
            } catch (e) {
                toast(t("toast_generic_error"), "error");
            }
        });

        document.getElementById("tm-t-upload-btn").addEventListener("click", () => {
            document.getElementById("tm-t-upload-input").click();
        });
        document.getElementById("tm-t-upload-input").addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const btn = document.getElementById("tm-t-upload-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const fd = new FormData();
                fd.append("initData", initData);
                fd.append("file", file);
                const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                const data = await res.json();
                if (!data.ok) throw new Error(data.error || "upload_failed");
                document.getElementById("tm-t-banner-image").value = data.url;
                const preview = document.getElementById("tm-t-banner-preview");
                preview.src = data.url;
                preview.style.display = "";
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });

        document.getElementById("tm-t-upload-extra-btn").addEventListener("click", () => {
            document.getElementById("tm-t-upload-extra-input").click();
        });
        document.getElementById("tm-t-upload-extra-input").addEventListener("change", async (e) => {
            const files = Array.from(e.target.files || []);
            if (!files.length) return;
            const btn = document.getElementById("tm-t-upload-extra-btn");
            const oldText = btn.textContent;
            btn.textContent = "...";
            btn.disabled = true;
            try {
                const urls = tmExtraImagesCache.slice();
                for (const file of files) {
                    const fd = new FormData();
                    fd.append("initData", initData);
                    fd.append("file", file);
                    const res = await fetch("/treck-webapp/api/admin_upload_banner", { method: "POST", body: fd });
                    const data = await res.json();
                    if (data.ok) urls.push(data.url);
                }
                tmExtraImagesCache = urls;
                document.getElementById("tm-t-banner-images").value = JSON.stringify(tmExtraImagesCache);
                renderTMExtraImages();
                toast(t("admin_action_success"), "success");
            } catch (err) {
                toast(t("toast_generic_error"), "error");
            } finally {
                btn.textContent = oldText;
                btn.disabled = false;
                e.target.value = "";
            }
        });
    }

    /* ---------------- boot ---------------- */
    const LANGUAGES = [
        { code: "uz", label: "🇺🇿 O'zbekcha" },
        { code: "ru", label: "🇷🇺 Русский" },
        { code: "en", label: "🇺🇸 English" },
        { code: "ar", label: "🇸🇦 العربية" },
        { code: "fa", label: "🇮🇷 فارسی" },
        { code: "id", label: "🇮🇩 Indonesia" },
        { code: "kk", label: "🇰🇿 Қазақша" },
        { code: "tr", label: "🇹🇷 Türkçe" },
        { code: "ko", label: "🇰🇷 한국어" },
        { code: "uk", label: "🇺🇦 Українська" },
        { code: "be", label: "🇧🇾 Беларуская" },
        { code: "de", label: "🇩🇪 Deutsch" },
        { code: "fr", label: "🇫🇷 Le Français" },
        { code: "it", label: "🇮🇹 Italiano" },
        { code: "es", label: "🇪🇸 Español" },
        { code: "pl", label: "🇵🇱 Polski" },
        { code: "cs", label: "🇨🇿 Čeština" },
        { code: "kaa", label: "🆕 Qaraqalpaq" },
        { code: "az", label: "🇦🇿 Azərbaycan" },
    ];

    function setupLangSwitcher() {
        const btn = document.getElementById("lang-switcher-btn");
        const btn2 = document.getElementById("support-chat-lang-btn");
        const menu = document.getElementById("lang-switcher-menu");
        document.body.appendChild(menu);

        function renderMenu(currentLang) {
            // fa/ar: matn yo'nalishi CSS'da html[lang] bo'yicha to'g'rilanadi
            if (currentLang) document.documentElement.lang = currentLang;
            const flag = (LANGUAGES.find((l) => l.code === currentLang) || LANGUAGES[0]).label.split(" ")[0];
            if (btn2) btn2.textContent = flag;
            menu.innerHTML = "";
            LANGUAGES.forEach((l) => {
                const opt = document.createElement("button");
                opt.className = "lang-option" + (l.code === currentLang ? " active" : "");
                opt.textContent = l.label;
                opt.addEventListener("click", async () => {
                    menu.classList.remove("open");
                    if (l.code === currentLang) return;
                    try {
                        const res = await api("/treck-webapp/api/set_lang", { lang: l.code });
                        applyI18n(res.ui);
                        renderMenu(res.lang);
                        const data = await api("/treck-webapp/api/profile");
                        profileCache = data;
                        applyI18n(data.ui);
                        safe(() => renderCurrencyPacks(), "renderCurrencyPacks");
                        safe(() => renderUser(data), "renderUser");
                        safe(() => renderGlobalStats(data), "renderGlobalStats");
                        safe(() => renderSubs(data), "renderSubs");
                        safe(() => renderStats(data), "renderStats");
                        safe(() => renderPara(data), "renderPara");
                        safe(() => renderProtections(data), "renderProtections");
                        safe(() => renderActiveRoleToggles(data), "renderActiveRoleToggles");
                        safe(() => renderRoles(data), "renderRoles");
                        safe(() => renderInventory(data), "renderInventory");
                        safe(() => renderShop(data), "renderShop");
                        // NFT Market ichidagi JS bilan chizilgan kartalar ham yangi tilda qayta chizilsin.
                        if (nftMarketLoaded) safe(() => { nmCloseSheet(); nmShowTab(NM.tab || "gifts"); }, "nftMarket");
                        tournamentLoaded = true;
                        safe(() => loadTournament(), "loadTournament");
                        toast(t("toast_action_done"), "success");
                    } catch (e) {
                        console.error("lang switch failed:", e);
                        toast(t("toast_generic_error"), "error");
                    }
                });
                menu.appendChild(opt);
            });
        }
        renderMenu(profileCache && profileCache.lang ? profileCache.lang : "uz");

        const toggleMenu = (triggerBtn) => {
            const isOpen = menu.classList.contains("open");
            if (isOpen) {
                menu.classList.remove("open");
                return;
            }
            const rect = triggerBtn.getBoundingClientRect();
            menu.style.top = (rect.bottom + 8) + "px";
            menu.style.left = "auto";
            menu.style.right = (window.innerWidth - rect.right) + "px";
            menu.classList.add("open");
            // Tugma ekranning chap tomonida bo'lsa menyu chapga chiqib ketmasin — ekran ichida qoldiramiz.
            const w = menu.offsetWidth, h = menu.offsetHeight, gap = 8;
            if (rect.right - w < gap) {
                menu.style.right = "auto";
                menu.style.left = Math.max(gap, Math.min(rect.left, window.innerWidth - w - gap)) + "px";
            }
            if (rect.bottom + 8 + h > window.innerHeight - gap) {
                menu.style.top = Math.max(gap, window.innerHeight - h - gap) + "px";
            }
        };
        [btn, btn2].forEach((b) => {
            if (!b) return;
            b.addEventListener("click", (e) => {
                e.stopPropagation();
                toggleMenu(b);
            });
        });
        document.addEventListener("click", (e) => {
            if (!menu.contains(e.target) && e.target !== btn && e.target !== btn2) menu.classList.remove("open");
        });

        return { renderMenu };
    }

    function applyI18n(ui) {
        if (!ui) return;
        UI = ui;
        document.querySelectorAll("[data-i18n]").forEach((el) => {
            const key = el.getAttribute("data-i18n");
            if (ui[key]) el.textContent = ui[key];
        });
        document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
            const key = el.getAttribute("data-i18n-placeholder");
            if (ui[key]) el.placeholder = ui[key];
        });
        document.querySelectorAll("[data-i18n-title]").forEach((el) => {
            const key = el.getAttribute("data-i18n-title");
            if (ui[key]) el.title = ui[key];
        });
        document.querySelectorAll("[data-i18n-days]").forEach((el) => {
            const days = el.getAttribute("data-i18n-days");
            el.textContent = days + " " + t("label_days_short");
        });
        document.title = "TRECK MAFIYA — " + ({uz:"Shaxsiy kabinet",ru:"Личный кабинет",en:"Dashboard"}[document.documentElement.lang] || "Mini App");
    }

    function safe(fn, label) {
        try {
            return fn();
        } catch (e) {
            console.error("safe() caught in " + label + ":", e);
            return undefined;
        }
    }

    async function boot() {
        safe(setupNav, "setupNav");
        safe(setupOurBots, "setupOurBots");
        safe(setupStatsCard, "setupStatsCard");
        safe(setupLeaderboardTabs, "setupLeaderboardTabs");
        safe(setupTransferForm, "setupTransferForm");
        safe(setupGiftVip, "setupGiftVip");
        safe(setupParaTransfer, "setupParaTransfer");
        safe(setupParaTop, "setupParaTop");
        safe(setupThemeSwitcher, "setupThemeSwitcher");
        safe(setupSupportChat, "setupSupportChat");
        // Global chat Yordam bo'limi ichidagi tab — HAMMA foydalanuvchi uchun.
        safe(initSupportTabs, "initSupportTabs");
        safe(setupTMTournamentForm, "setupTMTournamentForm");
        safe(setupAdminPanel, "setupAdminPanel");
        safe(() => document.getElementById("tournament-view-lang").addEventListener("change", () => safe(() => loadTournament(), "loadTournament")), "tournament-view-lang");
        safe(() => document.getElementById("tournament-hero").addEventListener("click", (e) => {
            if (e.target.closest(".tournament-join-btn") || e.target.closest(".tournament-mute-btn")) return;
            document.getElementById("tournament-hero-text").classList.toggle("expanded");
        }), "tournament-hero-text-toggle");
        safe(() => document.getElementById("daily-claim-btn").addEventListener("click", claimDaily), "daily-claim-btn");
        const langSwitcher = safe(setupLangSwitcher, "setupLangSwitcher");
        try {
            const data = await api("/treck-webapp/api/profile");
            profileCache = data;
            safe(() => applyI18n(data.ui), "applyI18n");
            safe(() => langSwitcher && langSwitcher.renderMenu(data.lang), "langSwitcher.renderMenu");
            safe(renderCurrencyPacks, "renderCurrencyPacks");
            safe(() => renderUser(data), "renderUser");
            safe(dismissLoadingDiagBox, "dismissLoadingDiagBox");
            safe(() => renderGlobalStats(data), "renderGlobalStats");
            safe(() => { loadTournament(); tournamentLoaded = true; }, "loadTournament");
            safe(() => renderSubs(data), "renderSubs");
            safe(() => renderStats(data), "renderStats");
            safe(() => renderPara(data), "renderPara");
            safe(() => renderProtections(data), "renderProtections");
            safe(() => renderActiveRoleToggles(data), "renderActiveRoleToggles");
            safe(() => renderRoles(data), "renderRoles");
            safe(() => renderInventory(data), "renderInventory");
            safe(() => renderShop(data), "renderShop");
            safe(pvpOpenFromLink, "pvpOpenFromLink");
            safe(gotoFromLink, "gotoFromLink");
            safe(() => setTimeout(maybeShowMenuHint, 1200), "menuHint");
        } catch (e) {
            document.getElementById("user-name").textContent = t("label_error");
            document.getElementById("user-username").textContent = t("webapp_no_user");
            toast(t("toast_error_prefix") + e.message, "error");
        }
    }

    /* ═══════════════════════════════════════════════════════════════════
       SHERIK O'YINLARI (PvP) — shaxmat, shashka, To'rt qator, X-O
       Barcha qoida va pul SERVERDA (utils/pvp_engine.py). Bu yerda faqat
       ko'rsatish: o'yinchi server bergan qonuniy yurishlardan birini tanlaydi.
       ═══════════════════════════════════════════════════════════════════ */
    const PVP_ART = {
        chess: '<span class="pvp-art pvp-art-chess"><b>♞</b></span>',
        checkers: '<span class="pvp-art pvp-art-checkers"><i></i><i></i></span>',
        connect4: '<span class="pvp-art pvp-art-c4"><i></i><i></i><i></i><i></i></span>',
        ttt: '<span class="pvp-art pvp-art-ttt"><b>✕</b><b>○</b></span>',
    };
    const PVP_NAMES = { chess: "Shaxmat", checkers: "Shashka", connect4: "To'rt qator", ttt: "X-O" };
    const PVP_TC = { chess: [300, 0], checkers: [180, 0], connect4: [60, 0], ttt: [60, 0] }; // har yurishga, soniya
    const PVP_CHIPS = { dollar: [100, 500, 1000, 5000], diamond: [100, 500, 1000, 5000] };
    const PVP_GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
    const PVP_VS = "︎"; // iOS'da ♟ emoji bo'lib ketmasin — matn ko'rinishi
    const PVP_FILES = "abcdefgh";
    const PVP_RANK = { waiting: 0, active: 1, finished: 2, cancelled: 2, expired: 2 };
    const PVP_REASON = {
        checkmate: "pvp_r_checkmate", resign: "pvp_r_resign", timeout: "pvp_r_timeout",
        no_moves: "pvp_r_no_moves", four: "pvp_r_four", three: "pvp_r_three",
        stalemate: "pvp_r_stalemate", aborted: "pvp_r_aborted", abandoned: "pvp_r_abandoned",
    };

    let pvpGame = "chess", pvpCode = null, pvpView = null;
    let pvpPoll = null, pvpTick = null, pvpFetchedAt = 0;
    let pvpSel = null, pvpBusy = false, pvpDropSeen = null;

    const pvpTr = (k) => (UI && UI[k]) || null;
    const pvpName = (g) => t("pvp_game_" + g + "_short", PVP_NAMES[g] || g);
    const pvpMoney = (n, cur) => gamesFmt(n) + " 🎟";
    const pvpEsc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const pvpErrText = (code) => pvpTr("pvp_err_" + code) || pvpTr("games_err_" + code)
        || t("pvp_err_generic", "Xatolik, qayta urinib ko'ring");
    const pvpTcText = (tc) => t("pvp_move_limit", "har yurishga {time}")
        .replace("{time}", tc[0] >= 60 ? tc[0] / 60 + " daq" : tc[0] + " s");

    function pvpInit() {
        document.getElementById("pvp-create-btn").addEventListener("click", pvpCreate);
        document.getElementById("pvp-amount").addEventListener("input", () => { pvpMarkChip(); pvpPotPreview(); });
        document.getElementById("pvp-share-btn").addEventListener("click", pvpShare);
        document.getElementById("pvp-copy-btn").addEventListener("click", pvpCopy);
        document.getElementById("pvp-cancel-btn").addEventListener("click", pvpCancel);
        document.getElementById("pvp-join-btn").addEventListener("click", pvpJoin);
        document.getElementById("pvp-resign-btn").addEventListener("click", pvpResign);
        document.getElementById("pvp-board").addEventListener("click", pvpBoardClick);
        document.getElementById("pvp-overlay").addEventListener("click", (e) => {
            // Fonga bossa natija kartasi yopiladi — yakuniy pozitsiyani ko'rish uchun.
            if (e.target.id === "pvp-overlay") e.target.style.display = "none";
        });
    }

    /* ---------- Taklif yaratish ---------- */
    function renderPvpCreate() {
        const g = pvpGame;
        document.getElementById("pvp-hero").className = "pvp-hero gc-" + g;
        document.getElementById("pvp-hero-art").innerHTML = PVP_ART[g] || "";
        document.getElementById("pvp-hero-name").textContent = pvpName(g);
        document.getElementById("pvp-hero-meta").textContent = "⏱ " + pvpTcText(PVP_TC[g]) + " · 1v1";
        const chips = document.getElementById("pvp-chips");
        chips.innerHTML = (PVP_CHIPS[gamesCurrency] || []).map((v) =>
            `<button type="button" class="pvp-chip" data-v="${v}">${gamesFmt(v)}</button>`).join("");
        chips.querySelectorAll(".pvp-chip").forEach((b) => b.addEventListener("click", () => {
            document.getElementById("pvp-amount").value = b.dataset.v;
            pvpMarkChip(); pvpPotPreview();
            sfx("click"); haptic("light");
        }));
        pvpMarkChip(); pvpPotPreview();
    }

    function pvpMarkChip() {
        const val = document.getElementById("pvp-amount").value;
        document.querySelectorAll("#pvp-chips .pvp-chip").forEach((b) => b.classList.toggle("sel", b.dataset.v === val));
    }

    function pvpPotPreview() {
        const amount = parseInt(document.getElementById("pvp-amount").value, 10) || 0;
        document.getElementById("pvp-pot-preview").textContent = amount > 0 ? pvpMoney(amount * 2, gamesCurrency) : "—";
    }

    function pvpHint(id, text) {
        const el = document.getElementById(id);
        el.textContent = text || "";
        el.classList.toggle("pvp-err", !!text);
    }

    async function pvpCreate() {
        if (pvpBusy) return;
        const input = document.getElementById("pvp-amount");
        const amount = parseInt(input.value, 10) || 0;
        pvpHint("pvp-hint", "");
        if (amount <= 0) { pvpHint("pvp-hint", pvpErrText("bad_amount")); haptic("light"); input.focus(); return; }
        const btn = document.getElementById("pvp-create-btn");
        pvpBusy = true; btn.disabled = true;
        try {
            const v = await api("/treck-webapp/api/pvp_create", { game: pvpGame, currency: gamesCurrency, amount });
            sfx("bet"); haptic("medium");
            input.value = ""; pvpMarkChip(); pvpPotPreview();
            loadGamesState();
            pvpOpenMatch(v.code, v);
        } catch (e) {
            pvpHint("pvp-hint", pvpErrText(e.message)); hapticResult("error");
        } finally {
            pvpBusy = false; btn.disabled = false;
        }
    }

    async function pvpLoadMine() {
        const box = document.getElementById("pvp-my-list");
        try {
            const r = await api("/treck-webapp/api/pvp_mine", {});
            const rows = r.matches || [];
            if (!rows.length) {
                box.innerHTML = `<div class="pvp-empty">${pvpEsc(t("pvp_my_empty", "Hali o'yin yo'q — birinchi taklifni yarating"))}</div>`;
                return;
            }
            box.innerHTML = rows.map(pvpRowHtml).join("");
            box.querySelectorAll("[data-code]").forEach((el) => el.addEventListener("click", () => {
                sfx("click"); haptic("light"); pvpOpenMatch(el.dataset.code);
            }));
        } catch (e) { /* ro'yxat ikkinchi darajali — jim */ }
    }

    function pvpRowHtml(m) {
        const pill = (cls, key, fb) => `<span class="pvp-pill ${cls}">${pvpEsc(t(key, fb))}</span>`;
        let status;
        if (m.status === "waiting") status = pill("", "pvp_st_waiting", "Kutilmoqda");
        else if (m.status === "active") status = m.your_turn ? pill("turn", "pvp_st_turn", "Navbatingiz") : pill("", "pvp_st_active", "O'ynalmoqda");
        else if (m.status === "finished") status = m.draw ? pill("", "pvp_st_draw", "Durang")
            : (m.you_won ? pill("won", "pvp_st_won", "G'alaba") : pill("lost", "pvp_st_lost", "Mag'lubiyat"));
        else status = pill("", "pvp_st_closed", "Yopilgan");
        const sub = m.opponent ? "vs " + m.opponent : t("pvp_vs_waiting", "sherik kutilmoqda");
        return `<div class="pvp-row${m.status === "active" && m.your_turn ? " turn" : ""}" data-code="${pvpEsc(m.code)}">
            <div class="pvp-row-ico gc-${pvpEsc(m.game)}">${PVP_ART[m.game] || ""}</div>
            <div class="pvp-row-main"><b>${pvpEsc(pvpName(m.game))}</b><span>${pvpEsc(sub)}</span></div>
            <div class="pvp-row-side"><b>${pvpMoney(m.stake, m.currency)}</b>${status}</div>
        </div>`;
    }

    /* ---------- O'yin ekrani: holatni olish ---------- */
    function pvpOpenMatch(code, preloaded) {
        pvpCode = code; pvpView = null; pvpSel = null; pvpDropSeen = null;
        document.getElementById("pvp-overlay").style.display = "none";
        document.getElementById("pvp-promo").style.display = "none";
        document.getElementById("pvp-board").innerHTML = "";
        gamesOpen("pvpmatch");
        if (preloaded && preloaded.code) pvpApply(preloaded);
        pvpRefresh();
        pvpStartPolling();
    }

    async function pvpRefresh() {
        const code = pvpCode;
        if (!code) return;
        try {
            const v = await api("/treck-webapp/api/pvp_state", { code });
            if (code === pvpCode) pvpApply(v);
        } catch (e) {
            if (code === pvpCode && e.message === "not_found") {
                pvpStopPolling();
                document.getElementById("pvp-status").textContent = pvpErrText("not_found");
            }
        }
    }

    function pvpStartPolling() {
        pvpStopPolling();
        pvpPoll = setInterval(() => { if (!document.hidden) pvpRefresh(); }, 1500);
        pvpTick = setInterval(pvpRenderClocks, 250);
    }

    function pvpStopPolling() {
        if (pvpPoll) clearInterval(pvpPoll);
        if (pvpTick) clearInterval(pvpTick);
        pvpPoll = pvpTick = null;
    }

    function pvpApply(v) {
        if (!v || v.code !== pvpCode) return;
        const cur = pvpView;
        // Kechikib kelgan eski javob yangi holatni bosib ketmasin.
        if (cur && (v.version < cur.version || PVP_RANK[v.status] < PVP_RANK[cur.status])) return;
        const changed = !cur || v.version !== cur.version || v.status !== cur.status;
        pvpView = v; pvpFetchedAt = Date.now();
        if (changed) {
            if (cur && v.status === "active" && v.version > cur.version && v.your_turn) { sfx("flip"); haptic("light"); }
            if (cur && cur.status === "waiting" && v.status === "active") { sfx("bet"); hapticResult("success"); }
            if (cur && cur.status !== v.status && PVP_RANK[v.status] === 2) {
                const r = v.result || {};
                if (r.you_won) { sfx("win"); hapticResult("success"); }
                else if (v.status === "finished" && !r.draw && v.you_side != null) { sfx("lose"); hapticResult("error"); }
                loadGamesState();
            }
            if (!v.your_turn) pvpSel = null;
            pvpRender();
        }
        pvpRenderClocks();
    }

    /* ---------- O'yin ekrani: chizish ---------- */
    function pvpRender() {
        const v = pvpView;
        if (!v) return;
        document.getElementById("games-back-title").textContent = pvpName(v.game);
        document.getElementById("pvp-m-pot").textContent = pvpMoney(v.pot, v.currency);

        const bottomSide = v.you_side != null ? v.you_side : 0;
        pvpRenderPlayer("pvp-p-bottom", bottomSide, true);
        pvpRenderPlayer("pvp-p-top", 1 - bottomSide, false);
        pvpRenderBoard();

        const waiting = v.status === "waiting", active = v.status === "active";
        document.getElementById("pvp-invite").style.display = waiting && v.is_creator ? "" : "none";
        document.getElementById("pvp-join").style.display = waiting && v.can_join ? "" : "none";
        document.getElementById("pvp-actions").style.display = active && v.you_side != null ? "" : "none";
        if (waiting && v.is_creator) pvpRenderInvite();
        if (waiting && v.can_join) pvpRenderJoin();

        const st = document.getElementById("pvp-status");
        st.className = "pvp-status";
        if (active) {
            if (v.you_side == null) st.textContent = t("pvp_spectator", "Tomosha");
            else if (v.your_turn) { st.textContent = t("pvp_your_turn", "Sizning navbatingiz"); st.classList.add("mine"); }
            else st.textContent = t("pvp_their_turn", "Raqib o'ylayapti…");
        } else if (PVP_RANK[v.status] === 2) {
            const s = pvpResultSummary(v);
            st.textContent = s.ico + " " + s.title + (s.sub ? " · " + s.sub : "");
        } else st.textContent = "";

        pvpRenderMoves();
        pvpRenderOverlay();
    }

    function pvpSideLabel(g, side) {
        if (g === "chess" || g === "checkers") return side === 0 ? ["t-w", "", t("pvp_side_white", "Oq")] : ["t-b", "", t("pvp_side_black", "Qora")];
        if (g === "connect4") return side === 0 ? ["t-red", "", t("pvp_side_red", "Qizil")] : ["t-yellow", "", t("pvp_side_yellow", "Sariq")];
        return side === 0 ? ["t-x", "✕", ""] : ["t-o", "○", ""];
    }

    function pvpAvatar(p) {
        const initial = ((p && p.name) || "?").trim().charAt(0).toUpperCase() || "?";
        const img = p && p.user_id ? `<img src="/treck-webapp/avatar/${encodeURIComponent(p.user_id)}" alt="">` : "";
        return `<div class="pvp-ava">${pvpEsc(initial)}${img}</div>`;
    }

    function pvpBindAvatarFallback(root) {
        root.querySelectorAll(".pvp-ava img").forEach((img) => img.addEventListener("error", () => img.remove()));
    }

    function pvpRenderPlayer(elId, side, isBottom) {
        const v = pvpView, el = document.getElementById(elId);
        let p = v.players ? v.players[side] : null;
        let clockSide = side;
        if (v.status === "waiting") {
            // Hali tomonlar taqsimlanmagan: pastda — ko'rayotgan odam, tepada — qarshisi.
            clockSide = null;
            if (v.is_creator) p = isBottom ? v.creator : null;
            else p = isBottom ? { name: t("pvp_you", "Siz"), user_id: tgUser ? tgUser.id : null } : v.creator;
        }
        const onTurn = v.status === "active" && side === v.turn;
        el.className = "pvp-player" + (onTurn ? " on-turn" : "");
        if (!p) {
            el.innerHTML = `<div class="pvp-ava empty">?</div>
                <div class="pvp-pname"><b>${pvpEsc(t("pvp_waiting", "Sherik kutilmoqda"))}</b><span>…</span></div>
                <div class="pvp-clock" data-side="">--:--</div>`;
            return;
        }
        const isMe = v.you_side != null && side === v.you_side && v.status !== "waiting";
        const tok = clockSide != null ? pvpSideLabel(v.game, side) : null;
        el.innerHTML = `${pvpAvatar(p)}
            <div class="pvp-pname"><b>${pvpEsc(p.name)}${isMe ? " · " + pvpEsc(t("pvp_you", "Siz")) : ""}</b>
                <span>${tok ? `<i class="pvp-token ${tok[0]}">${tok[1]}</i>${pvpEsc(tok[2])}` : ""}</span></div>
            <div class="pvp-clock" data-side="${clockSide != null ? clockSide : ""}">--:--</div>`;
        pvpBindAvatarFallback(el);
    }

    function pvpFmtClock(ms) {
        const s = Math.max(0, Math.ceil(ms / 1000));
        return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
    }

    function pvpRenderClocks() {
        const v = pvpView;
        if (!v) return;
        const base = (v.time_control || [0])[0] * 1000;
        const lowAt = Math.min(30000, base * 0.25);
        document.querySelectorAll("#games-panel-pvpmatch .pvp-clock").forEach((el) => {
            const side = el.dataset.side;
            if (v.status === "waiting") { el.textContent = pvpFmtClock(base); el.classList.remove("low"); return; }
            if (side === "" || side == null) { el.textContent = "--:--"; return; }
            let ms = v.clocks ? v.clocks[+side] : 0;
            const ticking = v.status === "active" && +side === v.turn;
            if (ticking) ms -= Date.now() - pvpFetchedAt;
            el.textContent = pvpFmtClock(ms);
            el.classList.toggle("low", ticking && ms < lowAt);
        });
        if (v.status === "waiting" && v.is_creator) {
            const left = Math.max(0, (v.expires_in || 0) - Math.floor((Date.now() - pvpFetchedAt) / 1000));
            const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
            const time = (h ? h + ":" : "") + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
            document.getElementById("pvp-wait-text").textContent =
                t("pvp_expires", "Taklif yana {time} amal qiladi").replace("{time}", time);
        }
    }

    function pvpRenderBoard() {
        const v = pvpView, el = document.getElementById("pvp-board");
        if (!v) return;
        const g = v.game;
        const flip = v.you_side === 1 && (g === "chess" || g === "checkers");
        el.className = "pvp-board g-" + g + (v.board ? "" : " preview") + (v.status === "active" && v.your_turn ? " can" : "");
        if (g === "chess") el.innerHTML = pvpChessHtml(v, flip);
        else if (g === "checkers") el.innerHTML = pvpCheckersHtml(v, flip);
        else if (g === "connect4") el.innerHTML = pvpC4Html(v);
        else el.innerHTML = pvpTttHtml(v);
    }

    function pvpFenGrid(fen) {
        return (fen || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR").split("/").map((row) => {
            const out = [];
            for (const ch of row) {
                if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) out.push(null);
                else out.push(ch);
            }
            return out;
        });
    }

    function pvpChessHtml(v, flip) {
        const b = v.board || {}, grid = pvpFenGrid(b.fen);
        const last = b.last ? [b.last.slice(0, 2), b.last.slice(2, 4)] : [];
        const targets = new Set((pvpSel ? (v.legal || []).filter((m) => m.slice(0, 2) === pvpSel) : []).map((m) => m.slice(2, 4)));
        let html = "";
        for (let dr = 0; dr < 8; dr++) {
            for (let dc = 0; dc < 8; dc++) {
                const r = flip ? 7 - dr : dr, c = flip ? 7 - dc : dc;
                const sq = PVP_FILES[c] + (8 - r), pc = grid[r][c];
                const cls = ["pvp-sq", (r + c) % 2 === 0 ? "l" : "d"];
                if (last.includes(sq)) cls.push("last");
                if (sq === pvpSel) cls.push("sel");
                if (targets.has(sq)) cls.push("target", pc ? "cap" : "");
                if (b.check && pc && pc.toLowerCase() === "k" && (pc === "K") === (v.turn === 0)) cls.push("check");
                let inner = "";
                if (dc === 0) inner += `<span class="pvp-coord r">${8 - r}</span>`;
                if (dr === 7) inner += `<span class="pvp-coord f">${PVP_FILES[c]}</span>`;
                if (pc) inner += `<span class="pvp-pc ${pc === pc.toUpperCase() ? "w" : "b"}">${PVP_GLYPH[pc.toLowerCase()]}${PVP_VS}</span>`;
                html += `<div class="${cls.filter(Boolean).join(" ")}" data-sq="${sq}">${inner}</div>`;
            }
        }
        return html;
    }

    function pvpChessClick(sq) {
        const legal = pvpView.legal || [];
        if (pvpSel) {
            const moves = legal.filter((m) => m.slice(0, 2) === pvpSel && m.slice(2, 4) === sq);
            if (moves.length === 1) return pvpSend(moves[0]);
            if (moves.length > 1) return pvpShowPromo(moves);
        }
        pvpSel = sq !== pvpSel && legal.some((m) => m.slice(0, 2) === sq) ? sq : null;
        if (pvpSel) { sfx("click"); haptic("light"); }
        pvpRenderBoard();
    }

    function pvpShowPromo(moves) {
        const box = document.getElementById("pvp-promo");
        const color = pvpView.you_side === 1 ? "b" : "w";
        box.innerHTML = `<div class="pvp-promo-title">${pvpEsc(t("pvp_promo_title", "Qaysi donaga aylantirasiz?"))}</div>
            <div class="pvp-promo-row">${["q", "r", "b", "n"].map((p) =>
                `<button type="button" data-m="${pvpEsc(moves[0].slice(0, 4) + p)}"><span class="pvp-pc ${color}">${PVP_GLYPH[p]}${PVP_VS}</span></button>`).join("")}</div>`;
        box.style.display = "";
        box.querySelectorAll("[data-m]").forEach((btn) => btn.addEventListener("click", (e) => {
            e.stopPropagation(); box.style.display = "none"; pvpSend(btn.dataset.m);
        }));
        box.onclick = (e) => { if (e.target === box) { box.style.display = "none"; pvpSel = null; pvpRenderBoard(); } };
    }

    function pvpCheckersInitial() {
        let s = "";
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) s += (r + c) % 2 === 1 ? (r < 3 ? "b" : r > 4 ? "w" : ".") : ".";
        return s;
    }

    function pvpCheckersHtml(v, flip) {
        const b = v.board || {}, cells = b.board || pvpCheckersInitial();
        const legal = v.your_turn ? (v.legal || []) : [];
        const last = new Set(b.last || []);
        const next = new Set(), movable = new Set();
        if (pvpSel) legal.filter((p) => p.length > pvpSel.length && pvpSel.every((s, k) => p[k] === s)).forEach((p) => next.add(p[pvpSel.length]));
        else legal.forEach((p) => movable.add(p[0]));
        const selSet = new Set(pvpSel || []);
        const tip = pvpSel ? pvpSel[pvpSel.length - 1] : null;
        let html = "";
        for (let dr = 0; dr < 8; dr++) {
            for (let dc = 0; dc < 8; dc++) {
                const r = flip ? 7 - dr : dr, c = flip ? 7 - dc : dc, i = r * 8 + c;
                const dark = (r + c) % 2 === 1;
                const cls = ["pvp-sq", dark ? "d" : "l"];
                if (last.has(i)) cls.push("last");
                if (selSet.has(i)) cls.push("sel");
                if (next.has(i)) cls.push("target");
                if (movable.has(i)) cls.push("movable");
                let pc = cells[i];
                // Ko'p urish tanlanayotganda dona yo'l bo'ylab "yurib" ko'rinsin.
                if (pvpSel && pvpSel.length > 1) { if (i === pvpSel[0]) pc = "."; if (i === tip) pc = cells[pvpSel[0]]; }
                const inner = pc && pc !== "."
                    ? `<span class="pvp-disc ${pc.toLowerCase()}${pc === pc.toUpperCase() ? " k" : ""}"></span>` : "";
                html += `<div class="${cls.join(" ")}"${dark ? ` data-i="${i}"` : ""}>${inner}</div>`;
            }
        }
        return html;
    }

    function pvpCheckersClick(i) {
        const legal = pvpView.legal || [];
        if (pvpSel) {
            if (pvpSel.length === 1 && pvpSel[0] === i) { pvpSel = null; return pvpRenderBoard(); }
            const cand = pvpSel.concat([i]);
            const match = legal.filter((p) => cand.every((s, k) => p[k] === s));
            if (match.length === 1) return pvpSend(match[0]);            // yagona yo'l — to'liq yuboramiz
            if (match.length) {
                if (match.some((p) => p.length === cand.length)) return pvpSend(cand);
                pvpSel = cand; sfx("click"); haptic("light");
                return pvpRenderBoard();
            }
        }
        pvpSel = legal.some((p) => p[0] === i) ? [i] : null;
        if (pvpSel) { sfx("click"); haptic("light"); }
        pvpRenderBoard();
    }

    function pvpWinCells(grid, cols, rows, n, last) {
        const out = new Set();
        if (last == null || !grid[last] || grid[last] === ".") return out;
        const mark = grid[last], r0 = Math.floor(last / cols), c0 = last % cols;
        [[0, 1], [1, 0], [1, 1], [1, -1]].forEach(([dr, dc]) => {
            const line = [last];
            [1, -1].forEach((s) => {
                let r = r0 + dr * s, c = c0 + dc * s;
                while (r >= 0 && r < rows && c >= 0 && c < cols && grid[r * cols + c] === mark) {
                    line.push(r * cols + c); r += dr * s; c += dc * s;
                }
            });
            if (line.length >= n) line.forEach((x) => out.add(x));
        });
        return out;
    }

    function pvpC4Html(v) {
        const b = v.board || {}, grid = b.grid || ".".repeat(42);
        const win = v.result && v.result.reason === "four" ? pvpWinCells(grid, 7, 6, 4, b.last) : new Set();
        const animate = b.last != null && pvpDropSeen !== v.version;
        pvpDropSeen = v.version;
        let html = "";
        for (let i = 0; i < 42; i++) {
            const ch = grid[i];
            const disc = ch !== "." ? `<i class="${ch}${animate && i === b.last ? " drop" : ""}"></i>` : "";
            html += `<div class="pvp-c4${win.has(i) ? " win" : ""}" data-col="${i % 7}">${disc}</div>`;
        }
        return html;
    }

    function pvpTttHtml(v) {
        const b = v.board || {}, grid = b.grid || ".........";
        const win = v.result && v.result.reason === "three" ? pvpWinCells(grid, 3, 3, 3, b.last) : new Set();
        let html = "";
        for (let i = 0; i < 9; i++) {
            const ch = grid[i];
            const cls = ["pvp-t"];
            if (ch !== ".") cls.push(ch);
            if (win.has(i)) cls.push("win");
            if (i === b.last) cls.push("pop");
            html += `<div class="${cls.join(" ")}" data-t="${i}">${ch === "x" ? "<span>✕</span>" : ch === "o" ? "<span>○</span>" : ""}</div>`;
        }
        return html;
    }

    function pvpBoardClick(e) {
        const v = pvpView;
        if (!v || v.status !== "active" || pvpBusy) return;
        const cell = e.target.closest("[data-sq],[data-i],[data-col],[data-t]");
        if (!cell) return;
        if (!v.your_turn) { haptic("light"); return; }
        if (cell.dataset.sq) pvpChessClick(cell.dataset.sq);
        else if (cell.dataset.i != null) pvpCheckersClick(+cell.dataset.i);
        else if (cell.dataset.col != null) { const col = +cell.dataset.col; if ((v.legal || []).includes(col)) pvpSend(col); }
        else if (cell.dataset.t != null) { const i = +cell.dataset.t; if ((v.legal || []).includes(i)) pvpSend(i); }
    }

    async function pvpSend(move) {
        if (pvpBusy || !pvpCode) return;
        pvpBusy = true; pvpSel = null;
        document.getElementById("pvp-promo").style.display = "none";
        try {
            const v = await api("/treck-webapp/api/pvp_move", { code: pvpCode, move });
            sfx("click"); haptic("medium");
            pvpApply(v);
        } catch (e) {
            if (e.message !== "conflict") toast(pvpErrText(e.message), "error");
            await pvpRefresh();
        } finally {
            pvpBusy = false;
            pvpRenderBoard();
        }
    }

    function pvpRenderMoves() {
        const el = document.getElementById("pvp-moves"), v = pvpView;
        const san = v.game === "chess" && v.board ? (v.board.san || []) : [];
        if (!san.length) { el.innerHTML = ""; return; }
        const start = v.board.ply - san.length;
        el.innerHTML = san.map((m, k) => {
            const p = start + k, num = Math.floor(p / 2) + 1;
            if (p % 2 === 0) return `<span><i>${num}.</i>${pvpEsc(m)}</span>`;
            return k === 0 ? `<span><i>${num}…</i>${pvpEsc(m)}</span>` : `<span>${pvpEsc(m)}</span>`;
        }).join("");
    }

    /* ---------- Taklif / qo'shilish / taslim ---------- */
    function pvpRenderInvite() {
        const v = pvpView;
        document.getElementById("pvp-link").textContent = v.invite_link || ("pvp_" + v.code);
    }

    // Eski matnli havola bilan ulashish — shareMessage ishlamasa zaxira.
    function pvpShareLegacy() {
        const v = pvpView;
        if (!v || !v.invite_link) { pvpCopy(); return; }
        const text = t("pvp_share_text", "⚔️ {game}: men bilan o'ynaysizmi? Tikish {amount} — g'olib hammasini oladi!")
            .replace("{game}", pvpName(v.game)).replace("{amount}", pvpMoney(v.stake, v.currency));
        const url = "https://t.me/share/url?url=" + encodeURIComponent(v.invite_link) + "&text=" + encodeURIComponent(text);
        try { if (tg && tg.openTelegramLink) { tg.openTelegramLink(url); return; } } catch (e) {}
        window.open(url, "_blank");
    }

    // Chiroyli karta bilan ulashish: server 'prepared inline message' tayyorlaydi,
    // Telegram chat tanlash oynasini ochadi va bot nomidan karta + tugma yuboradi.
    async function pvpShare() {
        const v = pvpView;
        if (!v || pvpBusy) return;
        haptic("light");
        // shareMessage Bot API 8.0+ da bor; bo'lmasa eski usulga qaytamiz.
        let canShare = false;
        try { canShare = tg && typeof tg.shareMessage === "function" && tg.isVersionAtLeast && tg.isVersionAtLeast("8.0"); } catch (e) {}
        if (!canShare) return pvpShareLegacy();
        const btn = document.getElementById("pvp-share-btn");
        pvpBusy = true; if (btn) btn.disabled = true;
        try {
            const res = await api("/treck-webapp/api/pvp_share_prepare", { code: v.code });
            tg.shareMessage(res.prepared_id, (ok) => {
                if (ok) hapticResult("success");
            });
        } catch (e) {
            // Server kartani tayyorlay olmasa — matnli havolaga qaytamiz.
            pvpShareLegacy();
        } finally {
            pvpBusy = false; if (btn) btn.disabled = false;
        }
    }

    async function pvpCopy() {
        const v = pvpView;
        if (!v) return;
        const text = v.invite_link || v.code;
        try {
            await navigator.clipboard.writeText(text);
        } catch (e) {
            const ta = document.createElement("textarea");
            ta.value = text; document.body.appendChild(ta); ta.select();
            try { document.execCommand("copy"); } catch (e2) {}
            ta.remove();
        }
        toast(t("pvp_copied", "Havola nusxalandi"), "success");
        hapticResult("success");
    }

    async function pvpAction(path, onDone) {
        if (pvpBusy || !pvpCode) return;
        pvpBusy = true;
        try {
            const v = await api(path, { code: pvpCode });
            pvpApply(v);
            if (onDone) onDone();
        } catch (e) {
            toast(pvpErrText(e.message), "error");
            pvpRefresh();
        } finally {
            pvpBusy = false;
        }
    }

    function pvpCancel() {
        pvpAction("/treck-webapp/api/pvp_cancel", () => { loadGamesState(); hapticResult("success"); });
    }

    function pvpRenderJoin() {
        const v = pvpView, c = v.creator || {};
        const box = document.getElementById("pvp-join-vs");
        box.innerHTML = `${pvpAvatar(c)}<b>${pvpEsc(c.name)}</b>
            <span>${pvpEsc(t("pvp_join_invites", "sizni o'yinga chaqirdi"))} · ${pvpEsc(pvpName(v.game))} · ⏱ ${pvpTcText(v.time_control)}</span>`;
        pvpBindAvatarFallback(box);
        document.getElementById("pvp-join-stake").textContent = pvpMoney(v.stake, v.currency);
        document.getElementById("pvp-join-pot").textContent = pvpMoney(v.pot, v.currency);
    }

    async function pvpJoin() {
        if (pvpBusy || !pvpCode) return;
        const btn = document.getElementById("pvp-join-btn");
        pvpHint("pvp-join-hint", "");
        pvpBusy = true; btn.disabled = true;
        try {
            const v = await api("/treck-webapp/api/pvp_join", { code: pvpCode });
            pvpApply(v);
            loadGamesState();
        } catch (e) {
            pvpHint("pvp-join-hint", pvpErrText(e.message)); hapticResult("error");
            pvpRefresh();
        } finally {
            pvpBusy = false; btn.disabled = false;
        }
    }

    function pvpResign() {
        const text = t("pvp_resign_confirm", "Rostdan taslim bo'lasizmi? Bank raqibga o'tadi.");
        const go = () => pvpAction("/treck-webapp/api/pvp_resign");
        try { if (tg && tg.showConfirm) { tg.showConfirm(text, (ok) => { if (ok) go(); }); return; } } catch (e) {}
        if (window.confirm(text)) go();
    }

    /* ---------- Natija ---------- */
    function pvpReasonText(r) {
        if (!r) return "";
        return PVP_REASON[r] ? t(PVP_REASON[r], r) : t("pvp_r_draw", "Hech kim yutmadi");
    }

    function pvpResultSummary(v) {
        const r = v.result || {};
        const refunded = t("pvp_refunded", "Tikish qaytarildi");
        if (v.status === "cancelled") return { ico: "↩️", title: t("pvp_cancelled", "Taklif bekor qilindi"), amount: refunded, cls: "zero" };
        if (v.status === "expired") return { ico: "⌛", title: t("pvp_expired", "Taklif muddati o'tdi"), amount: refunded, cls: "zero" };
        const sub = pvpReasonText(r.reason);
        if (r.draw) return { ico: "🤝", title: t("pvp_draw", "Durang"), sub, amount: v.you_side != null ? refunded : "", cls: "zero" };
        if (v.you_side == null) return { ico: "🏁", title: pvpName(v.game), sub, amount: "", cls: "zero" };
        if (r.you_won) return { ico: "🏆", title: t("pvp_won", "G'alaba!"), sub, amount: "+" + pvpMoney(r.payout, v.currency), cls: "plus" };
        return { ico: "😔", title: t("pvp_lost", "Mag'lubiyat"), sub, amount: "−" + pvpMoney(v.stake, v.currency), cls: "minus" };
    }

    function pvpRenderOverlay() {
        const v = pvpView, box = document.getElementById("pvp-overlay");
        if (!v || PVP_RANK[v.status] !== 2) { box.style.display = "none"; return; }
        const s = pvpResultSummary(v);
        box.innerHTML = `<div class="pvp-ov-ico">${s.ico}</div>
            <div class="pvp-ov-title">${pvpEsc(s.title)}</div>
            ${s.sub ? `<div class="pvp-ov-sub">${pvpEsc(s.sub)}</div>` : ""}
            ${s.amount ? `<div class="pvp-ov-amount ${s.cls}">${pvpEsc(s.amount)}</div>` : ""}
            <button class="games-cta" type="button" id="pvp-again-btn">${pvpEsc(t("pvp_new_game", "Yangi o'yin"))}</button>`;
        box.style.display = "";
        document.getElementById("pvp-again-btn").addEventListener("click", (e) => {
            e.stopPropagation(); sfx("click"); haptic("light"); gamesOpen("pvp-" + v.game);
        });
    }

    /* ---------- Taklif havolasi orqali ochilish ---------- */
    function pvpStartCode() {
        try {
            const q = new URLSearchParams(location.search).get("pvp");
            if (q) return q;
            const sp = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;
            return sp && sp.indexOf("pvp_") === 0 ? sp.slice(4) : null;
        } catch (e) { return null; }
    }

    function pvpOpenFromLink() {
        const code = pvpStartCode();
        if (!code) return;
        goTo("games");
        pvpOpenMatch(code);
    }

    // ?goto=<view> yoki start_param "goto_<view>" — to'g'ridan-to'g'ri bo'limga o'tish
    function gotoFromLink() {
        try {
            let v = new URLSearchParams(location.search).get("goto");
            if (!v) {
                const sp = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;
                if (sp && sp.indexOf("goto_") === 0) v = sp.slice(5);
            }
            const allowed = ["galaxy", "games", "para", "geroy", "shop", "leaderboard", "gchat", "global", "nft-market"];
            if (v === "nft-market") {
                const sub = new URLSearchParams(location.search).get("nm");
                if (["gifts", "resale", "auction", "premium", "mine"].indexOf(sub) >= 0) NM.pendingTab = sub;
            }
            if (v && allowed.indexOf(v) >= 0) goTo(v);
        } catch (e) {}
    }

    // "Mening param" ichidagi yuqori tab: Param <-> 💘 Taqdir
    function setupParaTop() {
        const tabs = document.querySelectorAll("#para-top-tabs [data-para-top]");
        if (!tabs.length) return;
        tabs.forEach((b) => b.addEventListener("click", () => {
            const which = b.dataset.paraTop;
            tabs.forEach((x) => x.classList.toggle("active", x === b));
            document.getElementById("para-top-mine").style.display = which === "mine" ? "" : "none";
            document.getElementById("para-top-taqdir").style.display = which === "taqdir" ? "" : "none";
            sfx("click"); haptic("light");
            if (which === "taqdir") loadParaMarket();
        }));
    }

    /* ═══════════════════════════════════════════════════════════════════
       💘 TAQDIR — gender-aware para bozori.
         Yigit: qizlar ro'yxatini ko'radi, mahr to'lab bog'lanadi.
         Qiz:   izlayotgan yigitlarni ko'radi, BEPUL taklif yuboradi.
       Barcha qoida/pul SERVERDA (utils/para_market.py). Bu yerda faqat UI.
       ═══════════════════════════════════════════════════════════════════ */
    let pmTab = "browse", pmState = null, pmBusy = false, pmInited = false;

    const pmEsc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    // Xato matni — kalit topilmasa umumiy xabar (hech qachon xom kalit ko'rsatmaydi).
    const pmErr = (code) => {
        const k = "para_mk_err_" + code;
        return (UI && UI[k]) ? UI[k] : t("para_mk_err_generic", "Xatolik, qayta urinib ko'ring");
    };
    const pmInitial = (n) => (String(n || "?").trim().charAt(0) || "?").toUpperCase();

    function pmAvatar(uid, name, cls) {
        const img = uid ? `<img src="/treck-webapp/avatar/${encodeURIComponent(uid)}" alt="">` : "";
        return `<div class="pm-ava ${cls || ""}">${pmEsc(pmInitial(name))}${img}</div>`;
    }
    function pmBindAva(root) {
        root.querySelectorAll(".pm-ava img").forEach((im) => im.addEventListener("error", () => im.remove()));
    }
    function pmConfirm(text, go) {
        try { if (tg && tg.showConfirm) { tg.showConfirm(text, (ok) => { if (ok) go(); }); return; } } catch (e) {}
        if (window.confirm(text)) go();
    }

    // Rasmni to'liq ekranli nafis lightbox'da ko'rsatadi (admin: juftlik kartasi).
    function pmShowImage(url, caption) {
        if (!url) { toast(pmErr("generic"), "error"); return; }
        const old = document.getElementById("pm-lightbox");
        if (old) old.remove();
        const ov = document.createElement("div");
        ov.id = "pm-lightbox";
        ov.className = "pm-lightbox";
        ov.innerHTML = `
            <div class="pm-lb-inner" role="dialog" aria-modal="true">
                <img class="pm-lb-img" src="${pmEsc(url)}" alt="">
                ${caption ? `<div class="pm-lb-cap">${pmEsc(caption)}</div>` : ""}
                <button class="pm-lb-close" type="button">${pmEsc(t("para_mk_close", "Yopish"))}</button>
            </div>`;
        const close = () => { ov.classList.remove("show"); setTimeout(() => ov.remove(), 220); haptic("light"); };
        ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
        ov.querySelector(".pm-lb-close").addEventListener("click", close);
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add("show"));
        haptic("light");
    }

    function initParaMarket() {
        document.querySelectorAll("#pm-tabs [data-pm-tab]").forEach((b) => b.addEventListener("click", () => {
            pmTab = b.dataset.pmTab;
            document.querySelectorAll("#pm-tabs .pm-tab").forEach((x) => x.classList.toggle("active", x === b));
            document.getElementById("pm-panel-browse").style.display = pmTab === "browse" ? "" : "none";
            document.getElementById("pm-panel-mine").style.display = pmTab === "mine" ? "" : "none";
            sfx("click"); haptic("light");
            pmLoad();
        }));
    }

    function loadParaMarket() {
        if (!pmInited) { pmInited = true; initParaMarket(); }
        pmLoad();
    }

    async function pmLoad() {
        return pmTab === "browse" ? pmLoadBrowse() : pmLoadMine();
    }

    /* ═══════════════ BROWSE ═══════════════ */
    async function pmLoadBrowse() {
        const box = document.getElementById("pm-browse-list");
        try {
            const r = await api("/treck-webapp/api/para_browse", {});
            pmState = r;
            if (r.mode === "f") return pmRenderBoys(box, r);       // qiz → yigitlar
            return pmRenderGirls(box, r);                          // yigit → qizlar
        } catch (e) {
            box.innerHTML = `<div class="pm-empty">${pmEsc(pmErr((e && e.message) || "generic"))}</div>`;
        }
    }

    function pmGateMsg(r) {
        if (!r.gender) return t("para_mk_no_gender", "Avval jinsingizni tanlang (/para)");
        return "";
    }

    // Yigit uchun: mahr qo'ygan qizlar
    function pmRenderGirls(box, r) {
        const rows = r.listings || [];
        const gate = pmGateMsg(r);
        if (gate) {
            box.innerHTML = `<div class="pm-empty">${pmEsc(gate)}<br><br><button class="pm-create-btn" id="pm-gender-btn2">${pmEsc(t("galaxy_choose_gender", "Jinsingizni tanlang"))}</button></div>`;
            const gb = document.getElementById("pm-gender-btn2");
            if (gb) gb.addEventListener("click", () => askGender(() => pmLoad()));
            return;
        }
        if (!rows.length) { box.innerHTML = `<div class="pm-empty">💔 ${pmEsc(t("para_mk_empty", "Hozircha hech kim yo'q"))}</div>`; return; }
        box.innerHTML = rows.map((l) => `
            <div class="pm-card">
                ${pmAvatar(l.user_id, l.name, "big")}
                <div class="pm-card-name">${pmEsc(l.name)}</div>
                ${l.note ? `<div class="pm-card-note">${pmEsc(l.note)}</div>` : ""}
                <div class="pm-card-price">${gamesFmt(l.price)} 💎</div>
                <button class="pm-pay-btn" data-id="${l.id}" data-price="${l.price}">${pmEsc(t("para_mk_pay_btn", "💎 Taqdirni bog'lash"))}</button>
            </div>`).join("");
        pmBindAva(box);
        box.querySelectorAll(".pm-pay-btn").forEach((b) => b.addEventListener("click", () => pmPay(+b.dataset.id, +b.dataset.price)));
        pmWireNotes(box);
    }

    // Uzun izoh — bosilsa to'liq ochiladi/yig'iladi (3 qatordan oshsa).
    function pmWireNotes(box) {
        box.querySelectorAll(".pm-card-note").forEach((el) => {
            if (el.scrollHeight > el.clientHeight + 2) {
                el.classList.add("clampable");
                el.addEventListener("click", (e) => { e.stopPropagation(); el.classList.toggle("full"); });
            }
        });
    }

    // Qiz uchun: izlayotgan yigitlar
    function pmRenderBoys(box, r) {
        const rows = r.boys || [];
        if (!rows.length) { box.innerHTML = `<div class="pm-empty">💤 ${pmEsc(t("para_mk_boys_empty", "Hozircha yigit yo'q"))}</div>`; return; }
        box.innerHTML = rows.map((b) => {
            const label = b.requested ? t("para_mk_req_sent_badge", "Yuborildi")
                : b.cooldown ? t("para_mk_req_cooldown", "Biroz kuting")
                : t("para_mk_send_req", "💌 Taklif qilish");
            const dis = (b.requested || b.cooldown) ? "disabled" : "";
            return `<div class="pm-card">
                ${pmAvatar(b.user_id, b.name, "big")}
                <div class="pm-card-name">${pmEsc(b.name)}</div>
                <button class="pm-pay-btn romantic" data-uid="${b.id}" ${dis}>${pmEsc(label)}</button>
            </div>`;
        }).join("");
        pmBindAva(box);
        box.querySelectorAll(".pm-pay-btn:not([disabled])").forEach((b) => b.addEventListener("click", () => pmSendRequest(+b.dataset.uid)));
    }

    async function pmSendRequest(uid) {
        if (pmBusy) return;
        pmConfirm(t("para_mk_send_confirm", "Para taklif qilasizmi?"), async () => {
            pmBusy = true;
            try {
                await api("/treck-webapp/api/para_request", { target_id: uid });
                sfx("bet"); hapticResult("success");
                toast(t("para_mk_req_ok", "💌 Taklif yuborildi"), "success");
                pmLoadBrowse();
            } catch (e) {
                toast(pmErr((e && e.message) || "generic"), "error"); hapticResult("error");
            } finally { pmBusy = false; }
        });
    }

    async function pmPay(id, price) {
        if (pmBusy) return;
        pmConfirm(t("para_mk_pay_confirm", "Bog'laysizmi?").replace("{amount}", gamesFmt(price)), async () => {
            pmBusy = true;
            try {
                await api("/treck-webapp/api/para_pay", { listing_id: id });
                sfx("win"); hapticResult("success");
                toast(t("para_mk_accepted_ok", "💞 Endi parasiz!"), "success");
                pmTab = "mine"; pmSyncTabUi(); pmLoadMine();
            } catch (e) {
                toast(pmErr((e && e.message) || "generic"), "error"); hapticResult("error");
            } finally { pmBusy = false; }
        });
    }

    function pmSyncTabUi() {
        document.querySelectorAll("#pm-tabs .pm-tab").forEach((x) => x.classList.toggle("active", x.dataset.pmTab === pmTab));
        document.getElementById("pm-panel-browse").style.display = pmTab === "browse" ? "" : "none";
        document.getElementById("pm-panel-mine").style.display = pmTab === "mine" ? "" : "none";
    }

    /* ═══════════════ MENING KARTAM ═══════════════ */
    async function pmLoadMine() {
        const box = document.getElementById("pm-mine");
        try {
            const s = await api("/treck-webapp/api/para_state", {});
            pmState = s;
            let html = "";
            if (s.bond) html = pmBondHtml(s);
            else if (s.gender === "f") html = pmGirlMineHtml(s);
            else if (s.gender === "m") html = pmBoyMineHtml(s);
            else html = `<div class="pm-empty">${pmEsc(t("para_mk_no_gender", "Avval jinsingizni tanlang"))}<br><br><button class="pm-create-btn" id="pm-gender-btn">${pmEsc(t("galaxy_choose_gender", "Jinsingizni tanlang"))}</button></div>`;
            box.innerHTML = html;
            pmBindAva(box);
            pmWireMine(s);
            const gb = document.getElementById("pm-gender-btn");
            if (gb) gb.addEventListener("click", () => askGender(() => pmLoad()));
            if (profileCache && profileCache.is_admin) pmLoadAdmin(box);
        } catch (e) {
            box.innerHTML = `<div class="pm-empty">${pmEsc(pmErr((e && e.message) || "generic"))}</div>`;
        }
    }

    // Admin moderatsiya bloki — faqat bot egasiga
    async function pmLoadAdmin(box) {
        try {
            const a = await api("/treck-webapp/api/para_admin", { action: "overview" });
            const st = a.stats || {};
            const wrap = document.createElement("div");
            wrap.className = "pm-admin";
            wrap.innerHTML = `
                <div class="pm-admin-title">${pmEsc(t("para_mk_admin_title", "🛡 Admin"))}</div>
                <div class="pm-admin-stats">
                    <div class="pm-admin-stat">${pmEsc(t("para_mk_admin_waiting", "Kutayotgan"))}: <b>${st.waiting || 0}</b></div>
                    <div class="pm-admin-stat">${pmEsc(t("para_mk_admin_bonded", "Bog'langan"))}: <b>${st.bonded || 0}</b></div>
                    <div class="pm-admin-stat">${pmEsc(t("para_mk_admin_seekers", "Izlayotgan"))}: <b>${st.seekers || 0}</b></div>
                    <div class="pm-admin-stat">${pmEsc(t("para_mk_admin_reqs", "Takliflar"))}: <b>${st.pending_requests || 0}</b></div>
                </div>
                <div class="pm-admin-search">
                    <input type="text" id="pm-admin-q" class="games-input" placeholder="${pmEsc(t("para_mk_admin_search_ph", "Ism, @username yoki ID"))}">
                    <button class="pm-admin-search-btn" id="pm-admin-search-btn">${pmEsc(t("para_mk_admin_search_btn", "Qidirish"))}</button>
                </div>
                <div id="pm-admin-results"></div>
                <div id="pm-admin-listings"></div>`;
            box.appendChild(wrap);

            const list = wrap.querySelector("#pm-admin-listings");
            list.innerHTML = (a.listings || []).map((l) => `
                <div class="pm-admin-row" data-id="${l.id}">
                    <div class="n">${pmEsc(l.name)} · ${gamesFmt(l.price)}💎 ${l.note ? `<small>— ${pmEsc(l.note)}</small>` : ""}</div>
                    <button class="pm-admin-del" data-del="${l.id}">${pmEsc(t("para_mk_admin_remove", "O'chirish"))}</button>
                </div>`).join("");
            list.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
                try {
                    await api("/treck-webapp/api/para_admin", { action: "remove_listing", listing_id: +b.dataset.del });
                    toast(t("para_mk_admin_removed", "O'chirildi"), "success");
                    const row = b.closest(".pm-admin-row"); if (row) row.remove();
                } catch (e) { toast(pmErr((e && e.message) || "generic"), "error"); }
            }));

            // Qidiruv: ism / @username / ID
            const qInput = wrap.querySelector("#pm-admin-q");
            const runSearch = async () => {
                const q = qInput.value.trim();
                if (!q) return;
                const res = wrap.querySelector("#pm-admin-results");
                res.innerHTML = "…";
                try {
                    const r = await api("/treck-webapp/api/para_admin", { action: "search", query: q });
                    pmAdminRenderResults(res, r.users || []);
                } catch (e) { res.innerHTML = `<div class="pm-empty small">${pmEsc(pmErr((e && e.message) || "generic"))}</div>`; }
            };
            wrap.querySelector("#pm-admin-search-btn").addEventListener("click", runSearch);
            qInput.addEventListener("keydown", (e) => { if (e.key === "Enter") runSearch(); });
            // Jonli qidiruv — yozgan sari tahminiy variantlar chiqadi.
            let pmSearchTimer;
            qInput.addEventListener("input", () => {
                clearTimeout(pmSearchTimer);
                if (qInput.value.trim().length < 2) return;
                pmSearchTimer = setTimeout(runSearch, 300);
            });
        } catch (e) { /* admin bloki ikkinchi darajali */ }
    }

    let pmPairPick = null; // majburan juftlash uchun tanlangan birinchi odam {id,name}

    function pmAdminRenderResults(res, users) {
        if (!users.length) { res.innerHTML = `<div class="pm-empty small">${pmEsc(t("para_mk_admin_not_found", "Topilmadi"))}</div>`; return; }
        const pickBar = pmPairPick
            ? `<div class="pm-pair-bar">🔗 <b>${pmEsc(pmPairPick.name)}</b> — ${pmEsc(t("para_mk_admin_pair_pick", "ikkinchisini tanlang"))}
                 <button class="pm-pair-x" id="pm-pair-cancel">✕</button></div>` : "";
        res.innerHTML = pickBar + users.map((u) => {
            const tags = [];
            if (u.has_para) tags.push(`<span class="pm-tag para">💞 ${pmEsc(t("para_mk_admin_has_para", "Parali"))}${u.partner ? " · " + pmEsc(u.partner) : ""}</span>`);
            if (u.listing) tags.push(`<span class="pm-tag">📋 ${gamesFmt(u.listing.price)}💎${u.listing.note ? " — " + pmEsc(u.listing.note) : ""}</span>`);
            if (u.seeking) tags.push(`<span class="pm-tag">💘 ${pmEsc(t("para_mk_admin_seeking_yes", "Izlayapti"))}</span>`);
            if (u.pending_in || u.pending_out) tags.push(`<span class="pm-tag">✉️ ${u.pending_in}/${u.pending_out}</span>`);
            if (u.no_pair) tags.push(`<span class="pm-tag ban">🚫 ${pmEsc(t("para_mk_admin_no_pair", "Para taqiq"))}</span>`);
            if (u.no_break) tags.push(`<span class="pm-tag ban">🔒 ${pmEsc(t("para_mk_admin_no_break", "dpara taqiq"))}</span>`);

            const acts = [];
            const picked = pmPairPick && pmPairPick.id === u.id;
            acts.push(`<button class="pm-admin-act ${picked ? "on" : ""}" data-pair="${u.id}" data-name="${pmEsc(u.name)}">${pmEsc(t("para_mk_admin_pair", "🔗 Juftlash"))}</button>`);
            if (u.has_para) acts.push(`<button class="pm-admin-act" data-card="${u.id}">${pmEsc(t("para_mk_admin_card", "👁 Karta"))}</button>`);
            if (u.has_para) acts.push(`<button class="pm-admin-act break" data-break="${u.id}">${pmEsc(t("para_mk_admin_free", "Parani uzish"))}</button>`);
            if (u.listing) acts.push(`<button class="pm-admin-act" data-dellst="${u.listing.id}">${pmEsc(t("para_mk_admin_remove", "O'chirish"))}</button>`);
            if (u.seeking || u.pending_in || u.pending_out) acts.push(`<button class="pm-admin-act" data-clr="${u.id}">${pmEsc(t("para_mk_admin_clear", "Tozalash"))}</button>`);
            // Cheklov toggllari
            acts.push(`<button class="pm-admin-act ${u.no_pair ? "ban on" : ""}" data-nopair="${u.id}" data-v="${u.no_pair ? 0 : 1}">🚫 ${pmEsc(t("para_mk_admin_no_pair", "Para taqiq"))}</button>`);
            acts.push(`<button class="pm-admin-act ${u.no_break ? "ban on" : ""}" data-nobreak="${u.id}" data-v="${u.no_break ? 0 : 1}">🔒 ${pmEsc(t("para_mk_admin_no_break", "dpara taqiq"))}</button>`);
            if (u.has_para) acts.push(`<button class="pm-admin-act ${u.no_break ? "on" : ""}" data-lock="${u.id}" data-v="${u.no_break ? 0 : 1}">${pmEsc(u.no_break ? t("para_mk_admin_unlock_pair", "🔓 Ochish") : t("para_mk_admin_lock_pair", "🔒 Juftni qulflash"))}</button>`);

            // Odamning "kartasi" — yozgan izohi (to'liq) ko'rinsin (moderatsiya uchun).
            const noteBlock = (u.listing && u.listing.note)
                ? `<div class="pm-card-note full admin">${pmEsc(u.listing.note)}</div>` : "";
            return `<div class="pm-admin-card">
                <div class="pm-admin-user">
                    ${pmAvatar(u.user_id, u.name, "md")}
                    <div class="pm-admin-uinfo">
                        <b>${pmEsc(u.name)}</b>
                        <span>${u.username ? "@" + pmEsc(u.username) + " · " : ""}<code>${u.user_id}</code>${u.gender ? " · " + (u.gender === "f" ? "👩" : "👨") : ""}</span>
                    </div>
                </div>
                ${noteBlock}
                ${tags.length ? `<div class="pm-admin-tags">${tags.join("")}</div>` : ""}
                <div class="pm-admin-acts">${acts.join("")}</div>
            </div>`;
        }).join("");
        pmBindAva(res);
        const refresh = () => { const b = document.getElementById("pm-admin-search-btn"); if (b) b.click(); };

        const cancelPick = document.getElementById("pm-pair-cancel");
        if (cancelPick) cancelPick.addEventListener("click", () => { pmPairPick = null; refresh(); });

        res.querySelectorAll("[data-pair]").forEach((b) => b.addEventListener("click", () => {
            const id = +b.dataset.pair, name = b.dataset.name;
            if (!pmPairPick) { pmPairPick = { id, name }; sfx("click"); refresh(); return; }
            if (pmPairPick.id === id) { pmPairPick = null; refresh(); return; }
            const a = pmPairPick.id; pmPairPick = null;
            pmAdminAct({ action: "pair", user_pk: a, user_pk2: id }, refresh, t("para_mk_admin_paired_ok", "💞 Juftlandi"));
        }));
        res.querySelectorAll("[data-break]").forEach((b) => b.addEventListener("click", () => pmAdminAct({ action: "force_break", user_pk: +b.dataset.break }, refresh)));
        res.querySelectorAll("[data-card]").forEach((b) => b.addEventListener("click", async () => {
            try {
                const r = await api("/treck-webapp/api/para_admin", { action: "couple_card", user_pk: +b.dataset.card });
                pmShowImage(r.image_url, r.names);
            } catch (e) { toast(pmErr((e && e.message) || "generic"), "error"); }
        }));
        res.querySelectorAll("[data-clr]").forEach((b) => b.addEventListener("click", () => pmAdminAct({ action: "clear_requests", user_pk: +b.dataset.clr }, refresh)));
        res.querySelectorAll("[data-dellst]").forEach((b) => b.addEventListener("click", () => pmAdminAct({ action: "remove_listing", listing_id: +b.dataset.dellst }, refresh)));
        res.querySelectorAll("[data-nopair]").forEach((b) => b.addEventListener("click", () => pmAdminAct({ action: "restrict", user_pk: +b.dataset.nopair, no_pair: b.dataset.v === "1" }, refresh)));
        res.querySelectorAll("[data-nobreak]").forEach((b) => b.addEventListener("click", () => pmAdminAct({ action: "restrict", user_pk: +b.dataset.nobreak, no_break: b.dataset.v === "1" }, refresh)));
        res.querySelectorAll("[data-lock]").forEach((b) => b.addEventListener("click", () => pmAdminAct({ action: "lock_pair", user_pk: +b.dataset.lock, on: b.dataset.v === "1" }, refresh)));
    }

    async function pmAdminAct(payload, done, okMsg) {
        try {
            await api("/treck-webapp/api/para_admin", payload);
            toast(okMsg || t("para_mk_admin_done", "Bajarildi"), "success"); hapticResult("success");
            if (done) done();
        } catch (e) { toast(pmErr((e && e.message) || "generic"), "error"); }
    }

    // Qiz: mahr ro'yxati (yo'q bo'lsa forma) + yuborilgan takliflar
    function pmGirlMineHtml(s) {
        let html = "";
        if (s.listing) {
            const l = s.listing;
            html += `<div class="pm-status-card waiting">
                <div class="pm-status-price">${gamesFmt(l.price)} 💎</div>
                ${l.note ? `<div class="pm-card-note full">${pmEsc(l.note)}</div>` : ""}
                <div class="pm-wait"><span class="pvp-dot-pulse"></span>${pmEsc(t("para_mk_waiting", "Sherik kutilmoqda…"))}</div>
                <button class="pm-ghost danger" id="pm-delist-btn">${pmEsc(t("para_mk_delist_btn", "Ro'yxatdan olish"))}</button>
            </div>`;
        } else {
            html += `<div class="pm-create">
                <div class="pm-create-title">${pmEsc(t("para_mk_create_title", "O'zingizni qo'ying"))}</div>
                <label>${pmEsc(t("para_mk_price", "Mahr"))} 💎</label>
                <input type="number" id="pm-price" class="games-input" inputmode="numeric" min="${s.min}" max="${s.max}" placeholder="${pmEsc(t("para_mk_price_ph", "1-100"))}">
                <input type="text" id="pm-note" class="games-input" maxlength="120" placeholder="${pmEsc(t("para_mk_note_ph", "Izoh"))}">
                <button class="pm-create-btn" id="pm-create-btn">${pmEsc(t("para_mk_create_btn", "Ro'yxatga qo'yish"))}</button>
                <div class="pm-note-card">💡 ${pmEsc(t("para_mk_rules", ""))}</div>
            </div>`;
        }
        html += pmOutgoingHtml(s.outgoing || []);
        if ((s.incoming || []).length) {
            html += `<div class="pm-req-title">${pmEsc(t("para_mk_incoming_title", "Sizga takliflar"))}</div>`;
            html += pmIncomingHtml(s.incoming);
        }
        return html;
    }

    // Yigit: "Juft izlayapman" toggle + kelgan takliflar
    function pmBoyMineHtml(s) {
        const on = !!s.seeking;
        let html = `<div class="pm-seek-card ${on ? "on" : ""}">
            <div class="pm-seek-row">
                <div><div class="pm-seek-title">${pmEsc(t("para_mk_seek_on", "💘 Juft izlayapman"))}</div>
                    <div class="pm-seek-hint">${pmEsc(t("para_mk_seek_hint", ""))}</div></div>
                <button class="pm-switch ${on ? "on" : ""}" id="pm-seek-toggle" role="switch" aria-checked="${on}"><span></span></button>
            </div>
        </div>`;
        html += `<div class="pm-req-title">${pmEsc(t("para_mk_incoming_title", "Sizga takliflar"))}</div>`;
        html += pmIncomingHtml(s.incoming || []);
        return html;
    }

    function pmIncomingHtml(rows) {
        if (!rows.length) return `<div class="pm-empty small">${pmEsc(t("para_mk_no_incoming", "Hozircha taklif yo'q"))}</div>`;
        return `<div class="pm-req-list">` + rows.map((r) => `
            <div class="pm-req-row" data-id="${r.id}">
                ${pmAvatar(r.user_id, r.name, "sm")}
                <div class="pm-req-name">${pmEsc(r.name)}</div>
                <div class="pm-req-actions">
                    <button class="pm-req-yes" data-acc="1" data-id="${r.id}">${pmEsc(t("para_mk_accept", "Qabul"))}</button>
                    <button class="pm-req-no" data-acc="0" data-id="${r.id}">${pmEsc(t("para_mk_decline", "Rad"))}</button>
                </div>
            </div>`).join("") + `</div>`;
    }

    function pmOutgoingHtml(rows) {
        if (!rows.length) return "";
        return `<div class="pm-req-title">${pmEsc(t("para_mk_outgoing_title", "Yuborilgan takliflar"))}</div>
            <div class="pm-req-list">` + rows.map((r) => `
            <div class="pm-req-row">
                ${pmAvatar(r.user_id, r.name, "sm")}
                <div class="pm-req-name">${pmEsc(r.name)}</div>
                <button class="pm-ghost sm" data-cancel="${r.id}">${pmEsc(t("para_mk_cancel_req", "Bekor"))}</button>
            </div>`).join("") + `</div>`;
    }

    function pmBondHtml(s) {
        const b = s.bond;
        const cost = b.is_lister ? b.refund_due : 0;
        const free = cost === 0;
        const costLine = b.is_lister
            ? (free ? t("para_mk_break_free", "Bepul ajralish mumkin")
                    : t("para_mk_break_cost", "Ajralish narxi: {amount} 💎").replace("{amount}", gamesFmt(cost))
                      + " · " + t("para_mk_days_left", "{days} kundan keyin bepul").replace("{days}", b.days_left))
            : "";
        const together = (b.days && b.days > 0)
            ? t("para_mk_together_days", "Birga {days} kun").replace("{days}", b.days)
            : t("para_mk_together_new", "Yangi juftlik 💫");
        const uname = b.partner_username ? `<div class="pm-bond-uname">@${pmEsc(b.partner_username)}</div>` : "";
        const meta = [`<span class="pm-bond-chip heart">💞 ${pmEsc(together)}</span>`];
        if (b.price) meta.push(`<span class="pm-bond-chip">${gamesFmt(b.price)} 💎</span>`);
        if (costLine) meta.push(`<span class="pm-bond-chip subtle">${pmEsc(costLine)}</span>`);
        return `<div class="pm-status-card bonded">
            <div class="pm-status-title">${pmEsc(t("para_mk_bonded_title", "Sizning paringiz"))}</div>
            <div class="pm-bond-pair">
                ${pmAvatar(b.me_id, b.me_name, "big me")}
                <div class="pm-bond-link"><div class="pm-bond-heart">💞</div></div>
                ${pmAvatar(b.partner_id, b.partner_name, "big")}
            </div>
            <div class="pm-bond-identity">
                <div class="pm-card-name">${pmEsc(b.partner_name)}</div>
                ${uname}
            </div>
            <div class="pm-bond-meta">${meta.join("")}</div>
            <div class="pm-bond-actions">
                <button class="pm-bond-share" id="pm-share-btn">${pmEsc(t("para_mk_share_card", "📤 Kartani ulashish"))}</button>
            </div>
            <div class="pm-bond-sep"></div>
            <button class="pm-bond-break" id="pm-break-btn">${pmEsc(t("para_mk_break_para", "💔 Parani bekor qilish"))}</button>
        </div>`;
    }

    async function pmShareCouple() {
        if (pmBusy) return;
        haptic("light");
        let canShare = false;
        try { canShare = tg && typeof tg.shareMessage === "function" && tg.isVersionAtLeast && tg.isVersionAtLeast("8.0"); } catch (e) {}
        const btn = document.getElementById("pm-share-btn");
        pmBusy = true; if (btn) btn.disabled = true;
        try {
            const r = await api("/treck-webapp/api/para_share", {});
            if (canShare) {
                tg.shareMessage(r.prepared_id, (ok) => { if (ok) hapticResult("success"); });
            } else {
                toast(t("para_mk_share_card", "Ulashish"), "success");
            }
        } catch (e) {
            toast(pmErr((e && e.message) || "generic"), "error"); hapticResult("error");
        } finally {
            pmBusy = false; if (btn) btn.disabled = false;
        }
    }

    function pmWireMine(s) {
        const byId = (id) => document.getElementById(id);
        const cbtn = byId("pm-create-btn"); if (cbtn) cbtn.addEventListener("click", pmCreate);
        const dbtn = byId("pm-delist-btn"); if (dbtn) dbtn.addEventListener("click", () => pmSimple("/treck-webapp/api/para_cancel", {}));
        const bbtn = byId("pm-break-btn"); if (bbtn) bbtn.addEventListener("click", () => pmBreak(s.bond && s.bond.is_lister ? s.bond.refund_due : 0));
        const shb = byId("pm-share-btn"); if (shb) shb.addEventListener("click", pmShareCouple);
        const hb = byId("pm-heart-btn"); if (hb) hb.addEventListener("click", heartOpen);
        const tog = byId("pm-seek-toggle"); if (tog) tog.addEventListener("click", () => pmToggleSeek(!s.seeking));
        document.querySelectorAll("#pm-mine [data-acc]").forEach((b) => b.addEventListener("click", () => pmRespond(+b.dataset.id, b.dataset.acc === "1")));
        document.querySelectorAll("#pm-mine [data-cancel]").forEach((b) => b.addEventListener("click", () => pmSimple("/treck-webapp/api/para_cancel_request", { request_id: +b.dataset.cancel })));
    }

    async function pmSimple(path, body) {
        if (pmBusy) return; pmBusy = true;
        try { await api(path, body); sfx("click"); pmLoadMine(); if (typeof loadProfile === "function") loadProfile(); }
        catch (e) { toast(pmErr((e && e.message) || "generic"), "error"); }
        finally { pmBusy = false; }
    }

    async function pmToggleSeek(on) {
        if (pmBusy) return; pmBusy = true;
        try { await api("/treck-webapp/api/para_seek", { on }); sfx("click"); haptic("light"); pmLoadMine(); }
        catch (e) { toast(pmErr((e && e.message) || "generic"), "error"); }
        finally { pmBusy = false; }
    }

    async function pmRespond(id, accept) {
        if (pmBusy) return;
        const act = () => (async () => {
            pmBusy = true;
            try {
                await api("/treck-webapp/api/para_respond", { request_id: id, accept });
                if (accept) { sfx("win"); hapticResult("success"); toast(t("para_mk_accepted_ok", "💞 Endi parasiz!"), "success"); }
                else { sfx("click"); }
                pmLoadMine(); if (typeof loadProfile === "function") loadProfile();
            } catch (e) { toast(pmErr((e && e.message) || "generic"), "error"); hapticResult("error"); pmLoadMine(); }
            finally { pmBusy = false; }
        })();
        if (accept) act(); else pmConfirm(t("para_mk_decline", "Rad") + "?", act);
    }

    async function pmCreate() {
        if (pmBusy) return;
        const price = parseInt(document.getElementById("pm-price").value, 10) || 0;
        const note = document.getElementById("pm-note").value;
        if (price < (pmState.min || 1) || price > (pmState.max || 100)) { toast(pmErr("bad_price"), "error"); haptic("light"); return; }
        pmBusy = true;
        try { await api("/treck-webapp/api/para_create", { price, note }); sfx("bet"); hapticResult("success"); pmLoadMine(); }
        catch (e) { toast(pmErr((e && e.message) || "generic"), "error"); hapticResult("error"); }
        finally { pmBusy = false; }
    }

    async function pmBreak(cost) {
        if (pmBusy) return;
        const q = cost > 0
            ? t("para_mk_break_confirm", "Ajralasizmi? {amount} 💎 qaytadi.").replace("{amount}", gamesFmt(cost))
            : t("para_mk_break_confirm_free", "Ajralishni tasdiqlaysizmi?");
        pmConfirm(q, async () => {
            pmBusy = true;
            try { const r = await api("/treck-webapp/api/para_break", {}); sfx("click"); hapticResult(r.refunded ? "warning" : "success"); pmLoadMine(); if (typeof loadProfile === "function") loadProfile(); }
            catch (e) { toast(pmErr((e && e.message) || "generic"), "error"); hapticResult("error"); pmLoadMine(); }
            finally { pmBusy = false; }
        });
    }

    /* ═══════════════════════════════════════════════════════════════════
       ❤ IKKI YURAK — juft birga o'ynaydigan sinxron tap o'yini.
       Ikkovi ham "❤" bosadi → umumiy metr to'ladi. Qoida SERVERDA (heart_game).
       ═══════════════════════════════════════════════════════════════════ */
    let heartPoll = null, heartSend = null, heartTick = null;
    let heartLocalTaps = 0, heartBusy = false, heartLast = null;

    function heartOpen() {
        haptic("light");
        let ov = document.getElementById("heart-ov");
        if (!ov) {
            ov = document.createElement("div");
            ov.id = "heart-ov"; ov.className = "heart-ov";
            document.body.appendChild(ov);
        }
        ov.style.display = "flex";
        ov.innerHTML = `<div class="heart-panel">
            <button class="heart-close" id="heart-close">✕</button>
            <div class="heart-title">❤ ${pmEsc(t("heart_title", "Ikki yurak"))}</div>
            <div class="heart-sub" id="heart-sub">${pmEsc(t("heart_tap_hint", "Ikkovingiz birga bosing!"))}</div>
            <div class="heart-stage">
                <div class="heart-big" id="heart-big">❤<div class="heart-fill" id="heart-fill"></div></div>
                <div class="heart-timer" id="heart-timer">--</div>
            </div>
            <div class="heart-counts">
                <div class="heart-cnt me"><b id="heart-you">0</b><span>${pmEsc(t("heart_you", "Siz"))}</span></div>
                <div class="heart-meter"><b id="heart-meter">0</b><span id="heart-goal">/ ${120}</span></div>
                <div class="heart-cnt pa"><b id="heart-partner">0</b><span id="heart-pname">${pmEsc(t("heart_partner", "Sherik"))}</span></div>
            </div>
            <button class="heart-tap-btn" id="heart-tap">❤ ${pmEsc(t("heart_tap_btn", "BOS!"))}</button>
            <div class="heart-foot" id="heart-foot"></div>
            <div class="heart-lb" id="heart-lb"></div>
        </div>`;
        document.getElementById("heart-close").addEventListener("click", heartClose);
        document.getElementById("heart-tap").addEventListener("click", heartTap);
        heartLocalTaps = 0; heartLast = null;
        heartStart();
    }

    function heartClose() {
        heartStopTimers();
        const ov = document.getElementById("heart-ov");
        if (ov) ov.style.display = "none";
    }
    function heartStopTimers() {
        [heartPoll, heartSend, heartTick].forEach((x) => { if (x) clearInterval(x); });
        heartPoll = heartSend = heartTick = null;
    }

    async function heartStart() {
        try { await api("/treck-webapp/api/heart_start", {}); } catch (e) {}
        heartStopTimers();
        heartRefresh();
        heartPoll = setInterval(heartRefresh, 750);           // umumiy holat (sherik ham)
        heartSend = setInterval(heartFlush, 380);             // bosishlarni yuborish
        heartTick = setInterval(heartLocalTick, 100);         // silliq taymer
        heartLoadLb();
    }

    async function heartFlush() {
        if (!heartLocalTaps || heartBusy) return;
        const n = heartLocalTaps; heartLocalTaps = 0; heartBusy = true;
        try {
            const r = await api("/treck-webapp/api/heart_tap", { count: n });
            if (r.ended) heartOnEnd(r);
            else heartApply(r);
        } catch (e) { heartLocalTaps += n; }
        finally { heartBusy = false; }
    }

    async function heartRefresh() {
        try {
            const s = await api("/treck-webapp/api/heart_state", {});
            heartLast = s;
            document.getElementById("heart-goal").textContent = "/ " + (s.goal || 120);
            if (s.partner_name) document.getElementById("heart-pname").textContent = s.partner_name.split(" ")[0];
            if (s.phase === "live") { heartSetLive(s); }
            else if (s.phase === "result") { heartShowResult(s); }
            else { heartSetIdle(); }
        } catch (e) {}
    }

    function heartApply(r) {
        if (typeof r.meter === "number") setNum("heart-meter", r.meter);
        if (typeof r.you === "number") setNum("heart-you", r.you + heartLocalTaps);
        if (typeof r.partner === "number") setNum("heart-partner", r.partner);
        heartFillTo((r.meter || 0), (heartLast && heartLast.goal) || 120);
    }
    function setNum(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }
    function heartFillTo(meter, goal) {
        const f = document.getElementById("heart-fill");
        if (f) f.style.height = Math.min(100, (meter / goal) * 100) + "%";
        const big = document.getElementById("heart-big");
        if (big) big.style.transform = "scale(" + (1 + Math.min(.18, meter / goal * .18)) + ")";
    }

    let heartEndsAt = 0;
    function heartSetLive(s) {
        document.getElementById("heart-tap").disabled = false;
        document.getElementById("heart-foot").innerHTML = "";
        heartEndsAt = Date.now() + (s.left || 0) * 1000;
        setNum("heart-meter", s.meter); setNum("heart-you", (s.you || 0) + heartLocalTaps); setNum("heart-partner", s.partner);
        heartFillTo(s.meter, s.goal || 120);
    }
    function heartLocalTick() {
        if (!heartLast || heartLast.phase !== "live") return;
        const left = Math.max(0, (heartEndsAt - Date.now()) / 1000);
        document.getElementById("heart-timer").textContent = left.toFixed(1) + "s";
    }
    function heartSetIdle() {
        document.getElementById("heart-timer").textContent = "";
        document.getElementById("heart-tap").disabled = false;
        document.getElementById("heart-tap").textContent = "❤ " + t("heart_start_btn", "Boshlash");
    }
    function heartShowResult(s) {
        document.getElementById("heart-timer").textContent = "";
        document.getElementById("heart-tap").disabled = false;
        const bonus = s.sync ? ` <span class="heart-bonus">×1.5 ${t("heart_sync", "sinxron!")}</span>` : "";
        const reached = s.reached ? `🎉 ${t("heart_reached", "Maqsadga yetdingiz!")}` : "";
        document.getElementById("heart-foot").innerHTML =
            `<div class="heart-result">${t("heart_score", "Natija")}: <b>${s.score}</b>${bonus}<br>${reached}</div>`;
        document.getElementById("heart-tap").textContent = "❤ " + t("heart_again", "Yana");
        heartLoadLb();
    }

    async function heartTap() {
        if (heartLast && (heartLast.phase === "result" || heartLast.phase === "idle")) {
            // yangi raund boshlash
            document.getElementById("heart-foot").innerHTML = "";
            await heartStart();
            heartLocalTaps++; heartBump(); return;
        }
        heartLocalTaps++; heartBump();
        setNum("heart-you", (heartLast && heartLast.phase === "live" ? (heartLast.you || 0) : 0) + heartLocalTaps);
    }
    function heartBump() {
        haptic("light"); sfx("click");
        const big = document.getElementById("heart-big");
        if (big) { big.classList.remove("bump"); void big.offsetWidth; big.classList.add("bump"); }
        heartSpawnHeart();
    }
    function heartSpawnHeart() {
        const st = document.querySelector(".heart-stage"); if (!st) return;
        const h = document.createElement("span"); h.className = "heart-float"; h.textContent = "❤";
        h.style.left = (30 + Math.random() * 40) + "%";
        st.appendChild(h); setTimeout(() => h.remove(), 900);
    }
    function heartOnEnd(r) { heartRefresh(); }

    async function heartLoadLb() {
        try {
            const r = await api("/treck-webapp/api/heart_top", {});
            const box = document.getElementById("heart-lb"); if (!box) return;
            const rows = r.top || [];
            if (!rows.length) { box.innerHTML = ""; return; }
            box.innerHTML = `<div class="heart-lb-t">🏆 ${pmEsc(t("heart_lb", "Juftlar reytingi"))}</div>` +
                rows.slice(0, 8).map((x) => `<div class="heart-lb-row ${x.me ? "me" : ""}">
                    <span class="r">${x.rank}</span><span class="n">${pmEsc(x.names)}</span><span class="s">${gamesFmt(x.best)} ❤</span>
                </div>`).join("");
        } catch (e) {}
    }

    /* ---------------- auto-update: deploy bo'lganda foydalanuvchi qo'lda
       sahifani yangilamasdan, o'zi avtomatik yangi versiyani yuklab olsin ---------------- */
    let knownAppVersion = null;
    async function checkAppVersion() {
        try {
            const r = await fetch("/treck-webapp/api/version", { cache: "no-store" });
            const data = await r.json();
            if (!data || !data.version) return;
            if (knownAppVersion === null) {
                knownAppVersion = data.version;
                return;
            }
            if (data.version !== knownAppVersion) {
                location.reload();
            }
        } catch (e) { /* tarmoq muammosi — indamay o'tkazib yuboramiz */ }
    }
    checkAppVersion();
    setInterval(checkAppVersion, 30000);
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") checkAppVersion();
    });

    boot();
})();
