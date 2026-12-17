import React, { useEffect, useState } from 'react';
import {
  supabase,
  isSupabaseConfigured,
} from './lib/supabase.js';
import Login from './Login.jsx';
import UpdatePassword from './UpdatePassword.jsx';

export default function AuthGate({ children }) {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [recoveryMode, setRecoveryMode] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setChecking(false);
      return;
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);

      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
      }

      setChecking(false);
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!error) {
        setSession(data.session);
      }
      setChecking(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (!isSupabaseConfigured) {
    return (
      <div className="auth-config-error">
        <h2>Supabase is not configured</h2>
        <p>Check your .env.local settings.</p>
      </div>
    );
  }

  if (checking) {
    return (
      <div className="auth-loading">
        Loading secure workspace...
      </div>
    );
  }

  if (recoveryMode && session) {
    return (
      <UpdatePassword
        onComplete={() => setRecoveryMode(false)}
      />
    );
  }

  if (!session) {
    return <Login />;
  }

  return (
    <>
      {children}
      <button
        className="auth-logout"
        onClick={() => supabase.auth.signOut()}
        type="button"
      >
        Sign out
      </button>
    </>
  );
}