import type { UserRole } from '@/domain/enums';
import { idHelp } from '@/lib/i18n/id-help';
import { HelpGuide } from './help-guide';

/**
 * The help page (D117, rewritten in Revision 9): a guide per feature with a table of contents and a
 * search box. The staff guide shows only the sections the person's role can use. The data is plain
 * text, so it is handed to the client part as it is.
 */
export function HelpView({ audience, role }: { audience: 'ba' | 'staff'; role?: UserRole }) {
  const sections =
    audience === 'ba'
      ? idHelp.ba
      : idHelp.staff.filter((s) => !s.roles || (role !== undefined && s.roles.includes(role)));
  return (
    <HelpGuide
      sections={sections}
      description={audience === 'ba' ? idHelp.hintBa : idHelp.hintStaff}
      contact={audience === 'ba' ? idHelp.contact : idHelp.contactStaff}
    />
  );
}
