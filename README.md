# OSG15 basit veri seti

KAP'taki 54 GYO için OSG15 hesabında kullanılan ham veriler: piyasa değeri, defter değeri, FAVÖK, temettü, cari oran girdileri
(dönen varlıklar, KV yükümlülükler), toplam yükümlülükler, toplam varlıklar, hasılat ve — en önemlisi — **kira geliri** ile
**kira/hasılat**. Tutarlar raporlarda yazdığı gibi (kümülatif); TÜFE düzeltmesi ya da yıllıklandırma yok.

Site (parola korumalı) dört sekme: **Veri**, **Onaylar**, **Karar hafızası**, **Agent**. "Excel indir" sitedeki güncel hâli
(agent katmanı ve onaylar uygulanmış) formüllü Excel olarak indirir. Python'un ürettiği toplu Excel: `public/data/OSG15_Basit.xlsx`.

## Kira geliri: rapor zinciri

Son rapor (ör. 9A26) → aynı yılın ara raporları (6A26, 3A26) → son yıllık rapor (12A25). Kiranın bulunduğu **ilk rapor** seçilir;
kira/hasılat o raporun kira ve hasılatından hesaplanır. Sitede satıra tıklayınca tüm zincir, Excel'de "Kira raporları" sayfası.

Bir rapordaki kira kaynağı, öncelik sırasıyla:
1. Elle okunan tutar (`data/kira-elle.json`, tahmini olanlar hariç)
2. Karar hafızasındaki dipnot okuması (`data/hafiza.json`; enflasyonla güncellenmiş tahminler hariç)
3. Dipnottaki hasılat tablosundan otomatik okuma (`scripts/motor/kira.py`)
4. Karar hafızasındaki onaylı kalıcı kural (hasılatın tamamı kira / kira yok)

Önceki raporlarda (ör. 2025 yıllık) kira olarak tanımlanan kalem 2026 raporunda başka adla geçiyorsa (ör. "Yurtiçi satışlar") yine
kira kabul edilir; tespit **Eşleme** ve uyarı. Onay bekleyen kurallar ancak hiçbir raporda kira okunamazsa kullanılır.
Karar hafızası "kira yok" derken bir raporda kira satırı okunursa çelişki uyarısı açılır ve zincir okunan raporu kullanır.

Tespit: Doğrudan (dipnotta açık kira satırı) · Yorum (çok satırlı, bölüm raporlaması, faaliyet raporu) · Eşleme · Karar (onaylı / onay bekliyor).

## Agent ve karar hafızası

- **Agent** (`lib/agent.mjs`) hafta içi 09:12'de (ve Agent sekmesindeki düğmeyle) KAP'ı tarar. Evrendeki bir GYO'nun yeni finansal raporunu
  bulunca XBRL'den bilanço, hasılat, FAVÖK okur ve raporu kira zincirinin başına ekler. Konsolide rapor esas. Günde bir kez İş Yatırım'dan PD ve temettüyü tazeler.
- Agent PDF okumaz: onaylı kalıcı kural varsa kirayı kendisi belirler; yoksa zincir önceki raporun kira/hasılatını kullanır ve **Onaylar**'a
  o raporun kira tutarını girme kararı (isteğe bağlı) düşer. Tutar girilince zincir yeni raporu kullanır.
- Hafıza Netlify Blobs'ta (`osg15basit`). Başlangıç hâli `public/data/hafiza-baslangic.json` (python üretir); depodaki değişiklikler üstüne yazılır.
- Agent'ın yeni rapor katmanı, python veri seti aynı ya da daha yeni raporla yeniden üretilince kendiliğinden devreden çıkar.
- Hesap motoru `public/lib/motor.mjs` (tarayıcı ve agent ortak). `node test/karsilastir.mjs` motoru python sonuçlarıyla karşılaştırır.

## Güncelleme

```bash
# 1) KAP raporları (finansal rapor + faaliyet raporu)
python3 scripts/motor/fetch.py search
python3 scripts/motor/katalog.py
cat data/cache/tarihsel/idx.txt | xargs -P 6 -n 10 python3 scripts/motor/kap_parse.py
python3 -c "import sys; sys.path.insert(0,'scripts/motor'); import veri, pdf, concurrent.futures as cf
g = veri.plan()
with cf.ThreadPoolExecutor(6) as ex: list(ex.map(lambda kv: pdf.indir(*kv), g.items()))"
# 2) Piyasa değeri ve temettü (İş Yatırım)
python3 scripts/piyasa.py
# 3) Veri seti + Excel + başlangıç karar hafızası
python3 scripts/basit.py
# teşhis: her raporda kira okuması
python3 scripts/kira_tara.py
```

Yerel deneme: `npm install && npm run yerel` → http://localhost:8888 (durum `.yerel-depo/` altında).

## Netlify

Publish directory `public`, build komutu yok (Netlify `package.json`'daki `@netlify/blobs`'u kendisi kurar), functions `netlify/functions`.
Ortam değişkeni `SITE_PASSWORD` tanımlanmalı (kullanıcı adı serbest).
