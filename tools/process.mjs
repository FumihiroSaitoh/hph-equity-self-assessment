// GitHubの投稿（Issues）を受け取り、共有データ（dataブランチの shared/会員番号.json）に反映する。
// HPH自己評価ツールの tools/process.mjs と同じ仕組み。違い：管理者の承認なしで反映する（性善説。事業所の確認もしない）。
// 使い方: node tools/process.mjs <イベントのJSON> <dataブランチのフォルダ> <結果の出力先>
// 投稿の本文はファイルから読む。シェルのコマンドには渡さない。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {load} from './lib.mjs';

const {ShareCore:Core,Roster}=load();
const [eventPath,dataDir,outPath]=process.argv.slice(2);
const event=JSON.parse(fs.readFileSync(eventPath,'utf8'));
const out=o=>fs.writeFileSync(outPath,JSON.stringify(o));
const finish=(status,comment)=>{out({status,comment});process.exit(0)};

if(event.action!=='opened')finish('ignore','');
const body=event.issue?.body||'';
const m=body.match(Core.MARK);
if(!m)finish('ignore',''); // 共有の投稿ではないものには何もしない

let payload;
const data=m[2].replace(/\s+/g,'');
const TOOBIG='投稿のデータが大きすぎます。コメントを短くして、アプリで作り直してください。';
try{
  const buf=Buffer.from(data,'base64');
  const text=m[1]==='Z'?zlib.gunzipSync(buf,{maxOutputLength:Core.LIMITS.payloadBytes}):buf;
  if(text.length>Core.LIMITS.payloadBytes)finish('error',TOOBIG);
  payload=JSON.parse(text.toString('utf8'));
}catch(e){finish('error',e.code==='ERR_BUFFER_TOO_LARGE'?TOOBIG:'投稿のデータを読み取れませんでした。アプリで作り直して、新しく投稿してください。')}
if(!Core.validPayload(payload))finish('error','投稿の形式が違います。');

const roster=JSON.parse(fs.readFileSync(new URL('../members.json',import.meta.url),'utf8'));
if(!Roster.valid(roster)||!roster.members.some(x=>x.no===payload.member))finish('error',`会員番号 ${payload.member} は名簿にありません。`);
const evaluable=sid=>Roster.evaluable(roster,sid);
const file=path.join(dataDir,'shared',payload.member+'.json');
let store=Core.empty(payload.member);
if(fs.existsSync(file)){
  store=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!Core.validStore(store))throw new Error('共有データの形式が壊れています: '+file); // 上書きしない
}
const r=Core.apply(store,payload,evaluable,{by:event.issue.user.login,issue:event.issue.number});
const changed=JSON.stringify(r.store)!==JSON.stringify(store);
if(changed){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify(r.store,null,1)+'\n');
}
const summary=`記録 ${r.done.records}件を反映しました（反映済みの重複 ${r.done.duplicates}件）。アプリへの表示まで数分かかることがあります。`;
const problems=r.errors.length?`\n\n反映できなかったもの：\n${r.errors.slice(0,20).map(e=>'- '+e.replace(/[@<>`]/g,'')).join('\n')}`:'';
out({status:r.errors.length?(r.done.records?'partial':'error'):'done',changed,comment:summary+problems});
