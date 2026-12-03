// Run explicitly: PLAYWRIGHT_MODULE=/absolute/path/to/playwright node --test tests/pattern21/acceptance.mjs
// Synthetic-only browser server. No production data is ever read or served.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const fixture = JSON.parse(await readFile(new URL('../fixtures/synthetic/pattern21.json', import.meta.url), 'utf8'));
let browser, server, origin;
before(async () => {
  assert.match(fixture.note, /Synthetic/);
  server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);
      if (pathname === '/data/predictions.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(fixture)); return;
      }
      if (!(pathname === '/' || pathname === '/index.html' || /^\/(assets|vendor)\//.test(pathname))) {
        res.writeHead(403); res.end('Synthetic test server: denied'); return;
      }
      const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(root) || !['.html', '.css', '.js', '.svg', '.woff2'].includes(path.extname(file))) {
        res.writeHead(403); res.end('Denied'); return;
      }
      const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] }); res.end(await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

for (const theme of ['light', 'dark']) for (const [width, height] of [[466,678],[669,951],[1280,800]]) {
  test(`${theme} ${width}x${height}`, async t => {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Fail closed on any external request, including fixture source links.
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.clock.install({ time: new Date('2026-12-03T12:00:00Z') });
    try {
      await page.goto(`${origin}/?theme=${theme}`);
      await page.locator('#f-synthetic-p21-0').waitFor();
      await page.evaluate(() => { document.querySelectorAll('details.fc').forEach(el => { el.open = true; }); });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const view = await page.evaluate(() => {
        const style = el => getComputedStyle(el);
        // Canvas normalizes RGB, rgba and color(srgb ...) without depending on CSS serialization.
        const rgba = color => { const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
          const ctx=canvas.getContext('2d');ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
          const bytes=[...ctx.getImageData(0,0,1,1).data];return [...bytes.slice(0,3),bytes[3]/255]; };
        const rect = el => { const r = el.getBoundingClientRect(); return { x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom }; };
        const probe = value => { const el = document.createElement('span'); el.style.color = value; document.body.append(el); const c = style(el).color; el.remove(); return c; };
        const rows = [...document.querySelectorAll('details.fc')].map(el => {
          const band = el.querySelector('.band'); const range = el.querySelector('.band-range');
          const mid = el.querySelector('.band-mid'); const track = el.querySelector('.band-track');
          const gap = el.querySelector('.gap'); const domain = el.querySelector('.fc-line .m');
          return { id:el.id.slice(2),label:band?.getAttribute('aria-label'),fill:range && style(range).backgroundColor,
            rgba:range && rgba(style(range).backgroundColor),opacity:range && style(range).opacity,outline:range && { border:style(range).borderTopWidth,borderColor:style(range).borderTopColor,shadow:style(range).boxShadow },
            range:range && rect(range), mid:mid && rect(mid), track:track && rect(track),
            detail:el.querySelector('.fc-body').textContent,
            glyph:!!el.querySelector('.conf i'), gap:gap && {text:gap.textContent,color:style(gap).color},
            domain:domain?.textContent.trim(),dot:domain?.querySelector('.dot') && style(domain.querySelector('.dot')).backgroundColor,
            question:rect(el.querySelector('.q')), figure:rect(el.querySelector('[data-forecast-figure="list"]')) };
        });
        const resolved = [...document.querySelectorAll('#resolved li')].map(el => {
          const outcome = el.querySelector('.c-out'), score = el.querySelector('.c-brier');
          const ruler = el.querySelector('[role="img"][aria-label*="Brier" i],svg[aria-label*="Brier" i]');
          const point = ruler?.querySelector('circle,[data-brier-point],.brier-point,.brier-dot');
          const coin = ruler?.querySelector('[data-brier-coin],.brier-coin,.brier-reference,line');
          return {outcome:outcome?.textContent.trim(),color:outcome && style(outcome).color,score:score?.textContent.trim(),
            tabular:score && style(score).fontVariantNumeric,ruler:ruler && {label:ruler.getAttribute('aria-label'),rect:rect(ruler),point:point && rect(point),coin:coin && rect(coin)}};
        });
        const help = document.querySelector('[aria-labelledby="how-t"]') || document.getElementById('how-t')?.parentElement;
        const mark = document.querySelector('#nGap .jk-mark');
        return { grid:rect(document.querySelector('#grid')),rows,resolved,help:help?.textContent, ink:probe('var(--jk-ink)'),base:probe('var(--pd-band-0)'),baseRgba:rgba(probe('var(--pd-band-0)')),bgRgba:rgba(probe('var(--jk-bg)')),ok:probe('var(--jk-ok)'),fail:probe('var(--jk-fail)'),
          mark:mark && {text:mark.textContent,color:style(mark).backgroundColor}, chips:document.querySelector('#domFilter')?.textContent || document.querySelector('[aria-label="Domain"]')?.textContent,
          chart:!!document.querySelector('#domainChart svg,#domainChart,.chartbox svg'),overflow:document.documentElement.scrollWidth > innerWidth,
          theme:document.documentElement.dataset.theme };
      });
      if (process.env.PATTERN21_EVIDENCE_DIR) await writeFile(path.join(process.env.PATTERN21_EVIDENCE_DIR, `measures-${theme}-${width}.json`), JSON.stringify(view, null, 2) + '\n');
      const row = i => view.rows.find(r => r.id === `synthetic-p21-${i}`);
      await t.test('US-1 position: interval, midpoint and edge widths remain on 0–100', () => {
        for (const p of fixture.predictions) {
          const r = view.rows.find(r => r.id === p.id); assert.ok(r.track.width > 0);
          const x = r.mid.x + r.mid.width/2;
          assert.ok(Math.abs((x-r.track.x)/r.track.width*100-p.midpoint) < 1, `${p.id}: midpoint position`);
          assert.ok(Math.abs((r.range.x-r.track.x)/r.track.width*100-p.probLow) < 1, `${p.id}: band left`);
          assert.ok(Math.abs(r.range.width/r.track.width*100-Math.max(.8,p.probHigh-p.probLow)) < 1, `${p.id}: band width`);
        }
      });
      for (const [i,alpha] of [[0,.24],[1,.56],[2,1]]) await t.test(`US-2 fill: ${fixture.predictions[i].confidence} value and persistent 1px ink outline`, () => {
        const r=row(i); assert.ok(r.rgba, 'band has a computed fill');
        // Approved handoff requires opaque sRGB mixing against page ground, not alpha paint.
        const expected = view.baseRgba.slice(0,3).map((v,k) => alpha*v+(1-alpha)*view.bgRgba[k]);
        assert.ok(r.rgba.slice(0,3).every((v,k)=>Math.abs(v-expected[k])<=2),'opaque --pd-band-0 sRGB mix against --jk-bg at approved weight');
        assert.equal(r.rgba[3],1,'fill is opaque so the track cannot alter confidence value');
        assert.equal(Number(r.opacity),1,'outline must not be faded with the whole band');
        assert.ok((r.outline.border==='1px' && r.outline.borderColor===view.ink) || (r.outline.shadow.includes(view.ink) && /\b1px\b/.test(r.outline.shadow)), '1px ink outline');
      });
      await t.test('US-2 words/glyph: confidence word in details, no three-bar object', () => {
        for(let i=0;i<3;i++){ assert.match(row(i).detail,new RegExp(fixture.predictions[i].confidence)); assert.equal(row(i).glyph,false,'three bars removed'); }
      });
      for (let i=0;i<4;i++) await t.test(`US-3 alternative: ${['positive','negative','tie','no-market'][i]}`, () => {
        const label=row(i).label?.toLowerCase(); assert.ok(label);
        assert.match(label,/band 38 to 52 percent/); assert.match(label,/midpoint 45/);
        assert.match(label,new RegExp(`confidence ${fixture.predictions[i].confidence.toLowerCase()}`));
        if(i===0){assert.match(label,/market 31/);assert.match(label,/14 points above the market/);}
        if(i===1){assert.match(label,/market 59/);assert.match(label,/14 points below the market/);}
        if(i===2){assert.match(label,/market 45/);assert.match(label,/level|equal|same|0 points/);}
        if(i===3)assert.match(label,/no (?:liquid )?market|market unavailable/);
      });
      await t.test('US-4 gap: existing semantic colors, signs and widest-gap mark preserved', () => {
        assert.equal(row(0).gap.color,view.ok); assert.match(row(0).gap.text,/\+14/);
        assert.equal(row(1).gap.color,view.fail); assert.match(row(1).gap.text,/[−-]14/);
        assert.ok(![view.ok,view.fail].includes(row(2).gap.color),'tie is neutral');
        assert.ok(view.mark,'widest-gap jk-mark exists'); assert.equal(view.mark.color,view.ok);
      });
      await t.test('US-4 negative widest-gap mark retains fail background and below wording', async () => {
        const negative=structuredClone(fixture);
        negative.predictions[1].market.gapPts=-20;
        negative.predictions[1].market.yesPrice=65;
        await page.route('**/data/predictions.json', route=>route.fulfill({json:negative}));
        await page.reload();await page.locator('#nGap .jk-mark.neg').waitFor({state:'attached'});
        assert.equal(await page.locator('#nGap .jk-mark').evaluate(el=>getComputedStyle(el).backgroundColor),view.fail);
        assert.match(await page.locator('#cmpGap').textContent(),/below the market/);
        await page.unroute('**/data/predictions.json');
        await page.reload();await page.locator('#f-synthetic-p21-0').waitFor();
        await page.evaluate(()=>document.querySelectorAll('details.fc').forEach(el=>{el.open=true;}));
      });
      for (const outcome of ['YES','NO']) await t.test(`US-5 outcome: ${outcome} is ink, not success/failure color`, () => {
        const rows=view.resolved.filter(r=>r.outcome?.toUpperCase()===outcome);assert.ok(rows.length);
        for(const r of rows){assert.equal(r.color,view.ink);assert.equal(r.outcome,outcome);}
      });
      const centers=[];
      for(let i=0;i<4;i++) await t.test(`US-6 ruler: Brier ${fixture.resolved[i].brier.toFixed(3)}, tabular number and coin placement`, () => {
        const r=view.resolved[i], value=fixture.resolved[i].brier;
        assert.ok(r.score.includes(value.toFixed(3)),`numeric Brier ${value}`); assert.match(r.tabular,/tabular-nums/);
        assert.ok(r.ruler,`accessible Brier ruler for ${value}`); assert.match(r.ruler.label,/0\.25|coin/i);
        assert.ok(r.ruler.point && r.ruler.coin,'Brier point and coin reference are visible');
        const center=mark=>mark.x+mark.width/2, x=center(r.ruler.point), coin=center(r.ruler.coin), start=r.ruler.rect.x, end=start+r.ruler.rect.width;
        assert.ok(x>=start-1 && x<=end+1,'point within ruler');
        if(value===0)assert.ok(x<=start+5,'zero at left');
        if(value<.25)assert.ok(x<coin,'below coin');
        if(value===.25)assert.ok(Math.abs(x-coin)<1.5,'coin score aligns');
        if(value>.25)assert.ok(x>coin,'over-coin score beyond reference');
        centers.push((x-start)/r.ruler.rect.width);
      });
      await t.test('US-6 missing score: no fabricated zero point', () => {
        assert.ok(!view.resolved[4].ruler,'missing score is not a zero point');
        assert.ok(!view.resolved[4].score.includes('0.000'),'missing number is not zero');
        if(centers.length===4)assert.ok(centers.every((x,i)=>i===0 || x>centers[i-1]),'score positions increase');
      });
      await t.test('US-7 domains: all five hues/words remain separate from confidence', () => {
        const first=Array.from({length:5},(_,i)=>row(i)); assert.equal(new Set(first.map(r=>r.dot)).size,5,'five domain colors');
        for(let i=0;i<5;i++){ assert.equal(first[i].domain,fixture.predictions[i].domain); assert.ok(view.chips?.includes(first[i].domain),'domain chip retained'); }
        assert.ok(view.chart,'domain chart retained'); assert.equal(row(0).fill,row(3).fill,'same confidence across domains has same band fill');
      });
      await t.test('US-8 help: exact confidence teaching', () => {
        assert.ok(view.help?.includes('Confidence is how full the band is: pale is low, solid is high.'));
      });
      await t.test('US-8 market help remains unchanged', () => {
        assert.ok(view.help?.includes('Where a liquid market exists, its YES price is a diamond. The gap is my midpoint minus that price.'));
      });
      if (process.env.PATTERN21_SCREENSHOTS === '1') {
        const dir = process.env.PATTERN21_EVIDENCE_DIR;
        await page.locator('#f-synthetic-p21-0').scrollIntoViewIfNeeded();
        await page.screenshot({path:path.join(dir,`viewport-open-${theme}-${width}.png`)});
        await page.locator('#grid').screenshot({path:path.join(dir,`open-${theme}-${width}.png`)});
        await page.locator('#resolved').screenshot({path:path.join(dir,`resolved-${theme}-${width}.png`)});
        await page.locator('[aria-labelledby="how-t"]').scrollIntoViewIfNeeded();
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        await page.locator('[aria-labelledby="how-t"]').screenshot({path:path.join(dir,`help-${theme}-${width}.png`)});
      }
      await t.test('US-9 responsive: open and closed rows fit, mobile figure below question', async () => {
        assert.deepEqual(errors,[],'no browser runtime errors'); assert.equal(view.theme,theme); assert.equal(view.overflow,false);
        for(const r of view.rows){if(width===466)assert.ok(r.figure.y>=r.question.bottom-1,'figure below question');}
        await page.evaluate(()=>document.querySelectorAll('details.fc').forEach(el=>{el.open=false;}));
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      });
      await t.test('US-2/3 closed bands retain opaque fill, ink outline and semantic names', async () => {
        for(let i=0;i<4;i++) {
          const el=page.locator(`#f-synthetic-p21-${i} [data-forecast-figure="list"]`);
          const mark=el.locator('.jk-figure-band');
          const actual=await mark.evaluate(el=>({fill:getComputedStyle(el).fill,stroke:getComputedStyle(el).stroke,width:getComputedStyle(el).strokeWidth}));
          const detail=view.rows.find(r=>r.id===`synthetic-p21-${i}`);
          assert.equal(actual.fill,detail.fill);
          assert.equal(actual.stroke,view.ink);assert.equal(actual.width,'1px');
          const alt=await el.locator('.jk-figure-alt').textContent();
          assert.ok(alt.includes(detail.label),JSON.stringify({alt,label:detail.label}));
        }
      });
      await t.test('US-9 native summary keyboard opens and closes without losing question', async () => {
        const summary=page.locator('#f-synthetic-p21-0 > summary');
        await summary.focus();await page.keyboard.press('Enter');
        assert.equal(await summary.evaluate(el=>el.parentElement.open),true);
        await page.keyboard.press('Space');
        assert.equal(await summary.evaluate(el=>el.parentElement.open),false);
        assert.ok((await summary.ariaSnapshot()).includes(fixture.predictions[0].question));
      });
      if (process.env.PATTERN21_SCREENSHOTS === '1') {
        await page.locator('#grid').screenshot({path:path.join(process.env.PATTERN21_EVIDENCE_DIR,`closed-${theme}-${width}.png`)});
        await page.locator('#f-synthetic-p21-0').scrollIntoViewIfNeeded();
        await page.screenshot({path:path.join(process.env.PATTERN21_EVIDENCE_DIR,`viewport-closed-${theme}-${width}.png`)});
      }
    } finally { await page.close(); }
  });
}
