//========================
// Senda Settings Engine
// 設定保存・地域解決・初回案内を管理する
//========================

const SENDA_SETTINGS_KEY = "sendaSettings";
const SENDA_ONBOARDING_KEY = "sendaOnboardingCompleted";
const SENDA_WEATHER_REREGISTRATION_KEY = "sendaWeatherReregistrationPromptV1";
const hadStoredSendaSettings = localStorage.getItem(SENDA_SETTINGS_KEY) !== null;
const SENDA_PREFECTURES = [
    ["hokkaido", "北海道", 43.0618, 141.3545], ["aomori", "青森県", 40.8244, 140.7400],
    ["iwate", "岩手県", 39.7036, 141.1527], ["miyagi", "宮城県", 38.2682, 140.8694],
    ["akita", "秋田県", 39.7186, 140.1024], ["yamagata", "山形県", 38.2404, 140.3633],
    ["fukushima", "福島県", 37.7503, 140.4676], ["ibaraki", "茨城県", 36.3418, 140.4468],
    ["tochigi", "栃木県", 36.5657, 139.8836], ["gunma", "群馬県", 36.3912, 139.0608],
    ["saitama", "埼玉県", 35.8569, 139.6489], ["chiba", "千葉県", 35.6046, 140.1233],
    ["tokyo", "東京都", 35.6762, 139.6503], ["kanagawa", "神奈川県", 35.4478, 139.6425],
    ["niigata", "新潟県", 37.9026, 139.0232], ["toyama", "富山県", 36.6953, 137.2113],
    ["ishikawa", "石川県", 36.5947, 136.6256], ["fukui", "福井県", 36.0652, 136.2216],
    ["yamanashi", "山梨県", 35.6642, 138.5684], ["nagano", "長野県", 36.6513, 138.1810],
    ["gifu", "岐阜県", 35.3912, 136.7223], ["shizuoka", "静岡県", 34.9769, 138.3831],
    ["aichi", "愛知県", 35.1802, 136.9066], ["mie", "三重県", 34.7303, 136.5086],
    ["shiga", "滋賀県", 35.0045, 135.8686], ["kyoto", "京都府", 35.0116, 135.7681],
    ["osaka", "大阪府", 34.6937, 135.5023], ["hyogo", "兵庫県", 34.6913, 135.1830],
    ["nara", "奈良県", 34.6851, 135.8048], ["wakayama", "和歌山県", 34.2260, 135.1675],
    ["tottori", "鳥取県", 35.5039, 134.2381], ["shimane", "島根県", 35.4723, 133.0505],
    ["okayama", "岡山県", 34.6618, 133.9350], ["hiroshima", "広島県", 34.3966, 132.4596],
    ["yamaguchi", "山口県", 34.1859, 131.4714], ["tokushima", "徳島県", 34.0658, 134.5593],
    ["kagawa", "香川県", 34.3401, 134.0434], ["ehime", "愛媛県", 33.8416, 132.7657],
    ["kochi", "高知県", 33.5597, 133.5311], ["fukuoka", "福岡県", 33.5904, 130.4017],
    ["saga", "佐賀県", 33.2494, 130.2988], ["nagasaki", "長崎県", 32.7503, 129.8777],
    ["kumamoto", "熊本県", 32.8031, 130.7079], ["oita", "大分県", 33.2382, 131.6126],
    ["miyazaki", "宮崎県", 31.9077, 131.4202], ["kagoshima", "鹿児島県", 31.5966, 130.5571],
    ["okinawa", "沖縄県", 26.2124, 127.6809]
].map(([id, label, latitude, longitude]) => ({ id, label, latitude, longitude }));

const sendaDefaultSettings = {
    userName: "きみ",
    weatherRegion: "大阪市",
    weatherLocation: {
        query: "大阪市",
        prefecture: "大阪府",
        city: "大阪市",
        displayName: "大阪市・大阪府・日本",
        latitude: 34.6937,
        longitude: 135.5023,
        timezone: "Asia/Tokyo"
    },
    idleFrequency: "normal",
    playerBirthdayMonth: null,
    playerBirthdayDay: null
};

