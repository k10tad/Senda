//========================
// Senda 天気・気圧
// Open-Meteo Geocoding + Forecast
//========================

const SENDA_WEATHER_CACHE_KEY = "sendaLastWeather";
const SENDA_WEATHER_REFRESH_MS = 15 * 60 * 1000;
const SENDA_WEATHER_CACHE_MS = 30 * 60 * 1000;
let sendaWeatherRetryTimer = null;
let sendaWeatherRequest = null;
let sendaWeatherRequestLocation=null;
let sendaWeatherRetrying = false;
let sendaLastDisplayedWeatherLocation = null;
const SENDA_WEATHER_SCHEMA=2;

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

function readSendaWeatherCacheRecord(location) {
    try {
        const cached = JSON.parse(localStorage.getItem(SENDA_WEATHER_CACHE_KEY));
        const matchesLocation = cached?.locationKey === getSendaWeatherLocationKey(location);
        const age = Date.now() - Number(cached?.savedAt || 0);
        if (cached?.schema === SENDA_WEATHER_SCHEMA && cached?.current && matchesLocation && age >= 0 && age < SENDA_WEATHER_CACHE_MS) {
            return cached;
        }
    } catch (_) {}
    return null;
}

function readSendaWeatherCache(location) {
    return readSendaWeatherCacheRecord(location)?.current || null;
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
        comment: isNight ? "今日は気圧安定してるで。焦らず進めてこか。" : "ええ調子でいこか。"
    };
}

function getWeatherIcon(code) {
    const hour = new Date().getHours();
    const isNight = hour >= 18 || hour < 5;
    if (code === 0) return isNight ? "☾" : "☀";
    if (code >= 1 && code <= 3) return isNight ? "☾" : "⛅";
    if (code >= 45 && code <= 48) return "🌫";
    if (code >= 51 && code <= 67) return "🌦";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "❄";
    if (code >= 80 && code <= 99) return "🌧";
    return "☁";
}

function applyWeatherAtmosphere(code) {
    document.body.classList.remove("weather-rain", "weather-fog", "weather-snow");
    if (code >= 45 && code <= 48) document.body.classList.add("weather-fog");
    else if ((code >= 71 && code <= 77) || code === 85 || code === 86) document.body.classList.add("weather-snow");
    else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 99)) document.body.classList.add("weather-rain");
}

