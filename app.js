'use strict';

const key = 'bench-quest-progress-v1';
const preferencesKey = 'bench-quest-preferences';
const themes = {'lime':'Nitro Lime','red':'Redline','blue':'Electric Blue','purple':'Apex Purple','orange':'Sunset Orange'};
const tabs = ['train', 'calendar', 'progress', 'updates'];
let preferences = {theme:'lime', profile:'', vibration:true};
try { Object.assign(preferences, JSON.parse(localStorage.getItem(preferencesKey))); } catch {}
function savePreferences() {
  try { localStorage.setItem(preferencesKey, JSON.stringify(preferences)); }
  catch { notice = 'Settings could not save in this browser.'; }
}
const storageKey = () => preferences.profile ? key + ':' + preferences.profile.toLowerCase() : key;
function accessoryCount(session, record) {
  return session.kind === 'easy' ? 0 : record?.plan === 3 ? 16 : record?.plan === 2 ? 12 : 5;
}
const platesByLoad = {30:[],40:[5],50:[10],60:[10,5],80:[25],90:[25,5],100:[25,10],110:[25,10,5]};
const homeLoads = Object.keys(platesByLoad).map(Number);
const ranks = ['Rookie', 'Iron', 'Steel', 'Titan', 'Legend'];
const sessions = [];
const dateAt = offset => new Date(2026, 11, 7 + offset);
const dateId = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
const dateLabel = date => date.toLocaleDateString(undefined, {weekday:'short', month:'short', day:'numeric', year:'numeric'});
function schedule(offset, title, weight, sets, reps, rest, kind) {
  const date = dateAt(offset);
  sessions.push({id:dateId(date), date, title, weight, sets, reps, rest, kind});
}
for (let week = 0; week <= 22; week++) {
  for (const day of [0, 3]) {
    const offset = week * 7 + day;
    if (day === 0 && [7, 15].includes(week)) {
      schedule(offset, 'Max check', null, 0, 0, 270, 'max');
    } else if ([6, 14, 22].includes(week)) {
      schedule(offset, 'Easy bench', 60, 2, 5, 120, 'easy');
    } else {
      schedule(offset, day ? 'Volume bench' : 'Heavy bench', day ? 80 : 90, 3, day ? 8 : 5, day ? 150 : 210, day ? 'volume' : 'heavy');
    }
  }
}
schedule(161, 'Max check', null, 0, 0, 270, 'max');

const workoutReset = 1;
const blank = () => ({version:1, workoutReset, workouts:{}, calories:null, timer:null});
function valid(snapshot) {
  return snapshot?.version === 1 &&
    (snapshot.trainingMax === undefined || Number.isFinite(snapshot.trainingMax) && snapshot.trainingMax >= 1 && snapshot.trainingMax <= 1500) &&
    (snapshot.calories === null || Number.isInteger(snapshot.calories) && snapshot.calories > 0 && snapshot.calories <= 15000) &&
    snapshot.workouts && typeof snapshot.workouts === 'object' && !Array.isArray(snapshot.workouts) &&
    Object.entries(snapshot.workouts).every(([id, record]) => {
      const session = sessions.find(item => item.id === id);
      return session && record && typeof record.done === 'boolean' &&
        typeof record.advance === 'boolean' && Number.isFinite(record.weight) &&
        record.weight > 0 && record.weight <= 1500 &&
        Number.isInteger(record.count) && record.count >= 0 && record.count <= (session.kind === 'max' ? 1 : session.sets + accessoryCount(session, record)) &&
        (session.kind === 'max' ? record.done === (record.count === 1) : !record.done || record.count === session.sets + accessoryCount(session, record));
    }) &&
    (!snapshot.reward || Number.isSafeInteger(snapshot.reward.before) && snapshot.reward.before >= 0 && [10, 60].includes(snapshot.reward.earned)) &&
    (snapshot.timer === null || snapshot.timer && Number.isFinite(snapshot.timer.end) &&
      Number.isFinite(snapshot.timer.remaining) && snapshot.timer.remaining >= 0);
}
function load() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey()));
    if (valid(stored)) {
      if (stored.workoutReset === workoutReset) return stored;
      const reset = {...blank(), calories:stored.calories};
      try { localStorage.setItem(storageKey(), JSON.stringify(reset)); } catch {}
      return reset;
    }
  } catch { /* A fresh session can still run. */ }
  return blank();
}
let notice = '';
let state = load();
if (state.timer && !state.timer.end) {
  state.timer = state.timer.remaining ? {end:Date.now() + state.timer.remaining * 1000, remaining:0, duration:state.timer.remaining} : null;
  save();
}
let view = 'train';
let selected = null;
let displayedMonth = null;
let calendarDay = null;
const planByDay = new Map(sessions.map(session => [session.id, session]));
const today = () => dateId(new Date());
const isLocked = session => session.id > today();
const shortDate = date => new Intl.DateTimeFormat(undefined, {month:'long', year:'numeric'}).format(date);
function dayTitle(session) {
  return session ? ({heavy:'Heavy bench',volume:'Volume bench',easy:'Easy bench',max:'Max check'})[session.kind] : 'Rest day';
}

