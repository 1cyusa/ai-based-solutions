import React, { useState } from 'react';
import { LockKeyhole, Mail, Sparkles } from 'lucide-react';
import { supabase } from './lib/supabase.js';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function handleLogin(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setError(error.message);
    }

    setLoading(false);
  }

  async function handleForgotPassword() {
    setError('');
    setMessage('');

    if (!email.trim()) {
      setError('Enter your email address first.');
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: window.location.origin,
      }
    );

    if (error) {
      setError(error.message);
    } else {
      setMessage('If an account exists for this email, a password reset link will be sent.');
    }

    setLoading(false);
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-logo">
          <span><Sparkles size={23} /></span>
          <div>
            <strong>AI BASED</strong>
            <small>SOLUTIONS</small>
          </div>
        </div>

        <div className="auth-heading">
          <p>SECURE WORKSPACE</p>
          <h1>Welcome back</h1>
          <span>Sign in to access your business dashboard.</span>
        </div>

        <form onSubmit={handleLogin}>
          <label htmlFor="login-email">Email address</label>
          <div className="auth-input">
            <Mail size={17} />
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <label htmlFor="login-password">Password</label>
          <div className="auth-input">
            <LockKeyhole size={17} />
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          <button
            className="auth-submit"
            type="submit"
            disabled={loading}
          >
            {loading ? 'Please wait...' : 'Sign in to dashboard'}
          </button>
        </form>

        <button
          className="auth-forgot"
          type="button"
          onClick={handleForgotPassword}
          disabled={loading}
        >
          Forgot your password?
        </button>

        {error && <div className="auth-error">{error}</div>}
        {message && <div className="auth-message">{message}</div>}

        <div className="auth-footer">
          Protected by Supabase Authentication
        </div>
      </section>
    </main>
  );
}