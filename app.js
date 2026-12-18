// 公正性基準 自己評価ツール（端末版）の本体。HPH自己評価ツールの考え方（ログインなし・端末に保存・GitHubの投稿で共有）に準じる。
'use strict';
const $=s=>document.querySelector(s);
function el(tag,props={},...kids){const e=document.createElement(tag);for(const[k,v]of Object.entries(props)){if(k==='dataset')Object.assign(e.dataset,v);else if(k in e)e[k]=v;else e.setAttribute(k,v)}for(const k of kids)if(k!=null&&k!==false)e.append(k);return e}
const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const REPO='FumihiroSaitoh/hph-equity-self-assessment';
const DATA=`https://raw.githubusercontent.com/${REPO}/data/`;
// HPH自己評価ツールと同じ場所（fumihirosaitoh.github.io）に置くため、保存の名前は重ならないものにする
const P='hpheq-v1-',KEY=P+'draft',HKEY=P+'history',SKEY=P+'shared',CKEY=P+'roster',NKEY=P+'network';
const INS=INSTRUMENT;ShareCore.setInstrument(INS);
const ITEMS=Score.items(INS),SUBS=INS.standards.flatMap(s=>s.substandards.map(b=>({...b,std:s.code})));
const today=()=>new Date().toLocaleDateString('sv-SE');
const fyText=fy=>`${fy}年度（${fy}年4月〜${fy+1}年3月）`;
const label=v=>v==='NA'?'該当なし':v||'未回答';

// ---- 端末への保存 ----
let canStore=true;
function readJson(k,fallback){try{const t=localStorage.getItem(k);return t?JSON.parse(t):fallback}catch(e){return fallback}}
function writeKey(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){canStore=false;return false}}
const fresh=()=>({v:1,sid:'',date:today(),who:'',r:{},c:{},n:{},base:null,touched:false,savedId:null});
let st=(()=>{const d=readJson(KEY,null);return isObj(d)&&d.v===1&&isObj(d.r)&&isObj(d.c)&&isObj(d.n)?{...fresh(),...d}:fresh()})();
function save(){const ok=writeKey(KEY,st);if(!ok)$('#state').textContent='この端末に保存できません（容量不足、またはプライベートブラウズの可能性）。バックアップを書き出してください。';return ok}
const readHist=()=>{const h=readJson(HKEY,[]);return Array.isArray(h)?h.map(ShareCore.record).filter(Boolean):[]};
const writeHist=h=>writeKey(HKEY,h);
const readShared=()=>{const m=readJson(SKEY,null);return isObj(m)&&Array.isArray(m.records)?m:{records:[]}};
const writeShared=m=>writeKey(SKEY,m);
// 別のタブで入力が変わったら、その内容に合わせる
addEventListener('storage',e=>{if(e.key===KEY){const d=readJson(KEY,null);if(isObj(d)&&d.v===1){st={...fresh(),...d};toast('別の画面（タブ）で入力が変わったため、その内容を表示しています。');syncForm();if(!$('#main').hidden)render()}}});

// ---- 画面の部品 ----
function ask(text,ok,no='キャンセル'){return new Promise(res=>{const d=$('#dlg');$('#dlgText').textContent=text;$('#dlgOk').textContent=ok;$('#dlgNo').textContent=no;$('#dlgNo').hidden=!no;
  const done=v=>{d.close();res(v)};$('#dlgOk').onclick=()=>done(true);$('#dlgNo').onclick=()=>done(false);d.oncancel=e=>{e.preventDefault();done(false)};d.showModal();$('#dlgText').focus()})}
function toast(t){const o=$('#toast');o.textContent=t;o.hidden=false;clearTimeout(o._t);o._t=setTimeout(()=>{o.hidden=true},8000)}
window.download=async function(filename,data,type,msg){
  try{const a=el('a',{href:URL.createObjectURL(new Blob([data],{type})),download:filename});document.body.append(a);a.click();a.remove()}
  catch(e){$(msg).textContent='保存できませんでした。'}
};
function showScreen(name){
  const form=name==='form';
  $('#form').hidden=!form;$('#main').hidden=!form||!st.sid||!started;$('#foot').hidden=$('#main').hidden;$('#navBox').hidden=$('#main').hidden;
  $('#res').hidden=name!=='res';$('#share').hidden=name!=='share';
  $('#bar').hidden=$('#main').hidden;document.body.classList.toggle('barOn',!$('#bar').hidden)
}
let started=false;

