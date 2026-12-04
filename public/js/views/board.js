// Achievement board: every badge and brag, with emoji reactions, comments and GIFs.
import { get, post, del } from '../api.js';
import { esc, $, $$, avatar, relTime, sheet, toast, errToast } from '../ui.js';
import { state, pageHead, scopePicker, bindScope, accepted } from '../app.js';

const QUICK = ['🔥', '👏', '❤️', '💪', '😂', '😮', '🎉', '👑'];
let scope = null;

export async function render(main) {
  scope ??= 'all';
  main.innerHTML = pageHead('Board', scopePicker(scope, { all: true })) +
    `<button class="card link row" id="brag" style="width:100%;font:inherit;color:inherit;text-align:left;margin-bottom:12px">
      ${avatar(state.me)}<span class="muted grow">Share a win… (“Ran my first 5k!”)</span><span class="btn primary sm">Post</span></button>
     <div class="grid" id="feed" style="max-width:760px"></div><button class="btn ghost block hidden" id="more">Load more</button>`;
  bindScope(main, (v) => { scope = v; render(main); });
  const feed = $('#feed', main);
  let last = null;
  const load = async () => {
    const { items } = await get(`/feed?connection=${scope}${last ? `&before=${last}` : ''}`);
    if (!items.length && !last) feed.innerHTML = '<div class="card empty"><div class="big">🏆</div>No achievements yet — go log something!</div>';
    feed.insertAdjacentHTML('beforeend', items.map(item).join(''));
    last = items.at(-1)?.id;
    $('#more', main).classList.toggle('hidden', items.length < 30);
  };
  $('#more', main).onclick = load;
  $('#brag', main).onclick = () => brag(() => render(main));

  feed.addEventListener('click', async (e) => {
    const card = e.target.closest('[data-a]'); if (!card) return;
    const id = card.dataset.a;
    const r = e.target.closest('[data-react]');
    try {
      if (r) { await post(`/achievements/${id}/react`, { emoji: r.dataset.react }); return refreshItem(card, id); }
      if (e.target.closest('[data-more-emoji]')) return pickEmoji(async (emoji) => { await post(`/achievements/${id}/react`, { emoji }); refreshItem(card, id); });
      if (e.target.closest('[data-gif]')) return pickGif(async (url) => { await post(`/achievements/${id}/comments`, { gifUrl: url }); refreshItem(card, id); });
      const dc = e.target.closest('[data-delc]');
      if (dc) { await del(`/comments/${dc.dataset.delc}`); return refreshItem(card, id); }
      if (e.target.closest('[data-dela]')) { await del(`/achievements/${id}`); card.remove(); toast('Removed'); }
    } catch (err) { errToast(err); }
  });
  feed.addEventListener('submit', async (e) => {
    e.preventDefault();
    const card = e.target.closest('[data-a]');
    const input = e.target.querySelector('input');
    if (!input.value.trim()) return;
    try { await post(`/achievements/${card.dataset.a}/comments`, { body: input.value }); refreshItem(card, card.dataset.a); } catch (err) { errToast(err); }
  });
  await load();
}

async function refreshItem(card, id) {
  // Re-fetch just around this item.
  const { items } = await get(`/feed?connection=${scope}&before=${Number(id) + 1}`);
  const a = items.find(x => String(x.id) === String(id));
  if (a) card.outerHTML = item(a);
}

function item(a) {
  const mine = a.user.id === state.me.id;
  return `<article class="card" data-a="${a.id}"><div class="feed-item">
    <div class="feed-icon">${esc(a.icon)}</div>
    <div style="min-width:0">
      <div class="row spread"><b>${esc(a.title)}</b>${mine && a.key.startsWith('post-') ? '<button class="btn sm ghost" data-dela>✕</button>' : ''}</div>
      ${a.description ? `<div class="small muted">${esc(a.description)}</div>` : ''}
      <div class="row small faint" style="margin-top:4px">${avatar(a.user, 'sm')} ${esc(a.user.displayName)} · ${relTime(a.createdAt)}${a.topic ? ` · ${esc(a.topic.icon)} ${esc(a.topic.name)}` : ''}</div>
      <div class="reacts">
        ${a.reactions.map(r => `<button class="react ${r.mine ? 'mine' : ''}" data-react="${esc(r.emoji)}">${esc(r.emoji)} ${r.count}</button>`).join('')}
        ${QUICK.filter(q => !a.reactions.some(r => r.emoji === q)).slice(0, 4).map(q => `<button class="react" data-react="${q}" style="opacity:.6">${q}</button>`).join('')}
        <button class="react" data-more-emoji title="More emoji">＋😀</button>
        <button class="react" data-gif title="Reply with a GIF">GIF</button>
      </div>
      ${a.comments.map(c => `<div class="comment">${avatar(c.user, 'sm')}<div class="bubble"><b class="small">${esc(c.user.displayName)}</b>
        ${c.body ? `<div>${esc(c.body)}</div>` : ''}${c.gifUrl ? `<img src="${esc(c.gifUrl)}" alt="GIF" loading="lazy" referrerpolicy="no-referrer">` : ''}
        <div class="tiny faint">${relTime(c.createdAt)} ${c.mine ? `· <a href="javascript:void 0" data-delc="${c.id}">delete</a>` : ''}</div></div></div>`).join('')}
      <form class="row" style="margin-top:8px"><input type="text" placeholder="Add a comment…" maxlength="500" style="padding:8px 10px;font-size:14px"><button class="btn sm">Send</button></form>
    </div></div></article>`;
}

