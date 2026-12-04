// Animation « donneur → patient » : le donneur (à gauche) donne son sang,
// les gouttes voyagent dans la tubulure jusqu'au patient (à droite) dont le cœur
// se remet à battre. 100 % SVG + CSS, aucune dépendance.
export default function TransfusionScene({ dark = false, loop = true, className = '' }) {
  const ink = dark ? '#ffffff' : '#12131a';
  const soft = dark ? 'rgba(255,255,255,0.14)' : '#e8e6e1';
  const TUBE = 'M118 150 C 170 70, 290 70, 342 150';
  return (
    <svg
      className={`tx-scene ${loop ? 'loop' : 'once'} ${className}`}
      viewBox="0 0 460 260"
      role="img"
      aria-label="Un donneur donne son sang à un patient qui en a besoin"
    >
      <defs>
        <linearGradient id="txBlood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff5a5f" />
          <stop offset="1" stopColor="#a8141c" />
        </linearGradient>
        <radialGradient id="txGlow">
          <stop offset="0" stopColor="#ff5a5f" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ff5a5f" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* sol */}
      <ellipse cx="96" cy="236" rx="62" ry="7" fill={soft} />
      <ellipse cx="364" cy="236" rx="74" ry="7" fill={soft} />

      {/* --- Donneur --- */}
      <g className="tx-donor">
        <circle cx="96" cy="92" r="24" fill={ink} />
        <path d="M56 232 C 56 170, 72 134, 96 134 C 120 134, 136 170, 136 232 Z" fill={ink} />
        {/* bras tendu vers la tubulure */}
        <path d="M120 152 L 128 150" stroke={ink} strokeWidth="10" strokeLinecap="round" />
        {/* badge goutte */}
        <path className="tx-badge" d="M96 166 C 96 166, 84 180, 84 188 a12 12 0 0 0 24 0 C 108 180, 96 166, 96 166 Z" fill="url(#txBlood)" />
      </g>

      {/* --- Tubulure + gouttes en mouvement --- */}
      <path d={TUBE} fill="none" stroke={soft} strokeWidth="9" strokeLinecap="round" />
      <path className="tx-flow" d={TUBE} fill="none" stroke="url(#txBlood)" strokeWidth="5" strokeLinecap="round" pathLength="100" />
      {[0, 1, 2].map((i) => (
        <circle key={i} className="tx-drop" r="5.5" fill="#ff3b42" style={{ offsetPath: `path('${TUBE}')`, animationDelay: `${0.9 + i * 0.45}s` }} />
      ))}

      {/* --- Patient (allongé, en attente) --- */}
      <g className="tx-patient">
        <rect x="292" y="182" width="148" height="14" rx="7" fill={ink} opacity="0.9" />
        <rect x="300" y="196" width="8" height="38" rx="3" fill={ink} opacity="0.9" />
        <rect x="424" y="196" width="8" height="38" rx="3" fill={ink} opacity="0.9" />
        <circle cx="318" cy="164" r="18" fill={ink} />
        <path d="M336 160 C 360 150, 412 150, 430 160 L 430 182 L 336 182 Z" fill={ink} />
        <path d="M342 154 L 346 150" stroke={ink} strokeWidth="9" strokeLinecap="round" />
      </g>

      {/* --- Cœur du patient qui reprend vie --- */}
      <g className="tx-heart-wrap" transform="translate(382 104)">
        <circle className="tx-heart-glow" r="34" fill="url(#txGlow)" />
        <path
          className="tx-heart"
          d="M0 14 C -18 0, -22 -10, -14 -17 C -8 -22, -2 -19, 0 -13 C 2 -19, 8 -22, 14 -17 C 22 -10, 18 0, 0 14 Z"
          fill="url(#txBlood)"
        />
      </g>
      {/* tracé ECG */}
      <path className="tx-ecg" d="M300 70 L 330 70 L 338 56 L 348 86 L 356 62 L 362 70 L 440 70" fill="none" stroke="#ff3b42" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength="100" />
    </svg>
  );
}
