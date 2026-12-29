/* =========================================================================
   Happy Ping v3.0 Mobile Engine for DayPulse Android APK
   Includes: DND Mode (From -> To), Quiet Days, Quick Snooze, Native Screen-Off
   Wakeup Popup Sync, 560+ Weighted Messages, Adaptive Mood Engine, Custom Pings,
   Future-Self Scheduled Pings, Favorites, 1080px PNG Quote Card Exporter,
   Guided Breathing (Box/4-7-8/Sigh), 60s SOS Calm, 20-20-20 Eye Rest, 10s Posture,
   Pomodoro Sync, 4-Layer Ambient Sound Mixer, 90-Day Vibe Heatmap & Micro-Journal.
   ========================================================================= */

const HP_STORAGE_KEY = 'happyping_mobile_v3';

const HP_PRESETS = [
  {
    id: 'deep-focus', emoji: '💻', name: 'Deep Focus Coder',
    desc: '60m · Eye care, posture & calm · Water drop chime · Midnight Calm',
    patch: { intervalMinutes: 60, soundEnabled: true, soundType: 'water', autoCloseSeconds: 15, theme: 'midnight-calm',
      categoryWeights: { happiness:1, gratitude:1, confidence:2, calm:3, stress:3, selflove:1, motivation:2, mindfulness:2, humor:2, tiny:1, hydration:3, posture:3, eyecare:3, custom:3 } }
  },
  {
    id: 'night-owl', emoji: '🌙', name: 'Night Owl Shift',
    desc: '45m · DND 7 AM–7 PM · Tibetan Bowl · Aurora Dark',
    patch: { intervalMinutes: 45, soundEnabled: true, soundType: 'bowl', autoCloseSeconds: 15, dndEnabled: true, dndStart: '07:00', dndEnd: '19:00', theme: 'aurora-dark',
      categoryWeights: { happiness:2, gratitude:2, confidence:2, calm:3, stress:3, selflove:2, motivation:2, mindfulness:2, humor:2, tiny:2, hydration:3, posture:3, eyecare:3, custom:3 } }
  },
  {
    id: 'gentle-mindful', emoji: '🌸', name: 'Gentle Mindfulness',
    desc: '45m · Warm Sunset · Gratitude, self-love & soft chord',
    patch: { intervalMinutes: 45, soundEnabled: true, soundType: 'chord', autoCloseSeconds: 15, dndEnabled: true, dndStart: '23:00', dndEnd: '07:00', theme: 'warm-sunset',
      categoryWeights: { happiness:3, gratitude:3, confidence:2, calm:3, stress:3, selflove:3, motivation:2, mindfulness:3, humor:1, tiny:2, hydration:2, posture:1, eyecare:1, custom:3 } }
  },
  {
    id: 'ultra-minimal', emoji: '⚡', name: 'Crisp Daylight Minimal',
    desc: '60m · Crisp White · Quiet chime · Balanced reminders',
    patch: { intervalMinutes: 60, soundEnabled: false, soundType: 'silent', autoCloseSeconds: 10, dndEnabled: true, dndStart: '23:00', dndEnd: '07:00', theme: 'light',
      categoryWeights: { happiness:2, gratitude:2, confidence:2, calm:2, stress:2, selflove:1, motivation:2, mindfulness:2, humor:2, tiny:3, hydration:2, posture:2, eyecare:2, custom:3 } }
  }
];

function getDefaultHpState() {
  return {
    settings: {
      enabled: true,
      userName: '',
      intervalMinutes: 60,
      autoCloseSeconds: 15,
      soundEnabled: true,
      soundType: 'chime',
      soundVolume: 0.65,
      vibrateEnabled: true,
      dndEnabled: true,
      dndStart: '23:00',
      dndEnd: '07:00',
      quietDays: [],
      timePacksEnabled: true,
      adaptiveMoodEnabled: true,
      focusHoldEnabled: true,
      waterGoal: 8,
      categoryWeights: {
        happiness: 2, gratitude: 2, confidence: 2, calm: 2, stress: 2,
        selflove: 2, motivation: 2, mindfulness: 2, humor: 2, tiny: 2,
        hydration: 2, posture: 2, eyecare: 2, custom: 3
      }
    },
    runtime: {
      pausedUntil: 0,
      focusHoldUntil: 0,
      nextFireAt: 0,
      lastMorningDate: null,
      lastEveningDate: null
    },
    stats: {
      shown: 0,
      breatheSessions: 0,
      eyeSessions: 0,
      postureSessions: 0,
      dailyLog: {},     // { 'YYYY-MM-DD': { shown, water, breathe, moods: [] } }
      recentMoods: []   // last 10 { mood, at }
    },
    customMessages: [],  // [{ id, text }]
    scheduledPings: [],  // [{ id, text, atMs, sent }]
    favorites: [],       // [{ id, text, category }]
    mutedIds: [],        // ['happiness::3', ...]
    journal: []          // [{ id, text, dateKey, at }]
  };
}

let hpState = getDefaultHpState();
let hpCurrentCardMsg = null;
let hpCardTimer = null;
let hpCardAutoPaused = false;
let hpAmbientMixer = null;

// Breathing & Calm State
let hpBreathPatternId = 'box';
let hpBreathRunning = false;
let hpBreathTimer = null;
let hpSosRunning = false;
let hpSosTimer = null;
let hpMicroTimer = null;

// Pomodoro State
let hpPomo = { focusMin: 25, breakMin: 5, mode: 'focus', remSec: 1500, running: false, timer: null };

function getHappyPingNative() {
  return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.HappyPingNative;
}

// =========================================================================
// LOAD & SAVE HAPPY PING STATE
// =========================================================================
function hpLoadState() {
  try {
    const raw = localStorage.getItem(HP_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const def = getDefaultHpState();
      hpState = {
        settings: Object.assign(def.settings, p.settings || {}),
        runtime: Object.assign(def.runtime, p.runtime || {}),
        stats: Object.assign(def.stats, p.stats || {}),
        customMessages: Array.isArray(p.customMessages) ? p.customMessages : [],
        scheduledPings: Array.isArray(p.scheduledPings) ? p.scheduledPings : [],
        favorites: Array.isArray(p.favorites) ? p.favorites : [],
        mutedIds: Array.isArray(p.mutedIds) ? p.mutedIds : [],
        journal: Array.isArray(p.journal) ? p.journal : []
      };
      if (!hpState.settings.categoryWeights) hpState.settings.categoryWeights = def.settings.categoryWeights;
      if (!hpState.stats.dailyLog) hpState.stats.dailyLog = {};
      if (!hpState.stats.recentMoods) hpState.stats.recentMoods = [];
    }
  } catch (e) { console.warn('HP load err:', e); }
}

function hpSaveState(syncNative = true) {
  try { localStorage.setItem(HP_STORAGE_KEY, JSON.stringify(hpState)); } catch (_) {}
  if (syncNative) hpSyncNativeConfig();
}

function hpGetTodayLog() {
  const key = getTodayKey();
  if (!hpState.stats.dailyLog[key]) {
    hpState.stats.dailyLog[key] = { shown: 0, water: 0, breathe: 0, moods: [] };
  }
  return hpState.stats.dailyLog[key];
}

// =========================================================================
// DND WINDOW & SMART SCHEDULING HELPERS
// =========================================================================
function hpIsInTimeWindow(startStr, endStr, now = new Date()) {
  if (!startStr || !endStr || startStr === endStr) return false;
  const [sh, sm] = startStr.split(':').map(Number);
  const [eh, em] = endStr.split(':').map(Number);
  const cur = now.getHours() * 60 + now.getMinutes();
  const s = sh * 60 + sm, e = eh * 60 + em;
  return s < e ? (cur >= s && cur < e) : (cur >= s || cur < e);
}

function hpGetBlockReason(now = new Date()) {
  const s = hpState.settings;
  if (!s.enabled) return 'Paused (OFF)';
  if (hpState.runtime.pausedUntil > now.getTime()) {
    const mins = Math.max(1, Math.ceil((hpState.runtime.pausedUntil - now.getTime()) / 60000));
    return `Snoozed (${mins}m left)`;
  }
  if (s.focusHoldEnabled && hpState.runtime.focusHoldUntil > now.getTime()) {
    return 'Held during Focus';
  }
  if (Array.isArray(s.quietDays) && s.quietDays.includes(now.getDay())) {
    return 'Quiet Day';
  }
  if (s.dndEnabled && hpIsInTimeWindow(s.dndStart, s.dndEnd, now)) {
    return `🌙 DND until ${formatTime12h(s.dndEnd)}`;
  }
  return null;
}

