// OSG15 basit — hesap motoru (tarayıcı ve Netlify fonksiyonları ortak kullanır).
// Girdi: veri setindeki şirket satırı (basit.json), agent'ın yeni rapor katmanı (guncel), karar hafızası, TÜFE seviyeleri.
// Çıktı: son 12 / 6 / 3 ay hasılat, kira, FAVÖK; bilanço; piyasa; flag'ler.

export const PENCERELER = [12, 6, 3];
export const KALEMLER = [['hasilat', 'Hasılat'], ['kira', 'Kira geliri'], ['favok', 'FAVÖK']];

/** iso ay sonundan n ay önceki ay sonu (YYYY-MM-DD) */
export function ayGeri(iso, n) {
  const [y, m] = iso.split('-').map(Number);
  let yy = y, mm = m - n;
  while (mm <= 0) { mm += 12; yy--; }
  const son = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  return `${yy}-${String(mm).padStart(2, '0')}-${String(son).padStart(2, '0')}`;
}
export const donemKodu = (ay, donemSonu) => `${ay}A${donemSonu.slice(2, 4)}`;

/** TÜFE seviyeleri: veri setindeki seviyeler + karar hafızasındaki (onaylı ya da önerilen) yeni dönem seviyeleri */
export function tufeTablosu(taban, hafiza) {
  const T = { ...taban }, durum = {};
  for (const d of Object.values(hafiza || {})) {
    if (d.tur !== 'tufe' || d.durum === 'reddedildi' || !(d.oneri?.deger > 0)) continue;
    T[d.tarihSonu] = d.oneri.deger;
    durum[d.tarihSonu] = d.durum;
  }
  return { T, durum };
}
const kf = (T, a, b) => (T[a] && T[b] ? T[b] / T[a] : null);

/** Kira kararlarını rapor serisine uygular. Kalıcı kural (tamami/sifir) tüm raporlara, dönemlik tutar kendi raporuna. */
export function kiraUygula(k, raporlar, hafiza) {
  const kararlar = Object.values(hafiza || {}).filter(d => d.tur === 'kira' && d.k === k && d.durum !== 'reddedildi')
    .sort((a, b) => (a.donemSonu || '').localeCompare(b.donemSonu || '') || (a.olusma || '').localeCompare(b.olusma || ''));
  const son = kararlar[kararlar.length - 1];
  const kural = son && ['tamami', 'sifir'].includes(son.oneri?.tip) ? son : null;
  const out = raporlar.map(r => ({ ...r, onceki: r.onceki ? { ...r.onceki } : undefined }));
  for (const r of out) {
    const d = kararlar.find(x => x.raporIdx === r.idx);
    if (kural) {
      r.kira = kural.oneri.tip === 'tamami' ? r.hasilat : 0;
      if (r.onceki) r.onceki.kira = kural.oneri.tip === 'tamami' ? r.onceki.hasilat : 0;
      r.kiraKarar = d || kural;
    } else if (d && d.oneri?.tip === 'tutar') {
      if (d.oneri.tutar != null) r.kira = d.oneri.tutar;
      else r.kira = null;
      if (r.onceki && d.oneri.oncekiTutar != null) r.onceki.kira = d.oneri.oncekiTutar;
      r.kiraKarar = d;
    }
  }
  return out;
}

