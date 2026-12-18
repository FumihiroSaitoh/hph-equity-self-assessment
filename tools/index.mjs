// 共有データの一覧（shared/index.json）と、年度ごとのネットワーク平均（summary/network.json）を作る。
// 使い方: node tools/index.mjs <dataブランチのフォルダ>
import fs from 'node:fs';
import path from 'node:path';
import {load,readStores} from './lib.mjs';

const {INSTRUMENT,ShareCore,Score}=load();
const dataDir=process.argv[2];
const stores=readStores(dataDir,ShareCore);
const write=(f,v)=>{const p=path.join(dataDir,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(v,null,1)+'\n')};
const latest=ShareCore.newest(stores.flatMap(d=>d.records.map(ShareCore.record).filter(Boolean)));
write('shared/index.json',{app:'hph-equity-shared-index',format:1,members:stores.map(d=>d.member)});
// 日付だけを持つ（時刻を入れると、毎回内容が変わって無駄な更新になる）
const net=Score.network(latest,INSTRUMENT),file=path.join(dataDir,'summary/network.json');
let updated=new Date(Date.now()+9*36e5).toISOString().slice(0,10);
try{const old=JSON.parse(fs.readFileSync(file,'utf8'));if(JSON.stringify(old.fy)===JSON.stringify(net))updated=old.updated}catch(e){}
write('summary/network.json',{app:'hph-equity-network',format:1,updated,fy:net});
console.log(`会員 ${stores.length}、事業所・年度ごとの最新記録 ${latest.length}`);
