import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const envFile = process.env.CARTESIA_ENV_FILE;
const key = process.env.CARTESIA_API_KEY ?? (envFile && existsSync(envFile) ? readFileSync(envFile, 'utf8').match(/^\s*CARTESIA_API_KEY\s*=\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '') : undefined);
if (!key) throw new Error('Cartesia key is not configured.');
const segments = JSON.parse(readFileSync(path.join(root, 'script.json'), 'utf8'));
const dir = path.join(root, 'public/narration'); mkdirSync(dir, {recursive:true});
const bins = path.join(root, 'node_modules/@remotion/compositor-win32-x64-msvc');
mkdirSync(path.join(root, 'out'), {recursive:true});
const durations = {};
for (const segment of segments) {
  const out = path.join(dir, `${segment.id}.wav`);
  if (!existsSync(out)) {
    const response = await fetch('https://api.cartesia.ai/tts/bytes', {
      method:'POST', signal:AbortSignal.timeout(120000),
      headers:{Authorization:`Bearer ${key}`, 'Cartesia-Version':'2026-08-14', 'Content-Type':'application/json'},
      body:JSON.stringify({model_id:'sonic-3.6', voice:{id:'f4c33650-23a7-43bd-8199-1af16815e58a'}, transcript:segment.text,
        generation_config:{speed:1.04}, output_format:{container:'wav',encoding:'pcm_s16le',sample_rate:44100}})
    });
    if (!response.ok) throw new Error(`Cartesia returned HTTP ${response.status} for ${segment.id}; no automatic paid retry.`);
    const raw = path.join(root,'out',`${segment.id}.stream.wav`);
    writeFileSync(raw, Buffer.from(await response.arrayBuffer()));
    execFileSync(path.join(bins,'ffmpeg.exe'),['-v','error','-y','-i',raw,'-ac','1','-ar','44100','-c:a','pcm_s16le',out]);
  }
  durations[segment.id] = Number(execFileSync(path.join(bins,'ffprobe.exe'),['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',out]).toString().trim());
  console.log(`${segment.id}: ${durations[segment.id].toFixed(2)}s`);
}
writeFileSync(path.join(root,'durations.json'),JSON.stringify(durations,null,2));
console.log(`Narration: ${Object.values(durations).reduce((a,b)=>a+b,0).toFixed(1)}s`);
