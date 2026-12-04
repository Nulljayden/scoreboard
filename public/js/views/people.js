// Connections: find people by username, send/accept requests, name your connection.
import { get, post, patch, del } from '../api.js';
import { esc, $, avatar, toast, errToast, confirmSheet, sheet } from '../ui.js';
import { state, pageHead, refreshMe, setScope } from '../app.js';

export async function render(main) {
  await refreshMe();
  const incoming = state.connections.filter(c => c.incoming);
  const outgoing = state.connections.filter(c => c.status === 'pending' && !c.incoming);
  const active = state.connections.filter(c => c.status === 'accepted');
  main.innerHTML = pageHead('Connections') + `<div class="grid cols-2" style="align-items:start">
    <section class="card"><div class="card-head"><h2>🔎 Find someone</h2></div>
      <input type="search" id="q" placeholder="Search by username or name" autocapitalize="none">
      <div class="list" id="results" style="margin-top:8px"></div>
      <p class="tiny faint">Your username is <b>@${esc(state.me.username)}</b> — share it so they can find you.</p></section>
    <div class="stack">
    ${incoming.length ? `<section class="card"><div class="card-head"><h2>📬 Requests for you</h2></div><div class="list">${incoming.map(c => `<div class="row">${avatar(c.partner)}
      <div class="grow"><b>${esc(c.partner.displayName)}</b><div class="small muted">@${esc(c.partner.username)}</div></div>
      <button class="btn primary sm" data-accept="${c.id}">Accept</button><button class="btn sm" data-remove="${c.id}">Decline</button></div>`).join('')}</div></section>` : ''}
    <section class="card"><div class="card-head"><h2>🤝 Your connections</h2></div>
      ${active.length ? `<div class="list">${active.map(c => `<div class="row">${avatar(c.partner)}
        <div class="grow"><b>${esc(c.name || c.partner.displayName)}</b><div class="small muted">@${esc(c.partner.username)}${c.partner.bio ? ' · ' + esc(c.partner.bio) : ''}</div></div>
        <button class="btn sm" data-open="${c.id}">Open</button><button class="icon-btn" data-menu="${c.id}">⋯</button></div>`).join('')}</div>`
        : '<p class="small muted">No connections yet. Search for your partner on the left.</p>'}</section>
    ${outgoing.length ? `<section class="card"><div class="card-head"><h2>⏳ Waiting for them</h2></div><div class="list">${outgoing.map(c => `<div class="row">${avatar(c.partner)}
      <div class="grow"><b>${esc(c.partner.displayName)}</b><div class="small muted">@${esc(c.partner.username)}</div></div>
      <button class="btn sm" data-remove="${c.id}">Cancel</button></div>`).join('')}</div></section>` : ''}
    </div></div>`;

  let t;
  $('#q', main).oninput = (e) => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const { users } = await get(`/users/search?q=${encodeURIComponent(e.target.value)}`);
      $('#results', main).innerHTML = users.map(u => `<div class="row">${avatar(u)}<div class="grow"><b>${esc(u.displayName)}</b><div class="small muted">@${esc(u.username)}</div></div>
        ${u.connection ? `<span class="badge">${u.connection.status === 'accepted' ? 'connected' : 'pending'}</span>` : `<button class="btn primary sm" data-add="${esc(u.username)}">Connect</button>`}</div>`).join('')
        || (e.target.value.length >= 2 ? '<p class="small muted">No one found.</p>' : '');
    }, 250);
  };
  main.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.add) { const r = await post('/connections', { username: b.dataset.add }); toast(r.status === 'accepted' ? 'Connected! 🎉' : 'Request sent'); render(main); }
      if (b.dataset.accept) { await post(`/connections/${b.dataset.accept}/accept`); toast('Connected! 🎉'); setScope(b.dataset.accept); render(main); }
      if (b.dataset.remove) { await del(`/connections/${b.dataset.remove}`); render(main); }
      if (b.dataset.open) { setScope(b.dataset.open); location.hash = '#/home'; }
      if (b.dataset.menu) menu(state.connections.find(c => String(c.id) === b.dataset.menu), () => render(main));
    } catch (err) { errToast(err); }
  };
}

function menu(c, done) {
  const s = sheet(`<h2>${esc(c.partner.displayName)}</h2>
    <label class="field"><span>Connection name (optional)</span><input type="text" id="cn" maxlength="40" value="${esc(c.name)}" placeholder="e.g. Team Us 💕"></label>
    <button class="btn primary block" id="save">Save</button>
    <button class="btn danger block" id="rm" style="margin-top:8px">Remove connection</button>`);
  $('#save', s.el).onclick = async () => { await patch(`/connections/${c.id}`, { name: $('#cn', s.el).value }); s.close(); toast('Saved'); done(); };
  $('#rm', s.el).onclick = async () => {
    s.close();
    if (!await confirmSheet('Remove connection?', 'Shared topics, their history and achievements will be deleted for both of you.', 'Remove')) return;
    await del(`/connections/${c.id}`); toast('Removed'); done();
  };
}
