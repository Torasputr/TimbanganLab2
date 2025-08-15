// ================== CONFIG & STATE ==================
const BASE_URL = "http://localhost:5000";
const ENDPOINT = {
  formulas: `${BASE_URL}/formulas`,
  bahan: `${BASE_URL}/bahan`,
  // plan: `${BASE_URL}/weigh/plan`, // <-- tinggal aktifkan kalau endpoint siap
};

let selectedFormula = null; // { id, nama }
const selectedBahan = new Map(); // id -> { id, nama }

// ================== DOM HELPERS ==================
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

// ================== FORMULAS (SINGLE SELECT) ==================
async function loadFormulas() {
  const list = $("#formula-list");
  if (!list) return;
  list.innerHTML = `<li class="list-group-item text-muted">Memuat...</li>`;

  try {
    const res = await fetch(ENDPOINT.formulas);
    const data = await res.json();

    list.innerHTML = "";
    if (!Array.isArray(data) || data.length === 0) {
      list.innerHTML = `<li class="list-group-item text-muted">Belum ada formula</li>`;
      return;
    }

    const frag = document.createDocumentFragment();
    data.forEach((f) => {
      const li = document.createElement("li");
      li.className =
        "list-group-item d-flex justify-content-between align-items-center selectable";
      li.dataset.id = f.id;
      li.dataset.nama = f.nama;
      li.innerHTML = `<span class="truncate-1">${f.nama}</span>`;
      frag.appendChild(li);
    });
    list.appendChild(frag);
  } catch {
    list.innerHTML = `<li class="list-group-item text-danger">Gagal memuat formula</li>`;
  }
}

function selectFormulaByLi(li) {
  const list = $("#formula-list");
  if (!list) return;

  // clear active lama
  $$(".list-group-item.active", list).forEach((el) =>
    el.classList.remove("active")
  );
  // set active baru
  li.classList.add("active");

  // simpan state
  selectedFormula = { id: Number(li.dataset.id), nama: li.dataset.nama };

  // tampilkan label kecil (jika ada)
  const label = $("#selected-formula-label");
  if (label) label.textContent = selectedFormula.nama;

  // broadcast supaya panel kanan/tombol lain bisa denger
  window.dispatchEvent(
    new CustomEvent("formula:selected", { detail: selectedFormula })
  );
}

function bindFormulaEvents() {
  const list = $("#formula-list");
  if (!list) return;

  // delegation: klik di dalam list
  list.addEventListener("click", (e) => {
    const li = e.target.closest(".list-group-item.selectable");
    if (!li || !list.contains(li)) return;
    selectFormulaByLi(li);
  });
}

// ================== BAHAN (MULTI SELECT) ==================
async function loadBahan() {
  const list = $("#bahan-list");
  if (!list) return;
  list.innerHTML = `<li class="list-group-item text-muted">Memuat...</li>`;

  try {
    const res = await fetch(ENDPOINT.bahan);
    const data = await res.json();

    list.innerHTML = "";
    if (!Array.isArray(data) || data.length === 0) {
      list.innerHTML = `<li class="list-group-item text-muted">Belum ada bahan</li>`;
      return;
    }

    const frag = document.createDocumentFragment();
    data.forEach((b) => {
      const li = document.createElement("li");
      li.className =
        "list-group-item d-flex justify-content-between align-items-center selectable";
      li.dataset.id = b.id;
      li.dataset.nama = b.nama;
      li.innerHTML = `
        <div class="d-flex align-items-center">
          <input type="checkbox" class="form-check-input me-2 bahan-check" />
          <span class="truncate-1">${b.nama}</span>
        </div>
      `;
      frag.appendChild(li);
    });
    list.appendChild(frag);

    // reset state pilihan (biar sinkron tiap reload)
    selectedBahan.clear();
    updateBahanSelectedCount();
    broadcastBahanChanged();
  } catch {
    list.innerHTML = `<li class="list-group-item text-danger">Gagal memuat bahan</li>`;
  }
}