// =========================================================================
// 560+ WEIGHTED MESSAGE PICKER + ADAPTIVE MOOD ENGINE
// =========================================================================
function hpBuildWeightedQueue(count = 60) {
  const D = window.HP_DATA;
  if (!D) return [];
  const muted = new Set(hpState.mutedIds || []);
  const weights = { ...(hpState.settings.categoryWeights || {}) };

  // Adaptive Mood Engine: boost calm/stress/mindfulness when recent mood is stressed
  if (hpState.settings.adaptiveMoodEnabled && hpState.stats.recentMoods.length) {
    const last = hpState.stats.recentMoods[hpState.stats.recentMoods.length - 1];
    if (last && last.mood === 'stressed' && (Date.now() - last.at) < 4 * 3600 * 1000) {
      weights.calm = 4;
      weights.stress = 4;
      weights.mindfulness = 3;
      weights.selflove = 3;
    }
  }

  const pool = [];
  for (const catKey of D.CATEGORY_KEYS) {
    const w = Number(weights[catKey] ?? 2);
    if (w <= 0) continue;
    const list = D.MESSAGES[catKey] || [];
    list.forEach((rawText, idx) => {
      const id = `${catKey}::${idx}`;
      if (muted.has(id)) return;
      for (let k = 0; k < w; k++) pool.push({ id, rawText, category: catKey });
    });
  }

  // Include user's Custom Pings
  const cw = Number(weights.custom ?? 3);
  if (cw > 0 && hpState.customMessages.length) {
    hpState.customMessages.forEach(cm => {
      for (let k = 0; k < cw * 3; k++) pool.push({ id: cm.id, rawText: cm.text, category: 'custom' });
    });
  }

  if (!pool.length) {
    pool.push({ id: 'fallback::0', rawText: 'Take one calm breath and give yourself a gentle smile.', category: 'calm' });
  }

  // Shuffle & pick unique items
  const streak = typeof computeStreaks === 'function' ? computeStreaks().current : 1;
  const waterCount = hpGetTodayLog().water || 0;
  const out = [];
  const seen = new Set();
  for (let tries = 0; tries < count * 5 && out.length < count; tries++) {
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (seen.has(pick.id) && pool.length > count) continue;
    seen.add(pick.id);
    const meta = D.CATEGORY_META[pick.category] || { label: 'Happy Ping', emoji: '💗', color: '#EC4899' };
    const text = D.applyTokens(pick.rawText, {
      userName: hpState.settings.userName,
      streak: Math.max(1, streak),
      waterCount,
      waterGoal: hpState.settings.waterGoal
    });
    out.push({
      id: pick.id,
      text,
      category: pick.category,
      categoryLabel: meta.label,
      emoji: meta.emoji,
      color: meta.color,
      subtag: ''
    });
  }
  return out;
}

function hpPickOneMessage() {
  const D = window.HP_DATA;
  const now = new Date();
  const hr = now.getHours();
  const todayKey = getTodayKey(now);

  if (D && hpState.settings.timePacksEnabled !== false) {
    if (hr >= 5 && hr < 12 && hpState.runtime.lastMorningDate !== todayKey && D.MORNING_MESSAGES && D.MORNING_MESSAGES.length) {
      hpState.runtime.lastMorningDate = todayKey;
      hpSaveState(false);
      const raw = D.MORNING_MESSAGES[Math.floor(Math.random() * D.MORNING_MESSAGES.length)];
      return {
        id: 'morning::' + todayKey,
        text: D.applyTokens(raw, { userName: hpState.settings.userName }),
        category: 'happiness', categoryLabel: 'Morning Greeting', emoji: '🌅', color: '#F59E0B', subtag: 'Morning'
      };
    }
    if (hr >= 20 && hr <= 23 && hpState.runtime.lastEveningDate !== todayKey && D.EVENING_MESSAGES && D.EVENING_MESSAGES.length) {
      hpState.runtime.lastEveningDate = todayKey;
      hpSaveState(false);
      const raw = D.EVENING_MESSAGES[Math.floor(Math.random() * D.EVENING_MESSAGES.length)];
      return {
        id: 'evening::' + todayKey,
        text: D.applyTokens(raw, { userName: hpState.settings.userName }),
        category: 'calm', categoryLabel: 'Evening Wind-Down', emoji: '🌙', color: '#7C3AED', subtag: 'Evening'
      };
    }
  }

  const q = hpBuildWeightedQueue(12);
  return q[0] || { id: 'fb', text: 'You are doing better than you think.', category: 'calm', categoryLabel: 'Calm Mind', emoji: '💗', color: '#EC4899' };
}

window.hpTriggerBurnoutBreak = function() {
  const D = window.HP_DATA;
  if (!D || !D.BURNOUT_MESSAGES || !D.BURNOUT_MESSAGES.length) return;
  const raw = D.BURNOUT_MESSAGES[Math.floor(Math.random() * D.BURNOUT_MESSAGES.length)];
  hpOpenPopupCard({
    id: 'burnout::' + Date.now(),
    text: D.applyTokens(raw, { userName: hpState.settings.userName }),
    category: 'eyecare',
    categoryLabel: 'Burnout Break Shield',
    emoji: '🛡️',
    color: '#10B981',
    subtag: 'Micro-Break'
  });
};

// =========================================================================
// NATIVE ANDROID SYNC (WAKES SCREEN & ENFORCES DND NATIVELY!)
// =========================================================================
async function hpSyncNativeConfig() {
  const s = hpState.settings;
  const themeId = (typeof state !== 'undefined' && state.settings && state.settings.theme) || 'light';
  const themeMeta = (typeof ALL_THEMES_META !== 'undefined' && ALL_THEMES_META[themeId]) || {
    isDark: false, bg1: '#FFE3EC', bg2: '#E4F0FF', cardBg: '#FFFFFF', text: '#0F172A', muted: '#64748B', chipBg: '#EEF3F9'
  };

  const payload = {
    enabled: !!s.enabled,
    intervalMinutes: Number(s.intervalMinutes || 60),
    autoCloseSeconds: Number(s.autoCloseSeconds ?? 15),
    soundEnabled: !!s.soundEnabled,
    soundType: s.soundType || 'chime',
    soundVolume: Number(s.soundVolume ?? 0.65),
    vibrateEnabled: !!s.vibrateEnabled,
    dndEnabled: !!s.dndEnabled,
    dndStart: s.dndStart || '23:00',
    dndEnd: s.dndEnd || '07:00',
    quietDays: s.quietDays || [],
    pausedUntil: hpState.runtime.pausedUntil || 0,
    focusHoldUntil: s.focusHoldEnabled ? (hpState.runtime.focusHoldUntil || 0) : 0,
    themeColors: {
      isDark: !!themeMeta.isDark,
      bg1: themeMeta.bg1,
      bg2: themeMeta.bg2,
      cardBg: themeMeta.cardBg,
      text: themeMeta.text,
      muted: themeMeta.muted,
      chipBg: themeMeta.chipBg
    },
    messagesQueue: hpBuildWeightedQueue(55),
    scheduledPings: (hpState.scheduledPings || []).filter(x => !x.sent && x.atMs > Date.now())
  };

  const Native = getHappyPingNative();
  if (isNativeAndroid() && Native) {
    try {
      const res = await Native.syncConfig({ configJson: JSON.stringify(payload) });
      if (res && res.nextFireAt) {
        hpState.runtime.nextFireAt = Number(res.nextFireAt);
        try { localStorage.setItem(HP_STORAGE_KEY, JSON.stringify(hpState)); } catch (_) {}
      }
    } catch (e) {
      console.warn('HappyPingNative sync err:', e);
    }
  } else {
    // Web preview timer estimation
    if (s.enabled) {
      const base = Math.max(Date.now() + s.intervalMinutes * 60000, hpState.runtime.pausedUntil || 0);
      hpState.runtime.nextFireAt = base;
    } else {
      hpState.runtime.nextFireAt = 0;
    }
  }
  hpRenderStatusLines();
}

