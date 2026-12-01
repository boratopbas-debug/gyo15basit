// OSG15 basit agent'ı — adım adım çalışır (Netlify fonksiyon süresine sığmak için).
// 1) Kuyruk boşsa: KAP'ta son kontrolden bugüne finansal rapor bildirimlerini tarar; evrendeki GYO'ların yeni raporlarını
//    ve (günde bir) İş Yatırım piyasa verisini kuyruğa koyar.
// 2) Zaman bütçesi bitene kadar kuyruğu işler:
//    - rapor: XBRL'i çeker; bilanço, hasılat, FAVÖK (kümülatif + önceki yıl), TÜFE seviyesi adayı.
//      Kira için karar hafızasına bakar: kalıcı kural varsa uygular, yoksa önceki dönem oranıyla öneri üretip onaya bırakır.
//      Kira/hasılat > %100 gibi kritik durumlar için kontrol kararı açar.
//    - piyasa: kapanış, piyasa değeri, temettü ödemeleri.
import { searchFRHam, getBildirim, tl, favok } from './kap.mjs';
import { veriSeti, hafizaOku, hafizaYaz, guncelOku, piyasaOku, oku, yaz, gunlugeEkle } from './store.mjs';
import { ayGeri, donemKodu, kiraUygula, satirHesapla, tufeTablosu } from '../public/lib/motor.mjs';

const AY = { '3 Aylık': 3, '6 Aylık': 6, '9 Aylık': 9, '12 Aylık': 12, 'Yıllık': 12 };
const ISY = 'https://www.isyatirim.com.tr/_layouts/15';
const bugunISO = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);   // İstanbul
const mn = x => (x == null ? '—' : (x / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' mn TL');
const kodlarOf = r => (r.stockCodes || '').split(',').map(x => x.trim()).filter(Boolean);
const medyan = a => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };

function sonRaporlar(base, g) {
  const b = base.raporlar || [];
  const gr = g?.raporlar;
  if (gr?.length && b.length) {
    const x = gr[gr.length - 1], y = b[b.length - 1];
    if (x.donemSonu > y.donemSonu || (x.donemSonu === y.donemSonu && x.idx > y.idx)) return gr;
  }
  return b;
}

async function tara(durum, veri, guncel) {
  const bugun = bugunISO();
  const kayit = await searchFRHam(durum.sonKontrol, bugun);
  const evren = new Map(veri.satirlar.map(s => [s.k, s]));
  const islenmis = new Set(durum.islenmis || []);
  const kuyruk = [];
  const fa = {};
  for (const r of kayit) {
    if (/^Faaliyet Raporu/.test(r.subject || '')) for (const k of kodlarOf(r)) if (evren.has(k)) fa[k] = `https://www.kap.org.tr/tr/Bildirim/${r.disclosureIndex}`;
  }
  const yeniGyo = new Set();
  for (const r of kayit) {
    if (!/Finansal Rapor/i.test(r.subject || '') || !AY[r.ruleType]) continue;
    const ks = kodlarOf(r);
    const k = ks.find(x => evren.has(x));
    if (!k) {
      if (/GAYRİMENKUL YATIRIM ORTAKLI/i.test(r.kapTitle || '') && ks[0] && !yeniGyo.has(ks[0])) {
        yeniGyo.add(ks[0]);
        await gunlugeEkle({ tur: 'uyari', k: ks[0], ozet: `Evrende olmayan bir GYO rapor yayımladı: ${r.kapTitle}. Evrene eklenmesi gerekebilir (scripts/motor/evren.csv).`, url: `https://www.kap.org.tr/tr/Bildirim/${r.disclosureIndex}` });
      }
      continue;
    }
    const bilinen = sonRaporlar(evren.get(k), guncel[k]).map(x => x.idx);
    if (bilinen.includes(r.disclosureIndex) || islenmis.has(r.disclosureIndex)) continue;
    kuyruk.push({ tur: 'rapor', k, idx: r.disclosureIndex, ruleType: r.ruleType, year: r.year, yayim: r.publishDate });
  }
  kuyruk.sort((a, b) => a.idx - b.idx);   // aynı şirketin raporları yayım sırasıyla
  for (const it of kuyruk) it.faaliyet = fa[it.k] || null;
  const piyasaDurum = await oku('piyasa-durum', {});
  if (piyasaDurum.tarih !== bugun) {
    const kodlar = veri.satirlar.map(s => s.k);
    for (let i = 0; i < kodlar.length; i += 9) kuyruk.push({ tur: 'piyasa', kodlar: kodlar.slice(i, i + 9) });
    kuyruk.push({ tur: 'piyasa-bitti', tarih: bugun });
  }
  return { kuyruk, taranan: kayit.length, bugun };
}

