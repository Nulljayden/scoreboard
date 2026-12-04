// Quick-log bottom sheet: pick a topic, fill numbers, done.
import { get, post, localToday } from '../api.js';
import { esc, sheet, $, $$, toast, errToast, celebrate } from '../ui.js';
import { state, reload, scopeLabel } from '../app.js';

let timer = null;

export async function openLog({ topicId } = {}) {
  const { topics } = await get('/topics');
  if (!topics.length) {
    const s = sheet(`<h2>Nothing to log yet</h2><p class="muted">Create your first topic (exercise, a language, research…) and start tracking.</p>
      <a class="btn primary block" href="#/new-topic" data-close>Create a topic</a>`);
    return s;
  }
  // Prefer topics from the active connection first.
  const inScope = (t) => String(t.connectionId ?? 'solo') === String(state.scope);
  topics.sort((a, b) => inScope(b) - inScope(a));
  let topic = topics.find(t => String(t.id) === String(topicId)) || topics[0];
  const s = sheet('<div id="logbody"></div>', { onClose: () => { clearInterval(timer); timer = null; } });
  const body = $('#logbody', s.el);

  const draw = () => {
    const today = localToday();
    const yest = new Date(Date.now() - 864e5).toLocaleDateString('en-CA');
    body.innerHTML = `
      <h2>Log progress</h2>
      <div class="chips" style="margin-bottom:14px;flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px">
        ${topics.map(t => `<button type="button" class="chip ${t.id === topic.id ? 'on' : ''}" data-topic="${t.id}">${esc(t.icon)} ${esc(t.name)}</button>`).join('')}
      </div>
      <div class="small faint" style="margin:-8px 0 12px">${topic.connectionId ? esc(scopeLabelFor(topic)) : 'Personal topic'}</div>
      <form id="lf">
        ${topic.activityTypes ? `<label class="field"><span>Activity</span><div class="chips" data-activity>
          ${topic.activityTypes.map(a => `<button type="button" class="chip" data-v="${a}">${a}</button>`).join('')}</div></label>` : ''}
        <div class="grid" style="grid-template-columns:repeat(2,1fr)">
          ${topic.metrics.map(m => `<label class="field"><span>${esc(m.label)}${m.unit ? ` <span class="faint">(${esc(m.unit)})</span>` : ''}</span>
            <input type="number" inputmode="decimal" step="any" min="0" name="${esc(m.key)}" placeholder="0"></label>`).join('')}
        </div>
        ${topic.metrics.some(m => m.key === 'minutes') ? `<div class="row" style="margin:-4px 0 12px"><button type="button" class="btn sm" id="tmr">⏱️ Start timer</button><span class="small muted" id="tmrv"></span></div>` : ''}
        <label class="field"><span>Date</span>
          <div class="row"><input type="date" name="date" value="${today}" max="${today}" class="grow">
          <button type="button" class="chip" data-date="${today}">Today</button><button type="button" class="chip" data-date="${yest}">Yesterday</button></div></label>
        <label class="field"><span>Note <span class="faint">(optional)</span></span><input type="text" name="note" maxlength="500" placeholder="How did it go?"></label>
        <button class="btn primary block" type="submit">${topic.template === 'habit' ? '✅ Mark done' : 'Save'}</button>
        ${topic.roadmap ? `<a class="btn block ghost" href="#/topic/${topic.id}/learn" data-close style="margin-top:6px">🃏 Or study flashcards (auto-logs time & words)</a>` : ''}
      </form>`;
    $$('[data-topic]', body).forEach(b => b.onclick = () => { topic = topics.find(t => t.id === Number(b.dataset.topic)); clearInterval(timer); timer = null; draw(); });
    $$('[data-date]', body).forEach(b => b.onclick = () => { $('[name=date]', body).value = b.dataset.date; });
    let activity = '';
    $('[data-activity]', body)?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      activity = activity === b.dataset.v ? '' : b.dataset.v;
      $$('[data-activity] .chip', body).forEach(x => x.classList.toggle('on', x.dataset.v === activity));
    });
    const tb = $('#tmr', body);
    if (tb) tb.onclick = () => {
      if (timer) { clearInterval(timer); timer = null; tb.textContent = '⏱️ Start timer'; return; }
      const start = Date.now(); tb.textContent = '⏹ Stop timer';
      timer = setInterval(() => {
        const sec = Math.floor((Date.now() - start) / 1000);
        $('#tmrv', body).textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        $('[name=minutes]', body).value = Math.max(1, Math.round(sec / 60));
      }, 1000);
    };
    $('#lf', body).onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      const metrics = {};
      for (const m of topic.metrics) if (fd[m.key] !== '') metrics[m.key] = Number(fd[m.key]);
      const note = [activity, fd.note].filter(Boolean).join(' · ');
      try {
        const r = await post(`/topics/${topic.id}/entries`, { metrics, date: fd.date, note });
        s.close();
        toast(`${topic.icon} Logged!`);
        celebrate(r.newAchievements);
        reload();
      } catch (err) { errToast(err); }
    };
  };
  draw();
  return s;
}

function scopeLabelFor(t) { return 'Shared · ' + scopeLabel(t.connectionId); }
