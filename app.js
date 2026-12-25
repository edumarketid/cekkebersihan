// Registrasi Service Worker untuk PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(() => console.log('Service Worker terdaftar'))
      .catch((err) => console.error('SW gagal:', err));
  });
}

// Tombol Install PWA
let deferredPrompt;
const btnInstall = document.getElementById('btnInstall');

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  btnInstall.hidden = false;
});

btnInstall.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  btnInstall.hidden = true;
});

// Elemen UI
const video = document.getElementById('camera');
const placeholder = document.getElementById('placeholder');
const overlayCanvas = document.getElementById('overlayCanvas');
const ctx = overlayCanvas.getContext('2d');
const scanLine = document.getElementById('scanLine');
const scanStatus = document.getElementById('scanStatus');
const btnScan = document.getElementById('btnScan');
const modeButtons = document.querySelectorAll('.mode-btn');
const resultModal = document.getElementById('resultModal');
const detectionGrid = document.getElementById('detectionGrid');
const btnCloseModal = document.getElementById('btnCloseModal');

let currentMode = 'semua';

// Ilustrasi SVG untuk kartu rincian hasil (offline-ready)
const SVG_ICONS = {
  kutu: `
    <svg viewBox="0 0 64 64" fill="none">
      <line x1="16" y1="22" x2="26" y2="26" stroke="#fed7aa" stroke-width="3" stroke-linecap="round"/>
      <line x1="48" y1="22" x2="38" y2="26" stroke="#fed7aa" stroke-width="3" stroke-linecap="round"/>
      <line x1="12" y1="34" x2="24" y2="34" stroke="#fed7aa" stroke-width="3" stroke-linecap="round"/>
      <line x1="52" y1="34" x2="40" y2="34" stroke="#fed7aa" stroke-width="3" stroke-linecap="round"/>
      <line x1="16" y1="46" x2="26" y2="42" stroke="#fed7aa" stroke-width="3" stroke-linecap="round"/>
      <line x1="48" y1="46" x2="38" y2="42" stroke="#fed7aa" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="32" cy="34" rx="11" ry="17" fill="#f97316" stroke="#ffedd5" stroke-width="2"/>
      <circle cx="32" cy="14" r="5" fill="#ea580c" stroke="#ffedd5" stroke-width="2"/>
    </svg>`,
  kuman: `
    <svg viewBox="0 0 64 64" fill="none">
      <line x1="32" y1="8" x2="32" y2="56" stroke="#fca5a5" stroke-width="4" stroke-linecap="round"/>
      <line x1="8" y1="32" x2="56" y2="32" stroke="#fca5a5" stroke-width="4" stroke-linecap="round"/>
      <line x1="15" y1="15" x2="49" y2="49" stroke="#fca5a5" stroke-width="4" stroke-linecap="round"/>
      <line x1="49" y1="15" x2="15" y2="49" stroke="#fca5a5" stroke-width="4" stroke-linecap="round"/>
      <circle cx="32" cy="32" r="15" fill="#ef4444" stroke="#fecaca" stroke-width="2.5"/>
      <circle cx="27" cy="28" r="3" fill="#fff"/>
      <circle cx="37" cy="36" r="2.5" fill="#fee2e2"/>
    </svg>`,
  cacing: `
    <svg viewBox="0 0 64 64" fill="none">
      <path d="M12 40 C20 12, 34 52, 44 26 C48 16, 52 22, 54 28" stroke="#eab308" stroke-width="8" stroke-linecap="round"/>
      <path d="M12 40 C20 12, 34 52, 44 26 C48 16, 52 22, 54 28" stroke="#fef08a" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 5"/>
      <circle cx="12" cy="40" r="2" fill="#0f172a"/>
    </svg>`
};

const MODE_INFO = {
  semua: {
    status: 'Arahkan kamera ke tubuh anak...',
    tips: 'Biasakan cuci tangan pakai sabun, keramas 2-3 kali seminggu, potong kuku rutin, dan minum obat cacing setiap 6 bulan sekali.'
  },
  kutu: {
    status: 'Arahkan kamera ke rambut kepala...',
    tips: 'Keramas 2-3 kali seminggu, sisir dengan sisir serit bila gatal, dan hindari pinjam topi atau sisir teman.'
  },
  kuman: {
    status: 'Arahkan kamera ke telapak tangan...',
    tips: 'Cuci tangan dengan sabun dan air mengalir selama 20 detik sebelum makan dan setelah bermain.'
  },
  cacing: {
    status: 'Arahkan kamera ke area perut...',
    tips: 'Minum obat cacing rutin setiap 6 bulan sekali, cuci buah sebelum dimakan, dan selalu pakai alas kaki saat bermain di tanah.'
  }
};

// Aktifkan Kamera Belakang
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false
    });
    video.srcObject = stream;
    placeholder.style.display = 'none';
  } catch (err) {
    placeholder.innerHTML = '<span>⚠️</span><p>Kamera tidak diizinkan.<br>Tetap bisa dipakai dalam mode simulasi.</p>';
  }
}

startCamera();

