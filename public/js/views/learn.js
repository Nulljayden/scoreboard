// Language learning: roadmap, spaced-repetition flashcards and the word list.
import { get, post, patch } from '../api.js';
import { esc, $, $$, avatar, fmtNum, toast, errToast, celebrate } from '../ui.js';
import { state, seriesUsers } from '../app.js';

export async function render(el, { topic }) {
  const info = await get(`/topics/${topic.id}/language`);
  const lang = info.language;
  if (!lang.downloaded) {
    el.innerHTML = `<div class="card empty"><div class="big">${lang.flag}</div><p>The ${esc(lang.name)} learning plan isn't on the server yet.</p>
      <button class="btn primary" id="dl">⬇️ Download learning plan</button></div>`;
    $('#dl', el).onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = 'Downloading…';
      try { await post(`/languages/${lang.code}/download`); render(el, { topic }); } catch (err) { errToast(err); e.target.disabled = false; }
    };
    return;
  }
  const S = seriesUsers(info.users, Object.keys(info.counts).map(Number));
  const mine = info.counts[state.me.id];
  const sub = location.hash.split('/')[4] || 'study';
  el.innerHTML = `
    <section class="card" style="margin-bottom:12px"><div class="row wrap spread">
      <div class="row"><span style="font-size:34px">${lang.flag}</span><div><b>${esc(lang.name)}</b>
        <div class="tiny faint">${fmtNum(info.planSize)} ${lang.sign ? 'signs' : 'words'} in plan · ${esc(lang.source || '')}</div></div></div>
      <div class="row">${S.map(s => `<div style="text-align:center;min-width:70px">${avatar(s.user, 'sm')}<div style="font-weight:800;font-size:20px">${info.counts[s.id].learned}</div><div class="tiny muted">learned</div></div>`).join('')}</div>
    </div></section>
    <nav class="seg" style="margin-bottom:12px">${[['study', '🃏 Flashcards'], ['roadmap', '🗺️ Roadmap'], ['words', '📖 Words']].map(([k, l]) =>
      `<button data-sub="${k}" class="${k === sub ? 'on' : ''}">${l}</button>`).join('')}</nav>
    <div id="sub"></div>`;
  $$('[data-sub]', el).forEach(b => b.onclick = () => { history.replaceState(null, '', `#/topic/${topic.id}/learn/${b.dataset.sub}`); render(el, { topic }); });
  const box = $('#sub', el);
  if (sub === 'roadmap') return roadmap(box, topic, info, S);
  if (sub === 'words') return words(box, topic, lang);
  return study(box, topic, info, mine, () => render(el, { topic }));
}

function study(box, topic, info, mine, refresh) {
  box.innerHTML = `<section class="card">
    <div class="stat-tiles" style="margin-bottom:14px">
      <div class="tile"><div class="v">${mine.due}</div><div class="l">reviews due</div></div>
      <div class="tile"><div class="v">${Math.max(0, info.newPerDay - mine.newToday)}</div><div class="l">new today (of ${info.newPerDay})</div></div>
      <div class="tile"><div class="v">${mine.learned}</div><div class="l">learned</div></div>
      <div class="tile"><div class="v">${mine.mastered}</div><div class="l">mastered (3+ wks)</div></div>
    </div>
    <button class="btn primary block" id="go">▶ Start today's session</button>
    <p class="tiny faint" style="margin-bottom:0">Words come in order of how often natives use them. Grade yourself honestly — spaced repetition brings each word back right before you'd forget it. Time spent and words learned are logged automatically when you finish.</p>
  </section>`;
  $('#go', box).onclick = async () => {
    const { due, fresh } = await get(`/topics/${topic.id}/study`);
    const queue = [...due, ...fresh];
    if (!queue.length) return toast("🎉 All done for today! Come back tomorrow.");
    session(box, topic, queue, refresh);
  };
}