function toggleBahan(li, checked) {
  const id = Number(li.dataset.id);
  const row = { id, nama: li.dataset.nama };

  if (checked) {
    li.classList.add("active");
    selectedBahan.set(id, row);
  } else {
    li.classList.remove("active");
    selectedBahan.delete(id);
  }
  updateBahanSelectedCount();
  broadcastBahanChanged();
}

function updateBahanSelectedCount() {
  const el = $("#bahan-selected-count");
  if (el) el.textContent = String(selectedBahan.size);
}

function broadcastBahanChanged() {
  window.dispatchEvent(
    new CustomEvent("bahan:changed", {
      detail: Array.from(selectedBahan.values()),
    })
  );
}

function bindBahanEvents() {
  const list = $("#bahan-list");
  if (!list) return;

  // delegation: klik item = toggle checkbox
  list.addEventListener("click", (e) => {
    const li = e.target.closest(".list-group-item.selectable");
    if (!li || !list.contains(li)) return;
    const check = li.querySelector(".bahan-check");
    if (!check) return;

    if (e.target === check) {
      toggleBahan(li, check.checked);
    } else {
      check.checked = !check.checked;
      toggleBahan(li, check.checked);
    }
  });

  // Select All
  $("#btn-bahan-select-all")?.addEventListener("click", () => {
    $$("#bahan-list .list-group-item").forEach((li) => {
      const check = li.querySelector(".bahan-check");
      if (check && !check.checked) {
        check.checked = true;
        toggleBahan(li, true);
      }
    });
  });

  // Clear
  $("#btn-bahan-clear")?.addEventListener("click", () => {
    $$("#bahan-list .list-group-item").forEach((li) => {
      const check = li.querySelector(".bahan-check");
      if (check && check.checked) {
        check.checked = false;
        toggleBahan(li, false);
      }
    });
  });
}

// ================== PANEL KANAN: INPUT BOX BEBAN ==================
function renderWeighBoxes() {
  const wrap = $("#weigh-boxes");
  if (!wrap) return;

  const bahan = Array.from(selectedBahan.values());

  if (bahan.length === 0) {
    wrap.innerHTML = `<div class="text-muted">Pilih bahan di panel kiri untuk memulai.</div>`;
    updateWeighTotalBox(0);
    return;
  }

  // simpan nilai lama (supaya tidak hilang saat re-render)
  const prev = new Map();
  wrap.querySelectorAll(".weigh-row").forEach((row) => {
    const id = Number(row.dataset.id);
    const val = row.querySelector(".weigh-input")?.value.trim() || "";
    prev.set(id, val);
  });

  const frag = document.createDocumentFragment();
  bahan.forEach((b) => {
    const row = document.createElement("div");
    row.className = "weigh-row d-flex flex-column gap-2";
    row.dataset.id = b.id;

    row.innerHTML = `
      <div class="d-flex justify-content-between align-items-center">
        <div class="weigh-name truncate-1">${b.nama}</div>
        <div class="d-flex gap-2 align-items-center">
          <div class="input-group input-group-sm weigh-input-group">
            <input
              type="number"
              class="form-control weigh-input"
              inputmode="decimal"
              step="0.001"
              min="0"
              placeholder="0.000"
              aria-label="Beban mg untuk ${b.nama}"
            />
            <span class="input-group-text">mg</span>
          </div>
          <input
            class="form-control form-control-sm weigh-pct"
            value="0.00%"
            aria-label="Persen ${b.nama}"
            readonly
            tabindex="-1"
          />
        </div>
      </div>
    `;

    // kembalikan nilai lama jika ada
    const input = row.querySelector(".weigh-input");
    if (prev.has(b.id)) input.value = prev.get(b.id);

    frag.appendChild(row);
  });

  wrap.innerHTML = "";
  wrap.appendChild(frag);

  // bind event lokal untuk input
  bindWeighBoxEvents();
  recalcWeighBoxes();
}

