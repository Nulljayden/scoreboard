// Topic list and the "new topic" wizard (templates, goal, timeline).
import { get, post, localToday } from '../api.js';
import { esc, $, $$, emojiGrid, bindPickers, errToast, TOPIC_ICONS, toast } from '../ui.js';
import { state, pageHead, accepted, scopeLabel } from '../app.js';

export async function render(main) {
  const { topics } = await get('/topics?archived=1');
  const groups = {};
  for (const t of topics) (groups[t.connectionId ?? 'solo'] ||= []).push(t);
  const order = [String(state.scope), ...Object.keys(groups).filter(k => k !== String(state.scope))];
  main.innerHTML = pageHead('Topics', `<a href="#/new-topic" class="btn primary sm">+ New</a>`) +
    (!topics.length ? `<div class="card empty"><div class="big">🎯</div><p>No topics yet.</p><a class="btn primary" href="#/new-topic">Create your first topic</a></div>` : '') +
    order.filter(k => groups[k]).map(k => {
      const active = groups[k].filter(t => !t.archived), archived = groups[k].filter(t => t.archived);
      return `<h3 class="muted" style="margin:18px 4px 8px">${esc(scopeLabel(k))}</h3>
      <div class="grid cols-3">${active.map(tile).join('')}</div>
      ${archived.length ? `<details style="margin-top:8px"><summary class="small muted">Archived (${archived.length})</summary><div class="grid cols-3" style="margin-top:8px">${archived.map(tile).join('')}</div></details>` : ''}`;
    }).join('');
}

function tile(t) {
  return `<a class="card link topic-tile" href="#/topic/${t.id}" style="color:inherit">
    <div class="topic-icon">${esc(t.icon)}</div>
    <div class="grow"><b>${esc(t.name)}</b><div class="small muted">${esc(state.meta.templates[t.template]?.name || t.template)}
    ${t.goal ? ` · 🎯 ${esc(t.goal.target)} ${esc(t.metrics.find(m => m.key === t.goal.metric)?.unit || '')}` : ''}
    ${t.deadline ? ` · ⏳ ${esc(t.deadline)}` : ''}</div></div><span class="faint">›</span></a>`;
}

