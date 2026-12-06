"use client";

import { initializeApp, getApps, type FirebaseApp } from "@firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, browserSessionPersistence, setPersistence } from "@firebase/auth";

// Firebase web config values are public identifiers, not secrets (access is enforced by authorized domains).
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const firebaseConfigured = Boolean(config.apiKey && config.authDomain && config.projectId);

function app(): FirebaseApp {
  return getApps()[0] ?? initializeApp(config);
}

/** Google popup sign-in. Returns a fresh ID token for the server to verify; Firebase keeps no long-lived browser session. */
export async function googleIdToken(): Promise<string> {
  const auth = getAuth(app());
  await setPersistence(auth, browserSessionPersistence);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  const token = await cred.user.getIdToken(true);
  await signOut(auth); // our own HttpOnly session cookie takes over from here
  return token;
}
