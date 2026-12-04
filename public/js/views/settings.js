// Profile, appearance, home widgets, phone/watch step sync, security.
import { get, patch, post } from '../api.js';
import { esc, $, $$, avatar, emojiGrid, swatches, bindPickers, toast, errToast, copyText, EMOJIS } from '../ui.js';
import { state, pageHead, refreshMe, applyTheme, accepted } from '../app.js';
import { WIDGETS, widgetPrefs } from './home.js';

const WVIEWS = [
  ['', 'Automatic', 'score on small/medium, dashboard on large'],
  ['score', '⚔️ Score', 'you vs partner this week + a fun fact'],
  ['streaks', '🔥 Streaks', 'every topic\'s streak for both of you, ✓ if done today'],
  ['steps', '👟 Steps', 'steps today with progress to 10k'],
  ['goals', '🎯 Goals', 'goal progress and days left'],
  ['fun', '✨ Fun stats', 'marathons walked, pizza burned, couple streak… (rotates hourly)'],
  ['topics', '🏁 Who leads', 'leader per topic with split bars'],
  ['couple', '💞 Us', 'couple streak, days together, totals, latest badge'],
  ['dashboard', '📋 Dashboard', 'score + streaks + goals (best as large)'],
];
const WSIZES = { s: [170, 170], m: [360, 170], l: [360, 380] };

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

    <section class="card" id="phone-widgets"><div class="card-head"><h2>📱 Home-screen widgets</h2></div>
      <p class="small muted" style="margin-top:0">Put your scores, streaks, steps, goals and fun stats right on your phone's home screen (or lock screen on iPhone).</p>
      <label class="field"><span>Widgets show</span><select id="wconn">
        ${accepted().map(c => `<option value="${c.id}" ${String(p.widgetConnection ?? accepted()[0]?.id) === String(c.id) ? 'selected' : ''}>🤝 ${esc(c.name || 'You & ' + c.partner.displayName)}</option>`).join('')}
        <option value="solo" ${p.widgetConnection === 'solo' || !accepted().length ? 'selected' : ''}>🙋 Just me</option></select></label>
      <label class="field"><span>Preview</span>
        <div class="row wrap" style="margin-bottom:8px">
          <select id="wview" style="width:auto">${WVIEWS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
          <div class="seg" id="wsize">${[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']].map(([v, l]) => `<button type="button" data-v="${v}" class="${v === 'm' ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <iframe id="wprev" title="Widget preview" style="border:0;border-radius:22px;box-shadow:var(--shadow);background:transparent;display:block;max-width:100%"></iframe></label>
      <details open><summary><b>🍎 iPhone (home & lock screen)</b></summary><ol class="steps small">
        <li>Install the free <b>Scriptable</b> app from the App Store.</li>
        <li>Tap <button class="btn sm" id="cpys" type="button">📋 Copy iPhone widget script</button></li>
        <li>In Scriptable tap <b>+</b>, paste, and name the script <b>Scoreboard</b> (tap ▶ once to test).</li>
        <li>Long-press your home screen → <b>Edit</b> → <b>Add Widget</b> → <b>Scriptable</b> → choose a size.</li>
        <li>Long-press the new widget → <b>Edit Widget</b> → Script: <b>Scoreboard</b>, When Interacting: <i>Run Script</i>, Parameter: a view name from the list below (blank = automatic).</li>
        <li>Add as many as you like, each with a different view. Lock-screen widgets work too.</li></ol></details>
      <details style="margin-top:8px"><summary><b>🤖 Android</b></summary><ol class="steps small">
        <li><b>Easiest:</b> install a "website widget" / "web view widget" app from the Play Store, add its widget, and give it your widget link (choose a view below and copy it).</li>
        <li><b>Native look (KWGT):</b> in a KWGT text item use a formula like <code>$wg("${esc(base)}/api/widget/data?token=${esc(me.widgetToken)}", json, ".flat.me_score_week")$</code>.
          Fields include <code>me_score_week</code>, <code>them_score_week</code>, <code>me_steps_today</code>, <code>me_best_streak</code>, <code>couple_streak</code>, <code>leader_week</code>, <code>total_km</code>, <code>fun_fact</code>, <code>latest_achievement</code>.</li>
        <li>Or add the widget link to your home screen from Chrome (⋮ → Add to Home screen) for a one-tap stats card.</li></ol>
        <div class="row" style="margin-top:6px"><button class="btn sm" id="cpyw" type="button">📋 Copy widget link for this view</button><button class="btn sm" id="cpyj" type="button">📋 Copy data URL (KWGT)</button></div></details>
      <details style="margin-top:8px"><summary><b>🧩 Views</b></summary><ul class="small" style="padding-left:18px;margin:6px 0">
        ${WVIEWS.map(([v, l, dsc]) => `<li><code>${v}</code> — ${l}: ${dsc}</li>`).join('')}</ul></details>
      <div class="row" style="margin-top:10px"><button class="btn sm" id="wregen" type="button">🔄 New widget token</button><span class="tiny faint">Read-only. Resetting breaks existing widgets until you re-copy.</span></div>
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

  // Phone widgets
  let wsize = 'm';
  const wlink = () => `${base}/widget.html?token=${encodeURIComponent(me.widgetToken)}${$('#wview', main).value ? '&view=' + $('#wview', main).value : ''}`;
  const drawPrev = () => {
    const [w, h] = WSIZES[wsize];
    const f = $('#wprev', main);
    f.width = w; f.height = h;
    f.src = wlink() + '&theme=' + (document.documentElement.dataset.theme || 'light');
  };
  drawPrev();
  $('#wview', main).onchange = drawPrev;
  $('#wsize', main).onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; wsize = b.dataset.v; $$('#wsize button', main).forEach(x => x.classList.toggle('on', x === b)); drawPrev(); };
  $('#wconn', main).onchange = async (e) => { await savePrefs({ widgetConnection: e.target.value }); toast('Widgets updated'); drawPrev(); };
  // Fetch the script now so the copy happens inside the tap (iOS blocks clipboard writes after an await).
  let scriptText = '';
  fetch(`/api/widget/scriptable.js?token=${encodeURIComponent(me.widgetToken)}`).then(r => r.text()).then(t => { scriptText = t; });
  $('#cpys', main).onclick = () => scriptText ? copyText(scriptText) : toast('Still loading, try again', 'error');
  $('#cpyw', main).onclick = () => copyText(wlink());
  $('#cpyj', main).onclick = () => copyText(`${base}/api/widget/data?token=${me.widgetToken}`);
  $('#wregen', main).onclick = async () => { await post('/me/widget-token'); await refreshMe(); toast('New widget token - re-copy your widgets'); render(main, ['phone-widgets']); };

  if (section) document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
