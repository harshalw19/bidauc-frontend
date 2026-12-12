import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Phone, Mail, CheckCircle } from 'lucide-react';
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail
} from 'firebase/auth';
import { auth } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { toast } from '../utils/toast';

// Firebase error code → message a user can act on (never show raw codes)
const friendlyError = (error) => {
  switch (error?.code) {
    case 'auth/invalid-phone-number': return 'Enter a valid 10-digit mobile number';
    case 'auth/too-many-requests': return 'Too many attempts. Please wait a few minutes and try again';
    case 'auth/invalid-verification-code': return 'Incorrect OTP';
    case 'auth/code-expired': return 'OTP expired. Request a new one';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return 'Incorrect email or password';
    case 'auth/email-already-in-use': return 'An account with this email already exists. Sign in instead';
    case 'auth/weak-password': return 'Password must be at least 8 characters';
    case 'auth/account-exists-with-different-credential':
      return 'This email is already registered with another sign-in method. Use that method';
    case 'auth/popup-closed-by-user': return 'Google sign-in was cancelled';
    case 'auth/quota-exceeded': return 'SMS quota reached. Please try another sign-in method';
    default: return 'Something went wrong. Please try again';
  }
};

// India-only for now: matches the SMS region policy set in the Firebase console
const toE164 = (digits) => `+91${digits.replace(/\D/g, '').slice(-10)}`;

const inputClass = 'border border-slate-200 rounded-none px-4 py-3 w-full focus:ring-1 focus:ring-primary focus:border-primary outline-none transition-all';
const primaryBtn = 'w-full bg-primary text-white rounded-none px-6 py-3 font-medium hover:bg-primary-hover transition-all disabled:opacity-50';
const secondaryBtn = 'w-full border border-slate-200 text-slate-900 rounded-none px-6 py-3 font-medium hover:border-primary hover:text-primary transition-all disabled:opacity-50';

