import "server-only";
import { AuthService } from "@/server/auth/auth-service";
import { PinService } from "@/server/auth/pin-service";
import { SessionService } from "@/server/auth/sessions";
import { getConfig } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { createSigners } from "@/server/signing";
import { HorizonGateway } from "@/server/stellar/gateway";
import { RegistrationService } from "@/server/users/registration";
import { UserRepository } from "@/server/users/user-repository";
import { WalletProvisioningService } from "@/server/wallets/provisioning";
import { BalanceService } from "@/server/balances/balance-service";
import { HistoryService } from "@/server/history/history-service";
import { DepositMonitor } from "@/server/deposits/deposit-monitor";
import { AccessPolicy } from "@/server/beta/access";
import { PaymentService } from "@/server/payments/payment-service";
import { WaitingPayments } from "@/server/payments/waiting-payments";
import { UssdEngine } from "@/server/ussd/engine";
import { keepAlive } from "@/server/after-response";

/**
 * Composition root. Route handlers (USSD webhook, simulator, health) get services from here,
 * so the simulator and the real gateway always share the same implementations.
 */
async function build() {
  const config = getConfig();
  const db = await getDb();
  const gateway = new HorizonGateway(config.stellar);
  const signers = createSigners(db, config);
  const users = new UserRepository(db);
  const pins = new PinService(db, config.pin);
  const sessions = new SessionService(db, config.ussd.sessionTtlSeconds);
  const provisioning = new WalletProvisioningService({
    db,
    gateway,
    walletSigner: signers.wallet,
    platformSigner: signers.platform,
    startingBalanceXlm: config.wallet.startingBalanceXlm,
  });
  const access = new AccessPolicy(config.access);
  const waiting = config.sendToNewNumbers
    ? new WaitingPayments({ db, gateway, walletSigner: signers.wallet, platformSigner: signers.platform })
    : undefined;
  const registration = new RegistrationService({
    db,
    pins,
    users,
    provisioning,
    access,
    walletWaitMs: config.ussd.walletWaitMs,
    keepAlive,
    ...(waiting && { onWalletReady: (userId: string) => waiting.claimFor(userId) }),
  });
  const auth = new AuthService(db, users, pins, sessions);
  const balances = new BalanceService(gateway);
  const history = new HistoryService(db);
  const payments = new PaymentService({
    db,
    gateway,
    walletSigner: signers.wallet,
    platformSigner: signers.platform,
    balances,
    trustlines: provisioning,
    ...(waiting && { waiting }),
    limits: config.limits,
  });
  const deposits = new DepositMonitor({ db, gateway, platformPublicKey: signers.platform.publicKey });
  const engine = new UssdEngine({
    sessions,
    auth,
    registration,
    pins,
    users,
    balances,
    history,
    payments,
    deposits,
    access,
    ...(waiting && { waiting }),
    pinPolicy: config.pin,
    network: config.stellar.network,
  });
  return {
    config,
    engine,
    waiting,
    payments,
    deposits,
    balances,
    history,
    gateway,
    users,
    pins,
    sessions,
    provisioning,
    registration,
    auth,
  };
}

type Services = Awaited<ReturnType<typeof build>>;
const globalServices = globalThis as unknown as { __services?: Promise<Services> };

export function getServices(): Promise<Services> {
  globalServices.__services ??= build().catch((err: unknown) => {
    globalServices.__services = undefined; // allow a retry after e.g. a fixed env var
    throw err;
  });
  return globalServices.__services;
}
