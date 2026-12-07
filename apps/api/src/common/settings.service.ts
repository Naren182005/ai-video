import { Inject, Injectable } from '@nestjs/common';
import type { SettingRow } from '@cinekart/contracts';
import { platformSettings, type Database } from '@cinekart/db';
import { eq } from 'drizzle-orm';
import { DB } from '../infra/infra.module';

type Key = SettingRow['key'];
export const SETTING_DEFS: Record<Key, Omit<SettingRow, 'key' | 'value'> & { default: number }> = {
  convenienceFeePaise: { label: 'Convenience fee per ticket', description: 'Charged to the customer on top of the ticket price (before GST).', unit: 'paise', min: 0, max: 20_000, default: 3_000 },
  defaultCommissionBps: { label: 'Default platform commission', description: 'Share of the ticket price CineKart keeps. A partner can have its own rate.', unit: 'bps', min: 0, max: 3_000, default: 800 },
  seatHoldMinutes: { label: 'Seat hold time', description: 'How long selected seats stay reserved while the customer pays.', unit: 'minutes', min: 3, max: 20, default: 8 },
  maxSeatsPerBooking: { label: 'Max seats per booking', description: 'The most seats one customer can book at once.', unit: 'count', min: 1, max: 20, default: 10 },
};

@Injectable()
export class SettingsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async all(): Promise<SettingRow[]> {
    const rows = await this.db.select().from(platformSettings);
    const stored = new Map(rows.map((r) => [r.key, r.value as number]));
    return (Object.keys(SETTING_DEFS) as Key[]).map((key) => {
      const { default: dflt, ...def } = SETTING_DEFS[key];
      return { key, ...def, value: stored.get(key) ?? dflt };
    });
  }

  async get(key: Key): Promise<number> {
    const [row] = await this.db.select().from(platformSettings).where(eq(platformSettings.key, key));
    return (row?.value as number | undefined) ?? SETTING_DEFS[key].default;
  }

  async set(key: Key, value: number, userId: string): Promise<void> {
    await this.db
      .insert(platformSettings)
      .values({ key, value, updatedBy: userId })
      .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedBy: userId, updatedAt: new Date() } });
  }
}
