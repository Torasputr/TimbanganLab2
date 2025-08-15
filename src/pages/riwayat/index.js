// helper
const $ = (id) => document.getElementById(id);

document.addEventListener("DOMContentLoaded", () => {
  const search = $("search");
  const info = $("info");
  const tbody = $("tbody");
  const empty = $("empty");
  const btnMore = $("load-more");

  let q = "";
  let page = 0;
  const PAGE_SIZE = 20;
  let loading = false;
  let noMore = false;

  // events
  let t;
  search.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(() => {
      q = search.value.trim();
      resetAndLoad();
    }, 300);
  });
  btnMore.addEventListener("click", () => loadNext());

  // init
  resetAndLoad();

  function resetAndLoad() {
    page = 0;
    noMore = false;
    tbody.innerHTML = "";
    empty.classList.add("d-none");
    loadNext(true);
  }

  async function loadNext(showLoading = false) {
    if (loading || noMore) return;
    loading = true;
    if (showLoading) {
      info.classList.remove("d-none");
      info.textContent = "Memuat…";
    }

    try {
      const data = await fetchSessions(q, PAGE_SIZE, page * PAGE_SIZE);
      if (!Array.isArray(data) || data.length === 0) {
        if (page === 0) empty.classList.remove("d-none");
        noMore = true;
        return;
      }
      renderRows(data, page * PAGE_SIZE);
      page += 1;
    } catch (e) {
      console.error(e);
      if (page === 0) empty.classList.remove("d-none");
    } finally {
      loading = false;
      info.classList.add("d-none");
    }
  }

  async function fetchSessions(search, limit, offset) {
    const url = new URL("http://localhost:5000/weigh/sessions");
    if (search) url.searchParams.set("search", search);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("offset", String(offset));
    const r = await fetch(url.toString());
    const j = await r.json();
    if (!r.ok) throw new Error(j?.error || r.statusText);
    return j;
  }

  function renderRows(list, startIndex) {
    list.forEach((s, i) => {
      const idx = startIndex + i + 1;
      const tr = document.createElement("tr");
      const diff =
        Number(s.total_actual_mg ?? 0) - Number(s.total_target_mg ?? 0);

      tr.innerHTML = `
        <td>${idx}</td>
        <td>${fmtDate(s.ended_at || s.started_at || s.created_at)}</td>
        <td>${escapeHtml(s.formula_nama ?? "(?)")}</td>
        <td class="text-end">${num(s.total_target_mg)}</td>
        <td class="text-end">${num(s.total_actual_mg)}</td>
        <td class="text-end ${diffClass(diff)}">${num(diff)}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary" data-view data-id="${
            s.id
          }">Detail</button>
        </td>
      `;
      tbody.appendChild(tr);

      // baris collapse buat detail
      const tr2 = document.createElement("tr");
      tr2.className = "collapse";
      tr2.id = `detail-${s.id}`;
      tr2.innerHTML = `<td colspan="7" class="bg-light">
        <div class="p-3 small text-muted">Memuat detail…</div>
      </td>`;
      tbody.appendChild(tr2);
    });

    // bind buttons
    tbody.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = Number(btn.dataset.id);
        const row = document.getElementById(`detail-${id}`);
        if (!row) return;

        const isShown = row.classList.contains("show");
        // tutup semua yang lain biar rapi
        tbody
          .querySelectorAll("tr.collapse.show")
          .forEach((el) => el.classList.remove("show"));
        if (isShown) return; // kalau udah kebuka, klik lagi akan menutup (handled di atas)

        // load detail
        try {
          row.querySelector(
            "td"
          ).innerHTML = `<div class="p-3 small text-muted">Memuat detail…</div>`;
          const detail = await fetchDetail(id);
          row.querySelector("td").innerHTML = renderDetail(detail);
          row.classList.add("show");
        } catch (e) {
          console.error(e);
          row.querySelector(
            "td"
          ).innerHTML = `<div class="p-3 text-danger small">Gagal memuat detail</div>`;
          row.classList.add("show");
        }
      });
    });
  }

  async function fetchDetail(id) {
    const r = await fetch(`http://localhost:5000/weigh/sessions/${id}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j?.error || r.statusText);
    return j;
  }

  function renderDetail(d) {
    const steps = Array.isArray(d.steps) ? d.steps : [];
    const items = steps
      .map(
        (s) => `
      <tr>
        <td class="text-center">${s.step_index}</td>
        <td>${escapeHtml(s.ingredient ?? "-")}</td>
        <td class="text-end">${num(s.target_mg)}</td>
        <td class="text-end">${num(s.actual_mg)}</td>
        <td class="text-end ${diffClass(
          (s.actual_mg ?? 0) - (s.target_mg ?? 0)
        )}">
          ${num((s.actual_mg ?? 0) - (s.target_mg ?? 0))}
        </td>
        <td class="text-nowrap">${fmtDate(s.completed_at)}</td>
      </tr>
    `
      )
      .join("");

    const head = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <div><b>Formula:</b> ${escapeHtml(d.formula_nama ?? "(?)")}</div>
        <div class="small text-muted">
          ${fmtDate(d.started_at)} – ${fmtDate(d.ended_at)}
        </div>
      </div>
    `;

    return `
      <div class="p-3">
        ${head}
        <div class="table-responsive">
          <table class="table table-sm align-middle">
            <thead>
              <tr>
                <th style="width:64px;" class="text-center">#</th>
                <th>Bahan</th>
                <th class="text-end" style="width:140px;">Target (mg)</th>
                <th class="text-end" style="width:140px;">Aktual (mg)</th>
                <th class="text-end" style="width:120px;">Selisih</th>
                <th style="width:180px;">Selesai</th>
              </tr>
            </thead>
            <tbody>
              ${
                items ||
                '<tr><td colspan="6" class="text-muted small">Tidak ada data langkah.</td></tr>'
              }
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // utils
  function num(v) {
    const n = Number(v || 0);
    return n.toFixed(3);
  }
  function diffClass(d) {
    if (d > 0.0005) return "text-danger";
    if (d < -0.0005) return "text-warning";
    return "text-success";
  }
  function fmtDate(s) {
    if (!s) return "-";
    const d = new Date(s);
    if (isNaN(d)) return s;
    // 12 Agu 2025 14:05
    const pad = (x) => String(x).padStart(2, "0");
    const months = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "Mei",
      "Jun",
      "Jul",
      "Agu",
      "Sep",
      "Okt",
      "Nov",
      "Des",
    ];
    return `${pad(d.getDate())} ${
      months[d.getMonth()]
    } ${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    // kalau mau hanya tanggal: return d.toLocaleString();
  }
  function escapeHtml(s = "") {
    return String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        }[c])
    );
  }
});