async function isleRapor(it, ctx) {
  const { veri, hafiza, guncel, tufeAday } = ctx;
  const base = veri.satirlar.find(s => s.k === it.k);
  const k = it.k;
  const rap0 = kiraUygula(k, sonRaporlar(base, guncel[k]), hafiza);
  const N0 = rap0[rap0.length - 1];
  const b = await getBildirim(it.idx);
  if (!b.donemSonu) throw new Error('raporun dönem sonu okunamadı');
  const ay = AY[it.ruleType];
  const donem = donemKodu(ay, b.donemSonu);
  if (b.donemSonu < N0.donemSonu) {
    await gunlugeEkle({ tur: 'bilgi', k, ozet: `${k}: ${donem} raporu (${it.idx}) mevcut dönemden (${N0.donemSonu}) eski; atlandı.`, url: b.url });
    return 'atlandi';
  }
  const ayni = b.donemSonu === N0.donemSonu;
  const eskiNitelik = guncel[k]?.nitelik || base.nitelik;
  if (ayni && b.nitelik !== 'Konsolide' && eskiNitelik === 'Konsolide') {
    return 'atlandi';   // konsolide rapor esas; günlüğe yazılmaz (özet sayıda görünür)
  }
  const flags = [];
  const fl = (seviye, tur, alan, metin) => flags.push({ seviye, tur, alan, metin });
  const REV = tl(b, 'REV'), REVo = tl(b, 'REV', 'onceki');
  if (REV == null) fl('kritik', 'eksik', 'hasilat', "Hasılat XBRL'de bulunamadı; 0 alındı, raporlardan kontrol edin");
  const rec = {
    idx: it.idx, ay, donemSonu: b.donemSonu, hasilat: REV ?? 0, favok: favok(b),
    onceki: { hasilat: REVo, favok: ay === 12 ? null : favok(b, 'onceki') }, agent: true,
  };
  if (ay === 12) rec.ta = tl(b, 'TA');
  // ---- TÜFE seviyesi adayı: önceki yıl sonu bilançosu (bu raporda yeniden düzenlenmiş) / o yılın kendi raporundaki tutar
  const fyS = ayGeri(b.donemSonu, ay === 12 ? 12 : ay);
  const fy = rap0.find(x => x.ay === 12 && x.donemSonu === fyS);
  const TAo = tl(b, 'TA', 'onceki');
  const { T } = tufeTablosu(veri.tufe, hafiza);
  if (!veri.tufe[b.donemSonu]) {
    if (fy?.ta && TAo && T[fyS]) {
      (tufeAday[b.donemSonu] ||= {})[k] = T[fyS] * TAo / fy.ta;
      const deger = medyan(Object.values(tufeAday[b.donemSonu]));
      const id = `tufe-${b.donemSonu}`, d = hafiza[id];
      if (!d) hafiza[id] = { id, tur: 'tufe', k: '_TUFE', konu: 'TÜFE seviyesi', donem: b.donemSonu, tarihSonu: b.donemSonu, oneri: { deger, n: 1, not: '' }, kalicilik: 'kalici', durum: 'bekliyor', olusturan: 'agent', olusma: bugunISO(), notlar: [], gecmis: [] };
      if (hafiza[id].durum === 'bekliyor') {
        const n = Object.keys(tufeAday[b.donemSonu]).length;
        hafiza[id].oneri = { deger, n, not: `${n} şirketin raporundaki yeniden düzenlenmiş ${fyS} toplam varlıklarından türetilen seviyelerin medyanı (${fyS} = ${T[fyS].toFixed(4)}). Katsayı ${fyS} → ${b.donemSonu}: ${(deger / T[fyS]).toFixed(4)}` };
      }
    } else if (!T[b.donemSonu]) fl('kritik', 'tufe', 'genel', `${b.donemSonu} için TÜFE seviyesi yok (önceki yıl sonu bilançosu karşılaştırılamadı); başka şirketlerin raporları gelince oluşacak`);
  }
  // ---- kira: karar hafızası
  const kararlar = Object.values(hafiza).filter(d => d.tur === 'kira' && d.k === k && d.durum !== 'reddedildi')
    .sort((a, c) => (a.donemSonu || '').localeCompare(c.donemSonu || ''));
  const son = kararlar[kararlar.length - 1];
  const id = `kira-${k}-${donem}`;
  const bugun = bugunISO();
  const kaynak = { rapor: b.url, pdf: b.ekler[0]?.url || null, pdfAd: b.ekler[0]?.ad || null, faaliyet: it.faaliyet };
  let karar, sonuc;
  if (son && ['tamami', 'sifir'].includes(son.oneri?.tip)) {
    const onayli = son.durum === 'onaylandi';
    karar = { id, tur: 'kira', k, konu: 'Kira geliri tespiti', donem, donemSonu: b.donemSonu, raporIdx: it.idx, oneri: { ...son.oneri }, kalicilik: 'kalici',
      durum: onayli ? 'onaylandi' : 'bekliyor', onaylayan: onayli ? 'Hafıza kuralı (kalıcı)' : null, tarih: onayli ? bugun : null,
      gerekce: `Kalıcı kural (${son.donem}): ${son.oneri.tip === 'tamami' ? 'hasılatın tamamı kira' : 'kira yok'}. ${son.oneri.not || ''}`, olusturan: 'agent', olusma: bugun, notlar: [], gecmis: [], kaynak };
    rec.kira = son.oneri.tip === 'tamami' ? rec.hasilat : 0;
    rec.kiraKaynak = `Karar hafızası, kalıcı kural: ${son.oneri.tip === 'tamami' ? 'hasılatın tamamı kira' : 'kira yok'}`;
    sonuc = onayli ? 'hafizadan' : 'onay';
  } else {
    const R = ayni ? rap0[rap0.length - 2] : N0;    // aynı dönemin düzeltmesi/konsolide raporu geldiyse bir önceki dönemin oranı
    const oran = R && R.hasilat > 0 && R.kira != null ? Math.min(1, Math.max(0, R.kira / R.hasilat)) : null;
    const tutar = oran != null ? Math.round(rec.hasilat * oran) : null;
    karar = { id, tur: 'kira', k, konu: 'Kira geliri tespiti', donem, donemSonu: b.donemSonu, raporIdx: it.idx,
      oneri: { tip: 'tutar', tutar, oran, not: oran != null ? `Önceki dönem (${R ? donemKodu(R.ay, R.donemSonu) : ''}) kira/hasılat oranı %${(oran * 100).toFixed(1)} yeni hasılata (${mn(rec.hasilat)}) uygulandı. Dipnottaki hasılat tablosundan teyit edin.` : 'Dipnottaki hasılat tablosundan kira tutarını girin.' },
      kalicilik: 'donem', durum: 'bekliyor', onaylayan: null, tarih: null,
      gerekce: `Yeni ${donem} raporu. ${son ? `Önceki karar (${son.donem}): ${son.oneri?.tip === 'tutar' ? mn(son.oneri.tutar) : son.oneri?.tip}. ` : ''}Dönemlik tutar her raporda yeniden onaylanır.`,
      olusturan: 'agent', olusma: bugun, notlar: [], gecmis: [], kaynak };
    rec.kira = tutar;
    rec.kiraKaynak = 'Agent önerisi (onay bekliyor): önceki dönem oranı';
    // önceki yılın aynı dönemi kirası: serideki aynı dönem raporu TÜFE ile taşınır, yoksa oranla
    const py = rap0.find(x => x.ay === ay && x.donemSonu === ayGeri(b.donemSonu, 12));
    if (py && py.kira != null && T[py.donemSonu] && T[b.donemSonu]) {
      rec.onceki.kira = py.kira * T[b.donemSonu] / T[py.donemSonu];
      rec.kiraOncekiKaynak = `Önceki yıl ${donemKodu(py.ay, py.donemSonu)} kirası × TÜFE`;
    } else if (REVo != null && oran != null) {
      rec.onceki.kira = REVo * oran;
      rec.kiraOncekiKaynak = `Tahmini: önceki yıl hasılatı × %${(oran * 100).toFixed(1)} (seride önceki yılın aynı dönem raporu yok). Dipnottaki karşılaştırmalı sütundan girin`;
    }
    karar.oneri.oncekiTutar = rec.onceki.kira ?? null;
    karar.oneri.oncekiNot = rec.kiraOncekiKaynak || 'Önceki yıl aynı dönem kirası bulunamadı; dipnottaki karşılaştırmalı sütundan girin';
    sonuc = 'onay';
  }
  if (hafiza[id] && hafiza[id].durum === 'onaylandi' && hafiza[id].olusturan !== 'agent') { /* elle girilmiş karar korunur */ }
  else hafiza[id] = karar;

  let raporlar = ayni ? [...rap0.slice(0, -1), rec] : [...rap0, rec];
  const sinir = ayGeri(b.donemSonu, 24);
  raporlar = raporlar.filter(x => x.donemSonu > sinir).map(({ kiraKarar, ...x }) => x);
  const borc = ['STB', 'CPLTB', 'LTB', 'OFL_C', 'OFL_N'].map(x => tl(b, x) ?? 0).reduce((a, c) => a + c, 0);
  const nd = borc - (tl(b, 'CASH') ?? 0) - (tl(b, 'CFI') ?? 0);
  const bilanco = { dd: tl(b, 'EQ'), ozkaynak: tl(b, 'EQT'), ta: tl(b, 'TA'), ca: tl(b, 'CA'), tl: tl(b, 'TL'), cl: tl(b, 'CL'), nd,
    ndDetay: Object.fromEntries(['STB', 'CPLTB', 'LTB', 'OFL_C', 'OFL_N', 'CASH', 'CFI'].map(x => [x, tl(b, x)])) };
  for (const [key, ad] of [['ta', 'Toplam varlıklar'], ['ca', 'Dönen varlıklar'], ['tl', 'Toplam yükümlülükler'], ['cl', 'KV yükümlülükler'], ['dd', 'Defter değeri']])
    if (bilanco[key] == null) fl('kritik', 'eksik', key, `${ad} raporun XBRL'inde bulunamadı; raporlardan tamamlanmalı`);
  fl('bilgi', 'agent', 'genel', `${donem} raporu agent tarafından ${bugun} tarihinde işlendi (${it.yayim || ''}). Veri seti (python) yeniden üretilene kadar bu katman kullanılır.`);
  guncel[k] = { raporlar, bilanco, rapor: b.url, faaliyet: it.faaliyet, nitelik: b.nitelik, flags, islenme: bugun };

  // ---- kritik oran durumları için kontrol kararı
  const tt = tufeTablosu(veri.tufe, hafiza);
  const satir = satirHesapla(base, { guncel, hafiza, T: tt.T, tufeDurum: tt.durum, piyasa: {} });
  for (const f of satir.flags.filter(f => f.seviye === 'kritik' && f.tur === 'oran')) {
    const kid = `kontrol-${k}-${f.alan}-${donem}`;
    if (hafiza[kid]) continue;
    const mm = f.alan.match(/^(kira|hasilat|favok)(12|6|3)$/);
    hafiza[kid] = { id: kid, tur: 'kontrol', k, konu: `Veri kontrolü: ${f.alan}`, donem, raporIdx: it.idx, alan: f.alan, gerekce: f.metin,
      oneri: { mevcut: mm ? satir.akim[mm[2]][mm[1]].deger : null, deger: f.oneri ?? null, not: f.oneri != null ? 'Öneri: pencere hasılatı × son raporun kümülatif kira/hasılat oranı' : 'Raporlardan değer girilmeli' },
      kalicilik: 'donem', durum: 'bekliyor', onaylayan: null, tarih: null, olusturan: 'agent', olusma: bugun, notlar: [], gecmis: [], kaynak };
  }
  await gunlugeEkle({ tur: sonuc === 'hafizadan' ? 'hafiza' : 'oneri', k,
    ozet: `${k} ${donem}: yeni rapor işlendi. Hasılat ${mn(rec.hasilat)}, FAVÖK ${mn(rec.favok)}. Kira: ${sonuc === 'hafizadan' ? 'kalıcı kural uygulandı' : `onay bekliyor (${karar.oneri.tip === 'tutar' ? mn(karar.oneri.tutar) : karar.oneri.tip})`}.`, url: b.url });
  return sonuc;
}