let previewRoot = null;
const $ = id => {
  if (previewRoot) return previewRoot.querySelector('#' + id);
  const node = document.getElementById(id);
  return node?.closest?.('#swipe-preview') && id !== 'swipe-preview' ? null : node;
};

function save() {
  try { localStorage.setItem(storageKey(), JSON.stringify(state)); }
  catch { notice = 'Progress could not save on this device. Export a backup from Progress.'; }
}
function rankInfo() {
  const xp = Object.values(state.workouts).reduce((sum, w) => sum + w.count * 10 + (w.done ? 50 : 0), 0);
  const level = 1 + Math.floor(xp / 150);
  return {xp, level, rank:ranks[Math.min(ranks.length - 1, Math.floor((level - 1) / 3))]};
}
function render() {
  document.documentElement.dataset.theme = Object.hasOwn(themes, preferences.theme) ? preferences.theme : "lime";
  document.body.classList.toggle('needs-profile', !preferences.profile);
  if (!preferences.profile) {
    $('main').replaceChildren($('onboarding').content.cloneNode(true));
    $('signup').onsubmit = event => {
      event.preventDefault();
      const name = String(new FormData(event.target).get('name')).trim();
      if (name) changeProfile(name);
    };
    return;
  }
  const {rank, level} = rankInfo();
  $('rank').textContent = rank + ' · Lv ' + level;
  renderTab(view, $('main'));
  document.querySelectorAll('nav button').forEach(button => {
    button.toggleAttribute('aria-current', button.dataset.view === view);
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
  });
  if (state.reward && !$('reward').open) openReward();
  if (notice) {
    const status = document.createElement('p');
    status.className = 'notice';
    status.setAttribute('role','status');
    status.textContent = notice;
    $('main').prepend(status);
  }
}
function renderTab(tab, container) {
  container.replaceChildren(document.getElementById(tab).content.cloneNode(true));
  if (tab === 'train') { training(); updateRecovery(); }
  if (tab === 'calendar') calendar();
  if (tab === 'progress') progress();
  if (tab === 'settings') settings();
}
function steps(session, weight, upgraded, bodyweight) {
  const bench = {name:'Barbell bench press', load:weight + ' lb', reps:session.reps, total:session.sets, rest:session.rest};
  return [
    ...Array(session.sets).fill(bench),
    ...(session.kind === 'easy' ? [] : [
      ...Array(3).fill({name:'Barbell rows', load:'Start with the 30 lb bar', reps:'8–12', total:3, rest:90}),
      ...Array(2).fill({name:'Close-grip push-ups', load:'Bodyweight · use the bench if needed', reps:'10–15', total:2, rest:90}),
      ...(bodyweight ? [
        ...Array(2).fill({name:'Push-ups', load:'Bodyweight · incline if needed', reps:'6–12', total:2, rest:90}),
        ...Array(2).fill({name:'Plank', load:'Bodyweight', reps:'20–40 seconds', total:2, rest:60})
      ] : []),
      ...(upgraded ? [
        ...Array(2).fill({name:'Standing barbell overhead press', load:'30 lb if controlled · otherwise incline push-ups', reps:'8–12', total:2, rest:120}),
        ...Array(2).fill({name:'Pull-ups', load:'Bodyweight · use foot assistance if needed', reps:'3–8', total:2, rest:75}),
        ...Array(3).fill({name:'Barbell spider curls', load:'Start with the 30 lb bar · standing curls if the bench blocks the bar', reps:'8–12', total:3, rest:90})
      ] : [])
    ])
  ];
}
function startRest(seconds) {
  state.timer = {end:Date.now() + seconds * 1000, remaining:0, duration:seconds};
}
function currentMax() {
  const last = sessions.filter(s => s.kind === 'max' && state.workouts[s.id]?.done).at(-1);
  return state.trainingMax ?? (last ? state.workouts[last.id].weight : 115);
}
function training() {
  const session = planByDay.get((previewRoot ? null : selected) ?? today());
  const missed = sessions.filter(s => s.id < today() && !state.workouts[s.id]?.done);
  const panel = document.createElement('section'); panel.className = 'card';
  panel.innerHTML = '<h2>Workout selection</h2><button id="today-workout">Today</button><p>Missed workouts: '+missed.length+'</p>';
  for (const m of missed) { const b = document.createElement('button'); b.textContent = dateLabel(m.date)+' · '+m.title; b.onclick = () => { selected=m.id; switchView('train'); }; panel.append(b); }
  $('session-date').closest('section').after(panel);
  panel.querySelector('#today-workout').onclick = () => { selected=null; switchView('train'); };
  if (!session) {
    $('session-date').textContent = dateLabel(new Date());
    $('session-title').textContent = 'Rest day';
    $('session-plan').textContent = 'No bench workout scheduled today.';
    $('session-bar').hidden = true;
    const next = sessions.find(item => item.id > today());
    $('exercise').innerHTML = next
      ? '<h2>Next workout</h2><p>' + dateLabel(next.date) + ' · ' + dayTitle(next) + '</p><button id="view-next">View workout</button>'
      : '<h2>Training calendar</h2><p>Open your calendar to review previous sessions.</p><button id="view-next">Open calendar</button>';
    $('view-next').onclick = () => {
      if (next) { selected = next.id; switchView('train'); }
      else switchView('calendar');
    };
    $('dial').parentElement.hidden = true;
    return;
  }
  const sessionId = session.id;
  const record = state.workouts[sessionId];
  $('session-date').textContent = dateLabel(session.date);
  $('session-title').textContent = ['heavy','volume'].includes(session.kind) && (!record || record.plan === 2) ? 'Upper Body Quest' : session.title;
  if (isLocked(session)) {
    $('session-plan').textContent = dayTitle(session) + ' · Scheduled';
    $('session-bar').hidden = true;
    $('exercise').innerHTML = '<h2>Workout locked</h2><p>Opens ' + dateLabel(session.date) + ' in your local time.</p>';
    $('dial').parentElement.hidden = true;
    return;
  }
  if (session.kind === 'max') maxCheck(session, record);
  else strength(session, record);
  $('timer-skip').onclick = () => {
    state.timer = null;
    save();
    updateTimer();
  };
  updateTimer();
}
function strength(session, record) {
  const previous = sessions.filter(item => item.kind === session.kind && item.id < session.id && state.workouts[item.id]?.done).at(-1);
  const prior = previous && state.workouts[previous.id];
  const priorLoad = prior && (homeLoads.filter(load => load <= prior.weight).at(-1) ?? homeLoads[0]);
  const nextLoad = homeLoads.find(load => load > priorLoad && load - priorLoad <= 10);
  const lockedLoad = prior && session.kind !== 'easy' ? (prior.advance && nextLoad ? nextLoad : priorLoad) : session.weight;
  const target = currentMax() * ({heavy:.8,volume:.7,easy:.55}[session.kind]);
  const weight = record?.weight ?? (homeLoads.filter(load => load <= target).at(-1) ?? homeLoads[0]);
  const count = record?.count ?? 0;
  const upgraded = !record || record.plan >= 2;
  const bodyweight = !record || record.plan === 3;
  const list = steps(session, weight, upgraded, bodyweight);
  const step = list[count];
  $('session-plan').textContent = weight + ' lb · ' + session.sets + ' × ' + session.reps + ' bench · ' + format(session.rest) + ' rest';
  $('session-bar').max = list.length;
  $('session-bar').value = count;
  if (!step) {
    $('exercise').innerHTML = '<h2>Workout complete</h2><p>+' + (list.length * 10 + 50) + ' XP earned.</p>';
    return;
  }
  const plates = platesByLoad[weight];
  const setup = count < session.sets && plates ? '<p>' + (plates.length ? plates.join(' + ') + ' lb per side' : 'Empty 30 lb bar') + '</p>' : '';
  const set = list.slice(0, count + 1).filter(item => item === step).length;
  $('exercise').innerHTML = '<div class="eyebrow">SET ' + set + ' OF ' + step.total + '</div><h2>' + step.name +
    '</h2><div class="load">' + step.load + '</div><p>' + step.reps + (step.name === 'Plank' ? ' · Rest ' : ' reps · Rest ') + format(step.rest) + ' after this set</p>' +
    setup +
    (count === 0 ? '<p>Warm up with the empty 30 lb bar, then use a lighter load than your work sets. Home barbell loads: 30, 40, 50, 60, 80, 90, 100, or 110 lb.</p>' : '') +
    (count === session.sets - 1 && session.kind !== 'easy' ? '<label class="inline"><input id="advance" type="checkbox" style="width:22px;min-height:22px;margin:0"> All bench reps clean, with 2 reps left on the final set</label><br>' : '') +
    '';
  $('set-action').innerHTML = '<button id="log-set" class="primary wide">Log set · +10 XP</button>';
  $('log-set').onclick = () => {
    if (isLocked(session) || remaining() > 0 || state.reward || (state.workouts[session.id]?.count ?? 0) !== count) return;
    const before = rankInfo().xp;
    const done = count + 1 === list.length;
    state.workouts[session.id] = {weight, count:count + 1, done, completedAt:done ? Date.now() : null, plan:bodyweight ? 3 : upgraded ? 2 : 1,
      advance:$('advance')?.checked ?? record?.advance ?? false};
    if (!done) startRest(step.rest);
    else state.timer = null;
    state.reward = {before, earned:done ? 60 : 10};
    save();
    render();
  };
}
function maxCheck(session, record) {
  $('session-plan').textContent = 'Rest 4:30 between heavy attempts';
  $('session-bar').value = record?.done ? 1 : 0;
  const first = session.id === '2027-01-25';
  $('exercise').innerHTML = '<h2>' + (record?.done ? record.weight + ' lb logged · +60 XP' : 'Test your bench') + '</h2><p>' +
    (first ? 'Warm up with 30 × 10, 50 × 5, 80 × 3, and 100 × 1 if the earlier sets feel easy. Build up to your heaviest clean single. Your current home equipment can load up to 110 lb.' :
      'Warm up in steps. Pick an opener you can lift cleanly based on your recent workouts. Increase only while reps stay clean. At home, 110 lb is the most you can load with your current plates.') +
    '</p><p>Use a spotter or properly set rack safeties. If recent sets have been a grind, move the test back. Log the actual weight of your heaviest clean single.</p>' +
    (record?.done ? '' :
      '<form id="max-form"><label>Actual one-rep max (lb)<input name="max" type="number" min="1" max="1500" step="any" inputmode="decimal" required></label><button class="primary">Save max · +60 XP</button></form>');
  if (record?.done) return;
  const attempt = document.createElement('button');
  attempt.id = 'attempt';
  attempt.className = 'primary wide';
  attempt.textContent = 'Start attempt rest';
  attempt.onclick = () => {
    if (isLocked(session) || remaining() > 0) return;
    startRest(session.rest);
    save();
    updateTimer();
  };
  $('set-action').append(attempt);
  if (!$('max-form')) return;
  $('max-form').onsubmit = event => {
    event.preventDefault();
    if (isLocked(session) || remaining() > 0 || state.reward) return;
    const before = rankInfo().xp;
    const weight = Number(new FormData(event.target).get('max'));
    if (!Number.isFinite(weight) || weight < 1 || weight > 1500) return;
    state.trainingMax = weight;
    state.workouts[session.id] = {weight, count:1, done:true, completedAt:Date.now(), advance:false};
    state.reward = {before, earned:60};
    save();
    render();
  };
}
function format(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function remaining() {
  const timer = state.timer;
  return timer ? timer.end ? Math.max(0, Math.ceil((timer.end - Date.now()) / 1000)) : timer.remaining : 0;
}
let signaled = 0;
function updateTimer() {
  const seconds = remaining();
  const timer = state.timer;
  const running = timer?.end && seconds > 0;
  const finished = timer?.end && !seconds;
  if (!previewRoot && finished && signaled !== timer.end) {
    signaled = timer.end;
    if (preferences.vibration) navigator.vibrate?.([150, 80, 150]);
  }
  if (!$('clock')) return;
  $('clock').textContent = format(seconds);
  const status = running ? 'Rest in progress' : finished ? 'Rest complete · ready for your next set' : seconds ? 'Rest in progress' : 'Ready to lift';
  if ($('timer-status').textContent !== status) $('timer-status').textContent = status;
  $('dial').style.setProperty('--sweep', (360 * Math.min(1, seconds / (timer?.duration || 210))) + 'deg');
  $('dial').classList.toggle('resting', seconds > 0);
  if ($('log-set')) $('log-set').disabled = seconds > 0;
  if ($('attempt')) $('attempt').disabled = seconds > 0;
  if ($('max-form')) $('max-form').querySelector('button').disabled = seconds > 0;
  $('timer-skip').hidden = !seconds;
}
function calendar() {
  if (!displayedMonth) {
    const now = new Date();
    displayedMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  }
  const year = displayedMonth.getFullYear();
  const month = displayedMonth.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const grid = $('calendar-grid');
  const active = calendarDay ?? today();
  $('month-label').textContent = shortDate(displayedMonth);
  const moveMonth = direction => {
    displayedMonth = new Date(year, month + direction, 1);
    calendarDay = dateId(displayedMonth);
    calendar();
  };
  $('prior-month').onclick = () => moveMonth(-1);
  $('next-month').onclick = () => moveMonth(1);
  $('calendar-today').onclick = () => { displayedMonth = null; calendarDay = null; calendar(); };
  grid.replaceChildren();
  for (const label of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']) {
    const heading = document.createElement('span');
    heading.className = 'weekday';
    heading.textContent = label;
    grid.append(heading);
  }
  for (let blank = 0; blank < displayedMonth.getDay(); blank++) grid.append(document.createElement('span'));
  for (let number = 1; number <= days; number++) {
    const date = new Date(year, month, number);
    const id = dateId(date);
    const workout = planByDay.get(id);
    const button = document.createElement('button');
    button.className = 'calendar-day ' + (workout?.kind ?? 'rest');
    if (id === today()) button.setAttribute('aria-current','date');
    button.setAttribute('aria-pressed', String(id === active));
    const label = dayTitle(workout);
    button.setAttribute('aria-label', dateLabel(date) + ' · ' + label);
    const maxText = workout?.kind === 'max' ? maxForDay(workout) : null;
    if (maxText) button.setAttribute('aria-label', dateLabel(date) + ' · ' + label + ' · ' + maxText.label);
    button.innerHTML = '<strong>' + number + '</strong><span>' + ({heavy:'Heavy', volume:'Volume', easy:'Easy', max:'Max', rest:'Rest'})[workout?.kind ?? 'rest'] + '</span>' + (maxText ? '<small>' + maxText.short + '</small>' : '');
    button.onclick = () => {
      calendarDay = id;
      grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
      button.setAttribute('aria-pressed','true');
      calendarDetails(date);
    };
    grid.append(button);
  }
  const [y,m,d] = active.split('-').map(Number);
  calendarDetails(new Date(y,m-1,d));
}
function calendarDetails(date) {
  const day = dateId(date);
  const session = planByDay.get(day);
  const record = state.workouts[day];
  const detail = $('calendar-detail');
  detail.innerHTML = '<div class="eyebrow">' + dateLabel(date) + '</div><h2>' + dayTitle(session) + '</h2>';
  if (!session) {
    detail.innerHTML += '<p>No bench workout scheduled.</p>';
    return;
  }
  const description = session.kind === 'max' ? maxForDay(session).label + ' · 4:30 between attempts' :
    session.sets + ' × ' + session.reps + ' bench · ' + format(session.rest) + ' rest' +
    (session.kind === 'easy' ? '' : ' · Upper Body Quest');
  detail.innerHTML += '<p>' + description + (record?.done ? (dateId(new Date(record.completedAt || date)) > day ? ' · Completed late' : ' · Completed') : day < today() ? ' · Missed' : '') + '</p><button class="primary" id="open-day">Open workout</button>';
  const open = $('open-day');
  if (isLocked(session)) {
    open.disabled = true;
    open.textContent = 'Opens ' + dateLabel(date);
  }
  if (day < today() && !record?.done) open.textContent = 'Complete missed workout';
  open.onclick = () => { if (!isLocked(session)) { selected = day; switchView('train'); } };
}
function maxForDay(session) {
  const result = state.workouts[session.id];
  if (!result?.done && state.trainingMax) return {short:state.trainingMax+' lb',label:'Current training max: '+state.trainingMax+' lb'};
  if (result?.done) return {short:result.weight + ' lb', label:result.weight + ' lb max logged'};
  const earlier = sessions.filter(item => item.kind === 'max' && item.id < session.id && state.workouts[item.id]?.done);
  const best = Math.max(0, ...earlier.map(item => state.workouts[item.id].weight));
  return best ? {short:best + ' lb', label:'Current best max: ' + best + ' lb'} :
    {short:'≈115 lb', label:'Starting estimated max: about 115 lb'};
}
function recoveryState(now) {
  const newest = Math.max(0, ...Object.values(state.workouts).filter(w => w.done && Number.isFinite(w.completedAt) && w.completedAt <= now).map(w => w.completedAt));
  if (!newest) return 1;
  const next = sessions.find(session => session.id > dateId(new Date(newest)));
  const duration = Math.min(48 * 60 * 60 * 1000, next ? next.date.getTime() - newest : Infinity);
  return Math.min(1, Math.max(0, (now - newest) / Math.max(1, duration)));
}
function updateRecovery() {
  const {xp, level, rank} = rankInfo();
  const recovered = recoveryState(Date.now());
  const percentage = Math.floor(recovered * 100);
  const strength = Math.min(1, xp / 1800);
  $('recovery').style.setProperty('--build', 1 + strength * .18);
  $('recovery').style.setProperty('--armor', strength);
  $('recovery-rank').textContent = rank + ' · Level ' + level;
  $('recovery-percent').textContent = percentage === 100 ? 'Fully healed' : percentage + '% healed';
  $('recovery-meter').value = percentage;
  $('recovery').querySelectorAll('.crack').forEach((crack, index) => {
    crack.style.opacity = String(Math.min(1, Math.max(0, (1 - recovered) * (2 + index) - index * .6)));
  });
}
function progress() {
  const {xp, level, rank} = rankInfo();
  const completed = sessions.filter(s => state.workouts[s.id]?.done);
  const best = Math.max(0, ...completed.filter(s => s.kind === 'max').map(s => state.workouts[s.id].weight));
  $('stats').innerHTML = '<div class="eyebrow">LEVEL ' + level + ' · ' + rank.toUpperCase() + '</div><h2>' + xp +
    ' XP · ' + completed.length + ' sessions</h2><progress aria-label="XP toward next level" max="150" value="' + xp % 150 +
    '"></progress><p>' + (150 - xp % 150) + ' XP to level ' + (level + 1) + '</p><div class="load">' +
    (best ? best + ' lb' : '≈115 lb') + ' / 225 lb</div><p>' + (best ? 'Best logged single' : 'Starting estimate from 110 lb × 2') + '</p>';
  $('ranks').innerHTML = ranks.map((name, i) => '<div class="row"><strong>' + name + '</strong><span>Level ' + (i * 3 + 1) + '</span></div>').join('');
  $('history').innerHTML = completed.slice().reverse().map(s => '<div class="row"><strong>' + s.title + '</strong><span>' + dateLabel(s.date) + ' · ' + state.workouts[s.id].weight + ' lb</span></div>').join('') || '<p>Your completed workouts will appear here.</p>';
  $('food').elements.calories.value = state.calories ?? '';
  $('goal').textContent = state.calories ? 'Starting goal: ' + (state.calories + 300).toLocaleString() + ' calories per day.' : '';
  $('food').onsubmit = event => {
    event.preventDefault();
    state.calories = Number(new FormData(event.target).get('calories'));
    save();
    render();
  };
  $('backup').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bench-quest-progress.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('restore').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const imported = JSON.parse(await file.text());
      if (!valid(imported)) throw new Error('Invalid backup');
      if (!confirm('Replace progress on this device with this backup?')) { event.target.value = ''; return; }
      state = {...imported, workoutReset, timer:null};
      notice = 'Progress restored.';
      save();
    } catch { notice = 'That file is not a Bench Quest backup.'; }
    render();
  };
}
function settings() {
  const maxPanel = document.createElement('section'); maxPanel.className='card';
  maxPanel.innerHTML='<h2>Training max</h2><form><label>Current bench one-rep max (lb)<input name="max" type="number" min="30" max="1500" step="any" required></label><button class="primary">Save max</button></form><p>New workouts use 80% for heavy, 70% for volume and 55% for easy days, rounded down to available home plates. Started workouts keep their weight.</p>';
  $('themes').closest('section').after(maxPanel);
  const form=maxPanel.querySelector('form'); form.elements.max.value=currentMax(); form.onsubmit=e=>{e.preventDefault(); const n=Number(form.elements.max.value); if(!Number.isFinite(n)||n<30||n>1500)return; state.trainingMax=n; save(); render();};
  for (const [value, label] of Object.entries(themes)) {
    const button = document.createElement('button');
    button.dataset.color = value;
    button.textContent = label;
    button.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === value));
    button.onclick = () => {
      preferences.theme = value;
      savePreferences();
      render();
      document.querySelector('[data-color="' + value + '"]').focus();
    };
    $('themes').append(button);
  }
  $('profile-status').textContent = preferences.profile ? 'Signed in as ' + preferences.profile : 'Using Guest progress';
  $('signout').hidden = !preferences.profile;
  $('signout').onclick = () => changeProfile('');
  $('profile').onsubmit = event => {
    event.preventDefault();
    const name = String(new FormData(event.target).get('profile')).trim();
    if (name) changeProfile(name);
  };
  $('vibration').checked = preferences.vibration;
  $('vibration').onchange = event => {
    preferences.vibration = event.target.checked;
    savePreferences();
    if (notice) render();
  };
}
function changeProfile(name) {
  if (name && !preferences.profile && !preferences.guestMigrated) {
    try {
      const target = key + ':' + name.toLowerCase();
      if (!localStorage.getItem(target)) {
        localStorage.setItem(target, JSON.stringify(state));
        preferences.guestMigrated = true;
      }
    } catch { notice = 'Profile could not save in this browser.'; }
  }
  preferences.profile = name;
  savePreferences();
  state = load();
  view = name ? 'train' : 'settings';
  render();
}
function openReward() {
  const dialog = $('reward');
  const claim = $('claim');
  const orbBox = $('orbs');
  const title = $('reward-title');
  const pending = state.reward;
  const total = rankInfo().xp;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let holdId, collected = false;
  const showXP = xp => {
    const percent = Math.floor(xp % 150 * 100 / 150);
    $('xp-percent').textContent = percent + '%';
    $('xp-level').textContent = 'LEVEL ' + (1 + Math.floor(xp / 150));
    $('xp-dial').style.setProperty('--sweep', (xp % 150 * 360 / 150) + 'deg');
  };
  title.textContent = 'SET COMPLETE';
  $('xp-amount').textContent = '+' + pending.earned + ' XP';
  claim.textContent = 'Hold to collect';
  claim.disabled = false;
  claim.classList.remove('holding');
  orbBox.replaceChildren();
  showXP(pending.before);
  dialog.oncancel = event => event.preventDefault();
  dialog.showModal();
  const collect = () => {
    if (collected) return;
    collected = true;
    claim.disabled = true;
    claim.classList.remove('holding');
    if (!reduced) {
      const target = $('xp-dial').getBoundingClientRect();
      const x = target.left + target.width / 2;
      const y = target.top + target.height / 2;
      for (let i = 0; i < 16; i++) {
        const orb = document.createElement('span');
        orb.className = 'xp-orb';
        const startX = i % 2 ? innerWidth : 0;
        const startY = innerHeight * ((i * 17 % 80) + 10) / 100;
        orbBox.append(orb);
        orb.animate([{transform:'translate(' + startX + 'px,' + startY + 'px)', opacity:1},
          {transform:'translate(' + x + 'px,' + y + 'px) scale(.25)', opacity:.2}], {duration:550,delay:i*26,fill:'both',easing:'ease-in'});
      }
    }
    const begin = performance.now();
    const duration = reduced ? 1 : 950;
    function animate(now) {
      const fraction = Math.min(1, (now - begin) / duration);
      showXP(pending.before + Math.floor((total - pending.before) * fraction));
      if (fraction < 1) { requestAnimationFrame(animate); return; }
      const levelUp = Math.floor(total / 150) > Math.floor(pending.before / 150);
      title.textContent = levelUp ? 'LEVEL UP · ' + rankInfo().rank.toUpperCase() : 'XP COLLECTED';
      if (levelUp && !reduced) $('xp-dial').animate([{scale:1},{scale:1.14},{scale:1}], {duration:550});
      state.reward = null;
      save();
      setTimeout(() => { dialog.close(); render(); }, levelUp ? 1050 : 550);
    }
    requestAnimationFrame(animate);
  };
  const cancel = () => { clearTimeout(holdId); holdId = undefined; claim.classList.remove('holding'); };
  const start = () => { if (holdId || collected) return; claim.classList.add('holding'); holdId = setTimeout(collect, 650); };
  claim.onpointerdown = event => { if (event.button === 0) { claim.setPointerCapture(event.pointerId); start(); } };
  claim.onpointerup = claim.onpointercancel = claim.onlostpointercapture = cancel;
  claim.onkeydown = event => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); start(); } };
  claim.onkeyup = event => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); cancel(); } };
  claim.onblur = cancel;
  claim.onclick = event => { if (event.detail === 0 && !holdId) collect(); };
}
function switchView(destination) {
  view = destination;
  render();
  window.scrollTo(0, 0);
}
document.querySelector('nav').onclick = event => {
  const button = event.target.closest('[data-view]');
  if (button) {
    if (button.dataset.view === 'train') selected = null;
    switchView(button.dataset.view);
  }
};
document.querySelector('[data-settings]').onclick = () => switchView('settings');
const swipeStage = $('swipe-stage');
const swipePage = $('main');
const swipePreview = $('swipe-preview');
let gesture = null;
let settling = false;
let suppressTapUntil = 0;
function shouldSwipe(distance, width, velocity) {
  return Math.abs(distance) >= width * .26 ||
    (Math.abs(distance) >= 32 && Math.abs(velocity) >= .45 && Math.sign(distance) === Math.sign(velocity));
}
function previewTab(tab) {
  previewRoot = swipePreview;
  try {
    renderTab(tab, swipePreview);
  } finally {
    previewRoot = null;
  }
}
function moveSwipe(offset) {
  const g = gesture;
  swipePage.style.transform = 'translateX(' + offset + 'px)';
  swipePreview.style.transform = 'translateX(' + (offset + (g.direction || 1) * g.width) + 'px)';
}
function resetSwipe() {
  gesture = null;
  settling = false;
  swipeStage.classList.remove('dragging','settling');
  swipePage.style.transform = '';
  swipePreview.style.transform = '';
  swipePreview.hidden = true;
  swipePreview.replaceChildren();
  swipePreview.style.removeProperty('--preview-top');
}
function finishSwipe(commit) {
  const g = gesture;
  if (!g?.horizontal) { resetSwipe(); return; }
  settling = true;
  suppressTapUntil = performance.now() + 350;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const complete = () => {
    const next = commit && g.origin === view ? g.next : null;
    resetSwipe();
    if (next) {
      if (next === 'train') selected = null;
      switchView(next);
    }
  };
  if (reduced) { complete(); return; }
  swipeStage.classList.add('settling');
  requestAnimationFrame(() => {
    if (gesture !== g) return;
    moveSwipe(commit ? -g.direction * g.width : 0);
    setTimeout(() => { if (gesture === g) complete(); }, 220);
  });
}
swipeStage.addEventListener('pointerdown', event => {
  if (!event.isPrimary) {
    if (gesture && !settling) finishSwipe(false);
    return;
  }
  if (event.pointerType !== 'touch' || settling || !preferences.profile || $('reward').open || !tabs.includes(view)) return;
  if (event.target.closest('input,textarea,select,label,a') || event.clientX < 20 || event.clientX > innerWidth - 20) return;
  gesture = {origin:view, id:event.pointerId, x:event.clientX, y:event.clientY, width:swipeStage.clientWidth,
    lastX:event.clientX, lastAt:performance.now(), velocity:0, offset:0};
});
swipeStage.addEventListener('pointermove', event => {
  const g = gesture;
  if (!g || g.id !== event.pointerId || settling) return;
  const dx = event.clientX - g.x;
  const dy = event.clientY - g.y;
  if (!g.horizontal) {
    if (Math.hypot(dx, dy) < 10) return;
    if (Math.abs(dx) < Math.abs(dy) * 1.2) { resetSwipe(); return; }
    g.horizontal = true;
    swipeStage.setPointerCapture(event.pointerId);
    swipeStage.classList.add('dragging');
    swipePreview.style.setProperty('--preview-top', Math.max(0, -swipeStage.getBoundingClientRect().top) + 'px');
  }
  const direction = dx < 0 ? 1 : -1;
  if (direction !== g.direction) {
    g.direction = direction;
    g.next = tabs[tabs.indexOf(g.origin) + direction];
    swipePreview.hidden = !g.next;
    if (g.next) previewTab(g.next);
  }
  const now = performance.now();
  g.velocity = (event.clientX - g.lastX) / Math.max(1, now - g.lastAt);
  g.lastX = event.clientX;
  g.lastAt = now;
  g.offset = g.next ? Math.max(-g.width, Math.min(dx, g.width)) : dx * .18;
  moveSwipe(g.offset);
});
swipeStage.addEventListener('pointerup', event => {
  const g = gesture;
  if (!g || g.id !== event.pointerId || settling) return;
  const velocity = performance.now() - g.lastAt < 90 ? g.velocity : 0;
  finishSwipe(Boolean(g.next && shouldSwipe(g.offset, g.width, velocity)));
});
swipeStage.addEventListener('pointercancel', event => {
  if (gesture?.id === event.pointerId && !settling) finishSwipe(false);
});
swipeStage.addEventListener('click', event => {
  if (performance.now() < suppressTapUntil) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
setInterval(updateTimer, 250);
setInterval(() => { if ($('recovery')) updateRecovery(); }, 1000);
document.addEventListener('visibilitychange', updateTimer);
window.addEventListener('storage', event => {
  if (event.key === storageKey()) {
    state = load();
    render();
  }
});
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(registration => {
    const refresh = () => registration.update().catch(() => {});
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh();
    });
  }).catch(console.warn);
}
render();


