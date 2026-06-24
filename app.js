'use strict';

// ── Config ──────────────────────────────────────────────────────────────────
const DEFAULT_ROUTE = {
  from: { name: 'ул. Кошкарбаева, 34', lat: 51.1257, lon: 71.5116 },
  to:   { name: 'ул. Туркестан, 8/2',  lat: 51.1143, lon: 71.4290 }
};

// Bus schedule: departure times from stop "Кошкарбаева" for bus №57
const BUS_SCHEDULE = {
  57: [
    '06:00','06:20','06:40','07:00','07:15','07:30','07:40','07:50',
    '08:00','08:10','08:20','08:30','08:40','08:50','09:00','09:15',
    '09:30','09:45','10:00','10:20','10:40','11:00','11:20','11:40',
    '12:00','12:20','12:40','13:00','13:20','13:40','14:00','14:20',
    '14:40','15:00','15:20','15:40','16:00','16:15','16:30','16:45',
    '17:00','17:10','17:20','17:30','17:40','17:50','18:00','18:15',
    '18:30','18:45','19:00','19:20','19:40','20:00','20:30','21:00',
    '21:30','22:00','22:30','23:00'
  ],
  3: [
    '06:30','07:00','07:30','08:00','08:30','09:00','09:30','10:00',
    '10:30','11:00','11:30','12:00','12:30','13:00','13:30','14:00',
    '14:30','15:00','15:30','16:00','16:30','17:00','17:30','18:00',
    '18:30','19:00','19:30','20:00','20:30','21:00','21:30','22:00'
  ]
};

// Peak hours: 08:00–09:30
const PEAK = { start: 8 * 60, end: 9 * 60 + 30 };

// ── Storage ──────────────────────────────────────────────────────────────────
function loadRoute() {
  try {
    const saved = localStorage.getItem('route');
    return saved ? JSON.parse(saved) : null;
  } catch { return null; }
}

function saveRoute(route) {
  localStorage.setItem('route', JSON.stringify(route));
}

function loadSettings() {
  try {
    const s = localStorage.getItem('settings');
    return s ? JSON.parse(s) : { notifications: false, theme: 'auto' };
  } catch { return { notifications: false, theme: 'auto' }; }
}

function saveSettings(s) {
  localStorage.setItem('settings', JSON.stringify(s));
}

// ── Time helpers ─────────────────────────────────────────────────────────────
function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function parseMinutes(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

function formatTime(minutes) {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function isPeak(minutes) {
  return minutes >= PEAK.start && minutes < PEAK.end;
}

function travelMinutes(departureMin) {
  return isPeak(departureMin) ? 55 : 30;
}

// ── Bus logic ─────────────────────────────────────────────────────────────────
function nextBuses(busNum, fromNow, count = 3) {
  const schedule = BUS_SCHEDULE[busNum];
  if (!schedule) return [];
  const result = [];
  for (const t of schedule) {
    const m = parseMinutes(t);
    if (m >= fromNow) {
      result.push({ time: t, minutes: m });
      if (result.length >= count) break;
    }
  }
  return result;
}

function getRecommendation(now) {
  // Suggest going out ~5 min before next bus that avoids peak
  const upcoming = nextBuses(57, now - 2);
  for (const bus of upcoming) {
    const leaveTime = bus.minutes - 5;
    if (!isPeak(bus.minutes)) {
      return { bus, leaveTime, peak: false };
    }
  }
  // All upcoming are peak — suggest after peak
  const postPeak = nextBuses(57, PEAK.end);
  if (postPeak.length) {
    return { bus: postPeak[0], leaveTime: postPeak[0].minutes - 5, peak: true };
  }
  return upcoming.length ? { bus: upcoming[0], leaveTime: upcoming[0].minutes - 5, peak: isPeak(upcoming[0].minutes) } : null;
}

// ── Navigator deep-links ──────────────────────────────────────────────────────
function buildLinks(route) {
  const { from, to } = route;
  return {
    gis:  `https://2gis.kz/astana/directions/points/${from.lon},${from.lat}|${to.lon},${to.lat}?transport=transit`,
    ya:   `https://yandex.kz/maps/?rtext=${from.lat},${from.lon}~${to.lat},${to.lon}&rtt=mt`,
    goog: `https://www.google.com/maps/dir/${from.lat},${from.lon}/${to.lat},${to.lon}/data=!4m1!3e3`
  };
}

// ── DOM refs ──────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const onboarding   = $('onboarding');
const appRoot      = $('app');
const headerSub    = $('header-sub');
const trafficBanner = $('traffic-banner');
const timeline     = $('timeline');
const btnGIS       = $('btn-gis');
const btnYa        = $('btn-ya');
const btnGoog      = $('btn-goog');
const scheduleList = $('schedule-list');
const tabs         = document.querySelectorAll('.tab-btn');
const pages        = document.querySelectorAll('.page');

// ── Navigation ────────────────────────────────────────────────────────────────
function showTab(name) {
  pages.forEach(p => p.classList.toggle('active', p.dataset.page === name));
  tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === name));
  if (name === 'schedule') renderSchedule();
}

