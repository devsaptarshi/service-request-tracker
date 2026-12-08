import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Payload } from './types';
import './sign-in.css';

interface SignInProps {
  desk: boolean;
  busy: boolean;
  notice: string;
  submit: (data: Payload) => void;
}

export function SignIn({ desk, busy, notice, submit }: SignInProps) {
  const [revealed, setRevealed] = useState(false);
  const workspace = desk ? 'Service desk' : 'Requester portal';

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setRevealed(false);
    submit({
      email: String(data.get('email') ?? '').trim(),
      password: String(data.get('password') ?? ''),
    });
  }

  return (
    <main className="sign-in" data-workspace={desk ? 'desk' : 'portal'}>
      <section
        className="sign-in__identity"
        aria-labelledby="sign-in-workspace"
      >
        <a
          className="sign-in__brand"
          href="/"
          aria-label="Acme Services home"
        >
          <span className="sign-in__mark" aria-hidden="true">
            C
          </span>
          Acme Services
        </a>
        <div className="sign-in__intro">
          <p className="sign-in__product">Service Request Tracker</p>
          <p id="sign-in-workspace" className="sign-in__workspace">
            {workspace}
          </p>
          <p className="sign-in__context">
            {desk
              ? 'For leads and administrators who triage, assign, and resolve requests.'
              : 'For branch staff who submit requests and follow their progress.'}
          </p>
        </div>
      </section>
      <div className="sign-in__body">
        <div className="sign-in__content">
          <h1>Sign in</h1>
          <p className="sign-in__description">Use your Acme work account.</p>
          <form method="post" onSubmit={handleSubmit} aria-busy={busy}>
            <p className="sign-in__error" role="status">
              {notice}
            </p>
            <fieldset disabled={busy}>
              <label htmlFor="work-email">Work email</label>
              <input
                id="work-email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
              <label htmlFor="work-password">Password</label>
              <div className="sign-in__password">
                <input
                  id="work-password"
                  name="password"
                  type={revealed ? 'text' : 'password'}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
                <button
                  type="button"
                  aria-controls="work-password"
                  aria-label={revealed ? 'Hide password' : 'Show password'}
                  onClick={() => setRevealed((value) => !value)}
                >
                  {revealed ? 'Hide' : 'Show'}
                </button>
              </div>
              <button className="sign-in__submit" type="submit">
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </fieldset>
          </form>
          <a className="sign-in__switch" href={desk ? '/portal/' : '/desk/'}>
            {desk ? 'Go to requester portal' : 'Go to service desk'}
          </a>
        </div>
        <footer className="sign-in__footer">
          Need access? Contact your branch administrator.
        </footer>
      </div>
    </main>
  );
}
