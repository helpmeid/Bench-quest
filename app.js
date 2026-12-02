'use strict';

const key = 'bench-quest-progress-v1';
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
      schedule(offset, 'Easy bench', day ? 75 : 80, 2, 5, 120, 'easy');
    } else {
      schedule(offset, day ? 'Volume bench' : 'Heavy bench', day ? 80 : 90, 3, day ? 8 : 5, day ? 150 : 210, day ? 'volume' : 'heavy');
    }
  }
}
schedule(161, 'Max check', null, 0, 0, 270, 'max');

const blank = () => ({version:1, workouts:{}, calories:null, timer:null});
function valid(snapshot) {
  return snapshot?.version === 1 &&
    (snapshot.calories === null || Number.isInteger(snapshot.calories) && snapshot.calories > 0 && snapshot.calories <= 15000) &&
    snapshot.workouts && typeof snapshot.workouts === 'object' && !Array.isArray(snapshot.workouts) &&
    Object.entries(snapshot.workouts).every(([id, record]) => {
      const session = sessions.find(item => item.id === id);
      return session && record && typeof record.done === 'boolean' &&
        typeof record.advance === 'boolean' && Number.isFinite(record.weight) &&
        record.weight > 0 && record.weight <= 1500 &&
        Number.isInteger(record.count) && record.count >= 0 && record.count <= (session.kind === 'max' ? 1 : session.sets + (session.kind === 'easy' ? 0 : 5)) &&
        (session.kind === 'max' ? record.done === (record.count === 1) : !record.done || record.count === session.sets + (session.kind === 'easy' ? 0 : 5));
    }) &&
    (snapshot.timer === null || snapshot.timer && Number.isFinite(snapshot.timer.end) &&
      Number.isFinite(snapshot.timer.remaining) && snapshot.timer.remaining >= 0);
}
function load() {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    if (valid(stored)) return stored;
  } catch { /* A fresh session can still run. */ }
  return blank();
}
let state = load();
let view = 'train';
let selected = sessions.find(s => s.id >= dateId(new Date()) && !state.workouts[s.id]?.done)?.id ?? sessions.at(-1).id;
let notice = '';
const $ = id => document.getElementById(id);

