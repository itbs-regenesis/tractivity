# Design system (Tractivity)

Calm, soft and trustworthy. A BA with one hand at a counter should record a customer in under 20
seconds; a Manager or SPV should grasp the team's situation in 5 seconds. Since Revision 1 the look
is **claymorphism**: thick, soft surfaces with layered shadows, very round corners and calm pastel
blues. It is a style for the surfaces, not decoration: dense data stays flat.

## Tokens

All visual values live in `src/styles/tokens.css`. A rebrand is a change to that file only.
`BRAND` in `src/lib/brand.ts` repeats the few colors that must be literal outside CSS (manifest,
browser theme color); `tests/unit/brand.test.ts` fails if they drift. The app icon is drawn by
`src/lib/brand-icon.ts` (`pnpm icons:generate`, D70).

Each color has a light value in `:root` and a dark value in two matching blocks: one under
`@media (prefers-color-scheme: dark)` (the system choice) and one for `data-theme="dark"` (forced).
Plain custom properties, not `light-dark()`, because the company tablets run a Chrome of unknown
age (D6). Token names follow shadcn/ui so the component kit works unchanged.

| Group | Tokens (light / dark) |
|---|---|
| Canvas and surfaces | `background` `#e9eef8` / `#151b2e`, `card` and `popover` `#f5f7fd` / `#1f2742`, `muted` (sunken) |
| Text | `foreground` `#1e2a47` / `#e8ecf8`, `muted-foreground` `#54617f` / `#a5b0ce` |
| The one accent | `primary` `#3b5bcc` / `#8ea6ff` (slightly darker than the first proposal so it reaches 4.5:1 on the `secondary` pill), `secondary`; teal (`accent-foreground`) only for small icons and highlights |
| Status only | `success`, `warning`, `danger`, `info`, each with a `-soft` background; `warm` for rare emphasis |
| Lines | `input` `#7281a8` / `#6c7aa3` and `ring` reach 3:1 and mark every control; `border` is a soft divider that is never the only sign of a control |
| Shape | `--radius` 20 px (controls), `--radius-card` 26 px (cards, sheets, dialogs), chips and pills fully round |
| Clay | `--clay-raised`, `--clay-raised-hover`, `--clay-pressed`, `--clay-inset`, `--clay-flat`, and `--bar-shadow-up` and `--bar-shadow-down` for the bars that stay on screen |
| Motion | `--ease-out`, `--duration-fast` 150 ms, `--duration-base` 220 ms, `--duration-slow` 300 ms |

Checks: `tests/unit/tokens-contrast.test.ts` (4.5:1 for text pairs, 3:1 for control borders and
focus rings, both themes), `tests/unit/tokens-clay.test.ts` (every clay token exists in the light
theme and both dark blocks, the dark blocks are equal, dark differs from light, no black shadows
in light) and `tests/e2e/a11y.spec.ts` (axe on every screen, both themes).

## The clay recipe

A raised surface has four layers in one `box-shadow`: an outer shadow tinted blue (never black)
down and to the right, a white highlight up and to the left, a thin inner light on the top left
edge and a thin inner shade on the bottom right edge. In the dark theme the outer shadow is deeper
and the highlight is only about 6 percent white.

- `.clay` (cards, primary and destructive buttons), `.clay-flat` (secondary buttons, panels, the
  table card), `.clay-inset` (inputs, selects, the tab list, switch tracks): classes in
  `globals.css`.
- `.clay-interactive` adds hover and press. The resting shadow never animates. Hover fades in a
  `::before` layer carrying `--clay-raised-hover`; press fades in an `::after` layer carrying
  `--clay-pressed` and moves the element 1 px down and to 98 percent size. Only `opacity` and
  `transform` change, hover only on devices that hover (`@media (hover: hover) and (pointer: fine)`),
  `touch-action: manipulation` and no tap highlight everywhere.
- Dense lists (the 31 product rows, sale lines, anomaly lines) have **no** shadow per row: a plain
  surface with a soft divider. Tables sit inside one clay card. Charts sit inside a card.
- No `backdrop-filter`. Bars are solid with a shadow token.
- Shape is never the only boundary: inputs, selects and secondary buttons also have a 1 px
  `--input` border.

## Typography

Plus Jakarta Sans (variable, self hosted via Fontsource, Latin subset). Money and counters use the
`num` class (tabular numerals) so digits do not jitter.

## Motion

