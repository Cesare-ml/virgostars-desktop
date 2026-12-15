import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DOWNLOADS} from '../scripts/mac/release-common.mjs';
import {findSkyStars} from '../src/app/sky-dome-star-search.ts';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');

test('the compiled chart library actually inserts the stellar ring into the scene',()=>{
  const charts=read('../astrological-charts/dist/grafici-astrologici/fesm2022/grafici-astrologici.mjs');
  // The earlier renderer exported a working helper but never called it.
  assert.match(charts,/return createFixedStarRing\(stars,\s*stato\.asc,/);
  assert.match(charts,/const moduli\s*=\s*\[\s*creaStelle,/);
  assert.match(charts,/mesh\.userData\.fixedStarId\s*=\s*star\.id/);
});

test('Mac bundles the pinned public catalogue, without embedding a local private file',()=>{
  const bytes=read('third-party/hipparcos/bright-stars.json');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),DOWNLOADS.stars.sha256);
  const {stars,schema}=JSON.parse(bytes);
  assert.equal(schema,'virgostars-desktop-stars/1');
  assert.equal(stars.length,DOWNLOADS.stars.count);
  assert.equal(new Set(stars.map(s=>s.id)).size,971);
  assert.equal(stars.filter(s=>!s.name.startsWith('HIP ')).length,410);
  assert.ok(stars.every(s=>s.hipparcos&&s.parallaxMas>0&&s.radialVelocityKmS===0&&!s.interpretations));
  assert.equal(stars.find(s=>s.name==='Regulus').id,49669);
  const sirius=stars.find(s=>s.name==='Sirius');
  assert.equal(sirius.id,32349);
  assert.ok(Math.abs(sirius.raDeg-101.28854)<0.001 && Math.abs(sirius.decDeg+16.71314)<0.001);
  assert.match(read('scripts/mac/prepare-public-data.mjs'),/bright-stars\.json':'ephemeris\/fixed-stars\.json'/);
  assert.match(read('scripts/mac/build.mjs'),/delete environment\.VIRGOSTARS_EMBED_PRIVATE_STARS/);
  assert.match(read('.github/workflows/build-macos.yml'),/verify-mounted-sky\.mjs/);
});

test('HIP numbers resolve named stars without treating website IDs as HIP',()=>{
  const source={id:'Sirius',catalogId:32349,ephemerisSource:'Hipparcos I/311'};
  const other={id:'Other',catalogId:32349,ephemerisSource:null};
  assert.deepEqual(findSkyStars([other,source],'hip 32349'),[source]);
  assert.deepEqual(findSkyStars([other,source],'HIP32349'),[source]);
  // Caph has a proper name while another label literally starts with "HIP 746".
  const caph={...source,id:'Caph',catalogId:746};
  const prefix={...source,id:'HIP 74666',catalogId:74666};
  for(const query of ['HIP 746','hip000746','Caph']){
    assert.equal(findSkyStars([prefix,caph],query,1)[0],caph);
  }
  assert.deepEqual(findSkyStars([prefix],'HIP 746'),[prefix]);
});

test('the Angular template owns the canvas targeted by its scoped sizing rules',()=>{
  assert.match(read('src/app/sky-dome.component.html'),/<canvas #skyCanvas/);
  assert.match(read('src/app/sky-dome.component.ts'),/canvas:this\.skyCanvas\.nativeElement/);
  assert.match(read('src/app/sky-dome.component.css'),/\.sky3d-viewport canvas\s*\{[^}]*width:100%; height:100%/);
});
