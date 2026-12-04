// Token launch radar model.
//
// The snapshot carries no ranking, no implied value and no farm plan: this
// module derives all three from the snapshot's own figures.
//
// Who is on the board: every protocol that records no token (both gecko_id
// and symbol null) and is not a wrapped, staked or bridged product of a
// token that already trades, not an exchange's own product and not a
// versioned re-release of a protocol that already launched. That is the
// watchlist's exclusion logic applied to the whole snapshot, not only to
// the protocols above its $50M floor: the floor is where the house started
// reading, not where a radar stops.
//
// What a launch would be worth: protocols whose token already trades tell
// us what the market pays per dollar of TVL in each category. The model
// takes the median market-cap/TVL ratio of the token-bearing protocols in
// the protocol's own category (the global median when a category has too
// few traded peers) and multiplies the protocol's TVL by it. Two
// adjustments follow from the same record: momentum, from the seven-day
// TVL change, and seasoning, from how long DefiLlama has tracked the
// protocol with no token yet. No protocol is named anywhere in the model.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RadarRow extends Row {
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  multiple: number;
  momentum: number;
  seasoning: number;
  watchlist: boolean;
}

export function parseSnapshot(text: string): Snapshot {
  const snap = JSON.parse(text) as Snapshot;
  if (!Array.isArray(snap.protocols) || !Array.isArray(snap.watchlist)) {
    throw new Error('snapshot: protocols and watchlist must be arrays');
  }
  return snap;
}

const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;

/** True when the protocol is a product of a token that already trades. */
export function isProductOfTradedToken(p: Protocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return true;
  if (VERSION_SUFFIX.test(p.name)) return true;
  if (PRODUCT_WORD.test(p.name)) return true;
  return EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x));
}

/** True when the protocol records no token in the snapshot. */
export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The market's price per TVL dollar, per category, learned from the
 * protocols in the snapshot whose token already trades.
 */
export function categoryMultiples(snap: Snapshot): Map<string, number> {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snap.protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    all.push(ratio);
    const key = p.category ?? '(none)';
    const list = ratios.get(key) ?? [];
    list.push(ratio);
    ratios.set(key, list);
  }
  const globalMedian = median(all);
  const multiples = new Map<string, number>();
  for (const [key, list] of ratios) {
    multiples.set(key, list.length >= 3 ? median(list) : globalMedian);
  }
  multiples.set('(global)', globalMedian);
  return multiples;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Momentum factor from the seven-day TVL change, in per cent. */
export function momentumOf(change7d: number | null): number {
  if (change7d === null) return 1;
  return 1 + (clamp(change7d, -25, 50) / 100) * 0.6;
}

/** Seasoning factor: years tracked with no token yet, capped at six. */
export function seasoningOf(listedAt: string | null, asOf: string): number {
  if (listedAt === null) return 1;
  const years = (Date.parse(asOf) - Date.parse(listedAt)) / (365.25 * 24 * 3600 * 1000);
  if (!Number.isFinite(years) || years <= 0) return 1;
  return 1 + Math.min(years, 6) * 0.05;
}

/** Compact dollar text for farm plans: $2.4M, $850K, $12B. */
export function moneyShort(v: number): string {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${Math.round(v / 1e3)}K`;
  return `$${Math.round(v)}`;
}

const GAS_BY_CHAIN: Array<[RegExp, string]> = [
  [/ethereum/i, 'about $5-25 per transaction in Ethereum gas'],
  [/solana/i, 'well under $0.10 per transaction in Solana fees'],
  [/base|arbitrum|optimism|linea|scroll|zksync|polygon|bsc|bnb|avalanche|gnosis/i, 'usually under $0.50 per transaction in gas'],
];

function gasText(chains: string[]): string {
  for (const chain of chains) {
    for (const [pattern, text] of GAS_BY_CHAIN) {
      if (pattern.test(chain)) return text;
    }
  }
  return 'a few dollars per transaction in gas at most';
}

/** The core-product action a farmer repeats, by DefiLlama category. */
function coreAction(p: Protocol): string {
  const cat = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (cat.includes('dex') || cat.includes('swap')) {
    return `Trade on ${name} weekly and add two-sided liquidity to one of its main pairs, so your wallet shows both swap volume and LP depth over time`;
  }
  if (cat.includes('lending') || cat.includes('borrow')) {
    return `Supply a blue-chip asset on ${name} and keep a modest borrow open against it, repaying and re-borrowing monthly so the position reads as real credit use, not a one-off deposit`;
  }
  if (cat.includes('cdp') || cat.includes('stable')) {
    return `Open a collateralised position on ${name}: deposit collateral, mint a conservative amount of its stablecoin at under 50% of the liquidation limit, and hold or deploy the minted balance`;
  }
  if (cat.includes('perp') || cat.includes('derivative') || cat.includes('options')) {
    return `Trade small, regular size on ${name} - one or two hedged positions a week - building genuine volume history without directional gambling`;
  }
  if (cat.includes('yield') || cat.includes('curator') || cat.includes('allocator') || cat.includes('vault')) {
    return `Deposit into one of ${name}'s flagship vaults and leave the position untouched; curator and allocator vaults reward duration and balance more than transaction count`;
  }
  if (cat.includes('bridge')) {
    return `Bridge real transfers through ${name} in both directions at least twice a month, varying routes and amounts so the history reads as genuine cross-chain use`;
  }
  if (cat.includes('launchpad') || cat.includes('ido')) {
    return `Complete ${name}'s participation requirements early - registration, staking or allowlist tasks - and take part in at least one sale or launch it hosts`;
  }
  if (cat.includes('rwa')) {
    return `Finish ${name}'s onboarding or KYC if it asks for it, then make one real allocation, however small; verified, funded accounts are what RWA launches reward`;
  }
  if (cat.includes('nft') || cat.includes('gaming') || cat.includes('game')) {
    return `Use ${name}'s core product weekly - mint, trade or play with a funded wallet - so your activity predates any snapshot by months, not days`;
  }
  return `Use ${name}'s core product on a weekly cadence with a funded wallet, favouring the features it promotes most, so the wallet's history is long and varied`;
}

