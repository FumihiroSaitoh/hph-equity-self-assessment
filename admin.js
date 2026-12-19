// 管理者画面（事務局用）。操作は中継（relay/Code.gs）にパスワードと一緒に送り、中継がGitHubの投稿にする。
// 投稿は自動処理（.github/workflows/admin.yml）が反映する。パスワードは画面を閉じると消える（端末には保存しない）。
'use strict';
const REPO='FumihiroSaitoh/hph-equity-self-assessment';
const RAW=`https://raw.githubusercontent.com/${REPO}/`;
const RELAY=typeof window.HPHEQ_RELAY==='string'&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(window.HPHEQ_RELAY)?window.HPHEQ_RELAY:'';
const $=s=>document.querySelector(s);
const el=(tag,props={},...kids)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(props)){if(k==='class')e.className=v;else if(k in e)e[k]=v;else e.setAttribute(k,v)}e.append(...kids.filter(k=>k!=null&&k!==false));return e};
const clone=o=>JSON.parse(JSON.stringify(o));
const today=()=>new Date(Date.now()+9*36e5).toISOString().slice(0,10);
const ST={active:'利用中',stopped:'利用停止'};

let password='',orig=null,work=[],used=new Set(),sent=false;

// ---- 確認の画面 ----
function ask(text,ok='OK'){
  const d=$('#dlg');$('#dlgText').textContent=text;$('#dlgOk').textContent=ok;$('#dlgNo').hidden=false;
  return new Promise(res=>{const done=v=>{d.close();res(v)};$('#dlgOk').onclick=()=>done(true);$('#dlgNo').onclick=()=>done(false);d.oncancel=e=>{e.preventDefault();done(false)};d.showModal()});
}

// ---- 中継 ----
const ERR={password:'パスワードが違います。',locked:'パスワードの間違いが続いたため、しばらく（最長1時間）受け付けません。',noadmin:'中継に管理者のパスワードが設定されていません（スクリプト プロパティ ADMIN_PASSWORD）。',
  format:'中継が受け付けませんでした。中継（Code.gs）が古い版のままの可能性があります。新しい Code.gs を貼り付け、新しいバージョンでデプロイしてください。',
  toolong:'送る内容が大きすぎます。',busy:'中継が混み合っています。少し待ってから、もう一度押してください。',github:'GitHubに投稿できませんでした（中継の鍵の期限や権限を確かめてください）。',server:'中継でエラーが起きました。',net:'中継につながりません（ネットの接続を確かめてください）。'};
async function call(action,extra={}){
  if(!RELAY)return{ok:false,error:'norelay'};
  const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),30000);
  try{
    const res=await fetch(RELAY,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({app:'hph-equity-admin',format:1,action,password,...extra}),credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal});
    const r=await res.json();return r&&typeof r==='object'?r:{ok:false,error:'server'};
  }catch(e){return{ok:false,error:'net'}}finally{clearTimeout(t)}
}
const errText=r=>r.error==='norelay'?'中継が設定されていません（relay-config.js）。':ERR[r.error]||'送れませんでした。';
const issueText=r=>Number.isInteger(r.issue)?`（投稿 #${r.issue}）`:'';

// ---- ログイン ----
async function login(){
  const pw=$('#pw').value;if(!pw){$('#loginMsg').textContent='パスワードを入れてください。';return}
  $('#loginBtn').disabled=true;$('#loginMsg').textContent='確かめています…';password=pw;
  const r=await call('check');$('#loginBtn').disabled=false;
  if(!r.ok){password='';$('#loginMsg').textContent=errText(r);return}
  $('#pw').value='';$('#loginMsg').textContent='';$('#login').hidden=true;$('#admin').hidden=false;
  await loadAll();
}
function logout(){password='';location.reload()}

// ---- 読み込み ----
async function getJSON(url){const res=await fetch(url+'?t='+Date.now(),{cache:'no-store',credentials:'omit'});if(!res.ok)throw new Error(res.status);return res.json()}
async function loadRoster(){
  let d=null;
  try{d=await getJSON(RAW+'main/members.json')}catch(e){try{d=await getJSON('members.json')}catch(e2){}}
  if(!Roster.valid(d)){$('#rosterInfo').textContent='名簿を読み込めませんでした。開き直してください。';return false}
  orig=Roster.clean(d);work=clone(orig.members);sent=false;
  $('#rosterInfo').textContent=`名簿の版 ${orig.revision}（${orig.updated} 更新）、会員 ${orig.members.length}件。`;
  return true;
}
async function loadUsed(){try{const x=await getJSON(RAW+'data/shared/index.json');used=new Set(Array.isArray(x.members)?x.members:[])}catch(e){used=new Set()}}
async function loadAll(){await Promise.all([loadRoster(),loadUsed()]);drawMembers();fillRecMem();loadNet()}

