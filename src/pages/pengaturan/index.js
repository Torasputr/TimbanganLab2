// settings/index.js — dropdown mode
const $ = (id) => document.getElementById(id);

document.addEventListener("DOMContentLoaded", () => {
  // elemen
  const modeSelect = $("mode-select");
  const panelSerial = $("panel-serial");
  const panelBt = $("panel-bluetooth");

  const serialPort = $("serial-port");
  const scanSerial = $("btn-scan-serial");

  const btName = $("bt-name");
  const btAddr = $("bt-addr");
  const scanBt = $("btn-scan-bt");

  const btnSave = $("btn-save");
  const btnReset = $("btn-reset");

  // storage key
  const KEY = "labscale.settings";

  // helper pesan (tanpa alert)
  const msg = {
    info: (t, b) =>
      window.appModal?.message
        ? appModal.message({ title: t, body: b })
        : console.log(t, b),
    ok: (b) =>
      window.appModal?.success ? appModal.success(b) : console.log("OK:", b),
    warn: (b) =>
      window.appModal?.warn ? appModal.warn(b) : console.warn("WARN:", b),
    err: (b) =>
      window.appModal?.error ? appModal.error(b) : console.error("ERR:", b),
    ask: async (t, b, okText = "OK", okVariant = "primary") =>
      window.appModal?.confirm
        ? appModal.confirm({ title: t, body: b, okText, okVariant })
        : true,
  };

  // init
  loadSettings();
  updateModeUI();

  // events
  modeSelect.addEventListener("change", updateModeUI);

  scanSerial.addEventListener("click", async () => {
    try {
      if (window.api?.listSerialPorts) {
        const ports = await window.api.listSerialPorts(); // ['COM3','COM4',...]
        fillDatalist("serialPorts", ports);
        await msg.ok(`Ditemukan ${ports.length} port.`);
      } else if (navigator.serial) {
        const ports = await navigator.serial.getPorts();
        const names = ports.map((_, i) => `Serial-${i + 1}`);
        fillDatalist("serialPorts", names);
        await msg.ok(`Ditemukan ${names.length} port (Web Serial).`);
      } else {
        await msg.warn("Scan tidak didukung. Isi port manual.");
      }
    } catch (e) {
      console.error(e);
      await msg.err("Gagal scan serial.");
    }
  });

  scanBt.addEventListener("click", async () => {
    try {
      if (window.api?.scanBluetooth) {
        const devs = await window.api.scanBluetooth(); // [{name,address},...]
        const names = devs.map((d) => d.name || d.address || "BT-Unknown");
        fillDatalist("btDevices", names);
        await msg.ok(`Ditemukan ${names.length} perangkat.`);
      } else if (navigator.bluetooth) {
        const device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true,
        });
        if (device?.name) btName.value = device.name;
        await msg.ok("Perangkat dipilih.");
      } else {
        await msg.warn("Scan Bluetooth tidak didukung. Isi manual.");
      }
    } catch (e) {
      console.error(e);
      await msg.err("Gagal scan Bluetooth.");
    }
  });

  btnSave.addEventListener("click", async () => {
    const port = serialPort.value.trim();
    if (!port)
      return appModal?.message({
        title: "Validasi",
        body: "Port serial wajib diisi.",
      });
    const r = await fetch("http://localhost:5000/serial/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ port, baud: 115200 }), // sesuaikan baud kalau perlu
    });
    const j = await r.json();
    if (!r.ok) return appModal?.error(j.error || "Gagal simpan config");
    await appModal?.success("Config tersimpan.");
  });

  btnReset.addEventListener("click", async () => {
    const ok = await msg.ask(
      "Reset Pengaturan",
      "Kembalikan ke pengaturan default?",
      "Reset",
      "danger"
    );
    if (!ok) return;
    localStorage.removeItem(KEY);
    applyDefaults();
    await msg.ok("Sudah direset.");
  });

  // ===== funcs =====
  function updateModeUI() {
    const type = modeSelect.value === "bluetooth" ? "bluetooth" : "serial";
    panelSerial.classList.toggle("d-none", type !== "serial");
    // panelBt.classList.toggle("d-none", type !== "bluetooth");
  }

  function loadSettings() {
    const raw = localStorage.getItem(KEY);
    if (!raw) return applyDefaults();
    try {
      const cfg = JSON.parse(raw);
      applyToForm(cfg);
    } catch {
      applyDefaults();
    }
  }

  function applyDefaults() {
    applyToForm({
      connection: {
        type: "serial",
        serial: { port: "" },
        bluetooth: { name: "", address: "" },
      },
    });
  }

  function applyToForm(cfg) {
    const type = cfg?.connection?.type === "bluetooth" ? "bluetooth" : "serial";
    modeSelect.value = type;
    serialPort.value = cfg?.connection?.serial?.port ?? "";
    btName.value = cfg?.connection?.bluetooth?.name ?? "";
    btAddr.value = cfg?.connection?.bluetooth?.address ?? "";
    updateModeUI();
  }

  function readForm() {
    const type = modeSelect.value === "bluetooth" ? "bluetooth" : "serial";
    return {
      connection: {
        type,
        serial: { port: serialPort.value.trim() },
        bluetooth: { name: btName.value.trim(), address: btAddr.value.trim() },
      },
    };
  }

  function validate(cfg) {
    const type = cfg.connection.type;
    if (type === "serial") {
      if (!cfg.connection.serial.port) {
        msg.info("Validasi", "Port serial wajib diisi.");
        return false;
      }
    } else {
      const b = cfg.connection.bluetooth;
      if (!b.name && !b.address) {
        msg.info("Validasi", "Isi setidaknya Nama atau Alamat Bluetooth.");
        return false;
      }
    }
    return true;
  }

  function fillDatalist(id, items) {
    const dl = document.getElementById(id);
    dl.innerHTML = "";
    (items || []).forEach((v) => {
      const opt = document.createElement("option");
      opt.value = String(v);
      dl.appendChild(opt);
    });
  }
});
