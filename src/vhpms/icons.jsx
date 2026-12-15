import {
  Activity, ArrowRightLeft, BarChart3, Briefcase, Building2, Calculator, Calendar, CircleCheck, CircleOff, ClipboardList, Clapperboard, Cpu, ExternalLink, Eye, EyeOff, Hash, Hexagon,
  House, Inbox, Landmark, Layers, LayoutDashboard, Mail, Megaphone, MessageCircle, Package, PieChart,
  Pencil, Receipt, Search, Shield, Shirt, Smartphone, Table2, Target, Trash2, Truck, Upload, UserRound, Users, Wallet, X,
} from 'lucide-react'

const ICONS = {
  dashboard: LayoutDashboard,
  wallet: Wallet,
  calculator: Calculator,
  megaphone: Megaphone,
  landmark: Landmark,
  users: Users,
  user: UserRound,
  calendar: Calendar,
  table: Table2,
  package: Package,
  hash: Hash,
  mail: Mail,
  layers: Layers,
  receipt: Receipt,
  transfer: ArrowRightLeft,
  trash: Trash2,
  edit: Pencil,
  message: MessageCircle,
  building: Building2,
  briefcase: Briefcase,
  upload: Upload,
  clipboard: ClipboardList,
  shield: Shield,
  target: Target,
  activity: Activity,
  connected: CircleCheck,
  disconnected: CircleOff,
  inbox: Inbox,
  house: House,
  truck: Truck,
  shirt: Shirt,
  smartphone: Smartphone,
  cpu: Cpu,
  clapperboard: Clapperboard,
  hexagon: Hexagon,
  eye: Eye,
  'eye-off': EyeOff,
  search: Search,
  external: ExternalLink,
  x: X,
  bars: BarChart3,
  pie: PieChart,
}

export const BUSINESS_ICONS = {
  ve: 'clapperboard',
  vai: 'cpu',
  rez: 'house',
  bsg: 'smartphone',
  vt: 'truck',
  eunique: 'shirt',
  digital: 'package',
}

export const SECTION_ICONS = {
  Overview: 'dashboard',
  Funds: 'wallet',
  Budget: 'calculator',
  Marketing: 'megaphone',
  Accounts: 'landmark',
  Customers: 'users',
  'Family Accounts': 'users',
  Expenses: 'receipt',
  Income: 'wallet',
  Counts: 'layers',
}

export function NavIcon({ name }) {
  const Icon = ICONS[name] || LayoutDashboard
  return <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
}

export function MenuIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
}

export function ColumnLabel({ icon, children }) {
  return <span className="th-icon"><NavIcon name={icon} />{children}</span>
}
