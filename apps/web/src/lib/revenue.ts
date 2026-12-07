export function computeRevenueSplit(amount: number): {
  creatorShare: number;
  platformShare: number;
} {
  const safeAmount = Math.max(0, Math.round(amount));
  const creatorShare = Math.round(safeAmount * 0.2);
  const platformShare = safeAmount - creatorShare;
  return { creatorShare, platformShare };
}

export function getPaymentMode(): 'simulated' | 'bkash_manual' {
  const mode =
    process.env.PAYMENT_MODE ??
    process.env.NEXT_PUBLIC_PAYMENT_MODE ??
    'simulated';
  return mode === 'bkash_manual' ? 'bkash_manual' : 'simulated';
}
