# app.py
from flask import Flask, request, jsonify
from flask_cors import CORS
from db import init_db, save_formula_name, save_bahan_name, connect, get_formula_by_id, save_weigh_session, list_weigh_sessions, get_weigh_session
import serial_link
import serial
import re

app = Flask(__name__)
CORS(app)
init_db()

serial_link.configure("COM6", 9600)

@app.route("/save-formula", methods=["POST"])
def save_formula_endpoint():
    data = request.get_json(silent=True) or {}
    nama = (data.get("nama") or "").strip()

    if not nama:
        return jsonify({"error": "Nama formula wajib diisi"}), 400

    try:
        fid = save_formula_name(nama)
        return jsonify({"success": True, "id": fid}), 200
    except Exception as e:
        # duplikat nama → 409
        msg = str(e)
        status = 409 if "UNIQUE" in msg.upper() else 500
        return jsonify({"error": msg}), status
    
@app.route("/save-bahan", methods=["POST"])
def save_bahan_endpoint():
    data = request.get_json(silent=True) or {}
    nama = (data.get("nama") or "").strip()

    if not nama:
        return jsonify({"error": "Nama bahan wajib diisi"}), 400

    try:
        bid = save_bahan_name(nama)
        return jsonify({"success": True, "id": bid}), 200
    except Exception as e:
        msg = str(e)
        status = 409 if "UNIQUE" in msg.upper() else 500
        return jsonify({"error": msg}), status


@app.route("/formulas", methods=["GET"])
def get_formulas():
    with connect() as con:
        cur = con.cursor()
        cur.execute("SELECT id, nama, created_at FROM formulas ORDER BY created_at DESC")
        rows = [dict(r) for r in cur.fetchall()]
    return jsonify(rows)

@app.route("/bahan", methods=["GET"])
def get_bahan():
    with connect() as con:
        cur = con.cursor()
        cur.execute("SELECT id, nama, created_at FROM bahan ORDER BY nama ASC")
        rows = [dict(r) for r in cur.fetchall()]
    return jsonify(rows)


@app.route("/formulas/<int:fid>", methods=["GET"])
def detail_formula(fid: int):
    data = get_formula_by_id(fid)
    if not data:
        return jsonify({"error": "Not found"}), 404
    return jsonify(data), 200





# ==== SCALE SIMULATOR (super simple) ====
from threading import Lock, Event, Thread
import time, random

_scale_lock = Lock()
_scale_value = 0.0

def _get_weight():
    with _scale_lock:
        return float(_scale_value)

def _set_weight(v: float):
    global _scale_value
    with _scale_lock:
        _scale_value = max(0.0, float(v))
    return _scale_value

@app.get("/scale/read")
def read_scale():
    """
    Frontend (penimbangan.js) polling ke endpoint ini.
    Mengembalikan mg terakhir + raw line (jika ada).
    """
    try:
        last = serial_link.get_last()
        print(serial_link.get_last())
        # {"mg": <float>, "raw": "21.405kg", "ts": ..., "connected": bool, "port":..., "baud":...}
        return jsonify(last)
    except Exception as e:
        return jsonify({"error": str(e), "mg": 0, "connected": False}), 500


@app.post("/scale/ingest")
def scale_ingest():
    # set langsung {mg: 250} atau relatif {delta: 10}
    d = request.get_json(silent=True) or {}
    if "mg" in d:
        try: cur = _set_weight(float(d["mg"]))
        except: return jsonify({"error": "mg invalid"}), 400
        return jsonify({"ok": True, "mg": cur})
    if "delta" in d:
        try: cur = _set_weight(_get_weight() + float(d["delta"]))
        except: return jsonify({"error": "delta invalid"}), 400
        return jsonify({"ok": True, "mg": cur})
    return jsonify({"error": "kirim {mg} atau {delta}"}), 400

# --- opsional: auto-ramp ke target (biar tinggal nonton) ---
_sim_stop = Event()
_sim_thread = None

