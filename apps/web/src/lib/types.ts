export type UserRole = 'user' | 'creator' | 'admin';
export type ContentStatus = 'pending' | 'approved' | 'rejected';
export type VideoSource = 'url' | 'storage';
export type PaymentMethod = 'simulated' | 'bkash_manual';
export type PaymentStatus = 'pending' | 'verified' | 'rejected';

export interface Profile {
  id: string;
  name: string;
  role: UserRole;
  bkash_number: string | null;
  created_at: string;
}

export interface Series {
  id: string;
  creator_id: string;
  title: string;
  description: string;
  thumbnail_url: string;
  status: ContentStatus;
  created_at: string;
  profiles?: Pick<Profile, 'id' | 'name' | 'bkash_number'> | null;
}

export interface Episode {
  id: string;
  series_id: string;
  episode_number: number;
  title: string;
  video_url: string;
  video_source: VideoSource;
  price_bdt: number;
  is_free: boolean;
  status: ContentStatus;
  created_at: string;
}

export interface Payment {
  id: string;
  user_id: string;
  episode_id: string;
  amount: number;
  method: PaymentMethod;
  trx_id: string | null;
  status: PaymentStatus;
  created_at: string;
}

export interface Unlock {
  id: string;
  user_id: string;
  episode_id: string;
  payment_id: string | null;
  amount: number;
  creator_share: number;
  platform_share: number;
  created_at: string;
}

export interface Payout {
  id: string;
  creator_id: string;
  amount: number;
  note: string | null;
  paid_at: string;
  paid_by: string | null;
}
