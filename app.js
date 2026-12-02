(() => {
  'use strict';

  const DB_NAME = 'ad-astra-local';
  const DB_STORE = 'app-data';
  const STATE_KEY = 'main';
  const LOCAL_FALLBACK_KEY = 'ad-astra-fallback-v1';
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const COLORS = [
    { name: 'Lavender', value: '#c8aff9' },
    { name: 'Periwinkle', value: '#91a9eb' },
    { name: 'Teal', value: '#78c9c0' },
    { name: 'Rose', value: '#d996ad' },
    { name: 'Sage', value: '#9dcaa5' },
    { name: 'Amber', value: '#dfbd79' },
    { name: 'Ice blue', value: '#91c2df' }
  ];
  const ICONS = ['✦', '✧', '☾', '☀', '♧', '♡', '✎', '⌁', '⚑', '◈', '☕', '📚', '🚶', '🏃', '🧘', '🎨', '💻', '🎸', '🌱', '🪐'];
  const STAR_NOTES = [
    { title: 'A note from the night sky', body: 'The stars are not going anywhere. Take a moment to look up when the sky is clear.' },
    { title: 'Small light, long distance', body: 'Light from distant stars travels a long way to reach you. Small efforts travel farther than they seem.' },
    { title: 'In your own orbit', body: 'A steady orbit is not standing still. It is movement, repeated with intention.' },
    { title: 'The patient universe', body: 'Most things worth seeing take time. Give your work enough nights to become a constellation.' },
    { title: 'Keep your bearings', body: 'A difficult day does not erase your direction. Return to the work, one small action at a time.' }
  ];

  let state = { version: 1, trackers: [], checkins: [], goals: [], journal: [], settings: { noteIndex: 0 } };
  let activeView = 'home';
  let deferredInstallPrompt = null;
  let toastTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const modalRoot = $('#modal-root');

  function makeId() {
    return (crypto && crypto.randomUUID) ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function dateFromISO(value) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }
  function isoFromDate(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  function addDays(date, amount) {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    result.setDate(result.getDate() + amount);
    return result;
  }
  function startOfWeek(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    const daysSinceMonday = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - daysSinceMonday);
    return d;
  }
  function startOfMonth(date) { return new Date(date.getFullYear(), date.getMonth(), 1, 12); }
  function startOfYear(date) { return new Date(date.getFullYear(), 0, 1, 12); }
  function addPeriod(date, frequency, amount) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    if (frequency === 'day') d.setDate(d.getDate() + amount);
    if (frequency === 'week') d.setDate(d.getDate() + (7 * amount));
    if (frequency === 'month') d.setMonth(d.getMonth() + amount, 1);
    if (frequency === 'year') d.setFullYear(d.getFullYear() + amount, 0, 1);
    return d;
  }
  function periodStart(date, frequency) {
    if (frequency === 'day') return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    if (frequency === 'week') return startOfWeek(date);
    if (frequency === 'month') return startOfMonth(date);
    return startOfYear(date);
  }
  function periodKey(date, frequency) {
    const start = periodStart(date, frequency);
    if (frequency === 'day') return isoFromDate(start);
    if (frequency === 'week') return isoFromDate(start);
    if (frequency === 'month') return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`;
    return String(start.getFullYear());
  }
  function keyToStart(key, frequency) {
    if (frequency === 'year') return new Date(Number(key), 0, 1, 12);
    if (frequency === 'month') {
      const [y, m] = key.split('-').map(Number);
      return new Date(y, m - 1, 1, 12);
    }
    return dateFromISO(key);
  }
  function periodEnd(start, frequency) {
    if (frequency === 'day') return start;
    if (frequency === 'week') return addDays(start, 6);
    if (frequency === 'month') return new Date(start.getFullYear(), start.getMonth() + 1, 0, 12);
    return new Date(start.getFullYear(), 11, 31, 12);
  }
  function formatDate(date, options = { month: 'short', day: 'numeric' }) {
    return new Intl.DateTimeFormat(undefined, options).format(date);
  }
  function formatPeriod(key, frequency) {
    const start = keyToStart(key, frequency);
    if (frequency === 'day') return formatDate(start, { weekday: 'short', month: 'short', day: 'numeric' });
    if (frequency === 'week') return `Week of ${formatDate(start, { month: 'short', day: 'numeric' })}`;
    if (frequency === 'month') return formatDate(start, { month: 'short', year: 'numeric' });
    return String(start.getFullYear());
  }
  function currentPeriodKey(tracker, date = todayISO()) {
    return periodKey(dateFromISO(date), tracker.frequency);
  }
  function colorFor(tracker) {
    return COLORS.find(c => c.value === tracker.color)?.value || COLORS[0].value;
  }
  function formatUnit(tracker, amount = 2) {
    const raw = String(tracker.unit || 'sessions').trim() || 'sessions';
    const lower = raw.toLowerCase();
    if (amount === 1) {
      if (lower.endsWith('ies') && raw.length > 3) return raw.slice(0, -3) + 'y';
      if (lower.endsWith('s') && !lower.endsWith('ss')) return raw.slice(0, -1);
      return raw;
    }
    if (lower.endsWith('s')) return raw;
    if (lower.endsWith('y') && raw.length > 1 && !/[aeiou]y$/i.test(raw)) return raw.slice(0, -1) + 'ies';
    return raw + 's';
  }
  function activeTrackers() { return state.trackers.filter(t => !t.archived); }
  function trackerById(id) { return state.trackers.find(t => t.id === id); }
  function checkinsFor(trackerId, startISO, endISO) {
    return state.checkins.filter(c => c.trackerId === trackerId && c.date >= startISO && c.date <= endISO);
  }
  function countForDate(trackerId, date) {
    return state.checkins.filter(c => c.trackerId === trackerId && c.date === date).reduce((sum, c) => sum + (Number(c.amount) || 1), 0);
  }
  function countForPeriod(tracker, key) {
    const start = keyToStart(key, tracker.frequency);
    const end = periodEnd(start, tracker.frequency);
    return checkinsFor(tracker.id, isoFromDate(start), isoFromDate(end)).reduce((sum, c) => sum + (Number(c.amount) || 1), 0);
  }
  function checkinsCountForPeriod(tracker, key) {
    const start = keyToStart(key, tracker.frequency);
    const end = periodEnd(start, tracker.frequency);
    return checkinsFor(tracker.id, isoFromDate(start), isoFromDate(end)).length;
  }
  function scheduledDays(tracker) { return Array.isArray(tracker.schedule) ? tracker.schedule : []; }
  function isScheduledDay(tracker, date) {
    const schedule = scheduledDays(tracker);
    return !schedule.length || schedule.includes(dateFromISO(date).getDay());
  }
  function isPeriodMet(tracker, key) {
    const count = countForPeriod(tracker, key);
    if (count < Number(tracker.target || 1)) return false;
    if ((tracker.frequency === 'day' || tracker.frequency === 'week') && scheduledDays(tracker).length) {
      const start = keyToStart(key, tracker.frequency);
      const end = periodEnd(start, tracker.frequency);
      for (let day = new Date(start); day <= end; day = addDays(day, 1)) {
        const iso = isoFromDate(day);
        if (scheduledDays(tracker).includes(day.getDay()) && countForDate(tracker.id, iso) < 1) return false;
      }
    }
    return true;
  }
  function isPeriodOverTarget(tracker, key) {
    return countForPeriod(tracker, key) > Number(tracker.target || 1);
  }
  function periodCompletionRatio(tracker, key) {
    const target = Number(tracker.target || 1);
    const amount = countForPeriod(tracker, key);
    let ratio = Math.min(1, amount / target);
    if (tracker.frequency === 'day' && scheduledDays(tracker).length) {
      const day = keyToStart(key, 'day');
      if (!scheduledDays(tracker).includes(day.getDay())) return null;
    }
    if (tracker.frequency === 'week' && scheduledDays(tracker).length) {
      const start = keyToStart(key, 'week');
      const end = periodEnd(start, 'week');
      let completedScheduledDays = 0;
      for (let day = new Date(start); day <= end; day = addDays(day, 1)) {
        if (scheduledDays(tracker).includes(day.getDay()) && countForDate(tracker.id, isoFromDate(day)) >= 1) completedScheduledDays++;
      }
      ratio = Math.min(ratio, completedScheduledDays / scheduledDays(tracker).length);
    }
    return ratio;
  }
  function getStreak(tracker) {
    const today = dateFromISO(todayISO());
    let cursor = periodStart(today, tracker.frequency);
    let streak = 0;
    const todayKey = periodKey(today, tracker.frequency);
    const currentMet = isPeriodMet(tracker, todayKey);
    if (!currentMet) cursor = addPeriod(cursor, tracker.frequency, -1);
    for (let i = 0; i < 2500; i++) {
      const key = periodKey(cursor, tracker.frequency);
      if (tracker.frequency === 'day' && scheduledDays(tracker).length && !scheduledDays(tracker).includes(cursor.getDay())) {
        cursor = addPeriod(cursor, 'day', -1);
        continue;
      }
      if (!isPeriodMet(tracker, key)) break;
      streak++;
      cursor = addPeriod(cursor, tracker.frequency, -1);
    }
    return streak;
  }
  function totalActiveDays() {
    return new Set(state.checkins.map(c => c.date)).size;
  }
  function totalCheckins() {
    return state.checkins.reduce((sum, c) => sum + (Number(c.amount) || 1), 0);
  }
  function overallDayCount(date) {
    return state.checkins.filter(c => c.date === date).reduce((sum, c) => sum + (Number(c.amount) || 1), 0);
  }
  function completionLevel(count, target) {
    if (count <= 0) return 0;
    if (count > target) return 5;
    const ratio = count / target;
    if (ratio >= 1) return 5;
    if (ratio >= .75) return 4;
    if (ratio >= .5) return 3;
    if (ratio >= .25) return 2;
    return 1;
  }
  function cellClass(count, target, tracker, key) {
    const ratio = periodCompletionRatio(tracker, key);
    if (ratio === null) return 'heat-cell rest-day';
    if (count > target && isPeriodMet(tracker, key)) return `heat-cell gold ${count > target + Math.max(1, target * .5) ? 'gold-2' : ''}`;
    if (ratio <= 0) return 'heat-cell';
    const level = ratio >= 1 ? 5 : ratio >= .75 ? 4 : ratio >= .5 ? 3 : ratio >= .25 ? 2 : 1;
    return `heat-cell level-${level}`;
  }
  function buildPeriods(frequency, limit) {
    const today = dateFromISO(todayISO());
    const current = periodStart(today, frequency);
    const periods = [];
    for (let i = limit - 1; i >= 0; i--) {
      const start = addPeriod(current, frequency, -i);
      periods.push(periodKey(start, frequency));
    }
    return periods;
  }
  function renderHeatmap(tracker, compact = false) {
    const frequency = tracker.frequency || 'day';
    const mode = frequency !== 'day' && tracker.heatView === 'days' ? 'days' : 'period';
    const toggles = frequency === 'day' ? '' : `<div class="heatmap-view-toggle"><button class="${mode === 'period' ? 'active' : ''}" data-action="set-heat-view" data-id="${tracker.id}" data-view="period">Commitment</button><button class="${mode === 'days' ? 'active' : ''}" data-action="set-heat-view" data-id="${tracker.id}" data-view="days">Daily activity</button></div>`;
    if (mode === 'days') {
      const dates = buildPeriods('day', 84);
      const cells = dates.map(date => {
        const amount = countForDate(tracker.id, date);
        const level = amount === 0 ? 0 : amount === 1 ? 1 : amount === 2 ? 2 : amount <= 4 ? 3 : 4;
        const title = `${formatDate(dateFromISO(date), { weekday: 'short', month: 'short', day: 'numeric' })} · ${amount} ${formatUnit(tracker, amount)} logged`;
        return `<button class="heat-cell ${level ? `level-${level}` : ''} ${date === todayISO() ? 'today-cell' : ''}" style="--tracker-color:${colorFor(tracker)}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}" data-action="show-tracker-day" data-tracker="${tracker.id}" data-date="${date}"></button>`;
      }).join('');
      return `${toggles}<div class="heatmap-grid daily" style="--tracker-color:${colorFor(tracker)}">${cells}</div><div class="heatmap-legend"><span>Daily activity · each square is a date</span><span class="legend-samples"><i></i><i></i><i></i><i></i></span></div>`;
    }
    const count = frequency === 'day' ? 84 : frequency === 'week' ? 26 : frequency === 'month' ? 24 : 8;
    const periods = buildPeriods(frequency, count);
    const gridClass = frequency === 'day' ? 'daily' : frequency === 'week' ? 'weekly' : frequency === 'month' ? 'monthly' : 'yearly';
    const cells = periods.map(key => {
      const amount = countForPeriod(tracker, key);
      const target = Number(tracker.target || 1);
      const ratio = periodCompletionRatio(tracker, key);
      const scheduledText = frequency === 'week' && scheduledDays(tracker).length ? ` · ${scheduledDays(tracker).filter(day => {
        const start = keyToStart(key, 'week');
        const end = periodEnd(start, 'week');
        for (let d = new Date(start); d <= end; d = addDays(d, 1)) if (d.getDay() === day) return countForDate(tracker.id, isoFromDate(d)) >= 1;
        return false;
      }).length}/${scheduledDays(tracker).length} planned days` : '';
      const isRest = ratio === null;
      const title = isRest ? `${formatPeriod(key, frequency)} · Rest day` : `${formatPeriod(key, frequency)} · ${amount}/${target} ${tracker.unit || 'sessions'}${scheduledText}${amount > target && isPeriodMet(tracker, key) ? ' · over target' : ''}`;
      const isToday = frequency === 'day' && key === todayISO();
      return `<button class="${cellClass(amount, target, tracker, key)} ${isToday ? 'today-cell' : ''}" style="--tracker-color:${colorFor(tracker)}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}" data-action="show-period" data-tracker="${tracker.id}" data-period="${key}"></button>`;
    }).join('');
    const targetLabel = `Each square = ${frequency === 'day' ? 'one day' : frequency === 'week' ? 'one week' : frequency === 'month' ? 'one month' : 'one year'}`;
    return `${toggles}<div class="heatmap-grid ${gridClass}" style="--tracker-color:${colorFor(tracker)}">${cells}</div><div class="heatmap-legend"><span>${escapeHtml(targetLabel)}</span><span class="legend-samples"><i></i><i></i><i></i><i></i><i></i></span></div>`;
  }
  function renderOverallHeatmap() {
    const periods = buildPeriods('day', 84);
    const cells = periods.map(date => {
      const amount = overallDayCount(date);
      const level = amount === 0 ? 0 : amount === 1 ? 1 : amount <= 3 ? 2 : amount <= 5 ? 3 : 4;
      const title = `${formatDate(dateFromISO(date), { weekday: 'short', month: 'short', day: 'numeric' })} · ${amount} ${amount === 1 ? 'check-in' : 'check-ins'}`;
      return `<button class="heat-cell ${level ? `level-${level}` : ''} ${date === todayISO() ? 'today-cell' : ''}" style="--tracker-color:#b8a4eb" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}" data-action="show-overall-day" data-date="${date}"></button>`;
    }).join('');
    return `<div class="heatmap-grid daily" style="--tracker-color:#b8a4eb">${cells}</div>`;
  }
  function trackerFrequencyText(tracker) {
    const n = Number(tracker.target || 1);
    const unit = tracker.unit || 'sessions';
    const period = { day: 'day', week: 'week', month: 'month', year: 'year' }[tracker.frequency];
    const schedule = scheduledDays(tracker);
    const scheduleText = schedule.length && ['day', 'week'].includes(tracker.frequency) ? ` · ${schedule.map(d => DAY_NAMES[d]).join(', ')}` : '';
    return `${n} ${formatUnit(tracker, n)} / ${period}${scheduleText}`;
  }
  function trackerDueText(tracker) {
    const key = currentPeriodKey(tracker);
    const count = countForPeriod(tracker, key);
    const target = Number(tracker.target || 1);
    if (tracker.frequency === 'day' && scheduledDays(tracker).length && !isScheduledDay(tracker, todayISO())) {
      return `Rest day · ${count}/${target} today`;
    }
    return `${count}/${target} ${tracker.unit || 'sessions'} this ${tracker.frequency}`;
  }
  function recentCheckinsMarkup(tracker) {
    const items = state.checkins.filter(c => c.trackerId === tracker.id).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 7);
    if (!items.length) return `<p class="form-help">No check-ins yet. Your history will appear here.</p>`;
    return items.map(c => `<div class="recent-entry"><span>${escapeHtml(formatDate(dateFromISO(c.date), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</span><strong>${Number(c.amount) || 1} ${escapeHtml(formatUnit(tracker, Number(c.amount) || 1))}</strong></div>`).join('');
  }
  function renderTrackerCard(tracker) {
    const key = currentPeriodKey(tracker);
    const amount = countForPeriod(tracker, key);
    const target = Number(tracker.target || 1);
    const progress = Math.min(100, Math.round((amount / target) * 100));
    const streak = getStreak(tracker);
    const expanded = tracker.expanded ? 'open' : '';
    return `<article class="panel tracker-card" style="--tracker-color:${colorFor(tracker)}">
      <div class="tracker-card-head">
        <div class="tracker-identity">
          <span class="tracker-icon">${escapeHtml(tracker.icon || '✦')}</span>
          <div><h3>${escapeHtml(tracker.name)}</h3><p>${escapeHtml(trackerFrequencyText(tracker))}</p></div>
        </div>
        <button class="tracker-menu" title="Edit tracker" aria-label="Edit ${escapeHtml(tracker.name)}" data-action="edit-tracker" data-id="${tracker.id}">···</button>
      </div>
      <div class="tracker-period-summary"><strong>${amount}<span style="font-size:10px;color:var(--muted);font-weight:500"> / ${target}</span></strong><span>${escapeHtml(formatPeriod(key, tracker.frequency))}</span></div>
      <div class="tracker-progress"><span style="width:${progress}%"></span></div>
      ${renderHeatmap(tracker, true)}
      <div class="tracker-card-actions">
        <span class="streak-chip">✦ <strong>${streak}</strong> ${tracker.frequency === 'day' ? 'day' : tracker.frequency === 'week' ? 'week' : tracker.frequency === 'month' ? 'month' : 'year'} streak</span>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="button button-subtle button-small" data-action="toggle-history" data-id="${tracker.id}">${expanded ? 'Hide history' : 'History'}</button>
          <button class="button button-primary button-small" data-action="check-in" data-id="${tracker.id}">+ Check in</button>
        </div>
      </div>
      <div class="tracker-extra ${expanded}" id="extra-${tracker.id}">${recentCheckinsMarkup(tracker)}</div>
    </article>`;
  }
  function renderTodayItem(tracker) {
    const key = currentPeriodKey(tracker);
    const count = countForPeriod(tracker, key);
    const target = Number(tracker.target || 1);
    const isRest = tracker.frequency === 'day' && scheduledDays(tracker).length && !isScheduledDay(tracker, todayISO());
    return `<div class="today-item" style="--tracker-color:${colorFor(tracker)}">
      <span class="tracker-dot">${escapeHtml(tracker.icon || '✦')}</span>
      <div class="today-name"><strong>${escapeHtml(tracker.name)}</strong><small>${escapeHtml(trackerFrequencyText(tracker))}${isRest ? ' · Rest day' : ''}</small></div>
      <span class="today-count">${count}/${target}</span>
      <button class="round-check" data-action="check-in" data-id="${tracker.id}" aria-label="Check in ${escapeHtml(tracker.name)}" title="Quick check-in" ${isRest ? 'disabled' : ''}>+</button>
    </div>`;
  }
  function getWeekOverview() {
    const start = startOfWeek(dateFromISO(todayISO()));
    const end = addDays(start, 6);
    let done = 0;
    let planned = 0;
    for (const tracker of activeTrackers()) {
      if (tracker.frequency === 'day') {
        const sched = scheduledDays(tracker);
        const plannedDays = sched.length ? sched : [1, 2, 3, 4, 5, 6, 0];
        planned += plannedDays.length * Number(tracker.target || 1);
        for (let day = new Date(start); day <= end; day = addDays(day, 1)) {
          if (plannedDays.includes(day.getDay())) done += Math.min(countForDate(tracker.id, isoFromDate(day)), Number(tracker.target || 1));
        }
      } else if (tracker.frequency === 'week') {
        const key = periodKey(start, 'week');
        planned += Number(tracker.target || 1);
        done += Math.round(Number(tracker.target || 1) * (periodCompletionRatio(tracker, key) || 0));
      }
    }
    return { done, planned, ratio: planned ? Math.min(100, Math.round(done / planned * 100)) : 0 };
  }
  function renderMilestones() {
    const days = totalActiveDays();
    const milestones = [7, 30, 100, 365];
    return milestones.map(n => {
      const earned = days >= n;
      const left = Math.max(0, n - days);
      return `<div class="milestone-row ${earned ? 'earned' : ''}"><span class="milestone-star">✦</span><div><strong>${n} active days</strong><small>${earned ? 'A constellation made by showing up.' : `${left} more ${left === 1 ? 'active day' : 'active days'} to go`}</small></div><span class="milestone-status">${earned ? 'Earned' : `${Math.round(days / n * 100)}%`}</span></div>`;
    }).join('');
  }
  function renderHome() {
    const home = $('#view-home');
    const trackers = activeTrackers();
    const overview = getWeekOverview();
    const todayDone = trackers.filter(t => isPeriodMet(t, currentPeriodKey(t)) && t.frequency === 'day').length;
    const note = STAR_NOTES[(state.settings.noteIndex || 0) % STAR_NOTES.length];
    const todayFormatted = formatDate(dateFromISO(todayISO()), { weekday: 'long', month: 'long', day: 'numeric' });
    home.innerHTML = `
      <div class="hero-grid">
        <section class="panel hero-quote">
          <div class="eyebrow">A SMALL SPACE FOR BECOMING</div>
          <h1>Keep going.<br><span>Look up, too.</span></h1>
          <p class="main-quote">“The struggle itself toward the heights is enough to fill a man's heart. One must imagine Sisyphus happy.”</p>
          <p class="quote-credit">— Albert Camus, <em>The Myth of Sisyphus</em> (translation varies)</p>
          <div class="quote-actions"><button class="button button-primary" data-nav="trackers">Check in today ↗</button><button class="button button-subtle" data-nav="goals">Visit my goals</button></div>
        </section>
        <aside class="panel sky-note">
          <div class="orbit-art"><span class="orbit-three"></span><span class="orbit-star">✦</span></div>
          <div class="eyebrow">A LITTLE WONDER</div>
          <div class="sky-note-copy"><h3>${escapeHtml(note.title)}</h3><p>${escapeHtml(note.body)}</p></div>
          <button class="button button-subtle button-small" data-action="new-star-note">Another star fact ↻</button>
        </aside>
      </div>
      <div class="content-grid">
        <section class="panel panel-pad today-panel">
          <div class="section-heading"><div><h2>Today, gently</h2><p>${escapeHtml(todayFormatted)}</p></div><span class="pill">${todayDone} daily met</span></div>
          ${trackers.length ? `<div class="today-list">${trackers.map(renderTodayItem).join('')}</div>` : `<div class="empty-state" style="padding:22px 8px"><div class="empty-orbit">✦</div><h3>Begin with one small thing</h3><p>Add a tracker for something you want to keep showing up for.</p><button class="button button-primary" data-action="new-tracker">Create your first tracker</button></div>`}
          <div class="add-inline"><input class="input" id="quick-tracker-name" type="text" maxlength="40" placeholder="Add a little task or tracker…" aria-label="New tracker name"><button class="button button-primary" data-action="quick-add-tracker">Add</button></div>
        </section>
        <section class="panel panel-pad week-panel">
          <div class="section-heading"><div><h2>Your week in stars</h2><p>Planned practice, not perfection.</p></div></div>
          <div class="week-progress"><div class="progress-ring" style="--progress:${overview.ratio}%"><strong>${overview.ratio}%</strong></div><div class="week-progress-copy"><strong>${overview.done} / ${overview.planned} planned sessions</strong><span>Daily and weekly tracker targets</span><div class="progress-track" style="--progress:${overview.ratio}%"><span></span></div></div></div>
          <div class="stat-grid"><div class="stat-box"><strong>${totalCheckins()}</strong><span>check-ins</span></div><div class="stat-box"><strong>${totalActiveDays()}</strong><span>active days</span></div><div class="stat-box"><strong>${trackers.length}</strong><span>active trackers</span></div></div>
        </section>
      </div>
      <div class="lower-grid">
        <section class="panel panel-pad heatmap-panel">
          <div class="section-heading"><div><h2>Little constellations</h2><p>Your activity over the last 12 weeks.</p></div><button class="button button-subtle button-small" data-nav="trackers">Explore trackers ↗</button></div>
          <div class="heatmap-toolbar"><span>ALL ACTIVITIES</span><span>Each square = one day</span></div>
          ${renderOverallHeatmap()}
          <div class="heat-legend"><span>Less</span><span class="legend-samples"><i></i><i></i><i></i><i></i></span><span>More</span></div>
        </section>
        <section class="panel panel-pad">
          <div class="section-heading"><div><h2>Small victories</h2><p>Milestones that stay yours.</p></div></div>
          <div class="milestone-list">${renderMilestones()}</div>
        </section>
      </div>`;
  }
  function renderTrackers() {
    const root = $('#view-trackers');
    const trackers = activeTrackers();
    root.innerHTML = `<div class="page-heading"><div><h1>Your trackers</h1><p>Give your effort a place to gather.</p></div><button class="button button-primary" data-action="new-tracker">+ New tracker</button></div>
      ${trackers.length ? `<div class="tracker-grid">${trackers.map(renderTrackerCard).join('')}</div>` : `<section class="panel empty-state"><div class="empty-orbit">✦</div><h3>Your universe is still quiet.</h3><p>Create a tracker for a habit, practice or goal. Choose how often you want to do it, then let the heat map record the work.</p><button class="button button-primary" data-action="new-tracker">Create a tracker</button></section>`}
      ${state.trackers.some(t => t.archived) ? `<section class="panel panel-pad" style="margin-top:14px"><div class="section-heading"><div><h3>Archived trackers</h3><p>Past chapters, kept in your history.</p></div></div>${state.trackers.filter(t => t.archived).map(t => `<div class="period-day-row"><div><strong>${escapeHtml(t.icon || '✦')} ${escapeHtml(t.name)}</strong><small>${escapeHtml(trackerFrequencyText(t))} · ${state.checkins.filter(c => c.trackerId === t.id).length} recorded check-ins</small></div><button class="button button-subtle button-small" data-action="restore-tracker" data-id="${t.id}">Restore</button><button class="mini-action" data-action="delete-tracker" data-id="${t.id}" title="Delete permanently">×</button></div>`).join('')}</section>` : ''}
      <div class="panel panel-pad" style="margin-top:14px"><div class="section-heading"><div><h3>How your heat maps work</h3><p>Each tracker uses the time period you committed to.</p></div></div><div class="form-help" style="font-size:10px;max-width:720px">Daily trackers show one square per day. Weekly trackers show one square per week, monthly trackers one per month, and yearly trackers one per year. Color intensity shows progress towards the target; gold means you exceeded it. Tap any square to inspect and edit its underlying dates.</div></div>`;
  }
  function renderGoals() {
    const root = $('#view-goals');
    const goals = [...state.goals].sort((a, b) => Number(a.completed) - Number(b.completed) || (a.createdAt || '').localeCompare(b.createdAt || ''));
    root.innerHTML = `<div class="page-heading"><div><h1>Goals & milestones</h1><p>Keep a horizon in view, without forgetting the journey.</p></div><button class="button button-primary" data-action="new-goal">+ New goal</button></div>
      <div class="goals-layout">
        <section class="panel panel-pad"><div class="section-heading"><div><h2>Your goals</h2><p>Longer intentions, made visible.</p></div><span class="pill">${goals.filter(g => g.completed).length}/${goals.length} complete</span></div>
          <div class="goal-list">${goals.length ? goals.map(goal => `<article class="goal-card ${goal.completed ? 'completed' : ''}"><button class="goal-toggle" data-action="toggle-goal" data-id="${goal.id}" aria-label="Mark ${escapeHtml(goal.title)} ${goal.completed ? 'incomplete' : 'complete'}">${goal.completed ? '✓' : ''}</button><div class="goal-body"><div class="goal-title">${escapeHtml(goal.title)}</div>${goal.description ? `<div class="goal-description">${escapeHtml(goal.description)}</div>` : ''}${goal.dueDate ? `<div class="goal-date">Target date · ${escapeHtml(formatDate(dateFromISO(goal.dueDate), { month: 'long', day: 'numeric', year: 'numeric' }))}</div>` : ''}</div><button class="goal-delete" data-action="delete-goal" data-id="${goal.id}" aria-label="Delete goal">×</button></article>`).join('') : `<div class="empty-state" style="padding:24px 8px"><div class="empty-orbit">✧</div><h3>Choose a distant star.</h3><p>Add a goal that gives your daily effort a direction.</p><button class="button button-subtle" data-action="new-goal">Add a goal</button></div>`}</div>
        </section>
        <section class="panel panel-pad"><div class="section-heading"><div><h2>Small victories</h2><p>Earned through active days.</p></div></div><div class="milestone-list">${renderMilestones()}</div><div style="margin-top:15px;padding-top:13px;border-top:1px solid var(--border);color:var(--muted);font-size:10px;line-height:1.55">An active day is any calendar day with at least one recorded check-in. Your historical activity remains yours, even when a streak ends.</div></section>
      </div>`;
  }
  function renderJournal() {
    const root = $('#view-journal');
    const entries = [...state.journal].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
    root.innerHTML = `<div class="page-heading"><div><h1>Journal</h1><p>A record of what the work feels like, not just what it produces.</p></div></div>
      <div class="journal-layout">
        <section class="panel panel-pad"><div class="section-heading"><div><h2>Leave a note for yourself</h2><p>Daily reflections, observations or weekly reviews.</p></div></div>
          <form id="journal-form" class="journal-compose"><div class="form-field"><label for="journal-title">Title</label><input class="input" id="journal-title" name="title" maxlength="70" placeholder="A small observation…"></div><div class="form-grid"><div class="form-field"><label for="journal-date">Date</label><input class="input" id="journal-date" name="date" type="date" value="${todayISO()}" required></div><div class="form-field"><label for="journal-kind">Entry type</label><select class="select" id="journal-kind" name="kind"><option value="daily">Daily reflection</option><option value="weekly">Weekly review</option><option value="note">Note</option></select></div></div><div class="form-field"><label for="journal-body">Your thoughts</label><textarea class="textarea" id="journal-body" name="body" placeholder="What did you learn? What felt difficult? What do you want to remember?" required></textarea></div><button class="button button-primary" type="submit">Save entry</button></form>
        </section>
        <section class="panel panel-pad"><div class="section-heading"><div><h2>Reflections</h2><p>Your thoughts, kept in one place.</p></div><span class="pill">${entries.length} entries</span></div><div class="journal-list">${entries.length ? entries.map(entry => `<article class="journal-entry"><button class="entry-delete" data-action="delete-entry" data-id="${entry.id}" aria-label="Delete journal entry">×</button><time>${escapeHtml(formatDate(dateFromISO(entry.date), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))} · ${escapeHtml(entry.kind === 'weekly' ? 'Weekly review' : entry.kind === 'note' ? 'Note' : 'Daily reflection')}</time><h3>${escapeHtml(entry.title || 'Untitled reflection')}</h3><p>${escapeHtml(entry.body)}</p></article>`).join('') : `<div class="empty-state" style="padding:22px 8px"><div class="empty-orbit">☾</div><h3>Your pages are waiting.</h3><p>Write down something worth remembering.</p></div>`}</div></section>
      </div>`;
  }
  function renderAll() {
    renderHome();
    renderTrackers();
    renderGoals();
    renderJournal();
    setView(activeView, false);
  }
  function setView(view, focus = true) {
    if (!['home', 'trackers', 'goals', 'journal'].includes(view)) return;
    activeView = view;
    $$('.view').forEach(el => {
      const on = el.id === `view-${view}`;
      el.classList.toggle('active', on);
      el.hidden = !on;
    });
    $$('[data-nav]').forEach(el => el.classList.toggle('active', el.dataset.nav === view));
    if (focus) $('#app-main').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2300);
  }
  function openModal(title, subtitle, body, wide = false) {
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><div class="modal-head"><div><h2>${escapeHtml(title)}</h2>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div><button class="modal-close" data-action="close-modal" aria-label="Close">×</button></div><div class="modal-body">${body}</div></section></div>`;
    const first = $('input,button,textarea,select', modalRoot);
    if (first) setTimeout(() => first.focus(), 20);
  }
  function closeModal() { modalRoot.innerHTML = ''; }
  function showTrackerForm(tracker = null) {
    const isEdit = !!tracker;
    const t = tracker || { name: '', icon: '✦', frequency: 'day', target: 1, unit: 'session', color: COLORS[0].value, schedule: [] };
    const selectedDays = scheduledDays(t);
    const colorInputs = COLORS.map((c, i) => `<label class="color-option"><input type="radio" name="color" value="${c.value}" ${c.value === colorFor(t) ? 'checked' : ''}><span style="--swatch:${c.value}" title="${c.name}"></span></label>`).join('');
    const iconOptions = ICONS.map(icon => `<option value="${escapeHtml(icon)}" ${icon === t.icon ? 'selected' : ''}>${escapeHtml(icon)}</option>`).join('');
    const days = DAY_NAMES.map((d, i) => `<label class="day-option"><input type="checkbox" name="schedule" value="${i}" ${selectedDays.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('');
    openModal(isEdit ? 'Edit tracker' : 'Create a tracker', 'Decide what you want to practise, and how often.', `
      <form id="tracker-form" data-edit-id="${isEdit ? tracker.id : ''}">
        <div class="form-grid">
          <div class="form-field"><label for="tracker-name">Tracker name</label><input class="input" id="tracker-name" name="name" maxlength="40" placeholder="e.g. Japanese study" value="${escapeHtml(t.name)}" required></div>
          <div class="form-field"><label for="tracker-icon">Icon</label><select class="select" id="tracker-icon" name="icon">${iconOptions}</select></div>
          <div class="form-field"><label for="tracker-frequency">Target period</label><select class="select" id="tracker-frequency" name="frequency"><option value="day" ${t.frequency === 'day' ? 'selected' : ''}>Daily</option><option value="week" ${t.frequency === 'week' ? 'selected' : ''}>Weekly</option><option value="month" ${t.frequency === 'month' ? 'selected' : ''}>Monthly</option><option value="year" ${t.frequency === 'year' ? 'selected' : ''}>Yearly</option></select></div>
          <div class="form-field"><label for="tracker-target">Target amount</label><input class="input" id="tracker-target" name="target" type="number" min="1" max="9999" step="1" value="${Number(t.target) || 1}" required></div>
          <div class="form-field full"><label for="tracker-unit">What are you counting?</label><input class="input" id="tracker-unit" name="unit" maxlength="18" value="${escapeHtml(t.unit || 'session')}" placeholder="sessions, pages, minutes, repetitions…"><span class="form-help">Quick check-in adds one unit. You can rename the unit to pages, minutes, runs, sessions, or anything that fits.</span></div>
          <div class="form-field full" id="schedule-field" style="${['day','week'].includes(t.frequency) ? '' : 'display:none'}"><span class="form-label">Specific days (optional)</span><div class="schedule-options">${days}</div><span class="form-help">Leave these unselected for a flexible target. Selected days become planned commitments. For a weekly goal, schedule each day you intend to complete a session.</span></div>
          <div class="form-field full"><span class="form-label">Heat map colour</span><div class="color-options">${colorInputs}</div></div>
        </div>
        <div class="form-actions">${isEdit ? `<button class="button button-subtle button-small" type="button" data-action="archive-tracker" data-id="${tracker.id}">Archive tracker</button>` : '<span></span>'}<div class="form-actions-right"><button class="button button-subtle" type="button" data-action="close-modal">Cancel</button><button class="button button-primary" type="submit">${isEdit ? 'Save changes' : 'Create tracker'}</button></div></div>
      </form>`);
  }
  function showGoalForm() {
    openModal('Add a goal', 'Give a longer intention a place in your universe.', `<form id="goal-form"><div class="form-grid"><div class="form-field full"><label for="goal-title">Goal</label><input class="input" id="goal-title" name="title" maxlength="60" placeholder="e.g. Finish my first Japanese textbook" required></div><div class="form-field full"><label for="goal-description">A few details (optional)</label><textarea class="textarea" id="goal-description" name="description" maxlength="300" placeholder="Why does this matter to you? What will it take?"></textarea></div><div class="form-field"><label for="goal-date">Target date (optional)</label><input class="input" id="goal-date" name="dueDate" type="date" min="${todayISO()}"></div></div><div class="form-actions"><span></span><div class="form-actions-right"><button class="button button-subtle" type="button" data-action="close-modal">Cancel</button><button class="button button-primary" type="submit">Save goal</button></div></div></form>`);
  }
  function showBackupModal() {
    openModal('Your data, your universe', 'Your records are stored locally in this browser.', `<div class="backup-grid"><div class="backup-card"><strong>Download backup</strong><p>Save all trackers, check-ins, goals and journal entries as a JSON file.</p><button class="button button-primary button-small button-full" data-action="export-json">Export backup</button></div><div class="backup-card"><strong>Restore backup</strong><p>Import a previous Ad Astra backup. This replaces the data currently in this browser.</p><button class="button button-subtle button-small button-full" data-action="import-json">Choose backup file</button></div><div class="backup-card"><strong>Export activity CSV</strong><p>Download a spreadsheet-friendly list of your check-ins.</p><button class="button button-subtle button-small button-full" data-action="export-csv">Export CSV</button></div><div class="backup-card"><strong>Clear local data</strong><p>Permanently remove trackers, check-ins, goals and journal entries from this browser.</p><button class="button button-danger button-small button-full" data-action="clear-data">Clear data</button></div></div><p class="data-note">Ad Astra does not currently send your data to a server. Your records stay in this browser on this device. Export backups regularly, especially before clearing browser storage or changing phones. Importing a backup replaces the current records.</p>`);
  }
  function showPeriodModal(tracker, key) {
    const start = keyToStart(key, tracker.frequency);
    const end = periodEnd(start, tracker.frequency);
    const count = countForPeriod(tracker, key);
    const target = Number(tracker.target || 1);
    let dayList = [];
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) dayList.push(new Date(d));
    if (tracker.frequency === 'year') {
      dayList = dayList.filter(d => countForDate(tracker.id, isoFromDate(d)) > 0);
      if (dayList.length > 24) dayList = dayList.slice(-24);
    }
    const details = dayList.length ? dayList.map(day => {
      const date = isoFromDate(day);
      const n = countForDate(tracker.id, date);
      const sched = scheduledDays(tracker).includes(day.getDay());
      const scheduleNote = scheduledDays(tracker).length && sched ? ' · planned day' : '';
      const future = date > todayISO();
      return `<div class="period-day-row"><div><strong>${escapeHtml(formatDate(day, { weekday: 'short', month: 'short', day: 'numeric' }))}</strong><small>${n ? `${n} ${escapeHtml(formatUnit(tracker, n))}` : 'No check-ins'}${scheduleNote}</small></div><span class="count">${n ? 'Recorded' : '—'}</span><button class="mini-action" title="Add one check-in" data-action="add-on-date" data-tracker="${tracker.id}" data-date="${date}" ${future ? 'disabled' : ''}>+</button><button class="mini-action" title="Remove one check-in" data-action="remove-on-date" data-tracker="${tracker.id}" data-date="${date}" ${n ? '' : 'disabled'}>−</button></div>`;
    }).join('') : `<p class="form-help">No recorded activity in this period yet.</p>`;
    const yearDateControl = tracker.frequency === 'year' ? `<form id="period-date-form" data-tracker="${tracker.id}" data-period="${key}" style="display:flex;gap:8px;align-items:end;margin-top:12px"><div class="form-field" style="flex:1"><label for="period-date">Add a check-in on a past date</label><input class="input" id="period-date" name="date" type="date" min="${isoFromDate(start)}" max="${todayISO() < isoFromDate(end) ? todayISO() : isoFromDate(end)}" value="${todayISO().slice(0,4) === key ? todayISO() : `${key}-01-01`}" required></div><button class="button button-primary button-small" type="submit">Add</button></form>` : '';
    const scheduleInfo = scheduledDays(tracker).length ? `<p class="form-help" style="margin:9px 0 0">Scheduled days: ${scheduledDays(tracker).map(d => DAY_FULL[d]).join(', ')}. A scheduled day is counted as complete after at least one check-in.</p>` : '';
    const isRestDay = tracker.frequency === 'day' && scheduledDays(tracker).length && !scheduledDays(tracker).includes(start.getDay());
    const statusText = isRestDay ? 'Rest day · no commitment scheduled' : count > target && isPeriodMet(tracker, key) ? 'Over target — gold period' : isPeriodMet(tracker, key) ? 'Target met' : 'In progress';
    openModal(`${tracker.name} · ${formatPeriod(key, tracker.frequency)}`, `${count}/${target} ${tracker.unit || 'sessions'} · ${statusText}`, `<div class="section-heading"><div><h3>Period activity</h3><p>Adjust check-ins for individual dates${tracker.frequency === 'year' ? ' (showing recorded dates)' : ''}.</p></div></div>${details}${yearDateControl}${scheduleInfo}`, true);
  }
  function showTrackerDay(tracker, date) {
    const count = countForDate(tracker.id, date);
    const scheduled = scheduledDays(tracker).includes(dateFromISO(date).getDay());
    const isFuture = date > todayISO();
    const note = scheduledDays(tracker).length ? (scheduled ? 'Scheduled day' : 'Unscheduled day') : 'Flexible day';
    openModal(`${tracker.name} · ${formatDate(dateFromISO(date), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}`, `${count} ${formatUnit(tracker, count)} logged · ${note}`, `<div class="period-day-row"><div><strong>Recorded activity</strong><small>${count ? `${count} ${escapeHtml(formatUnit(tracker, count))}` : 'No check-ins yet'}</small></div><button class="mini-action" data-action="add-on-date" data-tracker="${tracker.id}" data-date="${date}" title="Add one" ${isFuture ? 'disabled' : ''}>+</button><button class="mini-action" data-action="remove-on-date" data-tracker="${tracker.id}" data-date="${date}" title="Remove one" ${count ? '' : 'disabled'}>−</button></div><p class="form-help" style="margin-top:10px">This view shows when you logged activity. Your weekly, monthly or yearly commitment score is shown in the Commitment view.</p>`);
  }

  function showOverallDay(date) {
    const active = activeTrackers().filter(t => countForDate(t.id, date) > 0);
    const items = active.length ? active.map(t => `<div class="period-day-row"><div><strong>${escapeHtml(t.icon || '✦')} ${escapeHtml(t.name)}</strong><small>${countForDate(t.id, date)} ${escapeHtml(formatUnit(t, countForDate(t.id, date)))}</small></div><span class="count"></span><button class="mini-action" data-action="add-on-date" data-tracker="${t.id}" data-date="${date}" title="Add one">+</button><button class="mini-action" data-action="remove-on-date" data-tracker="${t.id}" data-date="${date}" title="Remove one">−</button></div>`).join('') : `<p class="form-help">No check-ins recorded on this day.</p>`;
    openModal(formatDate(dateFromISO(date), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), 'All activity recorded on this date.', `${items}<div style="margin-top:12px"><button class="button button-subtle button-small" data-action="close-modal">Close</button></div>`);
  }
  function addCheckin(trackerId, date = todayISO()) {
    const tracker = trackerById(trackerId);
    if (!tracker) return;
    state.checkins.push({ id: makeId(), trackerId, date, amount: 1, createdAt: new Date().toISOString() });
    saveState();
    renderAll();
    showToast(`${tracker.name}: +1 ${formatUnit(tracker, 1)}`);
  }
  function removeCheckin(trackerId, date) {
    const index = state.checkins.findIndex(c => c.trackerId === trackerId && c.date === date);
    if (index < 0) return;
    const tracker = trackerById(trackerId);
    state.checkins.splice(index, 1);
    saveState();
    renderAll();
    if (tracker) showToast(`One ${tracker.unit || 'session'} removed from ${tracker.name}.`);
  }
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
  function exportJSON() {
    downloadFile(`ad-astra-backup-${todayISO()}.json`, JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2), 'application/json');
    closeModal();
    showToast('Backup downloaded. Keep it somewhere safe.');
  }
  function exportCSV() {
    const rows = [['date', 'tracker', 'amount', 'unit', 'note']];
    for (const item of [...state.checkins].sort((a, b) => a.date.localeCompare(b.date))) {
      const tracker = trackerById(item.trackerId);
      rows.push([item.date, tracker?.name || 'Deleted tracker', item.amount || 1, tracker?.unit || 'sessions', item.note || '']);
    }
    const csv = rows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    downloadFile(`ad-astra-activity-${todayISO()}.csv`, csv, 'text/csv;charset=utf-8');
    closeModal();
    showToast('Activity CSV downloaded.');
  }
  function importJSONFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.trackers) || !Array.isArray(parsed.checkins)) throw new Error('This file does not look like an Ad Astra backup.');
        const valid = {
          version: 1,
          trackers: parsed.trackers.filter(t => t && t.id && t.name).map(t => ({ ...t, target: Math.max(1, Number(t.target) || 1), frequency: ['day', 'week', 'month', 'year'].includes(t.frequency) ? t.frequency : 'day', schedule: Array.isArray(t.schedule) ? t.schedule.filter(n => Number.isInteger(n) && n >= 0 && n <= 6) : [] })),
          checkins: parsed.checkins.filter(c => c && c.trackerId && /^\d{4}-\d{2}-\d{2}$/.test(c.date)).map(c => ({ ...c, amount: Math.max(1, Number(c.amount) || 1) })),
          goals: Array.isArray(parsed.goals) ? parsed.goals : [],
          journal: Array.isArray(parsed.journal) ? parsed.journal : [],
          settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : { noteIndex: 0 }
        };
        state = valid;
        saveState();
        closeModal();
        renderAll();
        showToast('Backup restored.');
      } catch (error) {
        showToast(error.message || 'Could not read that backup file.');
      }
    };
    reader.onerror = () => showToast('Could not read the selected file.');
    reader.readAsText(file);
  }

  function handleClick(event) {
    const nav = event.target.closest('[data-nav]');
    if (nav) { setView(nav.dataset.nav); return; }
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    if (action === 'close-modal') { closeModal(); return; }
    if (action === 'backdrop-close' && event.target === button) { closeModal(); return; }
    if (action === 'new-tracker') { showTrackerForm(); return; }
    if (action === 'edit-tracker') { const tracker = trackerById(button.dataset.id); if (tracker) showTrackerForm(tracker); return; }
    if (action === 'check-in') { addCheckin(button.dataset.id); return; }
    if (action === 'toggle-history') {
      const tracker = trackerById(button.dataset.id);
      if (tracker) tracker.expanded = !tracker.expanded;
      saveState(); renderAll(); return;
    }
    if (action === 'show-period') { const tracker = trackerById(button.dataset.tracker); if (tracker) showPeriodModal(tracker, button.dataset.period); return; }
    if (action === 'show-tracker-day') { const tracker = trackerById(button.dataset.tracker); if (tracker) showTrackerDay(tracker, button.dataset.date); return; }
    if (action === 'set-heat-view') {
      const tracker = trackerById(button.dataset.id);
      if (tracker) tracker.heatView = button.dataset.view === 'days' ? 'days' : 'period';
      saveState(); renderTrackers(); return;
    }
    if (action === 'show-overall-day') { showOverallDay(button.dataset.date); return; }
    if (action === 'add-on-date') { addCheckin(button.dataset.tracker, button.dataset.date); closeModal(); return; }
    if (action === 'remove-on-date') { removeCheckin(button.dataset.tracker, button.dataset.date); closeModal(); return; }
    if (action === 'new-goal') { showGoalForm(); return; }
    if (action === 'toggle-goal') {
      const goal = state.goals.find(g => g.id === button.dataset.id);
      if (goal) goal.completed = !goal.completed;
      saveState(); renderGoals(); showToast(goal?.completed ? 'Goal marked complete.' : 'Goal reopened.'); return;
    }
    if (action === 'delete-goal') {
      state.goals = state.goals.filter(g => g.id !== button.dataset.id); saveState(); renderGoals(); showToast('Goal removed.'); return;
    }
    if (action === 'delete-entry') {
      state.journal = state.journal.filter(j => j.id !== button.dataset.id); saveState(); renderJournal(); showToast('Journal entry removed.'); return;
    }
    if (action === 'new-star-note') {
      state.settings.noteIndex = ((state.settings.noteIndex || 0) + 1) % STAR_NOTES.length;
      saveState(); renderHome(); return;
    }
    if (action === 'quick-add-tracker') {
      const input = $('#quick-tracker-name');
      const name = input?.value.trim();
      if (!name) { input?.focus(); return; }
      const tracker = { id: makeId(), name, icon: '✦', frequency: 'day', target: 1, unit: 'session', color: COLORS[0].value, schedule: [], createdAt: new Date().toISOString(), archived: false };
      state.trackers.push(tracker); saveState(); renderAll(); showToast(`${name} added to your trackers.`); return;
    }
    if (action === 'export-json') { exportJSON(); return; }
    if (action === 'export-csv') { exportCSV(); return; }
    if (action === 'import-json') { $('#import-file').click(); return; }
    if (action === 'clear-data') {
      if (!window.confirm('Clear all Ad Astra data stored in this browser? This cannot be undone unless you have a backup.')) return;
      state = { version: 1, trackers: [], checkins: [], goals: [], journal: [], settings: { noteIndex: 0 } };
      saveState(); closeModal(); renderAll(); showToast('Local data cleared.'); return;
    }
    if (action === 'archive-tracker') {
      const tracker = trackerById(button.dataset.id);
      if (tracker) tracker.archived = true;
      saveState(); closeModal(); renderAll(); setView('trackers'); showToast('Tracker archived. Its history is preserved.'); return;
    }
    if (action === 'restore-tracker') {
      const tracker = trackerById(button.dataset.id);
      if (tracker) tracker.archived = false;
      saveState(); renderAll(); setView('trackers'); showToast('Tracker restored.'); return;
    }
    if (action === 'delete-tracker') {
      const id = button.dataset.id;
      if (!window.confirm('Permanently delete this tracker and its check-in history? This cannot be undone unless you have a backup.')) return;
      state.trackers = state.trackers.filter(t => t.id !== id);
      state.checkins = state.checkins.filter(c => c.trackerId !== id);
      saveState(); closeModal(); renderAll(); showToast('Tracker and its history deleted.'); return;
    }
  }

  function handleSubmit(event) {
    const form = event.target;
    if (form.id === 'tracker-form') {
      event.preventDefault();
      const data = new FormData(form);
      const name = String(data.get('name') || '').trim();
      const frequency = String(data.get('frequency') || 'day');
      const target = Math.max(1, Math.min(9999, Number(data.get('target')) || 1));
      const schedule = data.getAll('schedule').map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
      if (!name) { $('#tracker-name')?.focus(); return; }
      if (frequency === 'week' && schedule.length && target < schedule.length) {
        showToast('Your weekly target must be at least the number of selected days.');
        return;
      }
      const trackerData = {
        name,
        icon: String(data.get('icon') || '✦'),
        frequency,
        target,
        unit: String(data.get('unit') || 'session').trim().slice(0, 18) || 'session',
        color: COLORS.some(c => c.value === data.get('color')) ? String(data.get('color')) : COLORS[0].value,
        schedule: ['day', 'week'].includes(frequency) ? schedule : [],
        archived: false
      };
      const editId = form.dataset.editId;
      if (editId) {
        const tracker = trackerById(editId);
        if (tracker) Object.assign(tracker, trackerData);
        showToast('Tracker updated.');
      } else {
        state.trackers.push({ id: makeId(), ...trackerData, createdAt: new Date().toISOString() });
        showToast('Tracker created. Your first check-in is one tap away.');
      }
      saveState(); closeModal(); renderAll(); setView('trackers'); return;
    }
    if (form.id === 'goal-form') {
      event.preventDefault();
      const data = new FormData(form);
      const title = String(data.get('title') || '').trim();
      if (!title) return;
      state.goals.push({ id: makeId(), title, description: String(data.get('description') || '').trim(), dueDate: String(data.get('dueDate') || ''), completed: false, createdAt: new Date().toISOString() });
      saveState(); closeModal(); renderGoals(); showToast('Goal saved.'); return;
    }
    if (form.id === 'period-date-form') {
      event.preventDefault();
      const tracker = trackerById(form.dataset.tracker);
      const date = String(new FormData(form).get('date') || '');
      if (!tracker || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayISO() || date.slice(0, 4) !== String(form.dataset.period)) return;
      const trackerId = tracker.id;
      const key = form.dataset.period;
      addCheckin(trackerId, date);
      const current = trackerById(trackerId);
      if (current) showPeriodModal(current, key);
      return;
    }
    if (form.id === 'journal-form') {
      event.preventDefault();
      const data = new FormData(form);
      const body = String(data.get('body') || '').trim();
      if (!body) return;
      state.journal.push({ id: makeId(), title: String(data.get('title') || '').trim(), date: String(data.get('date') || todayISO()), kind: String(data.get('kind') || 'daily'), body, createdAt: new Date().toISOString() });
      saveState(); renderJournal(); showToast('Reflection saved.'); return;
    }
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open local database'));
    });
  }
  async function loadState() {
    try {
      const db = await openDatabase();
      const value = await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readonly');
        const request = tx.objectStore(DB_STORE).get(STATE_KEY);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      if (value && Array.isArray(value.trackers)) { state = normalizeState(value); return; }
    } catch (error) {
      // localStorage below is a fallback for browsers without IndexedDB.
    }
    try {
      const fallback = localStorage.getItem(LOCAL_FALLBACK_KEY);
      if (fallback) state = normalizeState(JSON.parse(fallback));
    } catch (error) {
      state = { version: 1, trackers: [], checkins: [], goals: [], journal: [], settings: { noteIndex: 0 } };
    }
  }
  function normalizeState(value) {
    return {
      version: 1,
      trackers: Array.isArray(value.trackers) ? value.trackers.map(t => ({ ...t, target: Math.max(1, Number(t.target) || 1), frequency: ['day', 'week', 'month', 'year'].includes(t.frequency) ? t.frequency : 'day', schedule: Array.isArray(t.schedule) ? t.schedule.filter(n => Number.isInteger(n) && n >= 0 && n <= 6) : [], color: COLORS.some(c => c.value === t.color) ? t.color : COLORS[0].value, unit: t.unit || 'session' })) : [],
      checkins: Array.isArray(value.checkins) ? value.checkins.filter(c => c && c.trackerId && /^\d{4}-\d{2}-\d{2}$/.test(c.date)).map(c => ({ ...c, amount: Math.max(1, Number(c.amount) || 1) })) : [],
      goals: Array.isArray(value.goals) ? value.goals : [],
      journal: Array.isArray(value.journal) ? value.journal : [],
      settings: value.settings && typeof value.settings === 'object' ? value.settings : { noteIndex: 0 }
    };
  }
  async function saveState() {
    try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(state)); } catch (error) { /* Storage may be full or disabled. */ }
    try {
      const db = await openDatabase();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(state, STATE_KEY);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Save interrupted'));
      });
      db.close();
    } catch (error) {
      // The localStorage fallback was already attempted.
    }
  }

  function setupInstall() {
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      deferredInstallPrompt = event;
      $('#install-button').hidden = false;
    });
    $('#install-button').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      $('#install-button').hidden = true;
    });
  }
  function setupServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
    }
  }
  function setupEvents() {
    document.addEventListener('click', handleClick);
    document.addEventListener('submit', handleSubmit);
    $('#data-button').addEventListener('click', showBackupModal);
    $('#import-file').addEventListener('change', event => {
      const file = event.target.files?.[0];
      if (file) importJSONFile(file);
      event.target.value = '';
    });
    modalRoot.addEventListener('change', event => {
      if (event.target.id === 'tracker-frequency') {
        const field = $('#schedule-field', modalRoot);
        if (field) field.style.display = ['day', 'week'].includes(event.target.value) ? '' : 'none';
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeModal();
    });
  }

  async function init() {
    await loadState();
    setupEvents();
    setupInstall();
    setupServiceWorker();
    renderAll();
  }

  init();
})();
