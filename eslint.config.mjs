import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const signingInternals = [
  {
    group: [
      "@/server/signing/dev-signer",
      "@/server/signing/crypto",
      "@/server/signing/platform",
      "@/server/config/secrets",
    ],
    message: "Import signing through '@/server/signing' only; key material stays in the signing module.",
  },
];
const pinProof = {
  group: ["@/server/auth/pin-proof"],
  message: "PIN proofs are minted by PinService only. Use the auth service API.",
};

const config = [
  {
    ignores: ["node_modules/**", ".next/**", "drizzle/**", "next-env.d.ts", "video/**", "**/._*"],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  // Key material and PIN proofs are reachable only from the modules that own them.
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    ignores: ["src/server/signing/**", "src/server/auth/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [...signingInternals, pinProof] }] },
  },
  {
    files: ["src/server/auth/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: signingInternals }] },
  },
];

export default config;
