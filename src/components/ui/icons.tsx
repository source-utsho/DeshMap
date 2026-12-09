// One place decides which drawing stands for each stage, precision and work type, so a chip, a pin
// and a legend can never disagree. Colour is never the only signal (docs/DESIGN.md "Colour").

import {
  Ban,
  Bridge,
  Briefcase,
  Building2,
  CircleCheck,
  CircleDashed,
  CircleQuestionMark,
  ClockAlert,
  Construction,
  Droplets,
  GraduationCap,
  Hospital,
  Hourglass,
  Landmark,
  Laptop,
  MapPin,
  MapPinOff,
  Megaphone,
  Pill,
  Route,
  Shapes,
  SquareDashed,
  Store,
  Truck,
  Waves,
  Wheat,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { PrecisionShape, StageKey, WorkType } from '@/lib/i18n';

export const STAGE_ICONS: Record<StageKey, LucideIcon> = {
  planned: CircleDashed,
  tender_open: Megaphone,
  tender_closed: Hourglass,
  under_way: Construction,
  completed: CircleCheck,
  overdue: ClockAlert,
  completion_unpublished: CircleQuestionMark,
  cancelled: Ban,
};

export const PRECISION_ICONS: Record<PrecisionShape, LucideIcon> = {
  pin: MapPin,
  line: Route,
  area: SquareDashed,
  none: MapPinOff,
};

export const WORK_TYPE_ICONS: Record<WorkType, LucideIcon> = {
  road: Route,
  bridge_culvert: Bridge,
  building_education: GraduationCap,
  building_health: Hospital,
  building_other: Building2,
  water_sanitation: Droplets,
  irrigation_embankment: Waves,
  electricity: Zap,
  market_ghat: Store,
  religious_community: Landmark,
  vehicles_equipment: Truck,
  medical_supplies: Pill,
  it_office_supplies: Laptop,
  food_relief: Wheat,
  repair_maintenance: Wrench,
  consultancy_services: Briefcase,
  other: Shapes,
};