// ---- 名簿 ----
let roster=null;
// 名簿の1件が評価の1単位（事業所。事業所のない法人・グループは全体で1件）
const subjects=()=>Roster.subjects(roster);
const subject=sid=>roster&&Roster.find(roster,sid);
const sname=sid=>subject(sid)?.name||sid;
async function loadRoster(){
  try{
    const res=await fetch('members.json',{cache:'no-store'});if(!res.ok)throw 0;
    const d=await res.json();if(!Roster.valid(d))throw 0;
    roster=d;writeKey(CKEY,d);$('#rosterInfo').textContent=`会員名簿：${subjects().length}事業所（${d.updated}更新）`
  }catch(e){
    const c=readJson(CKEY,null);
    if(Roster.valid(c)){roster=c;$('#rosterInfo').textContent=`会員名簿：前回取得したものを使っています（${c.updated}更新）`}
    else $('#rosterInfo').textContent='会員名簿を読み込めません。ネットにつないで開き直してください。'
  }
  fillSid();syncForm()
}
function fillSid(){
  const sel=$('#sid'),q=$('#sfilter').value.normalize('NFKC').trim().toLowerCase();sel.textContent='';
  sel.append(el('option',{value:'',textContent:roster?'（選んでください）':'（名簿を読み込めていません）'}));
  for(const s of roster?subjects():[]){
    if(s.stopped&&s.id!==st.sid)continue;
    if(q&&!`${s.name} ${s.id}`.normalize('NFKC').toLowerCase().includes(q)&&s.id!==st.sid)continue;
    sel.append(el('option',{value:s.id,textContent:`${s.name}（${s.id}）${s.stopped?'・利用停止':''}`}))
  }
  sel.value=st.sid
}
$('#sfilter').oninput=fillSid;

// ---- 前回値 ----
const fyNow=()=>ShareCore.fyOf(st.date||today());
// 同じ年度の記録があればその最新、なければ前の年度のうち最も新しい年度の最新
function baseFor(sid,fy){
  const mine=readHist().filter(x=>x.f.sid===sid).sort((a,b)=>b.f.fy-a.f.fy||b.savedAt.localeCompare(a.savedAt));
  return mine.find(x=>x.f.fy===fy)||mine.find(x=>x.f.fy<fy)||null
}
const prevYear=(sid,fy)=>readHist().filter(x=>x.f.sid===sid&&x.f.fy<fy).sort((a,b)=>b.f.fy-a.f.fy||b.savedAt.localeCompare(a.savedAt))[0]||null;
const getRec=id=>readHist().find(x=>x.id===id)||null;
function fillFrom(x){
  st.r={...x.r};st.n={...x.n};st.c=Object.fromEntries(Object.keys(x.r).map(k=>[k,true]));st.base=x.id;st.touched=false;st.savedId=null
}
function loadBase(){
  const keep={sid:st.sid,date:st.date,who:st.who};
  st={...fresh(),...keep};
  const x=st.sid&&baseFor(st.sid,fyNow());
  if(x){fillFrom(x);if(!st.who)st.who=x.f.who}
  save()
}
const hasInput=()=>Object.keys(st.r).length>0||Object.values(st.n).some(v=>v.trim());

