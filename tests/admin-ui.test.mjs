// 管理者画面の通し操作（jsdom）。ログイン、名簿の追加と送信、記録の取り下げ。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {rec} from './helpers.mjs';
const root=new URL('../',import.meta.url).pathname;
const read=f=>fs.readFileSync(root+f,'utf8');
const wait=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const wins=[];test.after(()=>wins.forEach(w=>w.close()));

async function open(answer){
  const html=read('admin.html').replace(/<script src="[^"]+"><\/script>/g,'');
  const dom=new JSDOM(html,{url:'https://fumihirosaitoh.github.io/hph-equity-self-assessment/admin.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;wins.push(w);
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;w.__asked=(w.__asked||[]).concat(w.document.querySelector('#dlgText').textContent);setTimeout(()=>w.document.querySelector('#dlgOk').click(),0)};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  const res=(text,status=200)=>({ok:status<300,status,json:async()=>JSON.parse(text)});
  const a=rec({id:'aa-11'});a.issue=4;
  w.fetch=async(url,o)=>{
    const u=String(url);
    if(u.startsWith('https://script.google.com/')){const b=JSON.parse(o.body);w.__posted=(w.__posted||[]).concat(b);return res(JSON.stringify(answer(b)))}
    if(u.includes('/main/members.json'))return res(read('members.json'));
    if(u.includes('/data/shared/index.json'))return res(JSON.stringify({members:['1750-0003']}));
    if(u.includes('/data/shared/1750-0003.json'))return res(JSON.stringify({app:'hph-equity-shared',format:1,member:'1750-0003',records:[a],removed:[]}));
    if(u.includes('network.json'))return res(JSON.stringify({updated:'2026-12-19'}));
    return res('',404)
  };
  w.HPHEQ_RELAY='https://script.google.com/macros/s/TEST_id-1/exec';
  w.eval(['roster.js','admin.js'].map(read).join('\n;\n'));
  return w
}
const $=(w,s)=>w.document.querySelector(s);

test('パスワードが違えばログインできない',async()=>{
  const w=await open(()=>({ok:false,error:'password'}));
  $(w,'#pw').value='x';$(w,'#loginBtn').click();await wait(20);
  assert.match($(w,'#loginMsg').textContent,/パスワードが違います/);assert.equal($(w,'#admin').hidden,true);
});
test('名簿に会員を追加して送る、記録を取り下げる',async()=>{
  const w=await open(b=>({ok:true,issue:7}));
  $(w,'#pw').value='secret';$(w,'#loginBtn').click();await wait(30);
  assert.equal($(w,'#admin').hidden,false);assert.equal($(w,'#pw').value,'','入力欄にパスワードを残さない');
  const rev=JSON.parse(read('members.json')).revision;assert.match($(w,'#rosterInfo').textContent,new RegExp(`名簿の版 ${rev}`));
  const box=[...w.document.querySelectorAll('#members details')].find(d=>d.dataset.no==='1750-0003');
  assert.ok([...box.querySelectorAll('button')].find(b=>b.textContent.startsWith('会員を削除')).disabled,'記録のある会員は削除できない');
  $(w,'#addMem').click();
  const nb=[...w.document.querySelectorAll('#members details')].find(d=>d.open);assert.equal(nb.dataset.no,'1750-0162','いちばん大きい会員番号の次');
  $(w,'#sendRoster').click();await wait(20);assert.match($(w,'#rosterMsg').textContent,/法人名が空欄/);
  const ins=nb.querySelectorAll('input:not([type=checkbox])');
  ins[0].value='新しい法人';ins[0].dispatchEvent(new w.Event('input'));ins[2].value='新しい病院';ins[2].dispatchEvent(new w.Event('input'));
  $(w,'#sendRoster').click();await wait(30);
  const p=w.__posted.at(-1);assert.equal(p.action,'roster');assert.equal(p.password,'secret');assert.equal(p.roster.revision,rev+1);
  assert.ok(p.roster.members.some(m=>m.no==='1750-0162'&&m.sites[0]?.name==='新しい病院'));
  assert.match(w.__asked.at(-1),/追加 1件/);assert.match($(w,'#rosterMsg').textContent,/送りました（投稿 #7）/);
  w.document.querySelector('[data-tab=records]').click();
  assert.equal($(w,'#recMem').value,'1750-0003');$(w,'#recLoad').click();await wait(30);
  assert.match($(w,'#recList').textContent,/集計に使う記録/);
  [...w.document.querySelectorAll('#recList button')][0].click();await wait(30);
  const q=w.__posted.at(-1);assert.deepEqual([q.action,q.member,q.id],['remove','1750-0003','aa-11']);
  w.document.querySelector('[data-tab=tables]').click();$(w,'#rebuild').click();await wait(30);
  assert.equal(w.__posted.at(-1).action,'rebuild');assert.match($(w,'#netInfo').textContent,/2026-12-19/);
});
