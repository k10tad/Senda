//========================
// 作業・休憩カウントアップ
//========================

const SENDA_SESSION_KEYS = {
    date: "sendaSessionDate",
    workSeconds: "sendaWorkSeconds",
    breakSeconds: "sendaBreakSeconds",
    state: "sendaSessionState",
    lastTick: "sendaSessionLastTick"
};

let sessionState = localStorage.getItem(SENDA_SESSION_KEYS.state) || "idle";
let workSeconds = Number(localStorage.getItem(SENDA_SESSION_KEYS.workSeconds)) || 0;
let breakSeconds = Number(localStorage.getItem(SENDA_SESSION_KEYS.breakSeconds)) || 0;
let sessionLastTick = Number(localStorage.getItem(SENDA_SESSION_KEYS.lastTick)) || Date.now();
let sessionDate = localStorage.getItem(SENDA_SESSION_KEYS.date) || getTodayKey(new Date(sessionLastTick));

// message.jsとの互換用。作業中・休憩中はnull以外になる。
let timerId = null;
let todayFocusSeconds = workSeconds;
let currentWeatherCode = null;
let currentPressure = null;

const message = document.getElementById("message");
const workTime = document.getElementById("workTime");
const breakTime = document.getElementById("breakTime");
const sessionStatus = document.getElementById("sessionStatus");
const workStartButton = document.getElementById("workStart");
const workBreakButton = document.getElementById("workBreak");
const workEndButton = document.getElementById("workEnd");

function setSessionCompanionImage(state) {
    const harry = document.getElementById("harry");
    if (!harry) return;

    if (state === "idle" && window.SendaActivity) {
        window.SendaActivity.restoreForIdle();
        return;
    }

    const images = window.SENDA_IMAGES || {};
    const imageByState = {
        work: images.work || "assets/companion-work.jpg",
        break: images.break || "assets/companion-break.jpg",
        idle: images.normal || "assets/companion-welcome.jpg"
    };

    harry.src = imageByState[state] || imageByState.idle;

    if (window.SendaActivity) {
        window.SendaActivity.setSessionOverride(state !== "idle");
    }
}

function getTodayKey(now = new Date()) {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function checkNewDay(date = new Date()) {
        if (window.sendaRestoreInProgress) return;
    const nextDate = getTodayKey(date);
    if (sessionDate === nextDate) return;
    if (sessionDate) window.SendaWeekly?.recordWork?.(sessionDate, workSeconds, breakSeconds);
    const yesterday = new Date(date); yesterday.setDate(yesterday.getDate() - 1);
    localStorage.setItem("senda_yesterdayFocusSeconds", String(getTodayKey(yesterday) === sessionDate ? workSeconds : 0));
    workSeconds = 0;
    breakSeconds = 0;
    todayFocusSeconds = 0;
    sessionDate = nextDate;
}

function formatSessionTime(totalSeconds) {
    const safeSeconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const seconds = safeSeconds % 60;

    return (
        String(hours).padStart(2, "0") + ":" +
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0")
    );
}

function saveSessionState() {
        if (window.sendaRestoreInProgress) return;
    localStorage.setItem(SENDA_SESSION_KEYS.date, sessionDate);
    localStorage.setItem(SENDA_SESSION_KEYS.workSeconds, String(workSeconds));
    localStorage.setItem(SENDA_SESSION_KEYS.breakSeconds, String(breakSeconds));
    localStorage.setItem(SENDA_SESSION_KEYS.state, sessionState);
    localStorage.setItem(SENDA_SESSION_KEYS.lastTick, String(sessionLastTick));

    // 既存の独り言・起動メッセージとの互換用。
    localStorage.setItem("senda_todayFocusSeconds", String(workSeconds));
    window.SendaWeekly?.recordWork?.(sessionDate, workSeconds, breakSeconds);
}

function updateSessionDisplay() {
    if (workTime) workTime.textContent = formatSessionTime(workSeconds);
    if (breakTime) breakTime.textContent = formatSessionTime(breakSeconds);

    if (sessionStatus) {
        const labels = {
            idle: "待機中",
            work: "作業中",
            break: "休憩中"
        };

        sessionStatus.textContent = labels[sessionState] || labels.idle;
        sessionStatus.dataset.state = sessionState;
    }

    if (workStartButton) {
        workStartButton.textContent = sessionState === "break" ? "作業再開" : "作業開始";
        workStartButton.disabled = sessionState === "work";
    }

    if (workBreakButton) {
        workBreakButton.disabled = sessionState !== "work";
    }

    if (workEndButton) {
        workEndButton.disabled = sessionState === "idle";
    }
}

function applyElapsedTime() {
        if (window.sendaRestoreInProgress) return;
    const now = Date.now();
    if (sessionState === "idle" || now < sessionLastTick) {
        checkNewDay(new Date(now));
        sessionLastTick = now;
        return;
    }
    // Split elapsed time at each local midnight, including time spent with the app suspended.
    let cursor = sessionLastTick;
    while (cursor < now) {
        const day = new Date(cursor);
        checkNewDay(day);
        const midnight = new Date(day);
        midnight.setHours(24, 0, 0, 0);
        const end = Math.min(now, midnight.getTime());
        const elapsed = Math.max(0, Math.floor((end - cursor) / 1000));
        if (sessionState === "work") workSeconds += elapsed;
        else if (sessionState === "break") breakSeconds += elapsed;
        todayFocusSeconds = workSeconds;
        // Discard only the sub-second remainder at midnight, not on ordinary ticks.
        if (end === midnight.getTime()) cursor = end;
        else { cursor += elapsed * 1000; break; }
    }
    sessionLastTick = cursor;
    if (getTodayKey(new Date(now)) !== sessionDate) {
        checkNewDay(new Date(now));
        sessionLastTick = now;
    }
}

function stopSessionInterval() {
    if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
    }
}