async function hpDrainNativeEvents() {
  const Native = getHappyPingNative();
  if (!isNativeAndroid() || !Native) return;
  try {
    const res = await Native.drainPendingEvents();
    if (res && res.nextFireAt) hpState.runtime.nextFireAt = Number(res.nextFireAt);
    const events = JSON.parse((res && res.eventsJson) || '[]');
    if (!Array.isArray(events) || !events.length) return;

    let openBreatheRequested = false;
    events.forEach(ev => {
      const log = hpGetTodayLog();
      if (ev.type === 'shown') {
        hpState.stats.shown++;
        log.shown++;
      } else if (ev.type === 'water') {
        log.water = (log.water || 0) + 1;
      } else if (ev.type === 'mood' && ev.value) {
        log.moods.push(ev.value);
        hpState.stats.recentMoods.push({ mood: ev.value, at: ev.at || Date.now() });
        if (hpState.stats.recentMoods.length > 12) hpState.stats.recentMoods.shift();
      } else if (ev.type === 'snooze') {
        const m = parseInt(ev.value, 10) || 15;
        hpState.runtime.pausedUntil = Math.max(hpState.runtime.pausedUntil || 0, (ev.at || Date.now()) + m * 60000);
      } else if (ev.type === 'future_sent' && ev.value) {
        const sp = hpState.scheduledPings.find(x => x.id === ev.value);
        if (sp) sp.sent = true;
      } else if (ev.type === 'open_breathe') {
        openBreatheRequested = true;
      }
    });

    hpSaveState(false);
    hpRenderStatusLines();
    hpRenderWellnessReview();

    if (openBreatheRequested) {
      switchTab('focus');
      switchFocusSubtab('calm');
      if (!hpBreathRunning) hpToggleBreathing();
    }
  } catch (e) {
    console.warn('drainPendingEvents err:', e);
  }
}

async function hpCheckPermissions() {
  const Native = getHappyPingNative();
  if (!isNativeAndroid() || !Native) {
    ['permBtnFsi', 'permBtnExact', 'permBtnOverlay', 'permBtnBattery'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.textContent = 'APK Only'; el.className = 'perm-pill ok'; }
    });
    return;
  }
  try {
    const p = await Native.getPermissionStatus();
    setPermBadge('permBtnFsi', p.fullScreenIntent);
    setPermBadge('permBtnExact', p.exactAlarms);
    setPermBadge('permBtnOverlay', p.overlay);
    setPermBadge('permBtnBattery', p.batteryUnrestricted);
  } catch (_) {}
}

function setPermBadge(id, isOk) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = isOk ? '✓ Allowed' : 'Allow';
  el.className = isOk ? 'perm-pill ok' : 'perm-pill need';
}

async function hpOpenPerm(target) {
  const Native = getHappyPingNative();
  if (isNativeAndroid() && Native) {
    await Native.openPermissionSettings({ target });
    setTimeout(hpCheckPermissions, 2000);
  } else {
    showToast('Install the Android APK to configure native lockscreen permissions.');
  }
}

// =========================================================================
// TRIGGER POPUP (IN-APP GLASS CARD + NATIVE SCREEN-OFF LOCKSCREEN TEST)
// =========================================================================
async function hpTriggerNow(useNativeActivity = false) {
  const msg = hpPickOneMessage();
  if (useNativeActivity && isNativeAndroid() && getHappyPingNative()) {
    await hpSyncNativeConfig();
    await getHappyPingNative().triggerPopupNow({ delaySeconds: 0, msgJson: JSON.stringify(msg) });
    return;
  }
  hpOpenPopupCard(msg);
}

async function hpTriggerLockscreenTest() {
  const msg = hpPickOneMessage();
  const Native = getHappyPingNative();
  if (isNativeAndroid() && Native) {
    await hpSyncNativeConfig();
    await Native.triggerPopupNow({ delaySeconds: 5, msgJson: JSON.stringify(msg) });
    showToast('📱 Lock your screen NOW! Popup wakes screen in 5 seconds.');
  } else {
    showToast('Previewing popup in 3 seconds (install APK for real screen-off wake)...');
    setTimeout(() => hpOpenPopupCard(msg), 3000);
  }
}

function hpOpenPopupCard(msg) {
  hpCurrentCardMsg = msg;
  hpCardAutoPaused = false;
  if (hpCardTimer) { clearInterval(hpCardTimer); hpCardTimer = null; }

  const log = hpGetTodayLog();
  hpState.stats.shown++;
  log.shown++;
  hpSaveState(false);

  document.getElementById('hpPopBadge').textContent = `${msg.emoji} ${msg.categoryLabel || 'Happy Ping'}`;
  document.getElementById('hpPopMessage').textContent = msg.text;
  document.getElementById('hpPopAccent').style.background = `linear-gradient(90deg, ${msg.color || '#EC4899'}, #2563EB, #10B981)`;
  document.getElementById('hpCardNoteInput').value = '';

  const isFav = hpState.favorites.some(f => f.id === msg.id);
  document.getElementById('hpPopFavBtn').textContent = isFav ? '★' : '☆';

  document.querySelectorAll('#hpPopMoodGrid .hp-mood-btn').forEach(b => b.classList.remove('selected'));
  document.getElementById('hpPopupModal').classList.add('open');

  if (hpState.settings.soundEnabled && window.HP_AUDIO) {
    window.HP_AUDIO.playPingSound(hpState.settings.soundType, hpState.settings.soundVolume);
  }
  if (hpState.settings.vibrateEnabled && typeof triggerHapticBuzz === 'function') {
    triggerHapticBuzz(false);
  }

  const autoSec = Number(hpState.settings.autoCloseSeconds ?? 15);
  const barWrap = document.getElementById('hpPopBarWrap');
  const barFill = document.getElementById('hpPopBarFill');
  if (autoSec > 0) {
    barWrap.style.display = 'block';
    let remMs = autoSec * 1000;
    const totalMs = remMs;
    barFill.style.width = '100%';
    hpCardTimer = setInterval(() => {
      if (hpCardAutoPaused) return;
      remMs -= 100;
      barFill.style.width = `${Math.max(0, (remMs / totalMs) * 100)}%`;
      if (remMs <= 0) hpClosePopupCard();
    }, 100);
  } else {
    barWrap.style.display = 'none';
  }

  hpRenderStatusLines();
  hpRenderWellnessReview();
}

function hpPauseCardAutoClose() { hpCardAutoPaused = true; }

function hpClosePopupCard() {
  if (hpCardTimer) { clearInterval(hpCardTimer); hpCardTimer = null; }
  document.getElementById('hpPopupModal').classList.remove('open');
}

function hpPickMood(mood, btnEl) {
  hpPauseCardAutoClose();
  document.querySelectorAll('#hpPopMoodGrid .hp-mood-btn').forEach(b => b.classList.remove('selected'));
  if (btnEl) btnEl.classList.add('selected');

  const log = hpGetTodayLog();
  log.moods.push(mood);
  hpState.stats.recentMoods.push({ mood, at: Date.now() });
  if (hpState.stats.recentMoods.length > 12) hpState.stats.recentMoods.shift();
  hpSaveState(true); // Resync adaptive queue
  hpRenderWellnessReview();

  if (mood === 'stressed') {
    showToast('💛 Logged. Calm quotes boosted — tap 🌬️ Breathe anytime.');
  } else {
    showToast('💗 Mood saved! Keep shining.');
    setTimeout(hpClosePopupCard, 850);
  }
}

function hpToggleFavCurrent() {
  if (!hpCurrentCardMsg) return;
  const idx = hpState.favorites.findIndex(f => f.id === hpCurrentCardMsg.id);
  if (idx === -1) {
    hpState.favorites.unshift({ id: hpCurrentCardMsg.id, text: hpCurrentCardMsg.text, category: hpCurrentCardMsg.categoryLabel || 'Happy Ping' });
    document.getElementById('hpPopFavBtn').textContent = '★';
    showToast('❤️ Saved to Favorites!');
  } else {
    hpState.favorites.splice(idx, 1);
    document.getElementById('hpPopFavBtn').textContent = '☆';
    showToast('Removed from Favorites');
  }
  hpSaveState(false);
  hpRenderStudio();
}

function hpMuteCurrent() {
  if (!hpCurrentCardMsg) return;
  if (!hpState.mutedIds.includes(hpCurrentCardMsg.id)) hpState.mutedIds.push(hpCurrentCardMsg.id);
  hpSaveState(true);
  showToast('🔇 Quote muted — loading a fresh one');
  hpShufflePopupNext();
}

function hpShufflePopupNext() {
  hpOpenPopupCard(hpPickOneMessage());
}

function hpLaunchBreatheFromCard() {
  hpClosePopupCard();
  switchTab('focus');
  switchFocusSubtab('calm');
  if (!hpBreathRunning) hpToggleBreathing();
}

function hpLaunchEyeFromCard() {
  hpClosePopupCard();
  switchTab('focus');
  switchFocusSubtab('calm');
  hpStartEyeRest();
}

