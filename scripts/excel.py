"""OSG15_Basit.xlsx: Veri (girdiler + oran formülleri), Kira raporları (her şirketin her raporu), Flagler, Temettü, Açıklama."""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter as L

F = 'Arial'
MAVI = Font(name=F, color='0000FF', size=10)
SIYAH = Font(name=F, size=10)
YESIL = Font(name=F, color='008000', size=10)
KALIN = Font(name=F, size=10, bold=True)
BAS = Font(name=F, bold=True, color='FFFFFF', size=10)
BASFILL = PatternFill('solid', fgColor='1F3A5F')
GRUP = PatternFill('solid', fgColor='D9E1F2')
SECILI = PatternFill('solid', fgColor='E2EFDA')
KRITIK = PatternFill('solid', fgColor='FFC7CE')
UYARI = PatternFill('solid', fgColor='FFEB9C')
TL = '#,##0;(#,##0);-'
YUZDE = '0.0%;(0.0%);0.0%'
KAT = '0.00"x";(0.00"x");-'
INCE = Border(bottom=Side(style='thin', color='BFBFBF'))


def baslik(ws, row, basliklar, genislik=None):
    for i, b in enumerate(basliklar, 1):
        c = ws.cell(row, i, b)
        c.font, c.fill = BAS, BASFILL
        c.alignment = Alignment(wrap_text=True, vertical='center', horizontal='center')
    ws.row_dimensions[row].height = 42
    if genislik:
        for i, g in enumerate(genislik, 1):
            ws.column_dimensions[L(i)].width = g