function syncForm(){
  $('#sid').value=st.sid;$('#date').value=st.date;$('#who').value=st.who;
  const fy=st.date?ShareCore.fyOf(st.date):null;
  $('#fyInfo').textContent=fy?`年度：${fyText(fy)}　※同じ年度に何度か保存した場合は、最新の記録がその年度の評価になります。`:'';
  const b=$('#banner'),x=st.base&&getRec(st.base);b.textContent='';
  if(x){
    b.hidden=false;
    b.append(x.f.fy===fy?`同じ年度（${x.f.fy}年度）の最新の記録（評価日 ${x.f.date}）を入れてあります。`:`前回値として、${x.f.fy}年度の最新の記録（評価日 ${x.f.date}）を入れてあります。`,
      Object.keys(st.c).length?`点線の枠は前回値のままの項目です。点を押して確定してください（同じ点を押すと確定）。`:'');
  }else if(st.sid){b.hidden=false;b.textContent='この事業所の前回の記録はありません。白紙から始めます。共有した記録は「共有データを読み込む」で、どの端末でも前回値として使えます。'}
  else b.hidden=true;
  $('#begin').disabled=!st.sid;
  drawBar()
}
$('#sid').onchange=async()=>{
  const v=$('#sid').value;if(v===st.sid)return;
  if(st.touched&&hasInput()&&!await ask(`入力中の内容（${sname(st.sid)}）を消して、「${sname(v)||'未選択'}」に切り替えますか？\n保存した記録は消えません。`,'切り替える')){$('#sid').value=st.sid;return}
  st.sid=v;started=false;loadBase();syncForm();showScreen('form');
  if(v)Share.pull([v.slice(0,9)])
};
$('#date').onchange=()=>{
  const v=$('#date').value;if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v))return;
  const before=fyNow();st.date=v;
  if(ShareCore.fyOf(v)!==before&&!st.touched)loadBase();
  save();syncForm()
};
$('#who').oninput=()=>{st.who=$('#who').value;save()};
$('#begin').onclick=()=>{if(!st.sid)return;started=true;showScreen('form');render();$('#main').scrollIntoView({behavior:'smooth'})};

// ---- 入力画面 ----
function counts(){
  const answered=ITEMS.filter(i=>st.r[i.code]).length,unconf=ITEMS.filter(i=>st.r[i.code]&&st.c[i.code]).length;
  return{answered,unconf,total:ITEMS.length}
}
function drawBar(){
  const k=counts();$('#barWho').textContent=st.sid?`${sname(st.sid)}　${st.date?ShareCore.fyOf(st.date)+'年度':''}`:'';
  $('#prog').textContent=`回答 ${k.answered}/${k.total}`+(k.unconf?`　前回値のまま ${k.unconf}`:'');
  const tabs=$('#tabs');tabs.textContent='';
  for(const s of INS.standards){
    const list=ITEMS.filter(i=>i.std===s.code),done=list.filter(i=>st.r[i.code]&&!st.c[i.code]).length;
    tabs.append(el('button',{type:'button',textContent:`基準${s.code} ${done}/${list.length}`,onclick:()=>document.getElementById('s-'+s.code)?.scrollIntoView()}))
  }
}
function setScore(code,v){
  if(st.r[code]===v&&!st.c[code]){delete st.r[code]}       // 確定済みの同じ点をもう一度押すと取り消す
  else{st.r[code]=v;delete st.c[code]}
  st.touched=true;st.savedId=null;save();drawItem(code);drawBar()
}
function drawItem(code){
  const box=document.getElementById('i-'+code);if(!box)return;
  const v=st.r[code],carried=!!st.c[code],x=st.base&&getRec(st.base);
  for(const b of box.querySelectorAll('button[data-v]')){b.setAttribute('aria-pressed',String(b.dataset.v===v));b.classList.toggle('carried',carried)}
  const p=box.querySelector('.prev');p.textContent='';
  if(carried)p.append(el('span',{className:'warn',textContent:`前回値のまま（${label(v)}）。点を押して確定してください。`}));
  else if(x&&x.r[code]&&x.r[code]!==v)p.textContent=`前回（${x.f.fy}年度）：${label(x.r[code])}`
}
function render(){
  const main=$('#main');main.textContent='';
  const lab=INS.scale.labels;
  for(const s of INS.standards){
    const sec=el('section',{id:'s-'+s.code});
    sec.append(el('h3',{textContent:`基準${s.code}　${s.title}`}),el('p',{className:'goal',textContent:'目標：'+s.goal}),el('p',{className:'goal',textContent:'目的：'+s.purpose}));
    const carriedHere=ITEMS.filter(i=>i.std===s.code&&st.c[i.code]);
    if(carriedHere.length)sec.append(el('div',{className:'act'},el('button',{type:'button',textContent:`この基準の前回値（${carriedHere.length}項目）をそのまま確定する`,onclick:async()=>{
      if(!await ask(`基準${s.code}の、前回値のままの${carriedHere.length}項目を、前回と同じ点で確定します。`,'確定する'))return;
      for(const i of carriedHere)delete st.c[i.code];st.touched=true;save();render()}})));
    for(const b of s.substandards){
      sec.append(el('h4',{className:'subh',textContent:`${b.code}　${b.title}`}));
      for(const it of b.items){
        const box=el('div',{className:'item',id:'i-'+it.code});
        box.append(el('div',{},el('b',{textContent:it.code+'　'}),it.text));
        if(it.measure)box.append(el('p',{className:'m',textContent:'測定要素：'+it.measure}));
        if(it.examples?.length){const d=el('details',{className:'small'},el('summary',{textContent:'例'}));const ul=el('ul');for(const e of it.examples)ul.append(el('li',{textContent:e}));d.append(ul);box.append(d)}
        const scale=el('div',{className:'scale5',role:'group','aria-label':it.code+'の点'});
        for(const v of ['1','2','3','4','5'])scale.append(el('button',{type:'button',textContent:v,title:lab[v],dataset:{v},onclick:()=>setScore(it.code,v)}));
        box.append(el('div',{className:'ends'},el('span',{textContent:'1 未実施'}),el('span',{textContent:'5 完全に実施'})),scale,
          el('div',{className:'side'},el('button',{type:'button',className:'na',textContent:'該当なし',title:lab.na,dataset:{v:'NA'},onclick:()=>setScore(it.code,'NA')})),
          el('div',{className:'prev'}));
        sec.append(box)
      }
      const ta=el('textarea',{className:'memo',rows:3,maxLength:ShareCore.LIMITS.comment,value:st.n[b.code]||'','aria-describedby':'w-'+b.code});
      ta.oninput=()=>{st.n[b.code]=ta.value;if(!ta.value)delete st.n[b.code];st.touched=true;st.savedId=null;save()};
      sec.append(el('label',{className:'f'},`コメント（${b.code}）`,ta),el('p',{className:'pubwarn',id:'w-'+b.code,textContent:'公開されます。個人名や患者さんの情報は書かないでください。'}))
    }
    main.append(sec)
  }
  for(const it of ITEMS)drawItem(it.code);
  drawBar();showScreen('form')
}
$('#refill').onclick=async()=>{const x=st.sid&&baseFor(st.sid,fyNow());if(!x){$('#state').textContent='前回値がありません。';return}
  if(!await ask(`入力中の点とコメントを消して、${x.f.fy}年度の記録（評価日 ${x.f.date}）の内容を入れ直します。`,'入れ直す'))return;fillFrom(x);save();render();syncForm()};
