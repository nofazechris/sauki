import { eq } from "drizzle-orm";
import { users, wallets, type User, type Wallet } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";

/** Phone-number and id lookups. Callers pass E.164 numbers from `normalizePhoneNumber`. */
export class UserRepository {
  constructor(private readonly db: AppDatabase) {}

  async findByPhone(e164: string): Promise<User | null> {
    const [u] = await this.db.select().from(users).where(eq(users.phoneNumber, e164)).limit(1);
    return u ?? null;
  }

  async findById(id: string): Promise<User | null> {
    const [u] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return u ?? null;
  }

  async findWallet(userId: string): Promise<Wallet | null> {
    const [w] = await this.db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    return w ?? null;
  }
}