tabs.forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));

// ── Onboarding ────────────────────────────────────────────────────────────────
$('onboarding-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const fromName = $('ob-from').value.trim() || DEFAULT_ROUTE.from.name;
  const toName   = $('ob-to').value.trim()   || DEFAULT_ROUTE.to.name;
  const route = {
    from: { name: fromName, lat: DEFAULT_ROUTE.from.lat, lon: DEFAULT_ROUTE.from.lon },
    to:   { name: toName,   lat: DEFAULT_ROUTE.to.lat,   lon: DEFAULT_ROUTE.to.lon }
  };
  saveRoute(route);
  onboarding.classList.add('hidden');
  appRoot.style.display = '';
  renderAll(route);
});

// ── Main render ───────────────────────────────────────────────────────────────
function renderAll(route) {
  const now = nowMinutes();
  headerSub.textContent = `${route.from.name} → ${route.to.name}`;
  renderTraffic(now);
  renderTimeline(route, now);
  renderNavButtons(route);
}

function renderTraffic(now) {
  const peak = isPeak(now);
  trafficBanner.className = `traffic-banner ${peak ? 'red' : 'green'}`;
  if (peak) {
    trafficBanner.innerHTML = `
      <span class="icon">🔴</span>
      <div class="info">
        <div>Сейчас час пик — дорога займёт ~55 мин</div>
        <div class="label">Рекомендуем выехать после 09:30</div>
      </div>`;
  } else {
    const rec = getRecommendation(now);
    const leaveStr = rec ? formatTime(rec.leaveTime) : '—';
    trafficBanner.innerHTML = `
      <span class="icon">🟢</span>
      <div class="info">
        <div>Сейчас свободно — ~30 мин в пути</div>
        <div class="label">Рекомендуем выйти в ${leaveStr}</div>
      </div>`;
  }
}

function renderTimeline(route, now) {
  const rec = getRecommendation(now);
  if (!rec) { timeline.innerHTML = '<p style="color:var(--text-muted);font-size:14px">Нет данных о рейсах</p>'; return; }

  const leaveHome   = rec.leaveTime;
  const boardBus    = rec.bus.minutes;
  const arriveWork  = boardBus + travelMinutes(boardBus);
  const next57      = nextBuses(57, now, 2);
  const next3       = nextBuses(3, now, 1);
  const waitMin     = boardBus - now;
  const waitStr     = waitMin <= 0 ? 'Сейчас' : waitMin === 1 ? 'через 1 мин' : `через ${waitMin} мин`;

  timeline.innerHTML = `
    <div class="timeline-item">
      <div class="tl-dot"><div class="dot green"></div><div class="tl-line"></div></div>
      <div class="tl-content">
        <div class="tl-time">${formatTime(leaveHome)}</div>
        <div class="tl-title">🏠 Выйти из дома</div>
      </div>
    </div>
    <div class="timeline-item">
      <div class="tl-dot"><div class="dot"></div><div class="tl-line"></div></div>
      <div class="tl-content">
        <div class="tl-time">${formatTime(boardBus)}</div>
        <div class="tl-title">🚏 Остановка «Кошкарбаева»</div>
        <div>
          <span class="bus-badge">🚌 №57</span>
          ${next3.length ? `<span class="bus-badge alt">№3</span>` : ''}
        </div>
        <div class="countdown ${waitMin <= 5 ? 'urgent' : ''}">${waitStr}</div>
        ${next57.length > 1 ? `<div class="tl-sub">Следующий №57: ${next57[1].time}</div>` : ''}
      </div>
    </div>
    <div class="timeline-item">
      <div class="tl-dot"><div class="dot"></div><div class="tl-line"></div></div>
      <div class="tl-content">
        <div class="tl-time">${formatTime(arriveWork - 5)}</div>
        <div class="tl-title">🚏 Выход у ул. Туркестан</div>
        <div class="tl-sub">Р-н Керуен</div>
      </div>
    </div>
    <div class="timeline-item">
      <div class="tl-dot"><div class="dot green"></div></div>
      <div class="tl-content">
        <div class="tl-time">${formatTime(arriveWork)}</div>
        <div class="tl-title">🏢 ${route.to.name} ✓</div>
        <div class="tl-sub">~${travelMinutes(boardBus)} мин в пути</div>
      </div>
    </div>`;
}

