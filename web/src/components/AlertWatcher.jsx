import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Siren, X } from 'lucide-react';
import { api } from '../api.js';
import { pushState, refreshPushToken } from '../push.js';

const POLL_MS = 30000;
const URGENCY_LABEL = { immediate: 'IMMÉDIAT', urgent: 'URGENT', normal: 'NORMAL' };
const keyOf = (n) => `${n.notification_id}:${n.sent_at}`;

// Alertes « en direct » dans l'espace donneur. Fonctionne sans aucun
// fournisseur externe : l'application interroge le serveur toutes les 30 s
// tant qu'elle est ouverte et affiche une bannière (+ vibration) à chaque
// nouvelle urgence. Quand le push FCM est actif, c'est lui qui prévient le
// donneur application fermée ; cette bannière complète au premier plan.
export function useDonorAlerts() {
  const [active, setActive] = useState(0);
  const [fresh, setFresh] = useState(null);
  const seen = useRef(null);

  const check = useCallback(async () => {
    let items;
    try {
      items = await api('/donor/notifications');
    } catch {
      return;
    }
    const open = items.filter((n) => n.notification_status === 'sent' && n.request_status === 'active');
    setActive(open.length);
    const keys = new Set(open.map(keyOf));
    if (seen.current) {
      const novel = open.filter((n) => !seen.current.has(keyOf(n)));
      if (novel.length) {
        const n = novel[0];
        setFresh(n);
        navigator.vibrate?.([300, 120, 300]);
        // Notification système si l'onglet est en arrière-plan et que le push n'est pas actif
        if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted' && pushState() !== 'enabled') {
          navigator.serviceWorker?.ready.then((reg) =>
            reg.showNotification(`Besoin de sang ${n.blood_group} — ${URGENCY_LABEL[n.urgency] || ''}`, {
              body: `${n.hospital_name || 'Hôpital'} — pouvez-vous donner ?`,
              icon: '/icon.svg',
              tag: `request-${n.request_id}`,
              data: { url: '/donneur/urgences' },
            })
          ).catch(() => {});
        }
      }
      keys.forEach((k) => seen.current.add(k));
    } else {
      seen.current = keys;
    }
  }, []);

  useEffect(() => {
    refreshPushToken();
    check();
    const id = setInterval(() => document.visibilityState === 'visible' && check(), POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [check]);

  return { active, fresh, dismiss: () => setFresh(null), refresh: check };
}

export function AlertBanner({ alert, onClose }) {
  const navigate = useNavigate();
  if (!alert) return null;
  return (
    <div className={`live-alert ${alert.urgency}`} role="alert">
      <Siren size={22} className="live-alert-ico" />
      <div className="grow">
        <b>Nouvelle urgence : sang {alert.blood_group}</b>
        <small>{alert.hospital_name || 'Hôpital'}{alert.hospital_wilaya ? ` · ${alert.hospital_wilaya}` : ''} — {URGENCY_LABEL[alert.urgency]}</small>
      </div>
      <button className="btn btn-sm btn-white" onClick={() => { onClose(); navigate('/donneur/urgences'); }}>Voir</button>
      <button className="live-alert-close" aria-label="Fermer" onClick={onClose}><X size={16} /></button>
    </div>
  );
}
