"""OSG15_Basit.xlsx: Veri (girdi + oran formülleri), Köprü (12/6/3 ay formülleri), Flagler, Temettü, Açıklama."""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.table import Table, TableStyleInfo

F = 'Arial'
MAVI = Font(name=F, color='0000FF', size=10)
SIYAH = Font(name=F, size=10)
YESIL = Font(name=F, color='008000', size=10)
BAS = Font(name=F, bold=True, color='FFFFFF', size=10)
BASFILL = PatternFill('solid', fgColor='1F3A5F')
GRUP = PatternFill('solid', fgColor='D9E1F2')
KRITIK = PatternFill('solid', fgColor='FFC7CE')
UYARI = PatternFill('solid', fgColor='FFEB9C')
TL = '#,##0;(#,##0);-'
YUZDE = '0.0%;(0.0%);-'
KAT = '0.00"x";(0.00"x");-'
INCE = Border(bottom=Side(style='thin', color='BFBFBF'))
YONTEM = {'kopru': 'Köprü', 'yillik': 'Yıllık rapor', 'yilliklandir': 'Yıllıklandırma', 'dogrudan': 'Doğrudan (rapor = pencere)',
          'orantili': 'Orantılama (ara rapor yok)', 'yok': 'Hesaplanamadı'}


def baslik(ws, row, basliklar, genislik=None):
    for i, b in enumerate(basliklar, 1):
        c = ws.cell(row, i, b)
        c.font, c.fill = BAS, BASFILL
        c.alignment = Alignment(wrap_text=True, vertical='center', horizontal='center')
    ws.row_dimensions[row].height = 42
    if genislik:
        for i, g in enumerate(genislik, 1):
            ws.column_dimensions[L(i)].width = g


def kopru_formul(yontem, w, ay, r):
    if yontem == 'kopru':
        return f'=E{r}+F{r}*G{r}-H{r}' if w == '12' else f'=E{r}-F{r}*G{r}'
    if yontem in ('yillik', 'dogrudan'):
        return f'=E{r}'
    if yontem == 'yilliklandir':
        return f'=E{r}*12/{ay}'
    if yontem == 'orantili':
        return f'=E{r}*{w}/{ay}'
    return None


def kopru_aciklama(yontem, w, ay):
    if yontem == 'kopru':
        return (f'{ay} ay + yıllık × TÜFE − önceki yıl {ay} ay' if w == '12' else f'{ay} ay − {ay - int(w)} ay ara rapor × TÜFE')
    if yontem == 'yilliklandir':
        return f'{ay} ay × 12/{ay}'
    if yontem == 'orantili':
        return f'{ay} ay × {w}/{ay}'
    return YONTEM.get(yontem, yontem)


