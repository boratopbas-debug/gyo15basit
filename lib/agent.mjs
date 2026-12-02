// OSG15 basit agent'ı — adım adım çalışır (Netlify fonksiyon süresine sığmak için).
// 1) Kuyruk boşsa: KAP'ta son kontrolden bugüne finansal rapor bildirimlerini tarar; evrendeki GYO'ların yeni raporlarını
//    ve (günde bir) İş Yatırım piyasa verisini kuyruğa koyar.
// 2) Zaman bütçesi bitene kadar kuyruğu işler:
//    - rapor: XBRL'den bilanço, hasılat, FAVÖK. Yeni rapor kira zincirinin başına eklenir. Agent PDF okumadığı için kira
//      tutarı boş kalır: karar hafızasında onaylı kalıcı kural varsa o uygulanır, yoksa zincir önceki raporun kira/hasılatını
//      kullanır ve Onaylar'a (isteğe bağlı) "bu raporun kira tutarı" kararı düşer.
//    - piyasa: kapanış, piyasa değeri, temettü ödemeleri.
import { searchFRHam, getBildirim, tl, favok } from './kap.mjs';
import { veriSeti, hafizaOku, hafizaYaz, guncelOku, piyasaOku, oku, yaz, gunlugeEkle } from './store.mjs';
import { donemKodu, yeniMi } from '../public/lib/motor.mjs';

