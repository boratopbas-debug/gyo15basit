// OSG15 basit — hesap motoru (tarayıcı ve agent ortak kullanır).
// Kira zinciri: son rapor → aynı yılın ara raporları → son yıllık rapor. Kiranın bulunduğu ilk rapor seçilir,
// kira/hasılat o raporun kendi tutarlarından hesaplanır. TÜFE düzeltmesi ya da yıllıklandırma yok.
// Karar hafızası: rapora özel kira tutarı ya da kalıcı kural (hasılatın tamamı kira / kira yok).

// 2025 yıllıkta (önceki raporlarda) kira olarak tanımlanan kalemin 2026'da başka adla geçmesi (python ile aynı ifade)
export const ESLEME = /FY25.*(aynı kalem|"Kira gelirleri")|Yurt ?[iİ]çi [sS]atış/i;
const mn = x => (x == null ? '—' : (x / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' mn');
export const donemKodu = (ay, donemSonu) => `${ay}A${donemSonu.slice(2, 4)}`;

/** Karar hafızasını rapor zincirine uygular (kopya döner). */
export function kiraUygula(k, raporlar, hafiza) {
  const kararlar = Object.values(hafiza || {}).filter(d => d.tur === 'kira' && d.k === k && d.durum !== 'reddedildi')
    .sort((a, b) => (a.donemSonu || '').localeCompare(b.donemSonu || '') || (a.olusma || '').localeCompare(b.olusma || ''));
  const kurallar = kararlar.filter(d => ['tamami', 'sifir'].includes(d.oneri?.tip));
  const kural = kurallar[kurallar.length - 1] || null;
  return raporlar.map(r0 => {
    const r = { ...r0 };
    const d = kararlar.find(x => x.raporIdx === r.idx) || kararlar.find(x => x.donem === r.donem && x.donemSonu === r.donemSonu);
    if (d) r.karar = d;
    if (d && d.oneri?.tip === 'tutar' && d.oneri.tutar != null && (r.kira == null || Math.abs(d.oneri.tutar - r.kira) > 1)) {
      r.kira = d.oneri.tutar;
      r.tespit = d.durum === 'onaylandi' ? 'Karar (onaylı)' : 'Karar (onay bekliyor)';
      r.kaynak = `Karar hafızası (${d.durum === 'onaylandi' ? `${d.onaylayan}, ${d.tarih}` : 'onay bekliyor'}): ${d.oneri.not || ''}`;
    } else if (kural && (r.kira == null || (r.tespit || '').startsWith('Karar') || r.tespit === 'Eşleme')) {
      const esl = ESLEME.test(kural.oneri.not || '');
      r.kira = kural.oneri.tip === 'tamami' ? (r.hasilat ?? 0) : 0;
      r.tespit = esl ? 'Eşleme' : kural.durum === 'onaylandi' ? 'Karar (onaylı)' : 'Karar (onay bekliyor)';
      r.kaynak = `${kural.oneri.tip === 'tamami' ? 'Hasılatın tamamı kira' : 'Kira yok'} (karar hafızası${kural.durum === 'onaylandi' ? '' : ', onay bekliyor'}): ${kural.oneri.not || ''}`;
      r.kuralKarar = kural;
    }
    r.oran = r.kira != null && r.hasilat ? r.kira / r.hasilat : null;
    return r;
  });
}

/** Kiranın bulunduğu ilk rapor; onay bekleyen kurallar ancak başka hiçbir raporda okuma yoksa. */
export function secim(rap) {
  let i = rap.findIndex(x => x.kira != null && x.tespit !== 'Karar (onay bekliyor)');
  if (i < 0) i = rap.findIndex(x => x.kira != null);
  return i < 0 ? null : i;
}

function kiraFlagleri(rap, i, fl, hafiza, k) {
  if (i == null) { fl('kritik', 'eksik', 'kira', `Kira geliri hiçbir raporda (${rap.map(x => x.donem).join(', ')}) bulunamadı; Onaylar sekmesinden girilebilir`); return; }
  const x = rap[i];
  if (i > 0) fl('uyari', 'kaynak', 'kira', `Kira ${rap.slice(0, i).map(y => y.donem).join(', ')} raporunda bulunamadı; kira ve kira/hasılat ${x.donem} raporundan (${(x.kaynak || '').slice(0, 160)})`);
  if (x.tespit === 'Eşleme') fl('uyari', 'esleme', 'kira', `${x.donem}: kalem bu raporda "kira" adıyla geçmiyor; önceki raporlardaki tanıma göre değerlendirildi — ${(x.kaynak || '').slice(0, 260)}`);
  else if (x.tespit === 'Yorum') {
    const not = rap[0].karar?.oneri?.not || '';
    if (ESLEME.test((x.kaynak || '') + ' ' + not)) fl('uyari', 'esleme', 'kira', `Kalem ${x.donem} raporunda "kira" adıyla geçmiyor; önceki raporlarda kira olarak tanımlandığı için kira kabul edildi: ${(x.kaynak || '').slice(0, 260)}`);
    else fl('uyari', 'cikarim', 'kira', `${x.donem} kira tutarı dipnotta tek ve açık bir kira satırı değil: ${(x.kaynak || '').slice(0, 260)}`);
  } else if (x.tespit === 'Karar (onay bekliyor)') fl('uyari', 'onay', 'kira', `${x.donem}: ${(x.kaynak || '').slice(0, 260)}`, { karar: (x.karar || x.kuralKarar)?.id });
  else if (x.tespit === 'Karar (onaylı)') fl('bilgi', 'karar', 'kira', `${x.donem}: ${(x.kaynak || '').slice(0, 260)}`);
  if (x.oran != null && x.oran > 1.0005) fl('kritik', 'oran', 'kira', `${x.donem} kira (${mn(x.kira)}) hasılattan (${mn(x.hasilat)}) büyük; raporlardan kontrol edin`);
  for (const y of rap) if (y !== x && y.oran != null && y.oran > 1.0005) fl('bilgi', 'oran', 'kira', `${y.donem} raporunda okunan kira (${mn(y.kira)}) hasılattan (${mn(y.hasilat)}) büyük (seçilen rapor değil)`);
  const kural = rap.find(y => y.kuralKarar)?.kuralKarar;
  const okunan = rap.filter(y => ['Doğrudan', 'Yorum'].includes(y.tespit) && (y.kira || 0) > 0).map(y => y.donem);
  if (kural?.oneri?.tip === 'sifir' && okunan.length) fl('uyari', 'celiski', 'kira', `Karar hafızası 'kira yok' diyor ama ${okunan.join(', ')} raporunda kira satırı okundu; zincir okunan raporu kullandı`);
  const or = rap.filter(y => y.oran != null && ['Doğrudan', 'Yorum'].includes(y.tespit)).map(y => [y.donem, y.oran]);
  if (or.length > 1 && Math.max(...or.map(a => a[1])) - Math.min(...or.map(a => a[1])) > 0.15)
    fl('bilgi', 'oran', 'kira', 'Kira/hasılat raporlar arasında farklı: ' + or.map(([d, o]) => `${d} %${(o * 100).toFixed(0)}`).join(', '));
  // agent'ın eklediği raporda kira okunmadıysa karar bilgisi
  if (rap[0].agent && rap[0].kira == null && rap[0].karar?.durum === 'bekliyor')
    fl('bilgi', 'onay', 'kira', `${rap[0].donem} raporu agent tarafından işlendi; dipnottaki kira tutarı Onaylar'dan girilirse zincir bu raporu kullanır`, { karar: rap[0].karar.id });
}

/** Temettü: takvim yılı (ödenen + kararlı taksit) ve son 365 gün */
export function temettu(liste, tarih) {
  const yil = (tarih || '').slice(0, 4), t = new Date(tarih), once = new Date(t.getTime() - 365 * 864e5);
  const y = (liste || []).filter(x => x.tarih.slice(0, 4) === yil);
  const l = (liste || []).filter(x => { const d = new Date(x.tarih); return d > once && d <= t; });
  return { yil: y.reduce((s, x) => s + x.tutar, 0), ltm: l.reduce((s, x) => s + x.tutar, 0), odemeler: y };
}

/** Agent katmanı veri setindeki raporlardan yeni mi? */
export function yeniMi(base, g) {
  const a = g?.kiraRaporlar?.[0], b = base.kiraRaporlar?.[0];
  return !!(a && b && (a.donemSonu > b.donemSonu || (a.donemSonu === b.donemSonu && a.idx > b.idx)));
}

export function satirHesapla(base, ctx) {
  const { guncel = {}, hafiza = {}, piyasa = {} } = ctx;
  const k = base.k, g = guncel[k];
  const yeni = yeniMi(base, g);
  const kaynak = yeni ? g : base;
  if (!kaynak.kiraRaporlar?.length) return { ...base, flags: base.flags || [], kiraRaporlar: [], kiraSecim: null };
  const rap = kiraUygula(k, kaynak.kiraRaporlar, hafiza);
  const i = secim(rap);
  const flags = [];
  const fl = (seviye, tur, alan, metin, ek = {}) => flags.push({ seviye, tur, alan, metin, ...ek });
  for (const x of (yeni ? g.flags : base.flags) || []) if (x.alan !== 'kira') flags.push(x);
  kiraFlagleri(rap, i, fl, hafiza, k);
  const pz = piyasa[k] && piyasa[k].tarih > (base.fiyatTarihi || '') ? piyasa[k] : { tarih: base.fiyatTarihi, fiyat: base.fiyat, pd: base.pd, temettu: base.temettuListe };
  const tem = temettu(pz.temettu || base.temettuListe, pz.tarih || base.fiyatTarihi);
  if (!pz.pd) fl('kritik', 'eksik', 'pd', 'Piyasa değeri yok');
  const s = rap[0], x = i != null ? rap[i] : null;
  return {
    k, u: base.u, donem: s.donem, donemSonu: s.donemSonu, ay: s.ay, rapor: s.url, faaliyet: s.faaliyet, yeniRapor: yeni,
    fiyatTarihi: pz.tarih, fiyat: pz.fiyat, pd: pz.pd,
    dd: kaynak.dd, ozkaynak: kaynak.ozkaynak, ta: kaynak.ta, ca: kaynak.ca, tl: kaynak.tl, cl: kaynak.cl, nd: kaynak.nd,
    hasilat: s.hasilat, favok: s.favok, yillik: kaynak.yillik ?? base.yillik,
    temettuYil: tem.yil, temettuLtm: tem.ltm, temettuOdemeler: tem.odemeler,
    kiraRaporlar: rap, kiraSecim: i, kira: x?.kira ?? null, kiraHasilat: x?.hasilat ?? null, kiraOran: x?.oran ?? null,
    kiraDonem: x?.donem ?? null, kiraTespit: x?.tespit ?? null, kiraKarar: s.karar || s.kuralKarar || null, flags,
  };
}

export function hesapla(veri, durum = {}) {
  const ctx = { guncel: durum.guncel || {}, hafiza: durum.hafiza || {}, piyasa: durum.piyasa || {} };
  return veri.satirlar.filter(r => r.kiraRaporlar).map(r => satirHesapla(r, ctx));
}
