"""
Flask API: accept CSV-style rows, run windowing + feature extraction + Isolation Forest,
return AI insights (anomaly_detected, efficiency_pct, status, predicted_max_thrust_g).
"""
import json
import os

import pandas as pd
from flask import Flask, request, jsonify
from sklearn.ensemble import IsolationForest

from preprocess import extract_features, WINDOW_SIZE, STRIDE

app = Flask(__name__)

# CORS for frontend
@app.after_request
def cors_headers(resp):
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return resp


def _rows_from_request():
    """Get list of row dicts from JSON body or CSV file upload."""
    if request.content_type and "application/json" in request.content_type:
        data = request.get_json()
        if data and "rows" in data:
            return data["rows"]
    if "file" in request.files:
        f = request.files["file"]
        if f.filename and f.filename.endswith(".csv"):
            df = pd.read_csv(f)
            return df.to_dict("records")
    return None


@app.route("/analyze", methods=["POST", "OPTIONS"])
def analyze():
    if request.method == "OPTIONS":
        return "", 204
    rows = _rows_from_request()
    if not rows or len(rows) < WINDOW_SIZE:
        return jsonify({"error": "Need at least {} rows".format(WINDOW_SIZE)}), 400
    # Ensure numeric and required keys
    required = ["timestamp", "thrust_est", "rpm", "voltage", "current", "power", "vibration_rms", "throttle"]
    for r in rows:
        for k in required:
            if k not in r:
                return jsonify({"error": "Missing column: " + k}), 400
            try:
                r[k] = float(r[k])
            except (TypeError, ValueError):
                r[k] = 0.0
    features = extract_features(rows)
    if not features:
        return jsonify({"error": "Not enough data to form a window"}), 400
    df_feat = pd.DataFrame(features)
    X = df_feat.drop(columns=["thrust_mean"])
    # Train Isolation Forest on first 40% (healthy), predict on all
    cutoff = max(1, int(len(df_feat) * 0.4))
    X_train = X.iloc[:cutoff]
    iso = IsolationForest(n_estimators=200, contamination=0.05, random_state=42)
    iso.fit(X_train)
    labels = iso.predict(X)
    anomaly_detected = (labels == -1).any()
    # Efficiency from last window: thrust_per_watt scaled to 0–100 style
    last = features[-1]
    thrust_mean = last["thrust_mean"]
    power_mean = last["power_mean"]
    efficiency_pct = (thrust_mean / (power_mean + 1e-6)) * 1200 if power_mean else 0
    efficiency_pct = min(99, max(0, efficiency_pct))
    # Predicted max thrust at 100% throttle (extrapolate from last throttle_mean)
    throttle_mean = last["throttle_mean"] or 0.01
    thrust_to_g = 120
    pred_max_g = (thrust_mean / (throttle_mean ** 2)) * thrust_to_g if throttle_mean > 0.01 else 0
    pred_max_g = min(2000, max(0, pred_max_g))
    status = "Check motor" if anomaly_detected else "Stable Operation"
    return jsonify({
        "anomaly_detected": bool(anomaly_detected),
        "efficiency_pct": round(efficiency_pct, 1),
        "status": status,
        "predicted_max_thrust_g": round(pred_max_g, 1),
    })


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
