import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {rec} from './helpers.mjs';
const require=createRequire(new URL('../tools/package.json',import.meta.url));
const ExcelJS=require('exceljs');
const tools=new URL('../tools/',import.meta.url).pathname;

function issue(dir,n,records,login='someone'){
  const payload={app:'hph-equity-share',format:1,member:records[0].f.sid.slice(0,9),records};
  const body='説明\n```\nHPH-EQ-SHARE-1:Z:'+zlib.gzipSync(Buffer.from(JSON.stringify(payload))).toString('base64')+':END\n```\n';
  const f=path.join(dir,`ev${n}.json`);fs.writeFileSync(f,JSON.stringify({action:'opened',issue:{number:n,body,user:{login}}}));
  const out=path.join(dir,`out${n}.json`);
  execFileSync('node',[tools+'process.mjs',f,path.join(dir,'data'),out]);
  return JSON.parse(fs.readFileSync(out,'utf8'))
}
test('投稿の反映から集計まで（承認なし）', async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eq-'));fs.mkdirSync(path.join(dir,'data'));
  const now=new Date().toISOString(),d=now.slice(0,10);
  let r=issue(dir,1,[rec({date:d,savedAt:now,n:{'1.1':'=1+1 公開のコメント'}})]);
  assert.equal(r.status+' '+r.comment,'done '+r.comment);
  r=issue(dir,2,[rec({date:d,savedAt:now,n:{'1.1':'=1+1 公開のコメント'}})]);assert.equal(r.status,'done');assert.match(r.comment,/重複 1件/);
  r=issue(dir,3,[rec({id:'q-1',sid:'1750-0003-00',date:d,savedAt:now})]);assert.equal(r.status,'error');
  const bad=path.join(dir,'ev9.json');fs.writeFileSync(bad,JSON.stringify({action:'opened',issue:{number:9,body:'ふつうの投稿',user:{login:'x'}}}));
  execFileSync('node',[tools+'process.mjs',bad,path.join(dir,'data'),path.join(dir,'o9.json')]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'o9.json'),'utf8')).status,'ignore');
  execFileSync('node',[tools+'index.mjs',path.join(dir,'data')]);
  const idx=JSON.parse(fs.readFileSync(path.join(dir,'data/shared/index.json'),'utf8'));assert.deepEqual(idx.members,['1750-0003']);
  const net=JSON.parse(fs.readFileSync(path.join(dir,'data/summary/network.json'),'utf8'));
  const fy=String(rec({date:d}).f.fy);assert.equal(net.fy[fy].n,1);assert.equal(net.fy[fy].std['1'].mean,60);
  execFileSync('node',[tools+'excel.mjs',path.join(dir,'data')]);
  const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(path.join(dir,'data/summary/latest.xlsx'));
  const ws=wb.getWorksheet('一覧');assert.equal(ws.getCell('A2').value,'1750-0003-01');assert.equal(ws.getCell('B2').value,'東京保健生活協同組合 大泉生協病院');
  const wc=wb.getWorksheet('コメント・次の一手');assert.equal(wc.getCell('F2').value,'=1+1 公開のコメント','数式ではなく文字として書く');assert.equal(wc.getCell('F2').type,ExcelJS.ValueType.String);
  const sc=new ExcelJS.Workbook();await sc.xlsx.readFile(path.join(dir,'data/summary/scorecard.xlsx'));
  const one=sc.getWorksheet('一覧');assert.equal(one.getRow(3).getCell(51).value,120,'40項目×3点=120（総合計）');
});