/**
 * A concrete farm plan for one protocol: onboard, do the core action,
 * keep a cadence, and stay snapshot-ready. Every step names a cost or a
 * duration, as a plan a reader can budget against.
 */
export function farmSteps(p: Protocol): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const chainList = p.chains.length > 1 ? `${p.chains.slice(0, 3).join(', ')}` : chain;
  const tier =
    p.tvl_usd >= 250_000_000
      ? 'a $1,000-5,000 position is a meaningful share of a wallet here; smaller balances still register but rank lower in most points systems'
      : p.tvl_usd >= 50_000_000
        ? 'a $500-2,000 position puts you in the active middle of its user base; below $100 the balance rarely survives sybil filters'
        : 'a $100-500 position is proportionally large at this size; early, small and consistent beats late and big';
  const steps = [
    `Week 1: open ${p.name} on ${chainList}, connect a wallet you control and complete its onboarding or points-program enrolment if it runs one. Cost: ${gasText(p.chains)}; time: about 20 minutes.`,
    `${coreAction(p)}. Budget: ${tier}.`,
    `Keep a weekly cadence for at least 8-12 weeks: one or two genuine sessions a week, roughly 15 minutes each, beats a single burst - most snapshots weight account age and active weeks.`,
    `Stay snapshot-ready: keep the position open rather than withdrawing after each session, follow ${p.name}'s official announcements monthly, and never run the same pattern from several wallets - linked wallets are the first thing filtered out.`,
  ];
  return steps;
}

/** Build the ranked board and the richer radar rows the dashboard shows. */
export function buildRadar(snap: Snapshot): { board: Row[]; radar: RadarRow[] } {
  const multiples = categoryMultiples(snap);
  const globalMultiple = multiples.get('(global)')!;
  const watch = new Set(snap.watchlist);
  const candidates = snap.protocols.filter((p) => recordsNoToken(p) && !isProductOfTradedToken(p));
  const scored = candidates.map((p) => {
    const multiple = clamp(multiples.get(p.category ?? '(none)') ?? globalMultiple, 0.05, 1.5);
    const momentum = momentumOf(p.change_7d);
    const seasoning = seasoningOf(p.listed_at, snap.as_of);
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * seasoning));
    return { p, multiple, momentum, seasoning, implied };
  });
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));
  const radar: RadarRow[] = scored.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: i + 1,
    implied_value_usd: s.implied,
    farm_steps: farmSteps(s.p),
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    multiple: Math.round(s.multiple * 1000) / 1000,
    momentum: Math.round(s.momentum * 1000) / 1000,
    seasoning: Math.round(s.seasoning * 1000) / 1000,
    watchlist: watch.has(s.p.slug),
  }));
  const board: Row[] = radar.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
  }));
  return { board, radar };
}

/** Self-check against the gate's shape; returns the first problem or null. */
export function boardIssue(board: Row[], snap: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, needs 100 to 4000`;
  const slugs = new Set(snap.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  let allEqual = true;
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (!slugs.has(row.slug)) return `row ${row.slug}: not a snapshot protocol`;
    if (seen.has(row.slug)) return `row ${row.slug}: duplicate slug`;
    seen.add(row.slug);
    if (row.rank !== i + 1) return `row ${row.slug}: rank ${row.rank}, expected ${i + 1}`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `row ${row.slug}: bad implied value`;
    if (row.implied_value_usd > prev) return `row ${row.slug}: implied value rises with rank`;
    if (row.implied_value_usd !== board[0]!.implied_value_usd) allEqual = false;
    prev = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `row ${row.slug}: ${row.farm_steps.length} farm steps`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${row.slug}: farm step of ${len} characters`;
    }
  }
  if (allEqual) return 'every implied value is the same: not a ranking';
  for (const slug of snap.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol ${slug} missing from the board`;
  }
  return null;
}

/** The dashboard's data file: the radar rows plus the model's own notes. */
export function dataScript(radar: RadarRow[], snap: Snapshot): string {
  const payload = {
    as_of: snap.as_of,
    source: snap.source,
    floor_usd: snap.floor_usd,
    protocol_count: snap.protocols.length,
    watchlist_count: snap.watchlist.length,
    rows: radar,
  };
  return `window.RADAR = ${JSON.stringify(payload)};\n`;
}