export async function renderNew(main) {
  const T = state.meta.templates;
  let tplKey = null;
  const pickTemplate = () => {
    main.innerHTML = pageHead('New topic') + `<p class="muted" style="margin-top:-6px">Start from a template — you can tweak the goal and timeline next.</p>
      <div class="grid cols-3">${Object.entries(T).map(([k, t]) => `<button class="card link topic-tile" data-t="${k}" style="text-align:left;font:inherit;color:inherit">
        <div class="topic-icon">${t.icon}</div><div class="grow"><b>${esc(t.name)}</b><div class="small muted">${esc(t.description)}</div></div></button>`).join('')}</div>`;
    $$('[data-t]', main).forEach(b => b.onclick = () => { tplKey = b.dataset.t; form(); });
  };

  const form = () => {
    const t = T[tplKey];
    const conns = accepted();
    const metricOpts = (list) => list.map(m => `<option value="${esc(m.key)}">${esc(m.label)}${m.unit ? ` (${esc(m.unit)})` : ''}</option>`).join('');
    main.innerHTML = pageHead(`${t.icon} ${esc(t.name)}`, `<button class="btn sm ghost" id="back">← Templates</button>`) + `
      <form id="tf" class="card" style="max-width:720px">
        <label class="field"><span>Name</span><input type="text" name="name" required maxlength="60" value="${tplKey === 'custom' ? '' : esc(t.name)}" placeholder="e.g. Morning runs"></label>
        <label class="field"><span>Shared with</span><select name="connectionId">
          ${conns.map(c => `<option value="${c.id}" ${String(c.id) === String(state.scope) ? 'selected' : ''}>🤝 ${esc(c.name || 'You & ' + c.partner.displayName)}</option>`).join('')}
          <option value="" ${state.scope === 'solo' ? 'selected' : ''}>🙋 Just me (private)</option></select></label>
        ${tplKey === 'language' ? `
          <label class="field"><span>Which language?</span><select name="language" required>
            ${state.meta.languages.map(l => `<option value="${l.code}">${l.flag} ${esc(l.name)}${l.downloaded ? ' ✓' : ''}</option>`).join('')}</select>
            <div class="tiny faint" style="margin-top:4px">The learning plan (5,000 most-used words + a staged roadmap) downloads to your server once.</div></label>
          <label class="field"><span>New words per day</span><input type="number" name="newPerDay" min="1" max="100" value="10"></label>` : ''}
        ${tplKey === 'custom' ? `<label class="field"><span>Metrics (up to 4)</span><div id="mlist"></div>
          <button type="button" class="btn sm" id="addm">+ Add metric</button></label>` : ''}
        <label class="field"><span>Icon</span>${emojiGrid([...new Set([t.icon, ...TOPIC_ICONS])].slice(0, 16), t.icon, 'icon')}</label>
        <h3 style="margin:18px 0 10px">🎯 Goal & timeline <span class="faint small">(optional)</span></h3>
        <div class="grid cols-2">
          <label class="field"><span>Goal metric</span><select name="goalMetric"><option value="">No goal</option>${metricOpts(t.metrics)}</select></label>
          <label class="field"><span>Target</span><input type="number" name="goalTarget" min="0" step="any" placeholder="e.g. 1000"></label>
          <label class="field"><span>Goal type</span><select name="goalMode"><option value="each">Each of us reaches it (race!)</option><option value="together">Combined team total</option></select></label>
          <div></div>
          <label class="field"><span>Start date</span><input type="date" name="startDate" value="${localToday()}"></label>
          <label class="field"><span>Deadline</span><input type="date" name="deadline"></label>
        </div>
        <button class="btn primary block" type="submit">Create topic</button>
      </form>`;
    $('#back', main).onclick = pickTemplate;
    const picks = bindPickers(main, { icon: t.icon });
    const customMetrics = [{ label: '', unit: '' }];
    const drawMetrics = () => {
      const el = $('#mlist', main); if (!el) return;
      el.innerHTML = customMetrics.map((m, i) => `<div class="row" style="margin-bottom:6px">
        <input type="text" placeholder="Name (e.g. Pushups)" value="${esc(m.label)}" data-i="${i}" data-f="label" class="grow">
        <input type="text" placeholder="Unit" value="${esc(m.unit)}" data-i="${i}" data-f="unit" style="width:90px">
        ${customMetrics.length > 1 ? `<button type="button" class="icon-btn" data-rm="${i}">✕</button>` : ''}</div>`).join('');
      $$('input', el).forEach(inp => inp.oninput = () => {
        customMetrics[inp.dataset.i][inp.dataset.f] = inp.value;
        const sel = $('[name=goalMetric]', main);
        sel.innerHTML = '<option value="">No goal</option>' + customMetrics.filter(m => m.label).map(m => `<option value="${esc(m.label)}">${esc(m.label)}</option>`).join('');
      });
      $$('[data-rm]', el).forEach(b => b.onclick = () => { customMetrics.splice(b.dataset.rm, 1); drawMetrics(); });
    };
    drawMetrics();
    $('#addm', main)?.addEventListener('click', () => { if (customMetrics.length < 4) { customMetrics.push({ label: '', unit: '' }); drawMetrics(); } });

    $('#tf', main).onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      const body = {
        template: tplKey, name: fd.name, icon: picks.icon, connectionId: fd.connectionId ? Number(fd.connectionId) : null,
        startDate: fd.startDate, deadline: fd.deadline || null,
        settings: tplKey === 'language' ? { language: fd.language, newPerDay: Number(fd.newPerDay) || 10 } : {},
      };
      if (tplKey === 'custom') body.metrics = customMetrics.filter(m => m.label.trim());
      if (fd.goalMetric && Number(fd.goalTarget) > 0) {
        // custom metric keys are derived from labels on the server, mirror that here
        const key = tplKey === 'custom' ? fd.goalMetric.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) : fd.goalMetric;
        body.goal = { metric: key, target: Number(fd.goalTarget), mode: fd.goalMode };
      }
      const btn = e.submitter; btn.disabled = true;
      try {
        if (tplKey === 'language') {
          const lang = state.meta.languages.find(l => l.code === fd.language);
          if (!lang.downloaded) {
            btn.textContent = `Downloading ${lang.name} plan…`;
            await post(`/languages/${lang.code}/download`);
            lang.downloaded = true;
          }
        }
        const r = await post('/topics', body);
        toast(`${r.topic.icon} ${r.topic.name} created`);
        location.hash = `#/topic/${r.topic.id}${tplKey === 'language' ? '/learn' : ''}`;
      } catch (err) { errToast(err); btn.disabled = false; btn.textContent = 'Create topic'; }
    };
  };
  pickTemplate();
}