function hpQuickJournalFromCard(e) {
  e.preventDefault();
  const inp = document.getElementById('hpCardNoteInput');
  const txt = inp.value.trim();
  if (!txt) return;
  hpState.journal.unshift({ id: 'j_' + Date.now(), text: txt, dateKey: getTodayKey(), at: Date.now() });
  hpSaveState(false);
  inp.value = '';
  hpRenderWellnessReview();
  showToast('📝 Saved to Private Micro-Journal!');
}

// =========================================================================
// 1080px PNG QUOTE WALLPAPER CARD EXPORTER
// =========================================================================
function hpExportCurrentPng() {
  if (!hpCurrentCardMsg) return;
  hpExportQuotePng(hpCurrentCardMsg.text, hpCurrentCardMsg.categoryLabel || 'Happy Ping', hpCurrentCardMsg.emoji || '💗');
}

function hpExportQuotePng(text, catLabel, emoji = '💗') {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');

    const themeId = (typeof state !== 'undefined' && state.settings && state.settings.theme) || 'light';
    const meta = (typeof ALL_THEMES_META !== 'undefined' && ALL_THEMES_META[themeId]) || ALL_THEMES_META.light;

    const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, meta.bg1);
    grad.addColorStop(1, meta.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1080);

    // Center glass card
    ctx.fillStyle = meta.isDark ? 'rgba(22, 27, 46, 0.90)' : 'rgba(255, 255, 255, 0.92)';
    const x = 90, y = 160, w = 900, h = 760, r = 56;
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
    ctx.fill();

    // Accent bar
    const barG = ctx.createLinearGradient(160, 230, 380, 230);
    barG.addColorStop(0, '#EC4899'); barG.addColorStop(0.5, '#2563EB'); barG.addColorStop(1, '#10B981');
    ctx.fillStyle = barG;
    ctx.fillRect(160, 235, 190, 14);

    // Category label
    ctx.fillStyle = meta.muted;
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`${emoji}  ${catLabel}`, 160, 325);

    // Wrapped quote text
    ctx.fillStyle = meta.text;
    ctx.font = 'bold 54px sans-serif';
    const words = String(text).split(' ');
    let line = '', lineY = 445;
    for (let i = 0; i < words.length; i++) {
      const test = line + words[i] + ' ';
      if (ctx.measureText(test).width > 760 && i > 0) {
        ctx.fillText(line.trim(), 160, lineY);
        line = words[i] + ' ';
        lineY += 74;
      } else {
        line = test;
      }
    }
    ctx.fillText(line.trim(), 160, lineY);

    // Footer signature
    ctx.fillStyle = meta.muted;
    ctx.font = '600 28px sans-serif';
    ctx.fillText('💗 DayPulse · Happy Ping', 160, 845);

    const dataUrl = canvas.toDataURL('image/png');
    const filename = `happy-ping-card-${Date.now()}.png`;
    const Native = getHappyPingNative();
    if (isNativeAndroid() && Native && typeof Native.saveAndShareFile === 'function') {
      const b64 = dataUrl.split(',')[1] || '';
      Native.saveAndShareFile({ filename, mimeType: 'image/png', base64Data: b64, share: true })
        .then(res => showToast(`🎨 Saved to ${(res && res.location) || 'Pictures/DayPulse'}!`))
        .catch(() => showToast('Could not save PNG card.'));
      return;
    }
    const a = document.createElement('a');
    a.download = filename;
    a.href = dataUrl;
    a.click();
    showToast('🎨 1080px Quote Card PNG saved!');
  } catch (_) {
    showToast('Could not export PNG card.');
  }
}

// =========================================================================
// HAPPY PING HUB CONTROLS (DND, SNOOZE, STUDIO, THEMES, PRESETS)
// =========================================================================
function hpSwitchSubtab(view) {
  ['control', 'studio', 'themes'].forEach(k => {
    document.getElementById(`hp-sub-${k}`).style.display = k === view ? 'block' : 'none';
  });
  document.querySelectorAll('#hpSubtabBar .subtab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.hpview === view);
  });
  if (view === 'studio') hpRenderStudio();
  if (view === 'themes') hpRenderThemesAndPresets();
  if (view === 'control') hpCheckPermissions();
}

function hpToggleMaster(enabled) {
  hpState.settings.enabled = enabled;
  hpSaveState(true);
  hpRenderStatusLines();
  showToast(enabled ? '💗 Happy Pings turned ON' : '⏸️ Happy Pings paused');
}

function hpUpdateDnd() {
  hpState.settings.dndEnabled = document.getElementById('hpDndToggle').checked;
  hpState.settings.dndStart = document.getElementById('hpDndStart').value || '23:00';
  hpState.settings.dndEnd = document.getElementById('hpDndEnd').value || '07:00';
  hpSaveState(true);
  hpRenderStatusLines();
  showToast(hpState.settings.dndEnabled
    ? `🌙 DND active: ${formatTime12h(hpState.settings.dndStart)} → ${formatTime12h(hpState.settings.dndEnd)}`
    : '☀️ DND Mode turned OFF');
}

function hpToggleQuietDay(dayIdx) {
  const arr = hpState.settings.quietDays || [];
  const i = arr.indexOf(dayIdx);
  if (i === -1) arr.push(dayIdx); else arr.splice(i, 1);
  hpState.settings.quietDays = arr;
  hpSaveState(true);
  hpRenderHub();
}

function hpSnooze(val) {
  if (val === 'resume') {
    hpState.runtime.pausedUntil = 0;
    hpSaveState(true);
    hpRenderStatusLines();
    showToast('▶ Happy Pings resumed!');
    return;
  }
  if (val === 'today') {
    const tom = new Date();
    tom.setHours(24, 0, 0, 0);
    hpState.runtime.pausedUntil = tom.getTime();
    showToast('💤 Happy Pings snoozed for the rest of today');
  } else {
    const mins = Number(val || 15);
    hpState.runtime.pausedUntil = Date.now() + mins * 60000;
    showToast(`💤 Happy Pings snoozed for ${mins} mins`);
  }
  hpSaveState(true);
  hpRenderStatusLines();
}

function hpUpdateVolumePreview(pctVal) {
  const pct = Math.max(10, Math.min(100, Number(pctVal || 65)));
  hpState.settings.soundVolume = pct / 100;
  const lbl = document.getElementById('hpVolVal');
  if (lbl) lbl.textContent = `${pct}%`;
}

function hpUpdateScheduleSettings() {
  hpState.settings.intervalMinutes = Number(document.getElementById('hpIntervalSelect').value || 60);
  hpState.settings.autoCloseSeconds = Number(document.getElementById('hpAutoCloseSelect').value ?? 15);
  hpState.settings.soundType = document.getElementById('hpSoundSelect').value || 'chime';
  hpState.settings.soundVolume = Number(document.getElementById('hpSoundVolume').value || 65) / 100;
  hpState.settings.waterGoal = Number(document.getElementById('hpWaterGoalSelect').value || 8);
  hpState.settings.userName = document.getElementById('hpUserName').value.trim();
  hpState.settings.soundEnabled = document.getElementById('hpSoundToggle').checked;
  hpState.settings.vibrateEnabled = document.getElementById('hpVibrateToggle').checked;
  hpState.settings.timePacksEnabled = document.getElementById('hpTimePacksToggle').checked;
  hpState.settings.adaptiveMoodEnabled = document.getElementById('hpAdaptiveToggle').checked;
  hpState.settings.focusHoldEnabled = document.getElementById('hpFocusHoldToggle').checked;
  hpSaveState(true);
  hpRenderStatusLines();
  hpRenderWellnessReview();
  showToast('✅ Happy Ping settings saved');
}

function hpPreviewAndSaveSound() {
  hpUpdateScheduleSettings();
  if (window.HP_AUDIO && hpState.settings.soundType !== 'silent') {
    window.HP_AUDIO.playPingSound(hpState.settings.soundType, hpState.settings.soundVolume);
  }
}

function hpLogWater(delta = 1) {
  const log = hpGetTodayLog();
  log.water = Math.max(0, (log.water || 0) + delta);
  hpSaveState(false);
  hpRenderStatusLines();
  hpRenderWellnessReview();
  triggerHapticBuzz(false);
  const goal = hpState.settings.waterGoal || 8;
  showToast(log.water >= goal ? `💧 ${log.water}/${goal} glasses — Hydration goal hit!` : `💧 Water logged: ${log.water}/${goal} glasses`);
}

