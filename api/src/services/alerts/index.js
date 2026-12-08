import { query } from '../../db.js';
import { alertsConfig, config } from '../../config.js';
import { buildAlertMessage } from './message.js';
import { deliverAlert, runWithConcurrency } from './deliver.js';
import { getProviders } from './providers/index.js';

export { providersStatus } from './providers/index.js';

// Envoie les alertes réelles (push / SMS / WhatsApp) pour une liste de
// notifications déjà enregistrées en base. Retourne un résumé par canal.
export async function dispatchAlerts(notificationIds, { relaunch = false } = {}) {
  const summary = { push: 0, sms: 0, whatsapp: 0, simulated: 0, failed: 0 };
  if (!notificationIds.length) return summary;

  const { rows } = await query(
    `SELECT n.id AS notification_id, d.id AS donor_id, d.telephone, d.sms_alerts, d.whatsapp_alerts,
            r.id, r.blood_group, r.urgency, r.wilaya, h.nom AS hospital_name,
            COALESCE(array_agg(ps.token) FILTER (WHERE ps.token IS NOT NULL), '{}') AS tokens
     FROM notifications n
     JOIN donors d ON d.id = n.donor_id
     JOIN blood_requests r ON r.id = n.request_id
     LEFT JOIN hospitals h ON h.id = r.hospital_id
     LEFT JOIN push_subscriptions ps ON ps.donor_id = d.id
     WHERE n.id = ANY($1::int[])
     GROUP BY n.id, d.id, r.id, h.nom`,
    [notificationIds]
  );

  const providers = getProviders();
  await runWithConcurrency(rows, 10, async (row) => {
    const message = buildAlertMessage(row, { hospitalName: row.hospital_name, appUrl: config.appUrl, relaunch });
    const { deliveries, invalidTokens } = await deliverAlert({
      donor: row,
      tokens: row.tokens,
      message,
      urgency: row.urgency,
      providers,
      testPhone: alertsConfig.testPhone,
      defaultCountryCode: alertsConfig.defaultCountryCode,
    });

    for (const d of deliveries) {
      if (d.status === 'sent') summary[d.channel] += 1;
      else summary[d.status] += 1;
      await query(
        `INSERT INTO alert_deliveries (notification_id, channel, status, provider, detail) VALUES ($1, $2, $3, $4, $5)`,
        [row.notification_id, d.channel, d.status, d.provider, d.detail]
      );
    }
    if (invalidTokens.length) {
      await query('DELETE FROM push_subscriptions WHERE token = ANY($1::text[])', [invalidTokens]);
    }
  });

  if (summary.failed > 0) {
    console.warn(`⚠️  ${summary.failed} envoi(s) d'alerte en échec — voir /admin/alertes`);
  }
  if (summary.simulated > 0 && summary.push + summary.sms + summary.whatsapp + summary.failed === 0) {
    console.log(`📣 ${rows.length} alerte(s) simulée(s) — configurez FCM / Twilio pour un envoi réel`);
  }
  return summary;
}

// Lance l'envoi en arrière-plan : la réponse HTTP n'attend pas les fournisseurs.
export function scheduleAlerts(notificationIds, opts) {
  if (!notificationIds.length) return;
  setImmediate(() => {
    dispatchAlerts(notificationIds, opts).catch((err) => console.error('❌ Envoi des alertes :', err));
  });
}

// Envoi d'un push de test vers les appareils d'un donneur.
export async function sendTestPush(donorId) {
  const providers = getProviders();
  if (!providers.push.enabled) return { ok: false, reason: 'not_configured' };
  const { rows } = await query('SELECT token FROM push_subscriptions WHERE donor_id = $1', [donorId]);
  if (!rows.length) return { ok: false, reason: 'no_device' };
  const tokens = rows.map((r) => r.token);
  const url = `${config.appUrl}/donneur/profil`;
  let r;
  try {
    r = await providers.push.send(tokens, {
      title: '✅ Alertes YEDIAM NENE activées',
      body: 'Vous recevrez une notification dès qu’un patient compatible aura besoin de vous.',
      url,
      data: { type: 'test', url },
    });
  } catch (err) {
    console.error('❌ Push de test :', err.message);
    return { ok: false, reason: 'send_failed' };
  }
  if (r.invalidTokens.length) await query('DELETE FROM push_subscriptions WHERE token = ANY($1::text[])', [r.invalidTokens]);
  return { ok: r.sent > 0, sent: r.sent, reason: r.sent > 0 ? null : 'send_failed' };
}
