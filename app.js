/**
 * SmartVineyard – verzija bez servera (samo HTML + CSS + JS).
 * Podaci se generišu u pregledniku iz smartvineyard_specifikacija.json (isti seed = isti podaci).
 * Promjene korisnika (nove aktivnosti, statusi upozorenja) čuvaju se u localStorage.
 */
const LS_KORISNIK = 'sv_korisnik', LS_AKTIVNOSTI = 'sv_nove_aktivnosti', LS_STATUSI = 'sv_status_upozorenja';
const DEMO_LOZINKA = 'vinograd123';
let spec, P, grafik;   // spec = JSON, P = generisani podaci, grafik = trenutni Chart.js objekat

// ---------- pomoćne funkcije ----------
const pad = n => String(n).padStart(2, '0');
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const srednja = niz => niz.reduce((a, b) => a + b, 0) / (niz.length || 1);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sezona = mj => [0, 1, 11].includes(mj) ? 'winter' : mj < 5 ? 'spring' : mj < 8 ? 'summer' : 'autumn';
const STATUS = { active: 'Aktivno', reviewed: 'Pregledano', resolved: 'Riješeno' };
const cuvaj = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const citaj = (k, def) => JSON.parse(localStorage.getItem(k) || 'null') ?? def;

// Generator slučajnih brojeva sa seed-om (mulberry32) da podaci budu ponovljivi
function napraviRng(seed) {
  let a = seed;
  const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { rnd, int: (a, b) => a + Math.floor(rnd() * (b - a + 1)), od: (a, b) => a + rnd() * (b - a),
           gauss: sd => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()) * sd };
}