function session(box, topic, queue, refresh) {
  const start = Date.now();
  let learned = 0, reviewed = 0, revealed = false, finished = false;
  const finish = async () => {
    if (finished) return; finished = true;
    const minutes = Math.max(1, Math.round((Date.now() - start) / 60000));
    try {
      const r = await post(`/topics/${topic.id}/study/finish`, { minutes, learned, reviewed });
      toast(`Session saved: ${minutes} min · ${learned} learned`);
      celebrate(r.newAchievements);
    } catch (err) { errToast(err); }
    refresh();
  };
  const draw = () => {
    const c = queue[0];
    if (!c) return finish();
    box.innerHTML = `<section class="card">
      <div class="row spread small muted"><span>${queue.length} left · ${reviewed} reviewed · ${learned} learned</span><button class="btn sm" id="stop">Finish</button></div>
      <div class="flash">
        ${c.isNew ? '<span class="badge accent">NEW</span>' : '<span class="badge">review</span>'} <span class="tiny faint">#${c.rank} most common</span>
        <div class="word">${esc(c.word)}</div>
        ${revealed ? `<div class="row wrap" style="justify-content:center;margin-bottom:10px">${c.links.map(l => `<a class="btn sm" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</div>
          <input type="text" id="meaning" placeholder="Your note / meaning (saved for next time)" value="${esc(c.meaning || '')}" style="text-align:center">`
          : `<div class="muted">${c.meaning ? 'Recall the meaning, then reveal.' : 'Do you know it? Reveal to look it up.'}</div>`}
      </div>
      ${revealed ? `${c.meaning ? `<p style="text-align:center;font-size:18px;margin-top:0"><b>${esc(c.meaning)}</b></p>` : ''}
        <div class="grades">
        <button class="btn danger" data-g="again">Again<small>forgot</small></button>
        <button class="btn" data-g="hard">Hard<small>struggled</small></button>
        <button class="btn primary" data-g="good">Good<small>got it</small></button>
        <button class="btn" data-g="easy">Easy<small>instant</small></button></div>`
        : `<button class="btn primary block" id="rev">Reveal</button>${c.isNew ? '<button class="btn ghost block" id="known" style="margin-top:6px">I already know this one</button>' : ''}`}
    </section>`;
    $('#stop', box).onclick = finish;
    $('#rev', box)?.addEventListener('click', () => { revealed = true; draw(); });
    $('#known', box)?.addEventListener('click', async () => {
      await patch(`/topics/${topic.id}/words`, { word: c.word, known: true });
      learned++; reviewed++; queue.shift(); revealed = false; draw();
    });
    $$('[data-g]', box).forEach(b => b.onclick = async () => {
      const meaning = $('#meaning', box)?.value.trim();
      try {
        if (meaning !== undefined && meaning !== (c.meaning || '')) await patch(`/topics/${topic.id}/words`, { word: c.word, meaning });
        const r = await post(`/topics/${topic.id}/study/grade`, { word: c.word, grade: b.dataset.g });
        reviewed++;
        if (r.learnedNow) learned++;
        queue.shift();
        if (r.again) queue.push({ ...c, meaning, isNew: false }); // see it again this session
        revealed = false; draw();
      } catch (err) { errToast(err); }
    });
  };
  window.addEventListener('hashchange', finish, { once: true });
  draw();
}

function roadmap(box, topic, info, S) {
  const { stages, progress } = info.roadmap;
  const me = progress[state.me.id];
  box.innerHTML = `<section class="card"><p class="small muted" style="margin-top:0">Each stage = a vocabulary block + real-world skills. A stage completes when every task is ticked <b>and</b> 80% of its words are learned in flashcards.</p>
    ${stages.map((s, i) => {
      const p = me.stages[i];
      const cls = p.complete ? 'done' : me.current === s.key ? 'current' : '';
      return `<div class="stage ${cls}" style="padding-bottom:18px">
        <div class="row spread"><div><b>${esc(s.title)}</b> <span class="badge ${cls === 'current' ? 'accent' : cls === 'done' ? 'good' : ''}">${esc(s.level)}</span></div>
          ${p.complete ? '<span>✅</span>' : ''}</div>
        <div class="small muted" style="margin:4px 0">${S.map(u => { const up = progress[u.id].stages[i];
          return `<span style="margin-right:12px"><i class="dot ${u.cls}"></i> ${esc(u.name)}: ${up.wordsLearned}/${up.wordsTotal} words · ${up.tasksDone.length}/${s.tasks.length} tasks</span>`; }).join('')}</div>
        <div class="progress" style="margin:6px 0 8px"><i style="width:${p.wordsTotal ? p.wordsLearned / p.wordsTotal * 100 : 0}%"></i></div>
        ${s.tasks.map(t => `<label class="task"><input type="checkbox" data-task="${esc(t.key)}" ${p.tasksDone.includes(t.key) ? 'checked' : ''}>
          <span class="grow">${esc(t.text)} ${t.link ? `<a href="${esc(t.link)}" target="_blank" rel="noopener" class="small">resources ↗</a>` : ''}
          ${S.length > 1 && progress[S[1].id].stages[i].tasksDone.includes(t.key) ? `<span class="tiny" title="${esc(S[1].name)} did this">${avatar(S[1].user, 'sm')}</span>` : ''}</span></label>`).join('')}
      </div>`;
    }).join('')}</section>`;
  box.addEventListener('change', async (e) => {
    const cb = e.target.closest('[data-task]'); if (!cb) return;
    try { await post(`/topics/${topic.id}/roadmap/${cb.dataset.task}`, { done: cb.checked }); if (cb.checked) toast('✅ Nice!'); }
    catch (err) { errToast(err); cb.checked = !cb.checked; }
  });
}

function words(box, topic, lang) {
  let filter = 'all', q = '', offset = 0;
  box.innerHTML = `<section class="card">
    <div class="row wrap" style="margin-bottom:10px"><input type="search" id="wq" placeholder="Search words or your notes" class="grow" style="min-width:160px">
    <div class="seg" id="wf">${['all', 'new', 'learning', 'learned'].map(f => `<button data-v="${f}" class="${f === filter ? 'on' : ''}">${f}</button>`).join('')}</div></div>
    <div class="small faint" id="wt"></div><div class="list" id="wl"></div><button class="btn ghost block hidden" id="wm">Load more</button></section>`;
  const load = async (reset) => {
    if (reset) { offset = 0; $('#wl', box).innerHTML = ''; }
    const r = await get(`/topics/${topic.id}/words?filter=${filter}&q=${encodeURIComponent(q)}&offset=${offset}`);
    offset += r.words.length;
    $('#wt', box).textContent = `${fmtNum(r.total)} ${lang.sign ? 'signs' : 'words'}`;
    const badge = { new: '', learning: 'accent', learned: 'good', mastered: 'good' };
    $('#wl', box).insertAdjacentHTML('beforeend', r.words.map(w => `<div class="row">
      <span class="faint tiny num" style="width:38px">#${w.rank}</span>
      <div class="grow"><b>${esc(w.word)}</b> <span class="badge ${badge[w.status]}">${w.status}</span>
        ${w.meaning ? `<div class="small muted">${esc(w.meaning)}</div>` : ''}</div>
      <a class="btn sm" href="${esc(w.links[0].url)}" target="_blank" rel="noopener">${esc(w.links[0].label)} ↗</a></div>`).join(''));
    $('#wm', box).classList.toggle('hidden', offset >= r.total);
  };
  let t;
  $('#wq', box).oninput = (e) => { clearTimeout(t); t = setTimeout(() => { q = e.target.value; load(true); }, 250); };
  $('#wf', box).onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; filter = b.dataset.v; $$('#wf button', box).forEach(x => x.classList.toggle('on', x === b)); load(true); };
  $('#wm', box).onclick = () => load(false);
  load(true);
}
