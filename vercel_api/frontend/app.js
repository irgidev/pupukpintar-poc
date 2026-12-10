/* ============================================================
   PupukPintar, logika antarmuka
   Data pengguna (lahan, riwayat, verifikasi) tersimpan di localStorage.
   Rekomendasi dihitung oleh server lewat POST /rekomendasi.
   ============================================================ */
"use strict";

const $ = (pilih) => document.querySelector(pilih);
const $$ = (pilih) => Array.from(document.querySelectorAll(pilih));

/* ---------- penyimpanan ---------- */
const KUNCI = "pp_state_v1";

function stateBawaan() {
  return {
    consent: false,
    optoutModel: true,
    nama: "",
    lahan: [],      // {id, nama, sumber:'peta'|'uji', pH, n_persen, p_ppm, k_me100g, tekstur, luas_ha, zona}
    riwayat: [],    // {id, tanggal, lahanId, namaLahan, payload, hasil, statusVerifikasi:'menunggu'|'disetujui'|'koreksi', catatanPenyuluh}
  };
}

function bacaState() {
  try {
    const s = JSON.parse(localStorage.getItem(KUNCI));
    if (s && Array.isArray(s.lahan) && Array.isArray(s.riwayat)) return s;
  } catch (e) { /* state rusak -> mulai baru */ }
  return stateBawaan();
}

function simpanState(s) { localStorage.setItem(KUNCI, JSON.stringify(s)); }

let state = bacaState();
let lahanTerpilih = null;
let komoditasAktif = "Padi";
let hasilAktif = null;
let paketAktif = "standar";

/* ---------- util ---------- */
const formatRp = (n) => "Rp " + Number(n).toLocaleString("id-ID");
const desimal = (x, c = 1) => String(x).replace(".", ",");
const hariIni = () => new Date().toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
const idBaru = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function toast(pesan, galat = false) {
  const t = $("#toast");
  t.textContent = pesan;
  t.className = "toast" + (galat ? " galat" : "");
  t.hidden = false;
  clearTimeout(t._w);
  t._w = setTimeout(() => { t.hidden = true; }, 2600);
}

function kelasChip(status) {
  const peta = {
    "Sangat Rendah": "chip-sr", "Rendah": "chip-r",
    "Sedang": "chip-s",
    "Tinggi": "chip-t", "Sangat Tinggi": "chip-st",
  };
  return peta[status] || "chip-s";
}

function musimSekarang() {
  const b = new Date().getMonth() + 1; // 1..12
  return (b >= 10 || b <= 3) ? "Hujan" : "Kemarau";
}

function labelSumber(l) {
  if (l.sumber === "gambar") return "dari gambar peta (" + desimal(l.luas_ha) + " ha)";
  if (l.sumber === "peta") return "dari peta hara SAFRONS: " + (l.zona || "");
  return "dari uji tanah";
}

/* ---------- status hara di sisi klien (untuk chip lahan) ---------- */
const BATAS = {
  N: [0.10, 0.21, 0.40, 0.60],
  P: [5.0, 11.0, 26.0, 60.0],
  K: [0.10, 0.21, 0.41, 0.80],
};
const LABEL = ["Sangat Rendah", "Rendah", "Sedang", "Tinggi", "Sangat Tinggi"];
function statusUnsur(nilai, batang) {
  for (let i = 0; i < 4; i++) if (nilai < batang[i]) return LABEL[i];
  return LABEL[4];
}

/* ---------- navigasi ---------- */
function bukaLayar(nama) {
  const bolehTanpaConsent = (nama === "splash");
  if (!bolehTanpaConsent && !state.consent) { nama = "splash"; }

  $$(".tampilan").forEach(v => { v.hidden = true; });
  const layar = $("#v-" + nama);
  if (!layar) return;

  const tanpaNav = (nama === "splash" || nama === "hasil" || nama === "tambah-lahan" || nama === "peta" || nama === "uji-tanah");
  $("#nav-bawah").style.display = tanpaNav ? "none" : "grid";
  layar.hidden = false;
  $("#layar").scrollTop = 0;

  $$(".nav-item").forEach(b => {
    const aktif = b.dataset.buka === nama;
    b.classList.toggle("aktif", aktif);
    b.setAttribute("aria-current", aktif ? "page" : "false");
  });

  if (nama === "beranda") renderBeranda();
  if (nama === "lahan") renderLahan();
  if (nama === "rekomendasi") siapkanRekomendasi();
  if (nama === "peta") muatPeta();
  if (nama === "riwayat") renderRiwayat();
  if (nama === "penyuluhan") renderVerifikasi();
  if (nama === "profil") renderProfil();
}

document.addEventListener("click", (e) => {
  const tombol = e.target.closest("[data-buka]");
  if (tombol) bukaLayar(tombol.dataset.buka);
});

/* ---------- splash ---------- */
function masuk() {
  if (!$("#cek-setuju").checked) {
    $("#galat-setuju").hidden = false;
    return;
  }
  $("#galat-setuju").hidden = true;
  state.consent = true;
  simpanState(state);
  toast("Selamat datang di PupukPintar");
  bukaLayar("beranda");
}
$("#tombol-masuk").addEventListener("click", masuk);
$("#tombol-daftar").addEventListener("click", masuk);

