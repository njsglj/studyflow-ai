
import React, {
  createContext,
  useContext,
  useEffect,
  useState
} from 'react';

import { supabase } from './supabase';
import { getProfile } from './profile';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);

  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(true);
  const [error, setError] = useState(null);
  const [profileError, setProfileError] = useState(null);
  const [isRecovery, setIsRecovery] = useState(false);

  const userId = user?.id ?? null;

  useEffect(() => {
    let active = true;
    let authEventReceived = false;

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange(
      (event, currentSession) => {
        if (!active) return;

        authEventReceived = true;

        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        setError(null);

        if (event === 'PASSWORD_RECOVERY') {
          setIsRecovery(true);
        }

        if (event === 'SIGNED_OUT') {
          setIsRecovery(false);
        }

        setLoading(false);
      }
    );

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active || authEventReceived) return;

        if (error) {
          setError(error.message);
        }

        setSession(data?.session ?? null);
        setUser(data?.session?.user ?? null);
        setLoading(false);
      })
      .catch((error) => {
        if (!active || authEventReceived) return;

        setError(error.message);
        setLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    setProfile(null);
    setProfileError(null);

    if (!userId) {
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);

    getProfile(userId)
      .then((data) => {
        if (active) {
          setProfile(data);
        }
      })
      .catch((error) => {
        if (active) {
          setProfileError(error.message);
        }
      })
      .finally(() => {
        if (active) {
          setProfileLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [userId]);

  const currentProfile =
    userId && profile?.id === userId
      ? profile
      : null;

  const role = currentProfile?.role ?? null;

  async function signOut() {
    const { error } = await supabase.auth.signOut();

    if (error) throw error;
  }

  function finishRecovery() {
    setIsRecovery(false);
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile: currentProfile,
        role,
        loading,
        profileLoading,
        error,
        profileError,
        isRecovery,
        isStudent: role === 'student',
        isTeacher: role === 'teacher',
        isAdmin: role === 'admin',
        signOut,
        finishRecovery
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      'useAuth must be used inside AuthProvider'
    );
  }

  return context;
}
