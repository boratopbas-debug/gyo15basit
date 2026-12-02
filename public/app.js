// OSG15 basit — site: Veri, Onaylar, Karar hafızası, Agent sekmeleri ve güncel Excel.
import { hesapla } from './lib/motor.mjs';

const S = { veri: null, durum: { hafiza: {}, gunluk: [], guncel: {}, piyasa: {}, agent: {} }, rows: [], cevrimdisi: false,
  sekme: 'veri', ara: '', flag: false, sira: 'k', yon: 1, acik: null, hFiltre: 'bekliyor', hAra: '', hAcik: null, gFiltre: 'hepsi', calisiyor: false };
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
const TESPIT_SINIF = t => !t ? 'krit' : ['Yorum', 'Eşleme', 'Karar (onay bekliyor)'].includes(t) ? 'uy' : '';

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
  return [
    ['k', 'Kod', '', r => `<b>${r.k}</b>${r.yeniRapor ? ' <span class="rozet n" title="Agent yeni raporu işledi">yeni</span>' : ''}`, r => r.k, 'l', ['genel']],
    ['u', 'Şirket', '', r => esc(r.u), r => r.u, 'l'],
    ['donem', 'Son rapor', '', r => esc(r.donem || ''), r => r.donemSonu],
    ['pd', 'Piyasa değeri', 'mn TL', r => mn(r.pd), r => r.pd, '', ['pd']],
    ['dd', 'Defter değeri', 'mn TL', r => mn(r.dd), r => r.dd, '', ['dd']],
    ['ta', 'Varlıklar', 'mn TL', r => mn(r.ta), r => r.ta, '', ['ta']],
    ['tl', 'Yükümlülükler', 'mn TL', r => mn(r.tl), r => r.tl, '', ['tl']],
    ['has', 'Hasılat', 'son rapor, mn TL', r => mn(r.hasilat), r => r.hasilat, '', ['hasilat']],
    ['fav', 'FAVÖK', 'son rapor, mn TL', r => mn(r.favok), r => r.favok],
    ['kira', 'Kira geliri', 'kira raporu, mn TL', r => mn(r.kira), r => r.kira, '', ['kira']],
    ['kd', 'Kira raporu', '', r => r.kiraDonem ? `${esc(r.kiraDonem)}${r.kiraDonem !== r.donem ? ' <span class="rozet u" title="Son raporda kira bulunamadı">↩</span>' : ''}` : MUT, r => r.kiraDonem],
    ['kt', 'Tespit', '', r => `<span class="chip">${esc(r.kiraTespit || 'yok')}</span>`, r => r.kiraTespit],
    ['kg', 'Kira / Hasılat', 'kira raporundan', r => yz(r.kiraOran), r => r.kiraOran, '', ['kira']],
    ['pddd', 'PD / DD', '', r => kat(bol(r.pd, r.dd)), r => bol(r.pd, r.dd)],
    ['fdf', 'FD / FAVÖK', '2025 yıllık', r => kat(bol(r.pd + r.nd, r.yillik?.favok)), r => bol(r.pd + r.nd, r.yillik?.favok)],
    ['dy', 'Temettü verimi', 'takvim yılı', r => yz(bol(r.temettuYil, r.pd), 2), r => bol(r.temettuYil, r.pd), '', ['temettu']],
    ['cr', 'Cari oran', '', r => kat(bol(r.ca, r.cl)), r => bol(r.ca, r.cl), '', ['ca', 'cl']],
    ['lev', 'Yük. / Varlık', '', r => yz(bol(r.tl, r.ta)), r => bol(r.tl, r.ta)],
    ['fl', 'Flag', '', r => [nf(r, 'kritik') ? `<span class="rozet k">${nf(r, 'kritik')}</span>` : '', nf(r, 'uyari') ? `<span class="rozet u">${nf(r, 'uyari')}</span>` : ''].join(' '), r => -(nf(r, 'kritik') * 100 + nf(r, 'uyari'))],
  ];
}
function hucreSinif(r, alanlar) {
  if (!alanlar) return '';
  const f = r.flags.filter(x => x.seviye !== 'bilgi' && alanlar.includes(x.alan));
  return f.some(x => x.seviye === 'kritik') ? 'krit' : f.length ? 'uy' : '';
}
function detay(r) {
  const satirlar = (r.kiraRaporlar || []).map((x, i) => `<tr${i === r.kiraSecim ? ' style="background:#e2efda"' : ''}>
      <td><b>${esc(x.donem)}</b>${i === r.kiraSecim ? ' <span class="rozet o">seçilen</span>' : ''}</td><td>${mn(x.hasilat)}</td><td>${mn(x.kira)}</td><td>${yz(x.oran)}</td>
      <td class="${TESPIT_SINIF(x.tespit)}">${esc(x.tespit || 'bulunamadı')}</td><td style="white-space:normal;text-align:left">${esc((x.kaynak || '').slice(0, 300))}</td>
      <td><a href="${x.url}" target="_blank" rel="noopener">KAP</a>${x.faaliyet ? ` · <a href="${x.faaliyet}" target="_blank" rel="noopener">FR</a>` : ''}</td></tr>`).join('');
  const kk = r.kiraKarar;
  const karar = kk ? `<div class="fl ${kk.durum === 'bekliyor' ? 'uyari' : 'bilgi'}"><b>Kira kararı (${esc(kk.donem)})</b> · ${kararOzet(kk)} · ${kk.durum === 'onaylandi' ? `onaylı (${esc(kk.onaylayan)}, ${esc(kk.tarih)})` : '<b>onay bekliyor</b>'} · <a class="lnk" data-git="${esc(kk.id)}">karara git</a></div>` : '';
  const fl = r.flags.map(f => `<div class="fl ${f.seviye}"><b>${f.seviye}</b> · ${esc(f.metin)}${f.karar ? ` · <a class="lnk" data-git="${esc(f.karar)}">onaya git</a>` : ''}</div>`).join('') || '<span class="mut">Flag yok</span>';
  return `<b>Kira zinciri</b> <span class="mut">(son rapor → ara raporlar → 2025 yıllık; kiranın bulunduğu ilk rapor seçilir, tutarlar kümülatif mn TL)</span>
    <table class="liste" style="margin:6px 0 10px"><thead><tr><th>Rapor</th><th>Hasılat</th><th>Kira</th><th>Kira/Hasılat</th><th>Tespit</th><th>Kaynak</th><th></th></tr></thead><tbody>${satirlar}</tbody></table>
    ${karar}<div>${fl}</div>
    <div style="margin-top:8px" class="mut">Fiyat ${r.fiyatTarihi} · 2025 yıllık hasılat ${mn(r.yillik?.hasilat)} mn, FAVÖK ${mn(r.yillik?.favok)} mn</div>`;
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
  const geri = S.rows.filter(r => r.kiraDonem && r.kiraDonem !== r.donem).length;
  return `<div class="bar">
      <input type="search" id="ara" placeholder="Kod ya da şirket ara" value="${esc(S.ara)}">
      <label class="chk"><input type="checkbox" id="sadeceFlag" ${S.flag ? 'checked' : ''}> Yalnızca flag'li</label>
      <span class="ozet">${rows.length} şirket · kira ${geri} şirkette son rapordan değil · ${top('kritik')} kritik, ${top('uyari')} uyarı flag</span>
    </div>
    <div class="wrap"><table class="veri" id="t"><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`;
}