// ---------- generator podataka (prema generation_algorithms iz JSON-a) ----------
function generisi(spec, sada = new Date()) {
  const cfg = spec.generator_config, seed = spec.demo_seed_data, alg = spec.generation_algorithms;
  const profil = spec.location_profiles[cfg.default_location_profile];
  const R = napraviRng(cfg.random_seed);
  const kraj = new Date(sada); kraj.setMinutes(0, 0, 0);
  const pocetak = new Date(kraj.getTime() - cfg.period_days * 864e5);
  const sati = cfg.period_days * 24, korak = cfg.sensor_interval_minutes, koraka = sati * 60 / korak;
  const prag = Object.fromEntries(spec.alert_rules_defaults.map(r => [r.type, r.threshold]));
  const vr = h => new Date(pocetak.getTime() + h * 36e5);
  const D = { pocetak, sati, korak, koraka, vr };

  // korisnici (lozinka za sve: DEMO_LOZINKA)
  const imena = ['Jovan Dašić', 'Nikolina Maraš', 'Nikola Radović', 'Jelena Đukanović', 'Stefan Kovačević', 'Milica Bošković',
    'Luka Perović', 'Ivana Šćekić', 'Petar Vujović', 'Tamara Lakić', 'Vuk Raičević', 'Maja Pejović', 'Đorđe Ivanović',
    'Sara Mijatović', 'Filip Bulatović', 'Teodora Nikolić', 'Danilo Kaluđerović', 'Andrea Vučinić', 'Milan Jovanović',
    'Katarina Marković', 'Igor Rakočević', 'Nina Đurović', 'Bojan Vukčević', 'Jovana Radulović', 'Aleksa Šoć'];
  const ulogeRaspored = [0, 0, 1, 2, 2, 2, 2, 4, 4, 4];   // ostali su "Zaposleni" (indeks 3)
  const ascii = s => s.toLowerCase().replace(/[čć]/g, 'c').replace(/š/g, 's').replace(/ž/g, 'z').replace(/đ/g, 'dj');
  D.korisnici = imena.map((puno, i) => {
    const [ime, prezime] = puno.split(' ');
    return { id: i + 1, ime, prezime, email: i === 0 ? 'admin@smartvineyard.me' : `${ascii(ime)}.${ascii(prezime)}@smartvineyard.me`,
             uloga: seed.roles[ulogeRaspored[i] ?? 3] };
  });
  const radnici = D.korisnici.filter(k => k.uloga === 'Zaposleni');

  // vinogradi i parcele
  const kapacitet = { 'ilovasto': 38, 'glinovito': 45, 'pjeskovito-ilovasto': 30 };
  const infiltracija = { 'ilovasto': 0.7, 'glinovito': 0.5, 'pjeskovito-ilovasto': 0.85 };
  const brojParcela = [10, 4, 6];
  D.vinogradi = seed.vineyards.map((v, i) => ({ id: i + 1, naziv: v.name, lokacija: v.location }));
  D.parcele = [];
  D.vinogradi.forEach((v, i) => {
    for (let n = 0; n < brojParcela[i]; n++) {
      const tlo = seed.soil_types[R.int(0, 2)];
      D.parcele.push({ id: D.parcele.length + 1, vinograd_id: v.id, naziv: `Parcela ${pad(D.parcele.length + 1)}`,
        povrsina_ha: +R.od(3, 6).toFixed(2), sorta: seed.grape_varieties[R.int(0, 7)], tip_zemljista: tlo, kapacitet: kapacitet[tlo] });
    }
  });
  D.senzori = [];
  D.parcele.forEach(p => {
    D.senzori.push({ parcela_id: p.id, tip: 'soil_moisture', dubina: 30 }, { parcela_id: p.id, tip: 'soil_temperature', dubina: 20 });
    if (p.id <= 10) D.senzori.push({ parcela_id: p.id, tip: 'soil_moisture', dubina: 60 });
  });
  D.senzori.forEach((s, i) => { s.id = i + 1; s.naziv = (s.tip === 'soil_moisture' ? 'SM-' : 'ST-') + String(i + 1).padStart(3, '0'); });
  D.tipovi = seed.activity_types;

  // meteo podaci: D.meteo[vinograd_id][sat] = {t, v, k, w, d, p}
  D.meteo = {};
  D.vinogradi.forEach(vin => {
    const niz = []; let sum = 0, kisa = false, vjetar = 8, smjer = 180, pritisak = 1013;
    for (let h = 0; h < sati; h++) {
      const t = vr(h), sz = sezona(t.getMonth()), st = profil.seasonal_temperature_c[sz], hv = profil.seasonal_humidity_percent[sz];
      sum = 0.8 * sum + R.gauss(alg.weather.temperature.noise.standard_deviation_c) * 0.6;
      const dnevni = Math.cos(2 * Math.PI * (t.getHours() - 15) / 24) * (st.max - st.min) / 2 * 0.6;
      const temp = clamp(st.mean + dnevni + sum - (kisa ? 2 : 0), -10, 45);
      kisa = R.rnd() < (kisa ? 0.6 : profil.seasonal_rain_probability_per_hour[sz] * 0.5);   // Markovljev lanac
      const padavine = kisa ? +Math.min(35, -Math.log(1 - R.rnd()) * 1.8).toFixed(1) : 0;
      const vlaga = (hv.min + hv.max) / 2 - (temp - st.mean) * 2.2 + (kisa ? 25 : 0) + R.gauss(4);
      vjetar = clamp(vjetar + R.gauss(2.5), 0, 45); smjer = (Math.round(smjer + R.gauss(15)) + 360) % 360;
      pritisak = clamp(pritisak + R.gauss(0.6) + (1013 - pritisak) * 0.02, 985, 1035);
      niz.push({ t: +temp.toFixed(1), v: Math.round(clamp(vlaga, 15, 100)), k: padavine, w: +vjetar.toFixed(1), d: smjer, p: +pritisak.toFixed(1) });
    }
    D.meteo[vin.id] = niz;
  });

  // aktivnosti (navodnjavanje se bilježi prije mjerenja da utiče na vlagu)
  D.aktivnosti = []; const navodnjavanje = {};
  const napomene = { 'Tretman': ['Preventivni tretman protiv plamenjače', 'Tretman protiv pepelnice nakon kiše'],
    'Orezivanje': ['Zeleno orezivanje, uklonjeni zaperci', 'Zimska rezidba'], 'Odrzavanje': ['Košenje međurednog prostora', 'Popravka žice i stubova'],
    'Kontrola vinograda': ['Pregled lišća – bez znakova bolesti', 'Blago žućenje lišća na krajevima redova'] };
  const ostali = Object.keys(napomene);
  D.parcele.forEach(p => {
    navodnjavanje[p.id] = {};
    const ekipa = [R.int(0, radnici.length - 1), R.int(0, radnici.length - 1)].map(i => radnici[i]);
    for (let dan = 0; dan < cfg.period_days; dan++) {
      const d = new Date(pocetak.getTime() + dan * 864e5); d.setHours(R.int(6, 9));
      const radnik = ekipa[R.int(0, 1)], mj = d.getMonth() + 1, h = Math.round((d - pocetak) / 36e5);
      if (mj >= 5 && mj <= 9 && R.int(1, 5) === 1) {                     // ljeti ~ jednom u 5 dana
        const mm = R.od(8, 15); navodnjavanje[p.id][h] = mm;
        D.aktivnosti.push({ parcela_id: p.id, korisnik: radnik.ime + ' ' + radnik.prezime, tip: 'Navodnjavanje', datum: d,
          napomena: 'Navodnjavanje kap po kap', voda_m3: +(mm * p.povrsina_ha * 10).toFixed(1) /* 1 mm na 1 ha = 10 m³ */, trajanje: R.int(90, 240) });
      } else if (R.int(1, 9) === 1) {
        const tip = ostali[R.int(0, 3)];
        D.aktivnosti.push({ parcela_id: p.id, korisnik: radnik.ime + ' ' + radnik.prezime, tip, datum: d, napomena: napomene[tip][R.int(0, 1)] });
      }
    }
  });
  D.aktivnosti.sort((a, b) => b.datum - a.datum);

  // berbe za dvije sezone
  D.berbe = D.parcele.flatMap(p => [kraj.getFullYear() - 1, kraj.getFullYear()].map(god => ({ parcela_id: p.id, godina: god,
    kg: Math.round(p.povrsina_ha * R.od(6000, 10000)), kvalitet: ['Vrhunski', 'Kvalitetan', 'Stoni'][R.int(0, 2)] })));

  // senzorska mjerenja + upozorenja
  D.upozorenja = []; let uid = 0;
  const dodajUpozorenje = (u) => { const o = { id: ++uid, status: 'active', ...u }; D.upozorenja.push(o); return o; };
  const kvar = D.senzori[R.int(0, D.senzori.length - 1)];
  D.senzori.forEach(s => {
    const p = D.parcele[s.parcela_id - 1], meteo = D.meteo[p.vinograd_id], duboko = s.dubina > 40 ? 0.6 : 1;
    s.vr = new Float32Array(koraka); s.n = 0;
    let v = s.tip === 'soil_moisture' ? R.od(...alg.soil_moisture.initial_value_percent_range) : meteo[0].t, aktivno = null;
    for (let k = 0; k < koraka; k++) {
      if (s === kvar && k > koraka - 6) break;                           // senzor je prestao da šalje
      const h = k >> 1, m = meteo[h];
      if (s.tip === 'soil_moisture') {
        const kisa = m.k / 2 * infiltracija[p.tip_zemljista] * 0.9, voda = (navodnjavanje[p.id][h] || 0) / 2 * 0.8;
        const gubitak = (0.01 + Math.max(0, m.t - 8) * 0.0022) * (1 + m.w / 60) * (1.2 - m.v / 125);
        const drenaza = Math.max(0, v - p.kapacitet) * 0.04;
        v = clamp(v + (kisa + voda - gubitak - drenaza) * duboko + R.gauss(0.25 * duboko), 5, 60);
        if (s.dubina < 40) {                                             // upozorenje samo pri prelasku praga
          if (!aktivno && v < prag.soil_moisture_below)
            aktivno = dodajUpozorenje({ parcela_id: p.id, pravilo: 'Niska vlaznost zemljista', nivo: 'warning', vrijeme: vr(k * korak / 60),
              opis: `Vlažnost zemljišta ${v.toFixed(1)} % (prag ${prag.soil_moisture_below} %). Provjeriti potrebu za navodnjavanjem.` });
          else if (aktivno && v > prag.soil_moisture_below + 3) { aktivno.status = 'resolved'; aktivno = null; }
        }
      } else v = clamp(v + alg.soil_temperature.parameters.k * (m.t - v) + R.gauss(0.15), -5, 45);
      s.vr[k] = v; s.n = k + 1;
    }
  });
  D.vinogradi.forEach(vin => {                                           // visoka temperatura – jednom dnevno
    for (let dan = 0; dan < cfg.period_days; dan++) {
      const tmax = Math.max(...D.meteo[vin.id].slice(dan * 24, dan * 24 + 24).map(x => x.t));
      if (tmax > prag.air_temperature_above)
        dodajUpozorenje({ parcela_id: D.parcele.find(p => p.vinograd_id === vin.id).id, pravilo: 'Visoka temperatura vazduha', nivo: 'info',
          vrijeme: vr(dan * 24 + 15), status: 'resolved', opis: `Maksimalna temperatura vazduha ${tmax} °C.` });
    }
  });
  dodajUpozorenje({ parcela_id: kvar.parcela_id, pravilo: 'Nema senzorskih podataka', nivo: 'technical', vrijeme: kraj,
    opis: `Senzor ${kvar.naziv} ne šalje podatke duže od 2 sata.` });
  D.upozorenja.forEach(u => { if (u.status === 'active' && kraj - u.vrijeme > 14 * 864e5) u.status = 'reviewed'; });
  D.upozorenja.sort((a, b) => b.vrijeme - a.vrijeme);
  return D;
}

