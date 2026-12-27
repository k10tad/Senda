//========================
// Harry current activity
// Senda専用。Havenの状態・保存領域とは共有しない。
//========================

(function () {
    "use strict";

    const STORAGE_KEY = "senda_harry_current_activity_v1";
    const MINUTE = 60 * 1000;
    const PREVIEW_PARAM = "preview";

    const activities = {
        nap: {
            label: "昼寝中",
            image: "assets/activity-nap.jpg",
            duration: [25, 60],
            hours: [9, 17],
            silent: true
        },
        pondering: {
            label: "物思いに耽ってる",
            image: "assets/activity-pondering.jpg",
            duration: [25, 65],
            hours: [4, 14],
            silent: true
        },
        work: {
            label: "仕事中",
            image: "assets/activity-work.jpg",
            duration: [70, 130],
            soundDelay: [14, 32]
        },
        reading: {
            label: "読書中",
            image: "assets/activity-reading.jpg",
            duration: [45, 100],
            soundDelay: [12, 28]
        },
        shower: {
            label: "シャワー中",
            image: "assets/activity-shower.jpg",
            duration: [22, 42],
            soundDelay: [18, 38]
        },
        drink: {
            label: "一杯やってる",
            image: "assets/activity-drink.jpg",
            duration: [45, 95],
            soundDelay: [22, 45]
        },
        maintenance: {
            label: "道具の手入れ中",
            image: "assets/activity-maintenance.jpg",
            duration: [45, 90],
            soundDelay: [12, 30]
        },
        guitar: {
            label: "気まぐれ演奏中",
            image: "assets/activity-guitar.jpg",
            duration: [55, 105],
            // 音源は約119秒。最後まで流れたあと、最低約26秒の静かな余白を置く。
            soundDelay: [145, 210]
        }
    };

    let currentName = null;
    let changeTimer = null;
    let soundTimer = null;
    let sessionOverride = false;
    let passiveOverride = false;
    let previewName = null;
    let previewSoundPending = false;

    function readPreviewName() {
        const value = new URLSearchParams(window.location.search).get(PREVIEW_PARAM);
        if (!value || value === "off" || value === "none") return null;
        return activities[value] ? value : null;
    }

    function clearPreviewFromUrl() {
        const url = new URL(window.location.href);
        url.searchParams.delete(PREVIEW_PARAM);
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }

    function readSaved() {
        try {
            const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
            if (!value || !activities[value.name]) return null;
            return value;
        } catch (_) {
            return null;
        }
    }

    function save(name, until) {
        if (window.sendaRestoreInProgress) return;
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ name, until }));
    }

    function weightedPool(now) {
        const hour = now.getHours();
        const weekend = now.getDay() === 0 || now.getDay() === 6;
        const pool = [];

        function add(name, weight) {
            for (let i = 0; i < weight; i += 1) pool.push(name);
        }

        if (!weekend && hour >= 8 && hour < 18) add("work", 7);
        else if (hour >= 9 && hour < 20) add("work", 2);

        add("reading", hour >= 20 || hour < 2 ? 6 : 3);
        add("maintenance", hour >= 10 && hour < 22 ? 5 : 1);

        // 夕方から夜の入口だけに現れる、少し特別な過ごし方。
        if (hour >= 17 && hour < 21) add("guitar", 8);

        if ((hour >= 6 && hour < 10) || hour >= 21) add("shower", 5);
        if (hour >= 18 || hour < 2) add("drink", 6);

        if (hour >= 9 && hour < 17) add("nap", 3);
        if (hour >= 4 && hour < 14) add("pondering", 3);
        return pool.length ? pool : ["reading"];
    }

    function allowed(name, now = new Date()) {
        const hours = activities[name].hours;
        return !hours || (now.getHours() >= hours[0] && now.getHours() < hours[1]);
    }

    function limitUntil(name, until, now = new Date()) {
        const hours = activities[name].hours;
        if (!hours) return until;
        const end = new Date(now);
        end.setHours(hours[1], 0, 0, 0);
        return Math.min(until, end.getTime());
    }

    function pickNext() {
        const weighted = weightedPool(new Date());
        const pool = weighted.filter(name => name !== currentName);
        const candidates = pool.length ? pool : weighted;
        return candidates[Math.floor(Math.random() * candidates.length)];
    }

    function randomDuration(name) {
        const range = activities[name].duration;
        return (range[0] + Math.random() * (range[1] - range[0])) * MINUTE;
    }

    function canShow() {
        if (previewName) return true;
        return !sessionOverride
            && !passiveOverride
            && (typeof sessionState === "undefined" || sessionState === "idle");
    }

    function render() {
        if (!canShow() || !currentName) return;

        const activity = activities[currentName];
        const image = document.getElementById("harry");
        const badge = document.getElementById("harryActivity");
        const label = document.getElementById("harryActivityLabel");

        if (image) {
            image.src = activity.image;
            image.alt = `Harry・${activity.label}`;
        }
        if (label) label.textContent = activity.label;
        if (badge) badge.hidden = false;
    }

    function hideBadge() {
        const badge = document.getElementById("harryActivity");
        if (badge) badge.hidden = true;
    }

    function scheduleAmbientSound() {
        clearTimeout(soundTimer);
        if (previewName || !canShow() || !currentName || activities[currentName].silent) return;

        const range = activities[currentName].soundDelay || [15, 35];
        const delay = (range[0] + Math.random() * (range[1] - range[0])) * 1000;
        soundTimer = setTimeout(function () {
            if (
                canShow()
                && typeof playSendaActivitySound === "function"
            ) {
                playSendaActivitySound(currentName);
            }
            scheduleAmbientSound();
        }, delay);
    }

    function scheduleChange(until) {
        clearTimeout(changeTimer);
        if (previewName) return;
        const delay = Math.max(1000, until - Date.now());
        changeTimer = setTimeout(function () {
            setActivity(pickNext(), true);
        }, delay);
    }

    function setActivity(name, announceSound) {
        if (!activities[name]) return;

        currentName = name;
        const until = limitUntil(name, Date.now() + randomDuration(name));
        save(name, until);
        render();
        scheduleChange(until);
        scheduleAmbientSound();

        if (
            announceSound
            && !activities[name].silent
            && canShow()
            && typeof playSendaActivitySound === "function"
        ) {
            playSendaActivitySound(name);
        }
    }

    function restoreForIdle() {
        if (window.sendaRestoreInProgress) return;
        sessionOverride = false;
        const saved = readSaved();

        if (saved && saved.until > Date.now() && allowed(saved.name)) {
            currentName = saved.name;
            render();
            scheduleChange(limitUntil(saved.name, saved.until));
            scheduleAmbientSound();
            return;
        }

        setActivity(pickNext(), false);
    }

    function setSessionOverride(active) {
        sessionOverride = Boolean(active);

        if (sessionOverride) {
            hideBadge();
            clearTimeout(soundTimer);
        } else {
            restoreForIdle();
        }
    }

    function setPassiveOverride(active) {
        passiveOverride = Boolean(active);

        if (passiveOverride) {
            hideBadge();
            clearTimeout(soundTimer);
        } else {
            restoreForIdle();
        }
    }


    function tryPreviewSound() {
        if (!previewName || !previewSoundPending) return;
        if (typeof playSendaActivitySound !== "function") return;

        if (playSendaActivitySound(previewName)) {
            previewSoundPending = false;
            document.removeEventListener("pointerdown", tryPreviewSound);
            document.removeEventListener("keydown", tryPreviewSound);
        }
    }

    function startPreview(name, playSound) {
        if (!activities[name]) return false;

        previewName = name;
        sessionOverride = false;
        passiveOverride = false;
        currentName = name;
        clearTimeout(changeTimer);
        clearTimeout(soundTimer);
        render();

        previewSoundPending = playSound !== false && !activities[name].silent;
        if (previewSoundPending) {
            tryPreviewSound();
            document.addEventListener("pointerdown", tryPreviewSound, { passive: true });
            document.addEventListener("keydown", tryPreviewSound);
        }
        return true;
    }

    function stopPreview(reloadPage) {
        previewName = null;
        previewSoundPending = false;
        document.removeEventListener("pointerdown", tryPreviewSound);
        document.removeEventListener("keydown", tryPreviewSound);
        clearPreviewFromUrl();

        if (reloadPage !== false) {
            window.location.reload();
            return;
        }
        restoreForIdle();
    }

    function init() {
        const requestedPreview = readPreviewName();
        if (requestedPreview) {
            startPreview(requestedPreview, true);
            return;
        }

        if (typeof sessionState !== "undefined" && sessionState !== "idle") {
            sessionOverride = true;
            hideBadge();
            return;
        }
        restoreForIdle();
    }

    document.addEventListener("visibilitychange", function () {
        if (!document.hidden && !previewName && canShow()) restoreForIdle();
    });

    window.SendaActivity = {
        restoreForIdle,
        setSessionOverride,
        setPassiveOverride,
        getCurrent: function () {
            return currentName;
        },
        preview: function (name, playSound) {
            return startPreview(name || "guitar", playSound);
        },
        stopPreview: stopPreview,
        isPreview: function () {
            return Boolean(previewName);
        }
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
        init();
    }
})();