async function islePiyasa(it, piyasa) {
  const bugun = new Date(Date.now() + 3 * 3600e3);
  const bas = new Date(bugun.getTime() - 14 * 864e5);
  const f = d => `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`;
  for (const k of it.kodlar) {
    try {
      const p = await (await fetch(`${ISY}/Isyatirim.Website/Common/Data.aspx/HisseTekil?hisse=${k}&startdate=${f(bas)}&enddate=${f(bugun)}`)).json();
      const s = p.value?.[p.value.length - 1];
      const sa = await (await fetch(`${ISY}/IsYatirim.Website/StockInfo/CompanyInfoAjax.aspx/GetSermayeArttirimlari`, {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ hisseKodu: k, hisseTanimKodu: '', yil: 0, zaman: 'HEPSI', endeksKodu: '09', sektorKodu: '' }) })).json();
      const tem = JSON.parse(sa.d).filter(r => r.SHHE_NAKIT_TM_TUTAR).map(r => ({
        tarih: new Date(r.SHHE_TARIH + 3 * 3600e3).toISOString().slice(0, 10), tutar: r.SHHE_NAKIT_TM_TUTAR, oran: r.SHHE_NAKIT_TM_ORAN, tip: r.SHT_TANIMI })).sort((a, b) => a.tarih.localeCompare(b.tarih));
      if (s) piyasa[k] = { tarih: s.HGDG_TARIH.split('-').reverse().join('-'), fiyat: s.HGDG_KAPANIS, pd: s.PD, temettu: tem };
    } catch (e) {
      await gunlugeEkle({ tur: 'hata', k, ozet: `${k}: İş Yatırım verisi alınamadı — ${e.message}` });
    }
  }
}

