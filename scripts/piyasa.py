"""İş Yatırım'dan piyasa verisi: son kapanış, piyasa değeri (PD) ve nakit temettü ödemeleri.
Çıktı: data/piyasa.json
Kullanım: python3 scripts/piyasa.py"""
import json, os, csv, subprocess, datetime as dt, concurrent.futures as cf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVREN = os.path.join(ROOT, 'scripts', 'motor', 'evren.csv')
ISY = 'https://www.isyatirim.com.tr/_layouts/15/IsYatirim.Website'


def curl(args):
    for _ in range(3):
        r = subprocess.run(['curl', '-sS', '-m', '60', '-A', 'Mozilla/5.0 (OSG15 basit)'] + args, capture_output=True)
        if r.returncode == 0 and r.stdout:
            return r.stdout
    raise RuntimeError(args[-1])


def tarih(ms):
    # İş Yatırım tarihleri epoch ms (İstanbul gece yarısı)
    return (dt.datetime.utcfromtimestamp(ms / 1000) + dt.timedelta(hours=3)).date()


def sirket(k, bugun):
    bas = bugun - dt.timedelta(days=14)
    p = json.loads(curl([f'https://www.isyatirim.com.tr/_layouts/15/Isyatirim.Website/Common/Data.aspx/HisseTekil?'
                         f'hisse={k}&startdate={bas:%d-%m-%Y}&enddate={bugun:%d-%m-%Y}']))['value'] or []
    son = p[-1] if p else None
    s = json.loads(json.loads(curl(['-X', 'POST', '-H', 'Content-Type: application/json; charset=UTF-8',
                                    f'{ISY}/StockInfo/CompanyInfoAjax.aspx/GetSermayeArttirimlari',
                                    '-d', json.dumps({'hisseKodu': k, 'hisseTanimKodu': '', 'yil': 0, 'zaman': 'HEPSI', 'endeksKodu': '09', 'sektorKodu': ''})]))['d'])
    tem = sorted([{'tarih': str(tarih(r['SHHE_TARIH'])), 'tutar': r['SHHE_NAKIT_TM_TUTAR'], 'oran': r['SHHE_NAKIT_TM_ORAN'], 'tip': r['SHT_TANIMI']}
                  for r in s if r.get('SHHE_NAKIT_TM_TUTAR')], key=lambda x: x['tarih'])
    return k, {
        'tarih': son and dt.datetime.strptime(son['HGDG_TARIH'], '%d-%m-%Y').date().isoformat(),
        'fiyat': son and son['HGDG_KAPANIS'], 'pd': son and son['PD'], 'sermaye': son and son['SERMAYE'],
        'temettu': tem,
    }


def main():
    bugun = dt.date.today()
    kod = [r['kod'] for r in csv.DictReader(open(EVREN, encoding='utf-8'))]
    out = {'olusturma': dt.datetime.now().isoformat(timespec='minutes'),
           'kaynak': 'İş Yatırım: HisseTekil (kapanış, PD = sermaye × kapanış) ve Sermaye Artırımları/Temettü tablosu', 'sirketler': {}}
    with cf.ThreadPoolExecutor(6) as ex:
        for k, v in ex.map(lambda k: sirket(k, bugun), kod):
            out['sirketler'][k] = v
            print(k, v['tarih'], v['pd'], len(v['temettu']), flush=True)
    json.dump(out, open(os.path.join(ROOT, 'data', 'piyasa.json'), 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
