# OSG15 basit veri seti

KAP'taki 54 GYO için OSG15 hesabında kullanılan ham veriler: piyasa değeri, defter değeri, FAVÖK, temettü, cari oran girdileri
(dönen varlıklar, KV yükümlülükler), toplam yükümlülükler, toplam varlıklar, **kira geliri** ve **hasılat**.
Akım kalemleri **son 12 / 6 / 3 ay** olarak verilir. Oranlar sitede ve Excel'de (formül olarak) hazır; eksik ya da tutarsız veri flag'lenir.

Site (parola korumalı) dört sekme: **Veri**, **Onaylar**, **Karar hafızası**, **Agent**. "Excel indir" sitedeki güncel hâli
(agent katmanı ve onaylar uygulanmış) formüllü Excel olarak indirir. Python'un ürettiği toplu Excel: `public/data/OSG15_Basit.xlsx`.

## Agent ve karar hafızası

- **Agent** (`lib/agent.mjs`) hafta içi 09:12'de (ve Agent sekmesindeki düğmeyle) KAP'ı tarar. Evrendeki bir GYO'nun yeni finansal raporunu
  bulunca XBRL'den bilanço, hasılat, FAVÖK (cari + önceki yıl) okur, 12/6/3 ay köprülerini kurar. Konsolide rapor esas; aynı dönemin
  konsolide olmayan raporu atlanır. Günde bir kez İş Yatırım'dan PD ve temettüyü tazeler.
- **Kira**: karar hafızasında kalıcı kural (hasılatın tamamı kira / kira yok) onaylıysa agent yeni dönemde kendisi uygular. Dönemlik tutarda
  önceki dönem kira/hasılat oranıyla öneri üretir; dönem kirası ve önceki yıl aynı dönem kirası (karşılaştırmalı sütun) **Onaylar**'da girilir.
- **Kontrol kararları**: kira > hasılat, negatif pencere gibi kritik durumlarda açılır. Mevcut değeri kabul et / öneriyi uygula
  (pencere hasılatı × kümülatif oran) / değer gir. Onaylanan düzeltme hesaba uygulanır.
- **TÜFE seviyesi**: yeni dönem sonu veri setinde yoksa agent, raporlardaki yeniden düzenlenmiş önceki yıl sonu toplam varlıklarından
  medyan seviye önerir; onaylanana kadar flag'li kullanılır.
- Hafıza Netlify Blobs'ta (`osg15basit`). Başlangıç hâli `public/data/hafiza-baslangic.json` (python üretir); depodaki değişiklikler üstüne yazılır.
- Agent'ın yeni rapor katmanı, python veri seti aynı ya da daha yeni raporla yeniden üretilince kendiliğinden devreden çıkar.
- Hesap motoru `public/lib/motor.mjs` (tarayıcı ve agent ortak). `node test/karsilastir.mjs` motoru python sonuçlarıyla karşılaştırır.

Yerel deneme: `npm install && npm run yerel` → http://localhost:8888 (durum `.yerel-depo/` altında).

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
# 3) Veri seti + Excel
python3 scripts/basit.py
```

Sonra `public/data/basit.json` ve `OSG15_Basit.xlsx` commit edilir; Netlify `main`'den yayımlar.

## Hesap

| Kalem | Kaynak |
|---|---|
| Piyasa değeri | İş Yatırım, toplam sermaye × son kapanış |
| Defter değeri | XBRL ana ortaklığa ait özkaynak (yoksa toplam özkaynak + flag) |
| Varlıklar, yükümlülükler, dönen varlık, KV yükümlülük | Son raporun XBRL'i |
| FAVÖK | Brüt kâr + pazarlama + GY + Ar-Ge + amortisman |
| Temettü | İş Yatırım ödeme tablosu; takvim yılı (kararlı taksitler dahil) ve son 12 ay |
| Hasılat, kira, FAVÖK 12 ay | son rapor + yıllık × TÜFE − önceki yıl aynı dönem |
| 6 ay / 3 ay | son rapor − aynı yılın ara raporu × TÜFE |
| Kira | Hasılat dipnotu, faaliyet raporunda teyit; yoksa karar hafızası (`data/hafiza.json`), elle okunanlar `data/kira-elle.json` |

**Kira/hasılat > %100:** pencere tutarı iki raporun farkı olduğundan, ara/yıllık raporda sonradan değişen sınıflama (ör. "Diğer" gelirin
sonraki raporda kiraya ya da başka kaleme geçmesi) kira tarafını hasılattan büyük gösterebilir. Değer değiştirilmez; **kritik flag** açılır,
referans olarak son raporun kümülatif kira/hasılat oranı yazılır.

`scripts/motor/` gyo15 reposundaki veri hattının kopyasıdır (KAP arama, XBRL ayrıştırma, dipnot/faaliyet raporu okuma, köprüler).

## Netlify

Publish directory `public`, build komutu yok (Netlify `package.json`'daki `@netlify/blobs`'u kendisi kurar), functions `netlify/functions`. Ortam değişkeni `SITE_PASSWORD` tanımlanmalı (kullanıcı adı serbest).
