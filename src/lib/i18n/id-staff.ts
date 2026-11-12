import { id } from './id';
import { idAdmin } from './id-admin';
import { idDash } from './id-dash';

/**
 * The dictionary of the Manager and SPV dashboard: everything in `id` plus the dashboard's own
 * (large) texts. Dashboard code imports this; the BA app imports `id` only, so it does not carry
 * the dashboard's texts.
 */
export const idStaff = { ...id, dash: idDash, admin: idAdmin };