def yaz(out, yol):
    rows = [r for r in out['satirlar'] if 'ta' in r]
    wb = Workbook()
    # ------------------------------------------------------------ Köprü (önce: Veri buraya bağlanır)
    kp = wb.active
    kp.title = 'Köprü'
    kb = ['Kod', 'Kalem', 'Pencere (ay)', 'Yöntem', 'Son rapor (kümülatif)', 'Çıkarılan / eklenen rapor (yıllık ya da ara)',
          'TÜFE katsayısı', 'Önceki yıl aynı dönem', 'Sonuç (TL)', 'Hesap', 'Kira kaynağı / tespit']
    baslik(kp, 1, kb, [9, 12, 9, 22, 18, 20, 10, 18, 18, 30, 80])
    ref = {}
    i = 2
    for r in rows:
        for w in ('12', '6', '3'):
            for key, ad in (('hasilat', 'Hasılat'), ('kira', 'Kira geliri'), ('favok', 'FAVÖK')):
                a = r['akim'][w][key]
                y = a['yontem']
                kp.cell(i, 1, r['k']); kp.cell(i, 2, ad); kp.cell(i, 3, int(w)); kp.cell(i, 4, YONTEM.get(y, y))
                for col, v in ((5, a.get('cari')), (6, a.get('cikan')), (7, a.get('kf')), (8, a.get('onceki'))):
                    if v is not None and not (y != 'kopru' and col in (6, 7, 8)):
                        c = kp.cell(i, col, v); c.font = MAVI; c.number_format = '0.0000' if col == 7 else TL
                fm = kopru_formul(y, w, r['ay'], i)
                hesap = kopru_aciklama(y, w, r['ay'])
                if fm:
                    # formül motorun sonucunu veriyor mu?
                    e, f_, g, h = (a.get('cari') or 0), (a.get('cikan') or 0), (a.get('kf') or 0), (a.get('onceki') or 0)
                    py = {'kopru': (e + f_ * g - h) if w == '12' else (e - f_ * g), 'yillik': e, 'dogrudan': e,
                          'yilliklandir': e * 12 / r['ay'], 'orantili': e * int(w) / r['ay']}[y]
                    if a['deger'] is not None and abs(py - a['deger']) > max(1, abs(a['deger']) * 0.001):
                        fm = a['deger']; hesap += ' — motor çıktısı (bileşenlerle birebir değil, flag\'lere bakın)'
                c = kp.cell(i, 9, fm if fm is not None else None)
                c.number_format = TL
                c.font = MAVI if not isinstance(fm, str) else SIYAH
                kp.cell(i, 10, hesap)
                if key == 'kira':
                    src = r['kiraKaynak']['donem'] if w == '12' else r['kiraKaynak'].get(w)
                    if w == '12':
                        src = f"Dönem: {r['kiraKaynak']['donem']} | Yıllık: {r['kiraKaynak']['yillik']} | Önceki: {r['kiraKaynak']['onceki']}"
                    kp.cell(i, 11, src)
                for col in range(1, 12):
                    kp.cell(i, col).border = INCE
                    if col in (1, 2, 3, 4, 10, 11):
                        kp.cell(i, col).font = SIYAH
                ref[(r['k'], key, w)] = i
                i += 1
    kp.freeze_panes = 'E2'
    kp.auto_filter.ref = f'A1:K{i - 1}'

    # ------------------------------------------------------------ Veri
    ws = wb.create_sheet('Veri', 0)
    ws['A1'] = 'OSG15 — GYO veri seti'; ws['A1'].font = Font(name=F, bold=True, size=13)
    ws['A2'] = (f"Finansal veriler: KAP, her şirketin en son finansal raporu (TMS 29, rapor dönem sonu TL). Piyasa değeri ve temettü: İş Yatırım, "
                f"{out['fiyatTarihi']} kapanışı. Oluşturma: {out['olusturma']}. Mavi = kaynaktan gelen tutar, yeşil = Köprü sayfasına bağlı, siyah = formül. "
                "Kırmızı hücre = kritik flag, sarı = uyarı (ayrıntı Flagler sayfasında).")
    ws['A2'].font = Font(name=F, size=9, italic=True)
    ws['A2'].alignment = Alignment(wrap_text=True, vertical='top')
    ws.merge_cells('A2:N2'); ws.row_dimensions[2].height = 40
    gruplar = [('Kimlik', 5), ('Piyasa', 1), ('Bilanço (son rapor)', 7), ('Hasılat', 3), ('Kira geliri', 3), ('FAVÖK', 3), ('Temettü (brüt nakit)', 2),
               ('Hesaplanan oranlar', 13), ('Flag', 3)]
    c0 = 1
    for ad, n in gruplar:
        ws.cell(3, c0, ad).font = Font(name=F, bold=True, size=10)
        for c in range(c0, c0 + n):
            ws.cell(3, c).fill = GRUP
        ws.merge_cells(start_row=3, start_column=c0, end_row=3, end_column=c0 + n - 1)
        ws.cell(3, c0).alignment = Alignment(horizontal='center')
        c0 += n
    H = ['Kod', 'Şirket', 'Dönem sonu', 'Rapor (ay)', 'Fiyat tarihi',
         'Piyasa değeri (TL)',
         'Defter değeri — ana ortaklık özkaynak (TL)', 'Toplam özkaynak (TL)', 'Toplam varlıklar (TL)', 'Dönen varlıklar (TL)',
         'Toplam yükümlülükler (TL)', 'KV yükümlülükler (TL)', 'Net borç (TL)',
         'Hasılat 12 ay', 'Hasılat 6 ay', 'Hasılat 3 ay', 'Kira 12 ay', 'Kira 6 ay', 'Kira 3 ay', 'FAVÖK 12 ay', 'FAVÖK 6 ay', 'FAVÖK 3 ay',
         'Takvim yılı (ödenen + kararlı taksit)', 'Son 12 ay ödenen',
         'PD/DD', 'Cari oran', 'Yükümlülük / Varlık', 'Temettü verimi (takvim yılı)', 'Temettü verimi (son 12 ay)', 'Firma değeri (TL)',
         'FD/FAVÖK 12 ay', 'Kira/Hasılat 12 ay', 'Kira/Hasılat 6 ay', 'Kira/Hasılat 3 ay', 'Kira/Varlık 12 ay', 'Kira/Varlık 6 ay (yıllık)', 'Kira/Varlık 3 ay (yıllık)',
         'Kritik', 'Uyarı', 'Flag özeti']
    baslik(ws, 4, H, [8, 26, 11, 7, 11, 17, 17, 17, 17, 16, 17, 16, 16] + [15] * 9 + [15, 15] + [9, 9, 10, 10, 10, 17, 10, 10, 10, 10, 10, 10, 10] + [7, 7, 70])
    kol = {h: i + 1 for i, h in enumerate(H)}
    C = lambda h: L(kol[h])
    alan_kol = {'pd': ['Piyasa değeri (TL)'], 'dd': ['Defter değeri — ana ortaklık özkaynak (TL)'], 'ta': ['Toplam varlıklar (TL)'],
                'ca': ['Dönen varlıklar (TL)'], 'tl': ['Toplam yükümlülükler (TL)'], 'cl': ['KV yükümlülükler (TL)'], 'nd': ['Net borç (TL)'],
                'temettu': ['Takvim yılı (ödenen + kararlı taksit)'], 'genel': ['Kod']}
    for k, a in (('hasilat', 'Hasılat'), ('kira', 'Kira'), ('favok', 'FAVÖK')):
        alan_kol[k] = [f'{a} 12 ay', f'{a} 6 ay', f'{a} 3 ay']
        for w in ('12', '6', '3'):
            alan_kol[f'{k}{w}'] = [f'{a} {w} ay'] + ([f'Kira/Hasılat {w} ay'] if k == 'kira' else [])
    for i, r in enumerate(rows, 5):
        v = {'Kod': r['k'], 'Şirket': r['u'], 'Dönem sonu': r['donemSonu'], 'Rapor (ay)': r['ay'], 'Fiyat tarihi': r['fiyatTarihi'],
             'Piyasa değeri (TL)': r['pd'], 'Defter değeri — ana ortaklık özkaynak (TL)': r['dd'], 'Toplam özkaynak (TL)': r['ozkaynak'],
             'Toplam varlıklar (TL)': r['ta'], 'Dönen varlıklar (TL)': r['ca'], 'Toplam yükümlülükler (TL)': r['tl'], 'KV yükümlülükler (TL)': r['cl'],
             'Net borç (TL)': r['nd'], 'Takvim yılı (ödenen + kararlı taksit)': r['temettuYil'], 'Son 12 ay ödenen': r['temettuLtm']}
        for h, x in v.items():
            c = ws.cell(i, kol[h], x)
            c.font = MAVI if isinstance(x, (int, float)) and h not in ('Rapor (ay)',) else SIYAH
            if isinstance(x, float) or h.endswith('(TL)') or h in ('Takvim yılı (ödenen + kararlı taksit)', 'Son 12 ay ödenen'):
                c.number_format = TL
        ws.cell(i, 1).hyperlink = r['rapor']; ws.cell(i, 1).font = Font(name=F, size=10, color='0563C1', underline='single')
        for key, a in (('hasilat', 'Hasılat'), ('kira', 'Kira'), ('favok', 'FAVÖK')):
            for w in ('12', '6', '3'):
                c = ws.cell(i, kol[f'{a} {w} ay'], f"='Köprü'!I{ref[(r['k'], key, w)]}")
                c.font, c.number_format = YESIL, TL
        n = i
        fm = {
            'PD/DD': (f'=IFERROR({C("Piyasa değeri (TL)")}{n}/{C("Defter değeri — ana ortaklık özkaynak (TL)")}{n},"")', KAT),
            'Cari oran': (f'=IFERROR({C("Dönen varlıklar (TL)")}{n}/{C("KV yükümlülükler (TL)")}{n},"")', KAT),
            'Yükümlülük / Varlık': (f'=IFERROR({C("Toplam yükümlülükler (TL)")}{n}/{C("Toplam varlıklar (TL)")}{n},"")', YUZDE),
            'Temettü verimi (takvim yılı)': (f'=IFERROR({C("Takvim yılı (ödenen + kararlı taksit)")}{n}/{C("Piyasa değeri (TL)")}{n},"")', '0.00%;(0.00%);-'),
            'Temettü verimi (son 12 ay)': (f'=IFERROR({C("Son 12 ay ödenen")}{n}/{C("Piyasa değeri (TL)")}{n},"")', '0.00%;(0.00%);-'),
            'Firma değeri (TL)': (f'={C("Piyasa değeri (TL)")}{n}+{C("Net borç (TL)")}{n}', TL),
            'FD/FAVÖK 12 ay': (f'=IFERROR({C("Firma değeri (TL)")}{n}/{C("FAVÖK 12 ay")}{n},"")', '0.0"x";(0.0"x");-'),
            'Kira/Hasılat 12 ay': (f'=IFERROR({C("Kira 12 ay")}{n}/{C("Hasılat 12 ay")}{n},"")', YUZDE),
            'Kira/Hasılat 6 ay': (f'=IFERROR({C("Kira 6 ay")}{n}/{C("Hasılat 6 ay")}{n},"")', YUZDE),
            'Kira/Hasılat 3 ay': (f'=IFERROR({C("Kira 3 ay")}{n}/{C("Hasılat 3 ay")}{n},"")', YUZDE),
            'Kira/Varlık 12 ay': (f'=IFERROR({C("Kira 12 ay")}{n}/{C("Toplam varlıklar (TL)")}{n},"")', '0.00%;(0.00%);-'),
            'Kira/Varlık 6 ay (yıllık)': (f'=IFERROR({C("Kira 6 ay")}{n}*2/{C("Toplam varlıklar (TL)")}{n},"")', '0.00%;(0.00%);-'),
            'Kira/Varlık 3 ay (yıllık)': (f'=IFERROR({C("Kira 3 ay")}{n}*4/{C("Toplam varlıklar (TL)")}{n},"")', '0.00%;(0.00%);-'),
        }
        for h, (f_, nf) in fm.items():
            c = ws.cell(i, kol[h], f_); c.font, c.number_format = SIYAH, nf
        kr = [x for x in r['flags'] if x['seviye'] == 'kritik']
        uy = [x for x in r['flags'] if x['seviye'] == 'uyari']
        ws.cell(i, kol['Kritik'], len(kr) or None).font = Font(name=F, size=10, bold=bool(kr), color='C00000')
        ws.cell(i, kol['Uyarı'], len(uy) or None).font = SIYAH
        ozet = '; '.join(x['metin'] for x in kr + uy)
        c = ws.cell(i, kol['Flag özeti'], (ozet[:300] + '…') if len(ozet) > 300 else ozet); c.font = Font(name=F, size=9)
        for x in r['flags']:
            if x['seviye'] == 'bilgi':
                continue
            for h in alan_kol.get(x['alan'], ['Kod']):
                cell = ws.cell(i, kol[h])
                if x['seviye'] == 'kritik' or cell.fill != KRITIK:
                    cell.fill = KRITIK if x['seviye'] == 'kritik' else UYARI
        for col in range(1, len(H) + 1):
            ws.cell(i, col).border = INCE
    son = 4 + len(rows)
    ws.freeze_panes = 'C5'
    ws.auto_filter.ref = f'A4:{L(len(H))}{son}'

    # ------------------------------------------------------------ Flagler
    fs = wb.create_sheet('Flagler')
    baslik(fs, 1, ['Kod', 'Şirket', 'Seviye', 'Tür', 'Alan', 'Açıklama', 'Son rapor (KAP)', 'Faaliyet raporu (KAP)'], [8, 24, 9, 11, 10, 110, 40, 40])
    j = 2
    sira = {'kritik': 0, 'uyari': 1, 'bilgi': 2}
    for r in out['satirlar']:
        for x in sorted(r['flags'], key=lambda z: sira[z['seviye']]):
            for col, val in enumerate([r['k'], r['u'], x['seviye'], x['tur'], x['alan'], x['metin'], r.get('rapor'), r.get('faaliyet')], 1):
                c = fs.cell(j, col, val); c.font = SIYAH; c.alignment = Alignment(wrap_text=col == 6, vertical='top')
            fs.cell(j, 3).fill = KRITIK if x['seviye'] == 'kritik' else UYARI if x['seviye'] == 'uyari' else PatternFill()
            j += 1
    fs.freeze_panes = 'A2'; fs.auto_filter.ref = f'A1:H{j - 1}'

    # ------------------------------------------------------------ Temettü
    ts = wb.create_sheet('Temettü')
    baslik(ts, 1, ['Kod', 'Ödeme tarihi', 'Brüt nakit temettü (TL)', 'Brüt oran (%)', 'Tür'], [8, 13, 20, 12, 30])
    j = 2
    for r in rows:
        for x in r['temettuOdemeler']:
            for col, val in enumerate([r['k'], x['tarih'], x['tutar'], x['oran'], x['tip']], 1):
                c = ts.cell(j, col, val); c.font = MAVI if col in (3, 4) else SIYAH
            ts.cell(j, 3).number_format = TL
            j += 1
    ts.cell(j + 1, 1, 'Kaynak: İş Yatırım sermaye artırımı / temettü tablosu. Takvim yılı ödemeleri; ileri tarihli satırlar kararlaşmış taksitlerdir.').font = Font(name=F, size=9, italic=True)

    # ------------------------------------------------------------ Açıklama
    ac = wb.create_sheet('Açıklama')
    ac.column_dimensions['A'].width = 140
    for j, t in enumerate(ACIKLAMA, 1):
        c = ac.cell(j, 1, t); c.font = Font(name=F, size=10, bold=(j == 1)); c.alignment = Alignment(wrap_text=True)
    wb.move_sheet('Köprü', offset=1)
    wb.active = 0
    wb.save(yol)


