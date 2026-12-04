# Token Launch Radar

A radar for token launches that have not happened yet. It reads a sealed
DefiLlama snapshot of 758 protocols, finds the ones that still record no
token, and ranks them by what their launch would be worth - each with a
concrete plan for farming it before the token exists.

## The model

Nothing in the snapshot says what a launch is worth, so the model learns
it from the snapshot itself:

- **Universe.** Every protocol with no token recorded (`gecko_id` and
  `symbol` both null) that is not a wrapped, staked or bridged product of
  a token that already trades, not a versioned re-release and not an
  exchange's own product - the house watchlist's exclusion logic applied
  to all 758 protocols, not just the ones above its $50M floor. That
  leaves 198 candidates, including all 40 watchlist protocols.
- **Implied value.** Protocols whose token already trades reveal what
  the market pays per TVL dollar in each category. A candidate's implied
  value is `TVL x median(mcap/TVL of its category's traded peers)`,
  adjusted by momentum (seven-day TVL change) and seasoning (years
  tracked with no token). No protocol is named in the model.
- **Farm plans.** Generated per protocol from its category and chains:
  onboarding, the core product action to repeat, a weekly cadence, and
  snapshot hygiene - each step with a cost or a duration.

## Run it

Node 22.18 or later, standard library only:

```
MAKEFUN_OUTPUT_DIR=out node main.ts --input <directory with snapshot.json>
```

This writes `board.json` (the ranked board), `data.js` (the dashboard's
data), `dashboard/` and `screenshots/` copies, and `dossier.json` built
by `vendor/makefun-board.ts`. The program refuses to write a board that
breaks the gate's shape (row count, watchlist coverage, rank order, farm
step lengths).

## The dashboard

`dashboard/` is a static page with no network calls: a sortable,
filterable board (search, category, chain, watchlist-only), a detail
view per protocol showing the value's arithmetic and the farm plan, and
the model stated up front.

## On make.fun

[![Live rank on make.fun](https://make.fun/badge/token-radar-01/karelstore4-cloud/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Live reward on make.fun](https://make.fun/badge/token-radar-01/karelstore4-cloud/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

## License

MIT - see LICENSE.
