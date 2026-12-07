import { Accessibility, Armchair, Baby, Ghost, HeartHandshake, Popcorn, Rocket, Smartphone, SquareParking, Sun, Trophy, type LucideIcon } from 'lucide-react';

export const AMENITY_ICON: Record<string, { icon: LucideIcon; label: string }> = {
  parking: { icon: SquareParking, label: 'Parking' },
  'f&b': { icon: Popcorn, label: 'Food & drinks' },
  wheelchair: { icon: Accessibility, label: 'Wheelchair access' },
  'm-ticket': { icon: Smartphone, label: 'M-ticket' },
  recliners: { icon: Armchair, label: 'Recliners' },
};

export const MOOD_ICON: Record<string, LucideIcon> = { sun: Sun, ghost: Ghost, heart: HeartHandshake, rocket: Rocket, baby: Baby, trophy: Trophy };
