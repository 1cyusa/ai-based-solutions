import React, { useState } from 'react';
import { supabase } from './lib/supabase.js';

export default function UpdatePassword({ onComplete }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('Your password must contain at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.updateUser({
      password,
    });

    setLoading(false);

    if (error) {
      setError(error.message);
      return;
    }

    setSuccess(true);
  }

  if (success) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <h1>Password updated</h1>
          <p>Your new password has been saved successfully.</p>
          <button
            className="auth-submit"
            type="button"
            onClick={onComplete}
          >
            Continue to dashboard
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-heading">
          <p>ACCOUNT SECURITY</p>
          <h1>Set a new password</h1>
          <span>Choose a new password for your dashboard account.</span>
        </div>

        <form onSubmit={handleSubmit}>
          <label htmlFor="new-password">New password</label>
          <div className="auth-input">
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={8}
            />
          </div>

          <label htmlFor="confirm-password">Confirm new password</label>
          <div className="auth-input">
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              placeholder="Enter your new password again"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              minLength={8}
            />
          </div>

          <button
            className="auth-submit"
            type="submit"
            disabled={loading}
          >
            {loading ? 'Updating password...' : 'Save new password'}
          </button>
        </form>

        {error && <div className="auth-error">{error}</div>}
      </section>
    </main>
  );
}