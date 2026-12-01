// POST /api/hafiza — karar hafızasında onay / değiştirme / not / geri alma / reddetme.
// Gövde: { id, eylem: 'onayla'|'degistir'|'not'|'geri_al'|'reddet', kullanici, ... }
//   kira   onayla {tutar?, oncekiTutar?}   degistir {tip: tamami|sifir|tutar, tutar?, oncekiTutar?, not?}
//   kontrol onayla {secim: mevcut|oneri|deger, deger?}
//   tufe   onayla {deger?}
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
  const yedek = () => ({ oneri: d.oneri, durum: d.durum, onaylayan: d.onaylayan, tarih: d.tarih, secim: d.secim, uygulanan: d.uygulanan, kim, degisim: tarih });
  let ozet;
  if (g.eylem === 'onayla') {
    if (d.tur === 'kira') {
      if (g.tutar != null && g.tutar !== '') {
        if (!(Number(g.tutar) >= 0)) return json({ hata: 'tutar sıfır ya da pozitif sayı olmalı' }, 400);
        d.gecmis = [...(d.gecmis || []), yedek()];
        d.oneri = { ...d.oneri, tip: 'tutar', tutar: Number(g.tutar) };
      }
      if (g.oncekiTutar != null && g.oncekiTutar !== '') {
        if (!Number.isFinite(Number(g.oncekiTutar))) return json({ hata: 'önceki yıl tutarı sayı olmalı' }, 400);
        d.oneri = { ...d.oneri, oncekiTutar: Number(g.oncekiTutar), oncekiNot: `${kim} tarafından girildi (dipnot, karşılaştırmalı sütun)` };
      }
      if (d.oneri.tip === 'tutar' && !(d.oneri.tutar >= 0)) return json({ hata: 'Önerinin tutarı yok; dipnottaki tutarı girin' }, 400);
      ozet = `${d.k} ${d.donem} kira: onaylandı (${d.oneri.tip === 'tutar' ? mn(d.oneri.tutar) : d.oneri.tip === 'tamami' ? 'hasılatın tamamı' : 'kira yok'})`;
    } else if (d.tur === 'kontrol') {
      const secim = g.secim || 'mevcut';
      let uygulanan = null;
      if (secim === 'oneri') uygulanan = d.oneri?.deger;
      if (secim === 'deger') uygulanan = Number(g.deger);
      if (secim !== 'mevcut' && !Number.isFinite(uygulanan)) return json({ hata: 'geçerli bir değer gerekli' }, 400);
      d.gecmis = [...(d.gecmis || []), yedek()];
      Object.assign(d, { secim, uygulanan });
      ozet = `${d.k} ${d.donem} ${d.alan}: ${secim === 'mevcut' ? 'mevcut değer kabul edildi' : `${mn(uygulanan)} olarak düzeltildi`}`;
    } else if (d.tur === 'tufe') {
      if (g.deger != null && g.deger !== '') {
        if (!(Number(g.deger) > 0)) return json({ hata: 'seviye pozitif olmalı' }, 400);
        d.gecmis = [...(d.gecmis || []), yedek()];
        d.oneri = { ...d.oneri, deger: Number(g.deger), not: `${kim} tarafından girildi. ${d.oneri?.not || ''}` };
      }
      ozet = `TÜFE seviyesi ${d.donem}: ${d.oneri.deger?.toFixed(4)} onaylandı`;
    }
    Object.assign(d, { durum: 'onaylandi', onaylayan: kim, tarih });
  } else if (g.eylem === 'degistir') {
    if (d.tur !== 'kira') return json({ hata: 'değiştir yalnızca kira kararlarında' }, 400);
    if (!['tamami', 'sifir', 'tutar'].includes(g.tip)) return json({ hata: 'tip tamami/sifir/tutar olmalı' }, 400);
    if (g.tip === 'tutar' && !(Number(g.tutar) >= 0)) return json({ hata: 'tutar sayı olmalı' }, 400);
    d.gecmis = [...(d.gecmis || []), yedek()];
    const onc = g.oncekiTutar != null && g.oncekiTutar !== '' ? Number(g.oncekiTutar) : d.oneri?.oncekiTutar ?? null;
    d.oneri = { tip: g.tip, ...(g.tip === 'tutar' ? { tutar: Number(g.tutar), oncekiTutar: onc, oncekiNot: d.oneri?.oncekiNot } : {}), not: String(g.not || '').slice(0, 1000) || d.oneri?.not };
    d.kalicilik = g.tip === 'tutar' ? 'donem' : 'kalici';
    Object.assign(d, { durum: 'onaylandi', onaylayan: kim, tarih });
    ozet = `${d.k} ${d.donem} kira: ${g.tip === 'tutar' ? mn(Number(g.tutar)) + ' (bu dönem)' : g.tip === 'tamami' ? 'hasılatın tamamı kira (kalıcı kural)' : 'kira yok (kalıcı kural)'} olarak değiştirildi ve onaylandı`;
  } else if (g.eylem === 'not') {
    const metin = String(g.not || '').trim().slice(0, 1000);
    if (!metin) return json({ hata: 'not boş' }, 400);
    d.notlar = [...(d.notlar || []), { kim, tarih, metin }];
    ozet = `${d.k === '_TUFE' ? 'TÜFE' : d.k} ${d.donem}: not — ${metin.slice(0, 120)}`;
  } else if (g.eylem === 'geri_al') {
    d.gecmis = [...(d.gecmis || []), yedek()];
    Object.assign(d, { durum: 'bekliyor', onaylayan: null, tarih: null, secim: null, uygulanan: null });
    ozet = `${d.k === '_TUFE' ? 'TÜFE' : d.k} ${d.donem} ${d.konu}: onay geri alındı`;
  } else if (g.eylem === 'reddet') {
    if (d.tur === 'kira') return json({ hata: 'kira kararı reddedilemez; değiştir ile doğru tespiti girin' }, 400);
    d.gecmis = [...(d.gecmis || []), yedek()];
    Object.assign(d, { durum: 'reddedildi', onaylayan: kim, tarih });
    ozet = `${d.k === '_TUFE' ? 'TÜFE' : d.k} ${d.donem} ${d.konu}: reddedildi`;
  } else return json({ hata: 'bilinmeyen eylem' }, 400);
  if (g.not && g.eylem !== 'not' && g.eylem !== 'degistir') d.notlar = [...(d.notlar || []), { kim, tarih, metin: String(g.not).slice(0, 1000) }];
  await hafizaYaz(h);
  await gunlugeEkle({ tur: 'karar', k: d.k, kim, ozet: `${ozet} — ${kim}` });
  return json({ ok: true, karar: d });
};
