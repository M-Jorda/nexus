import type { ColorValue } from 'react-native';
import {
  ArrowLeftRight,
  Maximize2,
  Bike,
  Map as MapIcon,
  Mountain,
  Newspaper,
  Compass,
  Waves,
  Brain,
  Bug,
  Cake,
  Calendar,
  ChartLine,
  Check,
  Minus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  House,
  LayoutGrid,
  Library,
  Lightbulb,
  ListChecks,
  MapPin,
  BicepsFlexed,
  Eye,
  EyeOff,
  HeartPulse,
  BrainCircuit,
  Menu,
  MessageCircle,
  Mic,
  Moon,
  NotebookPen,
  Pencil,
  PenLine,
  Play,
  Plus,
  Scale,
  ScanBarcode,
  Camera,
  Search,
  SendHorizontal,
  Settings,
  Square,
  SquareCheck,
  Star,
  Timer,
  TriangleAlert,
  Undo2,
  User,
  Users,
  Utensils,
  Watch,
  Waypoints,
  X,
  type LucideIcon,
  Folder,
  LogOut,
  Pause,
  Download,
  RotateCcw,
  RotateCw,
  Trash2,
  Headphones,
  QrCode,
} from 'lucide-react-native';
import { useTheme } from '../../theme/useTheme';

// DESIGN.md v2 (DL-V2-27): one uniform outline icon set replaces the emoji —
// stroke only, never multicolor. Each icon is imported by name (never
// `import *`) so the bundle only carries the ones NEXUS uses; add new names
// here rather than importing lucide directly in screens.
const ICONS = {
  alert: TriangleAlert,
  brain: Brain,
  bug: Bug,
  cake: Cake,
  calendar: Calendar,
  chart: ChartLine,
  chat: MessageCircle,
  check: Check,
  checkSquare: SquareCheck,
  chevronDown: ChevronDown,
  chevronUp: ChevronUp,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  close: X,
  expand: Maximize2,
  dumbbell: Dumbbell,
  edit: Pencil,
  flame: Flame,
  footprints: Footprints,
  graph: Waypoints,
  grid: LayoutGrid,
  habits: CircleCheck,
  heart: Heart,
  house: House,
  lightbulb: Lightbulb,
  memory: Library,
  menu: Menu,
  mic: Mic,
  moon: Moon,
  // Tabs (Mel, 2026-09-26): the human body.
  biceps: BicepsFlexed,
  eye: Eye,
  eyeOff: EyeOff,
  heartPulse: HeartPulse,
  brainCircuit: BrainCircuit,
  notebook: NotebookPen,
  people: Users,
  place: MapPin,
  play: Play,
  plus: Plus,
  minus: Minus,
  profile: User,
  logOut: LogOut,
  scale: Scale,
  scan: ScanBarcode,
  camera: Camera,
  search: Search,
  send: SendHorizontal,
  settings: Settings,
  square: Square,
  star: Star,
  tasks: ListChecks,
  stop: Square,
  // Mel, 2026-10-10: the switch between Corps and Esprit.
  swap: ArrowLeftRight,
  timer: Timer,
  undo: Undo2,
  utensils: Utensils,
  watch: Watch,
  write: PenLine,
  // Mel, 2026-09-30 — the outings.
  bike: Bike,
  map: MapIcon,
  mountain: Mountain,
  newspaper: Newspaper,
  // Mel, 2026-10-10: the Cap tab.
  compass: Compass,
  waves: Waves,
  // Mel, 2026-10-21: the files, a small button beside the notes' genres.
  folder: Folder,
  // Mel, 2026-11-06: Savoir's audios.
  pause: Pause,
  download: Download,
  back15: RotateCcw,
  forward30: RotateCw,
  trash: Trash2,
  headphones: Headphones,
  qr: QrCode,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  size?: number;
  // Defaults to inkSecondary; pass accentText for orange icons on the page.
  color?: ColorValue;
  // Only for a filled glyph (e.g. a favorite star).
  fill?: ColorValue;
  strokeWidth?: number;
}

export function Icon({ name, size = 20, color, fill = 'none', strokeWidth = 2 }: IconProps) {
  const theme = useTheme();
  const Glyph = ICONS[name];
  // Decorative: the button around the icon carries the accessibility label.
  return (
    <Glyph
      size={size}
      color={color ?? theme.colors.inkSecondary}
      fill={fill}
      strokeWidth={strokeWidth}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
