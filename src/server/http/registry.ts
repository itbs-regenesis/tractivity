/**
 * Every API endpoint, collected from the route modules. The authorization matrix test and the
 * OpenAPI generator both read this list, and a test proves it matches the route files on disk,
 * so a new endpoint cannot be added without being covered.
 */
import * as authChangePassword from '@/app/api/v1/auth/change-password/route';
import * as authLogin from '@/app/api/v1/auth/login/route';
import * as authLogout from '@/app/api/v1/auth/logout/route';
import * as authMe from '@/app/api/v1/auth/me/route';
import * as authSessionById from '@/app/api/v1/auth/sessions/[id]/route';
import * as authSessions from '@/app/api/v1/auth/sessions/route';
import * as home from '@/app/api/v1/home/route';
import * as meOutlet from '@/app/api/v1/me/outlet/route';
import * as notificationsRead from '@/app/api/v1/notifications/read/route';
import * as notifications from '@/app/api/v1/notifications/route';
import * as notificationsUnread from '@/app/api/v1/notifications/unread-count/route';
import * as outletPriceById from '@/app/api/v1/outlet-prices/[id]/route';
import * as outletPrices from '@/app/api/v1/outlet-prices/route';
import * as outletById from '@/app/api/v1/outlets/[id]/route';
import * as outlets from '@/app/api/v1/outlets/route';
import * as productById from '@/app/api/v1/products/[id]/route';
import * as productImport from '@/app/api/v1/products/import/route';
import * as products from '@/app/api/v1/products/route';
import * as requestApprove from '@/app/api/v1/requests/[id]/approve/route';
import * as requestCancel from '@/app/api/v1/requests/[id]/cancel/route';
import * as requestReceive from '@/app/api/v1/requests/[id]/receive/route';
import * as requestReject from '@/app/api/v1/requests/[id]/reject/route';
import * as requestById from '@/app/api/v1/requests/[id]/route';
import * as requests from '@/app/api/v1/requests/route';
import * as saleById from '@/app/api/v1/sales/[id]/route';
import * as saleVoid from '@/app/api/v1/sales/[id]/void/route';
import * as salesCatalog from '@/app/api/v1/sales/catalog/route';
import * as sales from '@/app/api/v1/sales/route';
import * as stockDirect from '@/app/api/v1/stock/direct/route';
import * as stockOpening from '@/app/api/v1/stock/opening/route';
import * as stockOpeningSku from '@/app/api/v1/stock/opening/sku/route';
import * as stock from '@/app/api/v1/stock/route';
import * as targetsCopy from '@/app/api/v1/targets/copy/route';
import * as targetsMe from '@/app/api/v1/targets/me/route';
import * as targets from '@/app/api/v1/targets/route';
import * as userResetPassword from '@/app/api/v1/users/[id]/reset-password/route';
import * as userById from '@/app/api/v1/users/[id]/route';
import * as users from '@/app/api/v1/users/route';
import type { Method, RouteSpec } from './api';

type Handler = ((
  request: Request,
  context?: { params?: Promise<Record<string, string>> },
) => Promise<Response>) & {
  spec: RouteSpec;
};

const MODULES: Array<Record<string, unknown>> = [
  authChangePassword,
  authLogin,
  authLogout,
  authMe,
  authSessions,
  authSessionById,
  meOutlet,
  outletPrices,
  outletPriceById,
  outlets,
  outletById,
  products,
  productById,
  productImport,
  users,
  userById,
  userResetPassword,
  stock,
  stockOpening,
  stockOpeningSku,
  salesCatalog,
  sales,
  saleById,
  saleVoid,
  stockDirect,
  requests,
  requestById,
  requestApprove,
  requestReject,
  requestCancel,
  requestReceive,
  notifications,
  notificationsRead,
  notificationsUnread,
  home,
  targets,
  targetsMe,
  targetsCopy,
];

const METHODS: Method[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export type RegisteredRoute = { spec: RouteSpec; handler: Handler };

export const ROUTES: RegisteredRoute[] = MODULES.flatMap((module) =>
  METHODS.flatMap((method) => {
    const handler = module[method] as Handler | undefined;
    return handler ? [{ spec: handler.spec, handler }] : [];
  }),
);
