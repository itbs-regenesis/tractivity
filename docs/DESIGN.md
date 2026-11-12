# Design system (Tractivity)

Calm, soft and trustworthy. A BA with one hand at a counter should record a customer in under 20
seconds; a Manager or SPV should grasp the team's situation in 5 seconds. Since Revision 1 the look
is **claymorphism**: thick, soft surfaces with layered shadows and very round corners, in one mint
tinted family with the Regenesis green as the only accent (Revision 2 and 3). It is a style for the
surfaces, not decoration: dense data stays flat.

## Tokens

All visual values live in `src/styles/tokens.css`. A rebrand is a change to that file only.
`BRAND` in `src/lib/brand.ts` repeats the few colors that must be literal outside CSS (manifest,
browser theme color); `tests/unit/brand.test.ts` fails if they drift. The app icon is drawn by
`src/lib/brand-icon.ts` (`pnpm icons:generate`, D70).

Each color has a light value in `:root` and a dark value in `:root[data-theme="dark"]` (two themes
only; the server writes `data-theme` from the `theme` cookie and a first visit is always light, D95).
Plain custom properties, not `light-dark()`, because the company tablets run a Chrome of unknown
age (D6). Token names follow shadcn/ui so the component kit works unchanged. The colour rules are in
the header of `tokens.css` (D107): one rule per role, so nothing clashes.

| Group | Tokens (light / dark) |
|---|---|
| Canvas and surfaces | `background` `#e8f1ed` / `#0e1815`, `card` `#f6fbf8` / `#16231e`, `popover` `#fbfefc` / `#1b2b25`, `muted` (wells and tracks) `#dce8e2` |
| Text | `foreground` `#10302a`, `muted-foreground` `#4b665d` (4.5:1 or more on every surface) |
| The one accent | `primary` `#17a57f` / `#2ec9a0` fills only; text ON it is `primary-foreground` `#04231b`; green TEXT on a surface is `primary-text` `#0b6a50` / `#4fdcb4`; `secondary` is the tint of a selected thing, `accent` the neutral tint of a hovered thing |
| Status | `success` (the brand family), `warning` amber, `danger` rose, `info` cool teal, each with a `-soft` background and an AA text colour; never the only sign (icon and word too) |
| Charts | `chart-1` data, `chart-2` comparison, `chart-3` attention, `chart-grid`, `chart-axis` |
| Lines | `input` `#668c7e` / `#6f9488` and `ring` reach 3:1 and mark every control; `border` is a soft divider that is never the only sign of a control |
| Shape | `--radius` 20 px (controls), `--radius-card` 26 px (cards, sheets, dialogs), chips and pills fully round |
| Clay | `--clay-raised`, `--clay-raised-hover`, `--clay-pressed`, `--clay-inset`, `--clay-flat`, and `--bar-shadow-up` and `--bar-shadow-down` for the bars that stay on screen |
| Motion | `--ease-out`, `--ease-in-out`, `--duration-fast` 150 ms, `--duration-base` 220 ms, `--duration-slow` 300 ms |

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

## Typography (D106, D131)

Poppins (static 500, 600 and 700, Latin) for titles, labels, the menu and controls; Quicksand
(variable, 500 to 700) for running text (Fredoka was retired in Revision 4); the digits 0 to 9 of Montserrat (a `Tractivity Figures` face with
`unicode-range`) for numbers that line up in columns, because none of the three families has tabular
figures (measured in Chromium). Files are in `public/fonts` (SIL OFL, `LICENSES.txt`), preloaded and
cached for a year; no CDN. `font-synthesis-weight: none` and clamped weights in `fonts.css` mean a
weight the font does not have is never faked into a smeared bold. One scale (`globals.css`,
`@theme`): 13, 15, 16, 18, 21, 26, 32, 40, 48 px with unitless line heights; nothing is drawn under
13 px. Headings are balanced over their lines (`text-wrap: balance`), paragraphs `pretty`. Classes:
`num` (tabular figures), `figure` (a big standalone number in the display face).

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

`src/components/ui/` is the shadcn/ui kit adapted, plus the pieces Revision 3 added: `Dropdown`
(combobox with a listbox, a sheet on phones, search from 8 options; `NativeSelect` is an alias) and
`DateField` (calendar, Monday first) which replace the browser's select and date input (the
`check:rules` scan rejects those), `Menu` (a menu of actions), `RowActions` (a row's main action and a
"more" menu), `Segmented` (chips or a track of exclusive choices), `Pagination` (20 rows a page) and
`Button` with `loading`. Default control height 48 px (`h-12`), `lg` 56 px; in the dashboard fields,
selects, dates and buttons are 44 px everywhere (48 px for `lg`) so a row of chips, a dropdown and a
button line up (`dash-dense`, D113). Checkboxes and radios have one global look (20 px, 3:1 border,
brand green when on). Layout kit `components/layout/`: `PageHeader` (title, one line of help, a note,
the main actions on the right) and `Section` and `FieldRow` (a card with a heading inside it, never a
`legend` on its edge). App pieces: `components/app-shell/` (`BaShell`, `DashShell`, `BottomNav`,
`SideNav`, `TopBar`, `ThemeToggle`, `CommandMenu`), `components/states/` (`EmptyState`, `ErrorState`,
`PageSkeleton`, and the shaped skeletons in `skeletons.tsx`), `components/feedback/top-progress.tsx`.
Status is always a color AND an icon AND a word (`components/kpi/status-pill.tsx`).