// ---------- upiti nad generisanim podacima ----------
const zadnjaVrijednost = (s) => s.vr[s.n - 1];
const plitkeVlage = (pid) => P.senzori.filter(s => s.tip === 'soil_moisture' && s.dubina < 40 && (!pid || s.parcela_id === pid));
const statusUpozorenja = u => citaj(LS_STATUSI, {})[u.id] || u.status;
const sveAktivnosti = () => [...citaj(LS_AKTIVNOSTI, []).map(a => ({ ...a, datum: new Date(a.datum) })), ...P.aktivnosti].sort((a, b) => b.datum - a.datum);
const imeParcele = id => P.parcele[id - 1].naziv;

// Prosjek po satu za zadnjih `sati` sati (za grafike); vraća {oznake, vrijednosti}
function satniProsjek(senzori, sati) {
  const kraj = P.sati, oznake = [], vrijednosti = [];
  for (let h = kraj - sati; h < kraj; h++) {
    const v = senzori.map(s => s.vr.slice(h * 2, h * 2 + 2)).filter((x, i) => senzori[i].n > h * 2).map(x => srednja([...x]));
    if (!v.length) continue;
    oznake.push(fmt(P.vr(h))); vrijednosti.push(+srednja(v).toFixed(2));
  }
  return { oznake, vrijednosti };
}
function nacrtajGrafik(id, oznake, serije) {
  const boje = ['#7b2d48', '#4f7d3a', '#c08a2e', '#3b6ea5'];
  if (grafik) grafik.destroy();
  grafik = new Chart(document.getElementById(id), { type: 'line',
    data: { labels: oznake, datasets: serije.map((s, i) => ({ ...s, borderColor: boje[i % 4], pointRadius: 0, tension: 0.3 })) },
    options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxTicksLimit: 8 } } } } });
}

