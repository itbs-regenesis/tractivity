import {
  BarChart3,
  Boxes,
  ClipboardCheck,
  Database,
  Gauge,
  History,
  House,
  type LucideIcon,
  Megaphone,
  Receipt,
  ScrollText,
  Settings,
  ShoppingBag,
  Target,
  UserRound,
} from 'lucide-react';
import { id } from '@/lib/i18n/id';

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** False until the phase that builds the screen lands. Unavailable items render disabled. */
  available: boolean;
};

export const BA_NAV: NavItem[] = [
  { href: '/ba', label: id.nav.ba.home, icon: House, available: true },
  { href: '/ba/jual', label: id.nav.ba.sell, icon: ShoppingBag, available: false },
  { href: '/ba/stok', label: id.nav.ba.stock, icon: Boxes, available: false },
  { href: '/ba/riwayat', label: id.nav.ba.history, icon: History, available: false },
  { href: '/ba/akun', label: id.nav.ba.account, icon: UserRound, available: false },
];

export const SPV_NAV: NavItem[] = [
  { href: '/spv', label: id.nav.spv.dashboard, icon: Gauge, available: true },
  { href: '/spv/persetujuan', label: id.nav.spv.approvals, icon: ClipboardCheck, available: false },
  { href: '/spv/stok', label: id.nav.spv.stock, icon: Boxes, available: false },
  { href: '/spv/penjualan', label: id.nav.spv.sales, icon: Receipt, available: false },
  { href: '/spv/analitik', label: id.nav.spv.analytics, icon: BarChart3, available: false },
  { href: '/spv/promo', label: id.nav.spv.promo, icon: Megaphone, available: false },
  { href: '/spv/target', label: id.nav.spv.targets, icon: Target, available: false },
  { href: '/spv/master', label: id.nav.spv.master, icon: Database, available: false },
  { href: '/spv/audit', label: id.nav.spv.audit, icon: ScrollText, available: false },
  { href: '/spv/pengaturan', label: id.nav.spv.settings, icon: Settings, available: false },
];

/** Phone bottom bar shows the first four; the rest go behind "Lainnya". */
export const SPV_BOTTOM_COUNT = 4;

/** The home entry matches exactly; every other entry also matches its sub routes. */
export function isActivePath(pathname: string, item: NavItem, homeHref: string): boolean {
  if (!item.available) return false;
  if (item.href === homeHref) return pathname === homeHref;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
