/**
 * Draws a QR code from its grid of dark modules as SVG. It is always black on white with a quiet
 * zone, also in dark mode, because scanners need that contrast.
 */
export function QrCode({ modules, label }: { modules: boolean[][]; label: string }) {
  const size = modules.length;
  const quiet = 4;
  const total = size + quiet * 2;
  // one rectangle per run of dark modules in a row keeps the markup small
  const rects: Array<{ x: number; y: number; w: number }> = [];
  modules.forEach((row, y) => {
    let start = -1;
    row.forEach((dark, x) => {
      if (dark && start < 0) start = x;
      if ((!dark || x === row.length - 1) && start >= 0) {
        const end = dark && x === row.length - 1 ? x + 1 : x;
        rects.push({ x: start + quiet, y: y + quiet, w: end - start });
        start = -1;
      }
    });
  });
  return (
    <svg
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className="size-56 rounded-lg border bg-white"
    >
      <rect width={total} height={total} fill="#ffffff" />
      {rects.map((r) => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill="#000000" />
      ))}
    </svg>
  );
}