// ---------- stranice ----------
function okvir(naslov, aktivna, sadrzaj) {
  const k = citaj(LS_KORISNIK, null), meni = { '#/': 'Pregled', '#/aktivnosti': 'Aktivnosti', '#/upozorenja': 'Upozorenja' };
  document.getElementById('app').innerHTML = `
    <header class="topbar"><a class="logo" href="#/">🍇 SmartVineyard</a>
      <nav>${Object.entries(meni).map(([u, t]) => `<a href="${u}" class="${u === aktivna ? 'active' : ''}">${t}</a>`).join('')}</nav>
      <span class="user">${esc(k.ime)} · ${esc(k.uloga)} <a href="#/odjava">Odjava</a></span></header>
    <div class="demo">${esc(spec.project.data_policy.notice)}</div>
    <main><h1>${esc(naslov)}</h1>${sadrzaj}</main>`;
}

function stranicaLogin(greska = '') {
  document.getElementById('app').innerHTML = `<div class="login"><form class="card" id="forma">
    <h1>🍇 SmartVineyard</h1><p class="muted">Pametno upravljanje vinogradom</p>
    ${greska ? `<p class="error">${greska}</p>` : ''}
    <label>E-mail <input name="email" value="admin@smartvineyard.me" required></label>
    <label>Lozinka <input type="password" name="lozinka" required></label>
    <button>Prijavi se</button><p class="muted small">Demo lozinka za sve naloge: ${DEMO_LOZINKA}</p></form></div>`;
  document.getElementById('forma').onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target), k = P.korisnici.find(x => x.email === f.get('email').trim());
    if (k && f.get('lozinka') === DEMO_LOZINKA) { cuvaj(LS_KORISNIK, { ime: k.ime + ' ' + k.prezime, uloga: k.uloga }); location.hash = '#/'; }
    else stranicaLogin('Pogrešan e-mail ili lozinka.');
  };
}

