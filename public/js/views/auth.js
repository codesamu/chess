import { api } from '../api.js';
import { h } from '../ui.js';

export default function authView({ hasPassword, onDone }) {
  const input = h('input', {
    class: 'input',
    type: 'password',
    autocomplete: hasPassword ? 'current-password' : 'new-password',
    placeholder: hasPassword ? 'Passphrase' : 'New passphrase (6+ characters)',
    autofocus: true,
    required: true
  });
  const err = h('div', { class: 'auth-err', role: 'alert' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, hasPassword ? 'Unlock' : 'Create passphrase');
  const form = h('form', { class: 'stack-s' },
    h('div', { class: 'field' }, h('label', {}, 'Passphrase'), input),
    err,
    btn
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    btn.disabled = true;
    try {
      if (hasPassword) await api.post('/api/auth/login', { password: input.value });
      else await api.post('/api/auth/setup', { password: input.value });
      await onDone();
    } catch (e2) {
      err.textContent = e2.message;
      btn.disabled = false;
      input.focus();
      input.select();
    }
  });

  return h('div', { class: 'auth-wrap' },
    h('div', { class: 'card red auth-card' },
      h('div', { class: 'brand' },
        h('div', { class: 'brand-mark' }, '\u265E'),
        h('div', {},
          h('div', { class: 'brand-title' }, 'CHESS'),
          h('div', { class: 'brand-goal' }, '500 \u2192 1200')
        )
      ),
      h('h1', {}, hasPassword ? 'Welcome back' : 'First run'),
      h('p', { class: 'muted' }, hasPassword
        ? 'Enter your passphrase to unlock your progress.'
        : 'Set a passphrase for this app. One user, one passphrase; progress stays in ./data on this machine.'),
      form,
      h('p', { class: 'tiny faint', style: { marginTop: '12px' } }, 'Forgot it? Delete data/auth.json on the server. Progress survives.')
    )
  );
}