Interactions take 150 to 250 ms, sheets and dialogs up to 300 ms, always enter AND leave with an
animation (Radix `data-state`), focus is trapped inside and returns to the trigger, Esc closes.
Everything respects `prefers-reduced-motion` (the global rule in `globals.css`, plus explicit
resets for the page fade, the clay lift and the theme change).

- Pages fade in (`template.tsx` in `/ba` and `/dasbor`, opacity only: a transform on the wrapper
  would make it the containing block of the fixed bars inside). Every segment has a `loading.tsx`
  skeleton of the same height as the real content.
- The bottom navigation has one pill that slides between entries (transform and opacity).
- Charts animate their entry for 400 ms, not at all with reduced motion.

### Theme switch (D72)

The toggle changes `data-theme` on `<html>` in the browser and writes the `theme` cookie itself
(`src/lib/theme-client.ts`): no server action, so the page is not rendered again. Where the browser
has View Transitions the whole page cross fades once (GPU, no main thread work); otherwise a short
`theme-changing` class makes every color property transition together. `<meta name="theme-color">`
follows the choice and the system theme live. The server still reads the cookie, so the first paint
already has the right theme (no flash). `tests/e2e/theme.spec.ts` checks: no reload, no request, the
cookie, the next visit, reduced motion, and no long task over 100 ms with the CPU 4x slower.
The old code asked the server to set the cookie, which re-rendered the page and its charts: that
was the jerkiness.

## Pictures

Small clay pictures drawn as inline SVG from the theme colors (`components/illustrations`): an open
box for empty lists, a magnifier for no result, a cloud with an exclamation for errors, a padlock,
a clock, and the chart tile on the sign in page. No image files, so nothing for the CSP to block.

## Components

`src/components/ui/` is the shadcn/ui kit (button, input, label, card, badge, sheet, dialog, tabs,
skeleton, select, switch), adapted: default control height 48 px (`h-12`), `lg` 56 px, `sm` and
`xs` for dense desktop tables only; destructive uses `destructive-foreground` on `danger`; bottom
sheets round their top corners and respect the safe area. App pieces: `components/app-shell/`
(`BaShell`, `DashShell`, `BottomNav`, `SideNav`, `TopBar`, `ThemeToggle`), `components/states/`
(`EmptyState`, `ErrorState`, `PageSkeleton`). Status is always a color AND an icon AND a word
(`components/kpi/status-pill.tsx`).

## Layout rules

- BA: single column, bottom navigation (Hari Ini, Jual, Performa, Riwayat, Akun), one primary
  action per screen in a bar above it (thumb zone). Count lists group the 31 products by range.
- Manager and SPV (`/dasbor`): sidebar from the `lg` breakpoint; on phones and tablets a bottom bar
  with four destinations and a "Lainnya" sheet (it closes after a choice, on any route change and
  on Esc).
- Wide tables scroll inside their own focusable region (`ScrollRegion`); the page itself never
  scrolls sideways. Grid items may shrink below their content (`.grid > *` in `globals.css`), which
  keeps 320 px phones inside the width.
- Every list has a loading skeleton, an empty state with a next step, and an error state with retry.
- Microcopy: friendly and concise Indonesian; "kamu" for BA, neutral form for supervisors.

## Charts

Recharts, themed from tokens, loaded lazily and only on the dashboard. Every chart can also be read
as a table ("Lihat sebagai tabel"), so nothing depends on color or hover.

## Dialogs, toasts, the filter row and the error pages (Revision 1)

- **Confirm dialogs** (`useConfirm()`): the title names the action, the body says what will happen in
  a sentence or two, the button uses a specific verb ("Ya, keluar", "Simpan KPI"), a dangerous one is
  red, the safe button has the focus, Esc cancels, focus returns to what opened it. A bottom sheet on
  a phone, a centered dialog on a wide screen. Texts live in `lib/i18n/id-confirm.ts`. The BA's count
  and sale screens add no confirmation (a customer is recorded in under 20 seconds): saving is
  immediate and the saved screen offers "Batalkan" for 5 minutes.
- **Toasts** (`useToast()`): `role="status"`, errors `role="alert"` and they stay until closed, others
  go after 4 seconds, at most 3 at a time, above the bottom bars on a phone (`--bottom-ui`), bottom
  right on a wide screen. Reversible marks use a toast with "Urungkan" instead of a dialog.
- **The filter row**: one line of 48 px with chips that scroll sideways ("Bulan ini", "Semua
  wilayah", ...) and a "Filter" button with a count. The fields open in a bottom sheet (phone and
  tablet) or a popover (desktop) and apply with "Terapkan"; "Atur ulang" goes back to the page's
  default. The state is in the address.
