// A dealing shoe in profile: the back wall on the right, the slanted faceplate
// on the left with the next card showing at the lip. The pack leans on the
// faceplate behind smoked acrylic, pushed forward by the roller, so how much
// is left is a rough read at best.
const PACK_MAX = 50;
const PACK_HEIGHT = 40;
// Horizontal run of the faceplate per unit of height.
const SLANT = 0.714;

// As at a real table, the cut card stays buried in the pack. It only shows
// once it has been dealt out, lying beside the shoe for the last hand.
export default function DealerShoe({ remainingFraction, cutReached = false }) {
  const remaining = Math.min(1, Math.max(0, remainingFraction));
  const pack = Math.max(1.5, remaining * PACK_MAX);

  return (
    <div
      className={`dealer-shoe ${cutReached ? 'is-cut-out' : ''}`}
      role="img"
      aria-label={cutReached
        ? 'Dealing shoe. The cut card is out, so this is the last hand before the shuffle.'
        : `Dealing shoe about ${Math.round(remaining * 100)} percent full`}
    >
      {cutReached && <em className="dealer-shoe-cutcard" aria-hidden="true" />}
      <i>
        <svg viewBox="0 0 120 84" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="shoe-body" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#3a3d42" />
              <stop offset="0.5" stopColor="#1b1d21" />
              <stop offset="1" stopColor="#0c0d0f" />
            </linearGradient>
            <linearGradient id="shoe-window" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="rgba(255,255,255,0.20)" />
              <stop offset="0.45" stopColor="rgba(255,255,255,0.03)" />
              <stop offset="1" stopColor="rgba(0,0,0,0.25)" />
            </linearGradient>
            <pattern id="shoe-cards" width="3.2" height="8" patternUnits="userSpaceOnUse">
              <rect width="3.2" height="8" fill="#f3eedd" />
              <rect x="2.4" width="0.8" height="8" fill="#c4bca0" />
            </pattern>
            <clipPath id="shoe-inside">
              <path d="M27 66 L54.5 27 H104 V66 Z" />
            </clipPath>
          </defs>

          <ellipse cx="62" cy="76" rx="54" ry="5" fill="rgba(0,0,0,0.38)" />

          {/* body: base, back wall, flat top, slanted faceplate, front lip */}
          <path
            d="M8 71 Q8 64 15 63 L21 62 L50 21 Q52 18 56 18 H106 Q111 18 111 23 V68 Q111 72 107 72 H12 Q8 72 8 71 Z"
            fill="url(#shoe-body)"
            stroke="rgba(232,197,106,0.45)"
            strokeWidth="1"
          />

          {/* the pack and the roller behind it, seen through the side */}
          <g clipPath="url(#shoe-inside)">
            <rect x="24" y="24" width="84" height="44" fill="#0a0b0d" />
            <g transform={`translate(27 66) matrix(1 0 ${-SLANT} 1 0 0)`}>
              <rect
                className="dealer-shoe-pack"
                x="0"
                y={-PACK_HEIGHT}
                height={PACK_HEIGHT}
                width={pack}
                style={{ width: `${pack}px` }}
                fill="url(#shoe-cards)"
              />
            </g>
            <g className="dealer-shoe-roller" style={{ transform: `translateX(${pack}px)` }}>
              <path d="M27 66 L55.5 26 H63 L40 66 Z" fill="#4b4f56" />
              <circle cx="45" cy="59" r="6.5" fill="#6d727a" stroke="#2a2c30" strokeWidth="1" />
              <circle cx="45" cy="59" r="2" fill="#2a2c30" />
            </g>
            <rect x="24" y="24" width="84" height="44" fill="rgba(12,13,15,0.2)" />
          </g>
          <path d="M27 66 L54.5 27 H104 V66 Z" fill="url(#shoe-window)" stroke="rgba(255,255,255,0.14)" strokeWidth="0.8" />

          {/* next card at the mouth */}
          <path d="M12 66 L22 63.5 L26.5 66.5 L16 69.5 Z" fill="#173d80" stroke="#f8f7ef" strokeWidth="1.1" strokeLinejoin="round" />

          {/* faceplate edge and top highlight */}
          <path d="M21 62 L50 21" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M57 20.5 H104" stroke="rgba(255,255,255,0.22)" strokeWidth="1" strokeLinecap="round" />
        </svg>
      </i>
      <span>{cutReached ? 'Last hand' : 'Shoe'}</span>
    </div>
  );
}
