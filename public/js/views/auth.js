// Sign in / create profile. No email needed: just a username and a PIN.
import { post } from '../api.js';
import { esc, $, emojiGrid, swatches, bindPickers, errToast, EMOJIS, COLORS } from '../ui.js';
import { state, refreshMe, router } from '../app.js';

export function render(main) {
  let mode = 'login';
  const draw = () => {
    const signup = mode === 'signup';
    main.innerHTML = `<div class="auth">
      <div class="logo">🏆</div>
      <h1 style="text-align:center;margin-bottom:4px">Scoreboard</h1>
      <p class="muted" style="text-align:center;margin-top:0">Track it together. Compete a little. Celebrate a lot.</p>
      <div class="card">
        <div class="seg" style="width:100%;margin-bottom:14px">
          <button class="grow ${!signup ? 'on' : ''}" data-mode="login">Sign in</button>
          <button class="grow ${signup ? 'on' : ''}" data-mode="signup">Create profile</button>
        </div>
        <form id="f">
          <label class="field"><span>Username</span><input type="text" name="username" autocomplete="username" autocapitalize="none" required placeholder="e.g. alex"></label>
          ${signup ? `<label class="field"><span>Display name</span><input type="text" name="displayName" placeholder="What your partner sees"></label>` : ''}
          <label class="field"><span>PIN or password ${signup ? '(4+ characters)' : ''}</span><input type="password" name="pin" autocomplete="${signup ? 'new-password' : 'current-password'}" required></label>
          ${signup ? `<label class="field"><span>Pick an avatar</span>${emojiGrid(EMOJIS, EMOJIS[0], 'avatar')}</label>
            <label class="field"><span>Your color</span>${swatches(COLORS[0], 'color')}</label>` : ''}
          <button class="btn primary block" type="submit">${signup ? 'Create my profile' : 'Sign in'}</button>
        </form>
        ${signup && state.meta && !state.meta.allowSignup ? '<p class="small muted">Sign-ups are disabled on this server.</p>' : ''}
      </div>
      <p class="small faint" style="text-align:center">Tip: add this page to your home screen to use it like an app.</p>
    </div>`;
    main.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; draw(); });
    const picks = bindPickers(main, { avatar: EMOJIS[0], color: COLORS[0] });
    $('#f', main).onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      try {
        await post(signup ? '/register' : '/login', { ...fd, ...(signup ? picks : {}) });
        await refreshMe();
        const target = signup ? '#/people' : '#/home';
        if (location.hash === target) router(); else location.hash = target;
      } catch (err) { errToast(err); }
    };
  };
  draw();
}