function normalizeStoredWeatherLocation(value) {
    if (!value || !Number.isFinite(Number(value.latitude)) || !Number.isFinite(Number(value.longitude))) return null;
    return {
        query: String(value.query || value.city || value.displayName || "").trim(),
        prefecture: String(value.prefecture || "").trim(),
        city: String(value.city || "").trim(),
        displayName: String(value.displayName || value.city || value.query || "観測地点").trim(),
        latitude: Number(value.latitude),
        longitude: Number(value.longitude),
        timezone: String(value.timezone || "Asia/Tokyo")
    };
}

function isLegacyWeatherLocation(value) {
    const location = normalizeStoredWeatherLocation(value);
    return !location || location.displayName.includes("（従来設定）");
}

function migrateLegacyWeatherLocation(saved) {
    const current = normalizeStoredWeatherLocation(saved?.weatherLocation);
    if (current) return current;
    const legacy = SENDA_PREFECTURES.find(item => item.id === saved?.weatherPrefecture)
        || SENDA_PREFECTURES.find(item => item.id === "osaka");
    return {
        query: legacy.id === "osaka" ? "大阪市" : legacy.label,
        prefecture: legacy.label,
        city: legacy.id === "osaka" ? "大阪市" : "",
        displayName: legacy.id === "osaka" ? "大阪市・大阪府（従来設定）" : `${legacy.label}（従来設定）`,
        latitude: legacy.latitude,
        longitude: legacy.longitude,
        timezone: "Asia/Tokyo"
    };
}

function loadSendaSettings() {
    try {
        const saved = JSON.parse(localStorage.getItem(SENDA_SETTINGS_KEY));
        const weatherLocation = migrateLegacyWeatherLocation(saved);
        return {
            ...sendaDefaultSettings,
            ...(saved && typeof saved === "object" ? saved : {}),
            userName: String(saved?.userName || "きみ").trim() || "きみ",
            weatherRegion: String(saved?.weatherRegion || weatherLocation.query || "大阪市").trim() || "大阪市",
            weatherLocation,
            idleFrequency: ["low", "normal", "high"].includes(saved?.idleFrequency) ? saved.idleFrequency : "normal",
            playerBirthdayMonth: Number(saved?.playerBirthdayMonth) || null,
            playerBirthdayDay: Number(saved?.playerBirthdayDay) || null
        };
    } catch (_) {
        return { ...sendaDefaultSettings, weatherLocation: { ...sendaDefaultSettings.weatherLocation } };
    }
}

let sendaSettings = loadSendaSettings();
let lastSavedUserName = sendaSettings.userName;
let sendaOnboardingPending = !hadStoredSendaSettings && localStorage.getItem(SENDA_ONBOARDING_KEY) !== "true";

const userNameInput = document.getElementById("userNameInput");
const weatherRegionInput = document.getElementById("weatherRegionInput");
const weatherResolvedLocation = document.getElementById("weatherResolvedLocation");
const saveSettingsButton = document.getElementById("saveSettings");
const resetSettingsButton = document.getElementById("resetSettings");
const settingsSavedMessage = document.getElementById("settingsSavedMessage");
const playerBirthdayMonthInput = document.getElementById("playerBirthdayMonth");
const playerBirthdayDayInput = document.getElementById("playerBirthdayDay");
const clearPlayerBirthdayButton = document.getElementById("clearPlayerBirthday");
const frequencyInputs = Array.from(document.querySelectorAll('input[name="idleFrequency"]'));
const onboarding = document.getElementById("sendaOnboarding");
const onboardingForm = document.getElementById("sendaOnboardingForm");
const onboardingNameInput = document.getElementById("onboardingName");
const onboardingWeatherRegionInput = document.getElementById("onboardingWeatherRegion");
const onboardingNextButton = document.getElementById("onboardingNext");
const onboardingBackButton = document.getElementById("onboardingBack");
const onboardingSteps = Array.from(document.querySelectorAll("[data-onboarding-step]"));
const weatherReregistrationPrompt = document.getElementById("weatherReregistrationPrompt");
const weatherReregistrationLater = document.getElementById("weatherReregistrationLater");
const weatherReregistrationOpenSettings = document.getElementById("weatherReregistrationOpenSettings");

