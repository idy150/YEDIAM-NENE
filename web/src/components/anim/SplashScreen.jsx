import { useEffect, useState } from 'react';
import TransfusionScene from './TransfusionScene.jsx';

const KEY = 'yn_splash_seen';
const SCENE_1 = 2400; // goutte → poche
const SCENE_2 = 2900; // donneur → patient

// Écran d'ouverture animé, affiché une fois par session.
// Scène 1 : une goutte tombe et remplit une poche de sang.
// Scène 2 : le donneur transmet son sang au patient.
export default function SplashScreen() {
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [phase, setPhase] = useState(() => {
    // ?intro dans l'URL force l'animation (lien « Revoir l'animation »)
    const forced = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('intro');
    if (forced) return 'bag';
    try { return sessionStorage.getItem(KEY) || reduce ? 'done' : 'bag'; } catch { return 'bag'; }
  });

  useEffect(() => {
    if (phase === 'done') return undefined;
    try { sessionStorage.setItem(KEY, '1'); } catch { /* navigation privée */ }
    const t1 = setTimeout(() => setPhase('give'), SCENE_1);
    const t2 = setTimeout(() => setPhase('leaving'), SCENE_1 + SCENE_2);
    const t3 = setTimeout(() => setPhase('done'), SCENE_1 + SCENE_2 + 600);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);

  useEffect(() => {
    if (phase === 'done') return undefined;
    const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter') setPhase('done'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  if (phase === 'done') return null;

  return (
    <div className={`splash ${phase === 'leaving' ? 'leaving' : ''}`} role="dialog" aria-label="Bienvenue sur YEDIAM NENE">
      <div className="splash-glow" />

      <div className={`splash-stage ${phase === 'bag' ? 'show' : 'hide'}`}>
        <svg className="bag-scene" viewBox="0 0 200 260" aria-hidden="true">
          <defs>
            <linearGradient id="spBlood" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff4d53" />
              <stop offset="1" stopColor="#9e1219" />
            </linearGradient>
            <clipPath id="spBagClip">
              <path d="M52 86 Q52 70 68 70 L132 70 Q148 70 148 86 L148 206 Q148 226 128 226 L72 226 Q52 226 52 206 Z" />
            </clipPath>
          </defs>
          {/* attache + tube */}
          <rect x="92" y="50" width="16" height="22" rx="4" fill="rgba(255,255,255,0.55)" />
          <path d="M100 226 L100 252" stroke="rgba(255,255,255,0.35)" strokeWidth="5" strokeLinecap="round" />
          {/* poche */}
          <g clipPath="url(#spBagClip)">
            <rect x="40" y="60" width="120" height="180" fill="rgba(255,255,255,0.06)" />
            <g className="bag-fill">
              <path className="bag-wave" d="M-40 0 Q -20 -8 0 0 T 40 0 T 80 0 T 120 0 T 160 0 T 200 0 T 240 0 L 240 200 L -40 200 Z" fill="url(#spBlood)" />
            </g>
          </g>
          <path d="M52 86 Q52 70 68 70 L132 70 Q148 70 148 86 L148 206 Q148 226 128 226 L72 226 Q52 226 52 206 Z" fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="4" />
          {/* graduations */}
          {[110, 140, 170, 200].map((y) => <path key={y} d={`M134 ${y} L146 ${y}`} stroke="rgba(255,255,255,0.45)" strokeWidth="2" />)}
          {/* étiquette */}
          <rect className="bag-label" x="66" y="120" width="56" height="34" rx="8" fill="#fff" />
          <text className="bag-label" x="94" y="143" textAnchor="middle" fontSize="16" fontWeight="900" fill="#d7262e" fontFamily="Inter, system-ui, sans-serif">YN</text>
          {/* goutte qui tombe */}
          <path className="fall-drop" d="M100 0 C 100 0, 88 16, 88 24 a12 12 0 0 0 24 0 C 112 16, 100 0, 100 0 Z" fill="url(#spBlood)" />
          {/* éclaboussure */}
          <circle className="splash-ring" cx="100" cy="92" r="10" fill="none" stroke="#ff4d53" strokeWidth="3" />
        </svg>
      </div>

      <div className={`splash-stage ${phase === 'give' || phase === 'leaving' ? 'show' : 'hide'}`}>
        {phase !== 'bag' && <TransfusionScene dark loop={false} className="splash-tx" />}
      </div>

      <div className="splash-text">
        <div className="splash-brand">YEDIAM NENE</div>
        <div className="splash-tag">
          <span className={phase === 'bag' ? 'on' : ''}>Un geste simple.</span>
          <span className={phase !== 'bag' ? 'on' : ''}>Une vie sauvée.</span>
        </div>
      </div>

      <button className="splash-skip" onClick={() => setPhase('done')}>Passer</button>
    </div>
  );
}
