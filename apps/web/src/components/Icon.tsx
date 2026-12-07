'use client';

import { motion, useReducedMotion, type TargetAndTransition } from 'motion/react';
import {
  Accessibility, Armchair, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Baby, Check, ChevronDown, Clapperboard, Film, Ghost, Heart, HeartHandshake,
  type LucideIcon, MapPin, Pause, Play, Popcorn, Rocket, Smartphone, SquareParking, Star, Sun, Ticket, Trophy, TriangleAlert, PartyPopper, Sparkles, Volume2, VolumeX,
  X, Maximize, ChevronLeft, ChevronRight, Images, Share2, Clock3, Search, Flame, Minus, Plus, Users, Eye, Minimize, Box, LayoutGrid, ChevronUp, Keyboard, LogOut, RotateCcw, RotateCw, LocateFixed, CircleHelp, MousePointerClick,
} from 'lucide-react';
import type { ReactNode } from 'react';

export {
  Accessibility, Armchair, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Baby, Check, ChevronDown, Clapperboard, Film, Ghost, Heart, HeartHandshake, MapPin, Pause, Play,
  Popcorn, Rocket, Smartphone, SquareParking, Star, Sun, Ticket, Trophy, TriangleAlert, PartyPopper, Sparkles, Volume2, VolumeX, X, Maximize, ChevronLeft, ChevronRight, Images, Share2, Clock3, Search, Flame, Minus, Plus, Users, Eye, Minimize, Box, LayoutGrid, ChevronUp, Keyboard, LogOut, RotateCcw, RotateCw, LocateFixed, CircleHelp, MousePointerClick,
};
import { AMENITY_ICON, MOOD_ICON } from './icon-maps';
export type { LucideIcon };

type Motion = 'pop' | 'nudge' | 'float' | 'wiggle' | 'pulse';
const VARIANTS: Record<Motion, { hover: TargetAndTransition; loop?: TargetAndTransition }> = {
  pop: { hover: { scale: 1.22, rotate: -8 } },
  nudge: { hover: { x: 4 } },
  wiggle: { hover: { rotate: [0, -14, 12, -8, 0], transition: { duration: 0.5 } } },
  float: { hover: { y: -2 }, loop: { y: [0, -3, 0], transition: { repeat: Infinity, duration: 2.6, ease: 'easeInOut' } } },
  pulse: { hover: { scale: 1.15 }, loop: { scale: [1, 1.12, 1], transition: { repeat: Infinity, duration: 1.8, ease: 'easeInOut' } } },
};

/** A lucide icon that reacts to hover and tap. Falls back to a still icon when the visitor prefers reduced motion. */
export function LiveIcon({ icon: I, size = 18, motion: kind = 'pop', className = '', strokeWidth = 2, fill }: { icon: LucideIcon; size?: number; motion?: Motion; className?: string; strokeWidth?: number; fill?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <I size={size} className={className} strokeWidth={strokeWidth} aria-hidden fill={fill} />;
  const v = VARIANTS[kind];
  return (
    <motion.span className="inline-flex" aria-hidden whileHover={v.hover} whileTap={{ scale: 0.88 }} animate={v.loop} transition={{ type: 'spring', stiffness: 420, damping: 16 }}>
      <I size={size} className={className} strokeWidth={strokeWidth} fill={fill} />
    </motion.span>
  );
}

/** Round gradient badge with an icon, for empty states and feature lists. */
export function IconBadge({ icon, tone = 'brand', size = 56, children }: { icon: LucideIcon; tone?: 'brand' | 'gold' | 'accent' | 'ink'; size?: number; children?: ReactNode }) {
  const tones = { brand: 'from-brand to-[#f2873a] text-white', gold: 'from-gold to-[#f7cf6b] text-night', accent: 'from-accent to-[#9a7bff] text-white', ink: 'from-fg to-[#5b4636] text-white' } as const;
  return (
    <span className={`mx-auto grid place-items-center rounded-2xl bg-gradient-to-br shadow-lg ${tones[tone]}`} style={{ width: size, height: size }}>
      <LiveIcon icon={icon} size={size * 0.5} motion="float" />
      {children}
    </span>
  );
}

/** Amenity code (as stored by cinemas) to icon. */


/** Server-component friendly: pass a string key, the icon is resolved on the client. */
export function MoodIcon({ name, size = 20, motion: kind = 'pop' }: { name: string; size?: number; motion?: Motion }) {
  const I = MOOD_ICON[name];
  return I ? <LiveIcon icon={I} size={size} motion={kind} /> : null;
}
export function AmenityIcon({ name, size = 14 }: { name: string; size?: number }) {
  const a = AMENITY_ICON[name];
  return a ? <LiveIcon icon={a.icon} size={size} /> : null;
}