function saveSendaSettings() { if (!window.sendaRestoreInProgress) localStorage.setItem(SENDA_SETTINGS_KEY, JSON.stringify(sendaSettings)); }

function getSendaWeatherLocation() {
    return normalizeStoredWeatherLocation(sendaSettings.weatherLocation) || { ...sendaDefaultSettings.weatherLocation };
}

function getSendaUserName() { return sendaSettings.userName || "きみ"; }

function personalizeSendaText(text) {
    return typeof text === "string" ? text.replaceAll("{name}", getSendaUserName()).replaceAll("レイ", getSendaUserName()) : text;
}

function updateVisibleName(oldName, newName) {
    ["message", "sleepMessage", "alarmWakeMessage"].map(id => document.getElementById(id)).filter(Boolean).forEach(element => {
        element.textContent = (element.textContent || "").replaceAll(oldName, newName).replaceAll("レイ", newName);
    });
}

function getSendaIdleDelay(stage = "next") {
    const ranges = {
        low: { first: { min: 180000, max: 300000 }, next: { min: 420000, max: 720000 } },
        normal: { first: { min: 90000, max: 180000 }, next: { min: 180000, max: 420000 } },
        high: { first: { min: 45000, max: 90000 }, next: { min: 90000, max: 210000 } }
    };
    return ranges[sendaSettings.idleFrequency][stage];
}

function daysInBirthdayMonth(month) { return month ? new Date(2024, month, 0).getDate() : 31; }

function fillBirthdayOptions() {
    if (!playerBirthdayMonthInput || !playerBirthdayDayInput) return;
    const currentMonth = Number(playerBirthdayMonthInput.value || sendaSettings.playerBirthdayMonth || 0);
    playerBirthdayMonthInput.replaceChildren(new Option("未設定", ""));
    for (let month = 1; month <= 12; month += 1) playerBirthdayMonthInput.appendChild(new Option(`${month}月`, String(month)));
    playerBirthdayMonthInput.value = currentMonth ? String(currentMonth) : "";
    fillBirthdayDays();
}

function fillBirthdayDays() {
    if (!playerBirthdayMonthInput || !playerBirthdayDayInput) return;
    const month = Number(playerBirthdayMonthInput.value || 0);
    const selected = Number(playerBirthdayDayInput.value || sendaSettings.playerBirthdayDay || 0);
    playerBirthdayDayInput.replaceChildren(new Option("未設定", ""));
    if (month) for (let day = 1; day <= daysInBirthdayMonth(month); day += 1) playerBirthdayDayInput.appendChild(new Option(`${day}日`, String(day)));
    playerBirthdayDayInput.value = month && selected <= daysInBirthdayMonth(month) ? String(selected) : "";
    playerBirthdayDayInput.disabled = !month;
}

function renderResolvedWeatherLocation(location = getSendaWeatherLocation()) {
    if (weatherResolvedLocation) weatherResolvedLocation.textContent = `現在の観測地点：${location.displayName}`;
}

function fillSettingsForm() {
    if (userNameInput) userNameInput.value = sendaSettings.userName;
    if (weatherRegionInput) weatherRegionInput.value = sendaSettings.weatherRegion;
    renderResolvedWeatherLocation();
    fillBirthdayOptions();
    if (playerBirthdayMonthInput) playerBirthdayMonthInput.value = sendaSettings.playerBirthdayMonth ? String(sendaSettings.playerBirthdayMonth) : "";
    fillBirthdayDays();
    if (playerBirthdayDayInput) playerBirthdayDayInput.value = sendaSettings.playerBirthdayDay ? String(sendaSettings.playerBirthdayDay) : "";
    frequencyInputs.forEach(input => input.checked = input.value === sendaSettings.idleFrequency);
}

function readSettingsForm() {
    const selected = frequencyInputs.find(input => input.checked);
    return {
        userName: String(userNameInput?.value || "きみ").trim() || "きみ",
        weatherRegion: String(weatherRegionInput?.value || "").trim(),
        weatherLocation: sendaSettings.weatherLocation,
        idleFrequency: selected?.value || "normal",
        playerBirthdayMonth: Number(playerBirthdayMonthInput?.value) || null,
        playerBirthdayDay: Number(playerBirthdayDayInput?.value) || null
    };
}

