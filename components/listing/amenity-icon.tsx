import {
  ArrowUpDown,
  BatteryCharging,
  Coffee,
  CookingPot,
  Dumbbell,
  Flame,
  Laptop,
  PawPrint,
  ShowerHead,
  Snowflake,
  Sparkles,
  SquareParking,
  Sun,
  Tv,
  WashingMachine,
  Waves,
  Wifi,
  type LucideIcon,
} from "lucide-react";

const AMENITY_ICONS: Record<string, LucideIcon> = {
  wifi: Wifi,
  "cooking-pot": CookingPot,
  snowflake: Snowflake,
  waves: Waves,
  "square-parking": SquareParking,
  "washing-machine": WashingMachine,
  laptop: Laptop,
  "paw-print": PawPrint,
  tv: Tv,
  flame: Flame,
  "arrow-up-down": ArrowUpDown,
  sun: Sun,
  dumbbell: Dumbbell,
  coffee: Coffee,
  "battery-charging": BatteryCharging,
  "shower-head": ShowerHead,
};

/** Renders the lucide icon stored on an amenity row; falls back to Sparkles. */
export function AmenityIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = AMENITY_ICONS[icon] ?? Sparkles;
  return <Icon className={className} aria-hidden />;
}