// Ryadom display fields: weather, feels-like, three-hour pressure change,
// UV and PM2.5. A missing value must never be rendered as a real zero.
const SENDA_WEATHER_LABELS = {
    0:"快晴",1:"晴れ",2:"一部くもり",3:"くもり",45:"霧",48:"霧氷",
    51:"弱い霧雨",53:"霧雨",55:"強い霧雨",56:"着氷性の霧雨",57:"着氷性の霧雨",
    61:"小雨",63:"雨",65:"強い雨",66:"着氷性の雨",67:"着氷性の雨",
    71:"小雪",73:"雪",75:"強い雪",77:"霧雪",80:"にわか雨",81:"にわか雨",
    82:"激しいにわか雨",85:"にわか雪",86:"強いにわか雪",95:"雷雨",96:"雷雨・雹",99:"強い雷雨・雹"
};
function sendaWeatherNumber(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function sendaPressureTrend(hourly, current) {
    const times=hourly?.time, pressures=hourly?.pressure_msl;
    if (!Array.isArray(times)||!Array.isArray(pressures)||!current?.time) return null;
    const index=times.findIndex(time=>time>=current.time);
    if(index<3) return null;
    const past=sendaWeatherNumber(pressures[index-3]);
    const now=sendaWeatherNumber(current.pressure_msl ?? current.surface_pressure);
    return past===null||now===null ? null : Number((now-past).toFixed(1));
}
function updateSendaWeatherLocation(location) {
    const city=document.getElementById("city");
    if(city) city.textContent=[location?.city,location?.prefecture].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join("・") || location?.displayName || "観測地点";
}
function renderSendaWeatherDetails(current) {
    const set=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
    const feels=sendaWeatherNumber(current?.apparent_temperature);
    const uv=sendaWeatherNumber(current?.uv_index);
    const pm=sendaWeatherNumber(current?.pm2_5);
    const delta=sendaWeatherNumber(current?.pressure_delta);
    set("sendaWeatherCondition",current ? SENDA_WEATHER_LABELS[current.weather_code] || "天気不明" : "天気を確認中");
    set("sendaFeelsLike",feels===null?"体感 --°":("体感 "+Math.round(feels)+"°"));
    set("sendaWeatherTrend",delta===null?" -- / 3h":(" "+(delta>0?"+":"")+delta.toFixed(1)+" / 3h"));
    set("sendaUvIndex",uv===null?"UV --":("UV "+uv.toFixed(0)));
    set("sendaPm25",pm===null?"PM2.5 --":("PM2.5 "+pm.toFixed(0)+" μg/m³"));
    const weatherCard=document.getElementById("weather-card");
    weatherCard?.classList.toggle("is-falling",delta!==null&&delta<=-2);
    let advice="";
    if(uv!==null&&uv>=8) advice="紫外線かなり強いで。外では肌、守っとき。";
    else if(uv!==null&&uv>=6) advice="紫外線強めやな。長いこと外おるなら気ぃつけや。";
    else if(pm!==null&&pm>=35) advice="PM2.5高めやで。目や喉が気になるなら無理せんとき。";
    else if(pm!==null&&pm>=15) advice="PM2.5ちょい高めやな。帰ったら顔洗っとき。";
    else if(delta!==null&&delta<=-2) advice="気圧下がっとるで。頭痛むなら早めに休みや。";
    return advice;
}

function renderWeather(current) {
    const temperature = document.getElementById("temperature");
    const pressure = document.getElementById("pressure");
    const humidity = document.getElementById("humidity");
    const weatherIcon = document.getElementById("weather-icon");
    const pressureLevel = document.getElementById("pressure-level");
    const weatherComment = document.getElementById("weather-comment");

    if (!temperature || !pressure || !humidity || !weatherIcon || !pressureLevel || !weatherComment) return false;

    const code = sendaWeatherNumber(current.weather_code);
    const pressureValue = sendaWeatherNumber(current.pressure_msl ?? current.surface_pressure);
    const temperatureValue = sendaWeatherNumber(current.temperature_2m);
    const humidityValue = sendaWeatherNumber(current.relative_humidity_2m);

    if (![code, pressureValue, temperatureValue].every(Number.isFinite)) {
        throw new Error("Weather data contains invalid values");
    }

    const presentation = getPressurePresentation(pressureValue);
    temperature.textContent = `${Math.round(temperatureValue)}°`;
    pressure.textContent = `気圧 ${Math.round(pressureValue)}hPa`;
    humidity.textContent = humidityValue===null ? "湿度 --%" : `湿度 ${Math.round(humidityValue)}%`;
    weatherIcon.textContent = getWeatherIcon(code);
    pressureLevel.textContent = presentation.level;
    const advice=renderSendaWeatherDetails(current);
    weatherComment.textContent = advice || presentation.comment;
    weatherComment.hidden = !weatherComment.textContent;
    applyWeatherAtmosphere(code);

    currentWeatherCode = code;
    currentPressure = pressureValue;
    return true;
}

function showWeatherUnavailable() {
    const temperature = document.getElementById("temperature");
    const pressure = document.getElementById("pressure");
    const humidity = document.getElementById("humidity");
    const weatherIcon = document.getElementById("weather-icon");
    const pressureLevel = document.getElementById("pressure-level");
    const weatherComment = document.getElementById("weather-comment");
    if (temperature) temperature.textContent = "--°";
    if (pressure) pressure.textContent = "気圧 --hPa";
    if (humidity) humidity.textContent = "湿度 --%";
    if (weatherIcon) weatherIcon.textContent = "✦";
    if (pressureLevel) pressureLevel.textContent = "気圧：再取得中";
    if (weatherComment) {weatherComment.textContent = "通信を確かめてる。ちょい待ってな。";weatherComment.hidden=false;}
    renderSendaWeatherDetails(null);
    currentWeatherCode = null;
    currentPressure = null;
    document.body.classList.remove("weather-rain", "weather-fog", "weather-snow");
}

async function loadWeather(force = false) {
        if (window.sendaRestoreInProgress) return;
    const location = typeof getSendaWeatherLocation === "function"
        ? getSendaWeatherLocation()
        : { latitude: 34.6937, longitude: 135.5023, timezone: "Asia/Tokyo" };

    const locationKey=getSendaWeatherLocationKey(location);
    if (sendaLastDisplayedWeatherLocation !== null && sendaLastDisplayedWeatherLocation !== locationKey) showWeatherUnavailable();
    sendaLastDisplayedWeatherLocation = locationKey;
    updateSendaWeatherLocation(location);
    if(sendaWeatherRequest) {
        if(sendaWeatherRequestLocation===locationKey) return sendaWeatherRequest;
        await sendaWeatherRequest;
        return loadWeather(true);
    }
    if (!force && !sendaWeatherRetrying) {
        const cachedCurrent = readSendaWeatherCache(location);
        if (cachedCurrent) {
            renderWeather(cachedCurrent);
            return true;
        }
    }

    const parameters = new URLSearchParams({
        latitude: String(location.latitude),
        longitude: String(location.longitude),
        current: "temperature_2m,apparent_temperature,weather_code,pressure_msl,relative_humidity_2m,uv_index",
        hourly:"pressure_msl", past_hours:"4",forecast_hours:"4",
        timezone: String(location.timezone || "auto")
    });
    const url = `https://api.open-meteo.com/v1/forecast?${parameters}`;
    const airParameters=new URLSearchParams({latitude:String(location.latitude),longitude:String(location.longitude),timezone:String(location.timezone||"auto"),current:"pm2_5,us_aqi"});
    const airUrl=`https://air-quality-api.open-meteo.com/v1/air-quality?${airParameters}`;
    sendaWeatherRequestLocation=locationKey;

    sendaWeatherRequest = (async () => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);

        try {
            const [response,airResponse] = await Promise.all([
                fetch(url,{cache:"no-store",signal:controller.signal}),
                fetch(airUrl,{cache:"no-store",signal:controller.signal}).catch(()=>null)
            ]);

            if (!response.ok) {
                throw new Error(`Weather request failed: ${response.status}`);
            }

            const data = await response.json();
            if (!data.current) {
                throw new Error("Weather data is missing current values");
            }

            const airData=airResponse?.ok?await airResponse.json().catch(()=>null):null;
            const current={...data.current,pressure_delta:sendaPressureTrend(data.hourly,data.current),pm2_5:sendaWeatherNumber(airData?.current?.pm2_5),us_aqi:sendaWeatherNumber(airData?.current?.us_aqi)};
            if(window.sendaRestoreInProgress || getSendaWeatherLocationKey(getSendaWeatherLocation())!==locationKey)return;
            renderWeather(current);
            sendaWeatherRetrying = false;
            localStorage.setItem(SENDA_WEATHER_CACHE_KEY, JSON.stringify({
                schema:SENDA_WEATHER_SCHEMA, savedAt: Date.now(),
                locationKey, current
            }));
            clearTimeout(sendaWeatherRetryTimer);
        } catch (error) {
            if(window.sendaRestoreInProgress || getSendaWeatherLocationKey(getSendaWeatherLocation())!==locationKey)return;
            sendaWeatherRetrying = true;
            let restored = false;
            try {
                const cached = readSendaWeatherCacheRecord(location);
                restored = Boolean(cached) && renderWeather(cached.current);
                if (restored) {
                    const comment = document.getElementById("weather-comment");
                    if (comment) {
                        const stamp = new Date(cached.savedAt).toLocaleString("ja-JP", {month:"numeric",day:"numeric",hour:"2-digit", minute:"2-digit"});
                        comment.textContent = `前回 ${stamp} の天気・通信を確かめてるで。`;
                        comment.hidden = false;
                    }
                }
            } catch (_) {}
            if (!restored) showWeatherUnavailable();
            clearTimeout(sendaWeatherRetryTimer);
            sendaWeatherRetryTimer = setTimeout(() => loadWeather(true), 20000);
            console.error("Senda weather error:", error);
        } finally {
            clearTimeout(timeout);
            sendaWeatherRequest = null;
            sendaWeatherRequestLocation = null;
        }
    })();

    return sendaWeatherRequest;
}

setInterval(loadWeather, SENDA_WEATHER_REFRESH_MS);

window.resolveSendaWeatherLocation = resolveSendaWeatherLocation;
window.clearSendaWeatherCache = clearSendaWeatherCache;
