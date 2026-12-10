# -*- coding: utf-8 -*-
"""Audit overflow dan kerapian UI PupukPintar.

Membuka tiap layar pada lebar ponsel (390 px) dan desktop (1366 px),
mengisi data uji (termasuk nama lahan panjang), lalu melaporkan:
  - lebar gulir dokumen vs viewport (indikasi overflow horizontal)
  - elemen yang melewati batas kanan/kiri viewport

Jalankan: python tests/audit_ui.py  (server hidup di port 8000)
"""

import json
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KELUAR = os.path.join(ROOT, "tests", "audit_keluar")
os.makedirs(KELUAR, exist_ok=True)

STATE = {
    "consent": True,
    "optoutModel": True,
    "nama": "",
    "lahan": [
        {"id": "uji1", "nama": "nama lahan yang amat sangat panjang banget sekali untuk sebuah petak sawah",
         "sumber": "peta", "zona": "Barong Tongkak", "pH": 5.44, "n_persen": 0.3,
         "p_ppm": 18.0, "k_me100g": 1.0, "tekstur": "Lempung Liat", "luas_ha": 2.0},
        {"id": "uji2", "nama": "Sawah Belakang", "sumber": "uji", "zona": None,
         "pH": 5.8, "n_persen": 0.35, "p_ppm": 8.0, "k_me100g": 0.18,
         "tekstur": "Lempung", "luas_ha": 0.75},
        {"id": "uji3", "nama": "a", "sumber": "peta", "zona": "Bukit Balang",
         "pH": 4.77, "n_persen": 0.3, "p_ppm": 90.0, "k_me100g": 0.6,
         "tekstur": "Lempung Liat", "luas_ha": 0.75},
    ],
    "riwayat": [],
}

LAYAR = ["beranda", "lahan", "tambah-lahan", "peta", "uji-tanah",
         "rekomendasi", "penyuluhan", "profil"]


def audit_lebar(hal, label):
    return hal.evaluate("""(label) => {
      const vw = document.documentElement.clientWidth;
      const dok = document.documentElement.scrollWidth;
      const nakal = [];
      for (const el of document.querySelectorAll('.bingkai *')) {
        if (el.offsetParent === null) continue;
        if (el.closest('svg')) continue; /* anak SVG terpotong viewBox, bukan overflow nyata */
        const r = el.getBoundingClientRect();
        if (r.width === 0) continue;
        if (r.right > vw + 1 || r.left < -1) {
          nakal.push({
            unsur: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string'
              ? '.' + el.className.split(' ').slice(0, 2).join('.') : ''),
            kiri: Math.round(r.left), kanan: Math.round(r.right), lebarViewport: vw,
          });
        }
      }
      return { layar: label, lebarDokumen: dok, lebarViewport: vw,
               overflow: dok > vw + 1, jumlahNakal: nakal.length, nakal: nakal.slice(0, 6) };
    }""", label)


def jalankan():
    temuan = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for lebar, tinggi, nama_perangkat in [(390, 844, "ponsel"), (1366, 900, "desktop")]:
            konteks = browser.new_context(
                viewport={"width": lebar, "height": tinggi},
                device_scale_factor=2 if nama_perangkat == "ponsel" else 1,
            )
            hal = konteks.new_page()
            galat_konsol = []
            hal.on("console", lambda m: galat_konsol.append(m.text) if m.type == "error" else None)
            hal.goto("http://127.0.0.1:8000")
            hal.evaluate("s => localStorage.setItem('pp_state_v1', JSON.stringify(s))", STATE)
            hal.reload()

            for nama in LAYAR:
                hal.evaluate("n => window.bukaLayar && bukaLayar(n)", nama)
                hal.wait_for_timeout(900 if nama == "peta" else 250)
                if nama == "peta":
                    # pilih satu unit agar kartu detail unit tampil
                    try:
                        hal.evaluate("window.__ppPeta && aturView(-6.6, 106.8, 0.12)")
                        titik = hal.evaluate("window.__ppPeta.latlngKeKlien(-6.6, 106.8)")
                        hal.mouse.click(titik["x"], titik["y"])
                        hal.wait_for_timeout(400)
                    except Exception as e:
                        print("peta interaksi gagal:", e)
                has = audit_lebar(hal, "%s/%s" % (nama_perangkat, nama))
                if has["overflow"] or has["jumlahNakal"]:
                    temuan.append(has)
                hal.screenshot(path=os.path.join(
                    KELUAR, "%s-%s.png" % (nama_perangkat, nama)),
                    full_page=False)
            if galat_konsol:
                print("GALAT KONSOL:", galat_konsol[:3])
            konteks.close()
        browser.close()

    if not temuan:
        print("BERSIH: tidak ada overflow horizontal di layar mana pun")
    else:
        print(json.dumps(temuan, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    sys.exit(jalankan())