function bindWeighBoxEvents() {
  const wrap = $("#weigh-boxes");
  if (!wrap) return;

  // input → hitung ulang
  wrap.addEventListener("input", (e) => {
    if (e.target && e.target.classList.contains("weigh-input")) {
      recalcWeighBoxes();
    }
  });

  // blur → normalisasi 3 desimal
  wrap.addEventListener(
    "blur",
    (e) => {
      if (e.target && e.target.classList.contains("weigh-input")) {
        const v = e.target.value.trim();
        if (v === "") return;
        const num = Number(v);
        e.target.value = Number.isFinite(num) ? num.toFixed(3) : "";
      }
    },
    true
  );

  // tombol global
  $("#btn-clear-weights")?.addEventListener("click", () => {
    wrap.querySelectorAll(".weigh-input").forEach((inp) => (inp.value = ""));
    recalcWeighBoxes();
  });

  $("#btn-save-weights")?.addEventListener("click", async () => {
    const f = selectedFormula;
    const bahan = Array.from(selectedBahan.values());
    if (!f)
      return (
        window.appModal?.warn?.("Pilih formula terlebih dahulu.", "Validasi") ||
        alert("Pilih formula terlebih dahulu.")
      );
    if (bahan.length === 0)
      return (
        window.appModal?.warn?.("Pilih minimal satu bahan.", "Validasi") ||
        alert("Pilih minimal satu bahan.")
      );

    const items = getWeighBoxValues().filter((x) => x.mg > 0);
    if (items.length === 0)
      return (
        window.appModal?.warn?.("Semua beban masih kosong.", "Validasi") ||
        alert("Semua beban masih kosong.")
      );

    const totalMg = items.reduce((s, r) => s + r.mg, 0);
    const payload = {
      formula_id: f.id,
      total_target_mg: Number(totalMg.toFixed(3)),
      items: items.map((r) => ({
        id: r.id,
        nama: r.nama,
        mg: Number(r.mg.toFixed(3)),
        persen: Number(((r.mg / totalMg) * 100).toFixed(2)),
      })),
    };

    // Kirim ke backend (aktifkan saat endpoint ada)
    // const res = await fetch(ENDPOINT.plan, {
    //   method: "POST",
    //   headers: { "Content-Type": "application/json" },
    //   body: JSON.stringify(payload),
    // });
    // const data = await res.json();
    // if (!res.ok) throw new Error(data?.error || "Gagal menyimpan rencana.");

    console.log("PAYLOAD RENCANA:", payload);
    window.appModal?.success?.(
      "Rencana beban tersimpan (cek console).",
      "Berhasil"
    ) || alert("Rencana beban tersimpan (cek console).");
  });
}

function getWeighBoxValues() {
  const rows = Array.from(document.querySelectorAll("#weigh-boxes .weigh-row"));
  return rows.map((row) => {
    const id = Number(row.dataset.id);
    const nama = row.querySelector(".weigh-name")?.innerText?.trim() || "";
    const v = row.querySelector(".weigh-input")?.value?.trim() || "";
    const mg = v === "" ? 0 : Number(v);
    return { id, nama, mg: Number.isFinite(mg) ? mg : 0 };
  });
}

function recalcWeighBoxes() {
  const values = getWeighBoxValues();
  const total = values.reduce((s, it) => s + (it.mg > 0 ? it.mg : 0), 0);

  const rows = $$("#weigh-boxes .weigh-row");
  values.forEach((it, i) => {
    const pctEl = rows[i].querySelector(".weigh-pct");
    const pct = total > 0 ? (it.mg / total) * 100 : 0;
    if (pctEl) pctEl.value = `${pct.toFixed(2)}%`;
  });

  updateWeighTotalBox(total);
  renderWeighSummaryCard(); // <<— tambah ini
}

function updateWeighTotalBox(totalMg) {
  const totalEl = $("#weigh-total-mg");
  if (totalEl) totalEl.textContent = Number(totalMg || 0).toFixed(3);
}

