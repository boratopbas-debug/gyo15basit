"""OSG15 basit veri seti.
Her GYO için: piyasa değeri, defter değeri, FAVÖK, temettü, cari oran girdileri, yükümlülükler, varlıklar, hasılat ve
— en önemlisi — kira geliri ile kira/hasılat oranı. TÜFE düzeltmesi ya da yıllıklandırma yok: her rapor kendi kümülatif tutarlarıyla.

Kira zinciri: son rapor (ör. 9A26) → aynı yılın ara raporları (6A26, 3A26) → son yıllık rapor (12A25).
Kiranın okunabildiği ilk rapor seçilir; kira/hasılat oranı o raporun kira ve hasılatından hesaplanır.
Bir rapordaki kira kaynağı (öncelik sırasıyla):
  1. Elle okunan tutar (data/kira-elle.json; tahmini olanlar hariç)
  2. Karar hafızasındaki o rapora ait tutar (data/hafiza.json; tahmin/enflasyon güncellemesi olanlar hariç)
  3. Dipnottaki hasılat tablosundan otomatik okuma
  4. Karar hafızasındaki onaylı kalıcı kural (hasılatın tamamı kira / kira yok)
Hiçbir raporda bulunamazsa onay bekleyen kalıcı kural kullanılır (uyarıyla). 2025 yıllıkta kira denip 2026 raporunda başka adla
geçen kalem (ör. "Yurtiçi satışlar") kira kabul edilir ve uyarı açılır.

Çıktı: public/data/basit.json, public/data/hafiza-baslangic.json, public/data/OSG15_Basit.xlsx
Kullanım: python3 scripts/basit.py"""
import json, os, re, sys, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'motor'))
import build as B          # noqa: E402
import veri as V           # noqa: E402
import kira as K           # noqa: E402
from ortak import rapor, kalem, carpan   # noqa: E402

PIYASA = json.load(open(os.path.join(ROOT, 'data', 'piyasa.json')))
HAFIZA = json.load(open(os.path.join(ROOT, 'data', 'hafiza.json')))
ELLE = {k: v for k, v in json.load(open(os.path.join(ROOT, 'data', 'kira-elle.json'))).items() if not k.startswith('_')}
TAHMIN = re.compile(r'enflasyon|TÜFE|dönemlendi|tahmin', re.I)
# 2025 yıllıkta (ya da önceki yılın raporunda) "kira" olarak adlandırılan kalemin 2026 raporlarında başka adla geçtiği şirketler
ESLEME = re.compile(r'FY25.*(aynı kalem|"Kira gelirleri")|Yurt ?[iİ]çi [sS]atış', re.I)


def fl(liste, seviye, tur, alan, metin, **ek):
    liste.append({'seviye': seviye, 'tur': tur, 'alan': alan, 'metin': metin, **ek})


def mn(x):
    return f'{x / 1e6:,.1f} mn'.replace(',', 'X').replace('.', ',').replace('X', '.') if x is not None else '—'


def kod(x):
    return f"{x['ay']}A{str(x['donemSonu'])[2:4]}"


def seri(k):
    """Son rapor, aynı mali yılın ara raporları (yeniden eskiye), son yıllık rapor."""
    s, fy, _ = V.raporlar(k)
    if not s:
        return []
    out = [s]
    for a in (9, 6, 3):
        if a < s['ay']:
            x = V.ara_rapor(k, s, s['ay'] - a)
            if x:
                out.append(x)
    if fy:
        out.append(fy)
    return out