/** Pencere değeri: son rapor (kümülatif) ve serideki raporlardan köprü. */
export function pencere(rap, w, T, m) {
  const N = rap[rap.length - 1];
  const v = x => (x ? x[m] : null);
  const cari = v(N);
  if (cari == null) return { deger: null, yontem: 'yok' };
  if (w === 12) {
    if (N.ay === 12) return { deger: cari, yontem: 'yillik', cari };
    if (N.yontem12?.[m] === 'yilliklandir') return { deger: cari * 12 / N.ay, yontem: 'yilliklandir', cari };
    const fyS = ayGeri(N.donemSonu, N.ay);
    const fy = rap.find(x => x.ay === 12 && x.donemSonu === fyS);
    const once = N.onceki?.[m];
    const k = fy ? kf(T, fy.donemSonu, N.donemSonu) : null;
    if (fy && v(fy) != null && once != null && k) return { deger: cari + v(fy) * k - once, yontem: 'kopru', cari, cikan: v(fy), kf: k, onceki: once, cikanIdx: fy.idx };
    return { deger: cari * 12 / N.ay, yontem: 'yilliklandir', cari };
  }
  if (w === N.ay) return { deger: cari, yontem: 'dogrudan', cari };
  const bas = ayGeri(N.donemSonu, w);
  if (w < N.ay) {
    const ara = rap.find(x => x.donemSonu === bas && x.ay === N.ay - w);
    const k = ara ? kf(T, ara.donemSonu, N.donemSonu) : null;
    if (ara && v(ara) != null && k) return { deger: cari - v(ara) * k, yontem: 'kopru', cari, cikan: v(ara), kf: k, cikanIdx: ara.idx };
  } else {
    // pencere önceki mali yıla taşıyor: son rapor + (önceki yıllık − önceki yılın ara raporu)
    const fyS = ayGeri(N.donemSonu, N.ay);
    const fy = rap.find(x => x.ay === 12 && x.donemSonu === fyS);
    const ara = rap.find(x => x.donemSonu === bas && x.ay === 12 - (w - N.ay));
    const k1 = ara && fy ? kf(T, ara.donemSonu, fy.donemSonu) : null, k2 = fy ? kf(T, fy.donemSonu, N.donemSonu) : null;
    if (fy && ara && v(fy) != null && v(ara) != null && k1 && k2)
      return { deger: cari + (v(fy) - v(ara) * k1) * k2, yontem: 'kopru-yil', cari, cikan: v(ara), ek: v(fy), kf: k2, kf1: k1 };
  }
  return { deger: cari * w / N.ay, yontem: 'orantili', cari };
}

