import { useEffect, useState } from 'react';
import { BellRing, MessageSquareText, MessageCircle } from 'lucide-react';
import { api } from '../api.js';
import { pushState, enablePush, disablePush } from '../push.js';
import { Alert } from './ui.jsx';

const PUSH_HINT = {
  unconfigured: 'Bientôt disponible. En attendant, les urgences s’affichent ici dès que l’application est ouverte.',
  unsupported: 'Ce navigateur ne prend pas en charge les notifications. Essayez Chrome ou installez l’application.',
  ios_install: 'Sur iPhone : touchez « Partager » puis « Sur l’écran d’accueil », ouvrez l’app installée et revenez ici.',
  denied: 'Notifications bloquées. Autorisez-les dans les réglages du navigateur pour ce site.',
  enabled: 'Actives sur cet appareil, même application fermée.',
  available: 'Recevez une alerte instantanée sur cet appareil, même application fermée.',
};

// Réglages des canaux d'alerte du donneur (push, SMS, WhatsApp)
export default function AlertSettings() {
  const [prefs, setPrefs] = useState(null);
  const [push, setPush] = useState(pushState());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => { api('/donor/alerts').then(setPrefs).catch(() => {}); }, []);

  const flash = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg(null), 5000); };

  const togglePush = async () => {
    setBusy(true);
    try {
      if (push === 'enabled') {
        await disablePush();
        flash('success', 'Notifications désactivées sur cet appareil');
      } else {
        await enablePush();
        flash('success', 'Notifications activées ✓ Vous serez alerté dès qu’un patient aura besoin de vous.');
      }
    } catch (err) {
      flash('error', err.message);
    } finally {
      setPush(pushState());
      setBusy(false);
    }
  };

  const testPush = async () => {
    setBusy(true);
    try {
      const r = await api('/donor/push/test', { method: 'POST' });
      flash('success', r.message);
    } catch (err) {
      flash('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const setPref = async (key, value) => {
    const prev = prefs;
    setPrefs({ ...prefs, [key]: value });
    try {
      const r = await api('/donor/alerts', { method: 'PUT', body: { [key]: value } });
      setPrefs((p) => ({ ...p, ...r }));
    } catch (err) {
      setPrefs(prev);
      flash('error', err.message);
    }
  };

  const pushOn = push === 'enabled';
  const pushToggleable = push === 'enabled' || push === 'available';

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <h3 style={{ margin: '0 0 4px' }}>Alertes d’urgence</h3>
      <p className="muted" style={{ margin: '0 0 8px', fontSize: 13.5 }}>
        Choisissez comment être prévenu quand un patient compatible a besoin de sang.
      </p>
      {msg && <Alert type={msg.type}>{msg.text}</Alert>}

      <div className="alert-channel">
        <span className="ico"><BellRing size={18} color="var(--red)" /></span>
        <div className="grow">
          <b>Notifications sur ce téléphone</b>
          <small>{PUSH_HINT[push]}</small>
          {pushOn && (
            <button type="button" className="btn btn-sm btn-outline" style={{ marginTop: 8 }} disabled={busy} onClick={testPush}>
              Envoyer une notification de test
            </button>
          )}
        </div>
        <button type="button" className={`switch ${pushOn ? 'on' : ''}`} role="switch" aria-checked={pushOn}
          aria-label="Notifications push" disabled={busy || !pushToggleable} onClick={togglePush} />
      </div>

      <div className="alert-channel">
        <span className="ico"><MessageSquareText size={18} color="var(--blue)" /></span>
        <div className="grow">
          <b>SMS</b>
          <small>
            {prefs && !prefs.has_phone
              ? 'Ajoutez votre numéro de téléphone ci-dessous pour recevoir les SMS.'
              : 'Si la notification n’arrive pas, et toujours pour les urgences immédiates.'}
          </small>
        </div>
        <button type="button" className={`switch ${prefs?.sms_alerts ? 'on' : ''}`} role="switch" aria-checked={Boolean(prefs?.sms_alerts)}
          aria-label="Alertes SMS" disabled={!prefs} onClick={() => setPref('sms_alerts', !prefs.sms_alerts)} />
      </div>

      <div className="alert-channel">
        <span className="ico"><MessageCircle size={18} color="var(--green)" /></span>
        <div className="grow">
          <b>WhatsApp</b>
          <small>Recevez aussi chaque alerte sur WhatsApp (même numéro).</small>
        </div>
        <button type="button" className={`switch ${prefs?.whatsapp_alerts ? 'on' : ''}`} role="switch" aria-checked={Boolean(prefs?.whatsapp_alerts)}
          aria-label="Alertes WhatsApp" disabled={!prefs} onClick={() => setPref('whatsapp_alerts', !prefs.whatsapp_alerts)} />
      </div>
    </div>
  );
}
