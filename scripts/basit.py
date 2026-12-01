"""OSG15 basit veri seti.
Her GYO için: piyasa değeri, defter değeri, FAVÖK, temettü, cari oran girdileri, yükümlülükler, varlıklar,
kira geliri ve hasılat (son 12 / 6 / 3 ay). Eksik ya da şüpheli veri flag'lenir.

Akım kalemleri (hasılat, kira, FAVÖK) motor/veri.py'deki köprüden gelir:
    12 ay = cari dönem + son yıllık × TÜFE katsayısı − önceki yıl aynı dönem
    6 / 3 ay = son rapor (kümülatif) − aynı yılın ara raporu × TÜFE katsayısı
Bilanço kalemleri son raporun XBRL'inden, PD ve temettü İş Yatırım'dan (scripts/piyasa.py).

Çıktı: public/data/basit.json, public/data/OSG15_Basit.xlsx
Kullanım: python3 scripts/basit.py"""
import json, os, sys, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'motor'))
import build as B          # noqa: E402
import veri as V           # noqa: E402
from ortak import rapor, kalem   # noqa: E402

PIYASA = json.load(open(os.path.join(ROOT, 'data', 'piyasa.json')))
PENCERE = ('12', '6', '3')
KALEM = (('hasilat', 'Hasılat'), ('kira', 'Kira geliri'), ('favok', 'FAVÖK'))


def fl(liste, seviye, tur, alan, metin):
    liste.append({'seviye': seviye, 'tur': tur, 'alan': alan, 'metin': metin})


def mn(x):
    return f'{x / 1e6:,.1f} mn'.replace(',', 'X').replace('.', ',').replace('X', '.') if x is not None else '—'


def akim(r, w):
    """Pencere w için (hasilat, kira, favok) değerleri ve köprü bileşenleri."""
    if w == '12':
        out = {}
        for k, _ in KALEM:
            x = r[k]
            yontem = 'kopru'
            if k == 'kira' and x.get('ltmFormul') == 'yilliklandir':
                yontem = 'yilliklandir'
            elif r['ay'] == 12:
                yontem = 'yillik'
            elif x.get('yillik') is None or x.get('onceki') is None:
                yontem = 'yilliklandir' if x.get('ltm') is not None else 'yok'
            out[k] = {'deger': x.get('ltm'), 'yontem': yontem, 'cari': x.get('donem'), 'cikan': x.get('yillik'), 'kf': r.get('kf'),
                      'onceki': x.get('onceki')}
        return out
    p = (r.get('pencere') or {}).get(w)
    if not p:
        return {k: {'deger': None, 'yontem': 'yok'} for k, _ in KALEM}
    return {k: {'deger': p[k]['deger'], 'yontem': p['yontem'], 'cari': p[k].get('cari'), 'cikan': p[k].get('ara'), 'kf': p.get('kf'),
                'onceki': None} for k, _ in KALEM}


def temettu(k):
    t = PIYASA['sirketler'][k]['temettu']
    bugun = dt.date.fromisoformat(PIYASA['sirketler'][k]['tarih'] or str(dt.date.today()))
    yil = [x for x in t if x['tarih'][:4] == str(bugun.year)]
    ltm = [x for x in t if bugun - dt.timedelta(days=365) < dt.date.fromisoformat(x['tarih']) <= bugun]
    return yil, ltm


def raporlar(r):
    """Agent'ın yeni raporlarda pencere köprüsü kurabilmesi için şirketin kümülatif rapor serisi:
    son yıllık rapor + aynı mali yılın ara raporları + son rapor (önceki yıl aynı dönem tutarlarıyla).
    Tutarlar her raporun kendi dönem sonu alım gücünde; dönemler arası taşıma TÜFE seviyeleriyle (tufe)."""
    out = []
    fy = None
    if r.get('yillik') and r['hasilat'].get('yillik') is not None:
        fr = rapor(r['yillik']['idx'])
        ta_fy, _ = kalem(fr, 'TA', 0) if fr else (None, None)
        fy = {'idx': r['yillik']['idx'], 'ay': 12, 'donemSonu': str(r['yillik']['donemSonu']), 'hasilat': r['hasilat']['yillik'],
              'kira': r['kira'].get('yillik'), 'favok': r['favok']['yillik'], 'ta': ta_fy, 'kiraKaynak': r['kira'].get('yillikKaynak')}
        out.append(fy)
    for w in ('6', '3'):
        p = (r.get('pencere') or {}).get(w) or {}
        a = p.get('ara')
        if p.get('yontem') == 'kopru' and a and not any(x['idx'] == a['idx'] for x in out):
            out.append({'idx': a['idx'], 'ay': a['ay'], 'donemSonu': str(a['donemSonu']), 'hasilat': p['hasilat']['ara'], 'kira': p['kira']['ara'],
                        'favok': p['favok']['ara'], 'kiraKaynak': p['kira'].get('araKaynak')})
    out.append({'idx': r['rapor']['idx'], 'ay': r['ay'], 'donemSonu': str(r['donemSonu']), 'hasilat': r['hasilat']['donem'], 'kira': r['kira']['donem'],
                'favok': r['favok']['donem'], 'kiraKaynak': r['kira'].get('donemKaynak'),
                'onceki': {'hasilat': r['hasilat'].get('onceki'), 'kira': r['kira'].get('onceki'), 'favok': r['favok'].get('onceki')},
                'kiraOncekiKaynak': r['kira'].get('oncekiKaynak'),
                'yontem12': {'kira': 'yilliklandir'} if r['kira'].get('ltmFormul') == 'yilliklandir' else {}})
    out.sort(key=lambda x: x['donemSonu'])
    return out, (fy['idx'] if fy else None)