function stranicaPregled() {
  const poParceli = P.parcele.map(p => {
    const vlaga = zadnjaVrijednost(P.senzori.find(s => s.parcela_id === p.id && s.tip === 'soil_moisture' && s.dubina < 40));
    const tt = zadnjaVrijednost(P.senzori.find(s => s.parcela_id === p.id && s.tip === 'soil_temperature'));
    return { ...p, vlaga, tt, upoz: P.upozorenja.filter(u => u.parcela_id === p.id && statusUpozorenja(u) === 'active').length };
  });
  const aktivna = P.upozorenja.filter(u => statusUpozorenja(u) === 'active');
  const m = P.meteo[1], zadnji = m[m.length - 1], kisa24 = m.slice(-24).reduce((a, x) => a + x.k, 0);
  const trend = satniProsjek(plitkeVlage(), 168);
  okvir('Pregled', '#/', `
    <section class="kpis">
      <div class="kpi"><span>${zadnji.t} °C</span>Temperatura vazduha</div>
      <div class="kpi"><span>${srednja(poParceli.map(p => p.vlaga)).toFixed(1)} %</span>Prosj. vlažnost tla</div>
      <div class="kpi"><span>${kisa24.toFixed(1)} mm</span>Padavine (24 h)</div>
      <div class="kpi"><span>${P.parcele.length}</span>Parcela</div>
      <div class="kpi ${aktivna.length ? 'warn' : ''}"><span>${aktivna.length}</span>Aktivna upozorenja</div></section>
    <div class="grid"><section class="card"><h2>Vlažnost zemljišta · 7 dana</h2><canvas id="g"></canvas></section>
      <section class="card"><h2>Upozorenja</h2>${aktivna.map(u => htmlUpozorenje(u, false)).join('') || '<p class="muted">Nema aktivnih upozorenja.</p>'}</section></div>
    <section class="card"><h2>Parcele</h2><div class="table-wrap"><table>
      <tr><th>Parcela</th><th>Vinograd</th><th>Sorta</th><th>ha</th><th>Vlažnost tla</th><th>Temp. tla</th><th></th></tr>
      ${poParceli.map(p => `<tr><td><a href="#/parcela/${p.id}">${p.naziv}</a></td><td>${esc(P.vinogradi[p.vinograd_id - 1].naziv)}</td>
        <td>${esc(p.sorta)}</td><td>${p.povrsina_ha}</td><td class="${p.vlaga < 20 ? 'low' : ''}">${p.vlaga.toFixed(1)} %</td>
        <td>${p.tt.toFixed(1)} °C</td><td>${p.upoz ? '⚠️' : ''}</td></tr>`).join('')}</table></div></section>
    <section class="card"><h2>Posljednje aktivnosti</h2>${sveAktivnosti().slice(0, 6).map(htmlAktivnost).join('')}</section>`);
  nacrtajGrafik('g', trend.oznake, [{ label: 'Vlažnost tla (%)', data: trend.vrijednosti }]);
}

function htmlAktivnost(a) {
  return `<p><b>${esc(a.tip)}</b> · ${imeParcele(a.parcela_id)} · ${esc(a.korisnik)} <small class="muted">${fmt(a.datum)}</small>
    ${a.voda_m3 ? `· ${a.voda_m3} m³` : ''}<br>${esc(a.napomena)}</p>`;
}
function htmlUpozorenje(u, dugmad = true) {
  const st = statusUpozorenja(u), smije = dugmad && ['Administrator', 'Menadzer vinograda', 'Agronom'].includes(citaj(LS_KORISNIK, {}).uloga);
  return `<div class="alert ${u.nivo}"><b>${esc(u.pravilo)}</b> · ${imeParcele(u.parcela_id)} · <small>${fmt(u.vrijeme)} · ${STATUS[st]}</small><br>${esc(u.opis)}
    ${smije && st !== 'resolved' ? `<br>${st === 'active' ? `<button data-u="${u.id}" data-s="reviewed">Pregledano</button> ` : ''}<button data-u="${u.id}" data-s="resolved">Riješeno</button>` : ''}</div>`;
}

