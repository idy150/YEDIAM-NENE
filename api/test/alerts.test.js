import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone } from '../src/services/alerts/phone.js';
import { buildAlertMessage } from '../src/services/alerts/message.js';
import { deliverAlert, runWithConcurrency } from '../src/services/alerts/deliver.js';
import { createTwilioProvider } from '../src/services/alerts/providers/twilio.js';

test('normalizePhone : formats mauritaniens', () => {
  assert.equal(normalizePhone('22 12 34 56'), '+22222123456');
  assert.equal(normalizePhone('+222 36 12 34 56'), '+22236123456');
  assert.equal(normalizePhone('0022246123456'), '+22246123456');
  assert.equal(normalizePhone('22246123456'), '+22246123456');
  assert.equal(normalizePhone('+33 6 12 34 56 78'), '+33612345678');
  assert.equal(normalizePhone('+222 00000000'), null); // préfixe non mobile
  assert.equal(normalizePhone('123'), null);
  assert.equal(normalizePhone(''), null);
  assert.equal(normalizePhone(null), null);
});

const request = { id: 7, blood_group: 'O-', urgency: 'immediate', wilaya: 'Nouakchott Ouest' };

test('buildAlertMessage : contenu sans donnée patient, lien vers les urgences', () => {
  const m = buildAlertMessage({ ...request, patient_name: 'Secret' }, { hospitalName: 'CHN', appUrl: 'https://yediam.mr' });
  assert.match(m.title, /O-/);
  assert.match(m.title, /IMMÉDIAT/);
  assert.match(m.sms, /https:\/\/yediam\.mr\/donneur\/urgences/);
  assert.ok(!JSON.stringify(m).includes('Secret'));
  assert.equal(m.data.request_id, '7');
  for (const v of Object.values(m.data)) assert.equal(typeof v, 'string'); // FCM exige des chaînes
  assert.ok(m.sms.length <= 200);
  assert.match(buildAlertMessage(request, { relaunch: true }).title, /Rappel/);
});

function fakeProviders({ push = true, sms = true, whatsapp = true, pushSent = 1, invalid = [] } = {}) {
  const calls = { push: [], sms: [], whatsapp: [] };
  return {
    calls,
    providers: {
      push: { name: 'fcm', enabled: push, send: async (tokens) => { calls.push.push(tokens); return { sent: pushSent, failed: tokens.length - pushSent, invalidTokens: invalid, errors: invalid.map(() => 'messaging/registration-token-not-registered') }; } },
      sms: { name: 'twilio', enabled: sms, send: async (to) => { calls.sms.push(to); return 'SM1'; } },
      whatsapp: { name: 'twilio', enabled: whatsapp, send: async (to) => { calls.whatsapp.push(to); return 'SM2'; } },
    },
  };
}
const message = buildAlertMessage({ ...request, urgency: 'urgent' }, {});
const donor = { telephone: '36 12 34 56', sms_alerts: true, whatsapp_alerts: false };

test('push remis : pas de SMS pour une urgence non immédiate', async () => {
  const { providers, calls } = fakeProviders();
  const r = await deliverAlert({ donor, tokens: ['t1'], message, urgency: 'urgent', providers });
  assert.deepEqual(r.deliveries.map((d) => [d.channel, d.status]), [['push', 'sent']]);
  assert.equal(calls.sms.length, 0);
});

test('urgence immédiate : push + SMS', async () => {
  const { providers, calls } = fakeProviders();
  const r = await deliverAlert({ donor, tokens: ['t1'], message, urgency: 'immediate', providers });
  assert.deepEqual(r.deliveries.map((d) => d.channel), ['push', 'sms']);
  assert.deepEqual(calls.sms, ['+22236123456']);
});

test('aucun appareil : repli SMS', async () => {
  const { providers, calls } = fakeProviders();
  const r = await deliverAlert({ donor, tokens: [], message, urgency: 'urgent', providers });
  assert.deepEqual(r.deliveries.map((d) => [d.channel, d.status]), [['sms', 'sent']]);
  assert.equal(calls.push.length, 0);
});