function syncCanvasSize() {
  const rect = overlayCanvas.getBoundingClientRect();
  overlayCanvas.width = Math.max(1, Math.floor(rect.width));
  overlayCanvas.height = Math.max(1, Math.floor(rect.height));
}

function clearDetections() {
  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
}

// Gambar sprite di atas canvas kamera
function drawSprite(type, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  if (type === 'kutu') {
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(0, 0, 7, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffedd5';
    ctx.lineWidth = 1.5;
    [-6, 0, 6].forEach((py) => {
      ctx.beginPath();
      ctx.moveTo(-7, py); ctx.lineTo(-13, py - 2);
      ctx.moveTo(7, py);  ctx.lineTo(13, py - 2);
      ctx.stroke();
    });
  } else if (type === 'kuman') {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
      ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.bezierCurveTo(-6, -10, 6, 10, 14, 0);
    ctx.stroke();
  }

  ctx.restore();
}

function renderDetectionsOnCanvas(counts) {
  syncCanvasSize();
  clearDetections();

  const items = [];
  Object.entries(counts).forEach(([type, qty]) => {
    for (let i = 0; i < qty; i++) {
      items.push(type);
    }
  });

  const labelMap = { kutu: 'Kutu', kuman: 'Kuman', cacing: 'Cacing' };

  items.forEach((type) => {
    const x = 30 + Math.random() * Math.max(20, overlayCanvas.width - 60);
    const y = 30 + Math.random() * Math.max(20, overlayCanvas.height - 60);

    drawSprite(type, x, y, 0.9 + Math.random() * 0.25);

    // Kotak deteksi & label
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - 18, y - 18, 36, 36);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(x - 20, y + 18, 40, 14);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labelMap[type], x, y + 28);
  });
}

// Acak jumlah deteksi sesuai mode yang dipilih
function generateCounts(mode) {
  const randomQty = () => (Math.random() < 0.35 ? 0 : Math.floor(Math.random() * 4) + 1);
  if (mode === 'semua') {
    return {
      kutu: randomQty(),
      kuman: randomQty(),
      cacing: randomQty()
    };
  }
  return {
    kutu: mode === 'kutu' ? randomQty() : 0,
    kuman: mode === 'kuman' ? randomQty() : 0,
    cacing: mode === 'cacing' ? randomQty() : 0
  };
}

// Ganti Mode Scan
modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    modeButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentMode = btn.dataset.mode;
    clearDetections();
    scanStatus.textContent = MODE_INFO[currentMode].status;
  });
});

// Mulai Proses Scan (Simulasi 2.5 Detik)
btnScan.addEventListener('click', () => {
  btnScan.disabled = true;
  btnScan.textContent = 'Sedang Memindai...';
  clearDetections();
  scanLine.style.display = 'block';
  scanStatus.textContent =
    currentMode === 'semua'
      ? 'Memindai kutu, kuman & cacing...'
      : `Memindai ${currentMode.toUpperCase()}...`;

  setTimeout(() => {
    scanLine.style.display = 'none';
    btnScan.disabled = false;
    btnScan.textContent = 'Mulai Scan';
    scanStatus.textContent = MODE_INFO[currentMode].status;

    const counts = generateCounts(currentMode);
    renderDetectionsOnCanvas(counts);
    showResult(counts);
  }, 2500);
});

function showResult(counts) {
  const total = counts.kutu + counts.kuman + counts.cacing;
  const badge = document.getElementById('resultBadge');

  if (total === 0) {
    badge.textContent = 'BERSIH';
    badge.className = 'result-badge clean';
    document.getElementById('resultTitle').textContent = 'Hebat! Tidak Ada Temuan';
    document.getElementById('resultDesc').textContent = 'Hasil simulasi menunjukkan tubuh bersih dan terawat.';
  } else {
    badge.textContent = `TERDETEKSI ${total} TITIK`;
    badge.className = 'result-badge warning';
    document.getElementById('resultTitle').textContent = 'Rincian Hasil Simulasi';
    document.getElementById('resultDesc').textContent =
      `Ditemukan ${counts.kutu} kutu, ${counts.kuman} kuman, dan ${counts.cacing} cacing pada simulasi.`;
  }

  // Render 3 kartu rincian (gambar SVG + jumlah masing-masing)
  const items = [
    { key: 'kutu', label: 'Kutu', unit: 'ekor' },
    { key: 'kuman', label: 'Kuman', unit: 'titik' },
    { key: 'cacing', label: 'Cacing', unit: 'ekor' }
  ];

  detectionGrid.innerHTML = items
    .map((item) => {
      const qty = counts[item.key];
      const foundClass = qty > 0 ? 'found' : '';
      return `
        <div class="detection-card ${foundClass}">
          ${SVG_ICONS[item.key]}
          <span class="label">${item.label}</span>
          <span class="count">${qty} ${item.unit}</span>
        </div>`;
    })
    .join('');

  document.getElementById('resultTips').textContent = MODE_INFO[currentMode].tips;
  resultModal.classList.add('show');
}

btnCloseModal.addEventListener('click', () => {
  resultModal.classList.remove('show');
  clearDetections();
});
