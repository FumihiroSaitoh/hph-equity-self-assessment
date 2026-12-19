// 事務局の操作（GitHubの投稿）を反映する。投稿者が admin-config.json の admins にいるときだけ使う（確かめるのは admin.sh）。
// 使い方: node tools/admin.mjs <イベントのJSON> <リポジトリのフォルダ> <dataブランチのフォルダ> <結果の出力先>
//  roster  … 名簿（members.json）を置き換える。記録のある会員番号は消せない（利用停止にする）
//  remove  … 記録を取り下げる（shared/会員番号.json の records から removed へ）
//  rebuild … 表を作り直すだけ（実際の作り直しは admin.sh が行う）
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {load,readStores} from './lib.mjs';

const {ShareCore,Roster}=load();
const [eventPath,repoDir,dataDir,outPath]=process.argv.slice(2);
const event=JSON.parse(fs.readFileSync(eventPath,'utf8'));
const finish=(status,comment,target='')=>{fs.writeFileSync(outPath,JSON.stringify({status,comment,target}));process.exit(0)};
const m=(event.issue?.body||'').match(/HPH-EQ-ADMIN-1:Z:([A-Za-z0-9+/=\s]+?):END/);
if(!m)finish('ignore','');
let p;
try{p=JSON.parse(zlib.gunzipSync(Buffer.from(m[1].replace(/\s+/g,''),'base64'),{maxOutputLength:300000}).toString('utf8'))}catch(e){finish('error','操作の内容を読み取れませんでした。')}
if(!p||p.app!=='hph-equity-admin'||p.format!==1)finish('error','操作の形式が違います。');
const stores=readStores(dataDir,ShareCore);
const used=new Set(stores.filter(d=>d.records.length||d.removed.length).map(d=>d.member));

if(p.action==='roster'){
  const old=JSON.parse(fs.readFileSync(path.join(repoDir,'members.json'),'utf8'));
  const next=p.roster;
  if(!Roster.valid(next))finish('error','名簿の形式が違います（会員番号・枝番の形、名前の空欄、番号の重複などを確かめてください）。');
  if(next.revision<=old.revision)finish('error',`名簿の版が古いため反映しません（今の版 ${old.revision}）。管理者画面を開き直して、もう一度操作してください。`);
  const gone=old.members.filter(o=>!next.members.some(n=>n.no===o.no)).map(o=>o.no);
  const blocked=gone.filter(no=>used.has(no));
  if(blocked.length)finish('error',`記録のある会員番号は削除できません（${blocked.join('、')}）。利用停止にしてください。`);
  // 記録のある事業所（枝番）も消せない
  const sitesUsed=new Set(stores.flatMap(d=>d.records.map(r=>r.f?.sid)).filter(Boolean));
  const goneSites=old.members.flatMap(o=>o.sites.map(s=>`${o.no}-${s.br}`)).filter(id=>!next.members.some(n=>n.sites.some(s=>`${n.no}-${s.br}`===id)));
  const blockedSites=goneSites.filter(id=>sitesUsed.has(id));
  if(blockedSites.length)finish('error',`記録のある事業所は削除できません（${blockedSites.join('、')}）。利用停止にしてください。`);
  const clean=Roster.clean(next);
  fs.writeFileSync(path.join(repoDir,'members.json'),JSON.stringify(clean,null,1)+'\n');
  const count=(d,f)=>d.members.filter(f).length;
  finish('done',`名簿を版 ${clean.revision}（${clean.updated}）に更新しました。会員 ${clean.members.length}件（利用中 ${count(clean,x=>x.status==='active')}件）。削除 ${gone.length}件。アプリへの表示まで数分かかります。`,'main');
}
if(p.action==='remove'){
  if(typeof p.member!=='string'||!ShareCore.MEMBER.test(p.member)||typeof p.id!=='string'||!/^[a-z0-9]{1,16}-[a-z0-9]{1,16}$/.test(p.id))finish('error','取り下げる記録の指定が違います。');
  const file=path.join(dataDir,'shared',p.member+'.json');
  if(!fs.existsSync(file))finish('error',`会員番号 ${p.member} の記録はありません。`);
  const d=JSON.parse(fs.readFileSync(file,'utf8'));if(!ShareCore.validStore(d))throw new Error('共有データの形式が壊れています: '+file);
  const i=d.records.findIndex(r=>r.id===p.id);
  if(i<0)finish('error',`記録 ${p.id} は見つかりません（取り下げ済みの可能性があります）。`);
  const r=d.records.splice(i,1)[0];if(!d.removed.includes(p.id))d.removed.push(p.id);
  fs.writeFileSync(file,JSON.stringify(d,null,1)+'\n');
  finish('done',`記録 ${p.id}（${r.f?.sid} ${r.f?.fy}年度、評価日 ${r.f?.date}）を取り下げました。各端末からも、次の読み込みで消えます。もとの投稿（#${r.issue??'不明'}）には内容が残るため、必要なら投稿も削除してください。`,'data');
}
if(p.action==='rebuild')finish('done','表を作り直しました。','data');
finish('error','操作の種類が違います。');