def kira_oku(k, x, son, yillik):
    """Bir rapordaki kümülatif kira: (tutar TL | None, tespit, kaynak). tespit: Doğrudan | Yorum | Karar (onaylı) | Karar (onay bekliyor)"""
    r = rapor(x['idx']); c = carpan(r)
    rev, _ = kalem(r, 'REV', 0); revo, _ = kalem(r, 'REV', 1)
    el = ELLE.get(k, {})
    anahtar = 'donem' if x is son else 'yillik' if x is yillik else f"rapor{x['ay']}"
    e = el.get(anahtar)
    if isinstance(e, dict) and e.get('tutar') is not None and e.get('tespit') != 'tahmini':
        if anahtar != 'donem' or kod(x) in e.get('kaynak', '') or not re.search(r'\d+A\d\d', e.get('kaynak', '')):
            return float(e['tutar']), ('Doğrudan' if e['tespit'] == 'dogrudan' else 'Yorum'), 'Elle okunan: ' + e['kaynak']
    h = HAFIZA.get(k) or {}
    o = h.get('oneri') or {}
    if o.get('tip') == 'tutar' and h.get('kaynakIdx') == x['idx'] and o.get('tutar') is not None and not TAHMIN.search(o.get('not') or ''):
        return float(o['tutar']), ('Doğrudan' if h.get('durum') == 'onaylandi' else 'Yorum'), f"Dipnot (elle okundu, {'onaylı' if h.get('durum') == 'onaylandi' else 'onay bekliyor'}): {o.get('not') or ''}"
    m = B.metin(x['idx'])
    if m and rev:
        ik = K.iki_sutun(m, rev / c, (revo or 0) / c)
        if ik['cari'] is not None:
            return ik['cari'] * c, ('Doğrudan' if ik['durum'] == 'bulundu' else 'Yorum'), 'Dipnot (otomatik okuma): ' + ik['not'] + ''.join(f" | {a['metin']}" for a in ik['satirlar'][:3])
        d = K.dipnot(m, rev / c)
        if d['tutar'] is not None:
            return d['tutar'] * c, ('Doğrudan' if d['durum'] == 'bulundu' else 'Yorum'), 'Dipnot (otomatik okuma): ' + d['not'] + ''.join(f" | {a['metin']}" for a in d['satirlar'][:3])
    tip = o.get('tip')
    if tip in ('tamami', 'sifir'):
        # 2025 yıllıkta / önceki raporlarda tanımlanan kalemin 2026'da başka adla geçmesi: kira kabul (ya da satış ise kira yok), uyarıyla
        t = 'Eşleme' if ESLEME.search(o.get('not') or '') else 'Karar (onaylı)' if h.get('durum') == 'onaylandi' else 'Karar (onay bekliyor)'
        return ((rev or 0.0) if tip == 'tamami' else 0.0), t, ('Hasılatın tamamı kira' if tip == 'tamami' else 'Kira yok') + f" (karar hafızası): {o.get('not') or ''}"
    return None, None, ('Dipnotlu PDF metne çevrilemedi (taranmış olabilir)' if not m else 'Hasılat dipnotunda kira satırı okunamadı')


def kira_zinciri(k, f):
    ss = seri(k)
    if not ss:
        return [], None
    son, yillik = ss[0], (ss[-1] if ss[-1]['ay'] == 12 and len(ss) > 1 else None)
    rap = []
    for x in ss:
        r = rapor(x['idx'])
        rev, _ = kalem(r, 'REV', 0)
        fav, _ = B.favok(r, 0)
        kira, tespit, kaynak = kira_oku(k, x, son, yillik)
        fa = B.faaliyet_raporu(k, x)
        rap.append({'faaliyet': V.kap(fa['disclosureIndex']) if fa else None, 'donem': kod(x), 'idx': x['idx'], 'url': V.kap(x['idx']), 'ay': x['ay'], 'donemSonu': str(x['donemSonu']), 'nitelik': x['nitelik'],
                    'hasilat': rev, 'favok': fav, 'kira': kira, 'tespit': tespit, 'kaynak': kaynak,
                    'oran': (kira / rev) if (kira is not None and rev) else None})
    return rap, secim(rap)


def secim(rap):
    """Kiranın bulunduğu ilk rapor; onay bekleyen kurallar ancak başka hiçbir raporda okuma yoksa."""
    for i, x in enumerate(rap):
        if x['kira'] is not None and x['tespit'] != 'Karar (onay bekliyor)':
            return i
    for i, x in enumerate(rap):
        if x['kira'] is not None:
            return i
    return None


