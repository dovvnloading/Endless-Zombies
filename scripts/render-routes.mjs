// Run on the hosted Linux runner. One WebGL context for the whole set.
// The optional live check starts the production game, pauses and closes it.
import { chromium } from 'playwright-core';
import { mkdir,writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const folder='route-review';
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({
  executablePath:execFileSync('which',['google-chrome'],{encoding:'utf8'}).trim(),
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--enable-webgl','--ignore-gpu-blocklist','--disable-dev-shm-usage','--disable-gpu-watchdog',
    '--renderer-process-limit=1','--num-raster-threads=1','--disable-background-networking'],
});
const failures=[];
async function play(page){
  await page.goto('http://127.0.0.1:8796/');
  page.setDefaultTimeout(180000);
  const frame=async name=>{
    await page.screenshot({path:folder+'/'+name+'.jpg',quality:92});
    if(failures.length)throw Error(failures.join('\n'));
  };
  try{
    await page.locator('#start').click();
    await page.locator('#hud:not(.hidden) #route-order:not(:empty)').waitFor();
    await frame('HUD');
    await page.keyboard.press('Escape');
    await page.locator('#pause-screen:not(.hidden) #survey-order:not(:empty)').waitFor();
    await frame('Survey');
    await page.setViewportSize({width:720,height:380});
    await frame('Landscape');
    await page.locator('#resume').click();
    await page.locator('#hud #route-status:not([hidden])').waitFor();
    await frame('Compact');
    await page.keyboard.press('Escape');
    await page.locator('#return-menu').click();
    await page.locator('#menu:not(.hidden)').waitFor();
    const report=process.argv.includes('--passages')?'play.txt':'frames.txt';
    await writeFile(folder+'/'+report,'Started, paused, resized, resumed, returned to menu.\n');
  }catch(error){
    console.error((await page.locator('body').innerText()).slice(0,600));
    await frame('Failure');throw error;
  }
}
try{
  const page=await browser.newPage({viewport:{width:1088,height:688},deviceScaleFactor:1});
  page.setDefaultTimeout(90000);
  page.on('console',m=>{
    if(m.type()==='error')console.error(m.text().slice(0,550));
  });
  page.on('pageerror',err=>{console.error(err);failures.push(err.message);});
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))failures.push(r.url());});
  if(process.argv.includes('--frame-check')){
    const {compareFrames}=await import('./compare-frames.mjs');
    await compareFrames(page);
    if(failures.length)throw Error(failures.join('\n'));
  }else if(process.argv.includes('--passages')||!process.argv.includes('--play'))await inspect(page);
  if(process.argv.includes('--play')){
    // Discard the still renderer before loading the live game in this tab.
    if(process.argv.includes('--passages'))await page.goto('about:blank');
    await play(page);
  }
}finally{
  await browser.close();
}

async function inspect(page){
  const district=process.argv.includes('--district'),passages=process.argv.includes('--passages');
  const selected=passages?[...new Set((process.env.PASSAGE_VIEWS||'').split(',').map(v=>v.trim()).filter(Boolean))]:[];
  const query=new URLSearchParams(passages?'passages':district?'district':'routes');
  if(selected.length)query.set('first',selected[0]);
  if(process.env.MEASURE_LIGHTS==='true')query.set('lighting','true');
  await page.goto('http://127.0.0.1:8796/scripts/sector-review.html?'+query);
  await page.getByRole('button',{name:'Render High preview'}).click();
  const status=page.locator('output');
  const results=[];
  if(passages){
    await page.waitForFunction(()=>document.querySelector('nav button[data-view]')||document.body.dataset.error,
      undefined,{timeout:240000});
    const problem=await page.locator('body').getAttribute('data-error');
    if(problem)throw Error(problem);
    const lighting=await page.locator('body').getAttribute('data-lighting');
    if(lighting){
      console.log('Shadow comparison',lighting);
      await writeFile(folder+'/lighting.json',lighting+'\n');
    }
  }
  const views=passages?await page.locator('nav button[data-view]').allTextContents():district?['Lock','Relay','Intake','Steam','Crossing','Theatre','Office','Beds','Isolation','Platform',
    'Coaches','Signal','Tunnel','Court','Mast','Storm','ReturnGate']:
    ['Stores','Sacks','Window','Pier','Roof','Cable','Return','Outlet','Screen','Aisle','Signalman','Contact'];
  if(!views.length)throw Error('No review frames registered');
  for(const name of selected)if(!views.includes(name))throw Error('Unknown passage camera '+name);
  const requested=selected.length?selected:views;
  for(const name of requested){
    if(name!==requested[0])await page.getByRole('button',{name,exact:true}).click();
    await page.waitForFunction(view=>document.body.dataset.error||document.querySelector('output').textContent.startsWith(view+' · '),name,
      {timeout:name===requested[0]?240000:60000});
    const note=await status.innerText();
    if(!note.startsWith(name+' · '))throw Error(note);
    results.push(note);console.log(note);
    const nav=await page.getByRole('navigation').boundingBox();
    await page.screenshot({path:folder+'/'+name+'.jpg',quality:92,
      clip:{x:0,y:0,width:page.viewportSize().width,height:Math.floor(nav.y)}});
    if(failures.length)throw Error(failures.join('\n'));
  }
  await writeFile(folder+'/frames.txt',results.join('\n')+'\n');
}
