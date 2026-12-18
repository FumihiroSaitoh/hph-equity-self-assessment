// ブラウザ用の共通処理（share-core.js、roster.js、score.js、instrument.js）を Node で読み込む。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const get=(file,name)=>vm.runInThisContext(`(()=>{const module=undefined;${read(file)};return ${name}})()`);
export function load(){
  const INSTRUMENT=get('instrument.js','INSTRUMENT'),ShareCore=get('share-core.js','ShareCore');
  ShareCore.setInstrument(INSTRUMENT);
  return{INSTRUMENT,ShareCore,Roster:get('roster.js','Roster'),Score:get('score.js','Score')}
}
// dataブランチの shared/ にある会員ごとの共有データを読む
export function readStores(dataDir,ShareCore){
  const dir=path.join(dataDir,'shared');if(!fs.existsSync(dir))return[];
  return fs.readdirSync(dir).sort().filter(f=>/^\d{4}-\d{4}\.json$/.test(f)).map(f=>{
    const d=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
    if(!ShareCore.validStore(d))throw new Error('共有データの形式が壊れています: '+f);
    return d
  })
}