const MORE_EMOJI = ['🔥', '👏', '❤️', '💪', '😂', '😮', '🎉', '👑', '🥇', '🚀', '💯', '🙌', '😍', '🤯', '😤', '🫡', '👀', '🐐', '⭐', '🌟', '🥳', '😎', '🤝', '💀', '😭', '🫶', '✨', '🏆', '⚡', '🍾', '🤩', '🙏'];
function pickEmoji(cb) {
  const s = sheet(`<h2>React</h2><div class="emoji-grid">${MORE_EMOJI.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div>
    <label class="field" style="margin-top:12px"><span>Or type any emoji</span><div class="row"><input type="text" id="ce" maxlength="8"><button class="btn primary" id="ok">Add</button></div></label>`);
  s.el.addEventListener('click', (e) => { const b = e.target.closest('[data-e]'); if (b) { s.close(); cb(b.dataset.e); } });
  $('#ok', s.el).onclick = () => { const v = $('#ce', s.el).value.trim(); if (v) { s.close(); cb(v); } };
}

function pickGif(cb) {
  const searchable = state.meta.gifSearch;
  const s = sheet(`<h2>Reply with a GIF</h2>
    ${searchable ? `<input type="search" id="gq" placeholder="Search GIPHY…" style="margin-bottom:10px"><div class="gif-grid" id="gg"></div><div class="tiny faint" style="margin-top:6px">Powered by GIPHY</div>` : ''}
    <label class="field" style="margin-top:12px"><span>${searchable ? 'Or paste' : 'Paste'} a GIF link (https://…gif)</span>
    <div class="row"><input type="url" id="gu" placeholder="https://media.giphy.com/…/giphy.gif"><button class="btn primary" id="ok">Send</button></div></label>
    ${searchable ? '' : '<p class="tiny faint">Tip: the server admin can enable GIF search by setting GIPHY_API_KEY.</p>'}`);
  $('#ok', s.el).onclick = () => { const v = $('#gu', s.el).value.trim(); if (v) { s.close(); cb(v); } };
  if (!searchable) return;
  const search = async (q) => {
    try {
      const { gifs } = await get(`/gifs?q=${encodeURIComponent(q)}`);
      $('#gg', s.el).innerHTML = gifs.map(g => `<img src="${esc(g.preview)}" data-url="${esc(g.url)}" loading="lazy" referrerpolicy="no-referrer" alt="">`).join('');
    } catch (err) { errToast(err); }
  };
  let t; $('#gq', s.el).oninput = (e) => { clearTimeout(t); t = setTimeout(() => search(e.target.value), 300); };
  $('#gg', s.el).onclick = (e) => { const img = e.target.closest('[data-url]'); if (img) { s.close(); cb(img.dataset.url); } };
  search('');
}

function brag(done) {
  const conns = accepted();
  const s = sheet(`<h2>Share a win</h2><form id="bf">
    <label class="field"><span>Icon</span><div class="emoji-grid" data-pick="icon">${['📣', '🏆', '🥇', '🎉', '💪', '🔥', '🧠', '❤️'].map((e, i) => `<button type="button" class="${i === 0 ? 'on' : ''}" data-v="${e}">${e}</button>`).join('')}</div></label>
    <label class="field"><span>Headline</span><input type="text" name="title" maxlength="80" required placeholder="Ran my first 5k!"></label>
    <label class="field"><span>Details <span class="faint">(optional)</span></span><textarea name="description" maxlength="300"></textarea></label>
    <label class="field"><span>Share with</span><select name="connectionId">${conns.map(c => `<option value="${c.id}" ${String(c.id) === String(state.scope) ? 'selected' : ''}>${esc(c.name || c.partner.displayName)}</option>`).join('')}<option value="">Only me</option></select></label>
    <button class="btn primary block">Post</button></form>`);
  let icon = '📣';
  $('[data-pick]', s.el).onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; icon = b.dataset.v; $$('[data-pick] button', s.el).forEach(x => x.classList.toggle('on', x === b)); };
  $('#bf', s.el).onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    try { await post('/feed', { ...fd, icon, connectionId: fd.connectionId ? Number(fd.connectionId) : null }); s.close(); toast('Posted!'); done(); } catch (err) { errToast(err); }
  };
}