function hpAddCustomPing(e) {
  e.preventDefault();
  const inp = document.getElementById('hpCustomInput');
  const txt = inp.value.trim();
  if (!txt) return;
  hpState.customMessages.unshift({ id: 'custom_' + Date.now(), text: txt });
  inp.value = '';
  hpSaveState(true);
  hpRenderStudio();
  showToast('⭐ Custom Ping added!');
}

function hpDeleteCustomPing(id) {
  hpState.customMessages = hpState.customMessages.filter(c => c.id !== id);
  hpSaveState(true);
  hpRenderStudio();
  showToast('🗑️ Custom Ping removed');
}

function hpAddScheduledPing(e) {
  e.preventDefault();
  const txt = document.getElementById('hpSchedText').value.trim();
  const dtVal = document.getElementById('hpSchedDateTime').value;
  if (!txt || !dtVal) return;
  const atMs = new Date(dtVal).getTime();
  if (isNaN(atMs) || atMs <= Date.now()) { showToast('Pick a future date & time'); return; }
  hpState.scheduledPings.push({ id: 'sched_' + Date.now(), text: txt, atMs, sent: false });
  document.getElementById('hpSchedText').value = '';
  document.getElementById('hpSchedDateTime').value = '';
  hpSaveState(true);
  hpRenderStudio();
  showToast('⏳ Future-Self Ping scheduled for lockscreen wakeup!');
}

function hpDeleteScheduledPing(id) {
  hpState.scheduledPings = hpState.scheduledPings.filter(s => s.id !== id);
  hpSaveState(true);
  hpRenderStudio();
}

function hpSetCategoryWeight(catKey, weight) {
  hpState.settings.categoryWeights[catKey] = weight;
  hpSaveState(true);
  hpRenderStudio();
}

function hpApplyPreset(presetId) {
  const p = HP_PRESETS.find(x => x.id === presetId);
  if (!p) return;
  const { theme, ...rest } = p.patch;
  Object.assign(hpState.settings, rest);
  if (theme && typeof setTheme === 'function') setTheme(theme);
  hpSaveState(true);
  hpRenderHub();
  showToast(`${p.emoji} Applied "${p.name}" preset!`);
}

function hpAddJournalEntry(e) {
  e.preventDefault();
  const inp = document.getElementById('hpJournalInput');
  const txt = inp.value.trim();
  if (!txt) return;
  hpState.journal.unshift({ id: 'j_' + Date.now(), text: txt, dateKey: getTodayKey(), at: Date.now() });
  inp.value = '';
  hpSaveState(false);
  hpRenderWellnessReview();
  showToast('📝 Micro-journal entry saved');
}

function hpDeleteJournal(id) {
  hpState.journal = hpState.journal.filter(j => j.id !== id);
  hpSaveState(false);
  hpRenderWellnessReview();
}

// =========================================================================
// CALM & FOCUS: BREATHING PACER, 60s SOS, 20s EYE REST, 10s POSTURE, POMO, MIXER
// =========================================================================
function hpSelectBreathPattern(patId) {
  hpBreathPatternId = patId;
  ['box', 'calm478', 'sigh'].forEach(id => {
    const el = document.getElementById(`brPat-${id}`);
    if (el) el.classList.toggle('active', id === patId);
  });
  if (hpBreathRunning) { hpStopCalmTimers(); hpToggleBreathing(); }
}

function hpStopCalmTimers() {
  hpBreathRunning = false;
  hpSosRunning = false;
  if (hpBreathTimer) { clearInterval(hpBreathTimer); hpBreathTimer = null; }
  if (hpSosTimer) { clearInterval(hpSosTimer); hpSosTimer = null; }
  if (hpMicroTimer) { clearInterval(hpMicroTimer); hpMicroTimer = null; }
  const orb = document.getElementById('hpBreatheOrb');
  if (orb) orb.style.transform = 'scale(1)';
  const btn = document.getElementById('hpBreatheToggleBtn');
  if (btn) btn.textContent = '▶ Start Breathing';
}

function hpToggleBreathing() {
  if (hpBreathRunning || hpSosRunning) {
    hpStopCalmTimers();
    document.getElementById('hpBreathePhase').textContent = 'Paused';
    return;
  }
  const D = window.HP_DATA;
  const pat = (D && D.BREATHING_PATTERNS[hpBreathPatternId]) || {
    name: 'Box Breathing', cycles: 3,
    phases: [{ label: 'Inhale', seconds: 4, scale: 1.25 }, { label: 'Hold', seconds: 4, scale: 1.25 }, { label: 'Exhale', seconds: 4, scale: 0.78 }, { label: 'Hold', seconds: 4, scale: 0.78 }]
  };

  hpBreathRunning = true;
  document.getElementById('hpBreatheToggleBtn').textContent = '⏹ Stop';
  let cycle = 0, phaseIdx = 0, secLeft = pat.phases[0].seconds;

  const applyPhase = () => {
    const ph = pat.phases[phaseIdx];
    document.getElementById('hpBreathePhase').textContent = ph.label;
    document.getElementById('hpBreatheSec').textContent = String(secLeft);
    document.getElementById('hpBreathePrompt').textContent = `${pat.name} · Cycle ${cycle + 1}/${pat.cycles}`;
    document.getElementById('hpBreatheOrb').style.transform = `scale(${ph.scale > 1.1 ? 1.24 : 0.80})`;
  };
  applyPhase();

  hpBreathTimer = setInterval(() => {
    secLeft--;
    if (secLeft <= 0) {
      phaseIdx++;
      if (phaseIdx >= pat.phases.length) {
        phaseIdx = 0;
        cycle++;
        if (cycle >= pat.cycles) {
          hpStopCalmTimers();
          hpState.stats.breatheSessions++;
          hpGetTodayLog().breathe++;
          hpSaveState(false);
          hpRenderWellnessReview();
          if (window.HP_AUDIO) window.HP_AUDIO.playPingSound('chime', 0.6);
          document.getElementById('hpBreathePhase').textContent = 'Done';
          document.getElementById('hpBreatheSec').textContent = '✓';
          document.getElementById('hpBreathePrompt').textContent = 'Calm reset complete. Nice work 💗';
          showToast('🌬️ Breathing session logged!');
          return;
        }
      }
      secLeft = pat.phases[phaseIdx].seconds;
      applyPhase();
    } else {
      document.getElementById('hpBreatheSec').textContent = String(secLeft);
    }
  }, 1000);
}

function hpStartSos60() {
  hpStopCalmTimers();
  hpSosRunning = true;
  document.getElementById('hpBreatheToggleBtn').textContent = '⏹ Stop SOS';
  const prompts = (window.HP_DATA && window.HP_DATA.GROUNDING_PROMPTS) || ['Drop your shoulders and soften your jaw.'];
  let sec = 60;
  const tick = () => {
    const phase = (sec % 8 >= 4) ? 'Inhale Slowly' : 'Exhale Softly';
    document.getElementById('hpBreathePhase').textContent = phase;
    document.getElementById('hpBreatheSec').textContent = String(sec);
    document.getElementById('hpBreatheOrb').style.transform = (sec % 8 >= 4) ? 'scale(1.25)' : 'scale(0.80)';
    const pIdx = Math.floor((60 - sec) / 12) % prompts.length;
    document.getElementById('hpBreathePrompt').textContent = `🆘 ${prompts[pIdx]}`;
  };
  tick();
  hpSosTimer = setInterval(() => {
    sec--;
    if (sec <= 0) {
      hpStopCalmTimers();
      hpState.stats.breatheSessions++;
      hpGetTodayLog().breathe++;
      hpSaveState(false);
      if (window.HP_AUDIO) window.HP_AUDIO.playPingSound('bowl', 0.65);
      document.getElementById('hpBreathePhase').textContent = 'Grounded';
      document.getElementById('hpBreatheSec').textContent = '💗';
      document.getElementById('hpBreathePrompt').textContent = '60s SOS Calm complete. You are safe and steady.';
      showToast('💗 60s SOS Calm Reset finished!');
    } else {
      tick();
    }
  }, 1000);
}

function hpStartEyeRest() {
  hpStopCalmTimers();
  let sec = 20;
  document.getElementById('hpBreathePhase').textContent = '👁️ Look 20ft';
  document.getElementById('hpBreatheSec').textContent = '20';
  document.getElementById('hpBreathePrompt').textContent = 'Look at something 20 feet away and blink softly.';
  document.getElementById('hpBreatheOrb').style.transform = 'scale(1.12)';
  hpMicroTimer = setInterval(() => {
    sec--;
    document.getElementById('hpBreatheSec').textContent = String(sec);
    if (sec <= 0) {
      hpStopCalmTimers();
      hpState.stats.eyeSessions++;
      hpSaveState(false);
      if (window.HP_AUDIO) window.HP_AUDIO.playPingSound('water', 0.7);
      document.getElementById('hpBreathePhase').textContent = 'Eyes Rested';
      document.getElementById('hpBreatheSec').textContent = '✓';
      showToast('👁️ 20-20-20 Eye Rest complete!');
    }
  }, 1000);
}

