import { useEffect, useState } from 'react';
import { BellRing, MessageSquareText, MessageCircle, Smartphone } from 'lucide-react';
import { api } from '../../api.js';
import { Spinner, EmptyState, PageHead, StatCard, Alert, fmtDateTime } from '../../components/ui.jsx';

const CHANNELS = [
  { key: 'push', label: 'Notifications push', icon: <BellRing size={18} />, env: 'FIREBASE_SERVICE_ACCOUNT' },
  { key: 'sms', label: 'SMS', icon: <MessageSquareText size={18} />, env: 'TWILIO_ACCOUNT_SID · TWILIO_AUTH_TOKEN · TWILIO_SMS_FROM' },
  { key: 'whatsapp', label: 'WhatsApp', icon: <MessageCircle size={18} />, env: 'TWILIO_ACCOUNT_SID · TWILIO_AUTH_TOKEN · TWILIO_WHATSAPP_FROM' },
];
const STATUS = {
  sent: { label: 'Envoyé', cls: 'pill-green' },
  failed: { label: 'Échec', cls: 'pill-red' },
  simulated: { label: 'Simulé', cls: 'pill-gold' },
};
const CHANNEL_LABEL = { push: 'Push', sms: 'SMS', whatsapp: 'WhatsApp' };

// Suivi des canaux d'alerte : configuration et derniers envois
export default function AdminAlerts() {
  const [data, setData] = useState(null);
  useEffect(() => { api('/admin/alerts').then(setData).catch(() => setData({ error: true })); }, []);

  if (!data) return <Spinner />;
  if (data.error) return <Alert type="error">Impossible de charger l’état des alertes.</Alert>;

  const count = (channel, status) => data.stats.filter((s) => s.channel === channel && (!status || s.status === status)).reduce((a, s) => a + s.n, 0);
  const anyLive = CHANNELS.some((c) => data.providers[c.key].enabled);

  return (
    <>
      <PageHead title="Alertes donneurs" sub="Canaux d’envoi en temps réel et derniers messages (7 jours)" />
      {!anyLive && (
        <Alert type="info">
          Aucun canal n’est encore branché : les alertes sont simulées et visibles uniquement dans l’application. Renseignez les clés Firebase / Twilio dans les variables d’environnement de l’API.
        </Alert>
      )}
      {data.providers.testPhone && (
        <Alert type="blue">Mode test : tous les SMS et WhatsApp sont redirigés vers ALERT_TEST_PHONE.</Alert>
      )}
      {data.providers.push.error && <Alert type="error">Firebase : {data.providers.push.error}</Alert>}

      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', marginBottom: 16 }}>
        <StatCard icon={<Smartphone size={18} />} num={data.subscriptions.devices} label={`Appareils abonnés (${data.subscriptions.donors} donneurs)`} />
        <StatCard icon={<BellRing size={18} />} num={count('push', 'sent')} label="Push envoyés" color="var(--green)" />
        <StatCard icon={<MessageSquareText size={18} />} num={count('sms', 'sent')} label="SMS envoyés" color="var(--blue)" />
        <StatCard icon={<MessageCircle size={18} />} num={count('whatsapp', 'sent')} label="WhatsApp envoyés" color="var(--green)" />
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 6px' }}>Canaux</h3>
        {CHANNELS.map((c) => {
          const p = data.providers[c.key];
          return (
            <div className="alert-channel" key={c.key}>
              <span className="ico">{c.icon}</span>
              <div className="grow">
                <b>{c.label} — {p.provider}{p.project ? ` (${p.project})` : ''}</b>
                <small>{p.enabled ? `${count(c.key)} tentative(s) cette semaine, ${count(c.key, 'failed')} échec(s)` : `Non configuré — variables : ${c.env}`}</small>
              </div>
              <span className={`pill ${p.enabled ? 'pill-green' : 'pill-gold'}`}>{p.enabled ? 'Actif' : 'Simulé'}</span>
            </div>
          );
        })}
      </div>

      <h3>Derniers envois</h3>
      {data.recent.length === 0 ? (
        <EmptyState text="Aucune alerte envoyée pour le moment." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Date</th><th>Donneur</th><th>Demande</th><th>Canal</th><th>Statut</th><th>Détail</th></tr>
            </thead>
            <tbody>
              {data.recent.map((d) => (
                <tr key={d.id}>
                  <td>{fmtDateTime(d.created_at)}</td>
                  <td>{d.donor_name}</td>
                  <td>#{d.request_id} · {d.blood_group}</td>
                  <td>{CHANNEL_LABEL[d.channel]}</td>
                  <td><span className={`pill ${STATUS[d.status].cls}`}>{STATUS[d.status].label}</span></td>
                  <td className="muted" style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.detail || ''}>{d.detail || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
