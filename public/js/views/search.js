// Advanced search across every entry (built for desktop, works on phone) + CSV export.
import { get } from '../api.js';
import { esc, $, $$, avatar, fmtVal, fmtDate } from '../ui.js';
import { state, pageHead, accepted } from '../app.js';

const f = { q: '', connection: '', topic: '', user: '', from: '', to: '', source: '', sort: 'date', dir: 'desc', offset: 0 };
const PAGE = 100;

export async function render(main) {
  const { topics } = await get('/topics?archived=1');
  const people = [state.me, ...accepted().map(c => c.partner)];
  main.innerHTML = pageHead('Search & export') + `
    <section class="card" style="margin-bottom:12px"><form id="sf" class="grid" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr));align-items:end">
      <label class="field" style="margin:0"><span>Text in notes / topic</span><input type="search" name="q" value="${esc(f.q)}" placeholder="e.g. run, chapter 3"></label>
      <label class="field" style="margin:0"><span>Connection</span><select name="connection"><option value="">All</option>
        ${accepted().map(c => `<option value="${c.id}" ${String(f.connection) === String(c.id) ? 'selected' : ''}>${esc(c.name || c.partner.displayName)}</option>`).join('')}
        <option value="solo" ${f.connection === 'solo' ? 'selected' : ''}>Just me</option></select></label>
      <label class="field" style="margin:0"><span>Topic</span><select name="topic"><option value="">All topics</option>
        ${topics.map(t => `<option value="${t.id}" ${String(f.topic) === String(t.id) ? 'selected' : ''}>${esc(t.icon)} ${esc(t.name)}</option>`).join('')}</select></label>
      <label class="field" style="margin:0"><span>Person</span><select name="user"><option value="">Anyone</option>
        ${people.map(p => `<option value="${p.id}" ${String(f.user) === String(p.id) ? 'selected' : ''}>${esc(p.displayName)}</option>`).join('')}</select></label>
      <label class="field" style="margin:0"><span>From</span><input type="date" name="from" value="${f.from}"></label>
      <label class="field" style="margin:0"><span>To</span><input type="date" name="to" value="${f.to}"></label>
      <label class="field" style="margin:0"><span>Source</span><select name="source"><option value="">Any</option>
        ${[['manual', 'Manual'], ['health', 'Phone/watch sync'], ['study', 'Flashcards']].map(([v, l]) => `<option value="${v}" ${f.source === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="row"><button class="btn primary grow">Search</button><a class="btn" id="csv" title="Download CSV">⬇️ CSV</a></div>
    </form></section>
    <section class="card"><div class="row spread" style="margin-bottom:6px"><span class="small muted" id="cnt"></span><div class="row" id="pager"></div></div>
    <div class="scroll-x" id="res"></div></section>`;
  const qs = () => new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '' && v !== null)).toString();
  const run = async () => {
    const r = await get(`/search?${qs()}&limit=${PAGE}`);
    $('#csv', main).href = `/api/export.csv?${qs()}`;
    $('#cnt', main).textContent = `${r.total} entries${r.total > PAGE ? ` · showing ${f.offset + 1}–${Math.min(r.total, f.offset + PAGE)}` : ''}`;
    $('#pager', main).innerHTML = r.total > PAGE ? `<button class="btn sm" data-p="-1" ${f.offset ? '' : 'disabled'}>‹ Prev</button><button class="btn sm" data-p="1" ${f.offset + PAGE < r.total ? '' : 'disabled'}>Next ›</button>` : '';
    const th = (k, l) => `<th class="sortable" data-sort="${k}">${l}${f.sort === k ? (f.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`;
    $('#res', main).innerHTML = r.entries.length ? `<table class="data"><tr>${th('date', 'Date')}${th('user', 'Who')}${th('topic', 'Topic')}<th>Values</th><th>Note</th></tr>
      ${r.entries.map(e => `<tr><td class="num" style="white-space:nowrap">${fmtDate(e.date, { year: '2-digit', month: 'short', day: 'numeric' })}</td>
        <td style="white-space:nowrap">${avatar(r.users[e.userId], 'sm')} <span class="desktop-only">${esc(r.users[e.userId]?.displayName)}</span></td>
        <td><a href="#/topic/${e.topic.id}">${esc(e.topic.icon)} ${esc(e.topic.name)}</a></td>
        <td>${e.topic.metrics.filter(m => e.metrics[m.key]).map(m => `${fmtVal(e.metrics[m.key], m.unit)}`).join(' · ') || '✓'}</td>
        <td class="small muted">${esc(e.note)}${e.source !== 'manual' ? ` <span class="badge">${e.source}</span>` : ''}</td></tr>`).join('')}</table>`
      : '<div class="empty">No matching entries.</div>';
  };
  $('#sf', main).onsubmit = (e) => { e.preventDefault(); Object.assign(f, Object.fromEntries(new FormData(e.target)), { offset: 0 }); run(); };
  main.addEventListener('click', (e) => {
    const s = e.target.closest('[data-sort]');
    if (s) { f.dir = f.sort === s.dataset.sort && f.dir === 'desc' ? 'asc' : 'desc'; f.sort = s.dataset.sort; run(); }
    const p = e.target.closest('[data-p]');
    if (p) { f.offset = Math.max(0, f.offset + Number(p.dataset.p) * PAGE); run(); }
  });
  $$('select', main).forEach(s => s.onchange = () => $('#sf', main).requestSubmit());
  await run();
}
