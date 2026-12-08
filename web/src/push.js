import { api } from './api.js';

// Configuration Firebase (publique) fournie via les variables VITE_FIREBASE_*.
// Sans elle, les notifications push sont désactivées et l'application se
// rabat sur les alertes dans l'application (rafraîchissement automatique).
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY;
const TOKEN_KEY = 'yn_push_token';

export const pushConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.messagingSenderId && firebaseConfig.appId && VAPID_KEY);

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

// État du push sur cet appareil :
//  unconfigured | unsupported | ios_install | denied | enabled | available
export function pushState() {
  if (!pushConfigured) return 'unconfigured';
  if (!('serviceWorker' in navigator) || !('Notification' in window)) {
    return isIos() && !isStandalone() ? 'ios_install' : 'unsupported';
  }
  if (!('PushManager' in window)) return isIos() && !isStandalone() ? 'ios_install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'granted' && localStorage.getItem(TOKEN_KEY)) return 'enabled';
  return 'available';
}

let messagingPromise = null;
async function getMessagingInstance() {
  messagingPromise ??= (async () => {
    const [{ initializeApp, getApps }, messagingMod] = await Promise.all([import('firebase/app'), import('firebase/messaging')]);
    if (!(await messagingMod.isSupported())) return null;
    const app = getApps()[0] || initializeApp(firebaseConfig);
    return { messaging: messagingMod.getMessaging(app), mod: messagingMod };
  })();
  return messagingPromise;
}

async function fetchToken() {
  const m = await getMessagingInstance();
  if (!m) throw new Error('Notifications push non prises en charge par ce navigateur');
  const registration = await navigator.serviceWorker.ready;
  return m.mod.getToken(m.messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
}

// Demande l'autorisation, récupère le jeton FCM et l'enregistre côté serveur.
export async function enablePush() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Autorisation refusée : activez les notifications dans les réglages du navigateur');
  const token = await fetchToken();
  if (!token) throw new Error('Impossible d’obtenir un jeton de notification');
  await api('/donor/push/subscribe', { method: 'POST', body: { token } });
  localStorage.setItem(TOKEN_KEY, token);
  return token;
}

export async function disablePush() {
  const token = localStorage.getItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
  if (!token) return;
  await api('/donor/push/unsubscribe', { method: 'POST', body: { token } }).catch(() => {});
  const m = await getMessagingInstance().catch(() => null);
  if (m) await m.mod.deleteToken(m.messaging).catch(() => {});
}

// À l'ouverture de l'espace donneur : le jeton FCM peut changer, on le
// rafraîchit silencieusement si l'autorisation est déjà accordée.
export async function refreshPushToken() {
  if (pushState() !== 'enabled') return;
  try {
    const token = await fetchToken();
    if (token) {
      await api('/donor/push/subscribe', { method: 'POST', body: { token } });
      localStorage.setItem(TOKEN_KEY, token);
    }
  } catch {
    /* hors ligne ou jeton expiré : nouvel essai au prochain chargement */
  }
}

// Lors de la déconnexion : l'appareil ne doit plus recevoir les alertes du compte
export async function forgetDevice() {
  await disablePush().catch(() => {});
}