def _run_ramp(target_mg: float, rate_mg_per_s: float = 200.0, noise: float = 0.05):
    tick = 0.1  # 10x/detik
    while not _sim_stop.is_set():
        cur = _get_weight()
        diff = target_mg - cur
        if abs(diff) <= 1e-6:
            break
        step = min(abs(rate_mg_per_s * tick), abs(diff))
        cur = cur + (step if diff > 0 else -step)
        if noise:
            cur += random.uniform(-noise, noise)
        _set_weight(cur)
        time.sleep(tick)

@app.post("/scale/sim/start")
def sim_start():
    global _sim_thread
    d = request.get_json(silent=True) or {}
    to    = float(d.get("to", 0))
    rate  = float(d.get("rate", 200))   # mg/detik
    noise = float(d.get("noise", 0.05))

    _sim_stop.set()
    if _sim_thread and _sim_thread.is_alive():
        _sim_thread.join(timeout=0.2)
    _sim_stop.clear()

    _sim_thread = Thread(target=_run_ramp, args=(to, rate, noise), daemon=True)
    _sim_thread.start()
    return jsonify({"ok": True})

@app.post("/scale/sim/stop")
def sim_stop():
    _sim_stop.set()
    return jsonify({"ok": True})

@app.post("/weigh/save")
def weigh_save():
    data = request.get_json(silent=True) or {}
    fid   = data.get("formula_id")
    steps = data.get("steps") or []
    started_at = data.get("started_at")
    ended_at   = data.get("ended_at")

    if not fid or not steps:
        return jsonify({"error": "formula_id & steps wajib"}), 400

    cleaned = []
    for i, s in enumerate(steps, start=1):
        try:
            cleaned.append({
                "step_index": int(s.get("step_index", i)),
                "ingredient": (s.get("ingredient") or "").strip(),
                "target_mg":  float(s.get("target_mg") or 0),
                "actual_mg":  float(s.get("actual_mg") or 0),
                "completed_at": s.get("completed_at")
            })
        except Exception:
            continue

    if not cleaned:
        return jsonify({"error": "steps kosong/invalid"}), 400

    try:
        sid = save_weigh_session(int(fid), cleaned, started_at, ended_at)
        return jsonify({"ok": True, "session_id": sid})
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    
@app.get("/weigh/sessions")
def api_list_sessions():
    q = (request.args.get("search") or "").strip()
    try:
        limit  = int(request.args.get("limit", "50"))
        offset = int(request.args.get("offset", "0"))
    except ValueError:
        limit, offset = 50, 0
    data = list_weigh_sessions(q if q else None, limit, offset)
    return jsonify(data)

@app.get("/weigh/sessions/<int:sid>")
def api_session_detail(sid: int):
    data = get_weigh_session(sid)
    if not data:
        return jsonify({"error": "Not found"}), 404
    return jsonify(data)

@app.get("/serial/ports")
def serial_ports():
    return jsonify(serial_link.list_serial_ports())

@app.post("/serial/config")
def serial_config():
    data = request.get_json(silent=True) or {}
    port = (data.get("port") or "").strip()
    baud = int(data.get("baud") or 115200)
    if not port:
        return jsonify({"error": "port wajib diisi"}), 400
    serial_link.configure(port, baud)
    return jsonify({"ok": True, "port": port, "baud": baud})

@app.post("/serial/connect")
def serial_connect():
    try:
        serial_link.connect()
        # opsional: test 1.5 detik untuk pastikan ada data
        ok = serial_link.test(1.5)
        return jsonify({"ok": True, "connected": serial_link.is_connected(), "has_data": ok, "last": serial_link.get_last()})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.post("/serial/disconnect")
def serial_disconnect():
    serial_link.disconnect()
    return jsonify({"ok": True})

@app.get("/serial/status")
def serial_status():
    return jsonify(serial_link.get_last())

if __name__ == "__main__":
    app.run(debug=True)


