/**
 * Redis key scheme for seat holds. The `{showId}` hash tag keeps every key of one show in the
 * same Redis Cluster slot, so the multi-seat Lua hold script stays atomic if we ever shard.
 */
export const holdKeys = {
  /** Value: holdId. TTL = hold duration. */
  seat: (showId: string, seatKey: string) => `hold:{${showId}}:seat:${seatKey}`,
  /** Value: JSON { userId, seatKeys }. Same TTL as its seats. */
  hold: (showId: string, holdId: string) => `hold:{${showId}}:id:${holdId}`,
};
