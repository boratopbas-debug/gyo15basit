"""Her şirketin 2026 raporları (son rapor + aynı yılın ara raporları) ve 2025 yıllık raporunda kira okuması — tarama/teşhis."""
import os, sys, re, json
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'motor'))
import build as B, veri as V, kira as K
from ortak import rapor, kalem, carpan

def seri(k):
    s, fy, ob = V.raporlar(k)
    if not s: return []
    out = [s]
    for a in (9, 6, 3):
        if a < s['ay']:
            x = V.ara_rapor(k, s, s['ay'] - a)
            if x: out.append(x)
    if fy: out.append(fy)
    return out

def tablo(metin, hc):
    """Hasılat toplamının geçtiği tablodaki (etiket, cari değer) satırları."""
    if not metin or not hc: return []
    L = metin.split('\n')
    esit = lambda v: abs(abs(v) - abs(hc)) <= max(1.0, 0.0005 * abs(hc))
    for i, l in enumerate(L):
        if i < 120: continue
        n = K._konumlu(l)
        ic = next((p for v, p in n if esit(v)), None)
        if ic is None: continue
        rows = []
        for j in range(max(0, i - 30), i):
            s = L[j]; nn = K._konumlu(s)
            if not nn or not K.kisa_etiket(s): continue
            v = next((v for v, p in nn if abs(p - ic) <= 4), None)
            if v is None: continue
            m = K.SAYI.search(s); et = re.sub(r'\s+', ' ', s[:m.start()]).strip(' -:.')
            if et and not re.search(r'\d{2}\.\d{2}\.\d{4}', et): rows.append((et, abs(v)))
        if len(rows) >= 1: return rows
    return []

if __name__ == '__main__':
    for k in sorted(B.UNVAN):
        ss = seri(k); line = []
        for x in ss:
            r = rapor(x['idx']); c = carpan(r); rev, _ = kalem(r, 'REV', 0); revo, _ = kalem(r, 'REV', 1)
            m = B.metin(x['idx'])
            o = K.iki_sutun(m, (rev or 0) / c, (revo or 0) / c) if m and rev else None
            t = K.dipnot(m, rev / c) if m and rev else None
            v = o['cari'] if o and o['cari'] is not None else (t['tutar'] if t else None)
            line.append(f"{x['ay']}A{str(x['donemSonu'])[2:4]}:{'-' if v is None else f'{v*c/rev:.0%}' if rev else 'h0'}{'' if m else '(pdf yok)'}")
        print(k, ' '.join(line))
