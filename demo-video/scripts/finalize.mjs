import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'..');
const require=createRequire(path.resolve(root,'../e2e/package.json'));
const {createPublicClient,http}=require('viem'); const {chromium}=require('playwright');
const abi=JSON.parse(fs.readFileSync(path.resolve(root,'../web/lib/abi.json'),'utf8'));
const room=JSON.parse(fs.readFileSync(path.join(root,'public/capture/room.json'),'utf8'));
const client=createPublicClient({transport:http('https://ethereum-sepolia-rpc.publicnode.com')});
let state;
for(let i=0;i<40;i++){
  state=await client.readContract({address:'0x927639f34D95505678c3426E5D6c2dAfBEe156B3',abi,functionName:'getRoom',args:[BigInt(room.room)]});
  if(Number(state[4])===6)break;
  if(i===39)throw new Error('The filmed match is not complete.');
  console.log(`Waiting for room ${room.room}: phase ${state[4]}, challenge ${Number(state[5])+1}, score ${state[6]}/6`);
  await new Promise(r=>setTimeout(r,15000));
}
const complete={mode:room.mode,room:room.room,heading:`You connected · ${state[6]}/6 points`,seconds:Math.round((Date.now()-room.started)/1000),source:'Independent read of finished Sepolia state'};
fs.writeFileSync(path.join(root,'public/capture/complete.json'),JSON.stringify(complete,null,2));
const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
  await page.goto(`${room.base}/receipt?room=${room.room}`);
  await page.locator('.receipt-paper').waitFor({timeout:120000});
  await page.locator('.receipt-paper').screenshot({path:path.join(root,'public/capture/receipt-header.png')});
  await page.locator('.reveal-card').first().screenshot({path:path.join(root,'public/capture/reveal-first.png')});
  await page.locator('.check').screenshot({path:path.join(root,'public/capture/receipt-proof.png')});
  await page.screenshot({path:path.join(root,'public/capture/receipt.png'),fullPage:true});
  console.log(`Captured completed receipt: ${complete.heading}`);
}finally{await browser.close()}
const probe=path.join(root,'node_modules/@remotion/compositor-win32-x64-msvc/ffprobe.exe');
for(let i=0;i<30;i++){
  const videos=fs.readdirSync(path.join(root,'public/capture/video')).filter(x=>x.endsWith('.webm'));
  let done=true;
  for(const video of videos){try{const d=execFileSync(probe,['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',path.join(root,'public/capture/video',video)],{stdio:['ignore','pipe','ignore']}).toString().trim();if(!Number.isFinite(Number(d))||Number(d)<10)done=false;}catch{done=false}}
  if(done&&videos.length>=2)break;
  if(i===29)throw new Error('Recording files are not finalized.');
  await new Promise(r=>setTimeout(r,5000));
}
execFileSync(process.execPath,[path.join(root,'scripts/prepare.mjs')],{stdio:'inherit'});
console.log('FINAL ASSETS READY');
