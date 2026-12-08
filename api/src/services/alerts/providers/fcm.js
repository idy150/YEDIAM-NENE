// Firebase Cloud Messaging — notifications push vers la PWA (Android, iOS 16.4+
// installée sur l'écran d'accueil, ordinateurs). Actif seulement si
// FIREBASE_SERVICE_ACCOUNT est défini.

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

function parseServiceAccount(raw) {
  if (!raw) return null;
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  const json = JSON.parse(text);
  if (!json.project_id || !json.private_key || !json.client_email) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT incomplet (project_id, private_key, client_email requis)');
  }
  return json;
}

export function createFcmProvider(rawServiceAccount) {
  let account = null;
  let configError = null;
  try {
    account = parseServiceAccount(rawServiceAccount);
  } catch (err) {
    configError = err.message;
    console.error('⚠️  FCM désactivé :', err.message);
  }

  let messagingPromise = null;
  const getMessaging = () => {
    messagingPromise ??= (async () => {
      const { initializeApp, cert, getApps } = await import('firebase-admin/app');
      const { getMessaging: gm } = await import('firebase-admin/messaging');
      const app =
        getApps().find((a) => a.name === 'yediam-alerts') ||
        initializeApp({ credential: cert(account) }, 'yediam-alerts');
      return gm(app);
    })();
    // En cas d'échec d'initialisation, on retentera au prochain envoi
    messagingPromise.catch(() => { messagingPromise = null; });
    return messagingPromise;
  };

  return {
    name: 'fcm',
    enabled: Boolean(account),
    projectId: account?.project_id || null,
    configError,

    // Envoie un message « data » (le service worker affiche la notification).
    // Retourne { sent, failed, invalidTokens, errors }.
    async send(tokens, message) {
      const messaging = await getMessaging();
      const data = { ...message.data, title: message.title, body: message.body };
      const res = await messaging.sendEachForMulticast({
        tokens,
        data,
        webpush: {
          headers: { Urgency: 'high', TTL: String(6 * 3600) },
          fcmOptions: { link: message.url },
        },
        android: { priority: 'high' },
      });
      const invalidTokens = [];
      const errors = [];
      res.responses.forEach((r, i) => {
        if (r.success) return;
        const code = r.error?.code || 'unknown';
        errors.push(code);
        if (INVALID_TOKEN_CODES.has(code)) invalidTokens.push(tokens[i]);
      });
      return { sent: res.successCount, failed: res.failureCount, invalidTokens, errors };
    },
  };
}
