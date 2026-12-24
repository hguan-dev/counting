// A clear acrylic dealing shoe seen from the front corner: black faceplate
// with the thumb slot at the lower left, the pack leaning on it, and the
// weighted roller pushing from behind. The side walls are see-through, so the
// pack is a rough read of how much is left.
const LENGTH = 96;
const WIDTH = 40;
const HEIGHT = 32;
// How far the faceplate leans back over its height.
const LEAN = 20;
const CARD_HEIGHT = 28;
const PACK_MAX = 58;
const INSET = 3;

const ORIGIN = [12, 70];
const AXIS_X = [0.78, -0.3];
const AXIS_Y = [0.5, 0.34];

// Shoe space (x along the length from the front, y across, z up) to the page.
const project = (x, y, z) => [
  ORIGIN[0] + x * AXIS_X[0] + y * AXIS_Y[0],
  ORIGIN[1] + x * AXIS_X[1] + y * AXIS_Y[1] - z
];
const at = (x, y, z) => project(x, y, z).map(n => n.toFixed(1)).join(',');
const poly = (...corners) => corners.map(corner => at(...corner)).join(' ');
// A point on the faceplate: u across it, v from the base (0) to the top (1).
const face = (u, v) => [LEAN * v, WIDTH * u, HEIGHT * v];
// A card standing `t` behind the faceplate, at height z.
const lean = (t, z) => t + (LEAN / HEIGHT) * z;

// As at a real table, the cut card stays buried in the pack. It only shows
// once it has been dealt out, lying beside the shoe for the last hand.
export default function DealerShoe({ remainingFraction, cutReached = false }) {
  const remaining = Math.min(1, Math.max(0, remainingFraction));
  const pack = Math.max(1.2, remaining * PACK_MAX);
  const near = WIDTH - INSET;
  const far = INSET;
  const top = CARD_HEIGHT;

  const edgeCount = Math.max(1, Math.round(pack / 1.7));
  let edges = '';
  for (let i = 1; i < edgeCount; i += 1) {
    const t = (i * pack) / edgeCount;
    edges += `M${at(lean(t, 0), near, 0)} L${at(lean(t, top), near, top)} L${at(lean(t, top), far, top)} `;
  }

  const wall = y => poly([0, y, 0], [LEAN, y, HEIGHT], [LENGTH, y, HEIGHT], [LENGTH, y, 0]);
  const roller = pack + 11;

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
        <svg viewBox="0 0 116 96" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="shoe-glass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="rgba(255,255,255,0.20)" />
              <stop offset="0.5" stopColor="rgba(255,255,255,0.04)" />
              <stop offset="1" stopColor="rgba(255,255,255,0.10)" />
            </linearGradient>
          </defs>

          <ellipse cx="60" cy="80" rx="50" ry="10" fill="rgba(0,0,0,0.32)" />

          {/* base plate, with the lip the cards slide out over */}
          <polygon
            points={poly([-10, 0, -3], [-10, WIDTH, -3], [LENGTH, WIDTH, -3], [LENGTH, WIDTH, 0], [LENGTH, 0, 0], [-10, 0, 0])}
            fill="#08090a"
          />
          <polygon
            points={poly([-10, 0, 0], [-10, WIDTH, 0], [LENGTH, WIDTH, 0], [LENGTH, 0, 0])}
            fill="#1d1f23"
            stroke="rgba(232,197,106,0.4)"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />

          {/* far wall and smoked back wall */}
          <polygon points={wall(0)} fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.22)" strokeWidth="0.6" />
          <polygon
            points={poly([LENGTH, 0, 0], [LENGTH, WIDTH, 0], [LENGTH, WIDTH, HEIGHT], [LENGTH, 0, HEIGHT])}
            fill="rgba(14,16,19,0.5)"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="0.6"
          />

          {/* roller weight behind the pack */}
          <path
            d={`M${at(roller, far, 6)} L${at(roller, near, 6)}`}
            stroke="#565a61"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <circle cx={project(roller, near, 6)[0]} cy={project(roller, near, 6)[1]} r="5.6" fill="#7b8088" stroke="#2c2e32" strokeWidth="0.8" />
          <circle cx={project(roller, near, 6)[0]} cy={project(roller, near, 6)[1]} r="1.6" fill="#2c2e32" />

          {/* the pack: card edges on the near side and along the top */}
          <polygon
            points={poly([0, near, 0], [pack, near, 0], [lean(pack, top), near, top], [lean(0, top), near, top])}
            fill="#efe9d6"
          />
          <polygon
            points={poly([lean(0, top), far, top], [lean(pack, top), far, top], [lean(pack, top), near, top], [lean(0, top), near, top])}
            fill="#fbf8ec"
          />
          <path d={edges} fill="none" stroke="#b3ab90" strokeWidth="0.45" />

          {/* clear near wall and open top rim */}
          <polygon points={wall(WIDTH)} fill="url(#shoe-glass)" stroke="rgba(255,255,255,0.55)" strokeWidth="0.8" strokeLinejoin="round" />
          <polygon
            points={poly([58, WIDTH, HEIGHT - 3], [68, WIDTH, HEIGHT - 3], [56, WIDTH, 3], [46, WIDTH, 3])}
            fill="rgba(255,255,255,0.09)"
          />
          <polygon
            points={poly([LEAN, 0, HEIGHT], [LEAN, WIDTH, HEIGHT], [LENGTH, WIDTH, HEIGHT], [LENGTH, 0, HEIGHT])}
            fill="rgba(255,255,255,0.04)"
            stroke="rgba(255,255,255,0.4)"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />

          {/* next card on the lip */}
          <polygon
            points={poly([-8, 5, 0.6], [-8, WIDTH - 5, 0.6], [3, WIDTH - 5, 0.6], [3, 5, 0.6])}
            fill="#173d80"
            stroke="#f8f7ef"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />

          {/* faceplate with the thumb slot */}
          <polygon
            points={poly(face(0, 0), face(1, 0), face(1, 1), face(0, 1))}
            fill="#121316"
            stroke="rgba(232,197,106,0.55)"
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
          <polygon
            points={poly(face(0.26, 0), face(0.26, 0.32), face(0.34, 0.45), face(0.5, 0.5), face(0.66, 0.45), face(0.74, 0.32), face(0.74, 0))}
            fill="#1f4f9f"
            stroke="#f8f7ef"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
        </svg>
      </i>
      <span>{cutReached ? 'Last hand' : 'Shoe'}</span>
    </div>
  );
}
