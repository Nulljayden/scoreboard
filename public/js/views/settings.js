// Profile, appearance, home widgets, phone/watch step sync, security.
import { get, patch, post } from '../api.js';
import { esc, $, $$, avatar, emojiGrid, swatches, bindPickers, toast, errToast, copyText, EMOJIS } from '../ui.js';
import { state, pageHead, refreshMe, applyTheme } from '../app.js';
import { WIDGETS, widgetPrefs } from './home.js';

export async function render(main, [section]) {
  const me = state.me;
  const p = me.prefs;
  const { topics } = await get('/topics');
  const exercise = topics.filter(t => t.template === 'exercise');
  const base = location.origin;
  main.innerHTML = pageHead('Profile & settings') + `<div class="grid cols-2" style="align-items:start">
  <div class="stack">
    <section class="card" id="profile"><div class="card-head"><h2>🙂 Profile</h2></div>
      <div class="row" style="margin-bottom:12px">${avatar(me, 'lg')}<div><b>${esc(me.displayName)}</b><div class="small muted">@${esc(me.username)}</div></div></div>
      <label class="field"><span>Display name</span><input type="text" id="dn" value="${esc(me.displayName)}" maxlength="40"></label>
      <label class="field"><span>Bio / motto</span><input type="text" id="bio" value="${esc(me.bio)}" maxlength="160" placeholder="Running toward 1000 miles"></label>
      <label class="field"><span>Avatar</span>${emojiGrid(EMOJIS.includes(me.avatar) ? EMOJIS : [me.avatar, ...EMOJIS.slice(0, -1)], me.avatar, 'avatar')}
        <input type="text" id="ca" maxlength="8" placeholder="…or type any emoji" style="margin-top:6px"></label>
      <label class="field"><span>Profile color</span>${swatches(me.color, 'color')}</label>
      <button class="btn primary block" id="saveP">Save profile</button></section>

    <section class="card"><div class="card-head"><h2>🎨 Appearance</h2></div>
      <label class="field"><span>Theme</span><div class="seg" id="theme">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button data-v="${v}" class="${(p.theme || 'auto') === v ? 'on' : ''}">${l}</button>`).join('')}</div></label>
      <label class="field"><span>Accent color</span>${swatches(p.accent || '#257de0', 'accent')}</label>
      <p class="tiny faint">Chart colors stay fixed (you = blue, partner = orange) so they're always easy to tell apart.</p></section>

    <section class="card" id="widgets"><div class="card-head"><h2>🧩 Home widgets</h2></div>
      <div id="wl"></div><button class="btn primary block" id="saveW" style="margin-top:10px">Save layout</button></section>
  </div>
  <div class="stack">
    <section class="card" id="health"><div class="card-head"><h2>⌚ Step & workout sync</h2></div>
      <p class="small muted" style="margin-top:0">Web apps can't read Apple Health or Health Connect directly, so your phone sends the numbers here with a tiny automation. Synced data replaces that day's previous sync (no double counting).</p>
      ${exercise.length ? `<label class="field"><span>Send synced data to</span><select id="ht">${exercise.map(t => `<option value="${t.id}" ${Number(p.healthTopicId) === t.id ? 'selected' : ''}>${esc(t.icon)} ${esc(t.name)}</option>`).join('')}</select></label>`
        : '<p class="small"><b>First create an Exercise topic.</b></p>'}
      <label class="field"><span>Your sync URL (keep private)</span><code class="copy" id="hurl">${esc(base)}/api/ingest/health?token=${esc(me.ingestToken)}</code></label>
      <div class="row"><button class="btn sm" id="cpy">📋 Copy URL</button><button class="btn sm" id="regen">🔄 New token</button></div>
      <details style="margin-top:12px"><summary><b>🍎 iPhone / Apple Watch (Shortcuts)</b></summary><ol class="steps small">
        <li>Open <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>Time of Day</b> (e.g. 9:00 PM, daily) → <b>Run Immediately</b>.</li>
        <li>Add action <b>Find Health Samples</b>: Type <i>Steps</i>, Start Date <i>is today</i>. Add <b>Calculate Statistics</b> → <i>Sum</i>.</li>
        <li>(Optional) repeat for <i>Active Energy</i> (calories) and <i>Exercise Minutes</i>.</li>
        <li>Add <b>Get Contents of URL</b>: paste your sync URL, Method <b>POST</b>, Request Body <b>JSON</b>, add field <code>steps</code> = the Statistics result (and <code>calories</code>, <code>minutes</code> if added).</li>
        <li>Run it once to allow Health access. Run it more often (e.g. hourly automations) for fresher numbers.</li></ol></details>
      <details style="margin-top:8px"><summary><b>🤖 Android / Wear OS</b></summary><ol class="steps small">
        <li>Steps live in <b>Health Connect</b> (fed by Google Fit, Samsung Health, Fitbit, Garmin…).</li>
        <li>Use an automation app that can read Health Connect and make HTTP requests — e.g. <b>Tasker</b> (with a Health Connect plugin) or <b>Automate</b> — schedule it daily.</li>
        <li>Make it POST JSON <code>{"steps": 8432, "calories": 410, "minutes": 35}</code> to your sync URL.</li>
        <li>No automation app? Just log steps manually in the Exercise topic — it takes 5 seconds.</li></ol></details>
      <details style="margin-top:8px"><summary><b>🧪 Test it</b></summary>
        <code class="copy small" id="curl">curl -X POST "${esc(base)}/api/ingest/health?token=${esc(me.ingestToken)}" -H "Content-Type: application/json" -d '{"steps": 1234}'</code></details>
    </section>

    <section class="card"><div class="card-head"><h2>📲 Install as an app</h2></div>
      <p class="small" style="margin:0"><b>iPhone:</b> Safari → Share → <i>Add to Home Screen</i>.<br><b>Android:</b> Chrome → ⋮ → <i>Install app</i>.<br><b>Computer:</b> Chrome/Edge → install icon in the address bar.</p></section>

    <section class="card"><div class="card-head"><h2>🔒 Change PIN</h2></div>
      <label class="field"><span>Current PIN</span><input type="password" id="op"></label>
      <label class="field"><span>New PIN</span><input type="password" id="np"></label>
      <button class="btn block" id="savePin">Change PIN</button></section>
    <button class="btn danger block" id="logout">Sign out</button>
  </div></div>`;

  const picks = bindPickers(main, { avatar: me.avatar, color: me.color, accent: p.accent || '#257de0' });
  $('#saveP', main).onclick = async () => {
    try {
      await patch('/me', { displayName: $('#dn', main).value, bio: $('#bio', main).value, avatar: $('#ca', main).value.trim() || picks.avatar, color: picks.color });
      await refreshMe(); toast('Profile saved'); render(main, [section]);
    } catch (err) { errToast(err); }
  };
  const savePrefs = async (prefs) => { await patch('/me', { prefs }); Object.assign(state.me.prefs, prefs); applyTheme(); };
  $('#theme', main).onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; $$('#theme button', main).forEach(x => x.classList.toggle('on', x === b)); savePrefs({ theme: b.dataset.v }); };
  main.querySelector('[data-pick=accent]').addEventListener('pick', (e) => savePrefs({ accent: e.detail }));

  // Widgets: toggle + reorder
  const wl = widgetPrefs();
  const drawW = () => {
    $('#wl', main).innerHTML = wl.map((w, i) => `<div class="widget-row">
      <label class="switch"><input type="checkbox" data-on="${i}" ${w.on ? 'checked' : ''}><span></span></label>
      <span class="grow">${esc(WIDGETS.find(x => x.id === w.id).name)}</span>
      <button class="icon-btn" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
      <button class="icon-btn" data-down="${i}" ${i === wl.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button></div>`).join('');
  };
  drawW();
  $('#wl', main).onclick = (e) => {
    const up = e.target.closest('[data-up]'), down = e.target.closest('[data-down]');
    if (up) { const i = +up.dataset.up; [wl[i - 1], wl[i]] = [wl[i], wl[i - 1]]; drawW(); }
    if (down) { const i = +down.dataset.down; [wl[i + 1], wl[i]] = [wl[i], wl[i + 1]]; drawW(); }
  };
  $('#wl', main).onchange = (e) => { const c = e.target.closest('[data-on]'); if (c) wl[c.dataset.on].on = c.checked; };
  $('#saveW', main).onclick = async () => { await savePrefs({ widgets: wl }); toast('Home layout saved'); };

  $('#ht', main)?.addEventListener('change', (e) => savePrefs({ healthTopicId: Number(e.target.value) }).then(() => toast('Saved')));
  $('#cpy', main).onclick = () => copyText($('#hurl', main).textContent);
  $('#hurl', main).onclick = () => copyText($('#hurl', main).textContent);
  $('#curl', main).onclick = () => copyText($('#curl', main).textContent);
  $('#regen', main).onclick = async () => { await post('/me/ingest-token'); await refreshMe(); toast('New token - update your phone automation'); render(main, ['health']); };
  $('#savePin', main).onclick = async () => {
    try { await patch('/me', { currentPin: $('#op', main).value, newPin: $('#np', main).value }); toast('PIN changed'); $('#op', main).value = $('#np', main).value = ''; } catch (err) { errToast(err); }
  };
  $('#logout', main).onclick = async () => { await post('/logout'); state.me = null; location.hash = '#/'; location.reload(); };

  if (section) document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
