import { query } from '../db.js';
import { POSITIVE_TARGET, COMPATIBLE_DONORS, DONATION_INTERVAL_DAYS } from '../config.js';
import { logActivity } from '../middleware/auth.js';
import { scheduleAlerts } from './alerts/index.js';

// Sélectionne les donneurs compatibles :
//  - groupe compatible (globules rouges), le groupe identique en priorité ;
//  - disponibles, comptes actifs (si compte lié) ;
//  - éligibles : dernier don il y a plus de DONATION_INTERVAL_DAYS jours ;
//  - priorité à la même wilaya.
async function findMatchingDonors(request, limit = 60) {
  const groups = COMPATIBLE_DONORS[request.blood_group] || [request.blood_group];
  const { rows } = await query(
    `SELECT d.* FROM donors d
     LEFT JOIN users u ON u.id = d.user_id
     WHERE d.blood_group = ANY($1::text[])
       AND d.available = TRUE
       AND (d.user_id IS NULL OR u.status = 'active')
       AND (d.last_donation_date IS NULL OR d.last_donation_date <= CURRENT_DATE - $4::int)
     ORDER BY (d.blood_group = $5) DESC, (d.wilaya = $2) DESC, d.last_donation_date IS NULL DESC, d.id
     LIMIT $3`,
    [groups, request.wilaya || '', limit, DONATION_INTERVAL_DAYS, request.blood_group]
  );
  return rows;
}

// Envoie la notification initiale aux donneurs compatibles non encore notifiés.
export async function notifyMatchingDonors(requestId) {
  const { rows: reqRows } = await query('SELECT * FROM blood_requests WHERE id = $1', [requestId]);
  const request = reqRows[0];
  if (!request) return { notified: 0 };

  const donors = await findMatchingDonors(request);
  const newIds = [];
  for (const donor of donors) {
    const existing = await query(
      'SELECT 1 FROM notifications WHERE donor_id = $1 AND request_id = $2',
      [donor.id, requestId]
    );
    if (existing.rowCount > 0) continue;
    const { rows } = await query(
      'INSERT INTO notifications (donor_id, request_id, type) VALUES ($1, $2, $3) RETURNING id',
      [donor.id, requestId, 'urgent']
    );
    newIds.push(rows[0].id);
  }
  // Envoi réel (push / SMS / WhatsApp) en arrière-plan
  scheduleAlerts(newIds);
  return { notified: newIds.length, totalTargeted: donors.length };
}

export const countPositive = async (requestId) => {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS n FROM notifications
     WHERE request_id = $1 AND response = 'positive'`,
    [requestId]
  );
  return rows[0].n;
};

// Arrêt automatique quand 5 réponses positives sont atteintes.
export async function checkTargetReached(requestId, actorUserId = null) {
  const { rows } = await query('SELECT status FROM blood_requests WHERE id = $1', [requestId]);
  if (!rows[0] || !['active', 'pending'].includes(rows[0].status)) return false;

  const n = await countPositive(requestId);
  if (n >= POSITIVE_TARGET) {
    await query(
      `UPDATE blood_requests SET status = 'five_reached', closed_at = now() WHERE id = $1`,
      [requestId]
    );
    await logActivity(
      actorUserId,
      'auto_stop',
      'blood_request',
      requestId
    );
    return true;
  }
  return false;
}

// Relance automatique : re-notifie les donneurs qui n'ont pas encore répondu.
export async function relaunchRequest(requestId) {
  const { rows } = await query('SELECT * FROM blood_requests WHERE id = $1', [requestId]);
  const request = rows[0];
  if (!request || !['active', 'five_reached'].includes(request.status)) return { relaunched: 0 };

  const donors = await findMatchingDonors(request);
  const ids = [];
  for (const donor of donors) {
    const responded = await query(
      'SELECT 1 FROM notifications WHERE donor_id = $1 AND request_id = $2 AND status = $3',
      [donor.id, requestId, 'responded']
    );
    if (responded.rowCount > 0) continue;
    const exists = await query(
      'SELECT 1 FROM notifications WHERE donor_id = $1 AND request_id = $2',
      [donor.id, requestId]
    );
    if (exists.rowCount > 0) {
      // relance : on met à jour la date d'envoi
      const { rows: upd } = await query(
        'UPDATE notifications SET sent_at = now() WHERE donor_id = $1 AND request_id = $2 RETURNING id',
        [donor.id, requestId]
      );
      ids.push(...upd.map((r) => r.id));
    } else {
      const { rows: ins } = await query(
        'INSERT INTO notifications (donor_id, request_id, type) VALUES ($1, $2, $3) RETURNING id',
        [donor.id, requestId, 'relaunch']
      );
      ids.push(ins[0].id);
    }
  }
  scheduleAlerts(ids, { relaunch: true });
  return { relaunched: ids.length };
}

export const URGENCY_LABELS = {
  immediate: '🔴 IMMÉDIAT',
  urgent: '🟠 URGENT',
  normal: '🟢 NORMAL',
};