import { idStaff as t } from '@/lib/i18n/id-staff';

/**
 * A store or product shown with OUR name first and the Guardian name as a labelled second line
 * (D149). Used wherever a Manager or SPV works with Guardian data; the line is left out when the
 * two names are the same.
 */
export function NamePair({ ours, guardian }: { ours: string; guardian: string }) {
  const same = ours.trim().toLowerCase() === guardian.trim().toLowerCase();
  return (
    <span className="grid min-w-56 gap-0.5">
      <span className="font-medium">{ours}</span>
      {same ? null : (
        <span className="text-xs text-muted-foreground">
          {t.dash.master.guardianName}: {guardian}
        </span>
      )}
    </span>
  );
}