ACIKLAMA = [
    'OSG15 basit veri seti — nasıl hesaplandı',
    '',
    'Kapsam: KAP\'taki 54 GYO. Her şirket için bugün itibarıyla yayımlanmış en son finansal rapor (konsolide varsa konsolide). Tutarlar TL; TMS 29 gereği raporun dönem sonu alım gücünde.',
    'Piyasa değeri: İş Yatırım, toplam sermaye (pay adedi) × son kapanış. Fiyat tarihi Veri sayfasında.',
    'Defter değeri: ana ortaklığa ait özkaynaklar (XBRL). Yoksa toplam özkaynak alınır ve flag düşülür.',
    'Bilanço kalemleri (toplam/dönen varlıklar, toplam/KV yükümlülükler): son raporun XBRL\'i.',
    'Net borç: KV borçlanma + UV borçlanmanın KV kısmı + UV borçlanma + diğer finansal yükümlülükler − nakit − KV finansal yatırımlar. Firma değeri = PD + net borç.',
    'FAVÖK: brüt kâr + pazarlama + genel yönetim + Ar-Ge giderleri + amortisman (nakit akış tablosundaki düzeltme). OSG15 kural setiyle aynı.',
    'Temettü: İş Yatırım ödeme tablosu, brüt nakit. "Takvim yılı" = bu yıl ödenen + bu yıl içinde ödenecek kararlaşmış taksitler (kural setindeki tanım). "Son 12 ay" = son 365 günde ödenen.',
    '',
    'Hasılat, kira, FAVÖK pencereleri (Köprü sayfası, Sonuç sütunu formül):',
    '   12 ay = son rapor (kümülatif) + son yıllık rapor × TÜFE katsayısı − önceki yılın aynı dönemi. Önceki yıl tutarı son raporun karşılaştırmalı sütunundan (zaten cari alım gücünde).',
    '   6 ay / 3 ay = son rapor (kümülatif) − aynı mali yılın ara raporu × TÜFE katsayısı. 9 aylık raporda: 6 ay = 9A − 3A × katsayı, 3 ay = 9A − 6A × katsayı.',
    '   TÜFE katsayıları KAP\'taki yeniden düzenlenmiş bilançolardan türetilir (şirketler medyanı).',
    '   Son rapor 6 aylıksa 6 ay = son rapor. Ara rapor yoksa dönem tutarı × pencere/ay ile orantılanır (flag).',
    '',
    'Kira geliri: dipnotlu PDF\'teki hasılat dipnotundan okunur, faaliyet raporunda aynı tutar aranır (teyit). Dipnotta açık kira satırı yoksa onaylı karar hafızası (ör. "hasılatın tamamı kira") kullanılır ve flag düşülür.',
    '   Otomatik okumanın yetmediği raporlarda tutarlar elle okunmuştur (repo: data/kira-elle.json), kaynak satırı Köprü sayfasında yazılı.',
    '',
    'Neden kira/hasılat %100\'ü aşabiliyor: pencere tutarları farklı raporların farkıdır. Ara ya da yıllık rapor sonradan yeniden düzenlendiyse, hasılat bir rapordan diğerine yeniden sınıflandıysa',
    '   (ör. satış ↔ kira, stoktan YAG transferi) ya da kira ve hasılat farklı yöntemle hesaplandıysa fark kira tarafında hasılattan büyük çıkabilir. Bu durumda değer düzeltilmeden bırakılır,',
    '   "oran" türünde kritik flag açılır ve referans olarak son raporun kümülatif kira/hasılat oranı yazılır. Raporlardan kontrol edip Köprü sayfasındaki mavi girdileri düzeltebilirsiniz; oranlar yeniden hesaplanır.',
    '',
    'Flag seviyeleri: kritik (veri eksik ya da tutarsız, raporlardan tamamlanmalı) · uyarı (çıkarım, tahmin, farklı yöntem) · bilgi (teyit bulunamadı, temettü tanım farkı).',
    'Renkler: mavi = kaynaktan gelen tutar (düzeltilebilir), siyah = formül, yeşil = Köprü sayfasına bağlantı. Kırmızı dolgu = kritik flag, sarı = uyarı.',
]
