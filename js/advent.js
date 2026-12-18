(function () {
    'use strict';
    const data = window.SendaAdventData;
    if (!data || data.days.length !== 24) return;
    const KEY = 'sendaAdventV1';
    const $ = id => document.getElementById(id);
    let storageError = '', state = readState(), year = new Date().getFullYear();
    let selected = null, player = null, generation = 0, returnFocus = null, oldOverflow = '';
    let manualCard = false, backdropState = [], imageSource = '', lastPrompt = '';
    function readState() {
        try {
            const raw = localStorage.getItem(KEY);
            const value = raw ? JSON.parse(raw) : {years: {}, prompted: ''};
            if (!value || typeof value.years !== 'object' || Array.isArray(value.years) || !value.years) throw Error();
            storageError = "";
            return value;
        } catch (_) { storageError = '保存記録を読み込めません。既存記録を上書きせず、字幕を表示します。'; return {years: {}, prompted: ''}; }
    }
    function save() {
        if (storageError.startsWith('保存記録を読み込めません')) return false;
        try { localStorage.setItem(KEY, JSON.stringify(state)); storageError = ''; return true; }
        catch (_) { storageError = '開封状態を保存できません。この画面では読めますが、再読み込みすると失われる可能性があります。'; return false; }
    }
    // Device-local calendar date; past years remain collectible, including after New Year.
    function isUnlocked(y, day, now = new Date()) {
        return Number.isInteger(y) && Number.isInteger(day) && day >= 1 && day <= 24 &&
            (y < now.getFullYear() || (y === now.getFullYear() && now.getMonth() === 11 && day <= now.getDate()));
    }
    function visible(el) { return !!el && !el.closest('[hidden]') && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0; }
    function busy() {
        return document.hidden || (document.body.classList.contains('splash-active') || document.body.classList.contains('onboarding-open')) || !!window.SendaStayMode?.isActive?.() ||
            (typeof alarmIsRinging !== 'undefined' && alarmIsRinging) ||
            [...document.querySelectorAll('dialog[open], [aria-modal="true"], #huellaOverlay, #huellaViewer, #huellaEntryEditor, #huellaPhotoRegister, #santJordiOverlay')]
                .some(el => !el.closest('#adventDialog') && visible(el));
    }
    const visual = document.querySelector('.senda-presence-visual');
    if (visual) {
        const icon = document.createElement('button');
        icon.type = 'button'; icon.id = 'openAdventIcon'; icon.className = 'advent-icon';
        icon.setAttribute('aria-label', 'DESARMADO ANTE TIを開く');
        icon.title = 'DESARMADO ANTE TI';
        icon.innerHTML = `<svg viewBox="0 0 32 34" aria-hidden="true" focusable="false"><rect x="5" y="7" width="22" height="23" rx="4"/><path d="M10 4v6m12-6v6M5 14h22"/><text x="16" y="25" text-anchor="middle">24</text><path d="m28 1 .6 2.4L31 4l-2.4.6L28 7l-.6-2.4L25 4l2.4-.6Z"/></svg>`;
        icon.addEventListener('click', open);
        visual.append(icon);
        const invitation = document.createElement('p');
        invitation.id = 'adventInvitation'; invitation.className = 'advent-icon-invitation';
        invitation.setAttribute('role', 'status'); invitation.hidden = true;
        visual.append(invitation);
    }
    const settings = document.createElement('section');
    settings.className = 'settings-panel';
    settings.innerHTML = `<h2 lang="es">DESARMADO ANTE TI</h2><button type="button" id="openAdventSettings">カレンダーを開く</button>`;
    document.querySelector('.settings-page-shell')?.append(settings);
    const dialog = document.createElement('dialog');
    dialog.id = 'adventDialog';
    dialog.setAttribute('aria-labelledby', 'adventTitle');
    dialog.setAttribute('aria-modal', 'true');
    dialog.innerHTML = `<div class="advent-shell"><header class="advent-header"><p class="advent-kicker">SENDA · DECEMBER</p><button type="button" id="adventClose" aria-label="カレンダーを閉じる">閉じる</button></header>
    <div class="advent-scroll"><div class="advent-event-heading"><h2 id="adventTitle" lang="es">DESARMADO ANTE TI</h2><p lang="es" class="advent-subtitle">24 susurros de amor con Harry</p><p class="advent-tagline">君の前では、無防備に。</p></div><label class="advent-year">記録の年 <select id="adventYear"></select></label><p id="adventSaveStatus" role="status"></p>
    <section id="adventCalendar"><div class="advent-event-intro"><p>クリスマスまでの24日間。<br>誰にも明かさなかった男の心を、<br>ひと晩にひとつ、あなたの耳元へ。</p><p lang="en" class="advent-dates">1–24 December</p></div><p id="adventProgress"></p><div id="adventGrid" class="advent-grid"></div></section>
    <article id="adventStory" hidden><button type="button" id="adventBack">24の扉へ戻る</button><h3 id="adventDayTitle" tabindex="-1"></h3><p id="adventScene"></p><div class="advent-stage" id="adventStage" hidden><img id="adventPreviousImage" alt="" aria-hidden="true"><img id="adventImage" alt=""></div>
    <div class="advent-controls"><button type="button" id="adventPlay">音声を再生</button><button type="button" id="adventRestart">最初から</button><label>再生位置 <input id="adventSeek" type="range" min="0" max="0" step="0.1" value="0" disabled></label><output id="adventTime">0:00 / 0:00</output></div><p id="adventAudioStatus" role="status"></p>
    <div id="adventJapanese" class="advent-text" lang="ja"></div><details><summary>原文を読む</summary><div id="adventOriginal" class="advent-text"></div></details>
    <button type="button" id="adventCardButton" hidden>記念カードを開く</button><section id="adventCard" class="advent-card" hidden aria-label="クリスマスの記念カード"><p lang="es"></p><p lang="ja"></p><p class="advent-signature"></p></section></article></div></div>`;
    document.body.append(dialog);
    const card = $('adventCard');
    card.children[0].textContent = data.card.original;
    card.children[1].textContent = data.card.ja;
    card.children[2].textContent = data.card.signature;
    function registeredName() { return typeof getSendaUserName === 'function' ? getSendaUserName() : 'きみ'; }
    function personalized(text) { return String(text || '').replaceAll('{name}', registeredName()); }
    function status() { $('adventSaveStatus').textContent = storageError; }
    function years() {
        const current = new Date().getFullYear();
        const values = [...new Set([current, ...Object.keys(state.years).map(Number).filter(y => Number.isInteger(y) && y >= 1900 && y <= current)])].sort((a,b) => b-a);
        $('adventYear').replaceChildren(...values.map(y => new Option(`${y}年`, String(y))));
        if (!values.includes(year)) year = current;
        $('adventYear').value = year;
    }
    function grid() {
        const opened = Array.isArray(state.years[year]?.opened) ? state.years[year].opened : [];
        $('adventProgress').textContent = `${year}年 · ${data.days.filter(d => opened.includes(d.day)).length} / 24 開封`;
        $('adventGrid').replaceChildren(...data.days.map(d => {
            const b = document.createElement('button'), unlocked = isUnlocked(year, d.day), done = opened.includes(d.day);
            b.type = 'button'; b.className = 'advent-door'; b.dataset.day = d.day;
            b.classList.toggle('is-opened', done); b.classList.toggle('is-special', d.day === 24);
            b.disabled = !unlocked;
            const number = document.createElement('strong'), text = document.createElement('span');
            number.textContent = String(d.day).padStart(2,'0'); text.textContent = done ? '開封済み' : unlocked ? d.theme : 'まだ先の扉';
            b.append(number, text); b.setAttribute('aria-label', `12月${d.day}日 ${d.theme} ${done ? '開封済み' : unlocked ? '開ける' : 'ロック中'}`);
            b.addEventListener('click', () => showDay(d.day)); return b;
        })); status();
    }
    function stopPlayer() { generation++; if (player) { player.pause(); player.removeAttribute('src'); player.load(); player = null; } }
    function back() {
        stopPlayer(); selected = null; manualCard = false;
        $('adventStory').hidden = true; $('adventCalendar').hidden = false; dialog.classList.remove('advent-special'); grid();
        $('adventYear').disabled = false;
    }
    function open() {
        if (dialog.open || busy()) return false;
        card.children[0].textContent = `${registeredName()}へ\n${data.card.original}`;
        state = readState(); returnFocus = document.activeElement; year = new Date().getFullYear(); years(); back();
        window.SendaAdventAudio?.suspend(); window.SendaVoice?.suspendForAdvent?.();
        oldOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
        backdropState = [...document.body.children].filter(el => el !== dialog && !['SCRIPT','STYLE'].includes(el.tagName)).map(el => [el,el.inert]);
        backdropState.forEach(([el]) => {el.inert = true;});
        dialog.showModal(); $('adventClose').focus(); return true;
    }
    function close({resume = true} = {}) {
        if (!dialog.open) return;
        stopPlayer(); dialog.close(); document.body.style.overflow = oldOverflow;
        backdropState.forEach(([el,inert]) => {el.inert = inert;}); backdropState = [];
        window.SendaAdventAudio?.release(resume); window.SendaVoice?.releaseFromAdvent?.(resume);
        if (returnFocus?.isConnected && resume) returnFocus.focus();
    }
    // Keys count completed subtitle paragraphs, not audio seconds.
    const eveNarration = {
        "0": "クリスマス・イヴ。アンダルシアの海辺の家。\n\n窓の向こうには、月明かりを受けた静かな冬の海が広がっている。暖炉では薪が時折小さく爆ぜ、琥珀色の光が革張りのソファを照らしていた。\n\nハリーは吸いかけの煙草を灰皿に押しつけると、隣に座るあなたへ腕を伸ばした。",
        "2": "腰に回された大きな腕が、あなたの身体を引き寄せる。",
        "3": "いつものように口元には笑みを浮かべている。それでも、胸元のドッグタグを指先で弄ぶ仕草には、珍しく落ち着きがなかった。",
        "6": "あなたが笑うより先に、ハリーのほうが吹き出した。ひとつ咳払いをして、ようやく指がドッグタグを離れる。",
        "9": "その指が、今度はあなたの指先にそっと触れた。",
        "15": "しばらくそうして手を繋いでいた。やがてハリーは空いた手をソファの脇へ伸ばし、小さな箱をあなたの掌に載せた。",
        "16": "蓋を開けると、細い金の鎖の先に、小さなオリーブの葉がひとつ。暖炉の火が揺れるたび、細かく刻まれた葉脈に光が走る。",
        "17": "顔を上げると、ハリーは箱の中よりも、あなたの表情をよほど熱心に眺めていた。",
        "22": "葉の先を指の腹でひと撫でしてから、ハリーは金の鎖をつまみ上げた。",
        "25": "首筋にひやりと鎖が触れる。留め具を一度取り落としかけて、背中の向こうで小さく息を呑む音がした。",
        "27": "胸元に落ち着いた葉を、二人で上から覗き込む。肩に、温かい唇が触れた。",
        "29": "背中からすっぽりと抱き込まれる。耳のすぐそばで、ハリーがゆっくりと息を吐いた。",
        "33": "笑い声と一緒に、背中に触れた胸が震えた。あなたが振り向こうとすると、肩に顎を載せたまま、片方の眉を上げてみせる。",
        "38": "窓の外で、波が一度、長く引いていった。腰に回っていた腕が少し緩む。",
        "39": "身体を向けると、大きな掌があなたの頬を包んだ。火の明かりが、オリーブ色の瞳の奥で揺れている。",
        "48": "額がそっと重なった。鼻先が触れ合うほどの距離で、ハリーはまっすぐにあなたを見ていた。",
        "51": "頬を撫でていた親指が止まる。ひとつずつ、言葉を選ぶように声が低くなった。",
        "57": "頬に添えられた手にあなたが自分の手を重ねると、ハリーは目を閉じた。重ねた指の隙間に、そっと彼の指が絡む。",
        "59": "唇がゆっくりと重なる。",
        "60": "唇が離れても、額は触れたままだった。先に照れたのは、どうやらハリーのほうらしい。",
        "65": "いつもなら軽口のひとつでも続くところで、ハリーはあなたの肩に顔を埋めた。",
        "69": "薪が崩れて、小さな火の粉が舞った。二人で黙っていると、さっきまで遠かった波の音が、すぐそこまで届いた。",
        "71": "あなたが腕を広げると、ハリーはソファに横になり、あなたの胸元に頭を預けた。髪に指を通すたび、瞼がゆっくりと落ちていく。",
        "74": "ふいに顔を上げ、耳元まで唇を寄せる。",
        "75": "頬をかすめた吐息に、ほんの少し笑いが混じった。",
        "76": "ハリーの頭がふたたび腕の中に戻ってきた。やがて、胸元の小さなオリーブの葉が、二人の呼吸に合わせて静かに揺れ始めた。"
};
    function renderJapanese(entry) {
        const container = $('adventJapanese');
        const text = personalized(entry.ja);
        container.textContent = text;
        if (entry.day !== 24) return;
        const lines = text.trim().split(/\r?\n\s*\r?\n/);
        if (lines.length !== 76) return;
        const story = document.createDocumentFragment();
        function paragraph(value, kind) {
            const p = document.createElement('p');
            p.className = kind;
            p.textContent = value;
            story.append(p);
        }
        for (let i = 0; i <= lines.length; i++) {
            if (eveNarration[i]) {
                for (const part of eveNarration[i].split('\n\n')) paragraph(part, 'eve-narration');
            }
            if (i < lines.length) paragraph(lines[i], 'eve-dialogue');
        }
        container.replaceChildren(story);
    }

    function showDay(day) {
        if (!isUnlocked(year,day)) return;
        stopPlayer(); selected = data.days[day-1]; manualCard = false; imageSource = '';
        let record = state.years[year];
        if (!record || !Array.isArray(record.opened)) record = state.years[year] = {opened: []};
        if (!record.opened.includes(day)) record.opened.push(day);
        save(); status();
        $('adventCalendar').hidden = true; $('adventStory').hidden = false; $('adventYear').disabled = true;
        dialog.classList.toggle('advent-special', day === 24);
        $('adventDayTitle').textContent = `12月${day}日｜${selected.theme}`;
        $('adventScene').textContent = ''; $('adventScene').hidden = true;
        renderJapanese(selected); $('adventOriginal').textContent = personalized(selected.original);
        $('adventOriginal').lang = selected.language;
        $('adventOriginal').parentElement.open = false;
        $('adventCardButton').hidden = day !== 24; card.hidden = true;
        $('adventPlay').disabled = !selected.audio; $('adventRestart').disabled = !selected.audio;
        $('adventPlay').textContent = '音声を再生';
        $('adventSeek').disabled = true; $('adventSeek').value = 0;
        $('adventTime').textContent = '0:00 / 0:00';
        $('adventAudioStatus').textContent = selected.audio ? '' : '音声未追加';
        sync(); $('adventDayTitle').focus();
    }
    function reached(key,time) { const n = selected?.cues?.[key]; return typeof n === 'number' && Number.isFinite(n) && n >= 0 && time >= n; }
    function sync() {
        if (!selected) return;
        const time = player?.currentTime || 0, scene = reached('pendant',time) ? 'pendant' : 'hearth';
        const src = selected.images?.[scene];
        if (src !== imageSource) {
            imageSource = src;
            const img = $('adventImage'), previous = $('adventPreviousImage');
            if (img.getAttribute('src')) previous.src = img.getAttribute('src');
            else previous.removeAttribute('src');
            previous.hidden = !img.getAttribute('src');
            img.classList.remove('advent-image-arrive');
            $('adventStage').hidden = !src;
            if (src) { img.alt = scene === 'pendant' ? 'ペンダントを贈るハリー' : '暖炉のそばのハリー'; img.src = src; }
            else img.removeAttribute('src');
        }
        $('adventStage').classList.toggle('is-dark', reached('fade',time));
        card.hidden = selected.day !== 24 || !(manualCard || reached('card',time) || player?.ended);
        if (player) {
            const duration = Number.isFinite(player.duration) ? player.duration : 0;
            $('adventSeek').max = duration; $('adventSeek').disabled = !duration; $('adventSeek').value = time;
            $('adventTime').textContent = `${format(time)} / ${format(duration)}`;
            $('adventPlay').textContent = player.paused ? '音声を再生' : '一時停止';
        }
    }
    function format(sec) { sec = Math.floor(sec); return `${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`; }
    function applyVolume() {
        if (!player) return;
        player.volume = window.SendaVoice?.getVolume?.() ?? 0.92;
    }
    async function play() {
        if (!selected?.audio || !dialog.open || document.hidden) return;
        if (player && !player.paused) {player.pause(); sync(); return;}
        if (!player) {
            player = new Audio(selected.audio); player.preload = 'metadata';
            const local = player;
            ['timeupdate','loadedmetadata','seeked','pause','play','ended'].forEach(event => local.addEventListener(event, () => {if (player === local) { sync(); if(event === "ended") $("adventAudioStatus").textContent = "再生終了"; }}));
            local.addEventListener('error', () => {if(player === local) $('adventAudioStatus').textContent = '音声を読み込めませんでした。';});
        }
        if (player.error) player.load();
        if (player.ended) {player.currentTime = 0; manualCard = false;}
        applyVolume(); const local = player, run = ++generation;
        $('adventAudioStatus').textContent = '音声を読み込み中…';
        try {await local.play(); if(run !== generation || player !== local || !dialog.open || document.hidden) {local.pause(); return;}
            $('adventAudioStatus').textContent = '再生中'; sync();
        } catch (error) { if(run !== generation || player !== local) return;
            $('adventAudioStatus').textContent = error.name === 'NotAllowedError' ? '再生できません。再生ボタンをもう一度押してください。' : error.name === 'AbortError' ? '一時停止' : '音声を読み込めませんでした。';
        }
    }
    $('adventImage').addEventListener('load', () => { $('adventImage').classList.add('advent-image-arrive'); });
    $('adventImage').addEventListener('error', () => { $('adventStage').hidden = true; });
    $('adventPlay').addEventListener('click',play);
    $('adventRestart').addEventListener('click', () => {if(player) player.currentTime = 0; manualCard = false; sync(); if(!player || player.paused) play();});
    $('adventSeek').addEventListener('input',e => {if(player && Number.isFinite(player.duration)) {manualCard = false; player.currentTime = Number(e.target.value); sync();}});
    $('adventCardButton').addEventListener('click', () => {manualCard = !manualCard; sync(); if(manualCard) card.scrollIntoView({block:'nearest'});});
    $('adventBack').addEventListener('click', () => {const day = selected?.day; back(); $('adventGrid').querySelector(`[data-day="${day}"]`)?.focus();});
    $('adventClose').addEventListener('click', () => close());
    dialog.addEventListener('cancel', e => {e.preventDefault(); close();});
    $('adventYear').addEventListener('change',e => {year = Number(e.target.value); grid();});
    $('openAdventSettings').addEventListener('click',open);
    $('voiceVolume')?.addEventListener('input',applyVolume);
    document.addEventListener('visibilitychange', () => {if(document.hidden && player) {generation++; player.pause(); $('adventAudioStatus').textContent = '一時停止';} else if(dialog.open && !selected) {years(); grid();}});
    window.addEventListener('pagehide', () => {if(dialog.open) close({resume:false});});
    // Inline invitation only: no unsolicited modal, no focus movement.
    function invite() {
        if (!$('adventInvitation')) return;
        const now = new Date(), date = `${now.getFullYear()}-${now.getMonth()+1}-${now.getDate()}`;
        if (now.getMonth() !== 11) {$('adventInvitation').hidden = true; return;}
        if (dialog.open || busy() || document.body.dataset.sendaPage !== 'home') return;
        if (state.prompted === date || lastPrompt === date) return;
        $('adventInvitation').textContent = now.getDate() <= 24 ? `12月${now.getDate()}日の扉を開けられます。` : '24の扉が揃いました。まだ開けていない日の言葉も受け取れます。';
        $('adventInvitation').hidden = false; state.prompted = date; lastPrompt = date; save();
    }
    let gridDate = new Date().toDateString();
    setInterval(() => {
        invite();
        const date = new Date().toDateString();
        if (date !== gridDate && dialog.open && !selected) {years(); grid();}
        gridDate = date;
    }, 15000);
    setTimeout(invite, 10000);
    window.SendaAdvent = {open, close, isOpen: () => dialog.open, isUnlocked};
})();
