import "server-only";
import { loadProcessEnv, type AppSecrets } from "@/server/config/env";

/**
 * Key material accessor. ESLint forbids importing this file outside `src/server/signing/`,
 * so ordinary application code cannot reach private keys or the signer master key.
 */
export function getSecrets(): AppSecrets {
  return loadProcessEnv().secrets;
}
