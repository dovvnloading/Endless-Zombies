// Run on the hosted Linux runner. One WebGL context for the whole set.
// No live game, no continuous animation and no connection back to the PC.
import { chromium } from 'playwright-core';
import { mkdir,writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const folder='route-review';
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({
  executablePath:execFileSync('which',['google-chrome'],{encoding:'utf8'}).trim(),
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--enable-webgl','--ignore-gpu-blocklist','--disable-dev-shm-usage','--disable-gpu-watchdog'],
});
const failures=[];
try{
  const page=await browser.newPage({viewport:{width:1088,height:688},deviceScaleFactor:1});
  page.setDefaultTimeout(90000);
  page.on('console',m=>{
    if(m.type()==='error')console.error(m.text().slice(0,550));
  });
  page.on('pageerror',err=>{console.error(err);failures.push(err.message);});
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))failures.push(r.url());});
  const district=process.argv.includes('--district');
  await page.goto('http://127.0.0.1:8796/scripts/sector-review.html?'+(district?'district':'routes'));
  await page.getByRole('button',{name:'Render High preview'}).click();
  const status=page.locator('output');
  const results=[];
  const views=district?['Lock','Relay','Intake','Crossing','Theatre','Office','Beds','Isolation','Platform',
    'Coaches','Signal','Tunnel','Court','Mast','Storm','ReturnGate']:
    ['Stores','Sacks','Window','Pier','Roof','Cable','Return','Outlet','Screen','Aisle','Signalman','Contact'];
  for(const name of views){
    if(name!==views[0])await page.getByRole('button',{name,exact:true}).click();
    await page.waitForFunction(view=>document.querySelector('output').textContent.startsWith(view+' · '),name,
      {timeout:name===views[0]?240000:60000});
    const note=await status.innerText();
    results.push(note);console.log(note);
    const nav=await page.getByRole('navigation').boundingBox();
    await page.screenshot({path:folder+'/'+name+'.jpg',quality:92,
      clip:{x:0,y:0,width:page.viewportSize().width,height:Math.floor(nav.y)}});
    if(failures.length)throw Error(failures.join('\n'));
  }
  await writeFile(folder+'/frames.txt',results.join('\n')+'\n');
}finally{
  await browser.close();
}
