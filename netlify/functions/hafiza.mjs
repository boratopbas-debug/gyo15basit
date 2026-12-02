// POST /api/hafiza — kira karar hafızasında onay / değiştirme / not / geri alma.
// Gövde: { id, eylem: 'onayla'|'degistir'|'not'|'geri_al', kullanici, tutar?, tip?, not? }
//   onayla   {tutar?}                          → önerilen (ya da girilen) tutarla onaylar
//   degistir {tip: tamami|sifir|tutar, tutar?} → kalıcı kural ya da bu raporun tutarı
import { hafizaOku, hafizaYaz, gunlugeEkle, json } from '../../lib/store.mjs';

const mn = x => (x == null ? '—' : (x / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' mn TL');

export default async (req) => {
  if (req.method !== 'POST') return json({ hata: 'POST bekleniyor' }, 405);
  const g = await req.json();
  const h = await hafizaOku();
  const d = h[g.id];
  if (!d) return json({ hata: `${g.id} kararı yok` }, 404);
  const kim = String(g.kullanici || '').trim().slice(0, 60);
  if (!kim) return json({ hata: 'Onaylayan adı gerekli' }, 400);
  const tarih = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const yedek = () => ({ oneri: d.oneri, durum: d.durum, onaylayan: d.onaylayan, tarih: d.tarih, kim, degisim: tarih });
  let ozet;
  if (g.eylem === 'onayla') {
    if (g.tutar != null && g.tutar !== '') {
      if (!(Number(g.tutar) >= 0)) return json({ hata: 'tutar sıfır ya da pozitif sayı olmalı' }, 400);
      d.gecmis = [...(d.gecmis || []), yedek()];
      d.oneri = { ...d.oneri, tip: 'tutar', tutar: Number(g.tutar) };
    }
    if (d.oneri.tip === 'tutar' && !(d.oneri.tutar >= 0)) return json({ hata: 'Tutar yok; dipnottaki kira tutarını girin' }, 400);
    Object.assign(d, { durum: 'onaylandi', onaylayan: kim, tarih });
    ozet = `${d.k} ${d.donem} kira: onaylandı (${d.oneri.tip === 'tutar' ? mn(d.oneri.tutar) : d.oneri.tip === 'tamami' ? 'hasılatın tamamı' : 'kira yok'})`;
  } else if (g.eylem === 'degistir') {
    if (!['tamami', 'sifir', 'tutar'].includes(g.tip)) return json({ hata: 'tip tamami/sifir/tutar olmalı' }, 400);
    if (g.tip === 'tutar' && !(Number(g.tutar) >= 0)) return json({ hata: 'tutar sayı olmalı' }, 400);
    d.gecmis = [...(d.gecmis || []), yedek()];
    d.oneri = { tip: g.tip, ...(g.tip === 'tutar' ? { tutar: Number(g.tutar) } : {}), not: String(g.not || '').slice(0, 1000) || d.oneri?.not };
    d.kalicilik = g.tip === 'tutar' ? 'donem' : 'kalici';
    Object.assign(d, { durum: 'onaylandi', onaylayan: kim, tarih });
    ozet = `${d.k} ${d.donem} kira: ${g.tip === 'tutar' ? mn(Number(g.tutar)) + ' (bu rapor)' : g.tip === 'tamami' ? 'hasılatın tamamı kira (kalıcı kural)' : 'kira yok (kalıcı kural)'} olarak değiştirildi ve onaylandı`;
  } else if (g.eylem === 'not') {
    const metin = String(g.not || '').trim().slice(0, 1000);
    if (!metin) return json({ hata: 'not boş' }, 400);
    d.notlar = [...(d.notlar || []), { kim, tarih, metin }];
    ozet = `${d.k} ${d.donem}: not — ${metin.slice(0, 120)}`;
  } else if (g.eylem === 'geri_al') {
    d.gecmis = [...(d.gecmis || []), yedek()];
    Object.assign(d, { durum: 'bekliyor', onaylayan: null, tarih: null });
    ozet = `${d.k} ${d.donem} ${d.konu}: onay geri alındı`;
  } else return json({ hata: 'bilinmeyen eylem' }, 400);
  if (g.not && g.eylem !== 'not' && g.eylem !== 'degistir') d.notlar = [...(d.notlar || []), { kim, tarih, metin: String(g.not).slice(0, 1000) }];
  await hafizaYaz(h);
  await gunlugeEkle({ tur: 'karar', k: d.k, kim, ozet: `${ozet} — ${kim}` });
  return json({ ok: true, karar: d });
};
