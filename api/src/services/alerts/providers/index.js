import { alertsConfig } from '../../../config.js';
import { createFcmProvider } from './fcm.js';
import { createTwilioProvider } from './twilio.js';

let cached = null;

// Fournisseurs configurés à partir des variables d'environnement.
export function getProviders() {
  if (!cached) {
    const twilio = createTwilioProvider(alertsConfig.twilio);
    cached = {
      push: createFcmProvider(alertsConfig.fcm.serviceAccount),
      sms: twilio.sms,
      whatsapp: twilio.whatsapp,
    };
  }
  return cached;
}

export function providersStatus() {
  const p = getProviders();
  return {
    push: { enabled: p.push.enabled, provider: 'Firebase Cloud Messaging', project: p.push.projectId, error: p.push.configError },
    sms: { enabled: p.sms.enabled, provider: 'Twilio' },
    whatsapp: { enabled: p.whatsapp.enabled, provider: 'Twilio' },
    testPhone: Boolean(alertsConfig.testPhone),
  };
}
