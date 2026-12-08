const URGENCY = {
  immediate: { label: 'IMMÉDIAT', emoji: '🔴' },
  urgent: { label: 'URGENT', emoji: '🟠' },
  normal: { label: 'NORMAL', emoji: '🟢' },
};

// Construit le contenu d'une alerte donneur, décliné par canal.
// Aucune donnée de santé du patient n'est incluse : seulement le groupe
// sanguin recherché, le lieu et le niveau d'urgence.
export function buildAlertMessage(request, { hospitalName, appUrl, relaunch = false } = {}) {
  const u = URGENCY[request.urgency] || URGENCY.urgent;
  const place = [hospitalName, request.wilaya].filter(Boolean).join(', ') || 'Mauritanie';
  const url = `${appUrl || ''}/donneur/urgences`;
  const prefix = relaunch ? 'Rappel — ' : '';

  const title = `${u.emoji} ${prefix}Besoin de sang ${request.blood_group} — ${u.label}`;
  const body = `${place}. Vous êtes compatible : pouvez-vous donner ? Répondez dans l'application.`;
  const sms =
    `YEDIAM NENE ${u.emoji} ${prefix}${u.label} : besoin de sang ${request.blood_group} à ${place}. ` +
    `Pouvez-vous donner ? Répondez ici : ${url}`;

  return {
    title,
    body,
    sms,
    url,
    data: {
      type: relaunch ? 'relaunch' : 'urgent',
      request_id: String(request.id),
      blood_group: request.blood_group,
      urgency: request.urgency || 'urgent',
      url,
    },
  };
}
