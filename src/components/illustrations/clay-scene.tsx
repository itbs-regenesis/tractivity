import { cn } from '@/lib/utils';

export type SceneKind =
  | 'empty'
  | 'search'
  | 'error'
  | 'lock'
  | 'offline'
  | 'clock'
  | 'service'
  | 'welcome';

/**
 * Small clay style pictures for empty lists, error pages and the sign in page. Original artwork
 * drawn as inline SVG from the theme colors (Tailwind fill and stroke classes), so it follows light
 * and dark with no image files and nothing for the CSP to block. Purely decorative.
 */

/** A thick rounded block: a base color, a light edge up and left, a soft shade down and right. */
function Block({
  x,
  y,
  w,
  h,
  r = 18,
  tone = 'fill-primary',
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  tone?: string;
}) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={r} className={tone} />
      <rect
        x={x + 4}
        y={y + 4}
        width={Math.max(w - 14, 4)}
        height={Math.max(h * 0.32, 4)}
        rx={Math.max(r - 6, 2)}
        className="fill-white/35"
      />
      <rect
        x={x + w * 0.45}
        y={y + h * 0.62}
        width={w * 0.55}
        height={h * 0.38}
        rx={Math.max(r - 4, 2)}
        className="fill-foreground/10"
      />
    </g>
  );
}

function Ball({ cx, cy, r, tone }: { cx: number; cy: number; r: number; tone: string }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} className={tone} />
      <circle cx={cx - r * 0.3} cy={cy - r * 0.32} r={r * 0.34} className="fill-white/45" />
    </g>
  );
}

function Glyph({ kind }: { kind: SceneKind }) {
  switch (kind) {
    case 'empty':
      return (
        <g>
          <Block x={62} y={76} w={116} h={70} r={22} tone="fill-secondary" />
          <path d="M62 96 L92 62 H148 L178 96 Z" className="fill-primary/80" />
          <rect x={104} y={104} width={32} height={10} rx={5} className="fill-primary/60" />
          <Ball cx={188} cy={50} r={9} tone="fill-accent-foreground/70" />
          <Ball cx={48} cy={60} r={6} tone="fill-primary/50" />
        </g>
      );
    case 'search':
      return (
        <g>
          <circle
            cx={110}
            cy={82}
            r={42}
            className="fill-secondary stroke-primary"
            strokeWidth={14}
          />
          <path
            d="M142 114 L180 152"
            className="stroke-primary"
            strokeWidth={16}
            strokeLinecap="round"
          />
          <rect x={92} y={70} width={36} height={8} rx={4} className="fill-primary/50" />
          <rect x={98} y={88} width={24} height={8} rx={4} className="fill-primary/30" />
          <Ball cx={186} cy={52} r={8} tone="fill-accent-foreground/70" />
        </g>
      );
    case 'error':
      return (
        <g>
          <Block x={54} y={66} w={132} h={78} r={34} tone="fill-secondary" />
          <circle cx={92} cy={74} r={26} className="fill-secondary" />
          <circle cx={140} cy={64} r={32} className="fill-secondary" />
          <rect x={114} y={58} width={12} height={40} rx={6} className="fill-danger" />
          <circle cx={120} cy={116} r={7} className="fill-danger" />
          <Ball cx={196} cy={46} r={7} tone="fill-primary/50" />
        </g>
      );
    case 'lock':
      return (
        <g>
          <path
            d="M92 84 V66 a28 28 0 0 1 56 0 V84"
            className="stroke-primary"
            fill="none"
            strokeWidth={14}
            strokeLinecap="round"
          />
          <Block x={74} y={80} w={92} h={70} r={24} tone="fill-primary" />
          <circle cx={120} cy={112} r={9} className="fill-primary-foreground" />
          <rect x={116} y={116} width={8} height={18} rx={4} className="fill-primary-foreground" />
          <Ball cx={188} cy={52} r={8} tone="fill-accent-foreground/70" />
        </g>
      );
    case 'offline':
      return (
        <g>
          <Block x={54} y={74} w={132} h={64} r={32} tone="fill-secondary" />
          <circle cx={96} cy={78} r={24} className="fill-secondary" />
          <circle cx={140} cy={68} r={30} className="fill-secondary" />
          <path
            d="M70 148 L170 52"
            className="stroke-warning"
            strokeWidth={12}
            strokeLinecap="round"
          />
          <Ball cx={46} cy={54} r={6} tone="fill-primary/50" />
        </g>
      );
    case 'clock':
      return (
        <g>
          <circle
            cx={120}
            cy={92}
            r={52}
            className="fill-secondary stroke-primary"
            strokeWidth={12}
          />
          <path
            d="M120 92 V62 M120 92 L142 106"
            className="stroke-primary"
            strokeWidth={10}
            strokeLinecap="round"
          />
          <circle cx={120} cy={92} r={7} className="fill-primary" />
          <Ball cx={186} cy={44} r={8} tone="fill-accent-foreground/70" />
          <Ball cx={52} cy={132} r={6} tone="fill-primary/50" />
        </g>
      );
    case 'service':
      return (
        <g>
          <Block x={68} y={110} w={104} h={34} r={17} tone="fill-secondary" />
          <Block x={68} y={72} w={104} h={34} r={17} tone="fill-secondary" />
          <Block x={68} y={34} w={104} h={34} r={17} tone="fill-primary" />
          <circle cx={90} cy={51} r={5} className="fill-primary-foreground" />
          <circle cx={90} cy={89} r={5} className="fill-warning" />
          <circle cx={90} cy={127} r={5} className="fill-danger" />
          <Ball cx={196} cy={60} r={8} tone="fill-accent-foreground/70" />
        </g>
      );
    case 'welcome':
      return (
        <g>
          <Block x={70} y={36} w={100} h={100} r={34} tone="fill-primary" />
          <rect x={92} y={90} width={16} height={30} rx={8} className="fill-primary-foreground" />
          <rect x={112} y={74} width={16} height={46} rx={8} className="fill-primary-foreground" />
          <rect x={132} y={56} width={16} height={64} rx={8} className="fill-primary-foreground" />
          <path
            d="M90 78 L112 62 L126 70 L152 46"
            className="stroke-accent-foreground"
            fill="none"
            strokeWidth={7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Ball cx={196} cy={52} r={9} tone="fill-accent-foreground/70" />
          <Ball cx={48} cy={110} r={7} tone="fill-primary/50" />
        </g>
      );
  }
}

export function ClayScene({ kind, className }: { kind: SceneKind; className?: string }) {
  return (
    <svg
      viewBox="0 0 240 170"
      aria-hidden="true"
      focusable="false"
      className={cn('h-auto w-48 max-w-full', className)}
    >
      <ellipse cx={120} cy={154} rx={70} ry={9} className="fill-foreground/10" />
      <Glyph kind={kind} />
    </svg>
  );
}