function stranicaParcela(id) {
  const p = P.parcele[id - 1]; if (!p) return location.hash = '#/';
  const senzori = P.senzori.filter(s => s.parcela_id === id);
  const serije = senzori.map(s => ({ label: (s.tip === 'soil_moisture' ? 'Vlaga ' : 'Temp. tla ') + s.dubina + ' cm', ...(() => { const r = satniProsjek([s], 168); return { data: r.vrijednosti, oznake: r.oznake }; })() }));
  const m = P.meteo[p.vinograd_id];
  const vrijeme = [0, 1, 2].map(i => { const d = m.slice(P.sati - 72 + i * 24, P.sati - 48 + i * 24); return `<p><b>${fmt(P.vr(P.sati - 72 + i * 24)).slice(0, 10)}</b> · ${Math.min(...d.map(x => x.t))}–${Math.max(...d.map(x => x.t))} °C · ${d.reduce((a, x) => a + x.k, 0).toFixed(1)} mm</p>`; }).join('');
  okvir(`${p.naziv} · ${P.vinogradi[p.vinograd_id - 1].naziv}`, '', `
    <p class="muted">${esc(p.sorta)} · ${p.povrsina_ha} ha · zemljište: ${esc(p.tip_zemljista)} · kapacitet vode ${p.kapacitet} %</p>
    <section class="card"><h2>Senzorska mjerenja · 7 dana (satni prosjek)</h2><canvas id="g"></canvas></section>
    <div class="grid"><section class="card"><h2>Vrijeme · posljednja 3 dana</h2>${vrijeme}</section>
      <section class="card"><h2>Berbe</h2>${P.berbe.filter(b => b.parcela_id === id).map(b => `<p><b>${b.godina}</b> · ${b.kg.toLocaleString('sr-ME')} kg (${(b.kg / p.povrsina_ha / 1000).toFixed(1)} t/ha) · ${b.kvalitet}</p>`).join('')}</section></div>
    <div class="grid"><section class="card"><h2>Aktivnosti</h2>${sveAktivnosti().filter(a => a.parcela_id === id).slice(0, 15).map(htmlAktivnost).join('')}</section>
      <section class="card"><h2>Upozorenja</h2>${P.upozorenja.filter(u => u.parcela_id === id).slice(0, 10).map(u => htmlUpozorenje(u, false)).join('')}</section></div>`);
  nacrtajGrafik('g', serije[0].oznake, serije.map(s => ({ label: s.label, data: s.data })));
}

function stranicaAktivnosti(poruka = '') {
  const opc = (niz, f) => niz.map(f).join(''), parametri = new URLSearchParams(location.hash.split('?')[1] || '');
  const lista = sveAktivnosti().filter(a => (!parametri.get('parcela') || a.parcela_id == parametri.get('parcela')) && (!parametri.get('tip') || a.tip === parametri.get('tip'))).slice(0, 100);
  const tipoviOpc = opc(P.tipovi, t => `<option>${t}</option>`), parceleOpc = opc(P.parcele, p => `<option value="${p.id}">${p.naziv}</option>`);
  okvir('Aktivnosti', '#/aktivnosti', `${poruka ? `<p class="ok">${poruka}</p>` : ''}
    <div class="grid"><form class="card" id="nova"><h2>Nova aktivnost</h2>
      <label>Parcela <select name="parcela">${parceleOpc}</select></label>
      <label>Vrsta aktivnosti <select name="tip" id="tip">${tipoviOpc}</select></label>
      <label>Datum i vrijeme <input type="datetime-local" name="datum" value="${fmt(new Date()).replace(' ', 'T')}" required></label>
      <div class="row" id="voda"><label>Voda (m³) <input type="number" step="0.1" name="voda"></label><label>Trajanje (min) <input type="number" name="trajanje"></label></div>
      <label>Napomena <textarea name="napomena" placeholder="Unesite zapažanje"></textarea></label><button>Sačuvaj</button></form>
    <section class="card"><h2>Evidencija</h2><form class="row" id="filter"><select name="parcela"><option value="">Sve parcele</option>${parceleOpc}</select>
      <select name="tip"><option value="">Sve vrste</option>${tipoviOpc}</select><button>Filtriraj</button></form>
      <div class="table-wrap"><table><tr><th>Datum</th><th>Vrsta</th><th>Parcela</th><th>Zaposleni</th><th>Napomena</th></tr>
      ${lista.map(a => `<tr><td>${fmt(a.datum)}</td><td>${esc(a.tip)}</td><td>${imeParcele(a.parcela_id)}</td><td>${esc(a.korisnik)}</td><td>${esc(a.napomena)}${a.voda_m3 ? ` (${a.voda_m3} m³)` : ''}</td></tr>`).join('')}
      </table></div></section></div>`);
  const tip = document.getElementById('tip'), voda = document.getElementById('voda');
  tip.onchange = () => voda.style.display = tip.value === 'Navodnjavanje' ? '' : 'none'; tip.onchange();
  document.getElementById('nova').onsubmit = e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    cuvaj(LS_AKTIVNOSTI, [...citaj(LS_AKTIVNOSTI, []), { parcela_id: +f.parcela, tip: f.tip, datum: new Date(f.datum).toISOString(), napomena: f.napomena,
      korisnik: citaj(LS_KORISNIK).ime, voda_m3: f.tip === 'Navodnjavanje' && f.voda ? +f.voda : undefined, trajanje: +f.trajanje || undefined }]);
    stranicaAktivnosti('Aktivnost je sačuvana.');
  };
  document.getElementById('filter').onsubmit = e => { e.preventDefault(); location.hash = '#/aktivnosti?' + new URLSearchParams(new FormData(e.target)); };
}