- **What stays on screen**: at most 28 percent of a portrait phone (D76). The top bar slides away while
  scrolling down and returns when scrolling up; it does not stick on screens under 700 px high.
- **Error pages**: a clay picture, what happened in plain words, a main button that fits the role, a
  retry where it makes sense, and a copyable code (never a stack). 404, 403, a failing page or part,
  outage, maintenance and offline all use `ErrorPanel`.
- **Dashboard density** on a phone: titles flow with the width, controls 44 px, tighter cards, never
  text under 12 px (D78). The BA screens keep the large scale.

## Checks that guard the design

- `tests/unit/tokens-*.test.ts`: contrast and the clay tokens.
- `tests/e2e/a11y.spec.ts`: axe (WCAG 2.1 A and AA) on every screen, both themes.
- `tests/e2e/layout.spec.ts`: no sideways scrolling at four widths, touch targets of at least 48 px
  on the BA screens.
- `tests/e2e/theme.spec.ts`: the theme switch.
- `tests/e2e/fit.spec.ts`: the sticky budget (28 percent on a portrait phone) and the collision
  detector (overlapping controls, text under a control, cut or spilling text, sideways scrolling) on
  the main pages at 8 screen sizes, in the light AND the dark theme.
- `tests/e2e/keyboard.spec.ts`: Tab order on the sign in page, dialogs and the "Lainnya" sheet hold the
  focus and give it back, every control on the BA screens is reachable and shows a focus ring.
- `tests/e2e/reduced-motion.spec.ts`: with `prefers-reduced-motion` buttons, cards, pages, dialogs and
  skeletons have no transition or animation.
- `tests/e2e/feedback.spec.ts`, `screens.spec.ts`: the dialogs, toasts, menu, filter row and error pages.
- `pnpm tools:shots`, `pnpm tools:perf`: screenshots and performance numbers, before and after
  (`docs/revisi-1/`); `NETWORK=fast3g` slows the network too. The BA home page may carry at most 15 percent
  more JavaScript than before the redesign (230,069 bytes); it is 225,336 (D94).


## Revisi 2: hijau perusahaan, dua tema (D95 sampai D98, D104)

- **Dua tema**: terang (bawaan, selalu pada kunjungan pertama) dan gelap. Tidak ada "ikuti sistem".
  `tokens.css` hanya punya blok `:root` dan `:root[data-theme="dark"]`.
- **Aksen**: `--primary` `#17A57F` (isi tombol, chip, tanda). Teks DI ATAS hijau memakai `--primary-foreground`
  `#04231B` (5,3:1; putih hanya 3,1:1). Teks hijau DI ATAS permukaan memakai `--primary-text` `#0C6E53`
  (4,9 sampai 5,9:1 di tema terang) atau `#4FDCB4` (tema gelap). Dasar gelap `#0E1815`, kartu `#16241F`,
  hijau gelap netral, tanpa biru. Kedua pasangan diuji di `tokens-contrast.test.ts`.
- **Logo**: `BrandLockup` (logo dan nama sejajar, di tengah pada halaman masuk) dengan `logo-green.png` di tema
  terang dan `logo-white.png` di tema gelap. Ikon aplikasi: burung dari logo putih di atas ubin hijau.
- **Teks bantu**: satu baris abu-abu kecil (`text-xs text-muted-foreground`), tidak lebih. Halaman masuk dan
  pendaftaran 2FA hanya memuat judul, bidang, tombol dan satu baris bantuan.
- **Gerak**: halaman muncul dengan fade, daftar naik satu per satu (`rise-list`, 45 ms, delapan pertama), tautan
  dan tombol berubah warna lembut, tema berganti dengan View Transition, semuanya mati dengan
  `prefers-reduced-motion`. Setiap layar punya kerangka memuat (skeleton) sebelum datanya datang.
- **Filter dasbor**: di dalam halaman, tidak melayang dan tidak `sticky` (D96).
- **KPI dan skor**: angka besar sebagai tipe, status = warna + ikon + kata, batas merah dan hijau ditandai pada
  jalur skor (`ScoreHero`), baris KPI ringkas dengan bilah (`KpiRow`). Capaian per BA di dasbor berupa kartu
  (inisial, skor, bilah, KPI yang dibuka) dengan ringkasan hijau, kuning dan merah.
- **Pengecualian dari taste-skill**: claymorphism dipertahankan (bayangan dan lekuk), lihat D104.