const mn = x => (x == null ? '—' : (x / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' mn');

/** Temettü: takvim yılı (ödenen + kararlı taksit) ve son 365 gün */
export function temettu(liste, tarih) {
  const yil = tarih.slice(0, 4), t = new Date(tarih), once = new Date(t.getTime() - 365 * 864e5);
  const y = (liste || []).filter(x => x.tarih.slice(0, 4) === yil);
  const l = (liste || []).filter(x => { const d = new Date(x.tarih); return d > once && d <= t; });
  return { yil: y.reduce((s, x) => s + x.tutar, 0), ltm: l.reduce((s, x) => s + x.tutar, 0), odemeler: y };
}

/** Bir şirketin tüm görünür değerleri ve flag'leri. */
export function satirHesapla(base, ctx) {
  const { guncel = {}, hafiza = {}, T, tufeDurum = {}, piyasa = {} } = ctx;
  const k = base.k;
  const g = guncel[k];
  const gs = g?.raporlar?.[g.raporlar.length - 1], bs = base.raporlar?.[base.raporlar.length - 1];
  const yeni = !!(gs && bs && (gs.donemSonu > bs.donemSonu || (gs.donemSonu === bs.donemSonu && gs.idx > bs.idx)));
  const kaynakRap = yeni ? g.raporlar : base.raporlar;
  if (!kaynakRap || !kaynakRap.length) return { ...base, akim: null, flags: base.flags || [] };
  const rap = kiraUygula(k, kaynakRap, hafiza);
  const N = rap[rap.length - 1];
  const donem = donemKodu(N.ay, N.donemSonu);
  const bil = yeni ? g.bilanco : { dd: base.dd, ozkaynak: base.ozkaynak, ta: base.ta, ca: base.ca, tl: base.tl, cl: base.cl, nd: base.nd, ndDetay: base.ndDetay };
  const pz = piyasa[k] && piyasa[k].tarih > (base.fiyatTarihi || '') ? piyasa[k] : { tarih: base.fiyatTarihi, fiyat: base.fiyat, pd: base.pd, temettu: base.temettuListe };
  const tem = temettu(pz.temettu || base.temettuListe, pz.tarih || base.fiyatTarihi);

  const akim = {};
  for (const w of PENCERELER) {
    akim[w] = {};
    for (const [m] of KALEMLER) akim[w][m] = pencere(rap, w, T, m);
  }
  // python veri setinin özel yöntemlerini (elle düzeltme, motor çıktısı) yeni rapor gelene kadar koru
  if (!yeni && base.akim) {
    for (const w of PENCERELER) for (const [m] of KALEMLER) {
      const p = base.akim[String(w)]?.[m];
      if (p && p.deger != null && akim[w][m].deger != null && Math.abs(p.deger - akim[w][m].deger) > Math.max(1, Math.abs(p.deger) * 1e-6)) {
        // kira kararı veri setinden farklıysa farkı yansıt (pencere kümülatif farkı 1:1 taşır), değilse veri setindeki değer
        const fark = m === 'kira' ? (N.kira ?? 0) - (base.raporlar[base.raporlar.length - 1].kira ?? 0) : 0;
        const kuralli = N.kiraKarar && ['tamami', 'sifir'].includes(N.kiraKarar.oneri?.tip) && m === 'kira';
        if (!kuralli) akim[w][m] = { ...akim[w][m], deger: p.deger + fark, yontem: p.yontem === 'kopru' ? 'veri seti' : p.yontem, motor: true };
      }
    }
  }

  const flags = [];
  const fl = (seviye, tur, alan, metin, ek = {}) => flags.push({ seviye, tur, alan, metin, ...ek });
  // veri setinin flag'leri (yeniden hesaplananlar hariç)
  if (!yeni) for (const x of base.flags || []) if (!['oran'].includes(x.tur) && !(x.tur === 'eksik' && /^(kira|hasilat|favok)\d+$/.test(x.alan))) flags.push(x);
  if (yeni) for (const x of g.flags || []) flags.push(x);

  // kontrol kararları: onaylı düzeltmeleri uygula
  const kontrol = Object.values(hafiza).filter(d => d.tur === 'kontrol' && d.k === k && d.donem === donem);
  for (const d of kontrol) {
    const mm = d.alan.match(/^(kira|hasilat|favok)(12|6|3)$/);
    if (!mm) continue;
    if (d.durum === 'onaylandi' && d.secim && d.secim !== 'mevcut' && d.uygulanan != null) {
      akim[mm[2]][mm[1]] = { ...akim[mm[2]][mm[1]], deger: d.uygulanan, yontem: 'elle (karar)', karar: d.id };
    }
  }
  const kontrolEdildi = (alan) => kontrol.find(d => d.alan === alan && d.durum === 'onaylandi');

  for (const w of PENCERELER) {
    const h = akim[w].hasilat.deger, ki = akim[w].kira.deger;
    for (const [m, ad] of KALEMLER) if (akim[w][m].deger == null) fl('kritik', 'eksik', `${m}${w}`, `${ad} (son ${w} ay) hesaplanamadı: köprü için gereken rapor ya da tutar yok`);
    if (h != null && ki != null) {
      const ref = N.hasilat ? (N.kira ?? 0) / N.hasilat : null;
      const kd = kontrolEdildi(`kira${w}`);
      let sorun = null;
      if (h <= 0 && ki > 0) sorun = `Son ${w} ay hasılat ${mn(h)} (sıfır/negatif) ama kira ${mn(ki)}: dönem düzeltmesi/sınıflama farkı; raporlardan kontrol edin`;
      else if (h > 0 && ki > h * 1.0005) sorun = `Son ${w} ay kira (${mn(ki)}) hasılattan (${mn(h)}) büyük, oran %${(ki / h * 100).toFixed(0)}. Köprüdeki dönem düzeltmesi/yeniden sınıflama kaynaklı olabilir. Referans: son raporun kümülatif kira/hasılat oranı %${((ref || 0) * 100).toFixed(0)}`;
      else if (ki < 0) sorun = `Son ${w} ay kira negatif (${mn(ki)}): köprü bileşenleri kontrol edilmeli`;
      if (sorun) {
        if (kd) fl('bilgi', 'kontrol', `kira${w}`, `Kontrol edildi (${kd.onaylayan}, ${kd.tarih}): ${kd.secim === 'mevcut' ? 'mevcut değer kabul edildi' : 'değer düzeltildi'}. ${sorun}`);
        else fl('kritik', 'oran', `kira${w}`, sorun, { oneri: h > 0 && ref != null ? h * Math.min(1, ref) : null });
      }
      if (h < -1e4) fl('kritik', 'oran', `hasilat${w}`, `Son ${w} ay hasılat negatif (${mn(h)}): önceki dönem raporu yeniden düzenlenmiş olabilir`);
    }
    const yk = akim[w].kira.yontem, yh = akim[w].hasilat.yontem;
    if (yk !== yh && !akim[w].kira.motor && ![yk, yh].includes('yok') && !yk.startsWith('elle'))
      fl('uyari', 'yontem', `kira${w}`, `Son ${w} ay: kira "${yk}", hasılat "${yh}" yöntemiyle hesaplandı; oran iki farklı yöntemi karşılaştırıyor`);
    if (yeni && akim[w].hasilat.yontem === 'orantili') fl('uyari', 'tahmini', `hasilat${w}`, `Son ${w} ay: köprü için ara rapor yok, dönem × ${w}/${N.ay} ile orantılandı`);
    if (yeni && w === 12 && akim[w].hasilat.yontem === 'yilliklandir') fl('uyari', 'tahmini', 'hasilat12', `Son 12 ay: yıllık rapor ya da önceki yıl tutarı yok, dönem × 12/${N.ay} ile yıllıklandırıldı`);
  }
  // kira kararı onay bekliyor
  const kk = N.kiraKarar;
  if (kk && kk.durum === 'bekliyor') fl('uyari', 'onay', 'kira', `Kira tespiti (${kk.donem}) karar hafızasında onay bekliyor: ${kk.oneri?.tip === 'tutar' ? (kk.oneri.tutar == null ? 'tutar girilmedi' : mn(kk.oneri.tutar)) : kk.oneri?.tip === 'tamami' ? 'hasılatın tamamı kira' : 'kira yok'}`, { karar: kk.id });
  if (kk && kk.durum === 'bekliyor' && kk.oneri?.tip === 'tutar' && /^Tahmini/.test(kk.oneri.oncekiNot || ''))
    fl('uyari', 'tahmini', 'kira12', `Son 12 ay kira: önceki yılın aynı dönem kirası tahmini (${kk.oneri.oncekiNot}). Onaylar sekmesinden girin`, { karar: kk.id });
  if (kk && kk.oneri?.tip === 'tutar' && kk.oneri.tutar == null) fl('kritik', 'eksik', 'kira', `${donem} kira tutarı girilmedi; Onaylar sekmesinden dipnottaki tutarı girin`, { karar: kk.id });
  // TÜFE onayı
  for (const r of rap) if (tufeDurum[r.donemSonu] === 'bekliyor' && r === N) fl('uyari', 'tufe', 'genel', `${r.donemSonu} TÜFE seviyesi agent önerisi, onay bekliyor (köprüler bu katsayıyla hesaplandı)`);
  for (const d of kontrol) if (d.durum === 'bekliyor' && !flags.some(f => f.alan === d.alan && f.tur === 'oran')) {
    // sorun ortadan kalktıysa karar yine de listede kalır (bilgi)
  }
  if (!bil.ta) fl('kritik', 'eksik', 'ta', 'Toplam varlıklar yok');
  if (!pz.pd) fl('kritik', 'eksik', 'pd', 'Piyasa değeri yok');

  return {
    k, u: base.u, donemSonu: N.donemSonu, ay: N.ay, donem, rapor: yeni ? g.rapor : base.rapor, faaliyet: yeni ? g.faaliyet : base.faaliyet,
    yillikRapor: base.yillikRapor, nitelik: yeni ? g.nitelik : base.nitelik, yeniRapor: !!yeni,
    fiyatTarihi: pz.tarih, fiyat: pz.fiyat, pd: pz.pd, ...bil,
    temettuYil: tem.yil, temettuLtm: tem.ltm, temettuOdemeler: tem.odemeler,
    akim, raporlar: rap, kiraKarar: kk, flags,
    kiraKaynak: N.agent && kk ? `Karar hafızası, ${kk.durum === 'onaylandi' ? `onaylı (${kk.onaylayan}, ${kk.tarih})` : 'onay bekliyor (agent önerisi)'}: ${kk.oneri?.not || ''}` : N.kiraKaynak,
  };
}

/** Tüm satırlar */
export function hesapla(veri, durum = {}) {
  const hafiza = durum.hafiza || {};
  const { T, durum: tufeDurum } = tufeTablosu(veri.tufe, hafiza);
  const ctx = { guncel: durum.guncel || {}, hafiza, T, tufeDurum, piyasa: durum.piyasa || {} };
  return veri.satirlar.filter(r => r.raporlar).map(r => satirHesapla(r, ctx));
}

/** Karar hafızası: başlangıç + kalıcı depodaki (depodaki kazanır) */
export const hafizaBirlestir = (baslangic, depo) => ({ ...baslangic, ...(depo || {}) });
