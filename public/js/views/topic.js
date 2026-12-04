// One topic: overview & comparison, charts, history, learning (languages), settings.
import { get, patch, del } from '../api.js';
import { esc, $, $$, avatar, fmtVal, fmtDate, ring, emojiGrid, bindPickers, toast, errToast, confirmSheet, TOPIC_ICONS } from '../ui.js';
import { state, seriesUsers, pageHead } from '../app.js';
import { barChart, raceChart, heatmap, responsive } from '../charts.js';

export async function render(main, [id, tab = 'overview']) {
  const [{ topic }, { stats, users }] = await Promise.all([get(`/topics/${id}`), get(`/topics/${id}/stats?days=30`)]);
  const S = seriesUsers(users, stats.perUser.map(u => u.userId));
  const tabs = [['overview', 'Overview'], ['charts', 'Charts'], ['history', 'History'], ...(topic.roadmap ? [['learn', '🗺️ Learn']] : []), ['settings', '⚙️']];
  main.innerHTML = pageHead(`${esc(topic.icon)} ${esc(topic.name)}`, `<a class="btn primary sm" href="#/log/${topic.id}">+ Log</a>`) +
    `<nav class="tabs">${tabs.map(([k, l]) => `<a href="#/topic/${topic.id}/${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}</nav><div id="tab"></div>`;
  const el = $('#tab', main);
  const ctx = { topic, stats, users, S };
  if (tab === 'learn') return (await import('./learn.js')).render(el, ctx);
  return ({ overview, charts, history, settings }[tab] || overview)(el, ctx);
}

const crown = (leader, id) => leader === id ? ' 👑' : '';
const per = (stats, id) => stats.perUser.find(u => u.userId === id);

function overview(el, { topic, stats, S }) {
  const g = stats.goal;
  const L = stats.leaders;
  const unitOf = (k) => topic.metrics.find(m => m.key === k)?.unit;
  const rows = [];
  // Skip metrics nobody has ever logged (e.g. distance) to keep the table readable.
  for (const m of topic.metrics.filter((m, i) => i === 0 || stats.perUser.some(u => u.totals[m.key]))) {
    rows.push([`${m.label} · this week`, (u) => fmtVal(u.week[m.key], m.unit), L[m.key].week]);
    rows.push([`${m.label} · 30 days`, (u) => fmtVal(u.last30[m.key], m.unit), L[m.key].last30]);
    rows.push([`${m.label} · all-time`, (u) => fmtVal(u.totals[m.key], m.unit), L[m.key].total]);
  }
  rows.push(['Current streak', (u) => `🔥 ${u.streak}`, L.streak]);
  rows.push(['Longest streak', (u) => `${u.longestStreak} days`, L.longestStreak]);
  rows.push(['Active days', (u) => u.activeDays, L.activeDays]);
  const mine = per(stats, state.me.id);
  const pm = topic.metrics[0];
  const trend = mine.prev30[pm.key] ? Math.round((mine.last30[pm.key] - mine.prev30[pm.key]) / mine.prev30[pm.key] * 100) : null;

  el.innerHTML = `<div class="grid cols-2">
    <section class="card">
      <div class="card-head"><h2>Your snapshot</h2>${mine.loggedToday ? '<span class="badge good">✓ logged today</span>' : '<span class="badge">not logged today</span>'}</div>
      <div class="stat-tiles">
        <div class="tile"><div class="v">🔥 ${mine.streak}</div><div class="l">day streak</div></div>
        <div class="tile"><div class="v">${fmtVal(mine.today[pm.key], pm.unit)}</div><div class="l">${esc(pm.label)} today</div></div>
        <div class="tile"><div class="v">${fmtVal(mine.week[pm.key], pm.unit)}</div><div class="l">this week</div></div>
        <div class="tile"><div class="v">${fmtVal(mine.avgPerActiveDay[pm.key], pm.unit)}</div><div class="l">avg per active day</div></div>
        <div class="tile"><div class="v">${trend === null ? '—' : (trend >= 0 ? '▲ ' : '▼ ') + Math.abs(trend) + '%'}</div><div class="l">vs previous 30 days</div></div>
        <div class="tile"><div class="v">${mine.bestDay[pm.key] ? fmtVal(mine.bestDay[pm.key].value, pm.unit) : '—'}</div><div class="l">best day${mine.bestDay[pm.key] ? ' · ' + fmtDate(mine.bestDay[pm.key].date) : ''}</div></div>
      </div>
    </section>
    ${g ? `<section class="card"><div class="card-head"><h2>🎯 Goal</h2><span class="small muted">${fmtVal(g.target, unitOf(g.metric))} ${g.mode === 'together' ? 'together' : 'each'}</span></div>
      ${g.deadline ? `<p class="small muted" style="margin-top:0">⏳ ${g.daysLeft} days left · deadline ${fmtDate(g.deadline, { month: 'short', day: 'numeric', year: 'numeric' })}</p>` : ''}
      ${g.mode === 'together'
        ? `<div class="row">${ring(g.togetherPct)}<div class="grow"><b>${fmtVal(g.together, unitOf(g.metric))}</b> of ${fmtVal(g.target, unitOf(g.metric))}
            ${g.togetherNeededPerDay ? `<div class="small muted">Team needs ${fmtVal(g.togetherNeededPerDay, unitOf(g.metric))}/day to make it</div>` : ''}
            <div class="small">${S.map(s => `<i class="dot ${s.cls}"></i> ${esc(s.name)} ${fmtVal(g.perUser.find(p => p.userId === s.id).value, unitOf(g.metric))}`).join(' &nbsp; ')}</div></div></div>`
        : `<div class="row" style="justify-content:space-around">${S.map(s => { const p = g.perUser.find(x => x.userId === s.id);
            return `<div style="text-align:center">${ring(p.pct, `var(--${s.cls})`)}<div class="small"><b>${esc(s.name)}</b></div>
            <div class="tiny muted">${fmtVal(p.value, unitOf(g.metric))}${p.neededPerDay ? `<br>${fmtVal(p.neededPerDay, unitOf(g.metric))}/day needed` : ''}</div></div>`; }).join('')}</div>`}
    </section>` : `<section class="card"><div class="card-head"><h2>🎯 Goal</h2></div><p class="muted small">No goal set. <a href="#/topic/${topic.id}/settings">Add a target & deadline</a> to get a daily pace.</p></section>`}
    <section class="card w-wide" style="grid-column:1/-1">
      <div class="card-head"><h2>${S.length > 1 ? '⚔️ Head-to-head' : '📋 All stats'}</h2></div>
      <div class="scroll-x"><table class="data"><tr><th></th>${S.map(s => `<th class="r">${avatar(s.user, 'sm')} ${esc(s.name)}</th>`).join('')}</tr>
        ${rows.map(([label, f, leader]) => `<tr><td class="muted">${esc(label)}</td>${S.map(s => `<td class="r num">${f(per(stats, s.id))}${S.length > 1 ? crown(leader, s.id) : ''}</td>`).join('')}</tr>`).join('')}
      </table></div>
    </section></div>`;
}