function stranicaUpozorenja() {
  const filter = new URLSearchParams(location.hash.split('?')[1] || '').get('status') || 'active';
  const lista = P.upozorenja.filter(u => filter === 'sve' || statusUpozorenja(u) === filter).slice(0, 200);
  okvir('Upozorenja', '#/upozorenja', `<p class="tabs">${[['active', 'Aktivna'], ['reviewed', 'Pregledana'], ['resolved', 'Riješena'], ['sve', 'Sva']]
    .map(([k, t]) => `<a href="#/upozorenja?status=${k}" class="${k === filter ? 'active' : ''}">${t}</a>`).join('')}</p>
    <p class="muted small">Pragovi su demonstracioni i treba ih potvrditi sa agronomom. Preporuke su podrška odlučivanju, ne automatski nalog.</p>
    ${lista.map(u => htmlUpozorenje(u)).join('') || '<p class="muted">Nema upozorenja za izabrani filter.</p>'}`);
  document.querySelectorAll('button[data-u]').forEach(b => b.onclick = () => {
    cuvaj(LS_STATUSI, { ...citaj(LS_STATUSI, {}), [b.dataset.u]: b.dataset.s }); stranicaUpozorenja();
  });
}

// ---------- usmjeravanje i pokretanje ----------
function ruta() {
  const hash = location.hash || '#/', [putanja] = hash.split('?');
  if (putanja === '#/odjava') { localStorage.removeItem(LS_KORISNIK); location.hash = '#/'; return; }
  if (!citaj(LS_KORISNIK, null)) return stranicaLogin();
  const parcela = putanja.match(/^#\/parcela\/(\d+)$/);
  if (parcela) stranicaParcela(+parcela[1]);
  else if (putanja === '#/aktivnosti') stranicaAktivnosti();
  else if (putanja === '#/upozorenja') stranicaUpozorenja();
  else stranicaPregled();
}
function pokreni(s) { spec = s; P = generisi(spec); window.addEventListener('hashchange', ruta); ruta(); }

async function init() {
  try { pokreni(await (await fetch('smartvineyard_specifikacija.json')).json()); }
  catch (e) {   // otvoreno direktno iz fajla (file://): preglednik ne dozvoljava fetch, pa ponudi izbor JSON fajla
    document.getElementById('app').innerHTML = `<div class="login"><div class="card"><h1>🍇 SmartVineyard</h1>
      <p>Učitajte fajl <b>smartvineyard_specifikacija.json</b> (ili pokrenite lokalni server: <code>python -m http.server</code>).</p><input type="file" id="fajl" accept=".json"></div></div>`;
    document.getElementById('fajl').onchange = async ev => pokreni(JSON.parse(await ev.target.files[0].text()));
  }
}
if (typeof document !== 'undefined') init(); else module.exports = { generisi };
