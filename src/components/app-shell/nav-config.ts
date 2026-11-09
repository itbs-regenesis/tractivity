import {
  CalendarOff,
  ClipboardList,
  Database,
  Download,
  Footprints,
  Gauge,
  History,
  House,
  LayoutDashboard,
  type LucideIcon,
  Receipt,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Target,
  TriangleAlert,
  UserRound,
  Users,
} from 'lucide-react';
import type { UserRole } from '@/domain/enums';
import { id } from '@/lib/i18n/id';

export type NavItem = {
  href: string;
  label: string;
  /** A shorter text for the narrow bottom bar, where a long label would wrap onto two lines. */
  short?: string;
  icon: LucideIcon;
  /** Roles that see the entry. Everyone listed in the variant when omitted. */
  roles?: readonly UserRole[];
};

export const BA_NAV: NavItem[] = [
  { href: '/ba', label: id.nav.ba.today, icon: House },
  { href: '/ba/jual', label: id.nav.ba.sell, icon: ShoppingBag },
  { href: '/ba/traffic', label: id.nav.ba.traffic, icon: Users },
  { href: '/ba/performa', label: id.nav.ba.performance, icon: Gauge },
  { href: '/ba/riwayat', label: id.nav.ba.history, icon: History },
  { href: '/ba/akun', label: id.nav.ba.account, icon: UserRound },
];

const DASH_NAV: NavItem[] = [
  { href: '/dasbor', label: id.nav.dash.overview, icon: LayoutDashboard },
  { href: '/dasbor/capaian', label: id.nav.dash.attainment, icon: Target },
  { href: '/dasbor/penjualan', label: id.nav.dash.sales, icon: Receipt },
  {
    href: '/dasbor/traffic',
    label: id.nav.dash.traffic,
    short: id.nav.dash.trafficShort,
    icon: Footprints,
  },
  { href: '/dasbor/stok-toko', label: id.nav.dash.stock, icon: Store },
  {
    href: '/dasbor/perhatian',
    label: id.nav.dash.attention,
    short: id.nav.dash.attentionShort,
    icon: TriangleAlert,
  },
  { href: '/dasbor/verifikasi', label: id.nav.dash.verify, icon: ShieldCheck },
  { href: '/dasbor/kpi', label: id.nav.dash.kpi, icon: ClipboardList },
  { href: '/dasbor/hari-libur', label: id.nav.dash.daysOff, icon: CalendarOff },
  { href: '/dasbor/master', label: id.nav.dash.master, icon: Database, roles: ['MANAGER'] },
  { href: '/dasbor/pengguna', label: id.nav.dash.users, icon: Users },
  { href: '/dasbor/ekspor', label: id.nav.dash.export, icon: Download, roles: ['MANAGER'] },
  { href: '/dasbor/pengaturan', label: id.nav.dash.settings, icon: Settings, roles: ['MANAGER'] },
  { href: '/dasbor/audit', label: id.nav.dash.audit, icon: ScrollText, roles: ['MANAGER'] },
  { href: '/dasbor/akun', label: id.nav.dash.account, icon: UserRound },
];

/** The phone bottom bar shows the first four; the rest go behind "Lainnya". */
export const DASH_BOTTOM_COUNT = 4;

/**
 * Which roles may open a dashboard path, from the same list that builds the menu. The layout asks
 * this before the page is rendered, so a forbidden page answers with status 403 and not with a
 * page that already started streaming.
 */
export function rolesForDashPath(path: string): readonly UserRole[] {
  // the most specific entry wins: /dasbor/master is not covered by /dasbor
  const item = [...DASH_NAV]
    .sort((x, y) => y.href.length - x.href.length)
    .find((entry) => path === entry.href || path.startsWith(`${entry.href}/`));
  return item?.roles ?? ['MANAGER', 'SPV'];
}

export type NavVariant = 'ba' | 'manager' | 'spv';

const forRole = (role: UserRole) =>
  DASH_NAV.filter((item) => !item.roles || item.roles.includes(role));

/**
 * Navigation is looked up by a plain string key from inside client components. Passing the
 * items themselves from a server component would fail: they hold icon components, and
 * functions cannot cross the server to client boundary.
 */
export const NAV_VARIANTS = {
  ba: {
    label: id.nav.ba.label,
    homeHref: '/ba',
    items: BA_NAV,
    primary: BA_NAV,
    overflow: [] as NavItem[],
  },
  manager: {
    label: id.nav.dash.label,
    homeHref: '/dasbor',
    items: forRole('MANAGER'),
    primary: forRole('MANAGER').slice(0, DASH_BOTTOM_COUNT),
    overflow: forRole('MANAGER').slice(DASH_BOTTOM_COUNT),
  },
  spv: {
    label: id.nav.dash.label,
    homeHref: '/dasbor',
    items: forRole('SPV'),
    primary: forRole('SPV').slice(0, DASH_BOTTOM_COUNT),
    overflow: forRole('SPV').slice(DASH_BOTTOM_COUNT),
  },
} as const;

/** The home entry matches exactly; every other entry also matches its sub routes. */
export function isActivePath(pathname: string, item: NavItem, homeHref: string): boolean {
  if (item.href === homeHref) return pathname === homeHref;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