def donem_kodu(ay, donem_sonu):
    return f"{ay}A{str(donem_sonu)[2:4]}"


def hafiza_baslangic(rows):
    """Karar hafızası: (1) her şirketin kira tespiti kararı (gyo15 onaylı hafızasından), (2) kritik flag'ler için kontrol kararları."""
    eski = json.load(open(os.path.join(ROOT, 'data', 'hafiza.json')))
    h = {}
    bugun = dt.date.today().isoformat()
    for r in rows:
        if 'ta' not in r:
            continue
        k, son = r['k'], r['raporlar'][-1]
        d = eski.get(k) or {}
        o = d.get('oneri') or {'tip': 'tutar', 'not': r['kiraKaynak']['donem']}
        tip = o.get('tip', 'tutar')
        donem = donem_kodu(son['ay'], son['donemSonu'])
        oneri = {'tip': tip, 'not': o.get('not') or r['kiraKaynak']['donem']}
        if tip == 'tutar':
            oneri['tutar'] = son['kira']     # veri setindeki dönem kirası (dipnot / elle kontrol)
            oneri['oncekiTutar'] = (son.get('onceki') or {}).get('kira')
            oneri['oncekiNot'] = son.get('kiraOncekiKaynak')
        h[f'kira-{k}-{donem}'] = {
            'id': f'kira-{k}-{donem}', 'tur': 'kira', 'k': k, 'konu': 'Kira geliri tespiti', 'donem': donem, 'donemSonu': son['donemSonu'], 'raporIdx': son['idx'],
            'oneri': oneri, 'kalicilik': 'kalici' if tip in ('tamami', 'sifir') else 'donem',
            'durum': d.get('durum', 'bekliyor'), 'onaylayan': d.get('onaylayan'), 'tarih': d.get('tarih'),
            'olusturan': 'İlk tarama (11.11.2026)', 'olusma': d.get('tarih') or bugun, 'notlar': d.get('notlar') or [], 'gecmis': [],
            'kaynak': {'rapor': r['rapor'], 'faaliyet': r.get('faaliyet')},
        }
        for x in r['flags']:
            if x['seviye'] != 'kritik' or x['tur'] not in ('oran', 'eksik'):
                continue
            alan = x['alan']
            m = alan[:-2] if alan.endswith('12') else alan[:-1]
            w = alan[len(m):]
            deger = oneri_deger = None
            if m in ('kira', 'hasilat') and w in ('12', '6', '3'):
                deger = r['akim'][w][m]['deger']
                if m == 'kira' and r['kiraRefOran'] is not None and r['akim'][w]['hasilat']['deger'] is not None:
                    oneri_deger = r['akim'][w]['hasilat']['deger'] * min(1.0, r['kiraRefOran'])
            kid = f'kontrol-{k}-{alan}-{donem}'
            h[kid] = {
                'id': kid, 'tur': 'kontrol', 'k': k, 'konu': f'Veri kontrolü: {alan}', 'donem': donem, 'raporIdx': son['idx'], 'alan': alan,
                'gerekce': x['metin'], 'oneri': {'mevcut': deger, 'deger': oneri_deger,
                                                  'not': 'Öneri: pencere hasılatı × son raporun kümülatif kira/hasılat oranı' if oneri_deger is not None else 'Raporlardan değer girilmeli'},
                'kalicilik': 'donem', 'durum': 'bekliyor', 'onaylayan': None, 'tarih': None, 'olusturan': 'Veri seti (basit.py)', 'olusma': bugun,
                'notlar': [], 'gecmis': [], 'kaynak': {'rapor': r['rapor'], 'faaliyet': r.get('faaliyet')},
            }
    return h