function hpStartPostureReset() {
  hpStopCalmTimers();
  let sec = 10;
  document.getElementById('hpBreathePhase').textContent = '🪑 Sit Tall';
  document.getElementById('hpBreatheSec').textContent = '10';
  document.getElementById('hpBreathePrompt').textContent = 'Roll shoulders back, unclench jaw, lengthen spine.';
  document.getElementById('hpBreatheOrb').style.transform = 'scale(1.15)';
  hpMicroTimer = setInterval(() => {
    sec--;
    document.getElementById('hpBreatheSec').textContent = String(sec);
    if (sec <= 0) {
      hpStopCalmTimers();
      hpState.stats.postureSessions++;
      hpSaveState(false);
      if (window.HP_AUDIO) window.HP_AUDIO.playPingSound('kalimba', 0.65);
      document.getElementById('hpBreathePhase').textContent = 'Aligned';
      document.getElementById('hpBreatheSec').textContent = '✓';
      showToast('🪑 Posture Reset complete!');
    }
  }, 1000);
}

// Pomodoro Sync
function hpSetPomoPreset(fMin, bMin, btnEl) {
  hpStopPomo();
  hpPomo.focusMin = fMin;
  hpPomo.breakMin = bMin;
  hpPomo.mode = 'focus';
  hpPomo.remSec = fMin * 60;
  if (btnEl && btnEl.parentElement) {
    btnEl.parentElement.querySelectorAll('.preset-pill').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }
  hpRenderPomo();
}

function hpTogglePomo() {
  if (hpPomo.running) { hpStopPomo(); return; }
  hpPomo.running = true;
  if (hpPomo.mode === 'focus') window.hpSetFocusHold(Date.now() + hpPomo.remSec * 1000);
  hpPomo.timer = setInterval(() => {
    hpPomo.remSec--;
    if (hpPomo.remSec <= 0) {
      hpStopPomo();
      if (hpPomo.mode === 'focus') {
        hpPomo.mode = 'break';
        hpPomo.remSec = hpPomo.breakMin * 60;
        showToast('🎉 Focus sprint done! Break ping arriving...');
        if (hpPomo.focusMin >= 45 && typeof window.hpTriggerBurnoutBreak === 'function') {
          window.hpTriggerBurnoutBreak();
        } else {
          hpTriggerNow(false);
        }
      } else {
        hpPomo.mode = 'focus';
        hpPomo.remSec = hpPomo.focusMin * 60;
        showToast('🍅 Break finished — ready for next focus sprint!');
      }
      hpRenderPomo();
    } else {
      hpRenderPomo();
    }
  }, 1000);
  hpRenderPomo();
}

function hpStopPomo() {
  hpPomo.running = false;
  if (hpPomo.timer) { clearInterval(hpPomo.timer); hpPomo.timer = null; }
  window.hpSetFocusHold(0);
  hpRenderPomo();
}

function hpResetPomo() {
  hpStopPomo();
  hpPomo.mode = 'focus';
  hpPomo.remSec = hpPomo.focusMin * 60;
  hpRenderPomo();
}

function hpRenderPomo() {
  const m = Math.floor(hpPomo.remSec / 60), s = hpPomo.remSec % 60;
  document.getElementById('hpPomoDisplay').textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  document.getElementById('hpPomoMode').textContent = hpPomo.mode === 'focus' ? 'Focus' : 'Break';
  document.getElementById('hpPomoBtn').textContent = hpPomo.running ? '⏸ Pause' : '▶ Start';
}

// 4-Layer Offline Ambient Sound Mixer
function hpSetAmbient(channel, pct) {
  const val = Number(pct || 0);
  document.getElementById(`mixVal-${channel}`).textContent = `${val}%`;
  if (!hpAmbientMixer && window.HP_AUDIO) {
    hpAmbientMixer = new window.HP_AUDIO.AmbientSoundMixer();
  }
  if (hpAmbientMixer) hpAmbientMixer.setChannelLevel(channel, val / 100);
}

function hpStopAllAmbient() {
  ['brown', 'rain', 'drone', 'binaural'].forEach(ch => {
    const sl = document.getElementById(`mix-${ch}`);
    if (sl) sl.value = '0';
    const lbl = document.getElementById(`mixVal-${ch}`);
    if (lbl) lbl.textContent = '0%';
  });
  if (hpAmbientMixer) hpAmbientMixer.stopAll();
  showToast('🔇 Ambient sound mixer muted');
}

// =========================================================================
// RENDERERS FOR HAPPY PING HUB & UNIFIED REVIEW
// =========================================================================
function hpRenderStatusLines() {
  const s = hpState.settings;
  const block = hpGetBlockReason();
  const water = hpGetTodayLog().water || 0;
  const goal = s.waterGoal || 8;

  const pill = document.getElementById('hpTodayStatusPill');
  const nextLine = document.getElementById('hpTodayNextLine');
  const ctrlStatus = document.getElementById('hpControlStatus');
  const intBadge = document.getElementById('hpIntervalBadge');
  const resumeBtn = document.getElementById('hpResumeBtn');
  const dndCard = document.getElementById('hpDndCard');
  const dndSum = document.getElementById('hpDndSummary');

  const isSnoozed = hpState.runtime.pausedUntil > Date.now();
  if (resumeBtn) resumeBtn.style.display = isSnoozed ? 'inline-block' : 'none';
  if (intBadge) intBadge.textContent = `Every ${s.intervalMinutes}m`;

  const dndNow = s.dndEnabled && hpIsInTimeWindow(s.dndStart, s.dndEnd);
  if (dndCard) dndCard.classList.toggle('dnd-active', dndNow);
  if (dndSum) {
    dndSum.textContent = s.dndEnabled
      ? `Stops Happy Pings from ${formatTime12h(s.dndStart)} to ${formatTime12h(s.dndEnd)}${dndNow ? ' (Active Right Now)' : ''}`
      : 'DND is OFF — pings follow your interval';
  }

  let nextTxt = `Every ${s.intervalMinutes}m`;
  if (hpState.runtime.nextFireAt > Date.now()) {
    const mins = Math.max(1, Math.ceil((hpState.runtime.nextFireAt - Date.now()) / 60000));
    nextTxt = mins >= 60 ? `Next in ${Math.floor(mins/60)}h ${mins%60}m` : `Next in ${mins}m`;
  }

  if (block) {
    if (pill) pill.textContent = `● ${block}`;
    if (nextLine) nextLine.textContent = `${block} · 💧 ${water}/${goal} water`;
    if (ctrlStatus) ctrlStatus.textContent = `● ${block}`;
  } else {
    if (pill) pill.textContent = '● Active';
    if (nextLine) nextLine.textContent = `${nextTxt} · 💧 ${water}/${goal} water`;
    if (ctrlStatus) ctrlStatus.textContent = `● Active · ${nextTxt}`;
  }
}

function hpRenderHub() {
  const s = hpState.settings;
  document.getElementById('hpMasterToggle').checked = !!s.enabled;
  document.getElementById('hpDndToggle').checked = !!s.dndEnabled;
  document.getElementById('hpDndStart').value = s.dndStart || '23:00';
  document.getElementById('hpDndEnd').value = s.dndEnd || '07:00';
  document.getElementById('hpIntervalSelect').value = String(s.intervalMinutes || 60);
  document.getElementById('hpAutoCloseSelect').value = String(s.autoCloseSeconds ?? 15);
  document.getElementById('hpSoundSelect').value = s.soundType || 'chime';
  document.getElementById('hpUserName').value = s.userName || '';
  document.getElementById('hpSoundToggle').checked = !!s.soundEnabled;
  document.getElementById('hpVibrateToggle').checked = !!s.vibrateEnabled;
  const volPct = Math.round((s.soundVolume ?? 0.65) * 100);
  document.getElementById('hpSoundVolume').value = String(volPct);
  document.getElementById('hpVolVal').textContent = `${volPct}%`;
  document.getElementById('hpWaterGoalSelect').value = String(s.waterGoal || 8);
  document.getElementById('hpTimePacksToggle').checked = s.timePacksEnabled !== false;
  document.getElementById('hpAdaptiveToggle').checked = !!s.adaptiveMoodEnabled;
  document.getElementById('hpFocusHoldToggle').checked = !!s.focusHoldEnabled;

  document.querySelectorAll('#hpQuietDaysPicker .wk-btn').forEach(b => {
    const d = Number(b.dataset.qday);
    b.classList.toggle('quiet-on', (s.quietDays || []).includes(d));
  });

  hpRenderStatusLines();
  hpCheckPermissions();
}

