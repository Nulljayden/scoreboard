// Home: the two of you head-to-head, plus customizable widgets.
import { get } from '../api.js';
import { esc, avatar, fmtVal, fmtNum, relTime, ring } from '../ui.js';
import { state, pageHead, scopePicker, bindScope, seriesUsers, accepted } from '../app.js';
import { barChart, raceChart, responsive } from '../charts.js';

export const WIDGETS = [
  { id: 'versus', name: 'Head-to-head score', wide: true },
  { id: 'quicklog', name: 'Quick log buttons' },
  { id: 'today', name: "Today's check-in" },
  { id: 'scoreboard', name: 'Scoreboard (who leads each topic)' },
  { id: 'activity', name: 'Activity chart (14 days)' },
  { id: 'race', name: 'Minutes race (running total)' },
  { id: 'streaks', name: 'Streaks' },
  { id: 'goals', name: 'Goals & timelines' },
  { id: 'steps', name: 'Steps today' },
  { id: 'achievements', name: 'Recent achievements' },
];
export function widgetPrefs(prefs = state.me.prefs) {
  const saved = prefs.widgets || [];
  const list = saved.filter(w => WIDGETS.some(x => x.id === w.id));
  for (const w of WIDGETS) if (!list.some(x => x.id === w.id)) list.push({ id: w.id, on: true });
  return list;
}

export async function render(main) {
  const d = await get(`/dashboard?connection=${state.scope}`);
  const S = seriesUsers(d.users, d.memberIds);
  const me = S[0], them = S[1];
  const ctx = { d, S, me, them };
  const widgets = widgetPrefs().filter(w => w.on);
  main.innerHTML = pageHead('Scoreboard', scopePicker()) +
    (!accepted().length ? `<div class="card" style="margin-bottom:12px"><div class="row"><span style="font-size:30px">🤝</span>
      <div class="grow"><b>Connect with your partner</b><div class="small muted">Search their username to start competing.</div></div>
      <a class="btn primary sm" href="#/people">Connect</a></div></div>` : '') +
    (!d.topicsCount ? `<div class="card" style="margin-bottom:12px"><div class="row"><span style="font-size:30px">🎯</span>
      <div class="grow"><b>Create your first topic</b><div class="small muted">Exercise, a language, research, reading…</div></div>
      <a class="btn primary sm" href="#/new-topic">Create</a></div></div>` : '') +
    `<div class="grid widgets">${widgets.map(w => {
      const def = WIDGETS.find(x => x.id === w.id);
      const html = W[w.id](ctx);
      return html ? `<section class="card ${def.wide ? 'w-wide' : ''}" data-w="${w.id}">${html}</section>` : '';
    }).join('')}</div>
    <div style="text-align:center;margin-top:16px"><a class="btn sm ghost" href="#/settings/widgets">🧩 Customize home</a> <a class="btn sm ghost" href="#/settings/phone-widgets">📱 Phone widgets</a></div>`;
  bindScope(main, () => render(main));

  const series = (key) => S.map(s => ({ name: s.name, cls: s.cls, values: d.activity[s.id].map(x => x[key]) }));
  const labels = d.activity[me.id].map(x => x.date);
  const act = main.querySelector('[data-w=activity] .chart-host');
  if (act) responsive(act, () => barChart(act, { labels, series: series('minutes'), unit: 'min' }));
  const race = main.querySelector('[data-w=race] .chart-host');
  if (race) responsive(race, () => raceChart(race, { labels, series: series('minutes'), unit: 'min' }));
}

const crownFor = (leader, id) => leader === id ? ' <span class="crown" title="Leading">👑</span>' : '';