/* ---------- beranda ---------- */
function renderBeranda() {
  const musim = musimSekarang();
  $("#beranda-musim").textContent = musim === "Hujan"
    ? "Musim hujan, puncak Oktober sampai Maret. Waktu terbaik mulai rencana pupuk."
    : "Musim kemarau, April sampai September. Perhatikan jadwal siram saat memupuk.";
  $("#rk-musim").value = musim;

  const w = $("#beranda-lahan");
  if (state.lahan.length === 0) {
    w.innerHTML = `
      <p class="label-kecil">LAHAN ANDA</p>
      <div class="keadaan-kosong">
        Belum ada lahan terdaftar.<br>
        Daftarkan lahan lewat peta hara atau hasil uji tanah untuk mulai.
        <div style="margin-top:10px"><button class="tombol garis kecil" data-buka="tambah-lahan">Daftarkan lahan pertama</button></div>
      </div>`;
  } else {
    const l = state.lahan[0];
    w.innerHTML = `
      <p class="label-kecil">LAHAN ANDA</p>
      <button class="keliling-lahan" data-buka="lahan" style="width:100%">
        <span class="nama-lahan">${l.nama}</span>
        <span class="sumber-lahan">${labelSumber(l)}</span>
        <div>${chipHara(l)}</div>
        <p class="ph-lahan">pH ${desimal(l.pH)} · luas ${desimal(l.luas_ha)} ha</p>
      </button>`;
  }

  const t = $("#beranda-terbaru");
  const terakhir = state.riwayat[0];
  if (!terakhir) {
    t.innerHTML = "";
  } else {
    const h = terakhir.hasil;
    const angka = h.tampilkan_angka
      ? `N ${h.dosis_kg_ha.N} · P ${h.dosis_kg_ha.P} · K ${h.dosis_kg_ha.K} kg/ha`
      : "Angka tidak ditampilkan, lihat saran sistem";
    t.innerHTML = `
      <p class="label-kecil">REKOMENDASI TERAKHIR</p>
      <div class="baris-riwayat">
        <div class="kepala-riwayat">
          <strong>${terakhir.namaLahan}</strong>
          <span class="tanggal-riwayat">${terakhir.tanggal}</span>
        </div>
        <p class="isi-riwayat">${terakhir.payload.komoditas} · ${angka}</p>
        ${badgeVerifikasi(terakhir.statusVerifikasi)}
      </div>
      <button class="tombol garis kecil" data-buka="riwayat">Lihat semua riwayat</button>`;
  }
}

function chipHara(l) {
  const sN = statusUnsur(l.n_persen, BATAS.N);
  const sP = statusUnsur(l.p_ppm, BATAS.P);
  const sK = statusUnsur(l.k_me100g, BATAS.K);
  return `
    <span class="chip-hara ${kelasChip(sN)}">N ${sN}</span>
    <span class="chip-hara ${kelasChip(sP)}">P ${sP}</span>
    <span class="chip-hara ${kelasChip(sK)}">K ${sK}</span>`;
}

function kelasBand(band) {
  const b = String(band || "").toLowerCase();
  if (b.includes("rendah")) return "chip-sr";
  if (b.includes("sedang")) return "chip-s";
  return "chip-st";
}

function chipBand(p) {
  return `
    <span class="chip-hara ${kelasBand(p.n_band)}">N ${p.n_band}</span>
    <span class="chip-hara ${kelasBand(p.p_band)}">P ${p.p_band}</span>
    <span class="chip-hara ${kelasBand(p.k_band)}">K ${p.k_band}</span>`;
}

function ringkasInfoUnit(p) {
  const ket = p.nodata
    ? "Unit ini belum memiliki data hara pada peta sumbernya."
    : `pH ${desimal(p.pH)} · N ${p.n_band} · P ${p.p_band} · K ${p.k_band} · ${p.tekstur}`;
  return `<strong>${p.nama}</strong><span class="ket-info">${ket}</span>`;
}

function badgeVerifikasi(status) {
  if (!status || status === "menunggu") return `<span class="status-verifikasi sv-menunggu">Menunggu verifikasi penyuluh</span>`;
  if (status === "disetujui") return `<span class="status-verifikasi sv-disetujui">Disetujui penyuluh</span>`;
  return `<span class="status-verifikasi sv-koreksi">Minta koreksi</span>`;
}

/* ---------- lahan saya ---------- */
function renderLahan() {
  const w = $("#daftar-lahan");
  if (state.lahan.length === 0) {
    w.innerHTML = `<div class="keadaan-kosong">Belum ada lahan. Ketuk Tambah di pojok kanan atas untuk mendaftarkan lahan pertama Anda.</div>`;
    return;
  }
  w.innerHTML = state.lahan.map(l => `
    <div class="baris-lahan" data-id="${l.id}">
      <button class="keliling-lahan" data-lihat="${l.id}">
        <span class="nama-lahan">${l.nama}</span>
        <span class="sumber-lahan">${labelSumber(l)}</span>
        <div>${chipHara(l)}</div>
        <p class="ph-lahan">pH ${desimal(l.pH)} · N ${desimal(l.n_persen, 2)} · P ${desimal(l.p_ppm)} ppm · K ${desimal(l.k_me100g, 2)} · ${l.tekstur} · luas ${desimal(l.luas_ha)} ha</p>
      </button>
      <div class="aksi-lahan">
        <button class="tombol utama kecil" data-pakai="${l.id}">Pakai</button>
        <button class="tombol bahaya kecil" data-hapus-lahan="${l.id}" aria-label="Hapus ${l.nama}">Hapus</button>
      </div>
    </div>`).join("");
}

$("#daftar-lahan").addEventListener("click", (e) => {
  const pakai = e.target.closest("[data-pakai]");
  if (pakai) {
    lahanTerpilih = pakai.dataset.pakai;
    bukaLayar("rekomendasi");
    return;
  }
  const hapus = e.target.closest("[data-hapus-lahan]");
  if (hapus) {
    const id = hapus.dataset.hapusLahan;
    state.lahan = state.lahan.filter(l => l.id !== id);
    state.riwayat = state.riwayat.filter(r => r.lahanId !== id);
    simpanState(state);
    toast("Lahan dihapus");
    renderLahan();
  }
});

/* ---------- peta unit lahan SAFRONS: kanvas vektor + pencarian ---------- */
let petaData = null;       // fitur geojson
let svgPeta = null;        // elemen svg
let view = { x: 0, y: 0, w: 1, h: 1 };   // viewBox saat ini (satuan proyeksi)
let viewDasar = { x: 0, y: 0, w: 1, h: 1 };
let sorotIdx = null;       // indeks unit yang dipilih
let seretJarak = 0;        // penanda apakah pointer sedang menyeret

const COS_MID = Math.cos(6.71 * Math.PI / 180);

function proyeksikan(lat, lng) {
  return [lng * COS_MID, -lat];
}

function dariProyeksi(mx, my) {
  return [-my, mx / COS_MID];
}

async function muatPeta() {
  $("#peta-galat").hidden = true;
  if (petaData && svgPeta) { return; }
  $("#peta-muat").hidden = false;
  try {
    const r = await fetch("/api/peta");
    if (!r.ok) throw new Error("gagal");
    const dataPetaSumber = await r.json();
    siapkanPeta(dataPetaSumber);
    $("#peta-muat").hidden = true;
  } catch (e) {
    $("#peta-muat").hidden = true;
    $("#peta-galat").hidden = false;
  }
}
$("#peta-coba-lagi").addEventListener("click", muatPeta);

