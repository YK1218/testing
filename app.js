(function () {
  const THROTTLE_INTERVAL_MS = 150;
  const THRUST_TO_G = 120;
  const CHART_MAX_POINTS = 600;
  const VOLTAGE_MIN = 10.5;
  const VOLTAGE_MAX = 12.6;
  const CSV_MAX_LOAD = 2000;
  const REQUIRED_CSV_COLUMNS = ['timestamp', 'thrust_est', 'rpm', 'voltage', 'current', 'power', 'vibration_rms', 'throttle'];
  const ANALYZE_API_URL = 'http://127.0.0.1:5000/analyze';

  const throttleEl = document.getElementById('throttle');
  const throttleValueEl = document.getElementById('throttle-value');
  const emergencyStopBtn = document.getElementById('emergency-stop');
  const motorsIndicator = document.getElementById('motors-indicator');
  const gaugeThrust = document.getElementById('gauge-thrust');
  const gaugeRpm = document.getElementById('gauge-rpm');
  const readoutVoltage = document.getElementById('readout-voltage');
  const readoutCurrent = document.getElementById('readout-current');
  const readoutPower = document.getElementById('readout-power');
  const batteryPct = document.getElementById('battery-pct');
  const dataLogEl = document.getElementById('data-log');
  const aiEfficiency = document.getElementById('ai-efficiency');
  const aiStatus = document.getElementById('ai-status');
  const aiPredThrust = document.getElementById('ai-pred-thrust');
  const peakThrustEl = document.getElementById('peak-thrust');
  const imuPitch = document.getElementById('imu-pitch');
  const imuRoll = document.getElementById('imu-roll');
  const imuYaw = document.getElementById('imu-yaw');

  let dataInterval = null;
  let dataBuffer = [];
  let peakThrustG = 0;
  let chart = null;

  function thrustToG(thrustEst) {
    return Math.round(thrustEst * THRUST_TO_G);
  }

  function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    const ms = Math.floor((s % 1) * 1000);
    const sec = Math.floor(s);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }

  function voltageToBatteryPct(v) {
    const pct = ((v - VOLTAGE_MIN) / (VOLTAGE_MAX - VOLTAGE_MIN)) * 100;
    return Math.round(Math.max(0, Math.min(100, pct)));
  }

  function getThrottle() {
    return parseInt(throttleEl.value, 10) / 100;
  }

  function startDataCollection() {
    if (dataInterval) return;
    dataInterval = setInterval(collectOne, THROTTLE_INTERVAL_MS);
    motorsIndicator.textContent = 'MOTORS ARMED';
    motorsIndicator.classList.add('armed');
  }

  function stopDataCollection() {
    if (dataInterval) {
      clearInterval(dataInterval);
      dataInterval = null;
    }
    motorsIndicator.textContent = 'MOTORS OFF';
    motorsIndicator.classList.remove('armed');
  }

  function collectOne() {
    const throttle = getThrottle();
    if (throttle <= 0) {
      stopDataCollection();
      return;
    }
    const row = DataSim.tick(throttle);
    dataBuffer.push(row);

    const thrustG = thrustToG(row.thrust_est);
    if (thrustG > peakThrustG) peakThrustG = thrustG;
    if (peakThrustEl) peakThrustEl.textContent = peakThrustG;

    updateGauges(row, thrustG);
    updateChart(row, thrustG);
    appendLog(row, thrustG);
    updateAiInsights();
    updateImu(row);
  }

  function updateGauges(row, thrustG) {
    gaugeThrust.textContent = thrustG + ' g';
    gaugeRpm.textContent = String(row.rpm);
    readoutVoltage.textContent = row.voltage.toFixed(1) + ' V';
    readoutCurrent.textContent = row.current.toFixed(1) + ' A';
    readoutPower.textContent = row.power.toFixed(1) + ' W';
    batteryPct.textContent = voltageToBatteryPct(row.voltage) + '%';
  }

  function updateChart(row, thrustG) {
    if (!chart) return;
    const t = row.timestamp;
    chart.data.labels.push(formatTime(t));
    chart.data.datasets[0].data.push(thrustG);
    chart.data.datasets[1].data.push(row.rpm);
    if (chart.data.labels.length > CHART_MAX_POINTS) {
      chart.data.labels.shift();
      chart.data.datasets[0].data.shift();
      chart.data.datasets[1].data.shift();
    }
    chart.update('none');
  }

  function appendLog(row, thrustG) {
    const line = document.createElement('div');
    line.className = 'log-line';
    line.textContent = `${formatTime(row.timestamp)} - Thrust: ${thrustG} g  RPM: ${row.rpm}`;
    dataLogEl.appendChild(line);
    dataLogEl.parentElement.scrollTop = dataLogEl.parentElement.scrollHeight;
  }

  function updateAiInsights() {
    if (dataBuffer.length < 2) {
      aiEfficiency.textContent = '—%';
      aiPredThrust.textContent = '— g';
      return;
    }
    const last = dataBuffer[dataBuffer.length - 1];
    const thrustG = thrustToG(last.thrust_est);
    const throttle = last.throttle || 0.01;
    const efficiency = last.power > 0
      ? Math.round((last.thrust_est / last.power) * 1200)
      : 0;
    const efficiencyPct = Math.min(99, Math.max(0, efficiency));
    aiEfficiency.textContent = efficiencyPct + '%';

    const predictedMaxG = throttle > 0.05
      ? Math.round(thrustG / (throttle * throttle))
      : 0;
    aiPredThrust.textContent = Math.min(2000, predictedMaxG) + ' g';

    const recent = dataBuffer.slice(-20);
    const thrustVar = variance(recent.map(r => r.thrust_est));
    const vibHigh = recent.some(r => r.vibration_rms > 0.06);
    if (vibHigh || thrustVar > 0.5) {
      aiStatus.textContent = 'Check motor';
      aiStatus.style.color = '#eab308';
    } else {
      aiStatus.textContent = 'Stable Operation';
      aiStatus.style.color = '';
    }
  }

  function variance(arr) {
    if (arr.length < 2) return 0;
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    return arr.reduce((s, x) => s + (x - mean) ** 2, 0) / arr.length;
  }

  function updateImu(row) {
    const t = row.timestamp;
    imuPitch.textContent = Math.round(2 * Math.sin(t * 0.5)) + '°';
    imuRoll.textContent = Math.round(-1 * Math.sin(t * 0.3)) + '°';
    imuYaw.textContent = '0°';
  }

  function parseCSV(text) {
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) return [];
    const header = lines[0].split(',').map(s => s.trim());
    const missing = REQUIRED_CSV_COLUMNS.filter(c => !header.includes(c));
    if (missing.length) return null;
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const vals = lines[i].split(',');
      const row = {};
      REQUIRED_CSV_COLUMNS.forEach((col, j) => {
        const idx = header.indexOf(col);
        if (idx >= 0) {
          const v = vals[idx];
          const num = Number(v);
          row[col] = (v !== '' && !Number.isNaN(num)) ? num : (col === 'timestamp' ? 0 : 0);
        }
      });
      rows.push(row);
    }
    return rows;
  }

  function refillChartAndLog() {
    if (!chart) return;
    chart.data.labels = [];
    chart.data.datasets[0].data = [];
    chart.data.datasets[1].data = [];
    dataLogEl.innerHTML = '';
    const start = Math.max(0, dataBuffer.length - CHART_MAX_POINTS);
    const slice = dataBuffer.slice(start);
    for (let i = 0; i < slice.length; i++) {
      const row = slice[i];
      const thrustG = thrustToG(row.thrust_est);
      chart.data.labels.push(formatTime(row.timestamp));
      chart.data.datasets[0].data.push(thrustG);
      chart.data.datasets[1].data.push(row.rpm);
      const line = document.createElement('div');
      line.className = 'log-line';
      line.textContent = `${formatTime(row.timestamp)} - Thrust: ${thrustG} g  RPM: ${row.rpm}`;
      dataLogEl.appendChild(line);
    }
    chart.update('none');
    dataLogEl.parentElement.scrollTop = dataLogEl.parentElement.scrollHeight;
  }

  function loadCSV(rows) {
    dataBuffer = rows.length > CSV_MAX_LOAD ? rows.slice(-CSV_MAX_LOAD) : rows.slice();
    peakThrustG = 0;
    dataBuffer.forEach(r => {
      const g = thrustToG(r.thrust_est);
      if (g > peakThrustG) peakThrustG = g;
    });
    if (peakThrustEl) peakThrustEl.textContent = peakThrustG;
    refillChartAndLog();
    if (dataBuffer.length > 0) {
      const last = dataBuffer[dataBuffer.length - 1];
      updateGauges(last, thrustToG(last.thrust_est));
      updateAiInsights();
      updateImu(last);
    }
  }

  function exportCSV() {
    const header = REQUIRED_CSV_COLUMNS.join(',');
    const lines = [header].concat(dataBuffer.map(r =>
      REQUIRED_CSV_COLUMNS.map(c => r[c]).join(',')
    ));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'thrust_demo_export.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function runAnalyze() {
    if (dataBuffer.length < 50) {
      updateAiInsights();
      return;
    }
    const payload = { rows: dataBuffer };
    fetch(ANALYZE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(res => res.ok ? res.json() : Promise.reject(new Error(res.statusText)))
      .then(data => {
        if (data.efficiency_pct != null) aiEfficiency.textContent = Math.round(data.efficiency_pct) + '%';
        if (data.status != null) {
          aiStatus.textContent = data.status;
          aiStatus.style.color = data.status === 'Check motor' ? '#eab308' : '';
        }
        if (data.predicted_max_thrust_g != null) aiPredThrust.textContent = Math.round(data.predicted_max_thrust_g) + ' g';
      })
      .catch(() => { updateAiInsights(); });
  }

  function initChart() {
    const ctx = document.getElementById('chart').getContext('2d');
    chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          { label: 'Thrust (g)', data: [], borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,0.1)', fill: true, yAxisID: 'y' },
          { label: 'RPM', data: [], borderColor: '#22c55e', backgroundColor: 'rgba(34,197,94,0.1)', fill: true, yAxisID: 'y1' }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { display: true, title: { display: true, text: 'Time' } },
          y:  { display: true, position: 'left',  title: { display: true, text: 'Thrust (g)' } },
          y1: { display: true, position: 'right', title: { display: true, text: 'RPM' }, grid: { drawOnChartArea: false } }
        }
      }
    });
  }

  function onThrottleInput() {
    const pct = throttleEl.value;
    throttleValueEl.textContent = pct + '%';
    const throttle = parseInt(pct, 10) / 100;
    if (throttle > 0) {
      startDataCollection();
    } else {
      stopDataCollection();
    }
  }

  function onEmergencyStop() {
    throttleEl.value = 0;
    throttleValueEl.textContent = '0%';
    stopDataCollection();
    DataSim.reset();
    peakThrustG = 0;
    if (peakThrustEl) peakThrustEl.textContent = '0';
    gaugeThrust.textContent = '0 g';
    gaugeRpm.textContent = '0';
    readoutVoltage.textContent = '0.0 V';
    readoutCurrent.textContent = '0.0 A';
    readoutPower.textContent = '0.0 W';
    batteryPct.textContent = '—%';
    aiEfficiency.textContent = '—%';
    aiPredThrust.textContent = '— g';
    aiStatus.textContent = 'Stable Operation';
    aiStatus.style.color = '';
    imuPitch.textContent = '0°';
    imuRoll.textContent = '0°';
    imuYaw.textContent = '0°';
  }

  throttleEl.addEventListener('input', onThrottleInput);
  emergencyStopBtn.addEventListener('click', onEmergencyStop);
  document.getElementById('csv-file-input').addEventListener('change', function (e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      const rows = parseCSV(ev.target.result);
      if (rows === null) {
        alert('CSV must have columns: ' + REQUIRED_CSV_COLUMNS.join(', '));
        return;
      }
      loadCSV(rows);
    };
    reader.readAsText(file);
    e.target.value = '';
  });
  document.getElementById('export-csv-btn').addEventListener('click', function () {
    if (dataBuffer.length === 0) {
      alert('No data to export. Collect data or load a CSV first.');
      return;
    }
    exportCSV();
  });
  document.getElementById('analyze-btn').addEventListener('click', runAnalyze);
  document.getElementById('send-btn').addEventListener('click', function () {
    const input = document.getElementById('note-input');
    if (input.value.trim()) {
      const line = document.createElement('div');
      line.className = 'log-line';
      line.textContent = formatTime(dataBuffer.length ? dataBuffer[dataBuffer.length - 1].timestamp : 0) + ' [Note] ' + input.value.trim();
      dataLogEl.appendChild(line);
      input.value = '';
      dataLogEl.parentElement.scrollTop = dataLogEl.parentElement.scrollHeight;
    }
  });

  initChart();
})();
