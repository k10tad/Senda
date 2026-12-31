//========================
// Senda Alarm Engine
// 時刻判定・アラーム・スヌーズだけを管理する
//========================

const SENDA_ALARM_KEYS = {
    time: "sendaAlarmTime",
    enabled: "sendaAlarmEnabled",
    lastTriggered: "sendaAlarmLastTriggered",
    snoozeUntil: "sendaAlarmSnoozeUntil"
};

const alarmTimeInput = document.getElementById("alarmTime");
const alarmEnabledInput = document.getElementById("alarmEnabled");
const saveAlarmButton = document.getElementById("saveAlarm");
const alarmStatus = document.getElementById("alarmStatus");
const alarmCountdown = document.getElementById("alarmCountdown");
const alarmRingingPanel = document.getElementById("alarmRingingPanel");
const alarmWakeMessage = document.getElementById("alarmWakeMessage");
const alarmWakeButton = document.getElementById("alarmWakeButton");
const alarmSnoozeButton = document.getElementById("alarmSnoozeButton");
　
let alarmCheckTimer = null;
let alarmIsRinging = false;
let lastAlarmGreetingIndex = -1;

function getHarryAlarmGreeting() {
    const playerName = typeof getSendaUserName === "function"
        ? getSendaUserName()
        : "きみ";
    const greetings = [
        `おはよ、${playerName}。そろそろ起きよか。`,
        `朝やで、${playerName}。ほら、目ぇ開けて。`,
        `まだ寝たい顔しとるな、${playerName}。`,
        `起きられるか、${playerName}？ 俺がおるから、ゆっくりでええ。`,
        `おはよ、${playerName}。今日も最初に会えたな。`
    ];

    const candidates = greetings
        .map((text, index) => ({ text, index }))
        .filter(item => greetings.length === 1 || item.index !== lastAlarmGreetingIndex);
    const selected = candidates[Math.floor(Math.random() * candidates.length)];
    lastAlarmGreetingIndex = selected.index;
    return selected.text;
}

function getSavedAlarmTime() {
    return localStorage.getItem(SENDA_ALARM_KEYS.time) || "07:30";
}

function isSavedAlarmEnabled() {
    return localStorage.getItem(SENDA_ALARM_KEYS.enabled) === "true";
}

function getSnoozeUntil() {
    const value = Number(localStorage.getItem(SENDA_ALARM_KEYS.snoozeUntil));
    return Number.isFinite(value) && value > 0 ? value : null;
}