def yaz(out, yol):
    rows = [r for r in out['satirlar'] if r.get('kiraRaporlar')]
    wb = Workbook()

    # ------------------------------------------------------------ Kira raporları
    kr = wb.active
    kr.title = 'Kira raporları'
    baslik(kr, 1, ['Kod', 'Rapor', 'Dönem sonu', 'Hasılat (TL, kümülatif)', 'Kira geliri (TL, kümülatif)', 'Kira / Hasılat', 'Tespit', 'Seçilen',
                   'Kaynak / açıklama', 'KAP'], [8, 8, 11, 18, 18, 10, 20, 8, 110, 40])
    ref = {}
    i = 2
    for r in rows:
        for j, x in enumerate(r['kiraRaporlar']):
            sec = j == r['kiraSecim']
            vals = [r['k'], x['donem'], x['donemSonu'], x['hasilat'], x['kira'], f'=IFERROR(E{i}/D{i},"")' if x['kira'] is not None else None,
                    x['tespit'] or 'Bulunamadı', 'EVET' if sec else '', x['kaynak'], x['url']]
            for col, v in enumerate(vals, 1):
                c = kr.cell(i, col, v)
                c.font = MAVI if col in (4, 5) else KALIN if (sec and col in (1, 2, 8)) else SIYAH
                c.border = INCE
                if col in (4, 5):
                    c.number_format = TL
                if col == 6:
                    c.number_format = YUZDE
                if sec:
                    c.fill = SECILI
                if col == 9:
                    c.alignment = Alignment(wrap_text=False)
            if x['tespit'] in ('Yorum', 'Eşleme', 'Karar (onay bekliyor)') or x['kira'] is None:
                kr.cell(i, 7).fill = UYARI
            ref[(r['k'], j)] = i
            i += 1
    kr.freeze_panes = 'C2'
    kr.auto_filter.ref = f'A1:J{i - 1}'

    # ------------------------------------------------------------ Veri
    ws = wb.create_sheet('Veri', 0)
    ws['A1'] = 'OSG15 — GYO veri seti'; ws['A1'].font = Font(name=F, bold=True, size=13)
    ws['A2'] = (f"KAP: her şirketin en son finansal raporu; hasılat, FAVÖK ve kira raporların kümülatif tutarları (TÜFE düzeltmesi/yıllıklandırma yok). "
                f"Kira: son rapor → aynı yılın ara raporları → 2025 yıllık sırasıyla kiranın bulunduğu ilk rapor; kira/hasılat o rapordan. "
                f"PD ve temettü: İş Yatırım {out['fiyatTarihi']} kapanışı. Oluşturma: {out['olusturma']}. "
                "Mavi = kaynaktan gelen tutar, yeşil = Kira raporları sayfasına bağlı, siyah = formül. Kırmızı = kritik flag, sarı = uyarı.")
    ws['A2'].font = Font(name=F, size=9, italic=True)
    ws['A2'].alignment = Alignment(wrap_text=True, vertical='top')
    ws.merge_cells('A2:P2'); ws.row_dimensions[2].height = 44
    H = ['Kod', 'Şirket', 'Son rapor', 'Fiyat tarihi',
         'Piyasa değeri (TL)', 'Defter değeri — ana ortaklık özkaynak (TL)', 'Toplam varlıklar (TL)', 'Dönen varlıklar (TL)', 'Toplam yükümlülükler (TL)',
         'KV yükümlülükler (TL)', 'Net borç (TL)',
         'Hasılat — son rapor (TL)', 'FAVÖK — son rapor (TL)', 'Hasılat — 2025 yıllık (TL)', 'FAVÖK — 2025 yıllık (TL)',
         'Kira raporu', 'Kira geliri (TL)', 'Hasılat — kira raporu (TL)', 'Kira tespiti',
         'Temettü takvim yılı (TL)', 'Temettü son 12 ay (TL)',
         'Kira / Hasılat', 'PD/DD', 'Cari oran', 'Yükümlülük / Varlık', 'Temettü verimi (takvim yılı)', 'Firma değeri (TL)', 'FD/FAVÖK (2025 yıllık)',
         'Kritik', 'Uyarı', 'Flag özeti']
    gruplar = [('Kimlik', 4), ('Piyasa', 1), ('Bilanço (son rapor)', 6), ('Gelir tablosu (kümülatif)', 4), ('Kira', 4), ('Temettü (brüt nakit)', 2),
               ('Hesaplanan', 7), ('Flag', 3)]
    c0 = 1
    for ad, n in gruplar:
        ws.cell(3, c0, ad).font = Font(name=F, bold=True, size=10)
        for c in range(c0, c0 + n):
            ws.cell(3, c).fill = GRUP
        ws.merge_cells(start_row=3, start_column=c0, end_row=3, end_column=c0 + n - 1)
        ws.cell(3, c0).alignment = Alignment(horizontal='center')
        c0 += n
    baslik(ws, 4, H, [8, 26, 9, 11, 17, 17, 17, 16, 17, 16, 16, 17, 16, 17, 16, 9, 17, 17, 16, 15, 15, 10, 9, 9, 10, 10, 17, 10, 7, 7, 80])
    kol = {h: i + 1 for i, h in enumerate(H)}
    C = lambda h, n: f'{L(kol[h])}{n}'
    alan_kol = {'pd': 'Piyasa değeri (TL)', 'dd': 'Defter değeri — ana ortaklık özkaynak (TL)', 'ta': 'Toplam varlıklar (TL)', 'ca': 'Dönen varlıklar (TL)',
                'tl': 'Toplam yükümlülükler (TL)', 'cl': 'KV yükümlülükler (TL)', 'nd': 'Net borç (TL)', 'hasilat': 'Hasılat — son rapor (TL)',
                'kira': 'Kira geliri (TL)', 'temettu': 'Temettü takvim yılı (TL)', 'genel': 'Kod'}
    for n, r in enumerate(rows, 5):
        y = r.get('yillik') or {}
        v = {'Kod': r['k'], 'Şirket': r['u'], 'Son rapor': r['donem'], 'Fiyat tarihi': r['fiyatTarihi'], 'Piyasa değeri (TL)': r['pd'],
             'Defter değeri — ana ortaklık özkaynak (TL)': r['dd'], 'Toplam varlıklar (TL)': r['ta'], 'Dönen varlıklar (TL)': r['ca'],
             'Toplam yükümlülükler (TL)': r['tl'], 'KV yükümlülükler (TL)': r['cl'], 'Net borç (TL)': r['nd'],
             'Hasılat — son rapor (TL)': r['hasilat'], 'FAVÖK — son rapor (TL)': r['favok'], 'Hasılat — 2025 yıllık (TL)': y.get('hasilat'),
             'FAVÖK — 2025 yıllık (TL)': y.get('favok'), 'Temettü takvim yılı (TL)': r['temettuYil'], 'Temettü son 12 ay (TL)': r['temettuLtm']}
        for h, x in v.items():
            c = ws.cell(n, kol[h], x)
            c.font = MAVI if isinstance(x, (int, float)) else SIYAH
            if h.endswith('(TL)'):
                c.number_format = TL
        ws.cell(n, 1).hyperlink = r['rapor']; ws.cell(n, 1).font = Font(name=F, size=10, color='0563C1', underline='single')
        i_ = r['kiraSecim']
        if i_ is not None:
            kri = ref[(r['k'], i_)]
            for h, col, nf in (('Kira raporu', 'B', None), ('Kira geliri (TL)', 'E', TL), ('Hasılat — kira raporu (TL)', 'D', TL), ('Kira tespiti', 'G', None)):
                c = ws.cell(n, kol[h], f"='Kira raporları'!{col}{kri}")
                c.font = YESIL
                if nf:
                    c.number_format = nf
        else:
            ws.cell(n, kol['Kira raporu'], 'Bulunamadı').font = SIYAH
        fm = {
            'Kira / Hasılat': (f'=IFERROR({C("Kira geliri (TL)", n)}/{C("Hasılat — kira raporu (TL)", n)},"")', YUZDE),
            'PD/DD': (f'=IFERROR({C("Piyasa değeri (TL)", n)}/{C("Defter değeri — ana ortaklık özkaynak (TL)", n)},"")', KAT),
            'Cari oran': (f'=IFERROR({C("Dönen varlıklar (TL)", n)}/{C("KV yükümlülükler (TL)", n)},"")', KAT),
            'Yükümlülük / Varlık': (f'=IFERROR({C("Toplam yükümlülükler (TL)", n)}/{C("Toplam varlıklar (TL)", n)},"")', YUZDE),
            'Temettü verimi (takvim yılı)': (f'=IFERROR({C("Temettü takvim yılı (TL)", n)}/{C("Piyasa değeri (TL)", n)},"")', '0.00%;(0.00%);-'),
            'Firma değeri (TL)': (f'={C("Piyasa değeri (TL)", n)}+{C("Net borç (TL)", n)}', TL),
            'FD/FAVÖK (2025 yıllık)': (f'=IFERROR({C("Firma değeri (TL)", n)}/{C("FAVÖK — 2025 yıllık (TL)", n)},"")', '0.0"x";(0.0"x");-'),
        }
        for h, (f_, nf) in fm.items():
            c = ws.cell(n, kol[h], f_); c.font, c.number_format = SIYAH, nf
        krt = [x for x in r['flags'] if x['seviye'] == 'kritik']
        uy = [x for x in r['flags'] if x['seviye'] == 'uyari']
        ws.cell(n, kol['Kritik'], len(krt) or None).font = Font(name=F, size=10, bold=bool(krt), color='C00000')
        ws.cell(n, kol['Uyarı'], len(uy) or None).font = SIYAH
        ozet = '; '.join(x['metin'] for x in krt + uy)
        c = ws.cell(n, kol['Flag özeti'], (ozet[:400] + '…') if len(ozet) > 400 else ozet); c.font = Font(name=F, size=9)
        for x in r['flags']:
            if x['seviye'] == 'bilgi':
                continue
            hs = [alan_kol.get(x['alan'], 'Kod')] + (['Kira / Hasılat', 'Kira raporu'] if x['alan'] == 'kira' else [])
            for h in hs:
                cell = ws.cell(n, kol[h])
                if x['seviye'] == 'kritik' or cell.fill != KRITIK:
                    cell.fill = KRITIK if x['seviye'] == 'kritik' else UYARI
        for col in range(1, len(H) + 1):
            ws.cell(n, col).border = INCE
    son = 4 + len(rows)
    ws.freeze_panes = 'C5'
    ws.auto_filter.ref = f'A4:{L(len(H))}{son}'

    # ------------------------------------------------------------ Flagler
    fs = wb.create_sheet('Flagler')
    baslik(fs, 1, ['Kod', 'Şirket', 'Seviye', 'Tür', 'Alan', 'Açıklama', 'Son rapor (KAP)'], [8, 24, 9, 11, 10, 120, 40])
    j = 2
    sira = {'kritik': 0, 'uyari': 1, 'bilgi': 2}
    for r in out['satirlar']:
        for x in sorted(r['flags'], key=lambda z: sira[z['seviye']]):
            for col, val in enumerate([r['k'], r['u'], x['seviye'], x['tur'], x['alan'], x['metin'], r.get('rapor')], 1):
                c = fs.cell(j, col, val); c.font = SIYAH; c.alignment = Alignment(wrap_text=col == 6, vertical='top')
            fs.cell(j, 3).fill = KRITIK if x['seviye'] == 'kritik' else UYARI if x['seviye'] == 'uyari' else PatternFill()
            j += 1
    fs.freeze_panes = 'A2'; fs.auto_filter.ref = f'A1:G{j - 1}'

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
    wb.active = 0
    wb.save(yol)