def kira_flagleri(k, rap, i, f):
    if i is None:
        fl(f, 'kritik', 'eksik', 'kira', 'Kira geliri hiçbir raporda (' + ', '.join(x['donem'] for x in rap) + ') bulunamadı; raporlardan girilmeli')
        return
    x = rap[i]
    if i > 0:
        atlanan = ', '.join(y['donem'] for y in rap[:i])
        fl(f, 'uyari', 'kaynak', 'kira', f"Kira {atlanan} raporunda bulunamadı; kira ve kira/hasılat {x['donem']} raporundan ({x['kaynak'][:160]})")
    if x['tespit'] == 'Eşleme':
        fl(f, 'uyari', 'esleme', 'kira', f"{x['donem']}: kalem bu raporda \"kira\" adıyla geçmiyor; önceki raporlardaki tanıma göre değerlendirildi — {x['kaynak'][:260]}")
    elif x['tespit'] == 'Yorum':
        h = HAFIZA.get(k) or {}
        not_ = (h.get('oneri') or {}).get('not') or ''
        if ESLEME.search(x['kaynak'] + ' ' + not_):
            fl(f, 'uyari', 'esleme', 'kira', f"Kalem {x['donem']} raporunda \"kira\" adıyla geçmiyor; önceki raporlarda kira olarak tanımlandığı için kira kabul edildi: {x['kaynak'][:260]}")
        else:
            fl(f, 'uyari', 'cikarim', 'kira', f"{x['donem']} kira tutarı dipnotta tek ve açık bir kira satırı değil: {x['kaynak'][:260]}")
    elif x['tespit'] == 'Karar (onay bekliyor)':
        fl(f, 'uyari', 'onay', 'kira', f"{x['donem']}: {x['kaynak'][:260]} — karar hafızasında onay bekliyor")
    elif x['tespit'] == 'Karar (onaylı)':
        h = HAFIZA.get(k) or {}
        not_ = (h.get('oneri') or {}).get('not') or ''
        if ESLEME.search(not_):
            fl(f, 'uyari', 'esleme', 'kira', f"{x['donem']}: kalem raporda \"kira\" adıyla geçmiyor, önceki raporlardaki tanıma göre kabul edildi: {x['kaynak'][:240]}")
        else:
            fl(f, 'bilgi', 'karar', 'kira', f"{x['donem']}: {x['kaynak'][:260]}")
    if x['oran'] is not None and x['oran'] > 1.0005:
        fl(f, 'kritik', 'oran', 'kira', f"{x['donem']} kira ({mn(x['kira'])}) hasılattan ({mn(x['hasilat'])}) büyük; raporlardan kontrol edin")
    for y in rap:
        if y is not x and y['oran'] is not None and y['oran'] > 1.0005:
            fl(f, 'bilgi', 'oran', 'kira', f"{y['donem']} raporunda okunan kira ({mn(y['kira'])}) hasılattan ({mn(y['hasilat'])}) büyük (seçilen rapor değil)")
    sifir = (HAFIZA.get(k) or {}).get('oneri', {}).get('tip') == 'sifir'
    okunan = [y['donem'] for y in rap if y['tespit'] in ('Doğrudan', 'Yorum') and (y['kira'] or 0) > 0]
    if sifir and okunan:
        fl(f, 'uyari', 'celiski', 'kira', f"Karar hafızası 'kira yok' diyor ama {', '.join(okunan)} raporunda kira satırı okundu; zincir okunan raporu kullandı")
    # bilgi: raporlar arası oran farkı
    oranlar = [(y['donem'], y['oran']) for y in rap if y['oran'] is not None and y['tespit'] in ('Doğrudan', 'Yorum')]
    if len(oranlar) > 1 and max(o for _, o in oranlar) - min(o for _, o in oranlar) > 0.15:
        fl(f, 'bilgi', 'oran', 'kira', 'Kira/hasılat raporlar arasında farklı: ' + ', '.join(f'{d} %{o * 100:.0f}' for d, o in oranlar))