const W = {
  versus({ d, me, them }) {
    if (!them) {
      const best = Math.max(0, ...d.streaks.map(s => s.perUser[me.id].current));
      return `<div class="row">${avatar(me.user, 'lg')}<div class="grow"><h2>${esc(me.user.displayName)}</h2>
        <div class="muted small">${esc(me.user.bio || 'Solo mode')}</div></div>
        <div style="text-align:center"><div style="font-size:28px;font-weight:800">🔥 ${best}</div><div class="tiny muted">best streak</div></div></div>`;
    }
    const a = d.score[me.id], b = d.score[them.id];
    return `<div class="versus">
      <div class="side ${a.week > b.week ? 'lead' : ''}">${avatar(me.user, 'lg')}<div class="name">${esc(me.user.displayName)}</div><div class="score num">${a.week}</div></div>
      <div><div class="vs">VS</div></div>
      <div class="side ${b.week > a.week ? 'lead' : ''}">${avatar(them.user, 'lg')}<div class="name">${esc(them.user.displayName)}</div><div class="score num">${b.week}</div></div>
    </div>
    <div class="small muted" style="text-align:center;margin-top:8px">Topics led this week · all-time ${a.allTime}–${b.allTime}
      ${a.week === b.week ? '<br>🤝 Dead even — log something to pull ahead!' : ''}</div>`;
  },

  quicklog({ d, me }) {
    if (!d.scoreboard.length) return '';
    const done = (id) => d.streaks.find(s => s.topic.id === id)?.perUser[me.id].today;
    return `<div class="card-head"><h2>⚡ Quick log</h2></div><div class="quicklog">
      ${d.scoreboard.map(s => `<button onclick="location.hash='#/log/${s.topic.id}'" class="${done(s.topic.id) ? 'done' : ''}">
        <span class="e">${esc(s.topic.icon)}</span>${esc(s.topic.name)}${done(s.topic.id) ? ' ✓' : ''}</button>`).join('')}</div>`;
  },

  today({ d, S }) {
    if (!d.streaks.length) return '';
    return `<div class="card-head"><h2>📅 Today</h2></div>
      <table class="data"><tr><th>Topic</th>${S.map(s => `<th class="r">${avatar(s.user, 'sm')}</th>`).join('')}</tr>
      ${d.streaks.map(t => `<tr><td>${esc(t.topic.icon)} ${esc(t.topic.name)}</td>${S.map(s => `<td class="r">${t.perUser[s.id].today ? '✅' : '<span class="faint">—</span>'}</td>`).join('')}</tr>`).join('')}
      </table>`;
  },

  scoreboard({ d, S, them }) {
    if (!d.scoreboard.length) return '';
    return `<div class="card-head"><h2>🏁 Scoreboard</h2><span class="small faint">this week</span></div>
      <div class="list">${d.scoreboard.map(r => {
        const vals = S.map(s => r.week[s.id] || 0), tot = vals.reduce((a, b) => a + b, 0) || 1;
        return `<a href="#/topic/${r.topic.id}" style="color:inherit;display:block">
          <div class="row spread"><b>${esc(r.topic.icon)} ${esc(r.topic.name)}</b><span class="small muted">${esc(r.metric.label)}</span></div>
          <div class="row spread small num" style="margin:4px 0">${S.map(s => `<span><i class="dot ${s.cls}"></i> ${fmtVal(r.week[s.id] || 0, r.metric.unit)}${crownFor(r.leaderWeek, s.id)}</span>`).join('')}</div>
          ${them ? `<div class="bar2">${S.map((s, i) => vals[i] ? `<i class="${s.cls}" style="width:${vals[i] / tot * 100}%"></i>` : '').join('')}</div>` : ''}
        </a>`;
      }).join('')}</div>`;
  },

  activity({ S }) {
    return `<div class="card-head"><h2>📈 Active minutes</h2><span class="small faint">14 days</span></div><div class="chart-host"></div>`;
  },
  race() {
    return `<div class="card-head"><h2>🏎️ Minutes race</h2><span class="small faint">running total, 14 days</span></div><div class="chart-host"></div>`;
  },

  streaks({ d, S }) {
    if (!d.streaks.length) return '';
    return `<div class="card-head"><h2>🔥 Streaks</h2></div><div class="list">
      ${d.streaks.map(t => `<div class="row spread"><span>${esc(t.topic.icon)} ${esc(t.topic.name)}</span>
        <span class="row num">${S.map(s => `<span title="${esc(s.name)} · best ${t.perUser[s.id].longest}">${avatar(s.user, 'sm')} <b>${t.perUser[s.id].current}</b></span>`).join('')}</span></div>`).join('')}</div>`;
  },

  goals({ d, S }) {
    if (!d.goals.length) return `<div class="card-head"><h2>🎯 Goals</h2></div><p class="small muted">No goals yet. Open a topic → ⚙️ to set a target and deadline.</p>`;
    return `<div class="card-head"><h2>🎯 Goals</h2></div><div class="list">${d.goals.map(g => `<a href="#/topic/${g.topic.id}" style="color:inherit;display:block">
      <div class="row spread"><b>${esc(g.topic.icon)} ${esc(g.topic.name)}</b><span class="small muted">${fmtVal(g.target, g.unit)}${g.mode === 'together' ? ' together' : ' each'}${g.daysLeft !== null ? ` · ${g.daysLeft}d left` : ''}</span></div>
      ${g.mode === 'together'
        ? `<div class="progress" style="margin-top:6px"><i style="width:${g.togetherPct}%"></i></div><div class="small muted">${fmtVal(g.together, g.unit)} · ${Math.round(g.togetherPct)}%</div>`
        : S.map(s => { const p = g.perUser.find(x => x.userId === s.id); return `<div class="row small" style="margin-top:6px"><span style="width:60px" class="muted">${esc(s.name)}</span>
          <div class="progress ${s.cls} grow"><i style="width:${p.pct}%"></i></div><span class="num" style="width:44px;text-align:right">${Math.round(p.pct)}%</span></div>`; }).join('')}
    </a>`).join('')}</div>`;
  },

  steps({ d, S }) {
    if (!Object.keys(d.stepsToday).length) return '';
    return `<div class="card-head"><h2>👟 Steps today</h2><a class="small" href="#/settings/health">Sync</a></div>
      <div class="row" style="justify-content:space-around">${S.map(s => {
        const v = d.stepsToday[s.id] || 0;
        return `<div style="text-align:center">${ring(v / 100, `var(--${s.cls})`, fmtNum(v))}<div class="small muted" style="margin-top:4px">${esc(s.name)}</div></div>`;
      }).join('')}</div><div class="tiny faint" style="text-align:center;margin-top:6px">Ring = progress to 10,000</div>`;
  },

  achievements({ d }) {
    return `<div class="card-head"><h2>🏆 Recent achievements</h2><a class="small" href="#/board">Board →</a></div>
      ${d.achievements.length ? `<div class="list">${d.achievements.map(a => `<a href="#/board" class="row" style="color:inherit">
        <span style="font-size:24px">${esc(a.icon)}</span><div class="grow"><b>${esc(a.title)}</b>
        <div class="small muted">${esc(a.user.displayName)} · ${relTime(a.createdAt)}</div></div>
        ${a.reactions.slice(0, 3).map(r => `<span class="small">${esc(r.emoji)}${r.count > 1 ? r.count : ''}</span>`).join('')}
        ${a.comments.length ? `<span class="small faint">💬${a.comments.length}</span>` : ''}</a>`).join('')}</div>`
        : '<p class="small muted">Log progress to start earning badges.</p>'}`;
  },
};
