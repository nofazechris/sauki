import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon: the same asterisk-and-hash mark as icon.svg, full bleed (iOS rounds the corners). */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#e4002b" }}>
        <svg viewBox="0 0 32 32" width="180" height="180">
          <g stroke="#fff" strokeWidth="2.6" strokeLinecap="round" fill="none">
            <path d="M10 7.5v9M6.1 9.75l7.8 4.5M6.1 14.25l7.8-4.5" />
            <path d="M20.5 15.5l-1.6 10M25.5 15.5l-1.6 10M17.5 19h9.5M16.8 22.5h9.5" />
          </g>
        </svg>
      </div>
    ),
    size,
  );
}