function warnaArea(pH) {
  if (pH < 5.0) return "#E4B84C";  // masam
  if (pH < 5.5) return "#E9CC7A";  // agak masam
  if (pH < 6.0) return "#B9CF9E";  // setengah masam
  return "#7FB58A";                // netral ke subur
}

function batasProyeksiUnit(idx) {
  const fitur = petaData.features[idx];
  const polys = fitur.geometry.type === "MultiPolygon" ? fitur.geometry.coordinates : [fitur.geometry.coordinates];
  let mxMin = Infinity, mxMaks = -Infinity, myMin = Infinity, myMaks = -Infinity;
  for (const poly of polys) {
    for (const ring of poly) {
      for (const t of ring) {
        const mx = t[0] * COS_MID, my = -t[1];
        if (mx < mxMin) mxMin = mx;
        if (mx > mxMaks) mxMaks = mx;
        if (my < myMin) myMin = my;
        if (my > myMaks) myMaks = my;
      }
    }
  }
  return { mxMin, mxMaks, myMin, myMaks };
}

function siapkanPeta(dataPetaSumber) {
  petaData = dataPetaSumber;
  svgPeta = $("#peta-svg");

  let mxMin = Infinity, mxMaks = -Infinity, myMin = Infinity, myMaks = -Infinity;
  for (const fitur of petaData.features) {
    const polys = fitur.geometry.type === "MultiPolygon" ? fitur.geometry.coordinates : [fitur.geometry.coordinates];
    for (const poly of polys) {
      for (const ring of poly) {
        for (const t of ring) {
          const mx = t[0] * COS_MID, my = -t[1];
          if (mx < mxMin) mxMin = mx;
          if (mx > mxMaks) mxMaks = mx;
          if (my < myMin) myMin = my;
          if (my > myMaks) myMaks = my;
        }
      }
    }
  }
  const r = svgPeta.getBoundingClientRect();
  const aspek = r.height / r.width;
  const wEkstensi = mxMaks - mxMin;
  const hEkstensi = myMaks - myMin;
  const w0 = Math.max(wEkstensi, hEkstensi / aspek) * 1.04;
  const pusatMx = (mxMin + mxMaks) / 2;
  const pusatMy = (myMin + myMaks) / 2;
  view = { x: pusatMx - w0 / 2, y: pusatMy - (w0 * aspek) / 2, w: w0, h: w0 * aspek };
  viewDasar = { ...view };

  let isi = '<g id="peta-poligon">';
  petaData.features.forEach((fitur, idx) => {
    const p = fitur.properties;
    const polys = fitur.geometry.type === "MultiPolygon" ? fitur.geometry.coordinates : [fitur.geometry.coordinates];
    let d = "";
    for (const poly of polys) {
      for (const ring of poly) {
        d += "M" + ring.map(t => (t[0] * COS_MID).toFixed(4) + " " + (-t[1]).toFixed(4)).join("L") + "Z";
      }
    }
    const kelas = p.nodata ? "peta-area peta-kosong" : "peta-area";
    const isi_tooltip = p.nodata ? p.nama + " (tanpa data)" : p.nama;
    isi += `<path class="${kelas}" data-idx="${idx}" data-nama="${isi_tooltip.replace(/"/g, "&quot;")}" d="${d}" fill="${p.nodata ? "#CDD4CC" : warnaArea(p.pH)}" ${p.nodata ? 'stroke-dasharray="3 3"' : ""}/>`;
  });
  isi += "</g>" + '<g id="peta-label" pointer-events="none"></g>' + '<g id="peta-dinamis" pointer-events="none"></g>';
  svgPeta.innerHTML = isi;
  terapkanViewBox();
  pasangInteraksiPeta();
  renderDaftarUnit($("#cari-unit").value);
  window.__ppPeta = {
    latlngKeKlien: (lat, lng) => latlngKeKlien(lat, lng),
    aturView: (lat, lng, tinggi) => aturView(lat, lng, tinggi),
  };
}

function terapkanViewBox() {
  svgPeta.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
  segarkanLabel();
  segarkanDinamis();
}

function latlngKeKlien(lat, lng) {
  const [mx, my] = proyeksikan(lat, lng);
  const r = svgPeta.getBoundingClientRect();
  return {
    x: r.left + ((mx - view.x) / view.w) * r.width,
    y: r.top + ((my - view.y) / view.h) * r.height,
  };
}

function klienKeLatlng(klienX, klienY) {
  const r = svgPeta.getBoundingClientRect();
  const mx = view.x + ((klienX - r.left) / r.width) * view.w;
  const my = view.y + ((klienY - r.top) / r.height) * view.h;
  return dariProyeksi(mx, my);
}

function aturView(lat, lng, tinggi) {
  const aspek = view.h / view.w;
  const [mx, my] = proyeksikan(lat, lng);
  view.w = tinggi / aspek;
  view.h = tinggi;
  view.x = mx - view.w / 2;
  view.y = my - view.h / 2;
  terapkanViewBox();
}

function zum(faktor, fokusX = null, fokusY = null) {
  const baru = Math.min(2.2, Math.max(0.015, view.h * faktor));
  const nyata = baru / view.h;
  const r = svgPeta.getBoundingClientRect();
  const fx = fokusX === null ? r.width / 2 : Math.max(0, Math.min(r.width, fokusX));
  const fy = fokusY === null ? r.height / 2 : Math.max(0, Math.min(r.height, fokusY));
  const mxFokus = view.x + (fx / r.width) * view.w;
  const myFokus = view.y + (fy / r.height) * view.h;
  view.w *= nyata;
  view.h = baru;
  view.x = mxFokus - (fx / r.width) * view.w;
  view.y = myFokus - (fy / r.height) * view.h;
  terapkanViewBox();
}

