import { Inject, Injectable } from '@nestjs/common';
import type { SeatStatus } from '@cinekart/contracts';
import { bookingSeats, seatBlocks, type Database } from '@cinekart/db';
import { and, eq, inArray } from 'drizzle-orm';
import type Redis from 'ioredis';
import { DB, REDIS } from '../infra/infra.module';
import { holdKeys } from './inventory.keys';

/**
 * Seat availability for a show, merged from three sources:
 *  - Postgres booking_seats (pending → held, confirmed → sold), the source of truth
 *  - Postgres seat_blocks (theater-blocked seats)
 *  - Redis holds (seats in someone's 8-minute checkout window)
 */
@Injectable()
export class InventoryService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async unavailableSeats(
    showId: string,
    allSeatKeys: string[],
    db: Pick<Database, 'select'> = this.db,
  ): Promise<Record<string, Exclude<SeatStatus, 'available'>>> {
    const [booked, blocked, held] = await Promise.all([
      db
        .select({ seatKey: bookingSeats.seatKey, status: bookingSeats.status })
        .from(bookingSeats)
        .where(and(eq(bookingSeats.showId, showId), inArray(bookingSeats.status, ['pending', 'confirmed']))),
      db.select({ seatKey: seatBlocks.seatKey }).from(seatBlocks).where(eq(seatBlocks.showId, showId)),
      allSeatKeys.length
        ? this.redis.mget(allSeatKeys.map((k) => holdKeys.seat(showId, k)))
        : Promise.resolve([] as (string | null)[]),
    ]);

    // Precedence: sold > blocked > held.
    const result: Record<string, Exclude<SeatStatus, 'available'>> = {};
    held.forEach((holdId, i) => {
      if (holdId) result[allSeatKeys[i]!] = 'held';
    });
    for (const b of blocked) result[b.seatKey] = 'blocked';
    for (const b of booked) result[b.seatKey] = b.status === 'confirmed' ? 'sold' : 'held';
    return result;
  }
}
