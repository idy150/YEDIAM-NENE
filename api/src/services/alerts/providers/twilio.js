// Twilio — SMS et WhatsApp en repli des notifications push.
// Actif seulement si TWILIO_ACCOUNT_SID et TWILIO_AUTH_TOKEN sont définis
// (plus TWILIO_SMS_FROM et/ou TWILIO_WHATSAPP_FROM selon le canal).

export function createTwilioProvider({ accountSid, authToken, smsFrom, whatsappFrom }, fetchImpl = globalThis.fetch) {
  const hasAuth = Boolean(accountSid && authToken);
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const authHeader = 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64');

  async function post(params) {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(15000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Twilio ${res.status}${json.code ? ` (${json.code})` : ''}: ${json.message || 'erreur inconnue'}`);
    }
    return json.sid;
  }

  const fromParam = (from) => (from.startsWith('MG') ? { MessagingServiceSid: from } : { From: from });

  return {
    sms: {
      name: 'twilio',
      enabled: hasAuth && Boolean(smsFrom),
      send: (to, body) => post({ To: to, Body: body, ...fromParam(smsFrom) }),
    },
    whatsapp: {
      name: 'twilio',
      enabled: hasAuth && Boolean(whatsappFrom),
      send: (to, body) => post({ To: `whatsapp:${to}`, From: `whatsapp:${whatsappFrom.replace(/^whatsapp:/, '')}`, Body: body }),
    },
  };
}
