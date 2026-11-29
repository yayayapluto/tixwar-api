# ADR 009 — Hapus sharding, MongoDB jadi single replica set `rs0`

## Konteks

Sharding native (ADR 004) membuat stack lokal berat dan rumit: 3 config server, 3 shard, `mongos`, dan init script sharded cluster, plus aturan unique index yang harus diawali shard key dan query admin scatter-gather. Untuk skala final project ini, beban itu tidak sebanding dengan manfaatnya: traffic demo dan benchmark tidak membutuhkan scale horizontal MongoDB.

## Keputusan

- MongoDB berjalan sebagai single replica set `rs0` (satu anggota di Compose lokal), bukan sharded cluster. Tidak ada `mongos`, config server, shard key, reshard, atau `verify-sharding`.
- `MONGODB_URI` menunjuk service `mongo` di Compose (`mongodb://mongo:27017/tixwar?replicaSet=rs0...`) atau `localhost` untuk native; transaksi multi-dokumen tetap jalan karena replica set, bukan standalone.
- Indeks tetap compound seperti di `migrations/002-indexes.ts` (`orders {userId,_id}`, `tickets {userId,code}`, `processedEvents {userId,eventId,consumer}`), tanpa kewajiban diawali shard key.
- `userId` tetap `usr_` + UUIDv4 dan tetap disertakan di semua query transaksi.
- ADR 004 dinyatakan digantikan oleh ADR ini. Bagian PRD yang menyebut sharding (§6.2, §9.5, Lampiran A) dinyatakan tidak berlaku sampai PRD diperbarui menyeluruh; catatan amandemen ditambahkan di kepala `docs/PRD.md`.

## Yang dihapus

- `src/infra/db/shard-metrics.ts` → diganti `src/infra/db/mongo-metrics.ts` (hanya koneksi server + status replica set).
- `collectShardDistribution`, `listShards`, `getCollectionShardKey` di `src/infra/db/client.ts`; `SHARDED_COLLECTIONS` / `UNSHARDED_COLLECTIONS` di `src/infra/db/collections.ts`; gauge `mongodb_shard_documents`.
- `migrations/004-shard-collections.ts`, `scripts/reshard.ts`, `scripts/verify-sharding.ts`, `tests/integration/sharding.test.ts`, `docker/mongo/init-shard.sh` → diganti `docker/mongo/init-replica.sh` (`rs.initiate()`).
- Service Compose sharded cluster → satu service `mongo` + `mongo-init`; profil `ha` dihapus.
- Target `just test-sharding`, `just verify-sharding`, `just reshard-dry-run`, `just up-ha`, dan script npm `reshard` / `verify-sharding`.

## Alternatif

- Pertahankan sharding: ditolak, kerumitan operasional dan aturan indeksnya tidak sebanding dengan skala proyek.
- Turun ke standalone MongoDB (tanpa replica set): ditolak, transaksi multi-dokumen order + outbox butuh replica set.
- Replica set 3 anggota lokal: ditolak untuk sekarang, satu anggota cukup untuk dev/demo dan lebih ringan; HA node-level memang bukan janji topologi lokal ini.

## Konsekuensi

- Tidak ada scale horizontal MongoDB; bila traffic menuntutnya, scale vertikal dulu, sharding hanya lewat ADR baru.
- Query admin lintas user menjadi query biasa, bukan scatter-gather.
- Unique index tidak lagi terikat aturan shard key, tetapi tetap dipertahankan compound demi query per user.
- Migrasi lama `004-shard-collections` tidak lagi dijalankan pada database baru; database lama yang sudah ter-shard tidak dimigrasikan oleh PR ini (butuh dump/restore manual bila dipakai lagi).
- Metrik per shard hilang dari Grafana; metrik MongoDB yang tersisa adalah operasi, durasi, koneksi server, dan status replica set.

## Bukti

- `just check` (Biome + `tsc --noEmit`) hijau.
- `just test` (unit) hijau.
- `just test-integration` dijalankan pada stack baru (MongoDB `rs0` + Redis lokal); hasilnya dicatat di PR.
