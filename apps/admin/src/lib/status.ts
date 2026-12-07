import type { PartnerStatus } from '@cinekart/contracts';
import type { Tone } from '@cinekart/ui';

export const STATUS_TONE: Record<PartnerStatus, { tone: Tone; label: string }> = {
  pending_kyc: { tone: 'warn', label: 'Verification pending' },
  under_review: { tone: 'info', label: 'Needs review' },
  active: { tone: 'good', label: 'Active' },
  suspended: { tone: 'bad', label: 'Suspended' },
};
