// Exercise the real DE441 + star resource paths from the read-only disk image.
// No account, private catalogue, network services or user data are involved.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync, constants, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {DOWNLOADS} from './release-common.mjs';
import {decodeChartResponse} from '../../src/app/native/chart-calculation-contract.ts';
import {decodeSkyDome} from '../../src/app/native/sky-dome-contract.ts';
import {findSkyStars} from '../../src/app/sky-dome-star-search.ts';

assert.equal(process.platform,'darwin');
const version=JSON.parse(readFileSync('package.json','utf8')).version;
const dmg=join('.local/mac/output',version,process.arch,`VirgoStars-Desktop-${version}-macos-${process.arch}.dmg`);
const volume=mkdtempSync(join(tmpdir(),'virgostars-volume-'));
const output=mkdtempSync(join(tmpdir(),'virgostars-results-'));
const run=(bin,args,env=process.env)=>execFileSync(bin,args,{stdio:'inherit',env});
run('hdiutil',['attach','-readonly','-nobrowse','-mountpoint',volume,dmg]);
try {
  const apps=readdirSync(volume,{withFileTypes:true}).filter(e=>e.isDirectory()&&e.name.endsWith('.app'));
  assert.equal(apps.length,1);
  const resources=join(volume,apps[0].name,'Contents','Resources');
  const data=readFileSync(join(resources,'ephemeris','fixed-stars.json'));
  assert.equal(createHash('sha256').update(data).digest('hex'),DOWNLOADS.stars.sha256);
  run('cargo',['test','--manifest-path','src-tauri/Cargo.toml','--locked','--release','--lib',
    '--features','production-connected-account,persistent-connected-account',
    'sky_dome::tests::packaged_hipparcos_chart_and_sky','--','--ignored','--exact'],{
      ...process.env,VIRGOSTARS_DE441_CATALOG_SHA256:DOWNLOADS.catalog.sha256,
      VIRGOSTARS_TEST_RESOURCES:resources,VIRGOSTARS_TEST_OUTPUT:output
    });
  const result=name=>JSON.parse(readFileSync(join(output,name+'.json'),'utf8'));
  const chart=decodeChartResponse(result('chart')),sky=decodeSkyDome(result('sky'));
  assert.equal(chart.status,'ok');
  assert.equal(chart.fixedStars.length,DOWNLOADS.stars.count);
  assert.equal(sky.kind,'ready');
  assert.equal(sky.data.stars.length,DOWNLOADS.stars.count);
  assert.equal(findSkyStars(sky.data.stars,'Regulus')[0].catalogId,49669);
  assert.equal(findSkyStars(sky.data.stars,'HIP 32349')[0].id,'Sirius');
  // Only the two synthetic responses are needed for the isolated WebKit test.
  if(process.env.SKY_PROBE_DIR)for(const name of ['chart.json','sky.json']){
    copyFileSync(join(output,name),join(process.env.SKY_PROBE_DIR,'probe-'+name),constants.COPYFILE_EXCL);
  }
  console.log('Mounted DMG verified. Chart and sky both decoded',sky.data.stars.length,'stars on',process.arch);
} finally {
  run('hdiutil',['detach',volume]);
  // hdiutil may remove the empty mountpoint when detaching.
  try {rmdirSync(volume);} catch(error) {if(error.code!=='ENOENT')throw error;}
  for(const name of ['chart.json','sky.json']){
    try {unlinkSync(join(output,name));} catch(error) {if(error.code!=='ENOENT')throw error;}
  }
  rmdirSync(output);
}
