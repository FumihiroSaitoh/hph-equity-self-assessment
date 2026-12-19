// 保存した記録を送り、公開データを読み込む。
// 中継（relay-config.js の HPHEQ_RELAY。Google Apps Script）があれば、押すだけで送る。GitHubのアカウントは要らない。
// 中継がないときは、HPH自己評価ツールと同じく、GitHubの投稿画面を開いて利用者が送る。
// どちらも、送った記録はリポジトリの自動処理が形式を確かめて dataブランチに保存する（承認なし。性善説）。
'use strict';
const Share=(()=>{
const RELAY=(typeof window.HPHEQ_RELAY==='string'&&/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(window.HPHEQ_RELAY))?window.HPHEQ_RELAY:'';
const URLMAX=6000,BODYMAX=60000;
const memberOf=sid=>(sid||'').slice(0,9);
const info=t=>$('#syncInfo').textContent=t;
const say=t=>{$('#state').textContent=t;toast(t)};
async function getJson(name){
  const res=await fetch(`${DATA}${name}?t=${Math.floor(Date.now()/60000)}`,{cache:'no-store'});
  if(res.status===404)return null;
  if(!res.ok)throw new Error('net');
  const text=await res.text();
  if(text.length>ShareCore.LIMITS.storeBytes*2)throw new Error('toobig');
  return JSON.parse(text)
}
// 状態：records＝反映を確かめた記録、sent＝中継が受け付けた記録（反映待ち）
const meta=()=>{const m=readShared();return{records:m.records,sent:Array.isArray(m.sent)?m.sent:[]}};
// 読み込んだ記録を端末の記録に加える（追加だけ。管理者が取り下げた記録は端末からも消す）
function merge(d){
  const h=readHist(),m=meta(),ids=new Set(h.map(x=>x.id)),gone=new Set(d.removed),own=x=>memberOf(x.f.sid)===d.member;
  let next=h.filter(x=>!(own(x)&&gone.has(x.id))),added=0;
  const done=new Set(m.records);
  for(const raw of d.records){
    const x=ShareCore.record(raw);if(!x||!own(x)||gone.has(x.id))continue;
    done.add(x.id);if(!ids.has(x.id)){next.push(x);ids.add(x.id);added++}
  }
  if(!writeHist(next))throw new Error('quota');
  const keep=id=>next.some(x=>x.id===id);
  writeShared({records:[...done].filter(keep),sent:m.sent.filter(id=>keep(id)&&!done.has(id))});
  return added
}
let queue=Promise.resolve();
function pull(extra){
  const job=async()=>{
    try{
      const net=await getJson('summary/network.json');
      if(net&&net.app==='hph-equity-network'&&isObj(net.fy))writeKey(NKEY,net);
      const index=await getJson('shared/index.json');
      const want=new Set([...readHist().map(x=>memberOf(x.f.sid)),memberOf(st.sid),...extra||[]].filter(m=>ShareCore.MEMBER.test(m)));
      let added=0;
      if(index){
        if(index.app!=='hph-equity-shared-index'||!Array.isArray(index.members))throw new Error('format');
        for(const m of want){
          if(!index.members.includes(m))continue;
          const d=await getJson(`shared/${m}.json`);if(!d)continue;
          if(!ShareCore.validStore(d)||d.member!==m)throw new Error('format');
          added+=merge(d)
        }
      }
      info(`最新のデータを確認しました（${new Date().toLocaleTimeString('ja-JP')}）`+(added?`。記録${added}件を追加`:''));
      afterPull();return true
    }catch(e){
      info(e.message==='toobig'?'公開データが大きすぎるため、読み込みません。管理者に連絡してください。':e.message==='quota'?'端末の保存容量が足りないため、最新のデータを読み込めません。':'最新のデータを読み込めませんでした。端末内のデータを使っています。');
      return false
    }
  };
  return queue=queue.then(job,job)
}
// 入力をまだしていなければ、届いた記録を前回値として入れる
function afterPull(){
  if(st.sid&&!st.touched){
    const x=baseFor(st.sid,fyNow());
    if(x&&x.id!==st.base){loadBase();if(started)render()}
  }
  syncForm();count();
  if(!$('#res').hidden)fillRec();
  if(!$('#share').hidden)draw()
}

// ---- 送信が終わっていない記録 ----
// 同じ事業所・同じ年度は最新の1件だけが評価になるので、送るのも最新の1件だけ
function pending(){
  const m=meta(),done=new Set([...m.records,...(RELAY?m.sent:[])]);
  return ShareCore.newest(readHist()).filter(x=>!done.has(x.id))
}
function count(){const n=pending().length,b=$('#openShare');b.textContent=`送信が終わっていない記録（${n}件）`;b.hidden=!n}
function payloadOf(x){
  const rec=ShareCore.record(x);if(!rec)return null;
  const p={app:'hph-equity-share',format:1,member:memberOf(x.f.sid),records:[rec]};
  return ShareCore.bytes(p)>ShareCore.LIMITS.payloadBytes?null:p
}
// 中継へ送る
async function relay(x){
  const p=payloadOf(x);if(!p)return'toobig';
  const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),30000);
  try{
    const res=await fetch(RELAY,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(p),credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal});
    const r=await res.json();
    if(r&&r.ok){const m=meta();if(!m.sent.includes(x.id))m.sent.push(x.id);writeShared(m);return'ok'}
    return r&&r.error==='limit'?'limit':'error'
  }catch(e){return'net'}finally{clearTimeout(t)}
}
// 「保存する」のあと。中継があれば送って「保存しました」、なければGitHubの投稿画面へ
async function send(id){
  if(!RELAY)return open(id);
  const x=getRec(id);if(!x)return;
  say('保存しています…');
  const r=await relay(x);count();
  if(r==='ok'){say('保存しました。');setTimeout(()=>pull([memberOf(x.f.sid)]),90000)}
  else if(r==='toobig')say('この端末には保存しましたが、送れませんでした。コメントが長すぎます。短くしてから、もう一度「保存する」を押してください。');
  else if(r==='limit')say('この端末には保存しましたが、いま送信が混み合っています。しばらくして「送信が終わっていない記録」を押してください。');
  else say('この端末には保存しましたが、送れませんでした（ネットにつながっていない可能性があります）。つながったときに自動でもう一度送ります。')
}
// 送れていない記録を、ネットにつながったときに送り直す
let retrying=false;
async function retry(){
  if(!RELAY||!navigator.onLine||retrying)return;retrying=true;
  try{for(const x of pending()){const r=await relay(x);if(r!=='ok')break}}finally{retrying=false}
  count()
}

