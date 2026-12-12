import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';

// These values are PUBLIC identifiers, not secrets — they ship in every
// Firebase web bundle. Security comes from: authorized domains, API-key
// restrictions in Google Cloud (HTTP referrers + Identity Toolkit API only),
// SMS region policy, and server-side ID-token verification.
// Each environment (local / staging / production) gets its own Firebase project.
const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// SMS + emails in the browser's language (Hindi/Marathi users get localized OTP SMS)
auth.useDeviceLanguage();

// Local dev / CI: talk to the Firebase Auth emulator instead of the real project.
// OTP codes are printed in the emulator logs — no SMS is sent, no cost.
if (process.env.REACT_APP_FIREBASE_AUTH_EMULATOR_URL) {
  connectAuthEmulator(auth, process.env.REACT_APP_FIREBASE_AUTH_EMULATOR_URL, { disableWarnings: true });
}