function showOnboardingStep(stepName) {
    onboardingSteps.forEach(step => {
        const isActive = step.dataset.onboardingStep === stepName;
        step.classList.toggle("active", isActive);
        step.setAttribute("aria-hidden", String(!isActive));
    });
}

function openSendaOnboarding() {
    if (!onboarding || !sendaOnboardingPending) return;
    onboardingNameInput.value = "";
    if (onboardingWeatherRegionInput) onboardingWeatherRegionInput.value = sendaSettings.weatherRegion;
    showOnboardingStep("name");
    onboarding.hidden = false;
    document.body.classList.add("onboarding-open");
}

async function completeSendaOnboarding() {
    const region = String(onboardingWeatherRegionInput?.value || "").trim();
    if (region.length < 2) {
        onboardingWeatherRegionInput?.focus();
        return;
    }
    if (typeof resolveSendaWeatherLocation !== "function") return;
    const submitButton = onboardingForm?.querySelector('[type="submit"]');
    try {
        if (submitButton) submitButton.disabled = true;
        const weatherLocation = await resolveSendaWeatherLocation(region);
        const oldName = lastSavedUserName;
        sendaSettings = {
            ...sendaSettings,
            userName: String(onboardingNameInput?.value || "").trim() || "きみ",
            weatherRegion: region,
            weatherLocation
        };
        window.sendaSettings = sendaSettings;
        lastSavedUserName = sendaSettings.userName;
        sendaOnboardingPending = false;
        saveSendaSettings();
        localStorage.setItem(SENDA_ONBOARDING_KEY, "true");
        localStorage.setItem(SENDA_WEATHER_REREGISTRATION_KEY, "true");
        fillSettingsForm();
        updateVisibleName(oldName, sendaSettings.userName);
        onboarding.hidden = true;
        document.body.classList.remove("onboarding-open");
        window.dispatchEvent(new CustomEvent("senda-settings-changed", { detail: sendaSettings }));
        window.dispatchEvent(new CustomEvent("senda-onboarding-complete", { detail: sendaSettings }));
    } catch (error) {
        onboardingWeatherRegionInput?.setCustomValidity(error?.message || "地域が見つからへんかった。市区町村名を見直してな。");
        onboardingWeatherRegionInput?.reportValidity();
        onboardingWeatherRegionInput?.setCustomValidity("");
    } finally {
        if (submitButton) submitButton.disabled = false;
    }
}

function showSaved(text) {
    if (!settingsSavedMessage) return;
    settingsSavedMessage.textContent = text;
    settingsSavedMessage.classList.add("visible");
    clearTimeout(showSaved.timer);
    showSaved.timer = setTimeout(() => settingsSavedMessage.classList.remove("visible"), 2400);
}

async function commitSettings() {
    const oldName = lastSavedUserName;
    const previousRegion = sendaSettings.weatherRegion;
    const nextSettings = readSettingsForm();
    if (nextSettings.weatherRegion.length < 2) {
        showSaved("市区町村名、もう少し詳しく教えてや。");
        weatherRegionInput?.focus();
        return;
    }
    const regionChanged = nextSettings.weatherRegion !== previousRegion;
    if (regionChanged || isLegacyWeatherLocation(nextSettings.weatherLocation)) {
        if (typeof resolveSendaWeatherLocation !== "function") {
            showSaved("地域検索の準備中や。ちょい待ってな。");
            return;
        }
        try {
            if (saveSettingsButton) saveSettingsButton.disabled = true;
            showSaved("観測地点を確認してる……");
            nextSettings.weatherLocation = await resolveSendaWeatherLocation(nextSettings.weatherRegion);
        } catch (error) {
            showSaved(error?.message || "地域が見つからへんかった。市区町村名を見直してな。");
            return;
        } finally {
            if (saveSettingsButton) saveSettingsButton.disabled = false;
        }
    }
    if (window.sendaRestoreInProgress) return;
    sendaSettings = nextSettings;
    window.sendaSettings = sendaSettings;
    lastSavedUserName = sendaSettings.userName;
    saveSendaSettings();
    updateVisibleName(oldName, sendaSettings.userName);
    renderResolvedWeatherLocation(sendaSettings.weatherLocation);
    if (regionChanged && typeof clearSendaWeatherCache === "function") clearSendaWeatherCache();
    if (regionChanged && typeof loadWeather === "function") await loadWeather(true);
    showSaved("保存したで。");
    window.dispatchEvent(new CustomEvent("senda-settings-changed", { detail: sendaSettings }));
}

