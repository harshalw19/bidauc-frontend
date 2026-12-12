import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from '../firebase';
import api from '../api';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

// Two layers of "who is logged in":
//   firebaseUser → Firebase identity (phone / Google / email). Owned by Firebase.
//   user         → BidAuc profile (Mongo _id, role, name…). Owned by auth-service.
// A person can have the first without the second: that's "needsRegistration".
export const AuthProvider = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [user, setUser] = useState(null);
  const [needsRegistration, setNeedsRegistration] = useState(false);
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false);
  const [identity, setIdentity] = useState(null);
  const [loading, setLoading] = useState(true);

  const syncSession = useCallback(async () => {
    const { data } = await api.post('/api/auth/session');
    if (data.isNewUser) {
      setUser(null);
      setIdentity(data.identity);
      setNeedsRegistration(true);
      return;
    }
    // Server fixed drifted custom claims → pick them up now, not in an hour
    if (data.claimsUpdated) await auth.currentUser.getIdToken(true);
    setNeedsRegistration(false);
    setUser(data.user);
  }, []);

  useEffect(() => {
    // onAuthStateChanged (not onIdTokenChanged): fires on sign-in/sign-out
    // only, so we don't call /session on every hourly token refresh.
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setLoading(true);
      setFirebaseUser(fbUser);
      try {
        if (!fbUser) {
          setUser(null);
          setNeedsRegistration(false);
          setNeedsEmailVerification(false);
          setIdentity(null);
          return;
        }
        const isPasswordUser = fbUser.providerData.some((p) => p.providerId === 'password');
        if (isPasswordUser && !fbUser.emailVerified) {
          // The backend rejects unverified email accounts; don't even try.
          setNeedsEmailVerification(true);
          setUser(null);
          return;
        }
        setNeedsEmailVerification(false);
        await syncSession();
      } catch (error) {
        console.error('Session sync failed:', error);
        setUser(null);
      } finally {
        setLoading(false);
      }
    });
    return unsubscribe;
  }, [syncSession]);

  // Called after the user clicks the verification link in their inbox
  const refreshEmailVerification = async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    if (!auth.currentUser.emailVerified) return false;
    await auth.currentUser.getIdToken(true); // new token carries email_verified=true
    setNeedsEmailVerification(false);
    await syncSession();
    return true;
  };

  const completeRegistration = async ({ name, role }) => {
    const { data } = await api.post('/api/auth/register', { name, role });
    // Claims {userId, role} were just set → force a token that contains them,
    // otherwise every other service answers 403 registration_incomplete.
    await auth.currentUser.getIdToken(true);
    setNeedsRegistration(false);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    await signOut(auth);
  };

  const logoutAllDevices = async () => {
    await api.post('/api/auth/sessions/revoke');
    await signOut(auth);
  };

  const value = {
    user,
    firebaseUser,
    identity,
    loading,
    needsRegistration,
    needsEmailVerification,
    completeRegistration,
    refreshEmailVerification,
    refreshSession: syncSession,
    logout,
    logoutAllDevices,
    setUser
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