function startSessionInterval() {
    stopSessionInterval();

    if (sessionState === "idle") return;

    timerId = setInterval(function () {
        applyElapsedTime();
        saveSessionState();
        updateSessionDisplay();
    }, 1000);
}

function startWorkSoundsSafely() {
    if (typeof unlockAudio === "function") unlockAudio();
    if (typeof startRoomSounds === "function") startRoomSounds();
    if (typeof startIdleMessages === "function") startIdleMessages();
}

function startBreakSoundsSafely() {
    if (typeof unlockAudio === "function") unlockAudio();
    if (typeof stopIdleMessages === "function") stopIdleMessages();
    if (typeof startBreakBgm === "function") startBreakBgm();
}

function stopSessionSoundsSafely() {
    if (typeof stopIdleMessages === "function") stopIdleMessages();

    if (typeof stopAllSounds === "function") {
        stopAllSounds();
        return;
    }

    if (typeof stopRoomSounds === "function") stopRoomSounds();
    if (typeof stopBreakBgm === "function") stopBreakBgm();
}

function beginWorkSession() {
    if (window.SendaStayMode?.isActive?.()) {
        window.SendaStayMode.stop({ silent: true });
    }

    applyElapsedTime();
    sessionState = "work";
    sessionLastTick = Date.now();

    setSessionCompanionImage("work");
    startWorkSoundsSafely();

    if (window.SendaVoice) {
        window.SendaVoice.play("workStart", message);
    } else if (message) {
        message.textContent = "ほな、手ぇ動かそか。逃げるんは五分だけ許したる。";
    }

    saveSessionState();
    updateSessionDisplay();
    startSessionInterval();
}

function beginBreakSession() {
    if (sessionState !== "work") return;

    applyElapsedTime();
    sessionState = "break";
    sessionLastTick = Date.now();

    setSessionCompanionImage("break");
    startBreakSoundsSafely();

    if (window.SendaVoice) {
        window.SendaVoice.play("breakStart", message);
    } else if (message) {
        message.textContent = "休憩やで。手ぇ止めへんなら、俺が没収するからな。";
    }

    saveSessionState();
    updateSessionDisplay();
    startSessionInterval();
}

function endWorkSession() {
    applyElapsedTime();
    stopSessionInterval();
    stopSessionSoundsSafely();

    sessionState = "idle";
    sessionLastTick = Date.now();
    setSessionCompanionImage("idle");
    saveSessionState();
    updateSessionDisplay();

    const workText = formatSessionTime(workSeconds);
    const breakText = formatSessionTime(breakSeconds);

    if (window.SendaVoice) {
        window.SendaVoice.play("workComplete", message);
    } else if (message) {
        message.textContent = "今日は終いや。そんな顔せんでも、もう充分やったで。";
    }

    if (sessionStatus) {
        sessionStatus.title = `今回の記録：作業 ${workText}／休憩 ${breakText}`;
    }
}

function restoreWorkSession() {
    applyElapsedTime();
    saveSessionState();
    updateSessionDisplay();

    if (sessionState === "work") {
        setSessionCompanionImage("work");
        startWorkSoundsSafely();
        startSessionInterval();
    } else if (sessionState === "break") {
        setSessionCompanionImage("break");
        startBreakSoundsSafely();
        startSessionInterval();
    }
}

if (workStartButton) {
    workStartButton.addEventListener("click", beginWorkSession);
}

if (workBreakButton) {
    workBreakButton.addEventListener("click", beginBreakSession);
}

if (workEndButton) {
    workEndButton.addEventListener("click", endWorkSession);
}

window.addEventListener("beforeunload", function () {
    applyElapsedTime();
    saveSessionState();
});

document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") {
        applyElapsedTime();
        saveSessionState();
        updateSessionDisplay();
        if (sessionState !== "idle") {
            setSessionCompanionImage(sessionState);
        }
    }
});
 

// Keep idle-day totals current without starting a work session.
setInterval(() => { if (sessionState === "idle" && sessionDate !== getTodayKey()) { applyElapsedTime(); saveSessionState(); updateSessionDisplay(); } }, 1000);