function resetSendaSettings() {
    const oldName = lastSavedUserName;
    sendaSettings = { ...sendaDefaultSettings, weatherLocation: { ...sendaDefaultSettings.weatherLocation } };
    window.sendaSettings = sendaSettings;
    lastSavedUserName = sendaSettings.userName;
    saveSendaSettings();
    fillSettingsForm();
    updateVisibleName(oldName, sendaSettings.userName);
    if (typeof clearSendaWeatherCache === "function") clearSendaWeatherCache();
    if (typeof loadWeather === "function") loadWeather(true);
    showSaved("初期設定に戻したで。");
}

function closeWeatherReregistrationPrompt() {
    if (weatherReregistrationPrompt) weatherReregistrationPrompt.hidden = true;
    document.body.classList.remove("weather-reregistration-open");
}

function showWeatherReregistrationPromptOnce() {
        if (window.sendaRestoreInProgress) return;
    if (!hadStoredSendaSettings || sendaOnboardingPending || !weatherReregistrationPrompt) return;
    if (localStorage.getItem(SENDA_WEATHER_REREGISTRATION_KEY) === "true") return;
    if (document.body.classList.contains("splash-active") || document.body.classList.contains("onboarding-open")) {
        setTimeout(showWeatherReregistrationPromptOnce, 500);
        return;
    }
    localStorage.setItem(SENDA_WEATHER_REREGISTRATION_KEY, "true");
    weatherReregistrationPrompt.hidden = false;
    document.body.classList.add("weather-reregistration-open");
}

saveSettingsButton?.addEventListener("click", commitSettings);
resetSettingsButton?.addEventListener("click", resetSendaSettings);
playerBirthdayMonthInput?.addEventListener("change", fillBirthdayDays);
clearPlayerBirthdayButton?.addEventListener("click", function () {
    if (playerBirthdayMonthInput) playerBirthdayMonthInput.value = "";
    fillBirthdayDays();
    sendaSettings.playerBirthdayMonth = null;
    sendaSettings.playerBirthdayDay = null;
    saveSendaSettings();
    showSaved("誕生日設定を外したで。");
    window.dispatchEvent(new CustomEvent("senda-settings-changed", { detail: sendaSettings }));
});
userNameInput?.addEventListener("keydown", event => { if (event.key === "Enter") commitSettings(); });
weatherRegionInput?.addEventListener("keydown", event => { if (event.key === "Enter") commitSettings(); });
onboardingNextButton?.addEventListener("click", () => showOnboardingStep("weather"));
onboardingBackButton?.addEventListener("click", () => showOnboardingStep("name"));
onboardingNameInput?.addEventListener("keydown", function (event) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    showOnboardingStep("weather");
});
onboardingForm?.addEventListener("submit", function (event) {
    event.preventDefault();
    completeSendaOnboarding();
});
weatherReregistrationLater?.addEventListener("click", closeWeatherReregistrationPrompt);
weatherReregistrationOpenSettings?.addEventListener("click", function () {
    closeWeatherReregistrationPrompt();
    if (typeof showSendaPage === "function") showSendaPage("settings");
    setTimeout(() => weatherRegionInput?.focus(), 120);
});

fillSettingsForm();
saveSendaSettings();

if (hadStoredSendaSettings) {
    localStorage.setItem(SENDA_ONBOARDING_KEY, "true");
    window.addEventListener("load", () => setTimeout(showWeatherReregistrationPromptOnce, 300), { once: true });
} else if (sendaOnboardingPending) {
    requestAnimationFrame(openSendaOnboarding);
}

window.sendaSettings = sendaSettings;
window.getSendaWeatherLocation = getSendaWeatherLocation;
window.getSendaUserName = getSendaUserName;
window.personalizeSendaText = personalizeSendaText;
window.isSendaOnboardingPending = () => sendaOnboardingPending;
