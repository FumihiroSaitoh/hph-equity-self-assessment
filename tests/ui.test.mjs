// 画面の通し操作（jsdom）。保存共有、前回値の読み込み、結果画面を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {JSDOM} from 'jsdom';
import {rec,lib} from './helpers.mjs';
const root=new URL('../',import.meta.url).pathname;
const read=f=>fs.readFileSync(root+f,'utf8');
const wait=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const wins=[];test.after(()=>wins.forEach(w=>w.close())); // 待ち時間のあるタイマーを残さない

async function open(storage={},network=null,relay=null){
  const html=read('index.html').replace(/<script src="[^"]+"><\/script>/g,'');
  const dom=new JSDOM(html,{url:'https://fumihirosaitoh.github.io/hph-equity-self-assessment/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;wins.push(w);
  for(const[k,v]of Object.entries(storage))w.localStorage.setItem(k,typeof v==='string'?v:JSON.stringify(v));
  w.TextEncoder=TextEncoder;
  w.matchMedia=()=>({matches:false,addEventListener(){}});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;w.__asked=(w.__asked||[]).concat(w.document.querySelector('#dlgText').textContent);setTimeout(()=>w.document.querySelector('#dlgOk').click(),0)};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.HTMLElement.prototype.scrollIntoView=()=>{};w.scrollTo=()=>{};
  const res=(text,status=200)=>({ok:status<300,status,text:async()=>text,json:async()=>JSON.parse(text)});
  w.fetch=async function(url){
    const u=String(url);
    if(u.endsWith('members.json'))return res(read('members.json'));
    if(u.includes('summary/network.json')&&network)return res(JSON.stringify(network));
    if(relay&&u.startsWith('https://script.google.com/')){w.__posted=(w.__posted||[]).concat(JSON.parse(arguments[1].body));return relay()}
    return res('',404)
  };
  // ブラウザの <script> と同じく、ファイルをまたいで同じ場所に宣言を置く
  if(relay)w.HPHEQ_RELAY='https://script.google.com/macros/s/TEST_id-1/exec';
  w.eval(['instrument.js','roster.js','share-core.js','score.js','app.js','share.js','pwa.js'].map(read).join('\n;\n'));
  await wait(30);
  return w
}
const $=(w,s)=>w.document.querySelector(s);
function choose(w,sid){const s=$(w,'#sid');s.value=sid;s.dispatchEvent(new w.Event('change'))}

test('入力から保存共有まで', async()=>{
  const w=await open();
  assert.match($(w,'#rosterInfo').textContent,/会員名簿：\d+事業所/);
  assert.equal($(w,'#sid').options.length,lib.Roster.subjects(JSON.parse(read('members.json'))).length+1,'名簿のすべてから選ぶ');assert.ok($(w,'#sid').querySelector('option[value="1750-0038-00"]'),'事業所のない法人は全体で1件');
  choose(w,'1750-0003-01');await wait(20);
  $(w,'#begin').click();
  const items=w.document.querySelectorAll('.item');assert.equal(items.length,40);
  for(const it of items)it.querySelector('button[data-v="4"]').click();
  w.document.querySelector('#i-1\\.1\\.1 .na').click();
  assert.equal(w.document.querySelectorAll('.pubwarn').length,17,'コメント欄ごとに公開の注意');
  assert.ok(!$(w,'#main').textContent.includes('null'),'余計な文字が出ない');
  const ta=w.document.querySelector('textarea.memo');ta.value='公開のコメント';ta.dispatchEvent(new w.Event('input'));
  assert.match($(w,'#prog').textContent,/回答 40\/40/);
  assert.equal($(w,'#commit').textContent,'保存する');
  $(w,'#commit').click();await wait(30);
  assert.ok(w.__asked.some(t=>t.includes('「東京保健生活協同組合 大泉生協病院」の記録として保存します')),w.__asked.join('|'));
  const h=JSON.parse(w.localStorage.getItem('hpheq-v1-history'));assert.equal(h.length,1);
  assert.equal(h[0].r['1.1.1'],'NA');assert.equal(h[0].n['1.1'],'公開のコメント');
  assert.equal($(w,'#share').hidden,false);
  // HPH自己評価ツールの保存の名前は使わない
  assert.ok(Object.keys(w.localStorage).every(k=>k.startsWith('hpheq-v1-')),Object.keys(w.localStorage).join(','));
  const ok=$(w,'#shareOk');ok.checked=true;ok.dispatchEvent(new w.Event('change'));await wait(20);
  const href=$(w,'#shareLink').href;assert.match(href,/^https:\/\/github\.com\/FumihiroSaitoh\/hph-equity-self-assessment\/issues\/new\?/);
  const body=decodeURIComponent(new URL(href).searchParams.get('body'));const m=body.match(lib.ShareCore.MARK);assert.ok(m);
  const buf=Buffer.from(m[2],'base64'),payload=JSON.parse((m[1]==='Z'?zlib.gunzipSync(buf):buf).toString());
  assert.equal(payload.member,'1750-0003');assert.ok(lib.ShareCore.record(payload.records[0]));
  // 結果画面
  $(w,'#toRes').click();
  assert.ok($(w,'#resBody svg'));assert.equal($(w,'#resBody table').rows.length,6);
  assert.equal($(w,'#resBody ol').children.length,5);
  assert.match($(w,'#aiPrompt').value,/公開のコメント/);
});

test('前の年度の最新記録を前回値として読み込み、結果画面に変化と平均を出す', async()=>{
  const old=rec({id:'old-1',date:'2025-06-01',savedAt:'2025-06-01T00:00:00Z',v:'2'}),older=rec({id:'old-0',date:'2025-05-01',savedAt:'2025-05-01T00:00:00Z',v:'5'});
  const fy=String(lib.ShareCore.fyOf(new Date().toLocaleDateString('sv-SE')));
  const net={app:'hph-equity-network',format:1,updated:'2026-12-19',fy:{[fy]:{n:5,std:{'1':{mean:70,n:5}},item:{'1.1.1':{mean:3.3,n:5}}}}};
  // 評価票の版が違う（今は読めない）記録も、保存のたびに消えないこと
  const alien={...rec({id:'old-9'}),ver:'MEDTF-SAT-2030-ja'};
  const w=await open({'hpheq-v1-history':[old,older,alien]},net);
  choose(w,'1750-0003-01');await wait(20);
  assert.match($(w,'#banner').textContent,/2025年度の最新の記録（評価日 2025-06-01）/);
  $(w,'#begin').click();
  const b=w.document.querySelector('#i-2\\.1\\.1 button[data-v="2"]');
  assert.equal(b.getAttribute('aria-pressed'),'true');assert.ok(b.classList.contains('carried'));
  assert.match($(w,'#prog').textContent,/前回値のまま 40/);
  b.click();assert.ok(!b.classList.contains('carried'),'同じ点を押すと確定');
  b.click();assert.equal(b.getAttribute('aria-pressed'),'true','確定した点をもう一度押しても消えない');
  const box=w.document.querySelector('#i-2\\.1\\.1');box.querySelector('.undo').click();assert.equal(b.getAttribute('aria-pressed'),'false','取り消しで消える');b.click();
  const pl=w.document.querySelectorAll('textarea.memo')[1];pl.value='通訳の手順書を3月までに作る';pl.dispatchEvent(new w.Event('input'));
  const cb=w.document.querySelector('#parts input');cb.checked=true;cb.dispatchEvent(new w.Event('change'));
  w.document.querySelector('#i-1\\.1\\.1 button[data-v="4"]').click();
  $(w,'#commit').click();await wait(30);
  assert.ok(w.__asked.some(t=>t.includes('前回値のまま確定していない項目が38')),w.__asked.join('|'));
  const h=JSON.parse(w.localStorage.getItem('hpheq-v1-history'));const x=h.find(v=>!['old-1','old-0','old-9'].includes(v.id));
  assert.equal(x.base,'old-1');assert.equal(Object.keys(x.c).length,38);
  assert.equal(x.p['1.1'],'通訳の手順書を3月までに作る');assert.deepEqual(x.f.parts,['経営・管理者']);
  assert.ok(h.some(v=>v.id==='old-9'),'読めない記録も残す');
  $(w,'#toRes').click();
  const rows=[...$(w,'#resBody table').rows].map(r=>[...r.cells].map(c=>c.textContent));
  assert.equal(rows[0][1],'実施度');assert.equal(rows[1][3],'40.0%');assert.equal(rows[1][5],'70.0%（5）');assert.equal(rows[1][2],'0/7');
  assert.match($(w,'#resBody').textContent,/順位ではありません/);assert.match($(w,'#resBody').textContent,/次の一手/);
  assert.match($(w,'#aiPrompt').value,/順位付けはしない/);
  assert.match($(w,'#resBody').textContent,/前年度（2025年度、評価日 2025-06-01）から点が変わった項目：1/);
  // 共有するのは事業所・年度ごとの最新の1件
  assert.equal(w.document.querySelectorAll('#shareList input[type=radio]').length,2);
});

test('中継があれば、GitHubの画面を出さずに保存し「保存しました」と出す', async()=>{
  let ok=false;const res=b=>({ok:true,status:200,json:async()=>b,text:async()=>JSON.stringify(b)});
  const w=await open({},null,()=>ok?res({ok:true,issue:1}):Promise.reject(new Error('offline')));
  choose(w,'1750-0003-01');await wait(20);$(w,'#begin').click();
  for(const it of w.document.querySelectorAll('.item'))it.querySelector('button[data-v="3"]').click();
  // ネットにつながらないとき：端末には残り、送信待ちになる
  $(w,'#commit').click();await wait(50);
  assert.match($(w,'#state').textContent,/この端末には保存しましたが、送れませんでした/);
  assert.equal($(w,'#share').hidden,true,'GitHubの画面は出さない');
  assert.equal($(w,'#openShare').hidden,false);
  // つながったら送り直す
  ok=true;$(w,'#openShare').click();await wait(50);
  assert.equal($(w,'#state').textContent,'保存しました。');
  assert.equal($(w,'#openShare').hidden,true);
  const p=w.__posted.at(-1);assert.equal(p.app,'hph-equity-share');assert.equal(p.member,'1750-0003');assert.ok(lib.ShareCore.record(p.records[0]));
  assert.deepEqual(JSON.parse(w.localStorage.getItem('hpheq-v1-shared')).sent,[p.records[0].id]);
  // 次の保存はすぐ「保存しました」
  w.document.querySelector('#i-1\\.1\\.1 button[data-v="5"]').click();
  $(w,'#commit').click();await wait(50);
  assert.equal($(w,'#state').textContent,'保存しました。');assert.equal(w.__posted.length,3);
  assert.ok(!w.document.body.textContent.includes('共有'.repeat(1)+'データ'),'「共有データ」という言葉は使わない');
});

test('ネットワーク平均は5事業所未満なら出さない', async()=>{
  const fy=String(lib.ShareCore.fyOf(new Date().toLocaleDateString('sv-SE')));
  const d=new Date().toISOString();
  const net={app:'hph-equity-network',format:1,updated:'2026-12-19',fy:{[fy]:{n:3,std:{'1':{mean:70,n:3}},item:{}}}};
  const w=await open({'hpheq-v1-history':[rec({id:'now-1',date:d.slice(0,10),savedAt:d})]},net);
  choose(w,'1750-0003-01');await wait(20);$(w,'#openRes').click();
  const rows=[...$(w,'#resBody table').rows].map(r=>[...r.cells].map(c=>c.textContent));
  assert.equal(rows[1][5],'—');assert.match($(w,'#resBody').textContent,/5事業所以上の記録が集まってから表示します.*今は3事業所/);
});

test('最初のページから管理者画面に入れる', async()=>{
  const w=await open();
  const links=[...w.document.querySelectorAll('a[href="admin.html"]')];
  assert.ok(links.length>=3,'上・最初のページの枠・結果のページ');
  assert.equal(w.document.querySelector('#adminEntry').closest('main').id,'form','最初のページにある');
  assert.match(w.document.querySelector('#adminEntry a').textContent,/管理者画面を開く/);
});

test('入力途中で閉じても、開き直すと続きから再開できる', async()=>{
  const w1=await open();
  const s=$(w1,'#sid');s.value='1750-0003-01';s.dispatchEvent(new w1.Event('change'));await wait(20);
  $(w1,'#begin').click();await wait(10);
  w1.document.querySelector('.scale5 button[data-v="4"]').click();
  w1.document.querySelectorAll('.scale5')[1].querySelector('button[data-v="2"]').click();
  const kept=w1.localStorage.getItem('hpheq-v1-draft');
  // 別の画面として開き直す（PCを閉じて翌日開いたのと同じ）
  const w2=await open({'hpheq-v1-draft':kept});
  assert.match($(w2,'#banner').textContent,/入力途中の内容が残っています（回答 2\/40/);
  assert.doesNotMatch($(w2,'#banner').textContent,/白紙から始めます/);
  assert.equal($(w2,'#begin').textContent,'続きから入力する ↓');
  $(w2,'#begin').click();await wait(10);
  assert.equal(w2.document.querySelector('.scale5 button[aria-pressed="true"]')?.dataset.v,'4','点が残っている');
});