ACIKLAMA = [
    'OSG15 basit veri seti — nasıl hesaplandı',
    '',
    'Kapsam: KAP\'taki 54 GYO. Her şirket için en son finansal rapor (konsolide varsa konsolide). Tutarlar raporlarda yazdığı gibi (kümülatif, TÜFE düzeltmesi ya da yıllıklandırma yok).',
    'Piyasa değeri: İş Yatırım, toplam sermaye × son kapanış. Defter değeri: ana ortaklığa ait özkaynaklar (XBRL).',
    'Bilanço kalemleri son raporun XBRL\'i. Net borç = KV + UV borçlanmalar + diğer finansal yükümlülükler − nakit − KV finansal yatırımlar.',
    'FAVÖK = brüt kâr + pazarlama + genel yönetim + Ar-Ge giderleri + amortisman (OSG15 kural seti).',
    '',
    'Kira geliri — rapor zinciri: son rapor (ör. 9A26) → aynı yılın ara raporları (6A26, 3A26) → son yıllık rapor (12A25).',
    '   Kiranın bulunduğu ilk rapor seçilir. Kira/Hasılat = o raporun kira geliri / o raporun hasılatı. "Kira raporları" sayfasında tüm raporlar ve okumalar var; seçilen satır yeşil.',
    '   Bir rapordaki kira kaynağı, öncelik sırasıyla: elle okunan tutar → karar hafızasındaki dipnot okuması → dipnottaki hasılat tablosundan otomatik okuma → karar hafızasındaki onaylı kural (hasılatın tamamı kira / kira yok).',
    '   Önceki raporlarda (ör. 2025 yıllık) kira olarak tanımlanan kalem 2026 raporunda başka adla geçiyorsa (ör. "Yurtiçi satışlar") yine kira kabul edilir; tespit "Eşleme" ve uyarı.',
    '   Onay bekleyen kurallar ancak hiçbir raporda kira okunamazsa kullanılır.',
    '',
    'Tespit: Doğrudan = dipnotta açıkça kira yazan tek satır (ya da elle doğrulanmış) · Yorum = birden fazla satır, bölüm raporlaması ya da faaliyet raporu · Eşleme = kalem adı farklı, önceki tanıma göre ·',
    '   Karar = karar hafızasındaki kural. Uyarılar Flagler sayfasında.',
    'Renkler: mavi = kaynaktan gelen tutar (düzeltilebilir), siyah = formül, yeşil = Kira raporları sayfasına bağlantı. Kırmızı dolgu = kritik flag, sarı = uyarı.',
]