const AY = { '3 Aylık': 3, '6 Aylık': 6, '9 Aylık': 9, '12 Aylık': 12, 'Yıllık': 12 };
const ISY = 'https://www.isyatirim.com.tr/_layouts/15';
const bugunISO = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);   // İstanbul
const mn = x => (x == null ? '—' : (x / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' mn TL');
const kodlarOf = r => (r.stockCodes || '').split(',').map(x => x.trim()).filter(Boolean);
const kap = idx => `https://www.kap.org.tr/tr/Bildirim/${idx}`;

const mevcut = (base, g) => (yeniMi(base, g) ? g : base);

async function tara(durum, veri, guncel) {
  const bugun = bugunISO();
  const kayit = await searchFRHam(durum.sonKontrol, bugun);
  const evren = new Map(veri.satirlar.map(s => [s.k, s]));
  const islenmis = new Set(durum.islenmis || []);
  const kuyruk = [], fa = {}, yeniGyo = new Set();
  for (const r of kayit) if (/^Faaliyet Raporu/.test(r.subject || '')) for (const k of kodlarOf(r)) if (evren.has(k)) fa[k] = kap(r.disclosureIndex);
  for (const r of kayit) {
    if (!/Finansal Rapor/i.test(r.subject || '') || !AY[r.ruleType]) continue;
    const ks = kodlarOf(r);
    const k = ks.find(x => evren.has(x));
    if (!k) {
      if (/GAYRİMENKUL YATIRIM ORTAKLI/i.test(r.kapTitle || '') && ks[0] && !yeniGyo.has(ks[0])) {
        yeniGyo.add(ks[0]);
        await gunlugeEkle({ tur: 'uyari', k: ks[0], ozet: `Evrende olmayan bir GYO rapor yayımladı: ${r.kapTitle}. Evrene eklenmesi gerekebilir (scripts/motor/evren.csv).`, url: kap(r.disclosureIndex) });
      }
      continue;
    }
    const bilinen = (mevcut(evren.get(k), guncel[k]).kiraRaporlar || []).map(x => x.idx);
    if (bilinen.includes(r.disclosureIndex) || islenmis.has(r.disclosureIndex)) continue;
    kuyruk.push({ tur: 'rapor', k, idx: r.disclosureIndex, ruleType: r.ruleType, yayim: r.publishDate });
  }
  kuyruk.sort((a, b) => a.idx - b.idx);
  for (const it of kuyruk) it.faaliyet = fa[it.k] || null;
  const pd = await oku('piyasa-durum', {});
  if (pd.tarih !== bugun) {
    const kodlar = veri.satirlar.map(s => s.k);
    for (let i = 0; i < kodlar.length; i += 9) kuyruk.push({ tur: 'piyasa', kodlar: kodlar.slice(i, i + 9) });
    kuyruk.push({ tur: 'piyasa-bitti', tarih: bugun });
  }
  return { kuyruk, taranan: kayit.length, bugun };
}

async function isleRapor(it, ctx) {
  const { veri, hafiza, guncel } = ctx;
  const k = it.k;
  const base = veri.satirlar.find(s => s.k === k);
  const m0 = mevcut(base, guncel[k]);
  const rap0 = m0.kiraRaporlar || [];
  const N0 = rap0[0];
  const b = await getBildirim(it.idx);
  if (!b.donemSonu) throw new Error('raporun dönem sonu okunamadı');
  const ay = AY[it.ruleType];
  const donem = donemKodu(ay, b.donemSonu);
  if (N0 && b.donemSonu < N0.donemSonu) return 'atlandi';
  const ayni = N0 && b.donemSonu === N0.donemSonu;
  if (ayni && b.nitelik !== 'Konsolide' && (m0.nitelik || N0.nitelik) === 'Konsolide') return 'atlandi';   // konsolide esas

  const flags = [];
  const fl = (seviye, tur, alan, metin) => flags.push({ seviye, tur, alan, metin });
  const REV = tl(b, 'REV');
  if (REV == null) fl('kritik', 'eksik', 'hasilat', "Hasılat XBRL'de bulunamadı; raporlardan kontrol edin");
  const rec = { donem, idx: it.idx, url: b.url, ay, donemSonu: b.donemSonu, nitelik: b.nitelik, hasilat: REV, favok: favok(b), faaliyet: it.faaliyet,
    kira: null, tespit: null, kaynak: 'Agent: XBRL işlendi; dipnottaki kira tutarı okunmadı (Onaylar sekmesinden girilebilir)', oran: null, agent: true,
    pdf: b.ekler[0]?.url || null };
  const rap = (ayni ? [rec, ...rap0.slice(1)] : [rec, ...rap0]).slice(0, 5);

  // kira kararı: onaylı kalıcı kural varsa otomatik, yoksa isteğe bağlı tutar girişi
  const kararlar = Object.values(hafiza).filter(d => d.tur === 'kira' && d.k === k && d.durum !== 'reddedildi')
    .sort((a, c) => (a.donemSonu || '').localeCompare(c.donemSonu || ''));
  const kural = [...kararlar].reverse().find(d => ['tamami', 'sifir'].includes(d.oneri?.tip));
  const id = `kira-${k}-${donem}`, bugun = bugunISO();
  const kaynak = { rapor: b.url, pdf: rec.pdf, pdfAd: b.ekler[0]?.ad || null, faaliyet: it.faaliyet };
  let sonuc;
  if (hafiza[id] && hafiza[id].olusturan === 'agent' && hafiza[id].raporIdx !== it.idx) {
    hafiza[id].raporIdx = it.idx; hafiza[id].kaynak = kaynak;   // aynı dönemin konsolide raporu geldi
  }
  if (kural && kural.durum === 'onaylandi') {
    if (!hafiza[id]) hafiza[id] = { id, tur: 'kira', k, konu: 'Kira geliri tespiti', donem, donemSonu: b.donemSonu, raporIdx: it.idx, oneri: { ...kural.oneri }, kalicilik: 'kalici',
      durum: 'onaylandi', onaylayan: 'Hafıza kuralı (kalıcı)', tarih: bugun, gerekce: `Kalıcı kural (${kural.donem}) yeni rapora uygulandı.`,
      olusturan: 'agent', olusma: bugun, notlar: [], gecmis: [], kaynak };
    sonuc = 'hafizadan';
  } else {
    const once = rap.slice(1).find(x => x.kira != null && x.hasilat);
    if (!hafiza[id]) hafiza[id] = { id, tur: 'kira', k, konu: 'Kira geliri tespiti', donem, donemSonu: b.donemSonu, raporIdx: it.idx,
      oneri: { tip: 'tutar', tutar: null, not: `Yeni ${donem} raporu (hasılat ${mn(REV)}). Dipnottaki hasılat tablosundan kira tutarını girin.${once ? ` Girilmezse zincir ${once.donem} raporunun oranını (%${(once.kira / once.hasilat * 100).toFixed(1)}) kullanır.` : ''}` },
      kalicilik: 'donem', durum: 'bekliyor', onaylayan: null, tarih: null, gerekce: kural ? `Kalıcı kural (${kural.donem}) onay bekliyor; bu rapor için tutar ya da kural seçin.` : '',
      olusturan: 'agent', olusma: bugun, notlar: [], gecmis: [], kaynak };
    sonuc = 'onay';
  }

  const borc = ['STB', 'CPLTB', 'LTB', 'OFL_C', 'OFL_N'].map(x => tl(b, x) ?? 0).reduce((a, c) => a + c, 0);
  const g = {
    kiraRaporlar: rap, donem, donemSonu: b.donemSonu, ay, rapor: b.url, faaliyet: it.faaliyet, nitelik: b.nitelik,
    dd: tl(b, 'EQ'), ozkaynak: tl(b, 'EQT'), ta: tl(b, 'TA'), ca: tl(b, 'CA'), tl: tl(b, 'TL'), cl: tl(b, 'CL'),
    nd: borc - (tl(b, 'CASH') ?? 0) - (tl(b, 'CFI') ?? 0),
    yillik: ay === 12 ? { donem, url: b.url, hasilat: REV, favok: rec.favok } : m0.yillik ?? base.yillik,
    flags, islenme: bugun,
  };
  for (const [key, ad] of [['ta', 'Toplam varlıklar'], ['ca', 'Dönen varlıklar'], ['tl', 'Toplam yükümlülükler'], ['cl', 'KV yükümlülükler'], ['dd', 'Defter değeri']])
    if (g[key] == null) fl('kritik', 'eksik', key, `${ad} raporun XBRL'inde bulunamadı; raporlardan tamamlanmalı`);
  fl('bilgi', 'agent', 'genel', `${donem} raporu agent tarafından ${bugun} tarihinde işlendi. Veri seti (python) yeniden üretilene kadar bu katman kullanılır.`);
  guncel[k] = g;
  await gunlugeEkle({ tur: sonuc === 'hafizadan' ? 'hafiza' : 'oneri', k,
    ozet: `${k} ${donem}: yeni rapor işlendi. Hasılat ${mn(REV)}, FAVÖK ${mn(rec.favok)}. Kira: ${sonuc === 'hafizadan' ? `kalıcı kural uygulandı (${kural.oneri.tip === 'tamami' ? 'hasılatın tamamı' : 'kira yok'})` : 'dipnottan girilmesi bekleniyor; o zamana kadar önceki raporun oranı'}.`, url: b.url });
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
  const hafiza = await hafizaOku(), guncel = await guncelOku(), piyasa = await piyasaOku();
  const ctx = { veri, hafiza, guncel };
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
          await hafizaYaz(hafiza); await yaz('guncel', guncel);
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
      await gunlugeEkle({ tur: 'calisma', ozet: `Agent çalıştı (${durum.sonKontrol} → ${durum.hedefTarih}): ${durum.taranan} KAP bildirimi tarandı, ${o.yeniRapor} yeni GYO raporu işlendi (${o.hafizadan} kalıcı kuralla, ${o.onayBekleyen} kira tutarı bekliyor), ${o.atlandi} rapor atlandı (konsolide olmayan ya da eski dönem), ${o.hata} hata.` });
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
