/**
 * Client-side data simulator aligned with Drone_Thrust_Measuring_System.ipynb
 * Generates one row per call: timestamp, thrust_est, rpm, voltage, current, power, vibration_rms, throttle
 */

const DataSim = (function () {
  const max_rpm = 9000;
  const thrust_coeff = 1e-7;
  const base_voltage = 12.6;
  const internal_resistance = 0.04;
  const temp_rise_rate = 0.0005;
  const wear_rate = 0.00002;
  const wear_start_ratio = 0.4;

  let temperature = 25.0;
  let wear_factor = 0.0;
  let step_index = 0;
  let start_time = null;

  function gauss(mean, std) {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    return mean + std * z;
  }

  /**
   * Generate one data point for current throttle (0..1).
   * Schema matches notebook: timestamp, thrust_est, rpm, voltage, current, power, vibration_rms, throttle
   */
  function tick(throttle) {
    if (start_time === null) start_time = Date.now();
    const t = (Date.now() - start_time) / 1000;
    const i = step_index++;
    throttle = Math.max(0, Math.min(1, throttle));

    if (i > 1000 * wear_start_ratio) {
      wear_factor += wear_rate;
    }

    let rpm = throttle * max_rpm;
    rpm *= (1 - 0.00002 * temperature);
    rpm += gauss(0, max_rpm * 0.015);
    rpm = Math.max(0, rpm);

    const ideal_thrust = thrust_coeff * (rpm * rpm);
    let thrust = ideal_thrust * (1 - wear_factor);
    thrust += gauss(0, Math.max(1e-6, thrust * 0.04));
    thrust = Math.max(0, thrust);

    let current = 2 + 0.0015 * rpm + 8e-8 * (rpm * rpm);
    current *= (1 + wear_factor * 0.8);
    current += gauss(0, 0.4);
    current = Math.max(0.1, current);

    let voltage = base_voltage - current * internal_resistance;
    voltage -= 0.0001 * i;
    voltage += gauss(0, 0.06);
    voltage = Math.max(10, Math.min(13, voltage));

    const power = voltage * current;
    temperature += temp_rise_rate * current;
    temperature = Math.max(20, Math.min(60, temperature));

    let vibration = 0.02 * (rpm / max_rpm) + wear_factor * 0.5;

    return {
      timestamp: t,
      thrust_est: thrust,
      rpm: Math.round(rpm),
      voltage,
      current,
      power,
      vibration_rms: vibration,
      throttle
    };
  }

  function reset() {
    temperature = 25.0;
    wear_factor = 0.0;
    step_index = 0;
    start_time = null;
  }

  return { tick, reset };
})();