const Login = () => {
  const [method, setMethod] = useState('phone'); // phone | email
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { user, needsRegistration, needsEmailVerification, refreshEmailVerification, logout } = useAuth();

  // Phone state
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [resendSeconds, setResendSeconds] = useState(0);
  const recaptchaRef = useRef(null);

  // Email state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);

  // Route once AuthContext has resolved the BidAuc profile
  useEffect(() => {
    if (user) navigate('/', { replace: true });
    else if (needsRegistration) navigate('/role-selection', { replace: true });
  }, [user, needsRegistration, navigate]);

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timer = setInterval(() => setResendSeconds((s) => Math.max(s - 1, 0)), 1000);
    return () => clearInterval(timer);
  }, [resendSeconds]);

  // Invisible reCAPTCHA protects the SMS endpoint from bots / SMS pumping.
  // Created lazily and reused; cleared on unmount.
  const getRecaptcha = () => {
    if (!recaptchaRef.current) {
      recaptchaRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', { size: 'invisible' });
    }
    return recaptchaRef.current;
  };
  useEffect(() => () => recaptchaRef.current?.clear(), []);

  const sendOtp = async (e) => {
    e?.preventDefault();
    if (phone.replace(/\D/g, '').length !== 10) {
      toast.error('Enter a valid 10-digit mobile number');
      return;
    }
    setLoading(true);
    try {
      const result = await signInWithPhoneNumber(auth, toE164(phone), getRecaptcha());
      setConfirmation(result);
      setResendSeconds(60);
      toast.success('OTP sent');
    } catch (error) {
      toast.error(friendlyError(error));
      recaptchaRef.current?.clear();
      recaptchaRef.current = null;
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async (e) => {
    e.preventDefault();
    if (otp.length !== 6) {
      toast.error('Enter the 6-digit OTP');
      return;
    }
    setLoading(true);
    try {
      await confirmation.confirm(otp); // AuthContext takes over from here
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setLoading(false);
    }
  };

  const signInWithGoogle = async () => {
    setLoading(true);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error) {
      if (error.code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, new GoogleAuthProvider());
        return;
      }
      toast.error(friendlyError(error));
    } finally {
      setLoading(false);
    }
  };

  const submitEmail = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isSignUp) {
        if (password.length < 8) {
          toast.error('Password must be at least 8 characters');
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await sendEmailVerification(cred.user);
        toast.success('Check your inbox to verify your email');
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    if (!email) {
      toast.error('Enter your email first');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
    } finally {
      // Same message whether or not the account exists (no account enumeration)
      toast.success('If that email is registered, a reset link is on its way');
    }
  };

  const checkVerified = async () => {
    setLoading(true);
    try {
      const ok = await refreshEmailVerification();
      if (!ok) toast.error('Email not verified yet. Click the link in your inbox');
    } finally {
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
      toast.success('Verification email sent again');
    }
  };

  const shell = (content) => (
    <div className="min-h-screen flex items-center justify-center px-6 bg-slate-50">
      <div className="bg-white border border-slate-200 p-8 md:p-12 w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-slate-900 mb-2 font-heading tracking-tight">Welcome</h1>
          <p className="text-base text-slate-600 font-body">Sign in or create your account</p>
        </div>
        {content}
        <div id="recaptcha-container" />
      </div>
    </div>
  );

  if (needsEmailVerification) {
    return shell(
      <div className="space-y-4">
        <p className="text-slate-700">
          We sent a verification link to <strong>{auth.currentUser?.email}</strong>. Click it, then continue.
        </p>
        <button className={primaryBtn} disabled={loading} onClick={checkVerified} data-testid="email-verified-button">
          I&apos;ve verified my email
        </button>
        <button className={secondaryBtn} onClick={resendVerification}>Resend email</button>
        <button className="w-full text-slate-600 text-sm" onClick={logout}>Use a different account</button>
      </div>
    );
  }

  return shell(
    <div className="space-y-6">
      <button className={secondaryBtn} disabled={loading} onClick={signInWithGoogle} data-testid="google-signin-button">
        Continue with Google
      </button>

      <div className="grid grid-cols-2 border border-slate-200">
        {['phone', 'email'].map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMethod(m)}
            className={`py-2 text-sm font-medium flex items-center justify-center gap-2 ${method === m ? 'bg-primary text-white' : 'text-slate-700'}`}
            data-testid={`method-${m}`}
          >
            {m === 'phone' ? <Phone size={16} /> : <Mail size={16} />}
            {m === 'phone' ? 'Phone OTP' : 'Email'}
          </button>
        ))}
      </div>

      {method === 'phone' && !confirmation && (
        <form onSubmit={sendOtp} className="space-y-6">
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">+91</span>
            <input
              id="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="9876543210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={`${inputClass} pl-14`}
              data-testid="phone-input"
            />
          </div>
          <button type="submit" disabled={loading} className={primaryBtn} data-testid="send-otp-button">
            {loading ? 'Sending...' : 'Send OTP'}
          </button>
        </form>
      )}

      {method === 'phone' && confirmation && (
        <form onSubmit={verifyOtp} className="space-y-6">
          <div className="flex items-center gap-2 text-sm text-success">
            <CheckCircle size={16} />
            <span>OTP sent to {toE164(phone)}</span>
          </div>
          <input
            id="otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength="6"
            placeholder="123456"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            className={`${inputClass} text-center text-2xl tracking-widest`}
            data-testid="otp-input"
          />
          <button type="submit" disabled={loading} className={primaryBtn} data-testid="verify-otp-button">
            {loading ? 'Verifying...' : 'Verify OTP'}
          </button>
          <button
            type="button"
            onClick={sendOtp}
            disabled={loading || resendSeconds > 0}
            className={secondaryBtn}
            data-testid="resend-otp-button"
          >
            {resendSeconds > 0 ? `Resend OTP in ${resendSeconds}s` : 'Resend OTP'}
          </button>
          <button
            type="button"
            onClick={() => { setConfirmation(null); setOtp(''); }}
            className="w-full text-slate-600 text-sm hover:text-slate-900"
          >
            Change phone number
          </button>
        </form>
      )}

      {method === 'email' && (
        <form onSubmit={submitEmail} className="space-y-4">
          <input
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            data-testid="email-input"
            required
          />
          <input
            type="password"
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            data-testid="password-input"
            required
          />
          <button type="submit" disabled={loading} className={primaryBtn} data-testid="email-submit-button">
            {loading ? 'Please wait...' : isSignUp ? 'Create account' : 'Sign in'}
          </button>
          <div className="flex justify-between text-sm">
            <button type="button" className="text-slate-600 hover:text-slate-900" onClick={() => setIsSignUp(!isSignUp)}>
              {isSignUp ? 'Have an account? Sign in' : 'New here? Create account'}
            </button>
            {!isSignUp && (
              <button type="button" className="text-slate-600 hover:text-slate-900" onClick={resetPassword}>
                Forgot password?
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
};

export default Login;
