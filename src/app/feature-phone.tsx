const MENU = ["Welcome back", "1. Check balance", "2. Send money", "3. Receive money", "4. Transaction history", "5. My wallet address", "6. Account settings"];
const KEYS: [string, string][] = [
  ["1", ""], ["2", "abc"], ["3", "def"],
  ["4", "ghi"], ["5", "jkl"], ["6", "mno"],
  ["7", "pqrs"], ["8", "tuv"], ["9", "wxyz"],
  ["*", ""], ["0", "+"], ["#", ""],
];

/**
 * A basic candybar phone showing the app's real main menu. Light from the upper left:
 * each form has a lit edge, a base and a shadow plane, and the phone casts a flat shadow.
 */
export function FeaturePhone({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 340 640" className={className} role="img" aria-label="A basic mobile phone showing the Sauki main menu">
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

      {/* cast shadow */}
      <path d="M78 612 C 150 640, 300 636, 332 600 L 300 570 L 90 590 Z" fill="#000" opacity="0.13" />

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
        {MENU.map((line, i) =>
          i === 2 ? (
            <g key={line}>
              <rect x="80" y={102 + i * 21} width="170" height="19" fill="#1c2414" />
              <text x="85" y={116 + i * 21} fill="#d9e3cf">{line}</text>
            </g>
          ) : (
            <text key={line} x="85" y={116 + i * 21} fontWeight={i === 0 ? 600 : 400}>
              {line}
            </text>
          ),
        )}
        <text x="85" y="262" fontSize="10.5" opacity="0.7">Reply</text>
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
        return (
          <g key={k}>
            <rect x={x} y={y} width="62" height="42" rx="12" fill="url(#fp-key)" />
            <rect x={x + 2} y={y + 1} width="58" height="2" rx="1" fill="#fff" opacity="0.12" />
            <text x={x + 31} y={y + 26} textAnchor="middle" fontFamily="var(--font-archivo), Arial, sans-serif" fontSize="17" fontWeight="600" fill="#f2f2f2">
              {k}
            </text>
            {letters && (
              <text x={x + 31} y={y + 37} textAnchor="middle" fontFamily="var(--font-archivo), Arial, sans-serif" fontSize="7.5" fill="#a9abaf">
                {letters}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