function renderNavButtons(route) {
  const links = buildLinks(route);
  btnGIS.href  = links.gis;
  btnYa.href   = links.ya;
  btnGoog.href = links.goog;
}

// ── Schedule page ─────────────────────────────────────────────────────────────
function renderSchedule() {
  const now = nowMinutes();
  const rows = BUS_SCHEDULE[57].map(t => {
    const m = parseMinutes(t);
    const peak = isPeak(m);
    const dur = travelMinutes(m);
    const isCurrent = m >= now && m < now + 20;
    return `
      <div class="sched-row ${isCurrent ? 'now' : ''}">
        <span class="sched-time">${t}</span>
        <span class="sched-dur">${dur} мин · №57</span>
        <span class="sched-badge ${peak ? 'red' : 'green'}">${peak ? 'Пик' : 'Свободно'}</span>
      </div>`;
  }).join('');
  scheduleList.innerHTML = rows;
}

// ── Settings page ─────────────────────────────────────────────────────────────
function initSettings(route, settings) {
  $('set-from').value = route.from.name;
  $('set-to').value   = route.to.name;
  $('set-notif').checked = settings.notifications;
  $('set-theme').checked = settings.theme === 'dark';
}

$('settings-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const route = loadRoute() || { ...DEFAULT_ROUTE };
  route.from.name = $('set-from').value.trim() || route.from.name;
  route.to.name   = $('set-to').value.trim()   || route.to.name;
  saveRoute(route);

  const settings = loadSettings();
  settings.notifications = $('set-notif').checked;
  settings.theme = $('set-theme').checked ? 'dark' : 'auto';
  saveSettings(settings);
  applyTheme(settings.theme);

  if (settings.notifications) requestNotifPermission();
  headerSub.textContent = `${route.from.name} → ${route.to.name}`;
  renderAll(route);
  showTab('home');
});

// ── Theme ─────────────────────────────────────────────────────────────────────
function applyTheme(theme) {
  if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
  else document.documentElement.removeAttribute('data-theme');
}

$('btn-theme').addEventListener('click', () => {
  const settings = loadSettings();
  settings.theme = settings.theme === 'dark' ? 'auto' : 'dark';
  saveSettings(settings);
  applyTheme(settings.theme);
  $('btn-theme').textContent = settings.theme === 'dark' ? '☀️' : '🌙';
});

// ── Notifications ─────────────────────────────────────────────────────────────
async function requestNotifPermission() {
  if (!('Notification' in window)) return;
  await Notification.requestPermission();
}

function scheduleLeaveNotification(route) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const now = nowMinutes();
  const rec = getRecommendation(now);
  if (!rec) return;
  const notifIn = (rec.leaveTime - 10) - now;
  if (notifIn <= 0 || notifIn > 60) return;
  setTimeout(() => {
    new Notification('🚌 Пора выходить!', {
      body: `Автобус №57 в ${rec.bus.time}. Выйдите из ${route.from.name}.`,
      icon: '/icons/icon-192.png'
    });
  }, notifIn * 60 * 1000);
}

// ── Init ──────────────────────────────────────────────────────────────────────
function init() {
  const route    = loadRoute();
  const settings = loadSettings();

  applyTheme(settings.theme);
  $('btn-theme').textContent = settings.theme === 'dark' ? '☀️' : '🌙';

  if (!route) {
    onboarding.classList.remove('hidden');
    appRoot.style.display = 'none';
    return;
  }

  onboarding.classList.add('hidden');
  appRoot.style.display = '';
  initSettings(route, settings);
  renderAll(route);
  showTab('home');
  scheduleLeaveNotification(route);

  // Refresh countdown every 30s
  setInterval(() => {
    const r = loadRoute();
    if (r) renderAll(r);
  }, 30_000);
}

// ── Service Worker ────────────────────────────────────────────────────────────
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

document.addEventListener('DOMContentLoaded', init);
