// Kalıcı durum: Netlify Blobs (sitede) ya da YEREL_DEPO klasöründe JSON dosyaları (yerel test).
// Anahtarlar: hafiza (karar hafızası), gunluk (agent günlüğü), guncel (agent'ın yeni rapor katmanı),
//             piyasa (agent'ın tazelediği PD/temettü), agent-durum, tufe-aday.
import fs from 'node:fs';
import path from 'node:path';

const YEREL = process.env.YEREL_DEPO;
let _store;
async function store() {
  if (YEREL) return null;
  if (!_store) {
    const { getStore } = await import('@netlify/blobs');
    _store = getStore({ name: 'osg15basit', consistency: 'strong' });
  }
  return _store;
}

function dosya(ad) {
  const adaylar = [path.join(process.cwd(), 'public/data', ad), path.join(process.env.LAMBDA_TASK_ROOT || '', 'public/data', ad)];
  for (const p of adaylar) if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  throw new Error(`${ad} bulunamadı`);
}
let _veri, _bas;
export const veriSeti = () => (_veri ||= dosya('basit.json'));
export const hafizaBaslangic = () => (_bas ||= dosya('hafiza-baslangic.json'));

export async function oku(anahtar, varsayilan) {
  let v;
  if (YEREL) {
    const f = path.join(YEREL, `${anahtar}.json`);
    v = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
  } else v = await (await store()).get(anahtar, { type: 'json' });
  return v ?? (typeof varsayilan === 'function' ? varsayilan() : varsayilan);
}
export async function yaz(anahtar, deger) {
  if (YEREL) { fs.mkdirSync(YEREL, { recursive: true }); fs.writeFileSync(path.join(YEREL, `${anahtar}.json`), JSON.stringify(deger)); return; }
  await (await store()).setJSON(anahtar, deger);
}

/** Karar hafızası = başlangıç (veri setiyle gelen) + depodaki değişiklikler (depodaki kazanır) */
export async function hafizaOku() { return { ...hafizaBaslangic(), ...(await oku('hafiza', {})) }; }
/** Yalnızca değişen kararları yaz (veri seti yenilenince yeni başlangıç kararları görünür kalsın) */
export async function hafizaYaz(h) {
  const bas = hafizaBaslangic(), farkli = {};
  for (const [id, d] of Object.entries(h)) if (JSON.stringify(d) !== JSON.stringify(bas[id])) farkli[id] = d;
  await yaz('hafiza', farkli);
}
export const gunlukOku = () => oku('gunluk', []);
export const guncelOku = () => oku('guncel', {});
export const piyasaOku = () => oku('piyasa', {});

export async function gunlugeEkle(kayit) {
  const g = await gunlukOku();
  g.unshift({ zaman: new Date().toISOString(), ...kayit });
  await yaz('gunluk', g.slice(0, 500));
}

export const json = (veri, durum = 200) => new Response(JSON.stringify(veri), { status: durum, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
