// Pilote de transport et de rendu synthétique. Les deux vues exposent leurs captures indépendantes.
// Remplacer issue/deliver/capture par les points CG-E pour rejouer verifyLatest sur les moteurs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { requests } from './fixtures.mjs';

function verifyLatest(observed, latest) {
  for (const mode of ['2D','3D']) {
    assert.equal(observed[mode].zoneId,latest.zoneId,mode+' zone');
    assert.equal(observed[mode].boundary,latest.boundary,mode+' contour');
    assert.equal(observed[mode].styleRevision,latest.styleRevision,mode+' style');
    assert.deepEqual(observed[mode].geometry,latest.geometry,mode+' géométrie');
  }
}

test('R→B→R, même zone : réception 3, 2, 1 ; détecter le garde limité à la couleur',async t=>{
  assert.equal(new Set(requests.map(r=>r.zoneId)).size,1);
  assert.deepEqual(requests.map(r=>r.boundary),['#FF0000','#0000FF','#FF0000']);
  assert.equal(new Set(requests.map(r=>JSON.stringify(r.geometry))).size,3);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  for(const guard of ['request','style']) {
    const page=await browser.newPage();
    await page.route('https://colorgram.test/',r=>r.fulfill({contentType:'text/html',body:'<main></main>'}));
    await page.goto('https://colorgram.test/');
    const received=requests.map(()=>Promise.withResolvers());
    await page.route('**/geometry/*',route=>{
      const n=Number(route.request().url().split('/').at(-1));
      received[n-1].resolve(route);
    });
    await page.evaluate(({requests,guard})=>{
      const latest=requests.at(-1);
      window.views={'2D':structuredClone(latest),'3D':null};
      window.jobs=requests.map(req=>fetch('/geometry/'+req.request).then(r=>r.json()).then(payload=>{
        if(guard==='request' ? payload.request===latest.request : payload.styleRevision===latest.styleRevision) {
          window.views['3D']=payload;
        }
      }));
    },{requests,guard});
    const routes=await Promise.all(received.map(d=>d.promise));
    for (const i of [2,1,0]) {
      await routes[i].fulfill({json:requests[i]});
      await page.evaluate(i=>window.jobs[i],i);
      const actual=await page.evaluate(()=>window.views);
      if(guard==='style' && i===0) {
        assert.equal(actual['3D'].styleRevision,requests[2].styleRevision);
        assert.deepEqual(actual['3D'].geometry,requests[0].geometry);
        assert.throws(()=>verifyLatest(actual,requests[2]),/3D géométrie/);
      } else verifyLatest(actual,requests[2]);
    }
    await page.close();
  }
});