$('#reset').onclick=async()=>{if(!await ask('入力中の点とコメントをすべて消して、白紙にします。保存した記録は消えません。','白紙にする'))return;
  st.r={};st.c={};st.n={};st.base=null;st.touched=true;st.savedId=null;save();render();syncForm()};

// ---- データの保存共有 ----
const newId=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
async function commit(){
  const say=t=>{$('#state').textContent=t;toast(t)};
  if(!roster)return say('名簿を読み込めていないため、保存できません。');
  if(!st.sid)return say('事業所を選んでください。');
  if(!Roster.evaluable(roster,st.sid))return say('この事業所は利用停止中のため、新しい記録を保存できません。');
  if(!st.date)return say('評価日を入れてください。');
  if(st.savedId&&getRec(st.savedId))return Share.open(st.savedId);
  const k=counts(),fy=fyNow(),name=sname(st.sid);
  if(!k.answered)return say('まだ1項目も回答していません。');
  const notes=[];
  if(k.answered<k.total)notes.push(`未回答が${k.total-k.answered}項目あります。`);
  if(k.unconf)notes.push(`前回値のまま確定していない項目が${k.unconf}あります。前回と同じ点として保存します。`);
  if(notes.length&&!await ask(notes.join('\n')+'\nこのまま保存しますか？','このまま保存する'))return;
  if(!await ask(`「${name}」の記録として保存します。\n年度：${fyText(fy)}\n評価日：${st.date}\n\n保存した点数とコメントは、共有するとインターネットで公開されます。`,'保存する'))return;
  const raw={id:newId(),savedAt:new Date().toISOString(),ver:ShareCore.VER,appVer:APP_VERSION,rosterRevision:roster.revision,
    f:{sid:st.sid,org:name,date:st.date,fy,who:st.who.trim()},r:{...st.r},c:{...st.c},n:{...st.n},base:st.base};
  const x=ShareCore.record(raw);if(!x)return say('保存できない内容が含まれています（日付やコメントの長さを確認してください）。');
  const h=readHist();h.push(x);if(!writeHist(h))return say('端末に保存できませんでした。バックアップを書き出してから、空き容量を確認してください。');
  st.savedId=x.id;st.base=x.id;st.c={};st.touched=false;save();render();syncForm();
  say('端末に保存しました。続けてGitHubに投稿すると、共有まで完了します。');
  Share.open(x.id)
}
$('#commit').onclick=commit;$('#barSave').onclick=commit;