function pasangInteraksiPeta() {
  svgPeta.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = svgPeta.getBoundingClientRect();
    zum(e.deltaY > 0 ? 1.25 : 0.8, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  svgPeta.addEventListener("pointerdown", (e) => {
    svgPeta.setPointerCapture(e.pointerId);
    seretJarak = 0;
    svgPeta._seretDari = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
  });
  svgPeta.addEventListener("pointermove", (e) => {
    if (!svgPeta._seretDari) return;
    const r = svgPeta.getBoundingClientRect();
    const dx = e.clientX - svgPeta._seretDari.x;
    const dy = e.clientY - svgPeta._seretDari.y;
    seretJarak = Math.abs(dx) + Math.abs(dy);
    if (seretJarak > 4) {
      view.x = svgPeta._seretDari.vx - (dx / r.width) * view.w;
      view.y = svgPeta._seretDari.vy - (dy / r.height) * view.h;
      terapkanViewBox();
    }
  });
  svgPeta.addEventListener("pointerup", () => {
    svgPeta._seretDari = null;
  });
  svgPeta.addEventListener("pointerleave", () => {
    svgPeta._seretDari = null;
    $("#peta-tooltip").hidden = true;
  });

  svgPeta.addEventListener("click", (e) => {
    if (seretJarak > 4) return; // itu seretan, bukan ketukan
    const r = svgPeta.getBoundingClientRect();
    const [lat, lng] = klienKeLatlng(e.clientX, e.clientY);
    const terpilih = cariAreaPadaTitik(lat, lng);
    if (terpilih) {
      pilihUnit(petaData.features.findIndex(f => f.properties.id === terpilih.id));
    } else {
      $("#info-unit").textContent = "Titik itu berada di luar unit lahan mana pun pada peta.";
    }
  });

  // tooltip dan info strip live mengikuti kursor
  svgPeta.addEventListener("pointermove", (e) => {
    const jalur = e.target.closest(".peta-area");
    const tip = $("#peta-tooltip");
    if (!jalur) {
      tip.hidden = true;
      $("#info-unit").textContent = "Ketuk peta atau pilih unit dari daftar untuk melihat ringkasannya.";
      return;
    }
    const p = petaData.features[Number(jalur.dataset.idx)].properties;
    $("#info-unit").innerHTML = ringkasInfoUnit(p);
    const wadah = svgPeta.parentElement.getBoundingClientRect();
    tip.textContent = p.nodata ? p.nama + " (tanpa data)" : p.nama;
    const maksKiri = wadah.width - tip.offsetWidth - 4;
    tip.style.left = Math.max(4, Math.min(e.clientX - wadah.left + 12, maksKiri)) + "px";
    tip.style.top = (e.clientY - wadah.top + 12) + "px";
    tip.hidden = false;
  });

  $("#zum-masuk").addEventListener("click", () => zum(0.7));
  $("#zum-keluar").addEventListener("click", () => zum(1.4));
  $("#peta-reset").addEventListener("click", () => { view = { ...viewDasar }; sorotIdx = null; terapkanViewBox(); });
}

/* ---------- label unit pada peta ---------- */
function segarkanLabel() {
  const g = $("#peta-label");
  if (!g) return;
  const r = svgPeta.getBoundingClientRect();
  const pxKeUnit = view.w / Math.max(r.width, 1);
  const fs = pxKeUnit * 11;           // ukuran huruf ~11 piksel layar
  const ambangLebar = pxKeUnit * 70;  // unit setidaknya ~70 piksel layar
  const kandidat = [];
  petaData.features.forEach((fitur, idx) => {
    if (fitur.properties.nodata) return;
    const b = batasProyeksiUnit(idx);
    const lebarLayar = (b.mxMaks - b.mxMin) / view.w * r.width;
    const tinggiLayar = (b.myMaks - b.myMin) / view.h * r.height;
    if (lebarLayar < ambangLebar || tinggiLayar < 26) return;
    const cx = (b.mxMin + b.mxMaks) / 2, cy = (b.myMin + b.myMaks) / 2;
    if (cx < view.x || cx > view.x + view.w || cy < view.y || cy > view.y + view.h) return;
    kandidat.push({ idx, cx, cy, lebarLayar, nama: fitur.properties.nama });
  });
  kandidat.sort((a, b) => b.lebarLayar - a.lebarLayar);
  const terpilih = kandidat.slice(0, 40);
  g.innerHTML = terpilih.map(k =>
    `<text x="${k.cx.toFixed(3)}" y="${k.cy.toFixed(3)}" text-anchor="middle" font-size="${fs.toFixed(2)}" font-family="'Plus Jakarta Sans', sans-serif" font-weight="700" fill="#24513B" stroke="#F3F4EE" stroke-width="${(fs / 5).toFixed(2)}" paint-order="stroke">${k.nama}</text>`
  ).join("");
}

/* ---------- pemilihan unit dari titik ketuk ---------- */
function titikDalamRing(x, y, ring) {
  let dalam = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dalam = !dalam;
  }
  return dalam;
}

function luasRing(ring) {
  let total = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    total += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  }
  return Math.abs(total / 2);
}

function cariAreaPadaTitik(lat, lng) {
  if (!petaData) return null;
  let terbaik = null;
  let luasTerbaik = Infinity;
  for (const fitur of petaData.features) {
    const p = fitur.properties;
    if (p.nodata) continue;
    const polys = fitur.geometry.type === "MultiPolygon" ? fitur.geometry.coordinates : [fitur.geometry.coordinates];
    for (const poly of polys) {
      if (!titikDalamRing(lng, lat, poly[0])) continue;
      let diLubang = false;
      for (let i = 1; i < poly.length; i++) {
        if (titikDalamRing(lng, lat, poly[i])) { diLubang = true; break; }
      }
      if (diLubang) continue;
      const luas = luasRing(poly[0]);
      if (luas < luasTerbaik) { luasTerbaik = luas; terbaik = p; }
      break;
    }
  }
  return terbaik;
}

