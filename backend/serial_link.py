# serial_link.py
# Abstraction untuk koneksi timbangan via pyserial + background reader.

import re
import time
from threading import Thread, Event, Lock
from typing import Optional, Dict, Any

try:
    import serial
    from serial.tools import list_ports
except Exception:
    serial = None
    list_ports = None

# ====== State ======
_cfg = {"port": None, "baud": 9600}
_ser = None                 # serial.Serial instance
_reader_thread: Optional[Thread] = None
_stop_evt = Event()
_lock = Lock()

_last: Dict[str, Any] = {
    "mg": 0.0,              # nilai terakhir dalam mg (float)
    "raw": None,            # baris mentah terakhir seperti "21.405kg"
    "ts": None,             # timestamp epoch (float)
    "connected": False,     # status koneksi
}

# ====== Utils ======
def _parse_line_to_mg(line: str) -> Optional[float]:
    """
    Terima string seperti:
      "21.405kg", "21405 g", "21405000mg", "  0.123 KG "
    Kembalikan mg (float) atau None jika tidak terbaca.
    """
    if not line:
        return None
    s = str(line).strip().lower()
    m = re.search(r"([-+]?\d+(?:[.,]\d+)?)(?:\s*)(mg|g|kg)?", s)
    if not m:
        return None
    num = float(m.group(1).replace(",", "."))
    unit = (m.group(2) or "").lower()
    return num

def _set_last(mg: float, raw: Optional[str] = None):
    with _lock:
        _last["mg"] = float(mg)
        if raw is not None:
            _last["raw"] = raw
        _last["ts"] = time.time()
        _last["connected"] = bool(_ser and _ser.is_open)

# ====== Public API ======
def list_serial_ports():
    """List port yang tersedia (Windows: COMx)."""
    if list_ports is None:
        return []
    return [p.device for p in list_ports.comports()]

def configure(port: str, baud: int = 9600):
    """Set konfigurasi port/baud. Tidak langsung membuka port."""
    _cfg["port"] = port
    _cfg["baud"] = int(baud)

def is_connected() -> bool:
    return bool(_ser and _ser.is_open)

def get_last() -> Dict[str, Any]:
    """Dapatkan pembacaan terakhir."""
    with _lock:
        # kembalikan copy kecil biar aman
        return {
            "mg": float(_last.get("mg") or 0.0),
            "raw": _last.get("raw"),
            "ts": _last.get("ts"),
            "connected": bool(_last.get("connected")),
            "port": _cfg.get("port"),
            "baud": _cfg.get("baud"),
        }

def _reader_loop():
    global _ser
    buf = ""
    decoder = "utf-8"
    while not _stop_evt.is_set():
        try:
            if not _ser or not _ser.is_open:
                time.sleep(0.2)
                continue
            raw = _ser.readline()   # nunggu CR/LF atau timeout
            if not raw:
                continue
            try:
                chunk = raw.decode(decoder, errors="ignore")
            except Exception:
                chunk = raw.decode("latin-1", errors="ignore")
            buf += chunk
            while True:
                if "\n" in buf:
                    line, buf = buf.split("\n", 1)
                    line = line.rstrip("\r")
                elif "\r" in buf:
                    line, buf = buf.split("\r", 1)
                else:
                    break

                mg = _parse_line_to_mg(line)
                if mg is not None:
                    _set_last(mg, raw=line)
        except Exception:
            # jangan bunuh thread; kecilkan mg jadi 0 biar kelihatan di UI
            _set_last(0.0)
            time.sleep(0.1)

def connect():
    """Buka port dan mulai background reader."""
    global _ser, _reader_thread
    if serial is None:
        raise RuntimeError("pyserial belum terpasang. pip install pyserial")

    port = _cfg.get("port")
    baud = _cfg.get("baud") or 9600
    if not port:
        raise ValueError("Port belum diset. Panggil configure(port, baud) dulu.")

    # tutup dulu kalau ada
    disconnect()

    _stop_evt.clear()
    _ser = serial.Serial(port=port, baudrate=baud, timeout=1, bytesize=8, parity="N", stopbits=1)
    _set_last(0.0, raw=None)

    _reader_thread = Thread(target=_reader_loop, daemon=True)
    _reader_thread.start()

def test(duration_sec: float = 1.5) -> bool:
    """Tes: tunggu beberapa detik, lihat apakah ada 'raw' yang masuk."""
    start = time.time()
    seen = False
    while time.time() - start < float(duration_sec):
        last = get_last()
        if last.get("raw"):
            seen = True
            break
        time.sleep(0.1)
    return seen

def disconnect():
    """Hentikan reader & tutup port."""
    global _ser, _reader_thread
    _stop_evt.set()
    try:
        if _reader_thread and _reader_thread.is_alive():
            _reader_thread.join(timeout=0.5)
    except Exception:
        pass
    _reader_thread = None
    try:
        if _ser and _ser.is_open:
            _ser.close()
    except Exception:
        pass
    _ser = None
    _set_last(0.0)  # clear nilai terakhir
