import { TIER_COLORS } from '@cinekart/theater3d/tiers';
import type { SeatType } from '@cinekart/seat-geometry';

/** Categorical colours (dark-surface steps) plus a glyph, so seat types never rely on colour alone. */
export const SEAT_STYLE: Record<SeatType, { label: string; color: string; glyph: string }> = {
  standard: { label: 'Standard', color: TIER_COLORS.standard, glyph: 'S' },
  premium: { label: 'Premium', color: TIER_COLORS.premium, glyph: 'P' },
  recliner: { label: 'Recliner', color: TIER_COLORS.recliner, glyph: 'R' },
  couple: { label: 'Couple', color: TIER_COLORS.couple, glyph: 'C' },
  wheelchair: { label: 'Wheelchair', color: TIER_COLORS.wheelchair, glyph: 'W' },
  companion: { label: 'Companion', color: TIER_COLORS.companion, glyph: '+' },
};
export const SEAT_ORDER: SeatType[] = ['standard', 'premium', 'recliner', 'couple', 'wheelchair', 'companion'];