/* ---------- pemilihan unit: dari daftar maupun peta ---------- */
function pilihUnit(idx) {
  sorotIdx = idx;
  const p = petaData.features[idx].properties;

  // perbesar peta ke unit terpilih agar bentuknya terlihat jelas
  const b = batasProyeksiUnit(idx);
  const r = svgPeta.getBoundingClientRect();
  const aspek = view.h / view.w;
  let w = (b.mxMaks - b.mxMin) * 1.35;
  let h = (b.myMaks - b.myMin) * 1.35;
  if (h / w < aspek) h = w * aspek; else w = h / aspek;
  if (h < 0.015) { const f = 0.015 / h; h *= f; w *= f; }
  const pusatMx = (b.mxMin + b.mxMaks) / 2;
  const pusatMy = (b.myMin + b.myMaks) / 2;
  view = { x: pusatMx - w / 2, y: pusatMy - h / 2, w, h };
  terapkanViewBox();

  const w2 = $("#peta-detail");
  w2.hidden = false;
  w2.innerHTML = `
    <p class="label-kecil">UNIT LAHAN TERPILIH</p>
    <p style="font-weight:800; color:var(--hijau-900); font-size:17px">${p.nama}</p>
    <div style="margin:6px 0 4px">${chipBand(p)}</div>
    <p class="catatan-kecil" style="margin-bottom:10px">pH ${desimal(p.pH)} · ${p.tekstur}${p.lereng ? " · lereng " + p.lereng + " persen" : ""}</p>
    <p class="teks-abu">Peta diperbesar ke unit ini agar bentuknya terlihat. Isi nama dan luas petak Anda yang berada di dalam unit ini, lalu simpan.</p>
    <div class="dua-kolom" style="margin-top:12px">
      <div class="medan">
        <label for="area-nama">Nama lahan</label>
        <input id="area-nama" type="text" placeholder="contoh, Sawah ${p.nama}">
      </div>
      <div class="medan">
        <label for="area-luas">Luas petak (ha)</label>
        <input id="area-luas" type="number" step="0.05" min="0.05" max="10" value="0.75">
      </div>
    </div>
    <p id="galat-area" class="pesan-galat" hidden></p>
    <button class="tombol utama lebar" id="area-pakai">Simpan Lahan Ini</button>`;
  $("#area-pakai").addEventListener("click", () => {
    const nama = $("#area-nama").value.trim();
    const luas = parseFloat($("#area-luas").value);
    const galat = [];
    if (!nama) galat.push("Isi nama lahan terlebih dahulu.");
    if (!(luas >= 0.05 && luas <= 10)) galat.push("Luas harus 0,05 sampai 10 ha.");
    if (galat.length) { const g = $("#galat-area"); g.textContent = galat.join(" "); g.hidden = false; return; }
    state.lahan.push({
      id: idBaru(), nama, sumber: "peta", zona: p.nama,
      pH: p.pH, n_persen: p.n_persen, p_ppm: p.p_ppm, k_me100g: p.k_me100g,
      tekstur: p.tekstur, luas_ha: luas,
    });
    simpanState(state);
    toast("Lahan \"" + nama + "\" tersimpan dari unit " + p.nama);
    bukaLayar("lahan");
  });
  segarkanDinamis();
}

/* ---------- daftar dan pencarian unit ---------- */
function renderDaftarUnit(filter) {
  const w = $("#daftar-unit");
  if (!w) return;
  const kunci = (filter || "").trim().toLowerCase();
  const cocok = [];
  petaData.features.forEach((fitur, idx) => {
    const p = fitur.properties;
    if (p.nodata) return;
    if (kunci && !p.nama.toLowerCase().includes(kunci)) return;
    cocok.push({ idx, p });
  });
  cocok.sort((a, b) => a.p.nama.localeCompare(b.p.nama, "id"));
  $("#hitung-unit").textContent = `${cocok.length} dari ${petaData.features.length} unit`;
  if (cocok.length === 0) {
    w.innerHTML = `<div class="keadaan-kosong">Tidak ada unit bernama "${filter}". Coba kata lain, misalnya nama kecamatan atau sungai.</div>`;
    return;
  }
  w.innerHTML = cocok.slice(0, 60).map(({ idx, p }) => `
    <button class="baris-unit ${idx === sorotIdx ? "aktif" : ""}" data-unit="${idx}">
      <span class="nama-unit">${p.nama}</span>
      <span class="ket-unit">pH ${desimal(p.pH)} · N ${p.n_band} · ${p.tekstur}</span>
    </button>`).join("") +
    (cocok.length > 60 ? `<p class="teks-abu" style="margin-top:6px">+${cocok.length - 60} unit lain, pertajam pencarian.</p>` : "");
}

$("#cari-unit").addEventListener("input", (e) => renderDaftarUnit(e.target.value));
$("#daftar-unit").addEventListener("click", (e) => {
  const baris = e.target.closest("[data-unit]");
  if (baris) pilihUnit(Number(baris.dataset.unit));
});