// ---- 中継がないとき：GitHubの投稿画面で送る ----
let pick=null,seq=0,payloadText='',link={href:'',long:false};
function open(id){
  const p=pending();pick=p.find(x=>x.id===id)?.id||p[0]?.id||null;
  showScreen('share');$('#shareMsg').textContent='';draw();window.scrollTo(0,0)
}
function draw(){
  const p=pending(),box=$('#shareList');box.textContent='';
  if(!p.some(x=>x.id===pick))pick=p[0]?.id||null;
  if(!p.length){box.append(el('p',{textContent:'送信が終わっていない記録はありません。'}))}
  else{
    box.append(el('p',{className:'small',textContent:'送る記録（1回に1件）：'}));
    for(const x of p){
      const r=el('input',{type:'radio',name:'sharePick',checked:x.id===pick});r.onchange=()=>{pick=x.id;build()};
      box.append(el('label',{className:'chk'},r,el('span',{textContent:`${sname(x.f.sid)}　${x.f.fy}年度　評価日 ${x.f.date}　保存 ${new Date(x.savedAt).toLocaleString('ja-JP')}`})))
    }
  }
  build()
}
function describe(x){
  const L=[`■事業所：${sname(x.f.sid)}（${x.f.sid}）`,`年度：${x.f.fy}年度　評価日：${x.f.date}`,`評価者：${x.f.who||'（未記入）'}`,''];
  for(const s of INSTRUMENT.standards){
    L.push(`基準${s.code}`);
    for(const b of s.substandards){L.push('  '+b.items.map(i=>`${i.code}=${label(x.r[i.code])}${x.c?.[i.code]?'（前回値のまま）':''}`).join('、'));if(x.n[b.code])L.push(`  コメント ${b.code}：${x.n[b.code]}`)}
  }
  return L.join('\n')
}
async function encode(obj){
  const bytes=new TextEncoder().encode(JSON.stringify(obj));let out=bytes,mode='J';
  if(window.CompressionStream){out=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());mode='Z'}
  let bin='';for(let i=0;i<out.length;i+=0x8000)bin+=String.fromCharCode(...out.subarray(i,i+0x8000));
  return `HPH-EQ-SHARE-1:${mode}:${btoa(bin)}:END`
}
async function build(){
  const mine=++seq,x=pick&&getRec(pick);
  $('#shareOk').checked=false;payloadText='';link={href:'',long:false};gate();
  $('#sharePreview').value=x?describe(x):'';
  if(!x){$('#shareSize').textContent='';return}
  const payload=payloadOf(x);if(!payload){$('#shareSize').textContent='記録が大きすぎるか、形式が違います。コメントを短くしてください。';return}
  const data=await encode(payload);if(mine!==seq)return;
  const title=`[保存] ${x.f.sid} ${x.f.fy}年度`;
  const body='公正性基準 自己評価の保存データです。下の内容は変えずに投稿してください。\n\n```\n'+data+'\n```\n';
  if(body.length>BODYMAX){$('#shareSize').textContent='記録が大きすぎます。コメントを短くしてください。';return}
  const url=b=>`https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(b)}`;
  payloadText=body;
  link=url(body).length<=URLMAX?{href:url(body),long:false}:{href:url('（この行を消して、コピーした保存データを貼り付けてください）'),long:true};
  $('#shareSize').textContent=link.long?'データが大きいため、①コピー → ②投稿画面を開いて本文に貼り付け、の順で送ります。':'投稿画面を開くと、本文は入力済みです。GitHubで「Create」を押してください。';
  gate()
}
function gate(){
  const ready=$('#shareOk').checked&&!!link.href,a=$('#shareLink');
  $('#shareCopy').hidden=!link.long;$('#shareCopy').disabled=!ready;
  if(ready){a.href=link.href;a.removeAttribute('aria-disabled')}else{a.removeAttribute('href');a.setAttribute('aria-disabled','true')}
}
$('#shareOk').onchange=gate;
$('#shareCopy').onclick=async()=>{
  try{await navigator.clipboard.writeText(payloadText);$('#shareMsg').textContent='コピーしました。投稿画面の本文に貼り付けてください。'}
  catch(e){const t=$('#shareRaw');t.hidden=false;t.value=payloadText;t.select();$('#shareMsg').textContent='自動でコピーできません。下の欄の文字をすべてコピーしてください。'}
};
$('#shareLink').addEventListener('click',()=>{if($('#shareLink').href)$('#shareMsg').textContent='GitHubで「Create」（投稿）を押してください。1〜2分後に「反映を確認する」を押します。反映されるまで「送信前」のままです。'});
$('#shareCheck').onclick=async()=>{$('#shareMsg').textContent='確認しています…';const x=pick&&getRec(pick);const ok=await pull(x?[memberOf(x.f.sid)]:[]);
  $('#shareMsg').textContent=!ok?'最新のデータを読み込めませんでした。':x&&readShared().records.includes(x.id)?'保存が完了しました。':'まだ反映されていません。数分待つか、GitHubの投稿に付いたコメントを確認してください。'};
$('#closeShare').onclick=()=>{showScreen('form');if(started)render();window.scrollTo(0,0)};
$('#openShare').onclick=async()=>{if(!RELAY)return open(null);say('送っています…');await retry();const n=pending().length;say(n?`送れなかった記録が${n}件あります。ネットの接続を確かめて、もう一度押してください。`:'保存しました。')};
$('#syncBtn').onclick=()=>{info('確認しています…');pull()};
addEventListener('online',retry);
count();pull().then(retry);
return{pull,open,send,count,relay:!!RELAY}
})();