// ====== SUMMARY CARD (pakai template) ======
function renderWeighSummaryCard() {
  const wrap = document.getElementById("weigh-summary");
  if (!wrap) return;

  const tplCard = document.getElementById("tpl-formula-card");
  const tplLine = document.getElementById("tpl-ingredient-line");

  // data sumber: formula terpilih + nilai input beban saat ini
  const f = selectedFormula;
  const items = getWeighBoxValues().filter((x) => x.mg > 0); // hanya yang > 0 mg
  const total = items.reduce((s, r) => s + r.mg, 0);

  // kalau belum ada bahan terpilih / belum ada input, kosongin summary
  if (!tplCard || !tplLine || items.length === 0) {
    wrap.innerHTML = "";
    return;
  }

  // clone card
  const node = tplCard.content.cloneNode(true);
  const titleEl = node.querySelector("[data-title]");
  const listEl = node.querySelector("[data-ingredients]");
  const btn = node.querySelector('[data-action="timbang"]');

  titleEl.textContent = f ? f.nama : "-";

  // isi baris bahan
  listEl.innerHTML = "";
  items.forEach((it) => {
    const line = tplLine.content.cloneNode(true);
    const nameEl = line.querySelector("[data-name]");
    const rightEl = line.querySelector("[data-right]");

    const pct = total > 0 ? (it.mg / total) * 100 : 0;
    nameEl.textContent = it.nama;
    rightEl.textContent = `${it.mg.toFixed(3)} mg  ${pct.toFixed(2)}%`;

    listEl.appendChild(line);
  });

  // di atas file (kalau perlu)
  const PENIMBANGAN_URL = "./penimbangan.html"; // sesuaikan path

  btn.addEventListener("click", async () => {
    const f = selectedFormula;
    const items = getWeighBoxValues().filter((x) => x.mg > 0);

    if (!f) {
      return (
        window.appModal?.warn?.("Pilih formula terlebih dahulu.", "Validasi") ||
        alert("Pilih formula terlebih dahulu.")
      );
    }

    // Pure session: wajib ada minimal satu beban bahan
    if (items.length === 0) {
      return (
        window.appModal?.warn?.(
          "Isi minimal satu beban bahan dulu.",
          "Validasi"
        ) || alert("Isi minimal satu beban bahan dulu.")
      );
    }

    const total = items.reduce((s, r) => s + r.mg, 0);

    // payload rencana sesi (disimpan di sessionStorage)
    const plan = {
      session_id: Date.now(), // ID sederhana berbasis timestamp
      formula_id: f.id,
      formula_nama: f.nama,
      total_target_mg: Number(total.toFixed(3)),
      items: items.map((r) => ({
        id: r.id,
        nama: r.nama,
        mg: Number(r.mg.toFixed(3)),
        persen: Number(((r.mg / total) * 100).toFixed(2)),
      })),
      created_at: new Date().toISOString(),
    };

    // Simpan ke session
    sessionStorage.setItem("weighPlan", JSON.stringify(plan));
    // (opsional) simpan salinan terakhir untuk fitur "lanjutkan"
    sessionStorage.setItem("weighPlan_last", JSON.stringify(plan));

    // Redirect tanpa query params
    window.location.href = PENIMBANGAN_URL;
  });

  // render ke DOM
  wrap.innerHTML = "";
  wrap.appendChild(node);
}

// ================== INIT ==================
document.addEventListener("DOMContentLoaded", () => {
  bindFormulaEvents();
  bindBahanEvents();
  loadFormulas();
  loadBahan();

  // sinkron panel kanan saat bahan berubah
  ["bahan:changed", "formula:selected"].forEach((evt) => {
    window.addEventListener(evt, () => {
      renderWeighBoxes();
      renderWeighSummaryCard();
    });
  });

  renderWeighBoxes();
  renderWeighSummaryCard();
});
