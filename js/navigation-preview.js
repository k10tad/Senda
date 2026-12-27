/* Senda navigation prototype. Existing feature scripts, saved-record schema,
   and media are kept intact. The app retains its existing browser storage. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const q = (s, r=document) => r.querySelector(s);
  const body = document.body;
  body.classList.add('senda-navigation-preview');
  const pages = $('appPages');
  const home = $('homePage');
  const dashboard = q('.senda-dashboard', home);
  const brandMark = q('.orion-mark', dashboard);
  const brandName = q('h1', dashboard);
  const oldNav = q('.bottom-nav');
  const living = q('[data-page-target="home"]',oldNav);
  const bedroom = q('[data-page-target="sleep"]',oldNav);
  const settingsNav = q('[data-page-target="settings"]',oldNav);
  const weather = $('weather-card');
  const weatherPlace = q('.home-context',dashboard);
  const session = q('.session-card', dashboard);
  const settingsPage = $('settingsPage');
  // One header for both rooms. Move the actual nodes so their IDs, events and
  // current weather/clock rendering remain connected to the original code.
  const header = document.createElement('header');
  header.className = 'senda-preview-header';
  header.innerHTML = '<div class="senda-preview-topbar"><div class="senda-preview-brand"><div class="senda-preview-brand-mark"></div><div class="senda-preview-name"></div></div><div class="senda-preview-time"><div id="clock" aria-label="現在時刻">--:--:--</div></div></div><nav class="senda-room-tabs" aria-label="部屋の切り替え"></nav><div class="senda-weather-slot"></div>';
  q('.senda-preview-brand-mark',header).innerHTML='<svg class="senda-brand-olive" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 27C14 21 19 13 28 4 M12 21C4 20 4 12 7 10 Q15 15 12 21 M19 14Q10 10 16 5 Q22 8 19 14 M20 13Q23 5 30 7 Q29 15 20 13 M15 19Q24 15 27 20 Q20 26 15 19"/></svg>';
  q('.senda-preview-name',header).append(brandName);
  brandMark?.remove();
  const tabbar=q('.senda-room-tabs',header);
  tabbar.append(living,bedroom);
  const weatherSlot=q('.senda-weather-slot',header);
  // Match Ryadom's strip exactly: location inside the card at left, temperature
  // at right, details beneath. Date belongs with the clock, not the weather.
  if(weatherPlace) {
    const date=q('#date',weatherPlace);
    if(date) q('.senda-preview-time',header).append(date);
    weatherPlace.querySelector('[aria-hidden="true"]')?.remove();
    weatherPlace.className='senda-weather-location';
    weather.prepend(weatherPlace);
  }
  q('.home-brand',dashboard)?.remove();
  weatherSlot.append(weather);
  const weatherDetails=document.createElement('div');
  weatherDetails.id='sendaWeatherDetails';
  weatherDetails.className='senda-weather-details';
  weatherDetails.innerHTML='<span id="sendaWeatherCondition">天気を確認中</span><span id="sendaFeelsLike">体感 --°</span><span class="senda-pressure-combined"><span id="sendaWeatherTrend"> -- / 3h</span></span><span id="sendaUvIndex">UV --</span><span id="sendaPm25">PM2.5 --</span>';
  q('.senda-pressure-combined',weatherDetails).prepend(q('#pressure',weather));
  // Humidity remains available in the weather settings without crowding the strip.
  const humidity=q('#humidity',weather);
  if(humidity) {humidity.classList.add('senda-weather-settings-humidity');q('[aria-labelledby="weatherSettingsTitle"]',settingsPage).append(humidity);}
  for(const id of ['weather-icon','pressure-level'])q('#'+id,weather).hidden=true;
  weather.append(weatherDetails);
  weather.setAttribute('role','button');
  weather.setAttribute('tabindex','0');
  weather.setAttribute('aria-label','天気・地域設定を開く');
  pages.before(header);
  const updateClock=()=>{ $('clock').textContent=new Date().toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}); };
  updateClock();setInterval(updateClock,1000);

  const makeDialog = (id,title,subtitle) => {
    const dialog=document.createElement('dialog');
    dialog.id=id;
    dialog.className='senda-preview-sheet';
    dialog.innerHTML='<div class="senda-preview-sheet-body"><div class="senda-sheet-grip" aria-hidden="true"></div><header class="senda-sheet-header"><div><div class="senda-sheet-kicker">'+subtitle+'</div><h2>'+title+'</h2></div><button class="senda-sheet-close" type="button" aria-label="閉じる">×</button></header><div class="senda-sheet-content"></div></div>';
    dialog.setAttribute('aria-label',title);
    const close = () => { if(dialog.open) dialog.close(); };
    q('.senda-sheet-close',dialog).addEventListener('click',close);
    dialog.addEventListener('click', e=>{ if(e.target===dialog) close(); });
    dialog.addEventListener('close',()=> {
      if(!document.querySelector('.senda-preview-sheet[open]')) {
        body.classList.remove('senda-preview-sheet-open');
        document.querySelectorAll('[data-preview-sheet],#sendaAlarmLauncher').forEach(b=>b.classList.remove('active'));
      }
    });
    body.append(dialog);
    return {dialog, content:q('.senda-sheet-content',dialog), close};
  };
  let currentSheet=null;
  const showSheet = (sheet,launcher) => {
    if (currentSheet?.dialog.open && currentSheet!==sheet) {
      document.querySelectorAll('[data-preview-sheet],#sendaAlarmLauncher').forEach(b=>b.classList.remove('active'));
      currentSheet.close();
    }
    currentSheet=sheet;
    if (!sheet.dialog.open) sheet.dialog.showModal();
    body.classList.add('senda-preview-sheet-open');
    if(launcher) launcher.classList.add('active');
    sheet.dialog.scrollTop=0;
    sheet.content.scrollTop=0;
  };
  const work = makeDialog('sendaWorkSheet','作業・休憩','WORK SESSION');
  const workFrame=document.createElement('div');
  workFrame.className='senda-dashboard senda-work-frame';
  workFrame.append(session);
  work.content.append(workFrame);
  const weekly=document.createElement('button');
  weekly.type='button';
  weekly.className='senda-preview-weekly';
  weekly.textContent='週間の記録を見る';
  weekly.addEventListener('click',() => {
    work.close();
    if(typeof window.SendaWeekly?.openPreview==='function') window.SendaWeekly.openPreview();
  });
  work.content.append(weekly);
  const workSummary=document.createElement('button');
  workSummary.type='button';
  workSummary.className='senda-preview-work-summary';
  workSummary.innerHTML='<span class="senda-preview-work-symbol" aria-hidden="true">◷</span><span><strong>Work Session</strong><small id="previewWorkStatus">待機中</small></span><span id="previewWorkTime">00:00:00</span>';
  dashboard.append(workSummary);
  const reflectWork = () => {
    $('previewWorkStatus').textContent=$('sessionStatus').textContent;
    $('previewWorkTime').textContent=$('workTime').textContent;
  };
  const sessionObserver=new MutationObserver(reflectWork);
  for (const id of ['sessionStatus','workTime','breakTime']) sessionObserver.observe($(id),{childList:true,characterData:true,subtree:true});
  reflectWork();
  // Keep the original alarm controls and storage, but put them in a compact sheet.
  const alarm = makeDialog('sendaAlarmSheet','起床アラーム','DESPERTADOR');
  const alarmPanel=q('.alarm-panel');
  const alarmLauncher=document.createElement('button');
  alarmLauncher.id='sendaAlarmLauncher'; alarmLauncher.type='button';
  alarmLauncher.className='senda-alarm-launcher';
  alarmLauncher.setAttribute('aria-label','起床アラームの設定を開く');
  alarmLauncher.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="17" r="10"/><path d="M16 10v7l4 2M8 7l-3 4m19-4 3 4M9 26l-2 3m16-3 2 3"/><circle cx="16" cy="17" r="1"/></svg><span><strong>Despertador</strong><small>目覚まし</small></span><span id="sendaAlarmSummary">OFF</span>';
  alarmPanel.before(alarmLauncher);
  alarm.content.append(alarmPanel);
  q('.sleep-label',alarmPanel).hidden=true;
  $('alarmTitle').classList.add('senda-preview-hide-heading');
  const reflectAlarm=()=>{
    const enabled=localStorage.getItem('sendaAlarmEnabled')==='true';
    const ringing=!$('alarmRingingPanel').hidden;
    const snooze=Number(localStorage.getItem('sendaAlarmSnoozeUntil'))>Date.now();
    $('sendaAlarmSummary').textContent=ringing?'起床':enabled?(snooze?'あと5分':localStorage.getItem('sendaAlarmTime')||'07:30'):'OFF';
    alarmLauncher.classList.toggle('is-armed',enabled);
    alarmLauncher.classList.toggle('is-ringing',ringing);
  };
  alarmLauncher.addEventListener('click',()=>showSheet(alarm,alarmLauncher));
  new MutationObserver(reflectAlarm).observe($('alarmStatus'),{childList:true,subtree:true});
  new MutationObserver(()=>{
    reflectAlarm();
    if(!$('alarmRingingPanel').hidden){
      showSheet(alarm,alarmLauncher);
      $('alarmWakeButton').focus({preventScroll:true});
    }else if(alarm.dialog.open) alarm.close();
  }).observe($('alarmRingingPanel'),{attributes:true,attributeFilter:['hidden']});
  $('saveAlarm').addEventListener('click',()=>setTimeout(()=>{reflectAlarm();if($('alarmRingingPanel').hidden)alarm.close();},0));
  alarm.dialog.addEventListener('cancel',e=>{if(!$('alarmRingingPanel').hidden)e.preventDefault();});
  q('.senda-sheet-close',alarm.dialog).addEventListener('click',e=>{if(!$('alarmRingingPanel').hidden){e.stopImmediatePropagation();e.preventDefault();}},true);
  alarm.dialog.addEventListener('click',e=>{if(e.target===alarm.dialog&&!$('alarmRingingPanel').hidden)e.stopImmediatePropagation();},true);
  reflectAlarm();
  const settings = makeDialog('sendaSettingsSheet','Settings','SENDA');
  settingsPage.classList.remove('app-page');
  settingsPage.classList.add('senda-preview-settings-content');
  settingsPage.removeAttribute('aria-hidden');
  // Preserve original panel IDs and handlers, but close back to the current room.
  q('.settings-page-header',settingsPage).classList.add('senda-preview-hide-heading');
  const settingsBack=q('[data-go-page="home"]', settingsPage);
  settingsBack.removeAttribute('data-go-page');
  settingsBack.textContent='閉じる';
  settingsBack.addEventListener('click', settings.close);
  settings.content.append(settingsPage);
  // These original features display their own overlays. Close the top-layer
  // settings sheet before invoking them, so neither overlay is hidden behind it.
  settingsPage.addEventListener('click',e=>{
    if(e.target.closest('.senda-jordi-settings-button,#openAdventSettings')) settings.close();
  },true);
  const navButton=(label,aria,icon,action) => {
    const b=document.createElement('button');
    b.type='button';
    b.className='nav-button';
    b.setAttribute('aria-label',aria);
    b.innerHTML=icon+'<span class="nav-label">'+label+'</span>';
    b.addEventListener('click',()=>action(b));
    return b;
  };
  const svg=(markup,extra='')=>'<svg class="nav-icon '+extra+'" viewBox="0 0 36 28" aria-hidden="true">'+markup+'</svg>';
  const huella=navButton('Huella','Huellaを開く',svg('<path d="M3 5 12 2 24 6 33 3 V23 L24 26 12 22 3 25Z M12 2V22 M24 6V26"/><path d="M7 18 10 15 17 18 22 12 29 10" stroke-dasharray="2 2"/><circle cx="7" cy="18" r="1.6"/><path d="M29 10C25 6 27 3 29 3s4 3 0 7Z" transform="translate(0 1.5)"/>'),()=>$('openHuella').click());
  const dime=navButton('Dime','Dimeを開く',svg('<path d="M3 8 Q3 5 7 5 H29 Q33 5 33 9 V18 Q33 22 29 22 H14 L8 26 V22 H7 Q3 22 3 18 Z M12 14 H12.1 M18 14 H18.1 M24 14 H24.1"/><circle cx="12" cy="14" r="1.2"/><circle cx="18" cy="14" r="1.2"/><circle cx="24" cy="14" r="1.2"/>'),()=>$('openDime').click());
  const workNav=navButton('Work','作業・休憩パネルを開く',svg('<circle cx="18" cy="14" r="10"/><path d="M18 7 V14 L23 17 M18 1 V3 M18 25 V27"/>','nav-icon-compass'),b=>showSheet(work,b));
  workNav.dataset.previewSheet='work';
  living.innerHTML=svg('<path d="M19 6 27 9 Q30 10 29 13 L25 24 Q24 26 21 25 L18 24 M12 9 Q8 6 11 3 Q16 -1 21 5 L22 8"/><g transform="rotate(-23 15 15)"><rect x="8" y="5" width="14" height="21" rx="3.2"/><circle cx="15" cy="9" r="1.4"/><path d="M11.5 15h7 M11.5 19h7"/></g>')+'<span>Living</span>';
  bedroom.innerHTML=svg('<path d="M24 4 A11 11 0 1 0 28 21 A9 9 0 0 1 24 4Z"/><path d="M31 5v5m-2.5-2.5h5"/>')+'<span>Bedroom</span>';
  settingsNav.innerHTML=svg('<circle cx="18" cy="14" r="10"/><path d="M18 6 21 12 18 22 15 16 Z M18 1v3 M18 24v3 M5 14h3 M28 14h3"/>')+'<span class="nav-label">Settings</span>';
  settingsNav.removeAttribute('data-page-target');
  settingsNav.dataset.previewSheet='settings';
  settingsNav.addEventListener('click',()=>showSheet(settings,settingsNav));
  window.openSendaSettings=()=>showSheet(settings,settingsNav);
  oldNav.replaceChildren(huella,dime,workNav,settingsNav);
  oldNav.setAttribute('aria-label','Sendaの機能');
  workSummary.addEventListener('click',()=>showSheet(work,workNav));
  weather.addEventListener('click',()=>showSheet(settings,settingsNav));
  weather.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key===' '){e.preventDefault();showSheet(settings,settingsNav);} });
  const rail=q('.senda-side-rail');
  const portrait=q('.senda-presence-visual',home);
  if(rail&&portrait) portrait.append(rail);
  // Huella and Dime keep their original ID, markup and all functions. The
  // dock adds quick access, and an overlay observer updates selected state.
  const overlayState=()=> {
    huella.classList.toggle('active',!$('huellaOverlay').hidden);
    dime.classList.toggle('active',$('dimeOverlay').open||$('dimeOverlay').classList.contains('is-fallback-open'));
  };
  const overlayObserver=new MutationObserver(overlayState);
  overlayObserver.observe($('huellaOverlay'),{attributes:true,attributeFilter:['hidden']});
  overlayObserver.observe($('dimeOverlay'),{attributes:true,attributeFilter:['open','class']});
  const roomState=()=> {
    for(const b of [living,bedroom]) b.setAttribute('aria-pressed', String(b.dataset.pageTarget===body.dataset.sendaPage));
  };
  new MutationObserver(roomState).observe(body,{attributes:true,attributeFilter:['data-senda-page']});
  roomState();
  // The original launch controls stay in the DOM for existing module listeners;
  // their visible shortcuts are now exclusively in the bottom navigation.
  for (const id of ['openHuella','openDime']) {
    const original=$(id);
    original.hidden=true;
    original.setAttribute('aria-hidden','true');
  }

  // Third notebook tab: a place for the existing seasonal archives and future
  // commemorative events. No storage keys, histories, or event engines change.
  const journal=q('.huella-journal');
  const archiveTab=document.createElement('button');
  archiveTab.id='huellaEventsTab'; archiveTab.type='button';
  archiveTab.innerHTML='<span lang="es">Efemérides</span><small>記念日</small>';
  archiveTab.setAttribute('role','tab');archiveTab.setAttribute('aria-selected','false');
  q('.huella-mode-tabs',journal).append(archiveTab);
  const archive=document.createElement('section');
  archive.id='huellaEventsPanel';archive.className='senda-efemerides';archive.hidden=true;
  archive.setAttribute('role','tabpanel');
  archive.setAttribute('aria-label','Efemérides 記念日の記録');
  archive.innerHTML='<header class="efemerides-header"><span lang="es">EFEMÉRIDES</span><h3>記念日の記録</h3><p>忘れたくない日、ここに残しとこか。</p></header><div class="efemerides-list" id="huellaEventsList"></div>';
  $('huellaCalendarPanel').after(archive);
  const renderDialogueArchive=()=>{
    const year=$('sendaEventYear'), records=$('sendaEventRecords');
    if(!year || !records || typeof window.getSendaEventArchive!=='function')return;
    // Rebuild the allowed years whenever the archive is opened. The start
    // date may have been corrected in Settings since the last visit.
    const start=window.getSendaEventArchiveStart();
    const nowYear=new Date().getFullYear();
    const allowed=[];
    for(let y=nowYear;y>=start.getFullYear();y--)allowed.push(String(y));
    const previous=year.value;
    if(JSON.stringify([...year.options].map(o=>o.value))!==JSON.stringify(allowed)){
      year.replaceChildren();
      for(const y of allowed){const option=document.createElement('option');option.value=y;option.textContent=y+'年';year.append(option);}
      if(allowed.includes(previous))year.value=previous;
    }
    const period=$('sendaEventPeriod');
    if(period)period.textContent=start.toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric'})+'から今日まで';
    const entries=window.getSendaEventArchive(Number(year.value));
    records.replaceChildren();
    const selectedYear=Number(year.value);
    const now=new Date();
    const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    const adventDays=(window.SendaAdventData?.days||[]).filter(day=>{
      const date=new Date(selectedYear,11,day.day);
      return day.audio&&date>=start&&date<=today&&window.SendaAdvent?.isUnlocked(selectedYear,day.day,now);
    });
    if(!entries.length&&!adventDays.length){records.textContent='この年の記録はまだないで。';return;}
    for(const entry of entries){
      const detail=document.createElement('details');
      detail.className='senda-event-dialogue';
      const summary=document.createElement('summary');
      const date=document.createElement('span');date.className='senda-event-record-date';
      date.textContent=String(entry.month).padStart(2,'0')+'.'+String(entry.day).padStart(2,'0');
      const name=document.createElement('span');name.textContent=entry.name;
      const count=document.createElement('small');count.textContent=entry.groups.reduce((n,g)=>n+g.lines.length,0)+'件';
      summary.append(date,name,count);detail.append(summary);
      for(const group of entry.groups){
        const block=document.createElement('section');block.className='senda-event-phase';
        const title=document.createElement('h4');title.textContent=group.label;block.append(title);
        for(const line of group.lines){const p=document.createElement('p');p.textContent=line;block.append(p);}
        detail.append(block);
      }
      if(entry.giftKnown===false){const p=document.createElement('p');p.className='senda-event-archive-note';p.textContent='この年の贈り物の記録がないため、書名や花は共通の表現で表示しています。';detail.append(p);}
      records.append(detail);
    }
    if(adventDays.length){
      const collection=document.createElement('details');
      collection.id='sendaAdventVoiceArchive';collection.className='senda-event-dialogue';
      const heading=document.createElement('summary');
      const date=document.createElement('span');date.className='senda-event-record-date';date.textContent='12月';
      const name=document.createElement('span');name.textContent='アドベントのボイス';
      const count=document.createElement('small');count.textContent=adventDays.length+'件';
      heading.append(date,name,count);collection.append(heading);
      const list=document.createElement('div');list.className='senda-archive-voice-list';
      for(const day of adventDays.slice().reverse()){
        const button=document.createElement('button');button.type='button';
        button.className='senda-archive-voice-button';button.dataset.adventDay=String(day.day);
        const label=document.createElement('span');label.textContent='12/'+String(day.day).padStart(2,'0')+' · '+day.theme;
        const playLabel=document.createElement('span');playLabel.className='senda-archive-voice-label';playLabel.textContent='▶ 再生';
        button.append(label,playLabel);
        button.setAttribute('aria-label',label.textContent+'のボイスを再生');
        button.addEventListener('click',()=>{
          $('closeHuella').click();
          const restore=()=>{
            $('openHuella').click();archiveTab.click();
            const restored=$('sendaAdventVoiceArchive');
            if(restored){restored.open=true;restored.querySelector('[data-advent-day="'+day.day+'"]')?.focus({preventScroll:true});}
          };
          if(!window.SendaAdvent?.openArchiveDay(selectedYear,day.day)){restore();return;}
          const dialog=$('adventDialog');
          const observer=new MutationObserver(()=>{
            if(!dialog.open){observer.disconnect();restore();}
          });
          observer.observe(dialog,{attributes:true,attributeFilter:['open']});
        });
        list.append(button);
      }
      collection.append(list);records.append(collection);
    }
  };
  const setArchive=(mode)=>{
    const active=mode==='archive';
    archive.hidden=!active;archiveTab.classList.toggle('active',active);
    archiveTab.setAttribute('aria-selected',String(active));
    $('huellaAlbumTab').setAttribute('aria-selected',String(mode==='album'));
    $('huellaCalendarTab').setAttribute('aria-selected',String(mode==='calendar'));
    if(active) {
      $('huellaAlbumTab').setAttribute('aria-selected','false');$('huellaCalendarTab').setAttribute('aria-selected','false');
      $('huellaAlbumPanel').hidden=true;$('huellaCalendarPanel').hidden=true;
      $('huellaAlbumTab').classList.remove('active');$('huellaCalendarTab').classList.remove('active');
      journal.scrollTop=0;
      if($('sendaEventWordArchive')?.open)renderDialogueArchive();
      archive.querySelectorAll('.efemerides-entry').forEach(el=>{el.scrollTop=0;});
    }
  };
  archiveTab.addEventListener('click',()=>setArchive('archive'));
  $('huellaAlbumTab').addEventListener('click',()=>setArchive('album'),true);
  $('huellaCalendarTab').addEventListener('click',()=>setArchive('calendar'),true);
  $('openHuella').addEventListener('click',()=>setArchive('album'),true);

  // Move actual existing archive panels *after* both legacy event scripts have
  // created their controls. Keep their IDs, original click listeners and data.
  const installEvents=()=>{
    const list=$('huellaEventsList');
    let returning=null;
    const resumeArchive=()=>{
      if(!returning)return;
      const entry=returning;returning=null;
      $('openHuella').click();archiveTab.click();
      entry.button.focus({preventScroll:true});
    };
    const addEvent=(titleId,buttonSelector,kind,date)=>{
      const section=q('[aria-labelledby="'+titleId+'"]');
      if(!section)return;
      const button=q(buttonSelector,section);
      const label=document.createElement('div');
      label.className='efemerides-date';
      label.textContent=date;
      section.classList.add('efemerides-entry');
      section.prepend(label);
      list.append(section);
      const eventView=kind==='advent'?$('adventDialog'):q('.senda-jordi-overlay');
      if(!eventView)return;
      const isOpen=()=>kind==='advent'?eventView.open:!eventView.hidden;
      // The original Advent guard deliberately rejects opening over a visible
      // notebook. Close that overlay first, and restore this exact tab after
      // the original detail view closes.
      button.addEventListener('click',()=>{
        returning={button,kind};
        $('closeHuella').click();
        setTimeout(()=>{if(returning?.kind===kind&&!isOpen())resumeArchive();},0);
      },true);
      new MutationObserver(()=>{
        if(returning?.kind===kind&&!isOpen())resumeArchive();
      }).observe(eventView,{attributes:true,attributeFilter:[kind==='advent'?'open':'hidden']});
    };
    addEvent('adventSettingsTitle','#openAdventSettings','advent','01–24 DICIEMBRE');
    addEvent('sendaJordiSettingsTitle','.senda-jordi-settings-button','sant','23 ABRIL');
    if(!list.children.length) list.textContent='まだ記念日の記録はないで。';
    const words=document.createElement('details');
    words.id='sendaEventWordArchive';words.className='senda-event-word-archive';
    words.innerHTML='<summary><span class="efemerides-date">PALABRAS DE ESOS DÍAS</span><strong>あの日の言葉</strong><span>記念日や季節の限定セリフ・ボイスを見返す</span></summary><div class="senda-event-word-body"><label for="sendaEventYear">年</label><select id="sendaEventYear"></select><p class="senda-event-archive-note"><span id="sendaEventPeriod"></span><br>一緒に過ごした期間に用意されていたセリフ。実際の表示履歴ではありません。</p><div id="sendaEventRecords"></div></div>';
    list.append(words);
    const yearSelect=$('sendaEventYear');
    yearSelect.addEventListener('change',renderDialogueArchive);
    words.addEventListener('toggle',()=>{if(words.open)renderDialogueArchive();});

    // Preserve seasonal messages, without another button over the photograph.
    const invite=$('adventInvitation');
    if(invite) dashboard.before(invite);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded', installEvents,{once:true});
  else installEvents();
})();
