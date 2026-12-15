// Injected only into a disposable local WKWebView, before Angular starts.
function skyProbe(chart, sky) {
  const report = status => window.webkit.messageHandlers.skyProbe.postMessage(status);
  const info=message=>report('INFO '+String(message).replace(/[\r\n]/g,' ').slice(0,320));
  document.addEventListener('webglcontextlost',()=>info('GL context lost'),true);
  const $ = selector => document.querySelector(selector);
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function waitFor(name, read) {
    for (let i=0; i<350; ++i) {
      const value=read();
      if(value){info(name+' ready at '+performance.now());return value;}
      if(i===120)info('waiting for '+name+', canvases '+document.querySelectorAll('canvas').length);
      await delay(100);
    }
    throw Error(name);
  }
  localStorage.setItem('virgostars.desktop.guest-mode.v1','chosen');
  localStorage.setItem('virgostars.desktop.getting-started.v1','done');
  window.isTauri=true;
  window.__TAURI_INTERNALS__={invoke:async(cmd,args)=>{
    if(cmd==='calculate_chart')return args.request.includeFixedStars?chart:{...chart,fixedStars:null};
    if(cmd==='calculate_sky_dome')return sky;
    throw Error('Unavailable in the isolated viewer');
  }};
  document.addEventListener('DOMContentLoaded',async()=>{
    try {
      info('DOM ready '+performance.now()+' '+innerWidth+' '+innerHeight);
      const stars=await waitFor('wheel control',()=>{
        const button=$('.stage-tool-actions use[href="#tool-stars"]')?.closest('button');
        return button&&!button.disabled&&$('.workspace:not([inert])')&&button;
      });
      stars.click();
      await waitFor('wheel count',()=>$('.star-status')?.textContent.includes('971'));
      const open=await waitFor('sky control',()=>$('button:enabled[title="Cielo 3D"],button:enabled[title="3D Sky"]'));
      open.click();
      await waitFor('sky data',()=>$('.sky3d-planet-dock'));
      const c=$('.sky3d-viewport canvas:first-child');
      await delay(800);
      const fallback=$('.sky3d-software');
      const visible=fallback.clientWidth>0?fallback:c;
      info('active renderer '+(visible===c?'WebGL':'Canvas'));
      await waitFor('canvas size',()=>c.clientWidth>200 && c.clientHeight>200 &&
        c.clientWidth===c.parentElement.clientWidth && c.clientHeight===c.parentElement.clientHeight &&
        visible.width===Math.floor(c.clientWidth*Math.min(devicePixelRatio,2)) &&
        visible.height===Math.floor(c.clientHeight*Math.min(devicePixelRatio,2)));
      if(visible===fallback){
        const pixels=visible.getContext('2d').getImageData(0,0,visible.width,visible.height).data;
        if(!pixels.some((v,i)=>i%4===3&&v>30))throw Error('empty compatible renderer');
      }
      $('.sky3d-search-accordion summary').click();
      const input=$('#sky3d-star-search');
      input.value='HIP 32349';
      input.dispatchEvent(new Event('input',{bubbles:true}));
      (await waitFor('HIP search',()=>$('.sky3d-star-results button'))).click();
      await waitFor('Sirius',()=>$('.sky3d-selection h3')?.textContent.includes('Sirius'));
      const fov=()=>$('.sky3d-info-strip strong:last-of-type')?.textContent;
      for(const [type,scale] of [['gesturestart',1],['gesturechange',1.5],['gestureend',1.5]]){
        c.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{scale}));
      }
      await waitFor('pinch',()=>fov()==='50°');
      $('.sky3d-allsky').click();
      await waitFor('all sky',()=>fov()==='200°');
      await delay(800);
      if(!$('.sky3d-planet-dock') || $('.sky3d-fisheye-warning') || $('.layout-warning-banner'))
        throw Error('render recovery or layout warning');
      $('.sky3d-exit').click();
      await waitFor('back to wheel',()=>!$('.sky3d-viewport'));
      report('PASS 971 stars, HIP 32349, pinch and all sky, DPR '+devicePixelRatio);
    }catch(error){report('FAIL '+error.message);}
  },{once:true});
}
