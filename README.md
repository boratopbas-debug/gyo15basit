# OSG15 basit veri seti

KAP'taki 54 GYO için OSG15 hesabında kullanılan ham veriler: piyasa değeri, defter değeri, FAVÖK, temettü, cari oran girdileri
(dönen varlıklar, KV yükümlülükler), toplam yükümlülükler, toplam varlıklar, **kira geliri** ve **hasılat**.
Akım kalemleri **son 12 / 6 / 3 ay** olarak verilir. Oranlar sitede ve Excel'de (formül olarak) hazır; eksik ya da tutarsız veri flag'lenir.

Site: `public/index.html` (statik, parola korumalı). Excel: `public/data/OSG15_Basit.xlsx`.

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

Publish directory `public`, build komutu yok. Ortam değişkeni `SITE_PASSWORD` tanımlanmalı (kullanıcı adı serbest).