// ---- 名簿 ----
const origOf=no=>orig.members.find(m=>m.no===no);
const changed=m=>{const o=origOf(m.no);return !o||JSON.stringify(o)!==JSON.stringify(m)};
function summary(){
  const add=work.filter(m=>!origOf(m.no)),del=orig.members.filter(o=>!work.some(m=>m.no===o.no)),mod=work.filter(m=>origOf(m.no)&&changed(m));
  return{add,del,mod,any:add.length+del.length+mod.length>0};
}
function nextNo(){
  const all=[...orig.members,...work].map(m=>m.no).sort();const last=all[all.length-1]||'1750-0000';
  const [a,b]=last.split('-');return `${a}-${String(Number(b)+1).padStart(4,'0')}`;
}
function addMember(){
  if(sent)return;
  const m={no:nextNo(),corp:'',group:'',status:'active',whole:false,sites:[{br:'01',name:'',status:'active'}]};
  work.push(m);$('#q').value='';$('#onlyChg').checked=false;drawMembers(m.no);
}
function nextBr(m){for(let i=1;i<=99;i++){const b=String(i).padStart(2,'0');if(!m.sites.some(s=>s.br===b)&&!(origOf(m.no)?.sites||[]).some(s=>s.br===b))return b}return null}
function statusSel(v,on){const s=el('select',{});for(const[k,t]of Object.entries(ST))s.append(el('option',{value:k,textContent:t}));s.value=v;s.onchange=()=>on(s.value);s.disabled=sent;return s}
function input(label,v,on,ph=''){const i=el('input',{value:v,placeholder:ph});i.disabled=sent;i.oninput=()=>{on(i.value);refresh()};return el('label',{class:'f'},label,i)}
function memberBox(m,open){
  const o=origOf(m.no),hasData=used.has(m.no);
  const tags=[];if(!o)tags.push(el('span',{class:'tag',textContent:'追加'}));else if(changed(m))tags.push(el('span',{class:'tag',textContent:'変更あり'}));
  if(m.status!=='active')tags.push(el('span',{class:'tag',textContent:'利用停止'}));if(hasData)tags.push(el('span',{class:'tag',textContent:'記録あり'}));
  const box=el('details',{class:'mem'+(changed(m)?' chg':'')+(m.status!=='active'?' off':'')});box.open=!!open;box.dataset.no=m.no;
  box.append(el('summary',{},el('span',{class:'no',textContent:m.no+' '}),m.corp||'（法人名が空欄）',...tags));
  box.append(el('div',{class:'row2'},input('法人名',m.corp,v=>m.corp=v),input('グループ名（全体で評価するときの名前、空欄可）',m.group,v=>m.group=v)));
  box.append(el('label',{class:'f'},'会員の状態',statusSel(m.status,v=>{m.status=v;refresh(true)})));
  const w=el('input',{type:'checkbox'});w.checked=m.whole;w.disabled=sent;w.onchange=()=>{m.whole=w.checked;refresh()};
  box.append(el('label',{class:'chk'},w,`法人・グループ全体でも評価する（${m.no}-00）`));
  box.append(el('div',{class:'small',textContent:'事業所（枝番・名前・状態）'}));
  for(const s of m.sites){
    const keep=o&&o.sites.some(x=>x.br===s.br);
    const row=el('div',{class:'site'},el('span',{class:'no',textContent:s.br}));
    const n=el('input',{value:s.name,placeholder:'事業所名'});n.disabled=sent;n.oninput=()=>{s.name=n.value;refresh()};
    row.append(n,statusSel(s.status,v=>{s.status=v;refresh(true)}));box.append(row);
    if(!keep||!hasData){const b=el('button',{type:'button',class:'small',textContent:`${s.br} を削除`});b.disabled=sent||m.sites.length<=1&&!m.whole;
      b.onclick=()=>{m.sites=m.sites.filter(x=>x!==s);refresh(true)};box.append(el('div',{class:'act',style:'margin:0 0 4px'},b))}
  }
  const act=el('div',{class:'act'});
  const addS=el('button',{type:'button',textContent:'事業所を追加'});addS.disabled=sent;addS.onclick=()=>{const b=nextBr(m);if(!b)return;m.sites.push({br:b,name:'',status:'active'});refresh(true)};act.append(addS);
  if(o){const r=el('button',{type:'button',textContent:'この会員の変更を取り消す'});r.disabled=sent||!changed(m);r.onclick=()=>{work[work.indexOf(m)]=clone(o);refresh(true,m.no)};act.append(r)}
  const del=el('button',{type:'button',textContent:o?'会員を削除（登録の間違いのとき）':'追加を取り消す'});
  del.disabled=sent||hasData;if(hasData)del.title='記録があるため削除できません。利用停止にしてください。';
  del.onclick=async()=>{if(o&&!await ask(`${m.no} ${m.corp} を名簿から削除します。会員番号は使い回しません。\n登録の間違いでないときは「利用停止」にしてください。`,'削除する'))return;work=work.filter(x=>x!==m);refresh(true)};
  act.append(del);box.append(act);
  if(hasData)box.append(el('p',{class:'small',textContent:'この会員には記録があるため、会員と既存の事業所は削除できません（利用停止にできます）。'}));
  return box;
}
function drawMembers(openNo){
  const q=$('#q').value.trim(),only=$('#onlyChg').checked,box=$('#members');
  const openNow=new Set([...box.querySelectorAll('details[open]')].map(d=>d.dataset.no));if(openNo)openNow.add(openNo);
  box.textContent='';
  const list=work.filter(m=>(!only||changed(m))&&(!q||[m.no,m.corp,m.group,...m.sites.map(s=>s.name)].some(t=>t.includes(q))));
  for(const m of list)box.append(memberBox(m,openNow.has(m.no)));
  if(!list.length)box.append(el('p',{class:'small',textContent:'当てはまる会員はありません。'}));
  refresh();
}
function refresh(redraw,openNo){
  if(redraw)return drawMembers(openNo);
  const s=summary();
  $('#chgInfo').textContent=sent?'送りました。反映のあと、この画面を開き直すと新しい名簿になります。':s.any?`変更：追加 ${s.add.length}件、変更 ${s.mod.length}件、削除 ${s.del.length}件（まだ送っていません）`:'変更はありません。';
  $('#sendRoster').disabled=sent||!s.any;$('#undoAll').disabled=sent||!s.any;
}
function problems(){
  const p=[];
  for(const m of work){if(!m.corp.trim())p.push(`${m.no}：法人名が空欄です。`);for(const s of m.sites)if(!s.name.trim())p.push(`${m.no}-${s.br}：事業所名が空欄です。`);if(!m.sites.length&&!m.whole)p.push(`${m.no}：事業所がありません。`)}
  return p;
}
async function sendRoster(){
  const bad=problems();if(bad.length){$('#rosterMsg').textContent=bad.slice(0,5).join('\n');return}
  const s=summary(),line=m=>`・${m.no} ${m.corp}`;
  const next={app:'hph-members',revision:orig.revision+1,updated:today(),members:clone(work)};
  if(!Roster.valid(next)){$('#rosterMsg').textContent='名簿の形が正しくありません。入力を確かめてください。';return}
  const text=[`名簿を版 ${next.revision} にして送ります。`,
    s.add.length?`追加 ${s.add.length}件\n${s.add.map(line).join('\n')}`:'',
    s.mod.length?`変更 ${s.mod.length}件\n${s.mod.map(line).join('\n')}`:'',
    s.del.length?`削除 ${s.del.length}件\n${s.del.map(line).join('\n')}`:'',
    '名簿は公開されます（入力画面の事業所の一覧になります）。'].filter(Boolean).join('\n\n');
  if(!await ask(text,'送る'))return;
  $('#sendRoster').disabled=true;$('#rosterMsg').textContent='送っています…';
  const r=await call('roster',{roster:Roster.clean(next)});
  if(!r.ok){$('#rosterMsg').textContent=errText(r);refresh();return}
  sent=true;$('#rosterMsg').textContent=`送りました${issueText(r)}。数分で名簿が更新され、入力画面にも出ます。結果は投稿のコメントにも書かれます。`;drawMembers();
}