/* ---------- sorot, label unit terpilih, dan legenda ---------- */
function segarkanDinamis() {
  const g = $("#peta-dinamis");
  if (!g) return;
  let isi = "";
  if (sorotIdx !== null && petaData.features[sorotIdx]) {
    const fitur = petaData.features[sorotIdx];
    const polys = fitur.geometry.type === "MultiPolygon" ? fitur.geometry.coordinates : [fitur.geometry.coordinates];
    let d = "";
    for (const poly of polys) {
      for (const ring of poly) {
        d += "M" + ring.map(t => (t[0] * COS_MID).toFixed(4) + " " + (-t[1]).toFixed(4)).join("L") + "Z";
      }
    }
    isi += `<path d="${d}" fill="#143D2B" fill-opacity="0.18" stroke="#143D2B" stroke-width="3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    const b = batasProyeksiUnit(sorotIdx);
    const fs = (view.w / Math.max(svgPeta.getBoundingClientRect().width, 1)) * 13;
    isi += `<text x="${((b.mxMin + b.mxMaks) / 2).toFixed(3)}" y="${((b.myMin + b.myMaks) / 2).toFixed(3)}" text-anchor="middle" font-size="${fs.toFixed(2)}" font-family="'Plus Jakarta Sans', sans-serif" font-weight="800" fill="#143D2B" stroke="#F3F4EE" stroke-width="${(fs / 5).toFixed(2)}" paint-order="stroke" pointer-events="none">${fitur.properties.nama}</text>`;
  }
  g.innerHTML = isi;
}

/* ---------- form uji tanah ---------- */
$("#form-uji-tanah").addEventListener("submit", (e) => {
  e.preventDefault();
  const g = $("#galat-uji-tanah");
  const nama = $("#ut-nama").value.trim();
  const pH = parseFloat($("#ut-ph").value);
  const n = parseFloat($("#ut-n").value);
  const p = parseFloat($("#ut-p").value);
  const k = parseFloat($("#ut-k").value);
  const tekstur = $("#ut-tekstur").value;
  const luas = parseFloat($("#ut-luas").value);

  const galat = [];
  if (!nama) galat.push("Isi nama lahan.");
  if (!(pH >= 3 && pH <= 9)) galat.push("pH harus di antara 3,0 dan 9,0.");
  if (!(n >= 0.01 && n <= 2)) galat.push("N (%) harus di antara 0,01 dan 2.");
  if (!(p >= 1 && p <= 200)) galat.push("P (ppm) harus di antara 1 dan 200.");
  if (!(k >= 0.01 && k <= 2.5)) galat.push("K (me/100g) harus di antara 0,01 dan 2,5.");
  if (!(luas >= 0.05 && luas <= 10)) galat.push("Luas harus 0,05 sampai 10 ha.");
  if (galat.length) { g.textContent = galat.join(" "); g.hidden = false; return; }
  g.hidden = true;

  state.lahan.push({
    id: idBaru(), nama, sumber: "uji", zona: null,
    pH, n_persen: n, p_ppm: p, k_me100g: k,
    tekstur, luas_ha: luas,
  });
  simpanState(state);
  toast("Hasil uji tanah tersimpan");
  bukaLayar("lahan");
});

/* ---------- rekomendasi ---------- */
function siapkanRekomendasi() {
  if (!lahanTerpilih && state.lahan.length > 0) lahanTerpilih = state.lahan[0].id;
  renderChipLahan();
  $("#catatan-hitung").hidden = false;
}

function renderChipLahan() {
  const w = $("#pilih-lahan");
  if (state.lahan.length === 0) {
    w.innerHTML = `<div class="keadaan-kosong" style="width:100%">Belum ada lahan. <button class="tautan" data-buka="tambah-lahan">Daftarkan lahan</button> terlebih dahulu.</div>`;
    $("#ringkasan-hara").textContent = "";
    return;
  }
  if (!lahanTerpilih || !state.lahan.find(l => l.id === lahanTerpilih)) {
    lahanTerpilih = state.lahan[0].id;
  }
  w.innerHTML = state.lahan.map(l =>
    `<button class="chip-lahan ${l.id === lahanTerpilih ? "aktif" : ""}" data-pilih-lahan="${l.id}" aria-pressed="${l.id === lahanTerpilih}">${l.nama}</button>`
  ).join("");
  tampilkanRingkasanHara();
}

$("#pilih-lahan").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-pilih-lahan]");
  if (!chip) return;
  lahanTerpilih = chip.dataset.pilihLahan;
  renderChipLahan();
});

function tampilkanRingkasanHara() {
  const l = state.lahan.find(t => t.id === lahanTerpilih);
  if (!l) { $("#ringkasan-hara").textContent = ""; return; }
  $("#ringkasan-hara").innerHTML = `pH ${desimal(l.pH)} · N ${desimal(l.n_persen, 2)} · P ${desimal(l.p_ppm)} ppm · K ${desimal(l.k_me100g, 2)} · ${l.tekstur} · luas ${desimal(l.luas_ha)} ha` + (l.sumber === "uji" ? " (dari uji tanah)" : l.sumber === "gambar" ? " (dari gambar peta)" : " (dari unit peta SAFRONS)");
  $("#rk-luas").value = l.luas_ha;
}

$$(".segmen[data-komoditas]").forEach(b => {
  b.addEventListener("click", () => {
    komoditasAktif = b.dataset.komoditas;
    $$(".segmen[data-komoditas]").forEach(t => {
      const aktif = t === b;
      t.classList.toggle("aktif", aktif);
      t.setAttribute("aria-pressed", String(aktif));
    });
    $("#rk-target").value = komoditasAktif === "Padi" ? 6 : 8;
  });
});

$("#tombol-hitung").addEventListener("click", async () => {
  const l = state.lahan.find(t => t.id === lahanTerpilih);
  const g = $("#galat-rekomendasi");
  if (!l) {
    g.textContent = "Pilih lahan terlebih dahulu, atau daftarkan lahan baru.";
    g.hidden = false;
    return;
  }
  const target = parseFloat($("#rk-target").value);
  const luas = parseFloat($("#rk-luas").value);
  const batasTarget = komoditasAktif === "Padi" ? [3, 10] : [3, 13];
  const galat = [];
  if (!(target >= batasTarget[0] && target <= batasTarget[1])) galat.push(`Target hasil ${komoditasAktif.toLowerCase()} harus ${desimal(batasTarget[0])} sampai ${desimal(batasTarget[1])} ton/ha.`);
  if (!(luas >= 0.05 && luas <= 10)) galat.push("Luas petak harus 0,05 sampai 10 ha.");
  if (galat.length) { g.textContent = galat.join(" "); g.hidden = false; return; }
  g.hidden = true;

  const payload = {
    pH: l.pH, n_persen: l.n_persen, p_ppm: l.p_ppm, k_me100g: l.k_me100g,
    tekstur: l.tekstur, komoditas: komoditasAktif,
    target_hasil_t_ha: target, luas_ha: luas,
    musim: $("#rk-musim").value,
  };

  $("#hitung-muat").hidden = false;
  $("#tombol-hitung").disabled = true;
  $("#catatan-hitung").hidden = true;
  try {
    const r = await fetch("/rekomendasi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (r.status === 422) {
      const d = await r.json();
      const pesan = (d.detail && d.detail.pesan ? d.detail.pesan : ["Input tidak layak"]).join(" ");
      lempar(pesan);
    }
    if (!r.ok) throw new Error("server");
    const hasil = await r.json();
    hasilAktif = { payload, hasil };
    tampilkanHasil();
    simpanRiwayat(payload, hasil);
    bukaLayar("hasil");
  } catch (err) {
    if (err && err.pesan) {
      g.textContent = err.pesan;
    } else {
      g.textContent = "Server tidak terjangkau. Periksa koneksi lalu coba lagi. Hasil yang pernah tersimpan tetap aman di riwayat.";
    }
    g.hidden = false;
  } finally {
    $("#hitung-muat").hidden = true;
    $("#tombol-hitung").disabled = false;
  }
});

function lempar(pesan) { const e = new Error("galat-input"); e.pesan = pesan; throw e; }

/* ---------- hasil ---------- */
function tampilkanHasil() {
  const { hasil } = hasilAktif;
  const badge = $("#badge-keyakinan");
  const persen = Math.round(hasil.keyakinan * 100);
  const kelas = hasil.kategori_keyakinan === "tinggi" ? "badge-tinggi" : hasil.kategori_keyakinan === "sedang" ? "badge-sedang" : "badge-rendah";
  const kata = hasil.kategori_keyakinan === "tinggi" ? "Yakin" : hasil.kategori_keyakinan === "sedang" ? "Cukup yakin" : "Tidak yakin";
  badge.textContent = `Keyakinan ${persen}% (${kata})`;
  badge.className = "badge-keyakinan " + kelas;

  const w = $("#isi-hasil");
  let isi = "";

  if (!hasil.tampilkan_angka) {
    isi += `
      <div class="kartu">
        <p class="label-kecil">MENGAPA ANGKA TIDAK DITAMPILKAN</p>
        <p style="font-size:14px">${hasil.peringatan[0]}</p>
        <p class="teks-abu" style="margin-top:8px">Rentang aman ${hasilAktif.payload.komoditas.toLowerCase()} menurut tabel resmi: N ${hasil.rentang_aman_kg_ha.N[0]} sampai ${hasil.rentang_aman_kg_ha.N[1]}, P ${hasil.rentang_aman_kg_ha.P[0]} sampai ${hasil.rentang_aman_kg_ha.P[1]}, K ${hasil.rentang_aman_kg_ha.K[0]} sampai ${hasil.rentang_aman_kg_ha.K[1]} kg/ha.</p>
      </div>`;
  } else {
    const d = hasil.dosis_kg_ha;
    const r = hasil.rentang_aman_kg_ha;
    isi += `
      <div class="tiga-dosis">
        <div class="kartu-dosis"><div class="unsur">N (UREA)</div><div class="angka">${d.N}</div><div class="satuan">kg/ha</div><div class="rentang">rentang ${r.N[0]} sampai ${r.N[1]}</div></div>
        <div class="kartu-dosis"><div class="unsur">P (SP-36)</div><div class="angka">${d.P}</div><div class="satuan">kg/ha</div><div class="rentang">rentang ${r.P[0]} sampai ${r.P[1]}</div></div>
        <div class="kartu-dosis"><div class="unsur">K (KCl)</div><div class="angka">${d.K}</div><div class="satuan">kg/ha</div><div class="rentang">rentang ${r.K[0]} sampai ${r.K[1]}</div></div>
      </div>

      <div class="kartu">
        <p class="label-kecil">KEBUTUHAN PUPUK PER PETAK (${desimal(hasilAktif.payload.luas_ha)} ha)</p>
        <div id="isi-kebutuhan"></div>
        <div class="baris-biaya"><span class="teks-abu">Estimasi biaya</span><span class="angka-biaya" id="angka-biaya"></span></div>
      </div>

      <div class="kartu">
        <p class="label-kecil">PAKET SESUAI MODAL</p>
        <div class="tersegmentasi tiga" id="segmen-paket" role="radiogroup" aria-label="Paket pemupukan">
          <button type="button" class="segmen ${paketAktif === "hemat" ? "aktif" : ""}" data-paket="hemat">Hemat</button>
          <button type="button" class="segmen ${paketAktif === "standar" ? "aktif" : ""}" data-paket="standar">Standar</button>
          <button type="button" class="segmen ${paketAktif === "optimal" ? "aktif" : ""}" data-paket="optimal">Optimal</button>
        </div>
        <p class="teks-abu" id="catatan-paket"></p>
      </div>`;
  }

  isi += `
      <div class="kartu">
        <p class="label-kecil">PENJELASAN SEDERHANA</p>
        <p style="font-size:14px">${hasil.penjelasan}</p>
        <div style="margin-top:8px">${chipHaraDariHasil(hasil.status_hara)}</div>
      </div>`;

  const daftarPeringatan = hasil.tampilkan_angka ? hasil.peringatan : hasil.peringatan.slice(1);
  if (daftarPeringatan.length > 0) {
    isi += daftarPeringatan.map(p => `
      <div class="peringatan-kotak">
        <svg viewBox="0 0 24 24" class="ikon" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v4m0 3v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <span>${p}</span>
      </div>`).join("");
  }

  isi += `
      <div class="disclaimer-kotak">
        <svg viewBox="0 0 24 24" class="ikon" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8h.01M12 11v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <span>${hasil.disclaimer}</span>
      </div>
      <button class="tombol utama lebar" id="kirim-penyuluh">Kirim ke Penyuluh untuk Verifikasi</button>
      <button class="tombol garis lebar" data-buka="riwayat">Lihat Riwayat</button>`;

  w.innerHTML = isi;

  if (hasil.tampilkan_angka) {
    renderPaket(paketAktif);
    $("#segmen-paket").addEventListener("click", (e) => {
      const seg = e.target.closest("[data-paket]");
      if (!seg) return;
      paketAktif = seg.dataset.paket;
      $$("#segmen-paket .segmen").forEach(t => t.classList.toggle("aktif", t.dataset.paket === paketAktif));
      renderPaket(paketAktif);
    });
  }

  $("#kirim-penyuluh").addEventListener("click", kirimKePenyuluh);
}

function chipHaraDariHasil(status) {
  return `
    <span class="chip-hara ${kelasChip(status.N)}">N ${status.N}</span>
    <span class="chip-hara ${kelasChip(status.P)}">P ${status.P}</span>
    <span class="chip-hara ${kelasChip(status.K)}">K ${status.K}</span>`;
}

function renderPaket(nama) {
  const paket = hasilAktif.hasil.paket[nama];
  const keb = paket.kebutuhan_petak_kg;
  $("#isi-kebutuhan").innerHTML = `
    <table class="tabel-kebutuhan">
      <tr><td>Urea</td><td>${keb.Urea} kg</td></tr>
      <tr><td>SP-36</td><td>${keb.SP36} kg</td></tr>
      <tr><td>KCl</td><td>${keb.KCl} kg</td></tr>
    </table>`;
  $("#angka-biaya").textContent = formatRp(paket.estimasi_biaya_idr);
  $("#catatan-paket").textContent = paket.catatan;
}

function simpanRiwayat(payload, hasil) {
  const l = state.lahan.find(t => t.id === lahanTerpilih);
  state.riwayat.unshift({
    id: idBaru(),
    tanggal: hariIni(),
    lahanId: l ? l.id : null,
    namaLahan: l ? l.nama : "Lahan tanpa nama",
    payload, hasil,
    statusVerifikasi: "menunggu",
    catatanPenyuluh: "",
  });
  if (state.riwayat.length > 50) state.riwayat.pop();
  simpanState(state);
}

function kirimKePenyuluh() {
  const entri = state.riwayat.find(r => r.payload === hasilAktif.payload);
  if (entri) {
    entri.statusVerifikasi = "menunggu";
    simpanState(state);
  }
  toast("Rekomendasi dikirim ke penyuluh (mode demo, tersimpan di perangkat)");
  renderVerifikasi();
}

/* ---------- riwayat ---------- */
function renderRiwayat() {
  const w = $("#daftar-riwayat");
  if (state.riwayat.length === 0) {
    w.innerHTML = `<div class="keadaan-kosong">Belum ada rekomendasi tersimpan. Hasil perhitungan otomatis masuk ke sini.</div>`;
    return;
  }
  w.innerHTML = state.riwayat.map(r => {
    const h = r.hasil;
    const angka = h.tampilkan_angka
      ? `N ${h.dosis_kg_ha.N} · P ${h.dosis_kg_ha.P} · K ${h.dosis_kg_ha.K} kg/ha` + (h.estimasi_biaya_idr ? ` · ${formatRp(h.estimasi_biaya_idr)}` : "")
      : "Angka tidak ditampilkan oleh sistem";
    return `
      <div class="baris-riwayat">
        <div class="kepala-riwayat">
          <strong>${r.namaLahan}</strong>
          <span class="tanggal-riwayat">${r.tanggal}</span>
        </div>
        <p class="isi-riwayat">${r.payload.komoditas} · target ${desimal(r.payload.target_hasil_t_ha)} t/ha · ${angka}</p>
        ${badgeVerifikasi(r.statusVerifikasi)}
        ${r.catatanPenyuluh ? `<p class="teks-abu" style="margin-top:6px">Catatan penyuluh: ${r.catatanPenyuluh}</p>` : ""}
      </div>`;
  }).join("");
}

/* ---------- penyuluhan ---------- */
function renderVerifikasi() {
  const w = $("#daftar-verifikasi");
  const menunggu = state.riwayat.filter(r => r.statusVerifikasi === "menunggu");
  if (menunggu.length === 0) {
    w.innerHTML = `<div class="keadaan-kosong">Tidak ada permintaan verifikasi. Hasil yang dikirim ke penyuluh muncul di sini.</div>`;
    return;
  }
  w.innerHTML = `<div class="baris-verifikasi">` + menunggu.map(r => `
    <div class="baris-riwayat">
      <div class="kepala-riwayat">
        <strong>${r.namaLahan}</strong>
        <span class="tanggal-riwayat">${r.tanggal}</span>
      </div>
      <p class="isi-riwayat">${r.payload.komoditas} · N ${r.hasil.dosis_kg_ha ? r.hasil.dosis_kg_ha.N : "-"} · P ${r.hasil.dosis_kg_ha ? r.hasil.dosis_kg_ha.P : "-"} · K ${r.hasil.dosis_kg_ha ? r.hasil.dosis_kg_ha.K : "-"}</p>
      <div class="dua-kolom" style="margin-top:8px">
        <button class="tombol utama kecil" data-setujui="${r.id}">Setujui</button>
        <button class="tombol bahaya kecil" data-koreksi="${r.id}">Minta Koreksi</button>
      </div>
    </div>`).join("") + `</div>`;
}

$("#daftar-verifikasi").addEventListener("click", (e) => {
  const setuju = e.target.closest("[data-setujui]");
  const koreksi = e.target.closest("[data-koreksi]");
  if (setuju || koreksi) {
    const id = setuju ? setuju.dataset.setujui : koreksi.dataset.koreksi;
    const entri = state.riwayat.find(r => r.id === id);
    if (entri) {
      entri.statusVerifikasi = setuju ? "disetujui" : "koreksi";
      entri.catatanPenyuluh = setuju ? "" : "Ditinjau penyuluh pada demo, silakan sesuaikan di lapangan.";
      simpanState(state);
      toast(setuju ? "Rekomendasi disetujui" : "Diminta koreksi");
      renderVerifikasi();
    }
  }
});

/* ---------- profil ---------- */
function renderProfil() {
  $("#pf-nama").value = state.nama || "";
  $("#pf-optout").checked = !state.optoutModel;
  const w = $("#profil-model");
  fetch("/model/info").then(r => r.json()).then(m => {
    w.innerHTML = `
      <p>Model: <strong>Random Forest Regressor</strong>, dilatih dari ${Number(m.n_data).toLocaleString("id-ID")} baris data proxy tabel resmi.</p>
      <div class="baris-metrik"><span>Agreement, uji silang 5-fold</span><strong>${String(m.cv.agreement_persen).replace(".", ",")} persen</strong></div>
      <div class="baris-metrik"><span>Agreement, data uji terpisah 20 persen</span><strong>${String(m.holdout.agreement_persen).replace(".", ",")} persen</strong></div>
      <div class="baris-metrik"><span>MAE per unsur</span><strong>N ${desimal(m.cv.mae_kg.Dosis_N)} · P ${desimal(m.cv.mae_kg.Dosis_P)} · K ${desimal(m.cv.mae_kg.Dosis_K)} kg/ha</strong></div>`;
  }).catch(() => {
    w.textContent = "Metrik model tidak terjangkau saat ini.";
  });
}

$("#pf-nama").addEventListener("change", (e) => {
  state.nama = e.target.value.trim();
  simpanState(state);
  toast("Nama tersimpan");
});

$("#pf-optout").addEventListener("change", (e) => {
  state.optoutModel = !e.target.checked;
  simpanState(state);
  toast(e.target.checked ? "Data boleh dipakai memperbaiki model" : "Data tidak dipakai memperbaiki model (rekomendasi pribadi tetap jalan)");
});

$("#pf-hapus").addEventListener("click", () => {
  if (!confirm("Hapus semua lahan, riwayat, dan verifikasi di perangkat ini?")) return;
  state = stateBawaan();
  state.consent = true;
  simpanState(state);
  toast("Semua data Anda dihapus");
  bukaLayar("beranda");
});

/* ---------- status jaringan ---------- */
function perbaruiJaringan() {
  const el = $("#status-jaringan");
  const ok = navigator.onLine;
  el.textContent = ok ? "Online" : "Offline";
  el.className = "jaringan " + (ok ? "jaringan-ok" : "jaringan-gagal");
}
window.addEventListener("online", perbaruiJaringan);
window.addEventListener("offline", () => { perbaruiJaringan(); toast("Koneksi terputus. Coba hitung ulang setelah kembali.", true); });

/* ---------- mulai ---------- */
perbaruiJaringan();
bukaLayar(state.consent ? "beranda" : "splash");