function getNextAlarmDate(timeText) {
    const [hour, minute] = timeText.split(":").map(Number);
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;

    const now = new Date();
    const next = new Date();
    next.setHours(hour, minute, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    return next;
}

function formatRemaining(milliseconds) {
    const totalMinutes = Math.max(1, Math.ceil(milliseconds / 60000));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (!hours) return `あと ${minutes}分`;
    if (!minutes) return `あと ${hours}時間`;
    return `あと ${hours}時間 ${minutes}分`;
}

function getAlarmTarget() {
    return getSnoozeUntil() || getNextAlarmDate(getSavedAlarmTime())?.getTime() || null;
}

function updateAlarmPreview() {
    if (!alarmStatus || !alarmCountdown) return;

    if (!isSavedAlarmEnabled()) {
        alarmStatus.textContent = "アラームは設定されていません";
        alarmCountdown.textContent = "";
        return;
    }

    const snooze = getSnoozeUntil();
    const target = getAlarmTarget();
    alarmStatus.textContent = snooze
        ? "5分後に、もう一回起こすで。"
        : `${getSavedAlarmTime()} に起こしたる。`;
    alarmCountdown.textContent = target ? formatRemaining(target - Date.now()) : "";
}

function saveAlarmSettings() {
    const time = alarmTimeInput?.value || "07:30";
    const enabled = Boolean(alarmEnabledInput?.checked);

    localStorage.setItem(SENDA_ALARM_KEYS.time, time);
    localStorage.setItem(SENDA_ALARM_KEYS.enabled, String(enabled));
    localStorage.removeItem(SENDA_ALARM_KEYS.snoozeUntil);

    if (typeof armAlarmAudio === "function") armAlarmAudio();
    updateAlarmPreview();

    if (typeof setSleepMessages === "function") {
        setSleepMessages(enabled ? `${time}やな。ちゃんと起こしたる。` : "アラーム、外しといたで。");
    }
}

function setAlarmImage(src) {
    if (typeof setHomeImage === "function") setHomeImage(src);
    if (typeof setSleepImage === "function") setSleepImage(src);
}

function setAlarmMessage(text) {
    if (alarmWakeMessage) alarmWakeMessage.textContent = text;
    if (typeof setSleepMessages === "function") setSleepMessages(text, true);
}

function cancelActiveAlarm() {
    alarmIsRinging = false;
    if (typeof stopAlarmSound === "function") stopAlarmSound();
    document.body.classList.remove("alarm-mode");
    if (alarmRingingPanel) alarmRingingPanel.hidden = true;
}

function triggerAlarm(targetKey = null) {
    if (alarmIsRinging) return;
    alarmIsRinging = true;

    if (targetKey) localStorage.setItem(SENDA_ALARM_KEYS.lastTriggered, targetKey);
    localStorage.removeItem(SENDA_ALARM_KEYS.snoozeUntil);

    if (typeof stopSleepBgm === "function") stopSleepBgm();
    document.body.classList.remove("sleep-mode");
    document.body.classList.add("alarm-mode");
    if (alarmRingingPanel) alarmRingingPanel.hidden = false;

    const sleepingImage = window.SENDA_IMAGES?.sleeping || "assets/companion-sleep.jpg";
    setAlarmImage(sleepingImage);
    setAlarmMessage(getHarryAlarmGreeting());

    if (typeof startAlarmSound === "function") startAlarmSound();
}

function wakeFromAlarm() {
    cancelActiveAlarm();
    localStorage.removeItem(SENDA_ALARM_KEYS.snoozeUntil);

    if (typeof stopSleepRecord === "function" && sleepStartTime) {
        stopSleepRecord();
    } else {
        const morningImage = window.SENDA_IMAGES?.morning || "assets/companion-morning.jpg";
        setAlarmImage(morningImage);
        if (window.SendaVoice) {
            const line = window.SendaVoice.playWakeUp(alarmWakeMessage);
            if (line) setAlarmMessage(line.subtitle);
        } else {
            const name = getSendaUserName();
            setAlarmMessage(`おはよ、${name}。ほら、起きるん手伝ったる。`);
        }
    }
    updateAlarmPreview();
}

function snoozeAlarm() {
    cancelActiveAlarm();
    localStorage.setItem(
        SENDA_ALARM_KEYS.snoozeUntil,
        String(Date.now() + 5 * 60 * 1000)
    );

    document.body.classList.add("sleep-mode");
    const sleepingImage = window.SENDA_IMAGES?.sleeping || "assets/companion-sleep.jpg";
    setAlarmImage(sleepingImage);
    const playerName = typeof getSendaUserName === "function" ? getSendaUserName() : "きみ";
    setAlarmMessage(`あと5分な、${playerName}。その間だけ、もう一回寝ぇ。`);
    if (typeof startSleepBgm === "function") startSleepBgm();
    updateAlarmPreview();
}

// A suspended PWA cannot ring on schedule. On returning, allow a five-minute grace.
const SENDA_ALARM_GRACE_MS = 5 * 60 * 1000;
function pendingAlarm(now = new Date()) {
    if (!isSavedAlarmEnabled() || alarmIsRinging) return null;
    const sleepStartedAt = Number(localStorage.getItem("sendaSleepStartedAt"));
    if (!sleepStartedAt) return null;
    const snooze = getSnoozeUntil();
    if (snooze) {
        if (now.getTime() >= snooze && now.getTime() - snooze <= SENDA_ALARM_GRACE_MS) return { key: null };
        if (now.getTime() > snooze + SENDA_ALARM_GRACE_MS) localStorage.removeItem(SENDA_ALARM_KEYS.snoozeUntil);
        else return null;
    }
    const [hour, minute] = getSavedAlarmTime().split(":").map(Number);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) return null;
    const target = new Date(now);
    target.setHours(hour, minute, 0, 0);
    if (target > now) target.setDate(target.getDate() - 1);
    const delay = now.getTime() - target.getTime();
    if (delay > SENDA_ALARM_GRACE_MS || target.getTime() - sleepStartedAt < 60000) return null;
    const key = `${target.getFullYear()}-${target.getMonth()}-${target.getDate()}-${target.getHours()}-${target.getMinutes()}`;
    return localStorage.getItem(SENDA_ALARM_KEYS.lastTriggered) !== key ? { key } : null;
}
function shouldTriggerAlarm() { return Boolean(pendingAlarm()); }

function checkAlarm() {
    if (window.sendaRestoreInProgress) return;
    const pending = pendingAlarm();
    if (pending) triggerAlarm(pending.key);
    updateAlarmPreview();
}

function loadAlarmSettings() {
    if (alarmTimeInput) alarmTimeInput.value = getSavedAlarmTime();
    if (alarmEnabledInput) alarmEnabledInput.checked = isSavedAlarmEnabled();
    clearInterval(alarmCheckTimer);
    alarmCheckTimer = setInterval(checkAlarm, 1000);
    checkAlarm();
}

if (saveAlarmButton) saveAlarmButton.addEventListener("click", saveAlarmSettings);
if (alarmWakeButton) alarmWakeButton.addEventListener("click", wakeFromAlarm);
if (alarmSnoozeButton) alarmSnoozeButton.addEventListener("click", snoozeAlarm);

document.addEventListener("visibilitychange", () => { if (!document.hidden) checkAlarm(); });
window.addEventListener("pageshow", checkAlarm);
loadAlarmSettings();
