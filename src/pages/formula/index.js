document.addEventListener("DOMContentLoaded", () => {
  const BASE_URL = "http://localhost:5000";

  // --- FORM TAMBAH FORMULA ---
  const formFormula = document.getElementById("namaFormula")?.closest("form");
  formFormula?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nama = document.getElementById("namaFormula").value.trim();
    if (!nama) {
      return window.appModal?.warn("Nama formula wajib diisi.", "Validasi");
    }

    try {
      const res = await fetch(`${BASE_URL}/save-formula`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Gagal menyimpan.");

      document.getElementById("namaFormula").value = "";
      window.appModal?.success(
        `Formula "${nama}" berhasil ditambahkan (ID: ${data?.id ?? "-"})`,
        "Berhasil"
      );
    } catch (err) {
      window.appModal?.error(String(err?.message || err), "Gagal Menyimpan");
    }
  });

  // --- FORM TAMBAH BAHAN ---
  const formBahan = document.getElementById("namaBahan")?.closest("form");
  formBahan?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nama = document.getElementById("namaBahan").value.trim();
    if (!nama) {
      return window.appModal?.warn("Nama bahan wajib diisi.", "Validasi");
    }

    try {
      const res = await fetch(`${BASE_URL}/save-bahan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Gagal menyimpan.");

      document.getElementById("namaBahan").value = "";
      window.appModal?.success(
        `Bahan "${nama}" berhasil ditambahkan.`,
        "Berhasil"
      );
    } catch (err) {
      window.appModal?.error(String(err?.message || err), "Gagal Menyimpan");
    }
  });
});