function hpRenderStudio() {
  // Custom pings
  const cEl = document.getElementById('hpCustomList');
  cEl.innerHTML = !hpState.customMessages.length
    ? `<div style="font-size:12px; color:var(--text-secondary);">No custom pings yet. Add one above!</div>`
    : hpState.customMessages.map(c => `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; background:var(--bg-subtle); border-radius:11px; margin-bottom:6px;">
        <span style="font-size:12.5px; font-weight:700;">⭐ ${escapeHtml(c.text)}</span>
        <button class="card-act-btn act-del" style="padding:4px 8px;" onclick="hpDeleteCustomPing('${c.id}')">🗑️</button>
      </div>`).join('');

  // Scheduled future pings
  const sEl = document.getElementById('hpScheduledList');
  const activeSched = hpState.scheduledPings.filter(x => !x.sent);
  sEl.innerHTML = !activeSched.length
    ? `<div style="font-size:12px; color:var(--text-secondary);">Schedule an encouraging note for a future exam, trip, or milestone.</div>`
    : activeSched.map(x => `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; background:var(--bg-subtle); border-radius:11px; margin-bottom:6px;">
        <div>
          <div style="font-size:12.5px; font-weight:800;">${escapeHtml(x.text)}</div>
          <div style="font-size:11px; color:var(--text-secondary);">${new Date(x.atMs).toLocaleString()}</div>
        </div>
        <button class="card-act-btn act-del" style="padding:4px 8px;" onclick="hpDeleteScheduledPing('${x.id}')">🗑️</button>
      </div>`).join('');

  // 13-Category Weight Mixer
  const D = window.HP_DATA;
  const mEl = document.getElementById('hpCategoryMixer');
  if (D && mEl) {
    const keys = [...D.CATEGORY_KEYS, 'custom'];
    mEl.innerHTML = keys.map(k => {
      const meta = D.CATEGORY_META[k] || { label: k, emoji: '✨' };
      const w = Number(hpState.settings.categoryWeights[k] ?? 2);
      return `
        <div class="weight-row">
          <span style="font-size:12.5px; font-weight:800;">${meta.emoji} ${meta.label}</span>
          <div class="weight-pills">
            ${[['Off',0],['Low',1],['Mid',2],['High',3]].map(([lbl,val]) =>
              `<button class="w-pill ${w===val?'active':''}" onclick="hpSetCategoryWeight('${k}',${val})">${lbl}</button>`
            ).join('')}
          </div>
        </div>`;
    }).join('');
  }

  // Favorites + safe ID-based PNG export & delete
  document.getElementById('hpFavCount').textContent = `${hpState.favorites.length} saved`;
  const fEl = document.getElementById('hpFavoritesList');
  fEl.innerHTML = !hpState.favorites.length
    ? `<div style="font-size:12px; color:var(--text-secondary);">Tap ☆ on any Happy Ping popup or below in the Library to save favorites &amp; export 1080px PNG cards.</div>`
    : hpState.favorites.map(f => `
      <div style="padding:9px 10px; background:var(--bg-subtle); border-radius:12px; margin-bottom:7px;">
        <div style="font-size:12.5px; font-weight:800; margin-bottom:6px;">${escapeHtml(f.text)}</div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span class="badge">${escapeHtml(f.category)}</span>
          <div style="display:flex; gap:5px;">
            <button class="preset-pill" onclick="hpExportFavById('${escapeHtml(f.id)}')">🎨 PNG</button>
            <button class="card-act-btn act-del" style="padding:4px 8px;" onclick="hpDeleteFav('${escapeHtml(f.id)}')">🗑️</button>
          </div>
        </div>
      </div>`).join('');

  hpRenderLibrary();
}

function hpExportFavById(favId) {
  const f = hpState.favorites.find(x => x.id === favId);
  if (!f) return;
  hpExportQuotePng(f.text, f.category || 'Happy Ping', '💗');
}

function hpDeleteFav(favId) {
  hpState.favorites = hpState.favorites.filter(x => x.id !== favId);
  hpSaveState(false);
  hpRenderStudio();
  showToast('🗑️ Removed from Favorites');
}

function hpInitLibraryDropdown() {
  const sel = document.getElementById('hpLibCategory');
  const D = window.HP_DATA;
  if (!sel || !D || sel.options.length > 1) return;
  D.CATEGORY_KEYS.forEach(k => {
    const m = D.CATEGORY_META[k] || { label: k, emoji: '✨' };
    const opt = document.createElement('option');
    opt.value = k;
    opt.textContent = `${m.emoji} ${m.label}`;
    sel.appendChild(opt);
  });
}

function hpRenderLibrary() {
  const D = window.HP_DATA;
  if (!D) return;
  hpInitLibraryDropdown();

  const mutedArr = hpState.mutedIds || [];
  const restoreBtn = document.getElementById('hpRestoreMutedBtn');
  if (restoreBtn) {
    restoreBtn.style.display = mutedArr.length ? 'inline-block' : 'none';
    restoreBtn.textContent = `Restore Muted (${mutedArr.length})`;
  }

  const q = (document.getElementById('hpLibSearch').value || '').trim().toLowerCase();
  const catFilter = document.getElementById('hpLibCategory').value || 'all';
  const allFlat = D.getAllMessagesFlat();

  const filtered = allFlat.filter(item => {
    if (catFilter !== 'all' && item.category !== catFilter) return false;
    if (q && !item.text.toLowerCase().includes(q)) return false;
    return true;
  });

  const shown = filtered.slice(0, 25);
  document.getElementById('hpLibCount').textContent = filtered.length > 25
    ? `Showing 25 of ${filtered.length} quotes (type to narrow)`
    : `${filtered.length} quote${filtered.length === 1 ? '' : 's'} found`;

  const favSet = new Set(hpState.favorites.map(f => f.id));
  const mutedSet = new Set(mutedArr);
  const el = document.getElementById('hpLibraryList');

  if (!shown.length) {
    el.innerHTML = `<div style="font-size:12px; color:var(--text-secondary);">No matching quotes found.</div>`;
    return;
  }

  el.innerHTML = shown.map(item => {
    const m = D.CATEGORY_META[item.category] || { label: item.category, emoji: '💗' };
    const isFav = favSet.has(item.id);
    const isMuted = mutedSet.has(item.id);
    return `
      <div class="lib-item" style="${isMuted ? 'opacity:0.55;' : ''}">
        <div style="font-size:12.5px; font-weight:700;">${escapeHtml(item.text)}</div>
        <div class="lib-item-actions">
          <span class="badge">${m.emoji} ${m.label}</span>
          <button class="preset-pill" onclick="hpLibShowNow('${item.id}')">✨ Show</button>
          <button class="preset-pill ${isFav ? 'active' : ''}" onclick="hpLibToggleFav('${item.id}')">${isFav ? '★ Saved' : '☆ Fav'}</button>
          <button class="preset-pill" onclick="hpLibExportPng('${item.id}')">🎨 PNG</button>
          <button class="preset-pill" onclick="hpLibToggleMute('${item.id}')">${isMuted ? '🔊 Unmute' : '🔇 Mute'}</button>
        </div>
      </div>`;
  }).join('');
}

function hpFindFlatById(id) {
  const D = window.HP_DATA;
  if (!D) return null;
  const parts = String(id).split('::');
  if (parts.length !== 2) return null;
  const cat = parts[0], idx = parseInt(parts[1], 10);
  const list = D.MESSAGES[cat];
  if (!list || isNaN(idx) || !list[idx]) return null;
  const meta = D.CATEGORY_META[cat] || { label: cat, emoji: '💗', color: '#EC4899' };
  return { id, text: list[idx], category: cat, categoryLabel: meta.label, emoji: meta.emoji, color: meta.color };
}

function hpLibShowNow(id) {
  const item = hpFindFlatById(id);
  if (item) hpOpenPopupCard(item);
}

