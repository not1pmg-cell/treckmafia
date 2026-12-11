// TRECK MAFIYA: bot hali qo'llab-quvvatlamaydigan bo'limlarni yashiradi.
// Bu bo'limlar mafia.py da yo'q (NFT bozor, galaktika, kazino o'yinlari, VIP sotuv,
// reklama/bayram/turnir). Ular ulanganda shu ro'yxatdan olib tashlang.
(function () {
    "use strict";
    const OFF = "treck-off";
    const hide = (el) => { if (el) el.classList.add(OFF); };
    const all = (sel) => document.querySelectorAll(sel).forEach(hide);
    const up = (sel, parentSel) => { const el = document.querySelector(sel); if (el) hide(el.closest(parentSel)); };

    // Menyu
    ["nft-market", "galaxy", "tournament", "holiday", "tm-tournament", "gchat", "global"].forEach((t) =>
        all('[data-target="' + t + '"]'));
    all("#nav-admin-tournament, #nav-tm-tournament, #tm-topbar-badge");

    // Bosh sahifa
    all("#ourbots-open-btn, #stats-card-share-btn, #home-tournament-carousel-wrap, #home-auction-banner");
    up("#daily-claim-btn", ".panel");
    up("#level-bar-fill", ".xp-card");
    up("#subs-container", ".panel");

    // Do'kon: dollar Stars paketlari botda yo'q
    up("#dollar-packs-container", ".panel");
    all("#active-role-toggle-panel");

    // Geroy savdosi, Taqdir bozori, global chat, rasm yuborish
    all("#geroy-top-tabs, #geroy-top-market, #para-top-tabs, #para-top-taqdir");
    all("#support-tabs, #support-chat-photo-btn, #support-chat-lang-btn, #admin-operators-panel");

    // O'yinlar: faqat bepul X-O (treck-app.js qo'shadi)
    all("#games-lobby > *, #games-cur-switch, #games-back-bar");

    // Admin: faqat statistika va foydalanuvchilar
    document.querySelectorAll("#view-admin > .panel").forEach((p) => { if (!p.querySelector("#admin-stats-container")) hide(p); });
    all("#admin-tabs");
    document.querySelectorAll("#view-admin .admin-tab-panel").forEach((p) => { if (p.id !== "admin-tab-users") hide(p); });
    ["#admin-geroy-level-add-btn", "#admin-grant-vip-btn", "#admin-grant-role-btn", "#admin-tm-grant-btn"].forEach((s) => up(s, ".admin-action-row"));
    all("#admin-tm-status");
    document.querySelectorAll('#admin-user-result [data-i18n="admin_tm_section_label"]').forEach(hide);
})();