def temettu(k):
    t = PIYASA['sirketler'][k]['temettu']
    bugun = dt.date.fromisoformat(PIYASA['sirketler'][k]['tarih'] or str(dt.date.today()))
    yil = [x for x in t if x['tarih'][:4] == str(bugun.year)]
    ltm = [x for x in t if bugun - dt.timedelta(days=365) < dt.date.fromisoformat(x['tarih']) <= bugun]
    return yil, ltm


def sirket(k):
    f = []
    o = {'k': k, 'u': B.UNVAN[k], 'flags': f}
    rap, i = kira_zinciri(k, f)
    if not rap:
        fl(f, 'kritik', 'eksik', 'genel', "KAP'ta finansal rapor bulunamadı")
        return o
    s = rap[0]
    rp = rapor(s['idx'])
    bs = {}
    for key in ('TA', 'CA', 'TL', 'CL', 'EQ', 'EQT', 'CASH', 'CFI', 'STB', 'CPLTB', 'LTB', 'OFL_C', 'OFL_N'):
        bs[key], ad = kalem(rp, key, 0)
        if key == 'EQ' and ad == 'ifrs-full_Equity':
            fl(f, 'uyari', 'eksik', 'dd', "Ana ortaklığa ait özkaynak XBRL'de yok; toplam özkaynak defter değeri olarak alındı")
    for key, a in {'TA': 'Toplam varlıklar', 'CA': 'Dönen varlıklar', 'TL': 'Toplam yükümlülükler', 'CL': 'KV yükümlülükler', 'EQ': 'Defter değeri (özkaynak)'}.items():
        if bs[key] is None:
            fl(f, 'kritik', 'eksik', key.lower(), f"{a} son raporun XBRL'inde bulunamadı; raporlardan tamamlanmalı")
    if bs['TL'] is None and bs['TA'] is not None and bs['EQT'] is not None:
        bs['TL'] = bs['TA'] - bs['EQT']
        f[-1]['metin'] += f' (geçici: toplam varlıklar − toplam özkaynak = {mn(bs["TL"])})'
    nd = sum(bs[x] or 0 for x in ('STB', 'CPLTB', 'LTB', 'OFL_C', 'OFL_N')) - (bs['CASH'] or 0) - (bs['CFI'] or 0)
    if bs['CASH'] is None:
        fl(f, 'uyari', 'eksik', 'nd', "Nakit ve nakit benzerleri XBRL'de yok; net borçta 0 alındı")
    if s['hasilat'] is None:
        fl(f, 'kritik', 'eksik', 'hasilat', "Son raporda hasılat XBRL'de yok")

    pz = PIYASA['sirketler'][k]
    if not pz['pd']:
        fl(f, 'kritik', 'eksik', 'pd', "Piyasa değeri İş Yatırım'dan alınamadı")
    yil, ltm = temettu(k)
    tem_yil, tem_ltm = sum(x['tutar'] for x in yil), sum(x['tutar'] for x in ltm)
    gelecek = [x for x in yil if x['tarih'] > pz['tarih']]
    if gelecek:
        fl(f, 'bilgi', 'temettu', 'temettu', 'Takvim yılı temettüsüne henüz ödenmemiş taksit dahil: ' + ', '.join(f"{x['tarih']} {mn(x['tutar'])}" for x in gelecek))

    kira_flagleri(k, rap, i, f)
    yr = next((x for x in rap if x['ay'] == 12 and x is not s), None)
    o.update({
        'donemSonu': s['donemSonu'], 'ay': s['ay'], 'donem': s['donem'], 'nitelik': s['nitelik'], 'rapor': s['url'], 'faaliyet': s['faaliyet'],
        'fiyatTarihi': pz['tarih'], 'fiyat': pz['fiyat'], 'pd': pz['pd'],
        'dd': bs['EQ'], 'ozkaynak': bs['EQT'], 'ta': bs['TA'], 'ca': bs['CA'], 'tl': bs['TL'], 'cl': bs['CL'], 'nd': nd,
        'ndDetay': {x: bs[x] for x in ('STB', 'CPLTB', 'LTB', 'OFL_C', 'OFL_N', 'CASH', 'CFI')},
        'hasilat': s['hasilat'], 'favok': s['favok'],
        'yillik': {'donem': yr['donem'], 'url': yr['url'], 'hasilat': yr['hasilat'], 'favok': yr['favok']} if yr else None,
        'temettuYil': tem_yil, 'temettuLtm': tem_ltm, 'temettuOdemeler': yil, 'temettuListe': pz['temettu'],
        'kiraRaporlar': rap, 'kiraSecim': i,
    })
    return o