## Layout rules

- BA: single column, bottom navigation (Hari Ini, Jual, Performa, Riwayat, Akun), one primary
  action per screen in a bar above it (thumb zone). Count lists group the 31 products by range.
- Manager and SPV (`/dasbor`): from the `lg` breakpoint a sidebar and no top bar at all (D112): the logo
  with its subtitle, the "Mode gelap" switch right under it, "Cari halaman" (Ctrl K), the menu (with
  Akun) and who is signed in. On phones and tablets a top bar with the logo and the theme button only, and
  a bottom bar with four destinations and a "Lainnya" sheet (it closes after a choice, on any route
  change and on Esc).
- Wide tables scroll inside their own focusable region (`ScrollRegion`); the page itself never
  scrolls sideways. Grid items may shrink below their content (`.grid > *` in `globals.css`), which
  keeps 320 px phones inside the width.
- Every list has a loading skeleton, an empty state with a next step, and an error state with retry.
- Microcopy: friendly and concise Indonesian; "kamu" for BA, neutral form for supervisors.

## Charts (D114)

Recharts, themed from the `--chart-*` tokens, loaded lazily and only on the dashboard. Straight lines
between points (a day's count is a count; a smoothed curve would invent values), a soft fade under
the line, and the day, week or month that is still running drawn dashed with a hollow point and a
"Masih berjalan" note in the tooltip. Bar charts mark the latest bar and print each value on it. A
chart that has no data is an empty state, not an empty plot. Every chart has an invisible table for a
screen reader beside it. The Data Traffic funnel is four named rows with proportional bars. The entry
animation is CSS (`data-in`), not Recharts' own, and stops with reduced motion.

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


## Revisi 3: pilot dengan data nyata (D105 sampai D119)

- **Satu sistem**: huruf (D106), warna (D107), kontrol (D108, D113), pemuatan (D109), halaman 20 baris
  (D110), logo topeng satu berkas (D111), rangka dashboard tanpa header di laptop (D112), grafik (D114).
- **Logo**: `BrandMark` (burung, topeng CSS dari `/icons/mark-white.png`, warna `--primary`) dan nama
  `Tractivity` dalam Poppins berwarna `--brand-wordmark` (`#17a57f` di kedua tema, D131; logo dikecualikan dari aturan kontras WCAG 1.4.3, penguji aksesibilitas hanya melewatkan elemen `data-brand-wordmark`), sejajar; tinggi burung 1,6 kali huruf di setiap
  ukuran (`BrandLockup`, ukuran `md` dan `lg`). Tidak ada tulisan Regenesis.
- **Gerak**: halaman masuk dengan fade dan naik sedikit (`page-enter`), daftar bergulir bertahap
  (`rise-list`), data baru memudar masuk (`data-in`), tekan mengecil sedikit, hover menggeser ikon,
  kotak centang memunculkan tandanya, `<details>` memutar panah, tema berganti dengan View Transitions bila
  ada. Semuanya mati dengan `prefers-reduced-motion`.
- **Pemuatan**: bilah progres di atas layar, kerangka berbentuk isi sebenarnya, tombol dengan pemintal.
- **Aksesibilitas**: setiap kontrol baru diuji axe di dua tema (`a11y.spec.ts`), dropdown dan menu perintah
  adalah combobox dengan listbox, menu aksi memakai Radix, tabel grafik tersembunyi, target sentuh BA tetap 48 px.
- **Cetak dan laporan**: kepala cetak, kartu tanpa bayangan, kode pemulihan dicetak sendiri; Excel dengan
  kepala hijau dan lembar Info (D119).

## Revision 4 additions (D131 to D133)

- **Scrolling.** `scroll-behavior: smooth` (off for `prefers-reduced-motion`), a brand green scrollbar
  (`scrollbar-color` plus the `::-webkit-scrollbar` fallback), `scrollbar-gutter: stable` on laptops with a mouse so
  a dialog that locks the scroll cannot shift the page, and a round back-to-top button that exists only after the
  page has been scrolled (`ScrollTop`, `data-scroll-top`, left out of the sticky budget of `fit.spec.ts`).
- **Sidebar.** Entries are grouped under small headings (Pantau, Toko, Kendali, Kelola, Sistem); the foot shows the name
  and role with a clock (time, weekday and date in Jakarta, device clock, display only) on the right.
- **Menus.** `Menu` is not modal: a modal menu locks the page scroll, which removes the scrollbar and moves a table
  sideways by its width.
- **Failure views.** `ErrorPanel` takes `contact`, which adds `ContactAdmin` (a WhatsApp link to the administrator);
  `ErrorState` always carries the quiet one line version.
- **Forms in dialogs.** `FormDialog` is the one dialog with a form: title, fields, an error line, Cancel and Save with a
  spinner; Enter submits.