function hpLibToggleFav(id) {
  const item = hpFindFlatById(id);
  if (!item) return;
  const idx = hpState.favorites.findIndex(f => f.id === id);
  if (idx === -1) {
    hpState.favorites.unshift({ id: item.id, text: item.text, category: item.categoryLabel });
    showToast('❤️ Added to Favorites');
  } else {
    hpState.favorites.splice(idx, 1);
    showToast('Removed from Favorites');
  }
  hpSaveState(false);
  hpRenderStudio();
}

function hpLibExportPng(id) {
  const item = hpFindFlatById(id);
  if (item) hpExportQuotePng(item.text, item.categoryLabel, item.emoji);
}

function hpLibToggleMute(id) {
  const idx = hpState.mutedIds.indexOf(id);
  if (idx === -1) { hpState.mutedIds.push(id); showToast('🔇 Quote muted'); }
  else { hpState.mutedIds.splice(idx, 1); showToast('🔊 Quote unmuted'); }
  hpSaveState(true);
  hpRenderLibrary();
}

function hpRestoreAllMuted() {
  hpState.mutedIds = [];
  hpSaveState(true);
  hpRenderLibrary();
  showToast('🔊 All muted quotes restored!');
}

function hpRenderThemesAndPresets() {
  const curTheme = (typeof state !== 'undefined' && state.settings && state.settings.theme) || 'light';
  const grid = document.getElementById('hpThemeGrid');
  grid.innerHTML = Object.entries(ALL_THEMES_META).map(([id, m]) => `
    <button class="theme-swatch-card ${id === curTheme ? 'active' : ''}" onclick="setTheme('${id}'); hpRenderThemesAndPresets();">
      <div class="swatch-dots">${m.preview.map(c => `<span class="swatch-dot" style="background:${c}"></span>`).join('')}</div>
      <div style="font-size:13px; font-weight:900;">${m.label}</div>
      <div style="font-size:10.5px; color:var(--text-secondary);">${m.isDark ? 'Dark Glass' : 'Bright Daylight'}</div>
    </button>`).join('');

  document.getElementById('hpPresetsList').innerHTML = HP_PRESETS.map(p => `
    <div class="template-card" style="box-shadow:none; background:var(--bg-subtle);">
      <div>
        <div style="font-size:13.5px; font-weight:900;">${p.emoji} ${p.name}</div>
        <div style="font-size:11.5px; color:var(--text-secondary);">${p.desc}</div>
      </div>
      <button class="btn-solid-pink" style="flex:0 0 auto; min-width:auto; padding:8px 12px;" onclick="hpApplyPreset('${p.id}')">Apply</button>
    </div>`).join('');
}

function hpRenderWellnessReview() {
  const log = hpGetTodayLog();
  const goal = hpState.settings.waterGoal || 8;
  const pct = Math.min(100, Math.round(((log.water || 0) / goal) * 100));
  const wTxt = document.getElementById('hpWaterText');
  const wBar = document.getElementById('hpWaterBar');
  const wCnt = document.getElementById('hpWellCounts');
  if (wTxt) wTxt.textContent = `${log.water || 0} / ${goal} glasses today`;
  if (wBar) wBar.style.width = `${pct}%`;
  if (wCnt) wCnt.textContent = `💗 ${hpState.stats.shown || 0} pings · 🌬️ ${hpState.stats.breatheSessions || 0} breaths`;

  // 90-Day Vibe Heatmap
  const grid = document.getElementById('hpVibe90Grid');
  if (grid) {
    const today = new Date();
    const dots = [];
    for (let i = 89; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const dl = hpState.stats.dailyLog[getTodayKey(d)];
      const score = dl ? ((dl.shown || 0) + (dl.water || 0) + (dl.breathe || 0) * 2) : 0;
      const cls = score >= 6 ? 'v3' : score >= 3 ? 'v2' : score > 0 ? 'v1' : '';
      dots.push(`<div class="vibe-dot ${cls}" title="${getTodayKey(d)}"></div>`);
    }
    grid.innerHTML = dots.join('');
  }

  // Mood summary
  const moodSum = document.getElementById('hpMoodSummary');
  if (moodSum) {
    const counts = { great: 0, calm: 0, meh: 0, stressed: 0 };
    hpState.stats.recentMoods.forEach(m => { if (counts[m.mood] !== undefined) counts[m.mood]++; });
    const total = hpState.stats.recentMoods.length;
    moodSum.textContent = total ? `😊${counts.great} 😌${counts.calm} 😐${counts.meh} 😮‍💨${counts.stressed}` : 'Tap moods on popups';
  }

  // Micro-Journal
  const jEl = document.getElementById('hpJournalList');
  if (jEl) {
    jEl.innerHTML = !hpState.journal.length
      ? `<div style="font-size:12px; color:var(--text-secondary);">No journal lines yet. Capture 1 honest thought today.</div>`
      : hpState.journal.slice(0, 10).map(j => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; background:var(--bg-subtle); border-radius:11px; margin-bottom:6px;">
          <div>
            <div style="font-size:12.5px; font-weight:700;">${escapeHtml(j.text)}</div>
            <div style="font-size:10.5px; color:var(--text-secondary);">${j.dateKey}</div>
          </div>
          <button class="card-act-btn act-del" style="padding:4px 8px;" onclick="hpDeleteJournal('${j.id}')">🗑️</button>
        </div>`).join('');
  }
}

// =========================================================================
// HOOKS EXPOSED TO DAYPULSE CORE (app.js)
// =========================================================================
window.hpOnThemeChanged = function() {
  hpSyncNativeConfig();
};

window.hpSetFocusHold = function(untilMs) {
  hpState.runtime.focusHoldUntil = untilMs || 0;
  hpSaveState(true);
  hpRenderStatusLines();
};

window.hpGetPendingFutureNotifications = function() {
  const now = Date.now();
  return hpState.scheduledPings
    .filter(s => !s.sent && s.atMs > now)
    .map(s => ({
      id: hashToIntId(s.id),
      title: '⏳ Future-Self Happy Ping',
      body: s.text,
      channelId: 'daypulse_alarm_vibrate',
      smallIcon: 'ic_stat_daypulse',
      schedule: { at: new Date(s.atMs), allowWhileIdle: true },
      extra: { kind: 'hp_scheduled', text: s.text }
    }));
};

window.hpShowScheduledNow = function(text) {
  hpOpenPopupCard({ id: 'sched_' + Date.now(), text, category: 'custom', categoryLabel: 'Future-Self Ping', emoji: '⏳', color: '#8B5CF6' });
};

window.hpTickSecond = function() {
  // Check due Future-Self Scheduled Pings in foreground
  const now = Date.now();
  let changed = false;
  hpState.scheduledPings.forEach(sp => {
    if (!sp.sent && sp.atMs <= now) {
      sp.sent = true;
      changed = true;
      window.hpShowScheduledNow(sp.text);
    }
  });
  if (changed) { hpSaveState(false); hpRenderStudio(); }

  // Web-preview periodic check (on Android, native AlarmManager handles it even when screen is OFF!)
  if (!isNativeAndroid() && hpState.settings.enabled && hpState.runtime.nextFireAt > 0 && now >= hpState.runtime.nextFireAt) {
    if (!hpGetBlockReason()) {
      hpState.runtime.nextFireAt = now + (hpState.settings.intervalMinutes || 60) * 60000;
      hpTriggerNow(false);
    } else {
      hpState.runtime.nextFireAt = now + 60000;
    }
  }
};

window.hpExportState = function() { return hpState; };
window.hpImportState = function(data) {
  if (!data || !data.settings) return;
  hpState = Object.assign(getDefaultHpState(), data);
  hpSaveState(true);
  hpRenderHub();
  hpRenderWellnessReview();
};
window.hpResetAll = function() {
  localStorage.removeItem(HP_STORAGE_KEY);
  hpState = getDefaultHpState();
  hpSyncNativeConfig();
};
window.hpRenderHub = hpRenderHub;
window.hpRenderWellnessReview = hpRenderWellnessReview;
window.hpSyncNativeConfig = hpSyncNativeConfig;
window.hpClosePopupCard = hpClosePopupCard;

// =========================================================================
// BOOTSTRAP HAPPY PING ENGINE
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  hpLoadState();
  hpRenderHub();
  hpRenderPomo();
  hpRenderWellnessReview();
  hpSyncNativeConfig();
  hpDrainNativeEvents();

  // Refresh countdowns every 20 seconds
  setInterval(hpRenderStatusLines, 20000);

  // Drain lockscreen popup events whenever user returns to the app
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      hpDrainNativeEvents();
      hpCheckPermissions();
    }
  });
  window.addEventListener('focus', () => {
    hpDrainNativeEvents();
    hpCheckPermissions();
  });
});