// ------------------------------------------------------------------ Onaylar
function kararOzet(d) {
  const o = d.oneri || {};
  if (o.tip === 'tamami') return 'Hasılatın tamamı kira (kalıcı kural)';
  if (o.tip === 'sifir') return 'Kira yok (kalıcı kural)';
  return `Kira ${o.tutar == null ? 'tutarı girilmedi' : mn1(o.tutar)}`;
}
const KONU = d => `${d.k} · ${d.konu} · ${d.donem}`;
function kaynakLinkleri(d) {
  const k = d.kaynak || {};
  return [k.rapor && `<a href="${k.rapor}" target="_blank" rel="noopener">KAP bildirimi</a>`, k.pdf && `<a href="${k.pdf}" target="_blank" rel="noopener">dipnotlu PDF${k.pdfAd ? ` (${esc(k.pdfAd)})` : ''}</a>`,
    k.faaliyet && `<a href="${k.faaliyet}" target="_blank" rel="noopener">faaliyet raporu</a>`].filter(Boolean).join(' · ');
}
const kritikMi = d => d.oneri?.tip === 'tutar' && d.oneri.tutar == null && !d.olusturan?.startsWith('agent');

function kartKira(d) {
  const r = ROW(d.k), o = d.oneri || {};
  const N = r?.kiraRaporlar?.find(x => x.idx === d.raporIdx);
  const sec = r?.kiraRaporlar?.[r.kiraSecim];
  const has = N?.hasilat;
  const tip = o.tip || 'tutar';
  return `<div class="kv">
      <div><span>${esc(d.donem)} hasılatı (kümülatif)</span><b>${mn1(has)}</b></div>
      <div><span>Karar / öneri</span><b>${kararOzet(d)}</b></div>
      ${tip === 'tutar' && o.tutar != null && has ? `<div><span>Kira / hasılat</span><b>${yz(o.tutar / has)}</b></div>` : ''}
      <div><span>Şu an kullanılan</span><b>${sec ? `${esc(sec.donem)} · ${yz(sec.oran)} (${esc(sec.tespit)})` : 'yok'}</b></div>
    </div>
    ${o.not ? `<div class="mut">${esc(o.not)}</div>` : ''}
    <form data-id="${esc(d.id)}" data-tur="kira" data-tip0="${tip}">
      <div class="secenek">
        <label><input type="radio" name="tip" value="tutar" ${tip === 'tutar' ? 'checked' : ''}> Tutar (bu rapor)</label>
        <label><input type="radio" name="tip" value="tamami" ${tip === 'tamami' ? 'checked' : ''}> Hasılatın tamamı kira (kalıcı)</label>
        <label><input type="radio" name="tip" value="sifir" ${tip === 'sifir' ? 'checked' : ''}> Kira yok (kalıcı)</label>
      </div>
      <div class="satir" data-tutar ${tip === 'tutar' ? '' : 'hidden'}>
        <label>${esc(d.donem)} kira geliri (TL, kümülatif)<input type="text" name="tutar" value="${tlTam(o.tutar)}" inputmode="decimal"></label>
      </div>
      <textarea name="not" placeholder="Not (isteğe bağlı): dipnot satırı, kalemin adı, gerekçe"></textarea>
      <div class="eylem">${d.durum === 'bekliyor' ? '<button class="btn ana" data-e="onayla">Onayla</button>' : '<button class="btn ana" data-e="onayla">Kaydet</button><button class="btn" data-e="geri_al">Onayı geri al</button>'}
        <button class="btn" data-e="not">Yalnızca not ekle</button><span class="hata"></span></div>
    </form>`;
}
function kart(d) {
  const r = ROW(d.k);
  return `<div class="kart ${d.durum !== 'bekliyor' ? 'tamam' : kritikMi(d) ? 'kritik' : ''}" id="karar-${esc(d.id)}">
    <h3>${esc(KONU(d))} ${d.kalicilik === 'kalici' ? '<span class="chip kalici">kalıcı</span>' : '<span class="chip">bu rapor</span>'}
      ${d.durum === 'onaylandi' ? `<span class="rozet o">onaylı · ${esc(d.onaylayan)} · ${esc(d.tarih)}</span>` : d.durum === 'reddedildi' ? '<span class="rozet n">kapatıldı</span>' : '<span class="rozet u">onay bekliyor</span>'}</h3>
    <div class="alt">${r ? esc(r.u) + ' · ' : ''}Oluşturan: ${esc(d.olusturan || '—')}${d.olusma ? `, ${esc(d.olusma)}` : ''}${kaynakLinkleri(d) ? ' · ' + kaynakLinkleri(d) : ''}</div>
    ${d.gerekce ? `<div class="gerekce">${esc(d.gerekce)}</div>` : ''}
    ${kartKira(d)}
    ${(d.notlar || []).length ? `<div class="gecmis">${d.notlar.map(n => `<div>💬 ${esc(n.kim)} (${esc(n.tarih)}): ${esc(n.metin)}</div>`).join('')}</div>` : ''}
    ${(d.gecmis || []).length ? `<div class="gecmis">Geçmiş: ${d.gecmis.map(g => `${esc(g.degisim || g.tarih || '')} ${esc(g.durum || '')}${g.oneri?.tip ? ' · ' + esc(g.oneri.tip) : ''}${g.oneri?.tutar != null ? ' ' + mn1(g.oneri.tutar) : ''}`).join(' → ')}</div>` : ''}
  </div>`;
}
function vOnay() {
  const B = bekleyenler().sort((a, b) => kritikMi(b) - kritikMi(a) || a.k.localeCompare(b.k));
  const yakin = Object.values(S.durum.hafiza).filter(d => d.durum !== 'bekliyor' && d.tarih && d.onaylayan && !/^(İlk tarama|Hafıza kuralı)/.test(d.onaylayan))
    .sort((a, b) => (b.tarih || '').localeCompare(a.tarih || '')).slice(0, 10);
  return `<div class="bar"><span class="mut">Kira tespitinde yorum gerektiren noktalar burada. Onayladığın kalıcı kurallar ("hasılatın tamamı kira" / "kira yok") sonraki raporlarda otomatik uygulanır. Bir rapora tutar girersen zincir o raporu kullanır; girmezsen kiranın bulunduğu önceki rapor kullanılır.</span></div>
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
    ${L.map(d => `<tr class="sat ${S.hAcik === d.id ? 'ac' : ''}" data-h="${esc(d.id)}"><td><b>${esc(d.k)}</b></td><td>${esc(d.konu)}</td><td>${esc(d.donem)}</td><td>${kararOzet(d)}</td>
      <td>${d.kalicilik === 'kalici' ? '<span class="chip kalici">kalıcı</span>' : '<span class="chip">bu rapor</span>'}</td>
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
  return `<div class="bar"><span class="mut">Agent hafta içi her sabah 09:12'de KAP'ı tarar. Yeni GYO finansal raporunu bulunca XBRL'den bilanço, hasılat ve FAVÖK'ü çeker ve raporu kira zincirinin başına ekler. Karar hafızasında onaylı kalıcı kural varsa kirayı kendisi belirler; yoksa (agent PDF okumadığı için) zincir önceki raporun kira/hasılatını kullanır ve Onaylar'a o raporun kira tutarını girme kararı düşer. Günde bir kez İş Yatırım'dan piyasa değeri ve temettüyü tazeler.</span></div>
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
        govde.tutar = sayi(fd.get('tutar'));
        if (govde.tutar == null || isNaN(govde.tutar)) { hata.textContent = 'Dönem kira tutarını gir'; return; }
        if (govde.eylem === 'degistir') { govde.tip = 'tutar'; }
      }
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
  const rows = [...S.rows].sort((a, b) => a.k.localeCompare(b.k));
  // Kira raporları
  const kr = [['Kod', 'Rapor', 'Dönem sonu', 'Hasılat (TL, kümülatif)', 'Kira geliri (TL, kümülatif)', 'Kira / Hasılat', 'Tespit', 'Seçilen', 'Kaynak / açıklama', 'KAP']];
  const ref = {};
  for (const r of rows) (r.kiraRaporlar || []).forEach((x, j) => {
    const n = kr.length + 1;
    ref[`${r.k}|${j}`] = n;
    kr.push([r.k, x.donem, x.donemSonu, x.hasilat, x.kira, x.kira != null && x.hasilat ? { t: 'n', f: `IFERROR(E${n}/D${n},"")`, v: x.oran } : null,
      x.tespit || 'Bulunamadı', j === r.kiraSecim ? 'EVET' : '', x.kaynak || '', x.url]);
  });
  const wk = XLSX.utils.aoa_to_sheet(kr);
  for (let i = 2; i <= kr.length; i++) { for (const c of ['D', 'E']) if (wk[c + i]) wk[c + i].z = '#,##0'; if (wk['F' + i]) wk['F' + i].z = '0.0%'; }
  wk['!cols'] = [8, 8, 11, 18, 18, 10, 20, 8, 100, 40].map(wch => ({ wch }));
  wk['!autofilter'] = { ref: `A1:J${kr.length}` };

  const H = ['Kod', 'Şirket', 'Son rapor', 'Fiyat tarihi', 'Piyasa değeri (TL)', 'Defter değeri - ana ortaklık özkaynak (TL)', 'Toplam varlıklar (TL)',
    'Dönen varlıklar (TL)', 'Toplam yükümlülükler (TL)', 'KV yükümlülükler (TL)', 'Net borç (TL)', 'Hasılat - son rapor (TL)', 'FAVÖK - son rapor (TL)',
    'Hasılat - 2025 yıllık (TL)', 'FAVÖK - 2025 yıllık (TL)', 'Kira raporu', 'Kira geliri (TL)', 'Hasılat - kira raporu (TL)', 'Kira tespiti',
    'Temettü takvim yılı (TL)', 'Temettü son 12 ay (TL)', 'Kira / Hasılat', 'PD/DD', 'Cari oran', 'Yükümlülük/Varlık', 'Temettü verimi (takvim yılı)',
    'Firma değeri (TL)', 'FD/FAVÖK (2025 yıllık)', 'Kritik flag', 'Uyarı flag', 'Bekleyen kira kararı', 'Yeni rapor (agent)', 'Flag özeti', 'KAP'];
  const col = Object.fromEntries(H.map((h, i) => [h, XLSX.utils.encode_col(i)]));
  const aoa = [H];
  rows.forEach((r, i) => {
    const n = i + 2, C = h => `${col[h]}${n}`, g = (a, b) => (a == null || !b ? null : a / b);
    const F = (f, v) => ({ t: 'n', f, v: v == null || !isFinite(v) ? 0 : v });
    const kri = r.kiraSecim != null ? ref[`${r.k}|${r.kiraSecim}`] : null;
    const L = (c, v) => (kri ? { t: typeof v === 'number' ? 'n' : 's', f: `'Kira raporları'!${c}${kri}`, v: v ?? '' } : null);
    aoa.push([r.k, r.u, r.donem, r.fiyatTarihi, r.pd, r.dd, r.ta, r.ca, r.tl, r.cl, r.nd, r.hasilat, r.favok, r.yillik?.hasilat ?? null, r.yillik?.favok ?? null,
      L('B', r.kiraDonem) ?? 'Bulunamadı', L('E', r.kira), L('D', r.kiraHasilat), L('G', r.kiraTespit), r.temettuYil, r.temettuLtm,
      F(`IFERROR(${C('Kira geliri (TL)')}/${C('Hasılat - kira raporu (TL)')},"")`, r.kiraOran),
      F(`IFERROR(${C('Piyasa değeri (TL)')}/${C('Defter değeri - ana ortaklık özkaynak (TL)')},"")`, g(r.pd, r.dd)),
      F(`IFERROR(${C('Dönen varlıklar (TL)')}/${C('KV yükümlülükler (TL)')},"")`, g(r.ca, r.cl)),
      F(`IFERROR(${C('Toplam yükümlülükler (TL)')}/${C('Toplam varlıklar (TL)')},"")`, g(r.tl, r.ta)),
      F(`IFERROR(${C('Temettü takvim yılı (TL)')}/${C('Piyasa değeri (TL)')},"")`, g(r.temettuYil, r.pd)),
      F(`${C('Piyasa değeri (TL)')}+${C('Net borç (TL)')}`, r.pd + r.nd),
      F(`IFERROR(${C('Firma değeri (TL)')}/${C('FAVÖK - 2025 yıllık (TL)')},"")`, g(r.pd + r.nd, r.yillik?.favok)),
      nf(r, 'kritik') || null, nf(r, 'uyari') || null, r.kiraKarar?.durum === 'bekliyor' ? 'EVET' : '', r.yeniRapor ? 'EVET' : '',
      r.flags.filter(f => f.seviye !== 'bilgi').map(f => f.metin).join(' | ').slice(0, 1000), r.rapor]);
  });
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const fmt = (h, z) => { for (let i = 2; i <= rows.length + 1; i++) { const c = ws[`${col[h]}${i}`]; if (c) c.z = z; } };
  H.filter(h => h.endsWith('(TL)')).forEach(h => fmt(h, '#,##0;(#,##0);-'));
  ['Kira / Hasılat', 'Yükümlülük/Varlık'].forEach(h => fmt(h, '0.0%'));
  fmt('Temettü verimi (takvim yılı)', '0.00%');
  ['PD/DD', 'Cari oran', 'FD/FAVÖK (2025 yıllık)'].forEach(h => fmt(h, '0.00"x"'));
  ws['!cols'] = H.map((h, i) => ({ wch: i === 1 ? 26 : h === 'Flag özeti' ? 80 : 14 }));
  ws['!autofilter'] = { ref: `A1:${XLSX.utils.encode_col(H.length - 1)}${rows.length + 1}` };
  XLSX.utils.book_append_sheet(wb, ws, 'Veri');
  XLSX.utils.book_append_sheet(wb, wk, 'Kira raporları');

  const fl = [['Kod', 'Şirket', 'Seviye', 'Tür', 'Alan', 'Açıklama']];
  for (const r of rows) for (const f of r.flags) fl.push([r.k, r.u, f.seviye, f.tur, f.alan, f.metin]);
  const wf = XLSX.utils.aoa_to_sheet(fl); wf['!cols'] = [8, 24, 9, 10, 10, 120].map(wch => ({ wch }));
  XLSX.utils.book_append_sheet(wb, wf, 'Flagler');

  const kh = [['Kod', 'Konu', 'Rapor', 'Karar', 'Kalıcılık', 'Durum', 'Onaylayan', 'Tarih', 'Oluşturan', 'Notlar']];
  for (const d of Object.values(S.durum.hafiza).sort((a, b) => a.k.localeCompare(b.k)))
    kh.push([d.k, d.konu, d.donem, kararOzet(d), d.kalicilik === 'kalici' ? 'kalıcı' : 'bu rapor', d.durum, d.onaylayan || '', d.tarih || '', d.olusturan || '', (d.notlar || []).map(n => `${n.kim}: ${n.metin}`).join(' | ')]);
  const wkh = XLSX.utils.aoa_to_sheet(kh); wkh['!cols'] = [8, 22, 8, 40, 10, 11, 18, 11, 18, 60].map(wch => ({ wch }));
  XLSX.utils.book_append_sheet(wb, wkh, 'Karar hafızası');

  const ac = [['OSG15 basit veri seti — sitedeki güncel hâl (agent katmanı ve karar hafızası uygulanmış)'], [''],
    ['Kaynak: KAP finansal raporlar (XBRL + dipnot + faaliyet raporu), İş Yatırım (PD, temettü). Tutarlar raporlarda yazdığı gibi, kümülatif; TÜFE düzeltmesi ya da yıllıklandırma yok.'],
    ['Kira: son rapor → aynı yılın ara raporları → 2025 yıllık sırasıyla kiranın bulunduğu ilk rapor. Kira/Hasılat o raporun kira ve hasılatından. Tüm raporlar "Kira raporları" sayfasında.'],
    ['Tespit: Doğrudan = dipnotta açık kira satırı · Yorum = çok satırlı/bölüm/faaliyet raporu · Eşleme = kalem bu raporda kira adıyla geçmiyor, önceki raporlardaki tanıma göre · Karar = karar hafızası.'],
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
  if (e.target.id === 'sadeceFlag') { S.flag = e.target.checked; ciz(); }
});
$('main').addEventListener('input', e => {
  if (e.target.id === 'ara') { S.ara = e.target.value.trim().toLocaleLowerCase('tr'); const p = e.target.selectionStart; ciz(); const a = $('ara'); a.focus(); a.setSelectionRange(p, p); }
  if (e.target.id === 'hara') { S.hAra = e.target.value.trim().toLocaleLowerCase('tr'); const p = e.target.selectionStart; ciz(); const a = $('hara'); a.focus(); a.setSelectionRange(p, p); }
});
$('main').addEventListener('submit', e => e.preventDefault());
yukle();
