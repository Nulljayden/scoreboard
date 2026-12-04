// Stats: every topic, every metric, who's ahead - plus charts for any range.
import { get } from '../api.js';
import { esc, $, $$, avatar, fmtVal } from '../ui.js';
import { state, pageHead, scopePicker, bindScope, seriesUsers } from '../app.js';
import { barChart, responsive } from '../charts.js';

let period = 'week', days = 30;

export async function render(main) {
  const { topics } = await get(`/topics?connection=${state.scope}`);
  const all = await Promise.all(topics.map(t => get(`/topics/${t.id}/stats?days=${days}`).then(r => ({ topic: t, ...r }))));
  main.innerHTML = pageHead('Stats', scopePicker()) + (!topics.length
    ? '<div class="card empty"><div class="big">📊</div>No topics here yet.</div>'
    : `<div class="row wrap" style="margin-bottom:12px">
        <div class="seg" id="per">${[['week', 'This week'], ['last30', '30 days'], ['totals', 'All-time']].map(([k, l]) => `<button data-v="${k}" class="${k === period ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="seg" id="days">${[[7, '7d'], [30, '30d'], [90, '90d'], [365, '1y']].map(([v, l]) => `<button data-v="${v}" class="${v === days ? 'on' : ''}">Chart ${l}</button>`).join('')}</div>
      </div><div id="summary"></div><div class="grid cols-2" id="topics"></div>`);
  bindScope(main, () => render(main));
  if (!topics.length) return;
  $('#per', main).onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { period = b.dataset.v; render(main); } };
  $('#days', main).onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { days = Number(b.dataset.v); render(main); } };

  const S = seriesUsers(all[0].users, all[0].stats.perUser.map(u => u.userId));
  const pkey = { week: 'week', last30: 'last30', totals: 'total' }[period];
  // Overall: count every metric lead across every topic.
  const wins = Object.fromEntries(S.map(s => [s.id, 0]));
  let ties = 0;
  for (const { topic, stats } of all) for (const m of topic.metrics) {
    const l = stats.leaders[m.key][pkey];
    if (l === 'tie') ties++; else if (l) wins[l]++;
  }
  if (S.length > 1) {
    $('#summary', main).innerHTML = `<section class="card" style="margin-bottom:12px"><div class="card-head"><h2>🏆 Who's ahead overall</h2><span class="small faint">metrics led</span></div>
      <div class="versus"><div class="side">${avatar(S[0].user)}<div class="score num">${wins[S[0].id]}</div></div><div class="vs">${ties ? ties + ' tied' : 'VS'}</div>
      <div class="side">${avatar(S[1].user)}<div class="score num">${wins[S[1].id]}</div></div></div></section>`;
  }
  $('#topics', main).innerHTML = all.map(({ topic, stats }) => {
    const per = (id) => stats.perUser.find(u => u.userId === id);
    const row = (label, f, leader) => `<tr><td class="muted">${esc(label)}</td>${S.map(s => `<td class="r num">${f(per(s.id))}${S.length > 1 && leader === s.id ? ' 👑' : ''}</td>`).join('')}</tr>`;
    return `<section class="card"><div class="card-head"><h2><a href="#/topic/${topic.id}" style="color:inherit">${esc(topic.icon)} ${esc(topic.name)}</a></h2>
        <div class="seg" data-metric="${topic.id}">${topic.metrics.map((m, i) => `<button data-v="${esc(m.key)}" class="${i === 0 ? 'on' : ''}">${esc(m.label.split(' ')[0])}</button>`).join('')}</div></div>
      <div data-chart="${topic.id}"></div>
      <div class="scroll-x"><table class="data"><tr><th></th>${S.map(s => `<th class="r">${esc(s.name)}</th>`).join('')}</tr>
        ${topic.metrics.map(m => row(m.label, u => fmtVal(u[period][m.key], m.unit), stats.leaders[m.key][pkey])).join('')}
        ${row('Avg / active day', u => fmtVal(u.avgPerActiveDay[topic.metrics[0].key], topic.metrics[0].unit), null)}
        ${row('Best day', u => u.bestDay[topic.metrics[0].key] ? fmtVal(u.bestDay[topic.metrics[0].key].value, topic.metrics[0].unit) : '—', null)}
        ${row('Streak (best)', u => `🔥 ${u.streak} (${u.longestStreak})`, stats.leaders.streak)}
        ${row('Active days', u => u.activeDays, stats.leaders.activeDays)}
        ${stats.goal ? row('Goal progress', u => Math.round(stats.goal.perUser.find(p => p.userId === u.userId).pct) + '%', null) : ''}
      </table></div></section>`;
  }).join('');
  for (const { topic, stats } of all) {
    const host = $(`[data-chart="${topic.id}"]`, main);
    let metric = topic.metrics[0];
    const draw = () => barChart(host, {
      labels: stats.perUser[0].series.map(d => d.date), unit: metric.unit, height: 150,
      series: S.map(s => ({ name: s.name, cls: s.cls, values: stats.perUser.find(u => u.userId === s.id).series.map(d => d[metric.key]) })),
    });
    responsive(host, draw);
    $(`[data-metric="${topic.id}"]`, main).onclick = (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      metric = topic.metrics.find(m => m.key === b.dataset.v);
      $$('button', e.currentTarget).forEach(x => x.classList.toggle('on', x === b));
      draw();
    };
  }
}