// ---- 結果・履歴 ----
const DRAFT='draft';
function openRes(){
  const sel=$('#rSid');sel.textContent='';
  const sids=[...new Set([st.sid,...readHist().map(x=>x.f.sid)].filter(Boolean))];
  for(const s of sids)sel.append(el('option',{value:s,textContent:`${sname(s)}（${s}）`}));
  sel.value=st.sid&&sids.includes(st.sid)?st.sid:sids[0]||'';
  fillRec();showScreen('res');window.scrollTo(0,0)
}
function fillRec(){
  const sid=$('#rSid').value,sel=$('#rRec');sel.textContent='';
  const shared=new Set(readShared().records),list=readHist().filter(x=>x.f.sid===sid).sort((a,b)=>b.f.fy-a.f.fy||b.savedAt.localeCompare(a.savedAt));
  const top=new Set(ShareCore.newest(list).map(x=>x.id));
  if(sid===st.sid&&hasInput()&&!st.savedId)sel.append(el('option',{value:DRAFT,textContent:'入力中の内容（まだ保存していません）'}));
  for(const x of list)sel.append(el('option',{value:x.id,textContent:`${x.f.fy}年度　評価日 ${x.f.date}　保存 ${new Date(x.savedAt).toLocaleString('ja-JP')}${top.has(x.id)?'（この年度の最新）':''}${shared.has(x.id)?'':'・未共有'}`}));
  drawRes()
}
$('#rSid').onchange=fillRec;$('#rRec').onchange=drawRes;
function current(){const v=$('#rRec').value;if(v===DRAFT)return{id:DRAFT,f:{sid:st.sid,fy:fyNow(),date:st.date},r:st.r,n:st.n};return getRec(v)}
function radar(series){
  const W=340,H=300,cx=170,cy=150,R=105,N=INS.standards.length,ang=i=>-Math.PI/2+i*2*Math.PI/N;
  const pt=(i,p)=>[cx+R*p/100*Math.cos(ang(i)),cy+R*p/100*Math.sin(ang(i))];
  const ns='http://www.w3.org/2000/svg',mk=(t,a)=>{const e=document.createElementNS(ns,t);for(const[k,v]of Object.entries(a))e.setAttribute(k,v);return e};
  const svg=mk('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'基準ごとの達成率のレーダーチャート'});
  for(const p of[20,40,60,80,100])svg.append(mk('polygon',{points:INS.standards.map((_,i)=>pt(i,p).join(',')).join(' '),fill:'none',stroke:'var(--grid)'}));
  INS.standards.forEach((s,i)=>{const[x,y]=pt(i,100);svg.append(mk('line',{x1:cx,y1:cy,x2:x,y2:y,stroke:'var(--grid)'}));
    const[lx,ly]=pt(i,122);const t=mk('text',{x:lx,y:ly+4,'text-anchor':Math.abs(lx-cx)<5?'middle':lx>cx?'start':'end'});t.textContent='基準'+s.code;svg.append(t)});
  for(const p of[50,100]){const t=mk('text',{x:cx+3,y:cy-R*p/100+10});t.textContent=p+'%';svg.append(t)}
  for(const s of series)svg.append(mk('polygon',{points:s.pcts.map((p,i)=>pt(i,p??0).join(',')).join(' '),fill:s.fill||'none','fill-opacity':.18,stroke:s.color,'stroke-width':2,'stroke-dasharray':s.dash||''}));
  return svg
}
function drawRes(){
  const box=$('#resBody');box.textContent='';const x=current();
  if(!x){box.append(el('p',{textContent:'まだ記録がありません。入力画面で評価して「データの保存共有」を押すと、ここに結果が出ます。'}));$('#aiPrompt').value='';return}
  const stats=Score.standards(x.r,INS),prev=prevYear(x.f.sid,x.f.fy),ps=prev&&Score.standards(prev.r,INS);
  const net=readJson(NKEY,null),nf=net?.fy?.[String(x.f.fy)];
  const na=ITEMS.filter(i=>x.r[i.code]==='NA').length,ans=Score.answered(x.r,INS);
  box.append(el('p',{className:'small',textContent:`${sname(x.f.sid)}　${fyText(x.f.fy)}　評価日 ${x.f.date||''}　回答 ${ans}/${ITEMS.length}（うち該当なし ${na}）`}));
  const viz=el('div',{className:'viz'});
  const series=[{pcts:stats.map(s=>s.pct),color:'var(--s1)',fill:'var(--s1)',name:'この記録'}];
  if(nf)series.push({pcts:INS.standards.map(s=>nf.std[s.code]?.mean??null),color:'var(--s2)',dash:'6 4',name:`ネットワーク平均（${nf.n}事業所）`});
  if(prev)series.push({pcts:ps.map(s=>s.pct),color:'var(--same)',dash:'2 3',name:`前年度（${prev.f.fy}年度）`});
  viz.append(radar(series));
  const lg=el('div',{className:'legend'});for(const s of series)lg.append(el('span',{},el('i',{style:`background:${s.color}`}),s.name));viz.append(lg);box.append(viz);
  box.append(el('p',{className:'small',textContent:'達成率＝1〜5の点の合計÷（点を付けた項目数×5）。該当なしと未回答は分母から外しています（MED-TFへの提出用スコアカードでは、該当なしは0点です）。'}));
  const tb=el('table'),hr=el('tr');for(const h of['基準','この記録','前年度','変化','ネットワーク平均'])hr.append(el('th',{textContent:h}));tb.append(hr);
  const f=v=>v==null?'—':v.toFixed(1)+'%';
  stats.forEach((s,i)=>{const p=ps?.[i]?.pct,d=s.pct!=null&&p!=null?s.pct-p:null,nm=nf?.std[s.code];
    const tr=el('tr');tr.append(el('td',{textContent:`${s.code} ${s.title}`}),el('td',{textContent:f(s.pct)}),el('td',{textContent:f(p??null)}),
      el('td',{textContent:d==null?'—':(d>0?'+':'')+d.toFixed(1)}),el('td',{textContent:nm?`${nm.mean.toFixed(1)}%（${nm.n}）`:'—'}));tb.append(tr)});
  box.append(el('div',{className:'tw'},tb));
  if(!nf)box.append(el('p',{className:'small',textContent:'ネットワーク平均は、共有された記録から毎日まとめます。この年度の集計はまだありません（「共有データを読み込む」で最新を取得します）。'}));
  else box.append(el('p',{className:'small',textContent:`ネットワーク平均：${x.f.fy}年度に共有された各事業所の最新記録の平均です（${net.updated}時点、${nf.n}事業所。自分の事業所を含みます）。`}));
  box.append(el('h3',{textContent:'点の低い5項目'}));
  const low=Score.lowest(x.r,INS,5),ol=el('ol');
  for(const it of low){const nm=nf?.item[it.code];ol.append(el('li',{},el('b',{textContent:`${it.code}（${it.score}点${nm?`、平均 ${nm.mean.toFixed(1)}`:''}）`}),' '+it.text))}
  box.append(low.length?ol:el('p',{textContent:'点の付いた項目がありません。'}));
  if(prev){
    const ch=ITEMS.filter(i=>(x.r[i.code]||'')!==(prev.r[i.code]||''));
    const d=el('details',{},el('summary',{textContent:`前年度（${prev.f.fy}年度、評価日 ${prev.f.date}）から点が変わった項目：${ch.length}`}));
    const ul=el('ul',{className:'small'});for(const i of ch)ul.append(el('li',{textContent:`${i.code}：${label(prev.r[i.code])} → ${label(x.r[i.code])}`}));d.append(ul);box.append(d)
  }
  buildPrompt()
}
function buildPrompt(){
  const x=current();if(!x){$('#aiPrompt').value='';return}
  const withNotes=$('#aiNotes').checked,stats=Score.standards(x.r,INS),L=[];
  L.push('あなたは、医療・介護における健康の公正性（health equity）の改善を支援する専門家です。',
    '以下は、ある事業所が「公正性基準の自己評価ツール（医療における公正をすすめるためのツール）改訂版2024 日本語版」で行った自己評価の結果です。点は1（未実施）〜5（完全に実施）、または「該当なし」です。',
    '強み、課題、優先して取り組むとよい改善策を3つ、日本の医療・介護の現場で実行できる形で、具体的に示してください。','',`年度：${x.f.fy}年度`,'');
  for(const s of INS.standards){
    const st0=stats.find(v=>v.code===s.code);L.push(`■基準${s.code} ${s.title}（達成率 ${st0.pct==null?'—':st0.pct+'%'}）`);
    for(const b of s.substandards){
      for(const i of b.items)L.push(`${i.code} ${i.text}：${label(x.r[i.code])}`);
      if(withNotes&&x.n[b.code])L.push(`（${b.code}のコメント）${x.n[b.code]}`)
    }
    L.push('')
  }
  $('#aiPrompt').value=L.join('\n')
}
$('#aiNotes').onchange=buildPrompt;
$('#aiCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('#aiPrompt').value);$('#aiMsg').textContent='コピーしました。AIの画面に貼り付けてください。'}catch(e){$('#aiPrompt').select();$('#aiMsg').textContent='自動でコピーできません。欄の文字を選んでコピーしてください。'}};
$('#openRes').onclick=openRes;$('#toRes').onclick=openRes;
$('#closeRes').onclick=()=>{showScreen('form');if(started)render();window.scrollTo(0,0)};
$('#xlsLatest').href=`https://github.com/${REPO}/raw/data/summary/latest.xlsx`;
$('#xlsCard').href=`https://github.com/${REPO}/raw/data/summary/scorecard.xlsx`;

// ---- バックアップ ----
$('#backup').onclick=()=>{
  const d={app:'hpheq-backup',format:1,appVer:APP_VERSION,exported:new Date().toISOString(),records:readHist(),shared:readShared().records,draft:st};
  download(`公正性自己評価_バックアップ_${today()}.json`,JSON.stringify(d,null,1),'application/json','#hmsg')
};
$('#restore').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    const d=JSON.parse(await file.text());if(!isObj(d)||d.app!=='hpheq-backup'||!Array.isArray(d.records))throw 0;
    const h=readHist(),ids=new Set(h.map(x=>x.id));let added=0,bad=0;
    for(const raw of d.records){const x=ShareCore.record(raw);if(!x){bad++;continue}if(!ids.has(x.id)){h.push(x);ids.add(x.id);added++}}
    if(!writeHist(h))throw 0;
    if(Array.isArray(d.shared)){const m=readShared();m.records=[...new Set([...m.records,...d.shared.filter(id=>ids.has(id))])];writeShared(m)}
    $('#hmsg').textContent=`記録${added}件を追加しました。`+(bad?`形式の違う${bad}件は読み込みませんでした。`:'');openRes();Share.count()
  }catch(err){$('#hmsg').textContent='このファイルは読み込めません（このツールのバックアップか確認してください）。'}
};

// ---- はじめに ----
(()=>{const ul=$('#scaleHelp'),l=INS.scale.labels;for(const k of['1','2','3','4','5','na'])ul.append(el('li',{textContent:`${k==='na'?'該当なし':k}：${l[k]}`}));$('#scaleNote').textContent=INS.scale.note})();
$('#appVer').textContent=`アプリの版 ${APP_VERSION}　評価票 ${ShareCore.VER}`;
if(!st.date){st.date=today();save()}
loadRoster();showScreen('form');syncForm();