/** Bir adım çalıştırır. Dönüş: { bitti, kalan } */
export async function adim(butceMs = 20000) {
  const t0 = Date.now();
  const veri = veriSeti();
  let durum = await oku('agent-durum', () => ({ sonKontrol: veri.olusturma.slice(0, 10) }));
  const hafiza = await hafizaOku(), guncel = await guncelOku(), piyasa = await piyasaOku(), tufeAday = await oku('tufe-aday', {});
  const ctx = { veri, hafiza, guncel, tufeAday };
  try {
    if (!durum.kuyruk) {
      const { kuyruk, taranan, bugun } = await tara(durum, veri, guncel);
      durum = { ...durum, kuyruk, hedefTarih: bugun, taranan, ozet: { yeniRapor: 0, hafizadan: 0, onayBekleyen: 0, atlandi: 0, hata: 0 }, calisiyor: true, basladi: new Date().toISOString() };
      await yaz('agent-durum', durum);
    }
    while (durum.kuyruk.length && Date.now() - t0 < butceMs) {
      const it = durum.kuyruk.shift();
      try {
        if (it.tur === 'rapor') {
          const s = await isleRapor(it, ctx);
          durum.islenmis = [...(durum.islenmis || []), it.idx].slice(-2000);
          if (s === 'atlandi') durum.ozet.atlandi++;
          else { durum.ozet.yeniRapor++; durum.ozet[s === 'hafizadan' ? 'hafizadan' : 'onayBekleyen']++; }
          await hafizaYaz(hafiza); await yaz('guncel', guncel); await yaz('tufe-aday', tufeAday);
        } else if (it.tur === 'piyasa') {
          await islePiyasa(it, piyasa); await yaz('piyasa', piyasa);
        } else if (it.tur === 'piyasa-bitti') {
          await yaz('piyasa-durum', { tarih: it.tarih });
          const t = Object.values(piyasa).map(x => x.tarih).sort().pop();
          await gunlugeEkle({ tur: 'piyasa', ozet: `Piyasa değeri ve temettü verisi İş Yatırım'dan tazelendi (son kapanış ${t || '—'}).` });
        }
      } catch (e) {
        durum.ozet.hata++;
        await gunlugeEkle({ tur: 'hata', k: it.k, ozet: `${it.k || it.tur}: işlenemedi — ${e.message}` });
      }
      await yaz('agent-durum', durum);
    }
    if (!durum.kuyruk.length) {
      const o = durum.ozet;
      await gunlugeEkle({ tur: 'calisma', ozet: `Agent çalıştı (${durum.sonKontrol} → ${durum.hedefTarih}): ${durum.taranan} KAP bildirimi tarandı, ${o.yeniRapor} yeni GYO raporu işlendi (${o.hafizadan} hafızadan, ${o.onayBekleyen} onay bekliyor), ${o.atlandi} rapor atlandı (konsolide olmayan ya da eski dönem), ${o.hata} hata.` });
      durum = { sonKontrol: durum.hedefTarih, islenmis: durum.islenmis, calisiyor: false, sonCalisma: new Date().toISOString(), ozet: o };
      await yaz('agent-durum', durum);
      return { bitti: true, kalan: 0 };
    }
    return { bitti: false, kalan: durum.kuyruk.length };
  } catch (e) {
    await gunlugeEkle({ tur: 'hata', ozet: `Agent durdu: ${e.message}. KAP Netlify sunucularından gelen istekleri engelliyor olabilir.` });
    await yaz('agent-durum', { sonKontrol: durum.sonKontrol, islenmis: durum.islenmis, calisiyor: false, sonHata: e.message, sonCalisma: new Date().toISOString() });
    return { bitti: true, hata: e.message };
  }
}