test('push échoué : repli SMS et jetons invalides remontés', async () => {
  const { providers } = fakeProviders({ pushSent: 0, invalid: ['old'] });
  const r = await deliverAlert({ donor, tokens: ['old'], message, urgency: 'urgent', providers });
  assert.deepEqual(r.deliveries.map((d) => [d.channel, d.status]), [['push', 'failed'], ['sms', 'sent']]);
  assert.deepEqual(r.invalidTokens, ['old']);
});

test('WhatsApp seulement si le donneur l’a activé', async () => {
  const { providers, calls } = fakeProviders();
  await deliverAlert({ donor: { ...donor, whatsapp_alerts: true, sms_alerts: false }, tokens: [], message, urgency: 'urgent', providers });
  assert.equal(calls.sms.length, 0);
  assert.deepEqual(calls.whatsapp, ['+22236123456']);
});

test('fournisseurs non configurés : envoi simulé, rien ne part', async () => {
  const { providers, calls } = fakeProviders({ push: false, sms: false, whatsapp: false });
  const r = await deliverAlert({ donor, tokens: ['t1'], message, urgency: 'urgent', providers });
  assert.deepEqual(r.deliveries.map((d) => [d.channel, d.status]), [['push', 'simulated'], ['sms', 'simulated']]);
  assert.equal(calls.push.length + calls.sms.length, 0);
});

test('numéro invalide : échec journalisé', async () => {
  const { providers } = fakeProviders();
  const r = await deliverAlert({ donor: { ...donor, telephone: '+222 00000000' }, tokens: [], message, urgency: 'urgent', providers });
  assert.deepEqual(r.deliveries.map((d) => [d.channel, d.status]), [['sms', 'failed']]);
});

test('ALERT_TEST_PHONE redirige les SMS', async () => {
  const { providers, calls } = fakeProviders();
  await deliverAlert({ donor, tokens: [], message, urgency: 'urgent', providers, testPhone: '+33612345678' });
  assert.deepEqual(calls.sms, ['+33612345678']);
});

test('erreur du fournisseur SMS : échec journalisé sans exception', async () => {
  const { providers } = fakeProviders();
  providers.sms.send = async () => { throw new Error('Twilio 400: bad'); };
  const r = await deliverAlert({ donor, tokens: [], message, urgency: 'urgent', providers });
  assert.equal(r.deliveries[0].status, 'failed');
  assert.match(r.deliveries[0].detail, /Twilio 400/);
});

test('Twilio : requête SMS et WhatsApp bien formées', async () => {
  const reqs = [];
  const fetchImpl = async (url, opts) => { reqs.push({ url, opts }); return { ok: true, json: async () => ({ sid: 'SM123' }) }; };
  const t = createTwilioProvider({ accountSid: 'AC1', authToken: 'tok', smsFrom: 'MG9', whatsappFrom: '+14155238886' }, fetchImpl);
  assert.ok(t.sms.enabled && t.whatsapp.enabled);
  assert.equal(await t.sms.send('+22236123456', 'Bonjour'), 'SM123');
  await t.whatsapp.send('+22236123456', 'Bonjour');
  const sms = new URLSearchParams(reqs[0].opts.body);
  assert.equal(reqs[0].url, 'https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json');
  assert.equal(sms.get('MessagingServiceSid'), 'MG9');
  assert.equal(sms.get('To'), '+22236123456');
  const wa = new URLSearchParams(reqs[1].opts.body);
  assert.equal(wa.get('From'), 'whatsapp:+14155238886');
  assert.equal(wa.get('To'), 'whatsapp:+22236123456');
  assert.match(reqs[0].opts.headers.Authorization, /^Basic /);
});

test('Twilio : désactivé sans identifiants', () => {
  const t = createTwilioProvider({ accountSid: '', authToken: '', smsFrom: '', whatsappFrom: '' });
  assert.equal(t.sms.enabled, false);
  assert.equal(t.whatsapp.enabled, false);
});

test('runWithConcurrency respecte la limite', async () => {
  let active = 0; let max = 0;
  const out = await runWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (x) => {
    active++; max = Math.max(max, active);
    await new Promise((r) => setTimeout(r, 5));
    active--; return x * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12]);
  assert.equal(max, 2);
});