function charts(el, { topic, S }) {
  let days = 30, metric = topic.metrics[0].key;
  const wide = matchMedia('(min-width: 900px)').matches;
  el.innerHTML = `<div class="row wrap" style="margin-bottom:12px">
      <div class="seg" id="rng">${[[7, '7d'], [30, '30d'], [90, '90d'], [365, '1y']].map(([v, l]) => `<button data-v="${v}" class="${v === days ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="seg" id="met">${topic.metrics.map(m => `<button data-v="${esc(m.key)}" class="${m.key === metric ? 'on' : ''}">${esc(m.label)}</button>`).join('')}</div></div>
    <div class="grid cols-2"><section class="card"><div class="card-head"><h2>Daily</h2></div><div id="c1"></div></section>
    <section class="card"><div class="card-head"><h2>Running total</h2></div><div id="c2"></div></section>
    <section class="card" style="grid-column:1/-1"><div class="card-head"><h2>Calendar</h2><span class="small faint">${esc(topic.metrics[0].label)}</span></div><div id="heat"></div></section></div>`;
  const draw = async () => {
    const { stats } = await get(`/topics/${topic.id}/stats?days=${days}`);
    const m = topic.metrics.find(x => x.key === metric);
    const labels = stats.perUser[0].series.map(d => d.date);
    const series = S.map(s => ({ name: s.name, cls: s.cls, values: per(stats, s.id).series.map(d => d[metric]) }));
    responsive($('#c1', el), () => barChart($('#c1', el), { labels, series, unit: m.unit }));
    responsive($('#c2', el), () => raceChart($('#c2', el), { labels, series, unit: m.unit }));
    $('#heat', el).innerHTML = S.map(s => `<div style="margin-bottom:12px"><div class="small" style="margin-bottom:4px">${avatar(s.user, 'sm')} <b>${esc(s.name)}</b> · ${per(stats, s.id).activeDays} active days</div><div data-h="${s.id}"></div></div>`).join('');
    S.forEach(s => heatmap($(`[data-h="${s.id}"]`, el), { calendar: per(stats, s.id).calendar, today: stats.today, weeks: wide ? 52 : 22, cls: s.cls, unit: topic.metrics[0].unit, name: s.name }));
  };
  $('#rng', el).onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; days = Number(b.dataset.v); $$('#rng button', el).forEach(x => x.classList.toggle('on', x === b)); draw(); };
  $('#met', el).onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; metric = b.dataset.v; $$('#met button', el).forEach(x => x.classList.toggle('on', x === b)); draw(); };
  draw();
}

async function history(el, { topic, users }) {
  let offset = 0;
  el.innerHTML = `<section class="card"><div class="list" id="hl"></div><button class="btn block ghost hidden" id="more">Load more</button></section>`;
  const load = async () => {
    const { entries } = await get(`/topics/${topic.id}/entries?limit=50&offset=${offset}`);
    offset += entries.length;
    if (!offset) $('#hl', el).innerHTML = '<div class="empty">Nothing logged yet.</div>';
    $('#hl', el).insertAdjacentHTML('beforeend', entries.map(e => `<div class="row" data-e="${e.id}">${avatar(users[e.userId], 'sm')}
      <div class="grow"><div class="small"><b>${fmtDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' })}</b>
        ${e.source !== 'manual' ? `<span class="badge">${e.source === 'health' ? '⌚ synced' : '🃏 study'}</span>` : ''}</div>
        <div>${topic.metrics.filter(m => e.metrics[m.key]).map(m => `${fmtVal(e.metrics[m.key], m.unit)} <span class="faint small">${esc(m.label.toLowerCase())}</span>`).join(' · ') || '✓'}</div>
        ${e.note ? `<div class="small muted">${esc(e.note)}</div>` : ''}</div>
      ${e.userId === state.me.id ? `<button class="icon-btn" data-del="${e.id}" aria-label="Delete">🗑️</button>` : ''}</div>`).join(''));
    $('#more', el).classList.toggle('hidden', entries.length < 50);
  };
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    if (!await confirmSheet('Delete entry?', 'This removes it from stats and streaks.', 'Delete')) return;
    try { await del(`/entries/${b.dataset.del}`); b.closest('[data-e]').remove(); toast('Deleted'); } catch (err) { errToast(err); }
  });
  $('#more', el).onclick = load;
  await load();
}

function settings(el, { topic }) {
  const g = topic.goal || {};
  el.innerHTML = `<form id="sf" class="card" style="max-width:720px">
    <label class="field"><span>Name</span><input type="text" name="name" value="${esc(topic.name)}" maxlength="60"></label>
    <label class="field"><span>Icon</span>${emojiGrid([...new Set([topic.icon, ...TOPIC_ICONS])].slice(0, 16), topic.icon, 'icon')}</label>
    <div class="grid cols-2">
      <label class="field"><span>Goal metric</span><select name="goalMetric"><option value="">No goal</option>
        ${topic.metrics.map(m => `<option value="${esc(m.key)}" ${g.metric === m.key ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>
      <label class="field"><span>Target</span><input type="number" step="any" name="goalTarget" value="${g.target ?? ''}"></label>
      <label class="field"><span>Goal type</span><select name="goalMode"><option value="each">Each of us</option><option value="together" ${g.mode === 'together' ? 'selected' : ''}>Combined</option></select></label>
      ${topic.roadmap ? `<label class="field"><span>New words per day</span><input type="number" name="newPerDay" min="1" max="100" value="${topic.settings.newPerDay || 10}"></label>` : '<div></div>'}
      <label class="field"><span>Start date (goal counts from)</span><input type="date" name="startDate" value="${topic.startDate || ''}"></label>
      <label class="field"><span>Deadline</span><input type="date" name="deadline" value="${topic.deadline || ''}"></label>
    </div>
    <button class="btn primary block" type="submit">Save changes</button></form>
    <div class="card" style="max-width:720px;margin-top:12px"><div class="row wrap">
      <button class="btn grow" id="arch">${topic.archived ? '📤 Unarchive' : '📦 Archive'}</button>
      <button class="btn danger grow" id="delt">🗑️ Delete topic</button></div>
      <p class="tiny faint">Archive hides it from home but keeps all history. Delete removes everything for both of you.</p></div>`;
  const picks = bindPickers(el, { icon: topic.icon });
  $('#sf', el).onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    try {
      await patch(`/topics/${topic.id}`, {
        name: fd.name, icon: picks.icon, startDate: fd.startDate || null, deadline: fd.deadline || null,
        goal: fd.goalMetric && Number(fd.goalTarget) > 0 ? { metric: fd.goalMetric, target: Number(fd.goalTarget), mode: fd.goalMode } : null,
        ...(topic.roadmap ? { settings: { newPerDay: Number(fd.newPerDay) || 10 } } : {}),
      });
      toast('Saved'); location.hash = `#/topic/${topic.id}`;
    } catch (err) { errToast(err); }
  };
  $('#arch', el).onclick = async () => { await patch(`/topics/${topic.id}`, { archived: !topic.archived }); toast(topic.archived ? 'Restored' : 'Archived'); location.hash = '#/topics'; };
  $('#delt', el).onclick = async () => {
    if (!await confirmSheet(`Delete ${topic.name}?`, 'All entries, stats, flashcards and achievements for this topic will be permanently deleted.', 'Delete forever')) return;
    try { await del(`/topics/${topic.id}`); toast('Topic deleted'); location.hash = '#/topics'; } catch (err) { errToast(err); }
  };
}