def sirket(k):
    r = V.sirket(k)
    f = []
    o = {'k': k, 'u': r['u'], 'flags': f}
    # veri.py flag'leri (olumlu teyitler hariç)
    for x in r['flags']:
        if x['tur'] == 'teyit':
            continue
        m = x['metin'].lower()
        alan = 'kira' if 'kira' in m else 'hasilat' if 'hasılat' in m else 'favok' if 'favök' in m else 'genel'
        fl(f, x['seviye'], x['tur'], alan, x['metin'])
    if 'TA' not in r:
        return o
    rp = rapor(r['rapor']['idx'])
    bs = {}
    for key in ('TA', 'CA', 'TL', 'CL', 'EQ', 'EQT', 'CASH', 'CFI', 'STB', 'CPLTB', 'LTB', 'OFL_C', 'OFL_N'):
        bs[key], ad = kalem(rp, key, 0)
        if key == 'EQ' and ad == 'ifrs-full_Equity':
            fl(f, 'uyari', 'eksik', 'dd', 'Ana ortaklığa ait özkaynak XBRL\'de yok; toplam özkaynak defter değeri olarak alındı')
    ad = {'TA': 'Toplam varlıklar', 'CA': 'Dönen varlıklar', 'TL': 'Toplam yükümlülükler', 'CL': 'KV yükümlülükler', 'EQ': 'Defter değeri (özkaynak)'}
    for key, a in ad.items():
        if bs[key] is None:
            fl(f, 'kritik', 'eksik', key.lower(), f'{a} son raporun XBRL\'inde bulunamadı; raporlardan tamamlanmalı')
    if bs['TL'] is None and bs['TA'] is not None and bs['EQT'] is not None:
        bs['TL'] = bs['TA'] - bs['EQT']
        f[-1]['metin'] += f' (geçici: toplam varlıklar − toplam özkaynak = {mn(bs["TL"])})'
    borc = [bs[x] for x in ('STB', 'CPLTB', 'LTB', 'OFL_C', 'OFL_N')]
    nd = sum(x or 0 for x in borc) - (bs['CASH'] or 0) - (bs['CFI'] or 0)
    if bs['CASH'] is None:
        fl(f, 'uyari', 'eksik', 'nd', 'Nakit ve nakit benzerleri XBRL\'de yok; net borçta 0 alındı')

    pz = PIYASA['sirketler'][k]
    if not pz['pd']:
        fl(f, 'kritik', 'eksik', 'pd', 'Piyasa değeri İş Yatırım\'dan alınamadı')
    yil, ltm = temettu(k)
    tem_yil, tem_ltm = sum(x['tutar'] for x in yil), sum(x['tutar'] for x in ltm)
    if abs(tem_yil - tem_ltm) > 1:
        fl(f, 'bilgi', 'temettu', 'temettu', f'Temettü: {dt.date.today().year} takvim yılı ödemeleri ({mn(tem_yil)}) ile son 12 ayda ödenen ({mn(tem_ltm)}) farklı; '
           'ödeme tarihleri: ' + ', '.join(f"{x['tarih']} {mn(x['tutar'])}" for x in sorted({x['tarih']: x for x in yil + ltm}.values(), key=lambda z: z['tarih'])))
    gelecek = [x for x in yil if x['tarih'] > pz['tarih']]
    if gelecek:
        fl(f, 'bilgi', 'temettu', 'temettu', 'Takvim yılı temettüsüne henüz ödenmemiş taksit dahil: ' + ', '.join(f"{x['tarih']} {mn(x['tutar'])}" for x in gelecek))

    ak = {w: akim(r, w) for w in PENCERE}
    # dönem kümülatif kira/hasılat oranı (referans)
    ref = r['kira']['donem'] / r['hasilat']['donem'] if r['hasilat']['donem'] else None
    for w in PENCERE:
        h, ki, fv = ak[w]['hasilat']['deger'], ak[w]['kira']['deger'], ak[w]['favok']['deger']
        for key, a in KALEM:
            if ak[w][key]['deger'] is None:
                fl(f, 'kritik', 'eksik', f'{key}{w}', f'{a} (son {w} ay) hesaplanamadı: köprü için gereken rapor ya da tutar yok')
        if h is not None and ki is not None:
            if h <= 0 and ki > 0:
                fl(f, 'kritik', 'oran', f'kira{w}', f'Son {w} ay hasılat {mn(h)} (sıfır/negatif) ama kira {mn(ki)}: dönem düzeltmesi/sınıflama farkı; raporlardan kontrol edin')
            elif h > 0 and ki > h * 1.0005:
                fl(f, 'kritik', 'oran', f'kira{w}', f'Son {w} ay kira ({mn(ki)}) hasılattan ({mn(h)}) büyük, oran %{ki / h * 100:.0f}. '
                   f'Köprüdeki dönem düzeltmesi/yeniden sınıflama kaynaklı olabilir. Referans: son raporun kümülatif kira/hasılat oranı %{(ref or 0) * 100:.0f}')
            if ki < 0:
                fl(f, 'kritik', 'oran', f'kira{w}', f'Son {w} ay kira negatif ({mn(ki)}): köprü bileşenleri kontrol edilmeli')
            if h < -1e4:
                fl(f, 'kritik', 'oran', f'hasilat{w}', f'Son {w} ay hasılat negatif ({mn(h)}): önceki dönem raporu yeniden düzenlenmiş olabilir')
        yk, yh = ak[w]['kira']['yontem'], ak[w]['hasilat']['yontem']
        if yk != yh and 'yok' not in (yk, yh):
            fl(f, 'uyari', 'yontem', f'kira{w}', f'Son {w} ay: kira "{yk}", hasılat "{yh}" yöntemiyle hesaplandı; oran iki farklı yöntemi karşılaştırıyor')
        if yk == 'orantili':
            fl(f, 'uyari', 'tahmini', f'kira{w}', f'Son {w} ay ara rapor yok: dönem tutarları × {w}/{r["ay"]} ile orantılandı')

    o.update({
        'donemSonu': r['donemSonu'], 'ay': r['ay'], 'nitelik': r['nitelik'], 'rapor': r['rapor']['url'],
        'faaliyet': (r.get('faaliyet') or {}).get('url'), 'yillikRapor': (r.get('yillik') or {}).get('url'),
        'fiyatTarihi': pz['tarih'], 'fiyat': pz['fiyat'], 'pd': pz['pd'],
        'dd': bs['EQ'], 'ozkaynak': bs['EQT'], 'ta': bs['TA'], 'ca': bs['CA'], 'tl': bs['TL'], 'cl': bs['CL'], 'nd': nd,
        'ndDetay': {x: bs[x] for x in ('STB', 'CPLTB', 'LTB', 'OFL_C', 'OFL_N', 'CASH', 'CFI')},
        'temettuYil': tem_yil, 'temettuLtm': tem_ltm, 'temettuOdemeler': yil, 'temettuListe': pz['temettu'],
        'akim': ak, 'kiraRefOran': ref,
        'kiraKaynak': {'donem': r['kira'].get('donemKaynak'), 'yillik': r['kira'].get('yillikKaynak'), 'onceki': r['kira'].get('oncekiKaynak'),
                       '6': ((r.get('pencere') or {}).get('6') or {}).get('kira', {}).get('araKaynak'),
                       '3': ((r.get('pencere') or {}).get('3') or {}).get('kira', {}).get('araKaynak')},
        'kiraTespit': {'12': r['kira'].get('tespit12'), 'donem': r['kira'].get('tespit')},
        'faaliyetTeyit': r['kira'].get('faaliyetTeyit'),
        'formul12': r.get('formul'),
    })
    o['raporlar'], o['fy'] = raporlar(r)
    if r['kira'].get('tespit') not in ('Doğrudan',) and not any(x['tur'] == 'cikarim' for x in f):
        fl(f, 'uyari', 'cikarim', 'kira', f'Kira dönem tutarı dipnotta açık satır değil ({r["kira"].get("tespit")}): {r["kira"].get("donemKaynak")}')
    if not r['kira'].get('faaliyetTeyit') and r['kira'].get('donem'):
        fl(f, 'bilgi', 'teyit', 'kira', 'Dönem kira tutarı faaliyet raporunda birebir bulunamadı (teyit yok)')
    return o


def main():
    rows = [sirket(k) for k in B.UNVAN]
    out = {'olusturma': dt.datetime.now().isoformat(timespec='minutes'), 'fiyatTarihi': max(r.get('fiyatTarihi') or '' for r in rows),
           'tufe': {str(d): v for d, v in sorted(B.TUFE_L.items())}, 'satirlar': rows}
    json.dump(out, open(os.path.join(ROOT, 'public', 'data', 'basit.json'), 'w'), ensure_ascii=False, default=str, separators=(',', ':'))
    json.dump(hafiza_baslangic(rows), open(os.path.join(ROOT, 'public', 'data', 'hafiza-baslangic.json'), 'w'), ensure_ascii=False, default=str, indent=1)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import excel
    excel.yaz(out, os.path.join(ROOT, 'public', 'data', 'OSG15_Basit.xlsx'))
    n = {s: sum(1 for r in rows for x in r['flags'] if x['seviye'] == s) for s in ('kritik', 'uyari', 'bilgi')}
    print('yazıldı', len(rows), 'şirket; flag', n)


if __name__ == '__main__':
    main()
