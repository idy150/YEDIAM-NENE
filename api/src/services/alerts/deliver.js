import { normalizePhone } from './phone.js';

const shortError = (err) => String(err?.message || err).slice(0, 300);

// Envoie une alerte à UN donneur sur les canaux appropriés. Logique pure
// (fournisseurs injectés) pour pouvoir être testée sans réseau ni base.
//
// Stratégie :
//  1. Push (FCM) vers tous les appareils enregistrés du donneur.
//  2. SMS si aucun push n'a pu être remis, ou toujours pour une urgence
//     « immédiate » (un push peut passer inaperçu), si le donneur l'accepte.
//  3. WhatsApp en plus, uniquement si le donneur l'a activé.
// Un canal sans identifiants est « simulé » : rien ne part, mais la tentative
// est journalisée et l'alerte reste visible dans l'application.
export async function deliverAlert({ donor, tokens = [], message, urgency, providers, testPhone = '', defaultCountryCode = '222' }) {
  const deliveries = [];
  const invalidTokens = [];
  let pushDelivered = false;

  if (tokens.length > 0) {
    if (!providers.push.enabled) {
      deliveries.push({ channel: 'push', status: 'simulated', provider: null, detail: `${tokens.length} appareil(s) — FCM non configuré` });
    } else {
      try {
        const r = await providers.push.send(tokens, message);
        invalidTokens.push(...r.invalidTokens);
        pushDelivered = r.sent > 0;
        deliveries.push({
          channel: 'push',
          status: pushDelivered ? 'sent' : 'failed',
          provider: providers.push.name,
          detail: `${r.sent}/${tokens.length} appareil(s)${r.errors.length ? ` — ${[...new Set(r.errors)].join(', ')}` : ''}`,
        });
      } catch (err) {
        deliveries.push({ channel: 'push', status: 'failed', provider: providers.push.name, detail: shortError(err) });
      }
    }
  }

  const wantsSms = donor.sms_alerts !== false && (!pushDelivered || urgency === 'immediate');
  const wantsWhatsapp = donor.whatsapp_alerts === true;

  if (wantsSms || wantsWhatsapp) {
    const phone = testPhone ? normalizePhone(testPhone, defaultCountryCode) : normalizePhone(donor.telephone, defaultCountryCode);
    const channels = [wantsSms && 'sms', wantsWhatsapp && 'whatsapp'].filter(Boolean);
    for (const channel of channels) {
      const provider = providers[channel];
      if (!phone) {
        deliveries.push({ channel, status: 'failed', provider: null, detail: 'Numéro de téléphone absent ou invalide' });
      } else if (!provider.enabled) {
        deliveries.push({ channel, status: 'simulated', provider: null, detail: `${channel.toUpperCase()} non configuré` });
      } else {
        try {
          const sid = await provider.send(phone, message.sms);
          deliveries.push({ channel, status: 'sent', provider: provider.name, detail: sid || null });
        } catch (err) {
          deliveries.push({ channel, status: 'failed', provider: provider.name, detail: shortError(err) });
        }
      }
    }
  }

  return { deliveries, invalidTokens };
}

// Exécute des tâches asynchrones avec une concurrence limitée.
export async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}