def hafiza_baslangic(rows):
    """Karar hafızası: her şirket için son rapora ait kira kararı. Kalıcı kurallar (tamami/sifir) gyo15 hafızasından;
    dönem tutarı veri setindeki okumadan (doğrudan okunmuşsa onaylı, yorum ise onay bekliyor; okunamadıysa boş, isteğe bağlı)."""
    h = {}
    bugun = dt.date.today().isoformat()
    for r in rows:
        if not r.get('kiraRaporlar'):
            continue
        k, son = r['k'], r['kiraRaporlar'][0]
        d = HAFIZA.get(k) or {}
        o = d.get('oneri') or {}
        tip = o.get('tip') if o.get('tip') in ('tamami', 'sifir') else 'tutar'
        if tip == 'tutar':
            okundu = son['kira'] is not None and not (son['tespit'] or '').startswith('Karar')
            oneri = {'tip': 'tutar', 'tutar': son['kira'] if okundu else None, 'not': son['kaynak'] if okundu else
                     f"{son['donem']} raporunda kira okunamadı ({son['kaynak']}); dipnotta ya da faaliyet raporunda tutar varsa girin. Girilmezse önceki raporun kira/hasılat oranı kullanılır."}
            durum = 'onaylandi' if (okundu and son['tespit'] == 'Doğrudan') else 'bekliyor'
            onaylayan = (d.get('onaylayan') or 'İlk tarama') if durum == 'onaylandi' else None
        else:
            oneri = {'tip': tip, 'not': o.get('not') or ''}
            durum, onaylayan = d.get('durum', 'bekliyor'), d.get('onaylayan')
        did = f"kira-{k}-{son['donem']}"
        h[did] = {'id': did, 'tur': 'kira', 'k': k, 'konu': 'Kira geliri tespiti', 'donem': son['donem'], 'donemSonu': son['donemSonu'], 'raporIdx': son['idx'],
                  'oneri': oneri, 'kalicilik': 'kalici' if tip != 'tutar' else 'donem', 'durum': durum, 'onaylayan': onaylayan,
                  'tarih': (d.get('tarih') or bugun) if durum == 'onaylandi' else None,
                  'olusturan': 'İlk tarama', 'olusma': d.get('tarih') or bugun, 'notlar': d.get('notlar') or [], 'gecmis': [],
                  'kaynak': {'rapor': son['url'], 'faaliyet': son['faaliyet']}}
    return h


def main():
    rows = [sirket(k) for k in B.UNVAN]
    out = {'olusturma': dt.datetime.now().isoformat(timespec='minutes'), 'fiyatTarihi': max(r.get('fiyatTarihi') or '' for r in rows), 'satirlar': rows}
    json.dump(out, open(os.path.join(ROOT, 'public', 'data', 'basit.json'), 'w'), ensure_ascii=False, default=str, separators=(',', ':'))
    json.dump(hafiza_baslangic(rows), open(os.path.join(ROOT, 'public', 'data', 'hafiza-baslangic.json'), 'w'), ensure_ascii=False, default=str, indent=1)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import excel
    excel.yaz(out, os.path.join(ROOT, 'public', 'data', 'OSG15_Basit.xlsx'))
    n = {s: sum(1 for r in rows for x in r['flags'] if x['seviye'] == s) for s in ('kritik', 'uyari', 'bilgi')}
    print('yazıldı', len(rows), 'şirket; flag', n)


if __name__ == '__main__':
    main()
