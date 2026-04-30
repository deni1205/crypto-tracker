// CryptoPulse - Real-time crypto price tracker
// Data: CoinGecko public API (no key required)

const API = 'https://api.coingecko.com/api/v3';
const state = {
  currency: localStorage.getItem('currency') || 'usd',
  coins: [],
  detailChart: null,
  detailCoin: null,
};

const $ = (sel) => document.querySelector(sel);
const fmt = {
  money(n, cur = state.currency) {
    if (n == null || isNaN(n)) return '—';
    const opts = { style: 'currency', currency: cur.toUpperCase(), maximumFractionDigits: n < 1 ? 6 : 2 };
    try { return new Intl.NumberFormat('en-US', opts).format(n); }
    catch { return `${cur.toUpperCase()} ${n.toLocaleString()}`; }
  },
  big(n) {
    if (n == null) return '—';
    const sign = n < 0 ? '-' : '';
    const a = Math.abs(n);
    if (a >= 1e12) return `${sign}${(a/1e12).toFixed(2)}T`;
    if (a >= 1e9) return `${sign}${(a/1e9).toFixed(2)}B`;
    if (a >= 1e6) return `${sign}${(a/1e6).toFixed(2)}M`;
    if (a >= 1e3) return `${sign}${(a/1e3).toFixed(2)}K`;
    return n.toLocaleString();
  },
  pct(n) {
    if (n == null || isNaN(n)) return '—';
    const cls = n >= 0 ? 'up' : 'down';
    const arrow = n >= 0 ? '▲' : '▼';
    return `<span class="${cls}">${arrow} ${Math.abs(n).toFixed(2)}%</span>`;
  }
};

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadGlobal() {
  try {
    const { data } = await fetchJSON(`${API}/global`);
    const cur = state.currency;
    $('#total-mc').textContent = fmt.money(data.total_market_cap[cur], cur).replace(/\.\d+/, '');
    $('#total-vol').textContent = fmt.money(data.total_volume[cur], cur).replace(/\.\d+/, '');
    $('#btc-dom').textContent = `${data.market_cap_percentage.btc.toFixed(1)}%`;
    $('#active-coins').textContent = data.active_cryptocurrencies.toLocaleString();
  } catch (e) { console.warn('global error', e); }
}

async function loadCoins() {
  setStatus('Memuat harga…');
  try {
    const url = `${API}/coins/markets?vs_currency=${state.currency}&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=1h,24h,7d`;
    const data = await fetchJSON(url);
    state.coins = data;
    renderCoins(filterCoins());
    setStatus(`Diperbarui: ${new Date().toLocaleTimeString()}`);
  } catch (e) {
    setStatus(`Gagal memuat data. ${e.message}. Coba refresh dalam 1 menit (rate limit CoinGecko).`);
  }
}

function filterCoins() {
  const q = ($('#search').value || '').trim().toLowerCase();
  if (!q) return state.coins;
  return state.coins.filter(c =>
    c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)
  );
}