// ---- 記録 ----
function nameOf(no){const m=orig?.members.find(x=>x.no===no);return m?m.corp:'（名簿にない会員）'}
function fillRecMem(){
  const s=$('#recMem');s.textContent='';
  const list=[...used].sort();if(!list.length){s.append(el('option',{value:'',textContent:'記録のある会員はまだありません'}));return}
  for(const no of list)s.append(el('option',{value:no,textContent:`${no} ${nameOf(no)}`}));
}
function siteName(sid){const x=orig&&Roster.find(orig,sid);return x?x.name:sid}
const later=(x,o)=>Number.isInteger(x.issue)&&Number.isInteger(o.issue)&&x.issue!==o.issue?x.issue>o.issue:Date.parse(x.savedAt)>Date.parse(o.savedAt);
async function loadRecords(){
  const no=$('#recMem').value,box=$('#recList');box.textContent='';$('#recMsg').textContent='';if(!no)return;
  let d;try{d=await getJSON(`${RAW}data/shared/${no}.json`)}catch(e){$('#recMsg').textContent='読み込めませんでした。';return}
  const recs=Array.isArray(d.records)?d.records.filter(r=>r&&r.f&&typeof r.id==='string'):[];
  const top=new Map();for(const r of recs){const k=r.f.sid+'|'+r.f.fy,o=top.get(k);if(!o||later(r,o))top.set(k,r)}
  recs.sort((a,b)=>later(a,b)?-1:1);
  box.append(el('p',{class:'small',textContent:`記録 ${recs.length}件${Array.isArray(d.removed)&&d.removed.length?`（取り下げ済み ${d.removed.length}件）`:''}`}));
  for(const r of recs){
    const isTop=top.get(r.f.sid+'|'+r.f.fy)===r;
    const b=el('button',{type:'button',textContent:'取り下げる'});
    b.onclick=async()=>{
      if(!await ask(`この記録を取り下げます。\n\n${siteName(r.f.sid)}（${r.f.sid}）\n${r.f.fy}年度　評価日 ${r.f.date}\n評価者 ${r.f.who||'（なし）'}\n保存 ${String(r.savedAt).slice(0,16).replace('T',' ')}${isTop?'\n\nこの年度の集計に使っている記録です。取り下げると、ひとつ前の記録が使われます。':''}`,'取り下げる'))return;
      b.disabled=true;$('#recMsg').textContent='送っています…';
      const x=await call('remove',{member:no,id:r.id});
      if(!x.ok){b.disabled=false;$('#recMsg').textContent=errText(x);return}
      b.textContent='取り下げを送りました';$('#recMsg').textContent=`送りました${issueText(x)}。数分で集計から外れます。`;
    };
    box.append(el('div',{class:'rec'},
      el('div',{},el('b',{textContent:`${r.f.fy}年度　${siteName(r.f.sid)}`}),isTop?el('span',{class:'tag',textContent:'集計に使う記録'}):null),
      el('div',{class:'small',textContent:`${r.f.sid}　評価日 ${r.f.date}　評価者 ${r.f.who||'（なし）'}　保存 ${String(r.savedAt).slice(0,16).replace('T',' ')}${Number.isInteger(r.issue)?`　投稿 #${r.issue}`:''}`}),
      el('div',{class:'act',style:'margin:4px 0'},b)));
  }
}

// ---- 集計表 ----
async function loadNet(){try{const n=await getJSON(RAW+'data/summary/network.json');$('#netInfo').textContent=`集計の最終更新：${n.updated||'不明'}`}catch(e){$('#netInfo').textContent='集計はまだありません。'}}
async function rebuild(){
  if(!await ask('全事業所の集計表（Excel）を今すぐ作り直します。数分かかります。','作り直す'))return;
  $('#rebuild').disabled=true;$('#tblMsg').textContent='送っています…';
  const r=await call('rebuild');$('#rebuild').disabled=false;
  $('#tblMsg').textContent=r.ok?`送りました${issueText(r)}。数分で表が新しくなります。`:errText(r);
}

// ---- 画面の切り替え ----
function tab(name){
  for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',b.dataset.tab===name);
  for(const t of ['roster','records','tables'])$('#tab-'+t).hidden=t!==name;
}
$('#loginBtn').onclick=login;$('#pw').onkeydown=e=>{if(e.key==='Enter')login()};$('#logout').onclick=logout;
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
$('#q').oninput=()=>drawMembers();$('#onlyChg').onchange=()=>drawMembers();
$('#addMem').onclick=addMember;$('#sendRoster').onclick=sendRoster;
$('#undoAll').onclick=async()=>{if(await ask('まだ送っていない変更をすべて取り消します。','取り消す')){work=clone(orig.members);drawMembers()}};
$('#recLoad').onclick=loadRecords;$('#rebuild').onclick=rebuild;
$('#xLatest').href=`https://github.com/${REPO}/raw/data/summary/latest.xlsx`;
$('#xCard').href=`https://github.com/${REPO}/raw/data/summary/scorecard.xlsx`;
$('#xIssues').href=`https://github.com/${REPO}/issues?q=is%3Aopen+label%3A%E8%A6%81%E7%A2%BA%E8%AA%8D`;
$('#xActions').href=`https://github.com/${REPO}/actions`;
if(!RELAY)$('#loginMsg').textContent='中継が設定されていないため、管理者画面は使えません。';
window.addEventListener('beforeunload',e=>{if(orig&&!sent&&summary().any){e.preventDefault();e.returnValue=''}});
