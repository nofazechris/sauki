import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep the Stellar SDK and DB drivers on the server and out of client bundles.
  serverExternalPackages: ["@stellar/stellar-sdk", "postgres", "@node-rs/argon2", "@electric-sql/pglite", "@google-cloud/kms"],
};

export default nextConfig;