function renderCoins(coins) {
  const tbody = $('#coins-body');
  if (!coins.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="loading">Tidak ada coin cocok pencarian.</td></tr>`;
    return;
  }
  tbody.innerHTML = coins.map(c => `
    <tr data-id="${c.id}">
      <td>${c.market_cap_rank ?? '—'}</td>
      <td>
        <div class="coin-cell">
          <img src="${c.image}" alt="" loading="lazy" />
          <div>
            <div>${c.name}</div>
            <div class="symbol">${c.symbol}</div>
          </div>
        </div>
      </td>
      <td class="num">${fmt.money(c.current_price)}</td>
      <td class="num">${fmt.pct(c.price_change_percentage_1h_in_currency)}</td>
      <td class="num">${fmt.pct(c.price_change_percentage_24h_in_currency)}</td>
      <td class="num">${fmt.pct(c.price_change_percentage_7d_in_currency)}</td>
      <td class="num hide-sm">${fmt.money(c.market_cap).replace(/\.\d+/, '')}</td>
      <td class="num hide-sm">${fmt.money(c.total_volume).replace(/\.\d+/, '')}</td>
      <td class="num hide-md"><canvas class="spark" data-spark='${JSON.stringify(c.sparkline_in_7d?.price || [])}'></canvas></td>
    </tr>
  `).join('');

  // sparklines
  tbody.querySelectorAll('canvas.spark').forEach(canvas => {
    const data = JSON.parse(canvas.dataset.spark);
    if (!data.length) return;
    const up = data[data.length-1] >= data[0];
    new Chart(canvas, {
      type: 'line',
      data: {
        labels: data.map((_,i) => i),
        datasets: [{ data, borderColor: up ? '#22c55e' : '#ef4444', borderWidth: 1.5, fill: false, pointRadius: 0, tension: .25 }]
      },
      options: {
        responsive: false, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: { x: { display: false }, y: { display: false } }
      }
    });
  });

  // row click -> modal
  tbody.querySelectorAll('tr').forEach(tr => {
    tr.addEventListener('click', () => openDetail(tr.dataset.id));
  });
}

function setStatus(msg) { $('#status').textContent = msg; }

// ---- Detail modal ----
async function openDetail(id) {
  const coin = state.coins.find(c => c.id === id);
  if (!coin) return;
  state.detailCoin = coin;
  $('#modal-img').src = coin.image;
  $('#modal-name').textContent = `${coin.name} (${coin.symbol.toUpperCase()})`;
  $('#modal-price').innerHTML = `${fmt.money(coin.current_price)} · ${fmt.pct(coin.price_change_percentage_24h_in_currency)}`;
  $('#modal').classList.remove('hidden');
  document.querySelectorAll('.range-btn').forEach(b => b.classList.toggle('active', b.dataset.days === '1'));
  await loadDetailChart(id, 1);
}

async function loadDetailChart(id, days) {
  try {
    const url = `${API}/coins/${id}/market_chart?vs_currency=${state.currency}&days=${days}`;
    const data = await fetchJSON(url);
    const points = data.prices.map(p => ({ x: p[0], y: p[1] }));
    const ctx = document.getElementById('detail-chart');
    if (state.detailChart) state.detailChart.destroy();
    const up = points[points.length-1].y >= points[0].y;
    const color = up ? '#22c55e' : '#ef4444';
    state.detailChart = new Chart(ctx, {
      type: 'line',
      data: { datasets: [{ data: points, borderColor: color, backgroundColor: color + '22', fill: true, pointRadius: 0, tension: .2, borderWidth: 2 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false, callbacks: { label: (ctx) => fmt.money(ctx.parsed.y) } } },
        scales: {
          x: { type: 'time' in Chart.registry.scales ? 'time' : 'linear', ticks: { color: '#9aa3c4', maxTicksLimit: 6, callback: (v) => new Date(v).toLocaleDateString() }, grid: { color: 'rgba(255,255,255,.05)' } },
          y: { ticks: { color: '#9aa3c4', callback: (v) => fmt.money(v) }, grid: { color: 'rgba(255,255,255,.05)' } }
        }
      }
    });
  } catch (e) {
    console.warn('chart error', e);
  }
}

function closeModal() {
  $('#modal').classList.add('hidden');
  if (state.detailChart) { state.detailChart.destroy(); state.detailChart = null; }
}

// ---- Theme ----
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $('#theme-toggle').textContent = t === 'light' ? '☀️' : '🌙';
  localStorage.setItem('theme', t);
}

// ---- Init ----
function init() {
  // theme
  applyTheme(localStorage.getItem('theme') || 'dark');
  $('#theme-toggle').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  });

  // currency
  $('#currency').value = state.currency;
  $('#currency').addEventListener('change', (e) => {
    state.currency = e.target.value;
    localStorage.setItem('currency', state.currency);
    loadGlobal();
    loadCoins();
  });

  // search
  $('#search').addEventListener('input', () => renderCoins(filterCoins()));

  // refresh
  $('#refresh').addEventListener('click', () => { loadGlobal(); loadCoins(); });

  // modal
  $('#modal-close').addEventListener('click', closeModal);
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  document.querySelectorAll('.range-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.range-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (state.detailCoin) loadDetailChart(state.detailCoin.id, btn.dataset.days);
    });
  });

  // initial load
  loadGlobal();
  loadCoins();

  // auto-refresh every 60s
  setInterval(() => { loadGlobal(); loadCoins(); }, 60000);
}

document.addEventListener('DOMContentLoaded', init);
