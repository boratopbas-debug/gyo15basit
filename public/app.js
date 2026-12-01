// OSG15 basit — site: Veri, Onaylar, Karar hafızası, Agent sekmeleri ve güncel Excel.
import { hesapla, KALEMLER, PENCERELER } from './lib/motor.mjs';

const S = { veri: null, durum: { hafiza: {}, gunluk: [], guncel: {}, piyasa: {}, agent: {} }, rows: [], cevrimdisi: false,
  sekme: 'veri', w: '12', ara: '', flag: false, sira: 'k', yon: 1, acik: null, hFiltre: 'bekliyor', hAra: '', hAcik: null, gFiltre: 'hepsi', calisiyor: false };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MUT = '<span class="mut">—</span>';
const mn = v => v == null || !isFinite(v) ? MUT : (v / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 0 });
const mn1 = v => v == null || !isFinite(v) ? '—' : (v / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' mn TL';
const tlTam = v => v == null || !isFinite(v) ? '' : Math.round(v).toLocaleString('tr-TR');
const yz = (v, d = 1) => v == null || !isFinite(v) ? MUT : (v * 100).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%';
const kat = v => v == null || !isFinite(v) ? MUT : v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + 'x';
const bol = (a, b) => (a == null || !b) ? null : a / b;
const sayi = s => { const t = String(s ?? '').trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.'); return t === '' ? null : Number(t); };
const kullanici = () => localStorage.getItem('osg15-kullanici') || '';
const ROW = k => S.rows.find(r => r.k === k);
const YONTEM = { kopru: 'köprü', 'kopru-yil': 'köprü (önceki yıl üzerinden)', yillik: 'yıllık rapor', yilliklandir: 'yıllıklandırma', dogrudan: 'rapor = pencere', orantili: 'orantılama', 'veri seti': 'veri seti', yok: 'hesaplanamadı' };

// ------------------------------------------------------------------ yükleme
async function yukle() {
  S.veri = await fetch('data/basit.json').then(r => r.json());
  try {
    const r = await fetch('api/durum', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    S.durum = await r.json();
    S.cevrimdisi = false;
  } catch {
    S.cevrimdisi = true;
    S.durum.hafiza = await fetch('data/hafiza-baslangic.json').then(r => r.json());
  }
  yenidenHesapla();
}
function yenidenHesapla() {
  S.rows = hesapla(S.veri, S.durum);
  const fd = S.rows.map(r => r.fiyatTarihi).filter(Boolean).sort().pop();
  $('meta').textContent = `KAP finansal + faaliyet raporları · PD ve temettü: İş Yatırım ${fd || ''} · veri seti ${S.veri.olusturma.replace('T', ' ')}`
    + (S.durum.agent?.sonCalisma ? ` · agent ${new Date(S.durum.agent.sonCalisma).toLocaleString('tr-TR')}` : '');
  const n = bekleyenler().length;
  $('say').hidden = !n; $('say').textContent = n;
  $('kim').textContent = kullanici() ? `Onaylayan: ${kullanici()}` : 'Adını gir';
  $('banner').innerHTML = S.cevrimdisi ? '<div class="banner">Sunucuya ulaşılamadı: yalnızca veri setindeki değerler ve başlangıç karar hafızası gösteriliyor, onay verilemez.</div>' : '';
  ciz();
}
const bekleyenler = () => Object.values(S.durum.hafiza).filter(d => d.durum === 'bekliyor');

function ciz() {
  document.querySelectorAll('#sekme button').forEach(b => b.classList.toggle('on', b.dataset.s === S.sekme));
  $('main').innerHTML = { veri: vVeri, onay: vOnay, hafiza: vHafiza, agent: vAgent }[S.sekme]();
}

// ------------------------------------------------------------------ Veri
const nf = (r, s) => r.flags.filter(f => f.seviye === s).length;
function kolonlar() {
  const w = S.w, y = w === '12' ? 1 : 12 / +w;
  const ak = (r, k) => r.akim?.[w]?.[k]?.deger;
  return [
    ['k', 'Kod', '', r => `<b>${r.k}</b>${r.yeniRapor ? ' <span class="rozet n" title="Agent yeni raporu işledi">yeni</span>' : ''}`, r => r.k, 'l', ['genel']],
    ['u', 'Şirket', '', r => esc(r.u), r => r.u, 'l'],
    ['donemSonu', 'Dönem', 'son rapor', r => `${r.donemSonu ?? ''} <span class="mut">(${r.ay ?? ''} ay)</span>`, r => r.donemSonu],
    ['pd', 'Piyasa değeri', 'mn TL', r => mn(r.pd), r => r.pd, '', ['pd']],
    ['dd', 'Defter değeri', 'mn TL', r => mn(r.dd), r => r.dd, '', ['dd']],
    ['ta', 'Varlıklar', 'mn TL', r => mn(r.ta), r => r.ta, '', ['ta']],
    ['tl', 'Yükümlülükler', 'mn TL', r => mn(r.tl), r => r.tl, '', ['tl']],
    ['has', 'Hasılat', `son ${w} ay, mn TL`, r => mn(ak(r, 'hasilat')), r => ak(r, 'hasilat'), '', ['hasilat', 'hasilat' + w]],
    ['kira', 'Kira geliri', `son ${w} ay, mn TL`, r => mn(ak(r, 'kira')), r => ak(r, 'kira'), '', ['kira', 'kira' + w]],
    ['fav', 'FAVÖK', `son ${w} ay, mn TL`, r => mn(ak(r, 'favok')), r => ak(r, 'favok'), '', ['favok', 'favok' + w]],
    ['kg', 'Kira / Hasılat', `son ${w} ay`, r => yz(bol(ak(r, 'kira'), ak(r, 'hasilat'))), r => bol(ak(r, 'kira'), ak(r, 'hasilat')), '', ['kira' + w]],
    ['kv', 'Kira / Varlık', w === '12' ? '12 ay' : 'yıllık', r => yz(bol(ak(r, 'kira') * y, r.ta), 2), r => bol(ak(r, 'kira') * y, r.ta)],
    ['pddd', 'PD / DD', '', r => kat(bol(r.pd, r.dd)), r => bol(r.pd, r.dd)],
    ['fdf', 'FD / FAVÖK', w === '12' ? '12 ay' : 'yıllık', r => kat(bol(r.pd + r.nd, ak(r, 'favok') * y)), r => bol(r.pd + r.nd, ak(r, 'favok') * y)],
    ['dy', 'Temettü verimi', 'takvim yılı', r => yz(bol(r.temettuYil, r.pd), 2), r => bol(r.temettuYil, r.pd), '', ['temettu']],
    ['cr', 'Cari oran', '', r => kat(bol(r.ca, r.cl)), r => bol(r.ca, r.cl), '', ['ca', 'cl']],
    ['lev', 'Yük. / Varlık', '', r => yz(bol(r.tl, r.ta)), r => bol(r.tl, r.ta)],
    ['fl', 'Flag', '', r => [nf(r, 'kritik') ? `<span class="rozet k">${nf(r, 'kritik')}</span>` : '', nf(r, 'uyari') ? `<span class="rozet u">${nf(r, 'uyari')}</span>` : ''].join(' '), r => -(nf(r, 'kritik') * 100 + nf(r, 'uyari'))],
  ];
}
function hucreSinif(r, alanlar) {
  if (!alanlar) return '';
  const f = r.flags.filter(x => x.seviye !== 'bilgi' && alanlar.includes(x.alan) && (!/^(kira|hasilat|favok)(12|6|3)$/.test(x.alan) || x.alan.endsWith(S.w)));
  return f.some(x => x.seviye === 'kritik') ? 'krit' : f.length ? 'uy' : '';
}
function detay(r) {
  const kp = KALEMLER.map(([key, ad]) => {
    const a = r.akim?.[S.w]?.[key] || {};
    let f = YONTEM[a.yontem] || a.yontem;
    if (a.yontem === 'kopru') f = S.w === '12' ? `${mn(a.cari)} + ${mn(a.cikan)} × ${a.kf?.toFixed(4)} − ${mn(a.onceki)}` : `${mn(a.cari)} − ${mn(a.cikan)} × ${a.kf?.toFixed(4)}`;
    if (a.yontem === 'kopru-yil') f = `${mn(a.cari)} + (${mn(a.ek)} − ${mn(a.cikan)} × ${a.kf1?.toFixed(4)}) × ${a.kf?.toFixed(4)}`;
    return `<div><b>${ad} — son ${S.w} ay: ${mn(a.deger)} mn TL</b><span class="mut">${f}</span>${key === 'kira' ? `<br><span class="mut">${esc(r.kiraKaynak || '')}</span>` : ''}</div>`;
  }).join('');
  const kk = r.kiraKarar;
  const karar = kk ? `<div class="fl ${kk.durum === 'bekliyor' ? 'uyari' : 'bilgi'}"><b>Kira kararı (${esc(kk.donem)})</b> · ${kararOzet(kk)} · ${kk.durum === 'onaylandi' ? `onaylı (${esc(kk.onaylayan)}, ${esc(kk.tarih)})` : '<b>onay bekliyor</b>'} · <a class="lnk" data-git="${esc(kk.id)}">karara git</a></div>` : '';
  const fl = r.flags.map(f => `<div class="fl ${f.seviye}"><b>${f.seviye}</b> · ${esc(f.metin)}${f.karar ? ` · <a class="lnk" data-git="${esc(f.karar)}">onaya git</a>` : ''}</div>`).join('') || '<span class="mut">Flag yok</span>';
  return `${karar}<div>${fl}</div><div class="kopru">${kp}</div>
    <div style="margin-top:8px" class="mut">Kaynak: <a href="${r.rapor}" target="_blank" rel="noopener">son finansal rapor</a>${r.faaliyet ? ` · <a href="${r.faaliyet}" target="_blank" rel="noopener">faaliyet raporu</a>` : ''}${r.yillikRapor ? ` · <a href="${r.yillikRapor}" target="_blank" rel="noopener">yıllık rapor</a>` : ''} · fiyat ${r.fiyatTarihi}</div>`;
}
function vVeri() {
  const K = kolonlar();
  const sk = K.find(c => c[0] === S.sira) || K[0];
  let rows = [...S.rows];
  if (S.ara) rows = rows.filter(r => (r.k + ' ' + r.u).toLocaleLowerCase('tr').includes(S.ara));
  if (S.flag) rows = rows.filter(r => nf(r, 'kritik') + nf(r, 'uyari'));
  rows.sort((a, b) => { const x = sk[4](a), y = sk[4](b); return (x == null) - (y == null) || (x < y ? -1 : x > y ? 1 : 0) * S.yon; });
  const th = K.map(c => `<th class="${c[5] || ''}" data-s="${c[0]}">${c[1]}<span class="g">${c[2] || '&nbsp;'}</span></th>`).join('');
  const tb = rows.map(r => `<tr class="sat" data-k="${r.k}">${K.map(c => `<td class="${c[5] || ''} ${hucreSinif(r, c[6])}">${c[3](r)}</td>`).join('')}</tr>`
    + (S.acik === r.k ? `<tr class="detay"><td colspan="${K.length}">${detay(r)}</td></tr>` : '')).join('');
  const top = s => S.rows.reduce((t, r) => t + nf(r, s), 0);
  return `<div class="bar">
      <div class="seg" id="pencere">${['12', '6', '3'].map(w => `<button data-w="${w}" class="${S.w === w ? 'on' : ''}">Son ${w} ay</button>`).join('')}</div>
      <input type="search" id="ara" placeholder="Kod ya da şirket ara" value="${esc(S.ara)}">
      <label class="chk"><input type="checkbox" id="sadeceFlag" ${S.flag ? 'checked' : ''}> Yalnızca flag'li</label>
      <span class="ozet">${rows.length} şirket · ${top('kritik')} kritik, ${top('uyari')} uyarı flag</span>
    </div>
    <div class="wrap"><table class="veri" id="t"><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`;
}

// ------------------------------------------------------------------ Onaylar
function kararOzet(d) {
  if (d.tur === 'kira') {
    const o = d.oneri || {};
    if (o.tip === 'tamami') return 'Hasılatın tamamı kira (kalıcı kural)';
    if (o.tip === 'sifir') return 'Kira yok (kalıcı kural)';
    return `Kira ${o.tutar == null ? 'tutarı girilmedi' : mn1(o.tutar)}${o.oncekiTutar != null ? ` · önceki yıl aynı dönem ${mn1(o.oncekiTutar)}` : ''}`;
  }
  if (d.tur === 'kontrol') {
    if (d.durum === 'onaylandi') return d.secim === 'mevcut' ? `Mevcut değer kabul edildi (${mn1(d.oneri?.mevcut)})` : `Düzeltildi: ${mn1(d.uygulanan)}`;
    return `Mevcut ${mn1(d.oneri?.mevcut)} · öneri ${mn1(d.oneri?.deger)}`;
  }
  if (d.tur === 'tufe') return `Seviye ${d.oneri?.deger?.toFixed(4) ?? '—'}${d.oneri?.n ? ` (${d.oneri.n} şirket)` : ''}`;
  return '';
}
const KONU = d => d.tur === 'tufe' ? `TÜFE seviyesi · ${d.donem}` : `${d.k} · ${d.konu} · ${d.donem}`;
function kaynakLinkleri(d) {
  const k = d.kaynak || {};
  return [k.rapor && `<a href="${k.rapor}" target="_blank" rel="noopener">KAP bildirimi</a>`, k.pdf && `<a href="${k.pdf}" target="_blank" rel="noopener">dipnotlu PDF${k.pdfAd ? ` (${esc(k.pdfAd)})` : ''}</a>`,
    k.faaliyet && `<a href="${k.faaliyet}" target="_blank" rel="noopener">faaliyet raporu</a>`].filter(Boolean).join(' · ');
}
function kritikMi(d) { return d.tur === 'kontrol' || (d.tur === 'kira' && d.oneri?.tip === 'tutar' && d.oneri.tutar == null); }

function kartKira(d) {
  const r = ROW(d.k), o = d.oneri || {};
  const N = r?.raporlar?.find(x => x.idx === d.raporIdx) || r?.raporlar?.[r.raporlar.length - 1];
  const has = N?.hasilat;
  const tip = o.tip || 'tutar';
  return `<div class="kv">
      <div><span>Dönem hasılatı (kümülatif, ${esc(d.donem)})</span><b>${mn1(has)}</b></div>
      <div><span>Öneri</span><b>${kararOzet(d)}</b></div>
      ${tip === 'tutar' && o.tutar != null && has ? `<div><span>Kira / hasılat</span><b>${yz(o.tutar / has)}</b></div>` : ''}
      <div><span>Kalıcılık</span><b>${d.kalicilik === 'kalici' ? 'Kalıcı (sonraki raporlarda otomatik)' : 'Bu dönem'}</b></div>
    </div>
    ${o.not ? `<div class="mut">Not: ${esc(o.not)}</div>` : ''}${o.oncekiNot ? `<div class="mut">Önceki yıl: ${esc(o.oncekiNot)}</div>` : ''}
    <form data-id="${esc(d.id)}" data-tur="kira" data-tip0="${tip}">
      <div class="secenek">
        <label><input type="radio" name="tip" value="tutar" ${tip === 'tutar' ? 'checked' : ''}> Tutar (bu dönem)</label>
        <label><input type="radio" name="tip" value="tamami" ${tip === 'tamami' ? 'checked' : ''}> Hasılatın tamamı kira (kalıcı)</label>
        <label><input type="radio" name="tip" value="sifir" ${tip === 'sifir' ? 'checked' : ''}> Kira yok (kalıcı)</label>
      </div>
      <div class="satir" data-tutar ${tip === 'tutar' ? '' : 'hidden'}>
        <label>Dönem kira geliri (TL, kümülatif)<input type="text" name="tutar" value="${tlTam(o.tutar)}" inputmode="decimal"></label>
        <label>Önceki yıl aynı dönem kira (TL, karşılaştırmalı sütun)<input type="text" name="oncekiTutar" value="${tlTam(o.oncekiTutar)}" inputmode="decimal"></label>
      </div>
      <textarea name="not" placeholder="Not (isteğe bağlı): kaynak satırı, gerekçe"></textarea>
      <div class="eylem">${d.durum === 'bekliyor' ? '<button class="btn ana" data-e="onayla">Onayla</button>' : '<button class="btn ana" data-e="onayla">Kaydet</button><button class="btn" data-e="geri_al">Onayı geri al</button>'}
        <button class="btn" data-e="not">Yalnızca not ekle</button><span class="hata"></span></div>
    </form>`;
}
function kartKontrol(d) {
  const o = d.oneri || {};
  const mm = (d.alan || '').match(/^(kira|hasilat|favok)(12|6|3)$/);
  const r = ROW(d.k);
  const simdi = mm && r?.akim?.[mm[2]]?.[mm[1]];
  const sorunVar = r?.flags?.some(f => f.alan === d.alan && f.tur === 'oran');
  return `<div class="kv">
      <div><span>Mevcut değer</span><b>${mn1(o.mevcut)}</b></div>
      <div><span>Öneri</span><b>${mn1(o.deger)}</b></div>
      ${mm ? `<div><span>Aynı pencere hasılatı</span><b>${mn1(r?.akim?.[mm[2]]?.hasilat?.deger)}</b></div>` : ''}
      ${simdi ? `<div><span>Şu anki hesap</span><b>${mn1(simdi.deger)} (${esc(YONTEM[simdi.yontem] || simdi.yontem)})</b></div>` : ''}
    </div>
    ${o.not ? `<div class="mut">${esc(o.not)}</div>` : ''}
    ${d.durum === 'bekliyor' && !sorunVar ? '<div class="mut"><b>Not:</b> Mevcut hesapta bu sorun artık görünmüyor (ör. kira kararı değişti). Kararı kapatabilirsin.</div>' : ''}
    <form data-id="${esc(d.id)}" data-tur="kontrol">
      <div class="secenek">
        <label><input type="radio" name="secim" value="mevcut" ${!d.secim || d.secim === 'mevcut' ? 'checked' : ''}> Mevcut değeri kabul et</label>
        ${o.deger != null ? `<label><input type="radio" name="secim" value="oneri" ${d.secim === 'oneri' ? 'checked' : ''}> Öneriyi uygula (${mn1(o.deger)})</label>` : ''}
        <label><input type="radio" name="secim" value="deger" ${d.secim === 'deger' ? 'checked' : ''}> Değer gir</label>
      </div>
      <div class="satir" data-deger ${d.secim === 'deger' ? '' : 'hidden'}><label>Son ${mm ? mm[2] : ''} ay ${mm ? (mm[1] === 'kira' ? 'kira' : mm[1]) : ''} (TL)<input type="text" name="deger" value="${tlTam(d.uygulanan ?? o.deger)}" inputmode="decimal"></label></div>
      <textarea name="not" placeholder="Not: raporlarda ne gördün?"></textarea>
      <div class="eylem">${d.durum === 'bekliyor' ? '<button class="btn ana" data-e="onayla">Onayla</button><button class="btn tehlike" data-e="reddet">Kararı kapat (gerek yok)</button>' : '<button class="btn" data-e="geri_al">Onayı geri al</button>'}
        <button class="btn" data-e="not">Yalnızca not ekle</button><span class="hata"></span></div>
    </form>`;
}
function kartTufe(d) {
  const o = d.oneri || {};
  return `<div class="kv"><div><span>Önerilen seviye</span><b>${o.deger?.toFixed(6) ?? '—'}</b></div><div><span>Şirket sayısı</span><b>${o.n ?? '—'}</b></div></div>
    <div class="mut">${esc(o.not || '')}</div>
    <form data-id="${esc(d.id)}" data-tur="tufe">
      <div class="satir"><label>Seviye (boş bırakırsan öneri onaylanır)<input type="text" name="deger" placeholder="${o.deger?.toFixed(6) ?? ''}"></label></div>
      <textarea name="not" placeholder="Not (isteğe bağlı)"></textarea>
      <div class="eylem">${d.durum === 'bekliyor' ? '<button class="btn ana" data-e="onayla">Onayla</button>' : '<button class="btn" data-e="geri_al">Onayı geri al</button>'}<span class="hata"></span></div>
    </form>`;
}
function kart(d) {
  const govde = d.tur === 'kira' ? kartKira(d) : d.tur === 'kontrol' ? kartKontrol(d) : kartTufe(d);
  const r = d.k && d.k !== '_TUFE' ? ROW(d.k) : null;
  return `<div class="kart ${d.durum !== 'bekliyor' ? 'tamam' : kritikMi(d) ? 'kritik' : ''}" id="karar-${esc(d.id)}">
    <h3>${esc(KONU(d))} ${d.kalicilik === 'kalici' ? '<span class="chip kalici">kalıcı</span>' : '<span class="chip">bu dönem</span>'}
      ${d.durum === 'onaylandi' ? `<span class="rozet o">onaylı · ${esc(d.onaylayan)} · ${esc(d.tarih)}</span>` : d.durum === 'reddedildi' ? '<span class="rozet n">kapatıldı</span>' : '<span class="rozet u">onay bekliyor</span>'}</h3>
    <div class="alt">${r ? esc(r.u) + ' · ' : ''}Oluşturan: ${esc(d.olusturan || '—')}${d.olusma ? `, ${esc(d.olusma)}` : ''}${kaynakLinkleri(d) ? ' · ' + kaynakLinkleri(d) : ''}</div>
    ${d.gerekce ? `<div class="gerekce">${esc(d.gerekce)}</div>` : ''}
    ${govde}
    ${(d.notlar || []).length ? `<div class="gecmis">${d.notlar.map(n => `<div>💬 ${esc(n.kim)} (${esc(n.tarih)}): ${esc(n.metin)}</div>`).join('')}</div>` : ''}
    ${(d.gecmis || []).length ? `<div class="gecmis">Geçmiş: ${d.gecmis.map(g => `${esc(g.degisim || g.tarih || '')} ${esc(g.durum || '')}${g.oneri?.tip ? ' · ' + esc(g.oneri.tip) : ''}${g.oneri?.tutar != null ? ' ' + mn1(g.oneri.tutar) : ''}${g.uygulanan != null ? ' ' + mn1(g.uygulanan) : ''}`).join(' → ')}</div>` : ''}
  </div>`;
}
function vOnay() {
  const B = bekleyenler().sort((a, b) => kritikMi(b) - kritikMi(a) || a.k.localeCompare(b.k));
  const yakin = Object.values(S.durum.hafiza).filter(d => d.durum !== 'bekliyor' && d.tarih && d.onaylayan && !/^(İlk tarama|Hafıza kuralı)/.test(d.onaylayan))
    .sort((a, b) => (b.tarih || '').localeCompare(a.tarih || '')).slice(0, 10);
  return `<div class="bar"><span class="mut">Agent ve veri seti, kendi çözemediği noktaları burada onayına sunar. Onayladığın kalıcı kurallar (ör. "hasılatın tamamı kira") sonraki raporlarda otomatik uygulanır; dönemlik tutarlar her yeni raporda yeniden sorulur.</span></div>
    <div class="kartlar">${B.length ? B.map(kart).join('') : '<div class="bos">Onay bekleyen karar yok.</div>'}
    ${yakin.length ? `<h3 style="margin:18px 0 0;font-size:13px;color:var(--mut)">Son verilen kararlar</h3>${yakin.map(kart).join('')}` : ''}</div>`;
}

// ------------------------------------------------------------------ Karar hafızası
function vHafiza() {
  const D = Object.values(S.durum.hafiza);
  const f = {
    hepsi: () => true, bekliyor: d => d.durum === 'bekliyor', onaylandi: d => d.durum === 'onaylandi',
    kalici: d => d.kalicilik === 'kalici' && d.durum !== 'reddedildi', agent: d => d.olusturan === 'agent', kapali: d => d.durum === 'reddedildi',
  };
  const ad = { hepsi: 'Tümü', bekliyor: 'Bekleyen', onaylandi: 'Onaylı', kalici: 'Kalıcı kurallar', agent: "Agent'ın açtıkları", kapali: 'Kapatılan' };
  let L = D.filter(f[S.hFiltre]);
  if (S.hAra) L = L.filter(d => (d.k + ' ' + d.konu + ' ' + d.donem).toLocaleLowerCase('tr').includes(S.hAra));
  L.sort((a, b) => a.k.localeCompare(b.k) || (b.donem || '').localeCompare(a.donem || ''));
  return `<div class="bar"><div class="seg" id="hfiltre">${Object.keys(f).map(k => `<button data-f="${k}" class="${S.hFiltre === k ? 'on' : ''}">${ad[k]} (${D.filter(f[k]).length})</button>`).join('')}</div>
    <input type="search" id="hara" placeholder="Şirket ya da konu ara" value="${esc(S.hAra)}"></div>
    <div class="wrap"><table class="liste"><thead><tr><th>Kod</th><th>Konu</th><th>Dönem</th><th>Karar</th><th>Kalıcılık</th><th>Durum</th><th>Oluşturan</th></tr></thead><tbody>
    ${L.map(d => `<tr class="sat ${S.hAcik === d.id ? 'ac' : ''}" data-h="${esc(d.id)}"><td><b>${esc(d.k === '_TUFE' ? 'TÜFE' : d.k)}</b></td><td>${esc(d.konu)}</td><td>${esc(d.donem)}</td><td>${kararOzet(d)}</td>
      <td>${d.kalicilik === 'kalici' ? '<span class="chip kalici">kalıcı</span>' : '<span class="chip">bu dönem</span>'}</td>
      <td>${d.durum === 'onaylandi' ? `<span class="rozet o">onaylı</span> <span class="mut">${esc(d.onaylayan)} · ${esc(d.tarih)}</span>` : d.durum === 'reddedildi' ? '<span class="rozet n">kapatıldı</span>' : '<span class="rozet u">bekliyor</span>'}</td>
      <td class="mut">${esc(d.olusturan || '')}</td></tr>
      ${S.hAcik === d.id ? `<tr><td colspan="7" style="padding:0">${kart(d)}</td></tr>` : ''}`).join('') || '<tr><td colspan="7" class="mut">Kayıt yok</td></tr>'}
    </tbody></table></div>`;
}

// ------------------------------------------------------------------ Agent
const TUR = { calisma: 'Çalışma', hafiza: 'Hafızadan', oneri: 'Öneri', karar: 'Karar', uyari: 'Uyarı', hata: 'Hata', bilgi: 'Bilgi', piyasa: 'Piyasa' };
function vAgent() {
  const a = S.durum.agent || {}, o = a.ozet || {};
  const G = (S.durum.gunluk || []).filter(g => S.gFiltre === 'hepsi' || g.tur === S.gFiltre);
  const guncel = Object.keys(S.durum.guncel || {});
  return `<div class="bar"><span class="mut">Agent hafta içi her sabah 09:12'de KAP'ı tarar. Yeni GYO finansal raporunu bulunca XBRL'den bilanço, hasılat ve FAVÖK'ü çeker, 12/6/3 ay köprülerini kurar, karar hafızasındaki kalıcı kuralları uygular; çözemediğini (dönem kirası, kira &gt; hasılat, yeni dönem TÜFE seviyesi) Onaylar sekmesine bırakır. Günde bir kez İş Yatırım'dan piyasa değeri ve temettüyü tazeler.</span></div>
    <div class="agent-kutu">
      <div><span class="n">${a.sonCalisma ? new Date(a.sonCalisma).toLocaleString('tr-TR') : '—'}</span><span class="l">Son çalışma</span></div>
      <div><span class="n">${esc(a.sonKontrol || '—')}</span><span class="l">KAP'ta taranan son gün</span></div>
      <div><span class="n">${o.yeniRapor ?? '—'}</span><span class="l">Son çalışmada yeni rapor</span></div>
      <div><span class="n">${bekleyenler().length}</span><span class="l">Onay bekleyen karar</span></div>
      <div><span class="n">${guncel.length}</span><span class="l">Agent'ın güncellediği şirket</span></div>
      <div style="margin-left:auto"><button class="btn ana" id="calistir" ${S.cevrimdisi || S.calisiyor ? 'disabled' : ''}>${S.calisiyor ? 'Çalışıyor…' : "Agent'ı çalıştır"}</button> <span class="mut" id="ilerleme"></span></div>
      ${a.sonHata ? `<p style="color:var(--krit-ink)">Son hata: ${esc(a.sonHata)}</p>` : ''}
      ${guncel.length ? `<p>Yeni rapor katmanı: ${guncel.map(k => `<b>${k}</b> ${esc(S.durum.guncel[k].islenme || '')}`).join(' · ')}. Veri seti (python) yeniden üretilince bu katman kendiliğinden devreden çıkar.</p>` : ''}
    </div>
    <div class="bar"><div class="seg" id="gfiltre">${['hepsi', ...Object.keys(TUR)].map(k => `<button data-f="${k}" class="${S.gFiltre === k ? 'on' : ''}">${k === 'hepsi' ? 'Tümü' : TUR[k]}</button>`).join('')}</div></div>
    <div class="wrap"><table class="liste"><thead><tr><th style="width:150px">Zaman</th><th style="width:90px">Tür</th><th style="width:70px">Kod</th><th>Ne oldu</th></tr></thead><tbody>
      ${G.map(g => `<tr><td class="mut">${new Date(g.zaman).toLocaleString('tr-TR')}</td><td>${TUR[g.tur] || esc(g.tur)}</td><td><b>${esc(g.k || '')}</b></td><td>${esc(g.ozet)}${g.url ? ` · <a href="${g.url}" target="_blank" rel="noopener">KAP</a>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">Günlük boş. Agent henüz çalışmadı.</td></tr>'}
    </tbody></table></div>`;
}
async function agentCalistir() {
  S.calisiyor = true; ciz();
  let r, n = 0;
  try {
    do {
      r = await fetch('api/agent-adim', { method: 'POST' }).then(x => x.json());
      n++;
      const el = $('ilerleme'); if (el) el.textContent = r.kalan ? `kuyrukta ${r.kalan} iş kaldı (adım ${n})` : '';
    } while (!r.bitti && n < 60);
  } catch (e) { alert('Agent çalıştırılamadı: ' + e.message); }
  S.calisiyor = false;
  await yukle();
}

// ------------------------------------------------------------------ karar gönderme
function adSor() {
  let ad = kullanici();
  if (!ad) {
    ad = (prompt('Onaylarda görünecek adın:') || '').trim();
    if (ad) localStorage.setItem('osg15-kullanici', ad);
  }
  return ad;
}
async function gonder(form, eylem) {
  const hata = form.querySelector('.hata');
  hata.textContent = '';
  if (S.cevrimdisi) { hata.textContent = 'Sunucuya ulaşılamıyor'; return; }
  const ad = adSor(); if (!ad) { hata.textContent = 'Ad gerekli'; return; }
  const fd = new FormData(form);
  const govde = { id: form.dataset.id, eylem, kullanici: ad, not: fd.get('not') || undefined };
  if (eylem === 'onayla') {
    if (form.dataset.tur === 'kira') {
      const tip = fd.get('tip');
      if (tip !== form.dataset.tip0) { govde.eylem = 'degistir'; govde.tip = tip; }
      if (tip === 'tutar') {
        govde.tutar = sayi(fd.get('tutar')); govde.oncekiTutar = sayi(fd.get('oncekiTutar'));
        if (govde.tutar == null || isNaN(govde.tutar)) { hata.textContent = 'Dönem kira tutarını gir'; return; }
        if (govde.eylem === 'degistir') { govde.tip = 'tutar'; }
      }
    } else if (form.dataset.tur === 'kontrol') {
      govde.secim = fd.get('secim');
      if (govde.secim === 'deger') { govde.deger = sayi(fd.get('deger')); if (govde.deger == null || isNaN(govde.deger)) { hata.textContent = 'Değer gir'; return; } }
    } else if (form.dataset.tur === 'tufe') {
      const v = String(fd.get('deger') || '').trim().replace(',', '.');
      if (v) govde.deger = Number(v);
    }
  }
  if (eylem === 'not' && !govde.not) { hata.textContent = 'Not boş'; return; }
  form.querySelectorAll('button').forEach(b => (b.disabled = true));
  const r = await fetch('api/hafiza', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde) }).then(x => x.json()).catch(e => ({ hata: e.message }));
  if (r.hata) { hata.textContent = r.hata; form.querySelectorAll('button').forEach(b => (b.disabled = false)); return; }
  S.durum.hafiza[r.karar.id] = r.karar;
  await yukle();
}

// ------------------------------------------------------------------ Excel (güncel hâli)
function excel() {
  const XLSX = window.XLSX;
  const wb = XLSX.utils.book_new();
  const H = ['Kod', 'Şirket', 'Dönem sonu', 'Rapor (ay)', 'Fiyat tarihi', 'Piyasa değeri (TL)', 'Defter değeri - ana ortaklık özkaynak (TL)', 'Toplam özkaynak (TL)',
    'Toplam varlıklar (TL)', 'Dönen varlıklar (TL)', 'Toplam yükümlülükler (TL)', 'KV yükümlülükler (TL)', 'Net borç (TL)',
    'Hasılat 12 ay', 'Hasılat 6 ay', 'Hasılat 3 ay', 'Kira 12 ay', 'Kira 6 ay', 'Kira 3 ay', 'FAVÖK 12 ay', 'FAVÖK 6 ay', 'FAVÖK 3 ay',
    'Temettü takvim yılı', 'Temettü son 12 ay',
    'PD/DD', 'Cari oran', 'Yükümlülük/Varlık', 'Temettü verimi (takvim yılı)', 'Temettü verimi (son 12 ay)', 'Firma değeri (TL)', 'FD/FAVÖK 12 ay',
    'Kira/Hasılat 12 ay', 'Kira/Hasılat 6 ay', 'Kira/Hasılat 3 ay', 'Kira/Varlık 12 ay', 'Kira/Varlık 6 ay (yıllık)', 'Kira/Varlık 3 ay (yıllık)',
    'Kritik flag', 'Uyarı flag', 'Bekleyen kira kararı', 'Yeni rapor (agent)', 'Flag özeti', 'KAP'];
  const c = n => XLSX.utils.encode_col(n);
  const col = Object.fromEntries(H.map((h, i) => [h, c(i)]));
  const aoa = [H];
  const rows = [...S.rows].sort((a, b) => a.k.localeCompare(b.k));
  rows.forEach((r, i) => {
    const n = i + 2, A = (w, m) => r.akim?.[w]?.[m]?.deger ?? null;
    const F = (f, v) => ({ t: 'n', f, v: v == null || !isFinite(v) ? 0 : v });
    const C = h => `${col[h]}${n}`;
    const g = (a, b) => (a == null || !b ? null : a / b);
    aoa.push([r.k, r.u, r.donemSonu, r.ay, r.fiyatTarihi, r.pd, r.dd, r.ozkaynak, r.ta, r.ca, r.tl, r.cl, r.nd,
      A(12, 'hasilat'), A(6, 'hasilat'), A(3, 'hasilat'), A(12, 'kira'), A(6, 'kira'), A(3, 'kira'), A(12, 'favok'), A(6, 'favok'), A(3, 'favok'),
      r.temettuYil, r.temettuLtm,
      F(`IFERROR(${C('Piyasa değeri (TL)')}/${C('Defter değeri - ana ortaklık özkaynak (TL)')},"")`, g(r.pd, r.dd)),
      F(`IFERROR(${C('Dönen varlıklar (TL)')}/${C('KV yükümlülükler (TL)')},"")`, g(r.ca, r.cl)),
      F(`IFERROR(${C('Toplam yükümlülükler (TL)')}/${C('Toplam varlıklar (TL)')},"")`, g(r.tl, r.ta)),
      F(`IFERROR(${C('Temettü takvim yılı')}/${C('Piyasa değeri (TL)')},"")`, g(r.temettuYil, r.pd)),
      F(`IFERROR(${C('Temettü son 12 ay')}/${C('Piyasa değeri (TL)')},"")`, g(r.temettuLtm, r.pd)),
      F(`${C('Piyasa değeri (TL)')}+${C('Net borç (TL)')}`, r.pd + r.nd),
      F(`IFERROR(${C('Firma değeri (TL)')}/${C('FAVÖK 12 ay')},"")`, g(r.pd + r.nd, A(12, 'favok'))),
      ...[12, 6, 3].map(w => F(`IFERROR(${C(`Kira ${w} ay`)}/${C(`Hasılat ${w} ay`)},"")`, g(A(w, 'kira'), A(w, 'hasilat')))),
      F(`IFERROR(${C('Kira 12 ay')}/${C('Toplam varlıklar (TL)')},"")`, g(A(12, 'kira'), r.ta)),
      F(`IFERROR(${C('Kira 6 ay')}*2/${C('Toplam varlıklar (TL)')},"")`, g(A(6, 'kira') * 2, r.ta)),
      F(`IFERROR(${C('Kira 3 ay')}*4/${C('Toplam varlıklar (TL)')},"")`, g(A(3, 'kira') * 4, r.ta)),
      nf(r, 'kritik') || null, nf(r, 'uyari') || null, r.kiraKarar?.durum === 'bekliyor' ? 'EVET' : '', r.yeniRapor ? 'EVET' : '',
      r.flags.filter(f => f.seviye !== 'bilgi').map(f => f.metin).join(' | ').slice(0, 1000), r.rapor]);
  });
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const fmt = (h, z) => { for (let i = 2; i <= rows.length + 1; i++) { const cell = ws[`${col[h]}${i}`]; if (cell) cell.z = z; } };
  H.forEach(h => { if (/\(TL\)|ay$|Temettü takvim|Temettü son/.test(h) && !/\//.test(h)) fmt(h, '#,##0;(#,##0);-'); });
  ['Yükümlülük/Varlık', 'Kira/Hasılat 12 ay', 'Kira/Hasılat 6 ay', 'Kira/Hasılat 3 ay'].forEach(h => fmt(h, '0.0%'));
  ['Temettü verimi (takvim yılı)', 'Temettü verimi (son 12 ay)', 'Kira/Varlık 12 ay', 'Kira/Varlık 6 ay (yıllık)', 'Kira/Varlık 3 ay (yıllık)'].forEach(h => fmt(h, '0.00%'));
  ['PD/DD', 'Cari oran', 'FD/FAVÖK 12 ay'].forEach(h => fmt(h, '0.00"x"'));
  ws['!cols'] = H.map((h, i) => ({ wch: i === 1 ? 26 : h === 'Flag özeti' ? 80 : 14 }));
  ws['!autofilter'] = { ref: `A1:${c(H.length - 1)}${rows.length + 1}` };
  XLSX.utils.book_append_sheet(wb, ws, 'Veri');

  const kp = [['Kod', 'Kalem', 'Pencere (ay)', 'Yöntem', 'Son rapor (kümülatif)', 'Çıkarılan/eklenen rapor', 'TÜFE katsayısı', 'Önceki yıl aynı dönem', 'Sonuç (TL)']];
  for (const r of rows) for (const w of PENCERELER) for (const [m, ad] of KALEMLER) {
    const a = r.akim[w][m];
    const i = kp.length + 1;
    let son = { t: 'n', v: a.deger ?? 0 };
    if (a.yontem === 'kopru') son = { t: 'n', v: a.deger, f: w === 12 ? `E${i}+F${i}*G${i}-H${i}` : `E${i}-F${i}*G${i}` };
    kp.push([r.k, ad, w, YONTEM[a.yontem] || a.yontem, a.cari ?? null, a.yontem === 'kopru' ? a.cikan : null, a.yontem === 'kopru' ? a.kf : null, a.yontem === 'kopru' && w === 12 ? a.onceki : null, son]);
  }
  const wk = XLSX.utils.aoa_to_sheet(kp);
  wk['!cols'] = [8, 12, 8, 20, 18, 18, 10, 18, 18].map(wch => ({ wch }));
  XLSX.utils.book_append_sheet(wb, wk, 'Köprü');

  const fl = [['Kod', 'Şirket', 'Seviye', 'Tür', 'Alan', 'Açıklama']];
  for (const r of rows) for (const f of r.flags) fl.push([r.k, r.u, f.seviye, f.tur, f.alan, f.metin]);
  const wf = XLSX.utils.aoa_to_sheet(fl); wf['!cols'] = [8, 24, 9, 10, 10, 120].map(wch => ({ wch }));
  XLSX.utils.book_append_sheet(wb, wf, 'Flagler');

  const kr = [['Kod', 'Konu', 'Dönem', 'Karar', 'Kalıcılık', 'Durum', 'Onaylayan', 'Tarih', 'Oluşturan', 'Notlar']];
  for (const d of Object.values(S.durum.hafiza).sort((a, b) => a.k.localeCompare(b.k)))
    kr.push([d.k, d.konu, d.donem, kararOzet(d).replace(/<[^>]+>/g, ''), d.kalicilik === 'kalici' ? 'kalıcı' : 'bu dönem', d.durum, d.onaylayan || '', d.tarih || '', d.olusturan || '', (d.notlar || []).map(n => `${n.kim}: ${n.metin}`).join(' | ')]);
  const wkr = XLSX.utils.aoa_to_sheet(kr); wkr['!cols'] = [8, 24, 8, 50, 10, 11, 18, 11, 18, 60].map(wch => ({ wch }));
  XLSX.utils.book_append_sheet(wb, wkr, 'Karar hafızası');

  const ac = [['OSG15 basit veri seti — sitedeki güncel hâl (agent katmanı ve karar hafızası uygulanmış)'], [''],
    ['Kaynak: KAP finansal raporlar (XBRL + dipnot + faaliyet raporu), İş Yatırım (PD, temettü). Tutarlar TL, raporun dönem sonu alım gücünde (TMS 29).'],
    ['12 ay = son rapor + yıllık × TÜFE − önceki yıl aynı dönem. 6/3 ay = son rapor − aynı yılın ara raporu × TÜFE. Köprü sayfasında sonuç sütunu formüldür.'],
    ['Kira: karar hafızasındaki onaylı tespit (kalıcı kural ya da dönem tutarı). Onay bekleyen tespitler "Bekleyen kira kararı" sütununda işaretli.'],
    ['Veri sayfasındaki oranlar formüldür. Temettü takvim yılı = bu yıl ödenen + kararlaşmış taksitler.'],
    [`Oluşturma: ${new Date().toLocaleString('tr-TR')} · veri seti ${S.veri.olusturma}`]];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ac), 'Açıklama');
  XLSX.writeFile(wb, `OSG15_GYO_Veri_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// ------------------------------------------------------------------ olaylar
$('sekme').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.sekme = b.dataset.s; ciz(); };
$('excel').onclick = excel;
$('kim').onclick = () => { const ad = (prompt('Onaylarda görünecek adın:', kullanici()) || '').trim(); if (ad) { localStorage.setItem('osg15-kullanici', ad); yenidenHesapla(); } };
$('main').addEventListener('click', e => {
  const git = e.target.closest('[data-git]');
  if (git) { const id = git.dataset.git; S.sekme = S.durum.hafiza[id]?.durum === 'bekliyor' ? 'onay' : 'hafiza'; S.hAcik = id; S.hFiltre = 'hepsi'; ciz(); document.getElementById('karar-' + id)?.scrollIntoView({ block: 'center' }); return; }
  if (e.target.closest('a, input, textarea, label')) return;
  const btnE = e.target.closest('button[data-e]');
  if (btnE) { e.preventDefault(); gonder(btnE.closest('form'), btnE.dataset.e); return; }
  const pw = e.target.closest('#pencere button'); if (pw) { S.w = pw.dataset.w; return ciz(); }
  const hf = e.target.closest('#hfiltre button'); if (hf) { S.hFiltre = hf.dataset.f; return ciz(); }
  const gf = e.target.closest('#gfiltre button'); if (gf) { S.gFiltre = gf.dataset.f; return ciz(); }
  if (e.target.closest('#calistir')) return agentCalistir();
  const th = e.target.closest('table.veri th'); if (th) { S.yon = S.sira === th.dataset.s ? -S.yon : 1; S.sira = th.dataset.s; return ciz(); }
  const tr = e.target.closest('tr.sat[data-k]'); if (tr) { S.acik = S.acik === tr.dataset.k ? null : tr.dataset.k; return ciz(); }
  const hr = e.target.closest('tr.sat[data-h]'); if (hr && !e.target.closest('.kart')) { S.hAcik = S.hAcik === hr.dataset.h ? null : hr.dataset.h; return ciz(); }
});
$('main').addEventListener('change', e => {
  const f = e.target.closest('form');
  if (f && e.target.name === 'tip') f.querySelector('[data-tutar]').hidden = e.target.value !== 'tutar';
  if (f && e.target.name === 'secim') f.querySelector('[data-deger]').hidden = e.target.value !== 'deger';
  if (e.target.id === 'sadeceFlag') { S.flag = e.target.checked; ciz(); }
});
$('main').addEventListener('input', e => {
  if (e.target.id === 'ara') { S.ara = e.target.value.trim().toLocaleLowerCase('tr'); const p = e.target.selectionStart; ciz(); const a = $('ara'); a.focus(); a.setSelectionRange(p, p); }
  if (e.target.id === 'hara') { S.hAra = e.target.value.trim().toLocaleLowerCase('tr'); const p = e.target.selectionStart; ciz(); const a = $('hara'); a.focus(); a.setSelectionRange(p, p); }
});
$('main').addEventListener('submit', e => e.preventDefault());
yukle();
