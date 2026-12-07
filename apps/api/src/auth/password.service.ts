import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

// Argon2id, OWASP-recommended minimum: 19 MiB memory, 2 iterations, 1 lane.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

@Injectable()
export class PasswordService {
  /** Hash used when an account does not exist, so "unknown email" costs the same time as "wrong password". */
  private dummyHash: Promise<string> | null = null;

  hash(password: string): Promise<string> {
    return hash(password, OPTIONS);
  }

  /** Returns false (never throws) for a malformed or mismatching hash. */
  async verify(storedHash: string | null | undefined, password: string): Promise<boolean> {
    const target = storedHash ?? (await (this.dummyHash ??= this.hash('cinekart-dummy-password')));
    try {
      const ok = await verify(target, password);
      return ok && storedHash != null;
    } catch {
      return false;
    }
  }
}
