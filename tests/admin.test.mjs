import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {rec} from './helpers.mjs';
const tools=new URL('../tools/',import.meta.url).pathname;
const root=new URL('../',import.meta.url).pathname;

function setup(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eqa-'));
  const repo=path.join(dir,'repo'),data=path.join(dir,'data');fs.mkdirSync(repo);fs.mkdirSync(path.join(data,'shared'),{recursive:true});
  fs.copyFileSync(path.join(root,'members.json'),path.join(repo,'members.json'));
  const now=new Date().toISOString();
  const a=rec({id:'aa-11',date:now.slice(0,10),savedAt:now}),b=rec({id:'bb-22',date:now.slice(0,10),savedAt:now});a.issue=1;b.issue=2;
  fs.writeFileSync(path.join(data,'shared/1750-0003.json'),JSON.stringify({app:'hph-equity-shared',format:1,member:'1750-0003',records:[a,b],removed:[]}));
  return{dir,repo,data}
}
function run({dir,repo,data},p,n=1){
  const body='事務局の操作です\n```\nHPH-EQ-ADMIN-1:Z:'+zlib.gzipSync(Buffer.from(JSON.stringify({app:'hph-equity-admin',format:1,...p}))).toString('base64')+':END\n```\n';
  const ev=path.join(dir,`ev${n}.json`),out=path.join(dir,`out${n}.json`);
  fs.writeFileSync(ev,JSON.stringify({action:'opened',issue:{number:n,body,user:{login:'FumihiroSaitoh'}}}));
  execFileSync('node',[tools+'admin.mjs',ev,repo,data,out]);return JSON.parse(fs.readFileSync(out,'utf8'))
}
const roster=s=>JSON.parse(fs.readFileSync(path.join(s.repo,'members.json'),'utf8'));

test('名簿の更新：追加・停止はでき、記録のある会員の削除と古い版は断る',()=>{
  const s=setup(),old=roster(s);
  const next=JSON.parse(JSON.stringify(old));next.revision=old.revision+1;next.updated='2026-12-19';
  next.members.push({no:'1750-9999',corp:'試験法人',group:'',status:'active',whole:false,sites:[{br:'01',name:'試験病院',status:'active'}]});
  next.members.find(m=>m.no==='1750-0001').status='stopped';
  let r=run(s,{action:'roster',roster:next});assert.equal(r.status,'done',r.comment);assert.equal(r.target,'main');
  const now=roster(s);assert.equal(now.revision,old.revision+1);assert.ok(now.members.some(m=>m.no==='1750-9999'));assert.equal(now.members.find(m=>m.no==='1750-0001').status,'stopped');
  r=run(s,{action:'roster',roster:next},2);assert.equal(r.status,'error');assert.match(r.comment,/版が古い/);
  const del=JSON.parse(JSON.stringify(now));del.revision++;del.members=del.members.filter(m=>m.no!=='1750-0003');
  r=run(s,{action:'roster',roster:del},3);assert.equal(r.status,'error');assert.match(r.comment,/記録のある会員番号は削除できません（1750-0003）/);
  const site=JSON.parse(JSON.stringify(now));site.revision++;site.members.find(m=>m.no==='1750-0003').sites=site.members.find(m=>m.no==='1750-0003').sites.filter(x=>x.br!=='01');
  r=run(s,{action:'roster',roster:site},4);assert.equal(r.status,'error');
  const ok=JSON.parse(JSON.stringify(now));ok.revision++;ok.members=ok.members.filter(m=>m.no!=='1750-9999');
  r=run(s,{action:'roster',roster:ok},5);assert.equal(r.status,'done');assert.match(r.comment,/削除 1件/);
  const broken=JSON.parse(JSON.stringify(roster(s)));broken.revision++;broken.members[0].corp='';
  r=run(s,{action:'roster',roster:broken},6);assert.equal(r.status,'error');
});
test('記録の取り下げ',()=>{
  const s=setup();
  let r=run(s,{action:'remove',member:'1750-0003',id:'bb-22'});assert.equal(r.status,'done',r.comment);assert.equal(r.target,'data');
  const d=JSON.parse(fs.readFileSync(path.join(s.data,'shared/1750-0003.json'),'utf8'));
  assert.deepEqual(d.records.map(x=>x.id),['aa-11']);assert.deepEqual(d.removed,['bb-22']);
  r=run(s,{action:'remove',member:'1750-0003',id:'bb-22'},2);assert.equal(r.status,'error');
  r=run(s,{action:'remove',member:'../x',id:'bb-22'},3);assert.equal(r.status,'error');
  r=run(s,{action:'rebuild'},4);assert.equal(r.status,'done');
  r=run(s,{action:'other'},5);assert.equal(r.status,'error');
});
