import fs from 'node:fs';
import { pencere, kiraUygula, tufeTablosu, PENCERELER, KALEMLER } from '../public/lib/motor.mjs';
const veri = JSON.parse(fs.readFileSync('public/data/basit.json'));
const hafiza = JSON.parse(fs.readFileSync('public/data/hafiza-baslangic.json'));
const { T } = tufeTablosu(veri.tufe, hafiza);
let n = 0, fark = 0;
for (const r of veri.satirlar) {
  if (!r.raporlar) continue;
  const rap = kiraUygula(r.k, r.raporlar, hafiza);
  for (const w of PENCERELER) for (const [m] of KALEMLER) {
    const js = pencere(rap, w, T, m), py = r.akim[String(w)][m];
    n++;
    const ok = (js.deger == null && py.deger == null) || (js.deger != null && py.deger != null && Math.abs(js.deger - py.deger) <= Math.max(1, Math.abs(py.deger) * 1e-6));
    if (!ok) { fark++; console.log(r.k, w, m, 'js', js.deger?.toFixed(0), js.yontem, 'py', py.deger?.toFixed(0), py.yontem); }
  }
}
console.log('karşılaştırma', n, 'fark', fark);
