import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const bundle=await build({stdin:{contents:["import '@angular/compiler';",
  "export {DesktopAppComponent} from './src/app/desktop-app.component';",
  "export {SkyDomeComponent} from './src/app/sky-dome.component';"].join('\n'),
  resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent'});
const {DesktopAppComponent,SkyDomeComponent}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

test('Retina uses a separate drawing buffer and the CSS viewport aspect at 1x and 2x',()=>{
  const viewer=Object.create(SkyDomeComponent.prototype);
  const original=globalThis.window;
  const calls=[];
  Object.assign(viewer,{viewport:{nativeElement:{clientWidth:941,clientHeight:643}},
    camera:{updateProjectionMatrix(){}},draw(){},
    renderer:{domElement:{},setDrawingBufferSize(...args){calls.push(args);}}});
  try {
    for (const scale of [1,2,3]) {
      globalThis.window={devicePixelRatio:scale};
      viewer.resize();
      assert.equal(viewer.camera.aspect,941/643);
      assert.deepEqual(calls.at(-1),[941,643,Math.min(2,scale)]);
    }
  } finally {if(original===undefined)delete globalThis.window;else globalThis.window=original;}
});

test('a failed wheel context still loads the chart and leaves sky navigation enabled',async()=>{
  const app=Object.create(DesktopAppComponent.prototype);
  const saved=[globalThis.document,globalThis.ResizeObserver];
  let loaded=0,stopped=0;
  Object.assign(app,{initialized:false,destroyed:false,busy:true,ready:true,
    wheelUnavailable:false,cd:{markForCheck(){}},drawGeneration:{begin(){}},
    setFixedStarsAnimation(active){if(!active)stopped++;},
    onAccountChange(){},account:{restore(){}},checkStyles(){},checkRuntime(){},
    shell:{nativeElement:{}},stage:{nativeElement:{}},fitStage(){},
    renderer:{inizializzaGraficoRender(){throw Error('WebGL 2 unavailable');}},
    showStartupChart(){loaded++;}});
  try{
    globalThis.document={documentElement:{}};
    globalThis.ResizeObserver=class{observe(){}};
    app.ngAfterViewInit();
    assert.equal(loaded,1);
    assert.equal(app.wheelUnavailable,true);
    assert.equal(app.busy,false);
    assert.equal(app.ready,false);
    assert.equal(stopped,1);
    await app.draw();
    assert.equal(app.busy,false);
  }finally{
    clearInterval(app.skyTimer);clearTimeout(app.welcomeTimer);
    if(saved[0]===undefined)delete globalThis.document;else globalThis.document=saved[0];
    if(saved[1]===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=saved[1];
  }
});

test('the software sky scales its own buffer when there is no renderer',()=>{
  const viewer=Object.create(SkyDomeComponent.prototype);
  const original=globalThis.window;
  const surface={};
  Object.assign(viewer,{software:true,softwareCanvas:{nativeElement:surface},renderer:null,
    viewport:{nativeElement:{clientWidth:941,clientHeight:643}},camera:{updateProjectionMatrix(){}},draw(){}});
  try{
    globalThis.window={devicePixelRatio:2};
    viewer.resize();
    assert.equal(viewer.camera.aspect,941/643);
    assert.deepEqual(surface,{width:1882,height:1286});
  }finally{if(original===undefined)delete globalThis.window;else globalThis.window=original;}
});

test('returning to a cached star chart cancels the later pending chart and clears busy',async()=>{
  const app=Object.create(DesktopAppComponent.prototype);
  const chart={id:1,utcIso:'2026-12-15T21:00:00.000Z',timeZone:'UTC',latMicro:1,lngMicro:2};
  Object.defineProperty(app,'activeChart',{value:chart});
  Object.assign(app,{fixedStarsEnabled:true,fixedStarsBusy:true,fixedStarsTicket:2,
    fixedStarsResult:{key:app.planetaryHourKey(chart),stars:[{id:1}]},destroyed:false});
  await app.loadFixedStars();
  assert.equal(app.fixedStarsTicket,3);
  assert.equal(app.fixedStarsBusy,false);
  assert.equal(app.loadedStarCount,1);
});

test('opening 3D navigation keeps the selected location and steps the local clock',()=>{
  const app=Object.create(DesktopAppComponent.prototype);
  const chart={id:1,utcIso:'2026-05-12T12:00:00.000Z',timeZone:'Europe/Rome',latMicro:41000000,lngMicro:12000000,placeName:'Luogo fittizio'};
  Object.defineProperty(app,'activeChart',{value:chart});
  Object.assign(app,{view:'chart',mode:'natal',chartPresentation:'wheel',nav:null,skyLive:true,destroyed:false,busy:false,calcBusy:false,locale:'it',cd:{markForCheck(){}}});
  let changes=0;app.scheduleNavRecompute=()=>changes++;
  app.toggleSkyDome();
  assert.equal(app.chartPresentation,'sky3d');assert.equal(app.skyLive,false);
  app.styleStatus='active';
  app.checkStyles();
  assert.equal(app.styleStatus,'active');
  assert.equal(app.nav.current.timeZone,'Europe/Rome');assert.equal(app.nav.current.placeName,'Luogo fittizio');
  assert.equal(app.adjustNav('hour',1),true);assert.equal(changes,1);
  assert.equal(app.nav.current.utcMs,Date.parse('2026-05-12T13:00:00Z'));
  chart.navigationInstant=app.nav.current.utcMs;
  assert.equal(app.skyDomeUtcIso,'2026-05-12T13:00:00.000Z');
  app.toggleSkyDome();assert.equal(app.chartPresentation,'wheel');
});

test('3D date label uses the reference city local time',()=>{
  const viewer=Object.create(SkyDomeComponent.prototype);
  Object.assign(viewer,{utcIso:'2026-07-01T12:00:00.000Z',timeZone:'Europe/Rome',locale:'it'});
  assert.match(viewer.dateLabel,/14:00/);
  assert.match(viewer.dateLabel,/Europe\/Rome/);
});

test('a historical chart can initialise navigation from its calculated instant',()=>{
  const app=Object.create(DesktopAppComponent.prototype), instant=Date.parse('1800-06-01T10:00:00Z');
  Object.defineProperty(app,'activeChart',{value:{id:2,utcIso:'',navigationInstant:instant,timeZone:'Europe/Rome',latMicro:1,lngMicro:2,placeName:'Luogo fittizio'}});
  Object.assign(app,{view:'chart',mode:'natal',chartPresentation:'wheel',nav:null,destroyed:false,busy:false,calcBusy:false,cd:{markForCheck(){}}});
  app.toggleSkyDome();
  assert.equal(app.nav.current.utcMs,instant);
  assert.equal(app.skyDomeUtcIso,'1800-06-01T10:00:00.000Z');
});
