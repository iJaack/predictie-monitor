# Pattern 21 acceptance tests

These tests were delivered tests-first and now verify the Pattern 21 runtime. The original verified-base RED is retained in the private implementation evidence.

## Run

The existing tests and fixture guards require only Node built-ins:

```sh
node --test tests/*.test.cjs
python3 -m unittest discover -s tests -p '*_test.py'
```

Real-browser acceptance uses an already installed Playwright and its Chromium. No project dependency or lockfile is added to this no-build static site:

```sh
PLAYWRIGHT_MODULE=/absolute/path/to/playwright \
  node --test tests/pattern21/acceptance.mjs
```

If Playwright is normally resolvable, omit `PLAYWRIGHT_MODULE`. Optional `PATTERN21_EVIDENCE_DIR` names an existing external directory for synthetic-only computed-style/geometry JSON. No logs, screenshots or measurements are written to the checkout by default. A missing Playwright installation is a setup failure, not an expected acceptance failure.

The six scenarios are Light/Ombra at 466×678, 669×951 and 1280×800. Browser time is fixed to 3 December 2026 at 12:00 UTC and reduced motion is enabled. Both closed and open states are checked. The Node runner reports failed parent scenarios as well as their failed assertion subtests, so distinguish leaf counts from total failures.

Correction coverage checks every summary's actual reading/history/band/marker bounds against that summary, not just document overflow. At 466px the 0–100 track spans the usable row below the question, while each interval retains its proportional position/width. At 669/1280 the figure stays in the existing final grid cell. The current band uses its own readable strip, with history outside the fill. The existing five desktop grid tracks are retained, and the question spans the retired confidence track rather than leaving an empty cell.

Visible-paint acceptance always takes natural-size viewport PNGs in memory, decodes those screenshot pixels and requires a uniform 3×3 interior matching the approved opaque fill, plus adjacent OKLCH ΔL ≥ 0.12. It runs on summary strips in closed/open states and on open detail bands, using identical 38–52 intervals at Low/Medium/High and a no-market example. Samples avoid the ink midpoint/market and rounded border, not the actual band. Optional evidence preserves the original PNGs, exact geometry/RGB and lightness values. A scroll-settle delay allows content-visibility paint to materialize. Navigation waits for DOMContentLoaded followed by explicit synthetic-row hydration, rather than treating an unrelated full-load timeout as an acceptance failure.

## Behavioral contracts

Story IDs map to the approved Pattern 21 v1.1 spec: probability positions and edge widths (US-1), confidence fill/outline/word without three-bar glyph (US-2), band alternatives for positive/negative/tie/no-market (US-3), unchanged market gap colors and signs including both widest-gap signs (US-4), neutral YES/NO outcomes (US-5), tabular Brier numbers and zero/coin/over-coin geometry (US-6), domain separation (US-7), teaching copy (US-8), responsive closed/open rows (US-9).

Tests observe rendered behavior and computed values rather than searching implementation source. Existing site classes locate existing surfaces. The new Brier ruler locator accepts an image-role or SVG accessible name containing “Brier”, with a circle or named HTML point (`data-brier-point`, `brier-point`, `brier-dot`) and a line or named coin reference (`data-brier-coin`, `brier-coin`, `brier-reference`). These are locator alternatives, not a prescribed implementation. If equivalent accessible markup uses other primitives, update that locator without weakening numeric/position assertions. The ruler's upper endpoint is not fixed, only the approved zero, 0.25 reference and beyond-coin relationships are asserted.

Low confidence is an opaque sRGB mix of 24% `--pd-band-0` against `--jk-bg`, Medium 56%, High 100%. The same paint and 1px ink outline are verified on the detail and closed-row bands. Opaque page mixing is required to avoid the detail track changing the fill. The coordinator approved literal 24/56/100 weights, so tests do not silently accept the conditional 32% Ombra fallback. Numerical OKLCH/contrast feasibility belongs to the accessibility lane.

Probability edge tests retain the baseline 0.8 percentage-point minimum visible band width, even at 100%. They do not silently change existing probability behavior. Full-history sparkline scaling remains owned by the existing figure suite, not redefined as a fixed 0–100 domain here. These acceptance tests target the 0–100 detail probability band.

## Synthetic fixture reuse for screenshot QA

Use `tests/fixtures/synthetic/pattern21.json`, never `data/predictions.json`. It has nine active examples and five resolved examples, all explicitly fictional and only example.com source/market URLs. IDs `synthetic-p21-0/1/2` isolate Low/Medium/High at the same 38–52 band and 45 midpoint. They exercise +14/−14/zero market gaps. `synthetic-p21-3` has no market and shares Low with a different domain. All five domains are represented. `synthetic-edge-0/1/2` exercise zero/full/whole-width positions. Resolved IDs 0–4 exercise Brier 0/.125/.25/.5/missing and both outcomes.

The acceptance server never reads production JSON. `/data/predictions.json` is fulfilled directly from the synthetic fixture before any file read. Only index, assets and vendor paths are otherwise allowed, and external browser requests are blocked. For independent screenshot QA, use the same fail-closed serving pattern or an isolated site copy that contains index/assets/vendor and this fixture at data/predictions.json, with no production data copied. A browser route alone against an unrestricted production-data server is not the recommended fallback. Capture both themes at the three required sizes, opening synthetic rows for details. Keep captures outside the checkout.

The negative widest-gap test temporarily fulfills the same synthetic response with the negative example changed to a −20 gap and 65 market price, then restores the original response before later checks and captures. It does not modify the fixture file or any production object. Other assertions use the original captured snapshot.

Optional developer captures: set `PATTERN21_SCREENSHOTS=1` together with an existing external `PATTERN21_EVIDENCE_DIR`. This writes open, closed, resolved and help captures for each viewport/theme. Native Enter/Space summary toggling and summary question naming are checked in every scenario. These developer captures do not replace independent QA of the exact candidate.
