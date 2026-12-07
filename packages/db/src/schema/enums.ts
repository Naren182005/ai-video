import { pgEnum } from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', ['customer', 'partner_staff', 'admin']);
export const userStatus = pgEnum('user_status', ['active', 'blocked', 'deleted']);

export const partnerStatus = pgEnum('partner_status', ['pending_kyc', 'under_review', 'active', 'suspended']);
export const partnerStaffRole = pgEnum('partner_staff_role', ['owner', 'manager', 'cashier', 'scanner']);

export const adminRole = pgEnum('admin_role', ['super_admin', 'ops', 'finance', 'support', 'content']);

export const seatType = pgEnum('seat_type', [
  'standard',
  'premium',
  'recliner',
  'couple',
  'wheelchair',
  'companion',
]);

export const showStatus = pgEnum('show_status', ['scheduled', 'on_sale', 'sold_out', 'cancelled', 'completed']);
export const movieStatus = pgEnum('movie_status', ['draft', 'coming_soon', 'now_showing', 'archived']);
export const mediaKind = pgEnum('media_kind', ['poster', 'backdrop', 'trailer', 'still']);
export const transcodeStatus = pgEnum('transcode_status', ['pending', 'processing', 'ready', 'failed']);

export const bookingStatus = pgEnum('booking_status', [
  'pending_payment',
  'confirmed',
  'expired',
  'failed',
  'cancelled',
  'refunded',
]);
/** Mirrors the parent booking so a partial unique index can guard seats against double-booking. */
export const bookingSeatStatus = pgEnum('booking_seat_status', ['pending', 'confirmed', 'released']);
export const bookingChannel = pgEnum('booking_channel', ['web', 'app', 'box_office']);

export const paymentStatus = pgEnum('payment_status', ['created', 'authorized', 'captured', 'failed']);
export const refundStatus = pgEnum('refund_status', ['requested', 'processing', 'processed', 'failed']);

export const discountType = pgEnum('discount_type', ['flat', 'percent']);
export const taxAppliesTo = pgEnum('tax_applies_to', ['ticket', 'convenience_fee', 'fnb']);
export const settlementStatus = pgEnum('settlement_status', ['pending', 'processing', 'paid', 'on_hold']);
