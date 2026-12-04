// Token Launch Radar dashboard: renders window.RADAR (written beside this
// page as ../data.js by the entry's program) as a sortable, filterable
// board with a detail view per protocol. No network, no framework.

const R = window.RADAR;
const rows = R.rows;
const $ = (id) => document.getElementById(id);

function money(v) {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v}`;
}

function pct(v) {
  if (v === null) return '<span class="chains">n/a</span>';
  const cls = v >= 0 ? 'up' : 'down';
  return `<span class="${cls}">${v >= 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
}

function esc(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function renderStats() {
  const combined = rows.reduce((a, r) => a + r.implied_value_usd, 0);
  const stats = [
    [R.protocol_count, 'protocols scanned'],
    [rows.length, 'pre-token on the board'],
    [`${R.watchlist_count}/${R.watchlist_count}`, 'watchlist covered'],
    [money(combined), 'combined implied value'],
  ];
  $('stats').innerHTML = stats
    .map(([v, label]) => `<div class="stat"><b>${v}</b><span>${label}</span></div>`)
    .join('');
  $('source').textContent = `Snapshot: ${R.source} - as of ${R.as_of}. Watchlist floor: ${money(R.floor_usd)} TVL.`;
}

function fillFilters() {
  const cats = [...new Set(rows.map((r) => r.category).filter(Boolean))].sort();
  $('f-category').innerHTML =
    '<option value="">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  const chains = [...new Set(rows.flatMap((r) => r.chains))].sort();
  $('f-chain').innerHTML =
    '<option value="">All chains</option>' + chains.map((c) => `<option>${esc(c)}</option>`).join('');
}

function currentRows() {
  const q = $('q').value.trim().toLowerCase();
  const cat = $('f-category').value;
  const chain = $('f-chain').value;
  const watchOnly = $('f-watch').checked;
  const sort = $('f-sort').value;
  let out = rows.filter((r) => {
    if (q && !r.name.toLowerCase().includes(q) && !r.slug.includes(q)) return false;
    if (cat && r.category !== cat) return false;
    if (chain && !r.chains.includes(chain)) return false;
    if (watchOnly && !r.watchlist) return false;
    return true;
  });
  const by = {
    rank: (a, b) => a.rank - b.rank,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    change: (a, b) => (b.change_7d ?? -Infinity) - (a.change_7d ?? -Infinity),
    seasoning: (a, b) => b.seasoning - a.seasoning,
  }[sort];
  out = [...out].sort(by);
  return out;
}

function renderBoard() {
  const out = currentRows();
  $('count').textContent = `${out.length} on screen`;
  $('empty').hidden = out.length > 0;
  $('rows').innerHTML = out
    .map(
      (r) => `<tr data-slug="${esc(r.slug)}">
        <td class="num">${r.rank}</td>
        <td><span class="pname">${esc(r.name)}</span><span class="pcat">${esc(r.category ?? 'Uncategorised')}</span></td>
        <td class="chains">${esc(r.chains.slice(0, 3).join(', '))}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</td>
        <td class="num">${money(r.tvl_usd)}</td>
        <td class="num">${pct(r.change_7d)}</td>
        <td class="num">${r.multiple.toFixed(2)}x</td>
        <td class="num implied">${money(r.implied_value_usd)}</td>
        <td>${r.watchlist ? '<span class="badge">Watchlist</span>' : ''}</td>
      </tr>`,
    )
    .join('');
  for (const tr of document.querySelectorAll('#rows tr')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug));
  }
}

function ageText(listedAt) {
  if (!listedAt) return 'untracked start';
  const years = (Date.parse(R.as_of) - Date.parse(listedAt)) / (365.25 * 24 * 3600 * 1000);
  return `${years.toFixed(1)} years tracked`;
}

function openDetail(slug) {
  const r = rows.find((x) => x.slug === slug);
  if (!r) return;
  const steps = r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('');
  $('detail-body').innerHTML = `
    <h2>${esc(r.name)}</h2>
    <p class="sub">Rank #${r.rank} of ${rows.length} - ${esc(r.category ?? 'Uncategorised')} - ${esc(r.chains.join(', '))}${r.watchlist ? ' - on the house watchlist' : ''}</p>
    <div class="kv">
      <div><b>${money(r.implied_value_usd)}</b><span>Implied value</span></div>
      <div><b>${money(r.tvl_usd)}</b><span>TVL</span></div>
      <div><b>${r.change_7d === null ? 'n/a' : `${r.change_7d.toFixed(1)}%`}</b><span>TVL change, 7d</span></div>
      <div><b>${ageText(r.listed_at)}</b><span>With no token yet</span></div>
    </div>
    <h3>Why this value</h3>
    <p class="formula">TVL ${money(r.tvl_usd)} x peer multiple ${r.multiple.toFixed(2)}x x momentum ${r.momentum.toFixed(2)} x seasoning ${r.seasoning.toFixed(2)} = ${money(r.implied_value_usd)}</p>
    <p>The peer multiple is the median market-cap/TVL of traded protocols in ${esc(r.category ?? 'this category')}, learned from the same snapshot. Momentum follows the seven-day TVL change; seasoning grows the longer a protocol has run with no token.</p>
    <h3>Farm plan</h3>
    <ol class="plan">${steps}</ol>`;
  $('detail').hidden = false;
}

$('close').addEventListener('click', () => { $('detail').hidden = true; });
for (const id of ['q', 'f-category', 'f-chain', 'f-sort', 'f-watch']) {
  $(id).addEventListener('input', renderBoard);
  $(id).addEventListener('change', renderBoard);
}

renderStats();
fillFilters();
renderBoard();
