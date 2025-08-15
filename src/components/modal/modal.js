// components/modal.js (fixed)
(() => {
  const $ = (id) => document.getElementById(id);

  function setBtnVariant(btn, variant = "primary") {
    btn.className = "btn btn-" + variant;
  }

  async function confirm({
    title = "Konfirmasi",
    body = "Yakin?",
    okText = "OK",
    cancelText = "Batal",
    okVariant = "primary",
    hideCancel = false,
  } = {}) {
    const modalEl = $("confirmModal");
    if (!modalEl) {
      console.error("confirmModal tidak ditemukan di halaman");
      return Promise.resolve(false);
    }

    const titleEl = $("confirm-title");
    const bodyEl = $("confirm-body");
    const okBtn = $("confirm-ok");
    // 🔧 target tombol Batal di FOOTER (bukan tombol X di header)
    const cancelBtn = modalEl.querySelector(
      '.modal-footer [data-bs-dismiss="modal"]'
    );
    const xBtn = modalEl.querySelector(
      '.modal-header [data-bs-dismiss="modal"]'
    );

    titleEl.textContent = title;
    // bisa string atau node; simple: string saja
    bodyEl.textContent = body;
    okBtn.textContent = okText;
    setBtnVariant(okBtn, okVariant);

    if (hideCancel) {
      cancelBtn?.classList.add("d-none");
    } else {
      cancelBtn?.classList.remove("d-none");
      cancelBtn && (cancelBtn.textContent = cancelText);
    }

    const bsModal = bootstrap.Modal.getOrCreateInstance(modalEl, {
      backdrop: "static",
      keyboard: false,
    });

    return new Promise((resolve) => {
      let done = false;

      const onOk = () => {
        if (done) return;
        done = true;
        bsModal.hide(); // ✅ tutup modal saat OK
        resolve(true);
      };
      const onCancel = () => {
        if (done) return;
        done = true;
        bsModal.hide(); // ✅ tutup modal saat Cancel/X
        resolve(false);
      };
      const onHidden = () => {
        // kalau ditutup via apapun, pastikan resolve sekali saja
        if (!done) resolve(false);
        cleanup();
      };

      function cleanup() {
        okBtn.removeEventListener("click", onOk);
        cancelBtn?.removeEventListener("click", onCancel);
        xBtn?.removeEventListener("click", onCancel);
        modalEl.removeEventListener("hidden.bs.modal", onHidden);
      }

      okBtn.addEventListener("click", onOk);
      cancelBtn?.addEventListener("click", onCancel);
      xBtn?.addEventListener("click", onCancel);
      modalEl.addEventListener("hidden.bs.modal", onHidden, { once: true });

      bsModal.show();
    });
  }

  // message = tanpa tombol Batal
  function message({
    title = "Info",
    body = "",
    okText = "OK",
    okVariant = "primary",
  } = {}) {
    return confirm({ title, body, okText, okVariant, hideCancel: true }).then(
      () => {}
    );
  }

  // shorthands
  const success = (msg, title = "Berhasil") =>
    message({ title, body: msg, okVariant: "success" });
  const error = (msg, title = "Error") =>
    message({ title, body: msg, okVariant: "danger" });
  const warn = (msg, title = "Perhatian") =>
    message({ title, body: msg, okVariant: "warning" });

  window.appModal = { confirm, message, success, error, warn };
})();
