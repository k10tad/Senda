//========================
// Senda 天気・気圧
// Open-Meteo Geocoding + Forecast
//========================

const SENDA_WEATHER_CACHE_KEY = "sendaLastWeather";
const SENDA_WEATHER_REFRESH_MS = 15 * 60 * 1000;
const SENDA_WEATHER_CACHE_MS = 30 * 60 * 1000;
let sendaWeatherRetryTimer = null;
let sendaWeatherRequest = null;

function normalizeSendaRegionQuery(region) {
    return String(region || "").trim().replace(/\s+/g, " ");
}

function normalizeSendaPlaceName(value) {
    return String(value || "").trim().replace(/[市区町村都道府県]$/, "").toLocaleLowerCase("ja");
}

async function resolveSendaWeatherLocation(region) {
    const query = normalizeSendaRegionQuery(region);
    if (query.length < 2) throw new Error("地域名、もう少し詳しく教えてや。");

    const parameters = new URLSearchParams({ name: query, count: "10", language: "ja", format: "json" });
    if (/[ぁ-んァ-ヶ一-龠々]/.test(query)) parameters.set("countryCode", "JP");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${parameters}`, {
            cache: "no-store",
            signal: controller.signal
        });
        if (!response.ok) throw new Error("地域を確認できへんかった。もう一回試してな。");

        const data = await response.json();
        const candidates = Array.isArray(data.results) ? data.results : [];
        const normalizedQuery = normalizeSendaPlaceName(query);
        const place = candidates.find(candidate => normalizeSendaPlaceName(candidate.name) === normalizedQuery)
            || candidates.find(candidate => normalizeSendaPlaceName(candidate.admin1) === normalizedQuery)
            || candidates[0];
        if (!place) throw new Error("地域が見つからへんかった。市区町村名で試してな。");

        const names = [place.name, place.admin1, place.country]
            .filter(Boolean)
            .filter((value, index, values) => values.indexOf(value) === index);
        return {
            query,
            prefecture: String(place.admin1 || ""),
            city: String(place.name || query),
            displayName: names.join("・") || query,
            latitude: Number(place.latitude),
            longitude: Number(place.longitude),
            timezone: String(place.timezone || "auto")
        };
    } catch (error) {
        if (error?.name === "AbortError") throw new Error("地域の確認に時間かかってるわ。通信を確かめてな。");
        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

function getSendaWeatherLocationKey(location) {
    return `${Number(location.latitude).toFixed(4)},${Number(location.longitude).toFixed(4)}`;
}

function readSendaWeatherCache(location) {
    try {
        const cached = JSON.parse(localStorage.getItem(SENDA_WEATHER_CACHE_KEY));
        const matchesLocation = !cached?.locationKey || cached.locationKey === getSendaWeatherLocationKey(location);
        if (cached?.current && matchesLocation && Date.now() - Number(cached.savedAt || 0) < SENDA_WEATHER_CACHE_MS) {
            return cached.current;
        }
    } catch (_) {}
    return null;
}

function clearSendaWeatherCache() {
    localStorage.removeItem(SENDA_WEATHER_CACHE_KEY);
}

function getPressurePresentation(pressureValue) {
    const hour = new Date().getHours();
    const isNight = hour >= 18 || hour < 5;
    if (pressureValue <= 1005) return { level: "気圧：低め", comment: "今日は低めやわ。無理せんとゆっくり進めや。" };
    if (pressureValue >= 1017) return {
        level: "気圧：高め",
        comment: isNight ? "今日は気圧高めやな、そんでも夜更かしはほどほどにな。" : "今日は調子が出そうやな。"
    };
    return {
        level: "気圧：安定",
        comment: isNight ? "今日は気圧安定してるで。焦らず進めてこか。" : "いいペースで進めよう。"
    };
}

function getWeatherIcon(code) {
    const hour = new Date().getHours();
    const isNight = hour >= 18 || hour < 5;
    if (code === 0) return isNight ? "☾" : "☀";
    if (code >= 1 && code <= 3) return isNight ? "☾" : "⛅";
    if (code >= 45 && code <= 48) return "🌫";
    if (code >= 51 && code <= 67) return "🌦";
    if (code >= 71 && code <= 77) return "❄";
    if (code >= 80 && code <= 99) return "🌧";
    return "☁";
}

function applyWeatherAtmosphere(code) {
    document.body.classList.remove("weather-rain", "weather-fog", "weather-snow");
    if (code >= 45 && code <= 48) document.body.classList.add("weather-fog");
    else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 99)) document.body.classList.add("weather-rain");
    else if (code >= 71 && code <= 77) document.body.classList.add("weather-snow");
}

function renderWeather(current) {
    const temperature = document.getElementById("temperature");
    const pressure = document.getElementById("pressure");
    const humidity = document.getElementById("humidity");
    const weatherIcon = document.getElementById("weather-icon");
    const pressureLevel = document.getElementById("pressure-level");
    const weatherComment = document.getElementById("weather-comment");
    if (!temperature || !pressure || !humidity || !weatherIcon || !pressureLevel || !weatherComment) return false;

    const code = Number(current.weather_code);
    const pressureValue = Number(current.pressure_msl ?? current.surface_pressure);
    const temperatureValue = Number(current.temperature_2m);
    const humidityValue = Number(current.relative_humidity_2m);
    if (![code, pressureValue, temperatureValue, humidityValue].every(Number.isFinite)) {
        throw new Error("Weather data contains invalid values");
    }

    const presentation = getPressurePresentation(pressureValue);
    temperature.textContent = `${Math.round(temperatureValue)}℃`;
    pressure.textContent = `${pressureValue.toFixed(1)} hPa`;
    humidity.textContent = `湿度 ${Math.round(humidityValue)}%`;
    weatherIcon.textContent = getWeatherIcon(code);
    pressureLevel.textContent = presentation.level;
    weatherComment.textContent = presentation.comment;
    applyWeatherAtmosphere(code);
    currentWeatherCode = code;
    currentPressure = pressureValue;
    return true;
}

function showWeatherUnavailable() {
    const values = {
        temperature: "--℃", pressure: "---- hPa", humidity: "湿度 --%",
        "weather-icon": "✦", "pressure-level": "気圧：再取得中",
        "weather-comment": "通信を確かめてる。ちょい待ってな。"
    };
    Object.entries(values).forEach(([id, text]) => {
        const element = document.getElementById(id);
        if (element) element.textContent = text;
    });
    document.body.classList.remove("weather-rain", "weather-fog", "weather-snow");
}

async function loadWeather(force = false) {
    if (sendaWeatherRequest) return sendaWeatherRequest;
    const location = typeof getSendaWeatherLocation === "function"
        ? getSendaWeatherLocation()
        : { latitude: 34.6937, longitude: 135.5023, timezone: "Asia/Tokyo" };

    if (!force) {
        const cachedCurrent = readSendaWeatherCache(location);
        if (cachedCurrent) {
            renderWeather(cachedCurrent);
            return true;
        }
    }

    const parameters = new URLSearchParams({
        latitude: String(location.latitude),
        longitude: String(location.longitude),
        current: "temperature_2m,weather_code,pressure_msl,relative_humidity_2m",
        timezone: String(location.timezone || "auto"),
        forecast_days: "1"
    });
    const url = `https://api.open-meteo.com/v1/forecast?${parameters}`;

    sendaWeatherRequest = (async () => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        try {
            const response = await fetch(url, { cache: "no-store", signal: controller.signal });
            if (!response.ok) throw new Error(`Weather request failed: ${response.status}`);
            const data = await response.json();
            if (!data.current) throw new Error("Weather data is missing current values");
            renderWeather(data.current);
            localStorage.setItem(SENDA_WEATHER_CACHE_KEY, JSON.stringify({
                savedAt: Date.now(),
                locationKey: getSendaWeatherLocationKey(location),
                current: data.current
            }));
            clearTimeout(sendaWeatherRetryTimer);
        } catch (error) {
            let restored = false;
            try {
                const cached = JSON.parse(localStorage.getItem(SENDA_WEATHER_CACHE_KEY));
                const matchesLocation = !cached?.locationKey || cached.locationKey === getSendaWeatherLocationKey(location);
                restored = Boolean(cached?.current) && matchesLocation && renderWeather(cached.current);
            } catch (_) {}
            if (!restored) showWeatherUnavailable();
            clearTimeout(sendaWeatherRetryTimer);
            sendaWeatherRetryTimer = setTimeout(loadWeather, 20000);
            console.error("Senda weather error:", error);
        } finally {
            clearTimeout(timeout);
            sendaWeatherRequest = null;
        }
    })();
    return sendaWeatherRequest;
}

setInterval(loadWeather, SENDA_WEATHER_REFRESH_MS);
window.resolveSendaWeatherLocation = resolveSendaWeatherLocation;
window.clearSendaWeatherCache = clearSendaWeatherCache;
