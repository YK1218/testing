"""
Windowing and feature extraction aligned with Drone_Thrust_Measuring_System.ipynb
"""
import numpy as np
import pandas as pd

WINDOW_SIZE = 50
STRIDE = 25
FEATURE_NAMES = [
    "thrust_mean", "rpm_mean", "rpm_std", "voltage_mean", "current_mean",
    "power_mean", "thrust_per_watt", "vibration_energy", "throttle_mean"
]


def extract_features(rows):
    """Convert list of raw row dicts into list of feature dicts (one per window)."""
    if len(rows) < WINDOW_SIZE:
        return []
    df = pd.DataFrame(rows)
    feature_rows = []
    for start in range(0, len(df) - WINDOW_SIZE, STRIDE):
        window = df.iloc[start : start + WINDOW_SIZE]
        thrust_mean = window["thrust_est"].mean()
        power_mean = window["power"].mean()
        feature_rows.append({
            "thrust_mean": thrust_mean,
            "rpm_mean": window["rpm"].mean(),
            "rpm_std": window["rpm"].std(),
            "voltage_mean": window["voltage"].mean(),
            "current_mean": window["current"].mean(),
            "power_mean": power_mean,
            "thrust_per_watt": thrust_mean / (power_mean + 1e-6),
            "vibration_energy": np.mean(window["vibration_rms"] ** 2),
            "throttle_mean": window["throttle"].mean(),
        })
    return feature_rows
