/** What the little screen shows. Lines hold about 23 characters, like the real handset. */
export interface PhoneScreen {
  lines: string[];
  /** Index of the line shown as selected. */
  selected?: number;
  /** What has been typed so far, in the reply box. */
  input?: string;
  /** Before the call: the code being dialled, in large type. */
  dialling?: string;
}

export const MAIN_MENU: PhoneScreen = {
  lines: ["Welcome back", "1. Check balance", "2. Send money", "3. Receive money", "4. Transaction history", "5. My wallet address", "6. Account settings"],
  selected: 2,
};

const KEYS: [string, string][] = [
  ["1", ""], ["2", "abc"], ["3", "def"],
  ["4", "ghi"], ["5", "jkl"], ["6", "mno"],
  ["7", "pqrs"], ["8", "tuv"], ["9", "wxyz"],
  ["*", ""], ["0", "+"], ["#", ""],
];

/**
 * A basic candybar phone showing one of the app's real screens. Light from the upper left:
 * each form has a lit edge, a base and a shadow plane.
 */
export function FeaturePhone({ className = "", screen = MAIN_MENU, pressed }: {
  className?: string;
  screen?: PhoneScreen;
  /** The key lit up as if a finger were on it. */
  pressed?: string;
}) {
  return (
    <svg viewBox="38 14 254 594" className={className} role="img" aria-label="A basic mobile phone running the Sauki menu">
      <defs>
        <linearGradient id="fp-body" x1="0" x2="1">
          <stop offset="0" stopColor="#3a3c3f" />
          <stop offset="1" stopColor="#17181a" />
        </linearGradient>
        <linearGradient id="fp-lcd" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#d9e3cf" />
          <stop offset="1" stopColor="#b9c7a8" />
        </linearGradient>
        <linearGradient id="fp-key" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a4c50" />
          <stop offset="1" stopColor="#2b2c2f" />
        </linearGradient>
        <clipPath id="fp-clip">
          <rect x="40" y="16" width="250" height="590" rx="52" />
        </clipPath>
      </defs>

      {/* body, shadow plane, lit edge */}
      <rect x="40" y="16" width="250" height="590" rx="52" fill="url(#fp-body)" />
      <g clipPath="url(#fp-clip)">
        <rect x="262" y="0" width="40" height="640" fill="#0b0c0d" opacity="0.55" />
        <rect x="40" y="0" width="5" height="640" fill="#fff" opacity="0.12" />
      </g>
      <rect x="40.5" y="16.5" width="249" height="589" rx="51.5" fill="none" stroke="#000" strokeOpacity="0.5" />

      {/* earpiece */}
      <rect x="140" y="42" width="50" height="7" rx="3.5" fill="#0a0a0b" />

      {/* screen bezel + LCD */}
      <rect x="64" y="66" width="202" height="214" rx="12" fill="#0a0a0b" />
      <rect x="74" y="76" width="182" height="194" rx="4" fill="url(#fp-lcd)" />
      <g fontFamily="var(--font-plex-mono), ui-monospace, monospace" fontSize="12.2" fill="#1c2414">
        <text x="84" y="96" fontSize="10" opacity="0.65">NG Mobile</text>
        <text x="246" y="96" fontSize="10" opacity="0.65" textAnchor="end">▂▄▆</text>
        {screen.dialling !== undefined ? (
          <text x="165" y="182" fontSize="24" fontWeight="600" textAnchor="middle">
            {screen.dialling}
          </text>
        ) : (
          screen.lines.map((line, i) => (
            <g key={i}>
              {i === screen.selected && <rect x="80" y={102 + i * 19.5} width="170" height="18" fill="#1c2414" />}
              <text x="84" y={115 + i * 19.5} fontWeight={i === 0 ? 600 : 400} fill={i === screen.selected ? "#d9e3cf" : undefined}>
                {line}
              </text>
            </g>
          ))
        )}
        {screen.input !== undefined && (
          <>
            <rect x="80" y="222" width="170" height="23" fill="none" stroke="#1c2414" />
            <text x="87" y="238" fontSize="13.5" fontWeight="600">{screen.input}_</text>
          </>
        )}
        <text x="85" y="262" fontSize="10.5" opacity="0.7">{screen.dialling === undefined ? "Reply" : "Call"}</text>
        <text x="246" y="262" fontSize="10.5" opacity="0.7" textAnchor="end">Back</text>
      </g>

      {/* soft keys + navigation pad */}
      <rect x="64" y="300" width="62" height="26" rx="13" fill="url(#fp-key)" />
      <rect x="204" y="300" width="62" height="26" rx="13" fill="url(#fp-key)" />
      <circle cx="165" cy="322" r="30" fill="url(#fp-key)" stroke="#000" strokeOpacity="0.4" />
      <circle cx="165" cy="322" r="13" fill="#1f2022" />
      <rect x="64" y="338" width="62" height="24" rx="12" fill="url(#fp-key)" />
      <path d="M86 350h18" stroke="#9fd1a0" strokeWidth="3" strokeLinecap="round" />
      <rect x="204" y="338" width="62" height="24" rx="12" fill="url(#fp-key)" />
      <path d="M226 350h18" stroke="var(--signal)" strokeWidth="3" strokeLinecap="round" />

      {/* keypad */}
      {KEYS.map(([k, letters], i) => {
        const x = 64 + (i % 3) * 70;
        const y = 380 + Math.floor(i / 3) * 52;
        const down = k === pressed;
        return (
          <g key={k} transform={down ? "translate(0 1.5)" : undefined}>
            <rect x={x} y={y} width="62" height="42" rx="12" fill={down ? "var(--signal)" : "url(#fp-key)"} />
            <rect x={x + 2} y={y + 1} width="58" height="2" rx="1" fill="#fff" opacity="0.12" />
            <text x={x + 31} y={y + 26} textAnchor="middle" fontFamily="var(--font-archivo), Arial, sans-serif" fontSize="17" fontWeight="600" fill="#f2f2f2">
              {k}
            </text>
            {letters && (
              <text x={x + 31} y={y + 37} textAnchor="middle" fontFamily="var(--font-archivo), Arial, sans-serif" fontSize="7.5" fill={down ? "#fff" : "#a9abaf"}>
                {letters}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
