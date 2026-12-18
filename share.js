// 共有（GitHubの投稿機能を使う）。送信は利用者がGitHubの画面で投稿し、読み込みは公開データを取得する。
// HPH自己評価ツールの share.js と同じ仕組み。違いは、承認なしで反映すること（性善説）と、記録の形だけ。
'use strict';
const Share=(()=>{
const URLMAX=6000,BODYMAX=60000;
const memberOf=sid=>(sid||'').slice(0,9);
const info=t=>$('#syncInfo').textContent=t;
async function getJson(name){
  const res=await fetch(`${DATA}${name}?t=${Math.floor(Date.now()/60000)}`,{cache:'no-store'});
  if(res.status===404)return null;
  if(!res.ok)throw new Error('net');
  const text=await res.text();
  if(text.length>ShareCore.LIMITS.storeBytes*2)throw new Error('toobig');
  return JSON.parse(text)
}
// 読み込んだ記録を端末の記録に加える（追加だけ。管理者が取り下げた記録は端末からも消す）
function merge(d){
  const h=readHist(),meta=readShared(),ids=new Set(h.map(x=>x.id)),gone=new Set(d.removed),own=x=>memberOf(x.f.sid)===d.member;
  let next=h.filter(x=>!(own(x)&&gone.has(x.id))),added=0;
  const done=new Set(meta.records);
  for(const raw of d.records){
    const x=ShareCore.record(raw);if(!x||!own(x)||gone.has(x.id))continue;
    done.add(x.id);if(!ids.has(x.id)){next.push(x);ids.add(x.id);added++}
  }
  if(!writeHist(next))throw new Error('quota');
  meta.records=[...done].filter(id=>next.some(x=>x.id===id));writeShared(meta);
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
      info(`共有データを確認しました（${new Date().toLocaleTimeString('ja-JP')}）`+(added?`。記録${added}件を追加`:''));
      afterPull();return true
    }catch(e){
      info(e.message==='toobig'?'共有データが大きすぎるため、読み込みません。管理者に連絡してください。':e.message==='quota'?'端末の保存容量が足りないため、共有データを読み込めません。':'共有データを読み込めませんでした。端末内のデータを使っています。');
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

// ---- 未共有の記録 ----
// 同じ事業所・同じ年度は最新の1件だけが評価になるので、送るのも最新の1件だけ
function pending(){
  const done=new Set(readShared().records),h=readHist();
  return ShareCore.newest(h).filter(x=>!done.has(x.id))
}
function count(){const n=pending().length;$('#openShare').textContent=n?`未共有の記録を送る（${n}件）`:'未共有の記録を送る';$('#openShare').disabled=!n}

let pick=null,seq=0,payloadText='',link={href:'',long:false};
function open(id){
  const p=pending();pick=p.find(x=>x.id===id)?.id||p[0]?.id||null;
  showScreen('share');$('#shareMsg').textContent='';draw();window.scrollTo(0,0)
}
function draw(){
  const p=pending(),box=$('#shareList');box.textContent='';
  if(!p.some(x=>x.id===pick))pick=p[0]?.id||null;
  if(!p.length){box.append(el('p',{textContent:'未共有の記録はありません。'}))}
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
  const rec=ShareCore.record(x);if(!rec){$('#shareSize').textContent='共有できない形式の記録です。';return}
  const member=memberOf(x.f.sid),payload={app:'hph-equity-share',format:1,member,records:[rec]};
  if(ShareCore.bytes(payload)>ShareCore.LIMITS.payloadBytes){$('#shareSize').textContent='記録が大きすぎます。コメントを短くしてください。';return}
  const data=await encode(payload);if(mine!==seq)return;
  const title=`[保存共有] ${x.f.sid} ${x.f.fy}年度`;
  const body='公正性基準 自己評価の共有データです。下の内容は変えずに投稿してください。\n\n```\n'+data+'\n```\n';
  if(body.length>BODYMAX){$('#shareSize').textContent='記録が大きすぎます。コメントを短くしてください。';return}
  const url=b=>`https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(b)}`;
  payloadText=body;
  link=url(body).length<=URLMAX?{href:url(body),long:false}:{href:url('（この行を消して、コピーした共有データを貼り付けてください）'),long:true};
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
$('#shareLink').addEventListener('click',()=>{if($('#shareLink').href)$('#shareMsg').textContent='GitHubで「Create」（投稿）を押してください。1〜2分後に「反映を確認する」を押します。反映されるまで「未共有」のままです。'});
$('#shareCheck').onclick=async()=>{$('#shareMsg').textContent='確認しています…';const x=pick&&getRec(pick);const ok=await pull(x?[memberOf(x.f.sid)]:[]);
  $('#shareMsg').textContent=!ok?'共有データを読み込めませんでした。':x&&readShared().records.includes(x.id)?'共有が完了しました。':'まだ反映されていません。数分待つか、GitHubの投稿に付いたコメントを確認してください。'};
$('#closeShare').onclick=()=>{showScreen('form');if(started)render();window.scrollTo(0,0)};
$('#openShare').onclick=()=>open(null);
$('#syncBtn').onclick=()=>{info('確認しています…');pull()};
count();pull();
return{pull,open,count}
})();
