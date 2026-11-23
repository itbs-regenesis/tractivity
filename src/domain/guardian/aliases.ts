/**
 * The header names the Guardian report parser recognises, in ONE place (R5). The real Guardian
 * export is not known yet, so the parser is built for variation: a header is matched after case,
 * blanks and punctuation are removed, first as a whole and then as a part of a longer title
 * ("Nama Outlet (Guardian)" still counts as an outlet). To teach it a new spelling, add it here.
 *
 * Which column is which:
 *  - outlet: the store, as Guardian names it (matched with `outlets.guardian_name`, D149)
 *  - product: the product, as Guardian names it (matched with `products.guardian_name`)
 *  - qty: the units sold
 *  - date: the day of the sale (optional; with it, lines of other months are set aside)
 */
export const HEADER_ALIASES = {
  outlet: [
    'outlet',
    'nama outlet',
    'kode outlet',
    'toko',
    'nama toko',
    'store',
    'store name',
    'nama store',
    'cabang',
    'nama cabang',
    'branch',
    'lokasi',
    'site',
    'nama site',
  ],
  product: [
    'produk',
    'nama produk',
    'product',
    'product name',
    'item',
    'item name',
    'nama item',
    'description',
    'item description',
    'deskripsi',
    'deskripsi barang',
    'barang',
    'nama barang',
    'artikel',
    'article',
    'article description',
    'sku name',
    'nama sku',
  ],
  qty: [
    'qty',
    'quantity',
    'jumlah',
    'jml',
    'unit',
    'units',
    'terjual',
    'qty terjual',
    'qty sold',
    'sold',
    'sales qty',
    'sales quantity',
    'penjualan qty',
    'jumlah terjual',
    'jml terjual',
    'pcs',
  ],
  date: [
    'tanggal',
    'date',
    'tgl',
    'tanggal transaksi',
    'tgl transaksi',
    'transaction date',
    'sales date',
    'tanggal penjualan',
    'posting date',
  ],
} as const satisfies Record<'outlet' | 'product' | 'qty' | 'date', readonly string[]>;
