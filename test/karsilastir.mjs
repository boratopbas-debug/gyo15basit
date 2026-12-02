// Motorun (JS) kira zinciri ve flag'lerinin python veri setiyle aynı olduğunu kontrol eder.
import fs from 'node:fs';
import { hesapla } from '../public/lib/motor.mjs';
const veri = JSON.parse(fs.readFileSync('public/data/basit.json'));
const hafiza = JSON.parse(fs.readFileSync('public/data/hafiza-baslangic.json'));
const rows = Object.fromEntries(hesapla(veri, { hafiza }).map(r => [r.k, r]));
let fark = 0;
for (const b of veri.satirlar) {
  const r = rows[b.k]; if (!r) continue;
  const py = b.kiraRaporlar[b.kiraSecim];
  const js = r.kiraRaporlar[r.kiraSecim];
  const fP = b.flags.filter(f => f.alan === 'kira').map(f => f.seviye + ':' + f.tur).sort().join(',');
  const fJ = r.flags.filter(f => f.alan === 'kira').map(f => f.seviye + ':' + f.tur).sort().join(',');
  const ok = py?.donem === js?.donem && Math.abs((py?.kira ?? -1) - (js?.kira ?? -1)) < 1 && py?.tespit === js?.tespit && fP === fJ;
  if (!ok) { fark++; console.log(b.k, 'py', py?.donem, py?.kira, py?.tespit, fP, '| js', js?.donem, js?.kira, js?.tespit, fJ); }
}
console.log('şirket', veri.satirlar.length, 'fark', fark);