function save() {
  try { localStorage.setItem(key, JSON.stringify(state)); }
  catch { notice = 'Progress could not save on this device. Export a backup from Progress.'; }
}
function rankInfo() {
  const xp = Object.values(state.workouts).reduce((sum, w) => sum + w.count * 10 + (w.done ? 50 : 0), 0);
  const level = 1 + Math.floor(xp / 150);
  return {xp, level, rank:ranks[Math.min(ranks.length - 1, Math.floor((level - 1) / 3))]};
}
function render() {
  const {rank, level} = rankInfo();
  $('rank').textContent = rank + ' · Lv ' + level;
  $('main').replaceChildren($(view).content.cloneNode(true));
  document.querySelectorAll('nav button').forEach(button => {
    button.toggleAttribute('aria-current', button.dataset.view === view);
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
  });
  if (view === 'train') training();
  if (view === 'calendar') calendar();
  if (view === 'progress') progress();
  if (notice) {
    const status = document.createElement('p');
    status.className = 'notice';
    status.setAttribute('role','status');
    status.textContent = notice;
    $('main').prepend(status);
  }
}
function steps(session, weight) {
  const bench = {name:'Barbell bench press', load:weight + ' lb', reps:session.reps, total:session.sets, rest:session.rest};
  return [
    ...Array(session.sets).fill(bench),
    ...(session.kind === 'easy' ? [] : [
      ...Array(3).fill({name:'Rows', load:'Controlled weight', reps:'8–12', total:3, rest:90}),
      ...Array(2).fill({name:'Triceps pushdowns', load:'Controlled weight', reps:'10–15', total:2, rest:90})
    ])
  ];
}
function startRest(seconds) {
  state.timer = {end:Date.now() + seconds * 1000, remaining:0};
}
function training() {
  const session = sessions.find(s => s.id === selected);
  const record = state.workouts[selected];
  $('session-date').textContent = dateLabel(session.date);
  $('session-title').textContent = session.title;
  if (session.kind === 'max') maxCheck(session, record);
  else strength(session, record);
  $('timer-toggle').onclick = () => {
    const timer = state.timer;
    const seconds = remaining();
    if (timer?.end && seconds > 0) state.timer = {end:0, remaining:seconds};
    else startRest(seconds || session.rest);
    save();
    updateTimer();
  };
  $('timer-add').onclick = () => {
    if (state.timer?.end && remaining() > 0) state.timer.end += 30000;
    else state.timer = {end:0, remaining:remaining() + 30};
    save();
    updateTimer();
  };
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
  const weight = record?.weight ?? (prior && session.kind !== 'easy' ? prior.weight + (prior.advance ? 2.5 : 0) : session.weight);
  const count = record?.count ?? 0;
  const list = steps(session, weight);
  const step = list[count];
  $('session-plan').textContent = weight + ' lb · ' + session.sets + ' × ' + session.reps + ' bench · ' + format(session.rest) + ' rest';
  $('session-bar').max = list.length;
  $('session-bar').value = count;
  if (!step) {
    $('exercise').innerHTML = '<h2>Workout complete</h2><p>+' + (list.length * 10 + 50) + ' XP earned.</p>';
    return;
  }
  const set = list.slice(0, count + 1).filter(item => item === step).length;
  $('exercise').innerHTML = '<div class="eyebrow">SET ' + set + ' OF ' + step.total + '</div><h2>' + step.name +
    '</h2><div class="load">' + step.load + '</div><p>' + step.reps + ' reps · Rest ' + format(step.rest) + ' after this set</p>' +
    (count < session.sets ? '<label>Bench weight (lb)<input id="weight" type="number" min="1" max="1500" step="any" inputmode="decimal" value="' + weight + '"></label>' : '') +
    (count === 0 ? '<p>Warm up with the empty bar and a lighter set before logging your first work set.</p>' : '') +
    (count === session.sets - 1 && session.kind !== 'easy' ? '<label class="inline"><input id="advance" type="checkbox" style="width:22px;min-height:22px;margin:0"> All bench reps clean, with 2 reps left on the final set</label><br>' : '') +
    '<button id="log-set" class="primary wide">Log set · +10 XP</button>';
  $('log-set').onclick = () => {
    const input = $('weight');
    if (input && (!input.value || !input.reportValidity())) return;
    const done = count + 1 === list.length;
    state.workouts[selected] = {weight:input ? Number(input.value) : weight, count:count + 1, done,
      advance:$('advance')?.checked ?? record?.advance ?? false};
    if (!done) startRest(step.rest);
    else state.timer = null;
    save();
    render();
  };
}
function maxCheck(session, record) {
  $('session-plan').textContent = 'Rest 4:30 between heavy attempts';
  $('session-bar').value = record?.done ? 1 : 0;
  const first = session.id === '2027-01-25';
  $('exercise').innerHTML = '<h2>' + (record?.done ? record.weight + ' lb logged · +60 XP' : 'Test your bench') + '</h2><p>' +
    (first ? 'Warm up with 45 × 10, 65 × 5, 85 × 3, then 100 × 1. Try 110 lb first. If it moves cleanly, try 115, then consider 120.' :
      'Warm up in steps. Pick an opener you can lift cleanly based on your recent workouts. Increase in small jumps while reps stay clean.') +
    '</p><p>Use a spotter or properly set rack safeties. If recent sets have been a grind, move the test back. Log your heaviest clean single.</p>' +
    '<form id="max-form"><label>Best clean single (lb)<input name="max" type="number" min="1" max="1500" step="any" inputmode="decimal" required value="' + (record?.weight ?? '') +
    '"></label><button class="primary">' + (record?.done ? 'Update result' : 'Save max · +60 XP') + '</button></form>';
  $('max-form').onsubmit = event => {
    event.preventDefault();
    state.workouts[selected] = {weight:Number(new FormData(event.target).get('max')), count:1, done:true, advance:false};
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
  if (finished && signaled !== timer.end) {
    signaled = timer.end;
    navigator.vibrate?.([150, 80, 150]);
  }
  if (!$('clock')) return;
  $('clock').textContent = format(seconds);
  const status = running ? 'Rest in progress' : finished ? 'Rest complete · ready for your next set' : seconds ? 'Paused' : 'Starts when you log a set';
  if ($('timer-status').textContent !== status) $('timer-status').textContent = status;
  $('timer-toggle').textContent = running ? 'Pause' : seconds ? 'Resume' : 'Start rest';
  $('timer-skip').disabled = !timer;
}
function calendar() {
  let month = '';
  let group;
  for (const session of sessions) {
    const label = session.date.toLocaleDateString(undefined, {month:'long', year:'numeric'});
    if (month !== label) {
      month = label;
      group = document.createElement('section');
      group.className = 'card week';
      const heading = document.createElement('h2');
      heading.textContent = month;
      group.append(heading);
      $('dates').append(group);
    }
    const row = document.createElement('div');
    row.className = 'row';
    const title = document.createElement('div');
    const record = state.workouts[session.id];
    title.textContent = dateLabel(session.date) + ' · ' + session.title;
    const detail = document.createElement('span');
    detail.textContent = record?.done ? 'Completed' : record?.count ? 'In progress' : session.kind === 'max' ? '4:30 between attempts' : session.sets + ' × ' + session.reps + ' · ' + format(session.rest) + ' rest';
    title.append(document.createElement('br'), detail);
    const button = document.createElement('button');
    button.textContent = 'Open';
    button.setAttribute('aria-label', 'Open ' + session.title + ' on ' + dateLabel(session.date));
    button.onclick = () => { selected = session.id; switchView('train'); };
    row.append(title, button);
    group.append(row);
  }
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
      state = {...imported, timer:null};
      notice = 'Progress restored.';
      save();
    } catch { notice = 'That file is not a Bench Quest backup.'; }
    render();
  };
}
function switchView(destination) {
  view = destination;
  render();
  window.scrollTo(0, 0);
}
document.querySelector('nav').onclick = event => {
  const button = event.target.closest('[data-view]');
  if (button) switchView(button.dataset.view);
};
setInterval(updateTimer, 250);
document.addEventListener('visibilitychange', updateTimer);
window.addEventListener('storage', event => {
  if (event.key === key) {
    state = load();
    render();
  }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
render();
