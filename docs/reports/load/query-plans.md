# Rencana kueri pada setahun data

`scripts/load/explain.sql` dijalankan pada basis data `uriage_load` (365 hari data contoh: 22.816
transaksi, 34.970 baris item, 31 produk, 25 outlet). Kueri ditulis tangan agar sama bentuknya dengan
`src/server/services/analytics.ts`, `sales.ts` dan `exports.ts`. Tidak ada indeks yang ditambahkan: tidak ada
kueri yang melewati 50 ms.

| Kueri | Waktu eksekusi | Catatan |
|---|---|---|
| 1. Peringkat BA setahun | 29 ms | Pemindaian berurutan `sales` dan `sale_items` (hampir semua baris termasuk dalam setahun, jadi itulah yang benar) |
| 2. Peringkat produk setahun | 13 ms | sama |
| 3. Daftar penjualan staf, 101 terbaru dalam sebulan | 0,8 ms | indeks tanggal, top-N heapsort |
| 4. Log penjualan untuk ekspor, satu kueri untuk seluruh tahun | 50 ms | sebelumnya satu kueri per 100 transaksi (sekitar 230 kueri): ekspor Excel setahun 5,8 sampai 6,2 detik, kini 1,4 detik |
| 5. Riwayat satu BA | 0,3 ms | `sales_ba_date_idx` |
| 6. Hari kerja yang belum ditutup | 0,03 ms | `shifts_open_idx` (indeks parsial) |
| 7. Panel live hari ini | 0,02 ms | `sales_date_idx` |

Waktu dari ujung ke ujung (`scripts/load/probe.mjs`, satu per satu, termasuk sesi, JSON dan jaringan lokal) ada di
`probe-before.json` dan `probe-after.json`: p50 31 sampai 48 ms untuk semua endpoint dasbor setahun,
`attainment` rentang setahun 163 ms.

## Keluaran mentah

