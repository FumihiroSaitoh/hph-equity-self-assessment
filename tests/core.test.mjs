import test from 'node:test';
import assert from 'node:assert/strict';
import {lib,ITEMS,rec} from './helpers.mjs';
const {ShareCore:C,Score,INSTRUMENT:INS}=lib;

test('評価票は5基準・17副基準・40項目', ()=>{
  assert.equal(INS.standards.length,5);
  assert.equal(INS.standards.flatMap(s=>s.substandards).length,17);
  assert.equal(ITEMS.length,40);
  assert.deepEqual(Score.standards({},INS).map(s=>s.officialMax),[35,50,50,45,20]);
});
test('年度は4月始まり', ()=>{
  assert.equal(C.fyOf('2026-03-31'),2025);assert.equal(C.fyOf('2026-04-01'),2026);
});
test('記録の形の確認', ()=>{
  assert.ok(C.record(rec()));
  assert.equal(C.record({...rec(),f:{...rec().f,fy:2025}}),null,'年度と評価日が合わない');
  assert.equal(C.record(rec({over:{'1.1.1':'6'}})),null,'6点はない');
  {const x=rec();x.r['5.9.9']='3';assert.equal(C.record(x),null,'評価票にない項目')}
  assert.equal(C.record(rec({n:{'1.1':'x'.repeat(4001)}})),null,'長すぎるコメント');
  assert.equal(C.record({...rec(),f:{...rec().f,sid:'1750-0003-1'}}),null,'事業所IDの形');
  const x=C.record({...rec({n:{'1.1':'  '}}),extra:1});assert.deepEqual(x.n,{});assert.equal(x.extra,undefined);
  assert.equal(C.record({...rec(),c:{'1.1.1':true}}).c['1.1.1'],true);
});
test('反映：追加だけ、重複、他の会員、未来', ()=>{
  const ok=()=>true,s0=C.empty('1750-0003'),now=Date.parse('2026-06-01T00:00:00Z');
  const p=records=>({app:'hph-equity-share',format:1,member:'1750-0003',records});
  let r=C.apply(s0,p([rec()]),ok,{by:'u',issue:1,now});assert.equal(r.done.records,1);
  r=C.apply(r.store,p([rec()]),ok,{by:'u',issue:2,now});assert.equal(r.done.duplicates,1);assert.equal(r.store.records.length,1);
  r=C.apply(r.store,p([rec({v:'4'})]),ok,{by:'u',issue:3,now});assert.equal(r.errors.length,1,'同じIDで違う内容');
  r=C.apply(r.store,p([rec({id:'x-1',sid:'1750-0002-01'})]),ok,{by:'u',issue:4,now});assert.equal(r.errors.length,1,'他の会員の事業所');
  r=C.apply(r.store,p([rec({id:'x-2',date:'2027-01-01',savedAt:'2027-01-01T00:00:00Z'})]),ok,{by:'u',issue:5,now});assert.match(r.errors[0],/未来/);
  r=C.apply(r.store,p([rec({id:'x-3'})]),()=>false,{by:'u',issue:6,now});assert.match(r.errors[0],/対象外/);
});
test('事業所・年度ごとの最新', ()=>{
  const a=rec({id:'a-1',savedAt:'2026-05-10T01:00:00Z'}),b=rec({id:'b-1',savedAt:'2026-05-11T01:00:00Z',v:'4'}),c=rec({id:'c-1',date:'2025-06-01',savedAt:'2025-06-01T00:00:00Z'});
  assert.deepEqual(C.newest([a,b,c].map(C.record)).map(x=>x.id),['c-1','b-1']);
});
test('点数：画面は該当なしを分母から外し、公式は0点', ()=>{
  const r=Object.fromEntries(ITEMS.map(i=>[i.code,'4']));r['1.1.1']='NA';r['1.2.1']='2';delete r['1.3.1'];
  const s1=Score.standards(r,INS)[0];
  assert.equal(s1.na,1);assert.equal(s1.unanswered,1);assert.equal(s1.scored,5);
  assert.equal(s1.pct,Math.round((2+4*4)/(5*5)*1000)/10);assert.equal(s1.official,18);
  assert.deepEqual(Score.lowest(r,INS,2).map(i=>i.code),['1.2.1','1.3.2']);
});
test('ネットワーク平均', ()=>{
  const n=Score.network([rec({v:'2'}),rec({id:'z-1',sid:'1750-0002-01',v:'4'})].map(C.record),INS);
  assert.equal(n['2026'].n,2);assert.equal(n['2026'].std['1'].mean,60);assert.equal(n['2026'].item['1.1.1'].mean,3);
});
test('受け付けた記録は投稿番号の順で最新を決める（端末の時計がずれていても）', ()=>{
  const a={...C.record(rec({id:'a-2',savedAt:'2026-05-12T00:00:00Z'})),issue:3},b={...C.record(rec({id:'b-2',savedAt:'2026-05-11T00:00:00Z'})),issue:7};
  assert.equal(C.newest([a,b])[0].id,'b-2');
  assert.equal(C.record(a).issue,3,'投稿番号は記録に残す');
});
test('次の一手と評価に加わった人', ()=>{
  const x=C.record({...rec(),p:{'1.1':'手順書を作る','1.2':' '},f:{...rec().f,parts:['現場の職員','経営・管理者']}});
  assert.deepEqual(x.p,{'1.1':'手順書を作る'});assert.deepEqual(x.f.parts,['経営・管理者','現場の職員']);
  assert.equal(C.record({...rec(),f:{...rec().f,parts:['だれか']}}),null);
  assert.equal(C.record({...rec(),p:{'1.1':'x'.repeat(2001)}}),null);
});