```
Pager usage is off.
Timing is off.
=== 1. ranking of BAs over a year (units, transactions, active days)
                                                               QUERY PLAN                                                                
-----------------------------------------------------------------------------------------------------------------------------------------
 GroupAggregate (actual time=24.858..29.188 rows=10.00 loops=1)
   Group Key: s.ba_id
   Buffers: shared hit=836
   ->  Sort (actual time=24.470..25.440 rows=33842.00 loops=1)
         Sort Key: s.ba_id, s.id
         Sort Method: quicksort  Memory: 3080kB
         Buffers: shared hit=833
         ->  Hash Join (actual time=5.997..12.625 rows=33842.00 loops=1)
               Hash Cond: (i.sale_id = s.id)
               Buffers: shared hit=830
               ->  Seq Scan on sale_items i (actual time=0.006..1.418 rows=34970.00 loops=1)
                     Buffers: shared hit=361
               ->  Hash (actual time=5.850..5.850 rows=22134.00 loops=1)
                     Buckets: 32768  Batches: 1  Memory Usage: 1726kB
                     Buffers: shared hit=469
                     ->  Seq Scan on sales s (actual time=0.009..3.115 rows=22134.00 loops=1)
                           Filter: ((voided_at IS NULL) AND (business_date <= CURRENT_DATE) AND (business_date >= (CURRENT_DATE - 364)))
                           Rows Removed by Filter: 729
                           Buffers: shared hit=469
 Planning:
   Buffers: shared hit=301
 Planning Time: 0.967 ms
 Execution Time: 29.425 ms
(23 rows)

=== 2. ranking of products over a year
                                                                  QUERY PLAN                                                                   
-----------------------------------------------------------------------------------------------------------------------------------------------
 Limit (actual time=13.324..13.329 rows=31.00 loops=1)
   Buffers: shared hit=833
   ->  Sort (actual time=13.323..13.326 rows=31.00 loops=1)
         Sort Key: (sum(i.qty)) DESC
         Sort Method: quicksort  Memory: 27kB
         Buffers: shared hit=833
         ->  HashAggregate (actual time=13.296..13.300 rows=31.00 loops=1)
               Group Key: i.product_id
               Batches: 1  Memory Usage: 32kB
               Buffers: shared hit=830
               ->  Hash Join (actual time=4.670..10.206 rows=33842.00 loops=1)
                     Hash Cond: (i.sale_id = s.id)
                     Buffers: shared hit=830
                     ->  Seq Scan on sale_items i (actual time=0.006..1.200 rows=34970.00 loops=1)
                           Buffers: shared hit=361
                     ->  Hash (actual time=4.633..4.634 rows=22134.00 loops=1)
                           Buckets: 32768  Batches: 1  Memory Usage: 1294kB
                           Buffers: shared hit=469
                           ->  Seq Scan on sales s (actual time=0.008..2.672 rows=22134.00 loops=1)
                                 Filter: ((voided_at IS NULL) AND (business_date <= CURRENT_DATE) AND (business_date >= (CURRENT_DATE - 364)))
                                 Rows Removed by Filter: 729
                                 Buffers: shared hit=469
 Planning:
   Buffers: shared hit=35
 Planning Time: 0.319 ms
 Execution Time: 13.355 ms
(26 rows)

=== 3. the staff sales list: newest 101 sales of a month
                                               QUERY PLAN                                               
--------------------------------------------------------------------------------------------------------
 Limit (actual time=0.748..0.764 rows=101.00 loops=1)
   Buffers: shared hit=46
   ->  Sort (actual time=0.747..0.753 rows=101.00 loops=1)
         Sort Key: server_time DESC, id DESC
         Sort Method: top-N heapsort  Memory: 77kB
         Buffers: shared hit=46
         ->  Index Scan using sales_date_idx on sales s (actual time=0.017..0.335 rows=1826.00 loops=1)
               Index Cond: ((business_date >= (CURRENT_DATE - 29)) AND (business_date <= CURRENT_DATE))
               Index Searches: 1
               Buffers: shared hit=43
 Planning:
   Buffers: shared hit=75
 Planning Time: 0.321 ms
 Execution Time: 0.786 ms
(14 rows)

=== 4. the sales log for a download: every item of a year in one query
                                                         QUERY PLAN                                                          
-----------------------------------------------------------------------------------------------------------------------------
 Sort (actual time=45.173..46.977 rows=34891.00 loops=1)
   Sort Key: s.server_time DESC, s.id DESC, p.sort_order
   Sort Method: external merge  Disk: 4208kB
   Buffers: shared hit=836, temp read=526 written=527
   ->  Hash Join (actual time=6.307..26.978 rows=34891.00 loops=1)
         Hash Cond: (i.product_id = p.id)
         Buffers: shared hit=833
         ->  Hash Join (actual time=6.294..22.709 rows=34891.00 loops=1)
               Hash Cond: (s.outlet_id = o.id)
               Buffers: shared hit=832
               ->  Hash Join (actual time=6.285..18.176 rows=34891.00 loops=1)
                     Hash Cond: (s.ba_id = u.id)
                     Buffers: shared hit=831
                     ->  Hash Join (actual time=6.279..14.103 rows=34891.00 loops=1)
                           Hash Cond: (i.sale_id = s.id)
                           Buffers: shared hit=830
                           ->  Seq Scan on sale_items i (actual time=0.001..1.401 rows=34970.00 loops=1)
                                 Buffers: shared hit=361
                           ->  Hash (actual time=6.256..6.257 rows=22816.00 loops=1)
                                 Buckets: 32768  Batches: 1  Memory Usage: 2419kB
                                 Buffers: shared hit=469
                                 ->  Seq Scan on sales s (actual time=0.005..2.909 rows=22816.00 loops=1)
                                       Filter: ((business_date <= CURRENT_DATE) AND (business_date >= (CURRENT_DATE - 364)))
                                       Rows Removed by Filter: 47
                                       Buffers: shared hit=469
                     ->  Hash (actual time=0.004..0.004 rows=13.00 loops=1)
                           Buckets: 1024  Batches: 1  Memory Usage: 9kB
                           Buffers: shared hit=1
                           ->  Seq Scan on users u (actual time=0.002..0.003 rows=13.00 loops=1)
                                 Buffers: shared hit=1
               ->  Hash (actual time=0.006..0.007 rows=25.00 loops=1)
                     Buckets: 1024  Batches: 1  Memory Usage: 10kB
                     Buffers: shared hit=1
                     ->  Seq Scan on outlets o (actual time=0.003..0.004 rows=25.00 loops=1)
                           Buffers: shared hit=1
         ->  Hash (actual time=0.011..0.012 rows=31.00 loops=1)
               Buckets: 1024  Batches: 1  Memory Usage: 11kB
               Buffers: shared hit=1
               ->  Seq Scan on products p (actual time=0.005..0.007 rows=31.00 loops=1)
                     Buffers: shared hit=1
 Planning:
   Buffers: shared hit=315
 Planning Time: 1.002 ms
 Execution Time: 49.614 ms
(44 rows)

=== 5. one BA: the sales of today and the history list
                                                   QUERY PLAN                                                   
----------------------------------------------------------------------------------------------------------------
 Limit (actual time=0.117..0.269 rows=100.00 loops=1)
   Buffers: shared hit=47
   InitPlan 1
     ->  Index Scan using users_username_key on users (actual time=0.017..0.018 rows=1.00 loops=1)
           Index Cond: (username = 'ba01'::text)
           Index Searches: 1
           Buffers: shared hit=2
   ->  Incremental Sort (actual time=0.115..0.257 rows=100.00 loops=1)
         Sort Key: s.business_date DESC, s.server_time DESC
         Presorted Key: s.business_date
         Full-sort Groups: 3  Sort Method: quicksort  Average Memory: 27kB  Peak Memory: 27kB
         Buffers: shared hit=47
         ->  Index Scan Backward using sales_date_idx on sales s (actual time=0.042..0.218 rows=106.00 loops=1)
               Filter: (ba_id = (InitPlan 1).col1)
               Rows Removed by Filter: 1019
               Index Searches: 1
               Buffers: shared hit=47
 Planning:
   Buffers: shared hit=7
 Planning Time: 0.218 ms
 Execution Time: 0.298 ms
(21 rows)

=== 6. open work days of earlier days (the "not closed" check)
                                               QUERY PLAN                                               
--------------------------------------------------------------------------------------------------------
 Limit (actual time=0.013..0.013 rows=0.00 loops=1)
   Buffers: shared hit=4
   InitPlan 1
     ->  Index Scan using users_username_key on users (actual time=0.005..0.005 rows=1.00 loops=1)
           Index Cond: (username = 'ba01'::text)
           Index Searches: 1
           Buffers: shared hit=2
   ->  Index Scan Backward using shifts_open_idx on shifts (actual time=0.012..0.012 rows=0.00 loops=1)
         Index Cond: (business_date < CURRENT_DATE)
         Filter: (ba_id = (InitPlan 1).col1)
         Rows Removed by Filter: 1
         Index Searches: 1
         Buffers: shared hit=4
 Planning:
   Buffers: shared hit=120
 Planning Time: 0.622 ms
 Execution Time: 0.028 ms
(17 rows)

=== 7. the live panel: sales of today with the BA and outlet
                                             QUERY PLAN                                              
-----------------------------------------------------------------------------------------------------
 Limit (actual time=0.010..0.011 rows=0.00 loops=1)
   Buffers: shared hit=2
   ->  Sort (actual time=0.010..0.010 rows=0.00 loops=1)
         Sort Key: server_time DESC
         Sort Method: quicksort  Memory: 25kB
         Buffers: shared hit=2
         ->  Index Scan using sales_date_idx on sales s (actual time=0.007..0.007 rows=0.00 loops=1)
               Index Cond: (business_date = CURRENT_DATE)
               Filter: (voided_at IS NULL)
               Index Searches: 1
               Buffers: shared hit=2
 Planning Time: 0.123 ms
 Execution Time: 0.023 ms
(13 rows)

```
