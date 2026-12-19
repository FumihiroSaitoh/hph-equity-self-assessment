// 共有データの共通処理。アプリ（ブラウザ）と、投稿を処理するプログラム（tools/）の両方で使う。
// HPH自己評価ツール（hph-self-assessment）の share-core.js を、公正性基準の記録の形に合わせたもの。
const ShareCore=(()=>{
  const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
  const VER='MEDTF-SAT-2024-ja';
  const MEMBER=/^\d{4}-\d{4}$/,SID=/^\d{4}-\d{4}-\d{2}$/;
  const RID=/^[a-z0-9]{1,16}-[a-z0-9]{1,16}$/,ITEM=/^[1-5]\.\d{1,2}\.\d{1,2}$/,SUB=/^[1-5]\.\d{1,2}$/,VAL=/^([1-5]|NA)$/,DAY=/^\d{4}-\d{2}-\d{2}$/;
  const str=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u{E0000}-\u{E007F}\u202A-\u202E\u2066-\u2069]/u.test(v);
  // 実在する日付だけを受け付ける
  const day=v=>str(v,10)&&DAY.test(v)&&v>='2000-01-01'&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
  const stamp=v=>str(v,30)&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/.test(v)&&day(v.slice(0,10))&&!Number.isNaN(Date.parse(v));
  // 年度（4月始まり）。2026-03-31 は 2025年度、2026-04-01 は 2026年度
  const fyOf=date=>{const y=+date.slice(0,4),m=+date.slice(5,7);return m>=4?y:y-1};
  // 一度の投稿と、会員ごとの共有データの上限
  const LIMITS={payloadBytes:200000,records:10,storeBytes:2000000,comment:4000,plan:2000};
  // 評価に加わった人（あてはまるものすべて）
  const PARTS=['経営・管理者','現場の職員','患者・利用者やその代表','地域の団体・住民','その他'];
  const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
  const notFuture=(now,stamps,days=[])=>stamps.every(v=>Date.parse(v)<=now+864e5)&&days.every(v=>v<=new Date(now+864e5+324e5).toISOString().slice(0,10));
  const map=(o,key,ok)=>isObj(o)&&Object.entries(o).every(([k,v])=>key.test(k)&&ok(v));
  // 評価票にある項目・副基準だけを受け付ける（instrument は INSTRUMENT）
  let codes=null;
  function setInstrument(ins){
    const items=new Set(),subs=new Set();
    for(const s of ins.standards)for(const b of s.substandards){subs.add(b.code);for(const i of b.items)items.add(i.code)}
    codes={items,subs}
  }
  const known=(set,k)=>!codes||set(codes).has(k);
  // 決まった項目だけを残して返す。形式が違うときは null
  function record(x){
    if(!isObj(x)||!str(x.id,40)||!RID.test(x.id)||!stamp(x.savedAt)||x.ver!==VER||!isObj(x.f))return null;
    const f={who:'',parts:[],...x.f};
    if(!str(f.sid,12)||!SID.test(f.sid)||!str(f.org,200)||!day(f.date)||f.fy!==fyOf(f.date)||!str(f.who,200))return null;
    if(!Array.isArray(f.parts)||!f.parts.every(v=>PARTS.includes(v))||new Set(f.parts).size!==f.parts.length)return null;
    if(!map(x.r,ITEM,v=>str(v,2)&&VAL.test(v))||!Object.keys(x.r).every(k=>known(c=>c.items,k)))return null;
    if(!map(x.n,SUB,v=>str(v,LIMITS.comment))||!Object.keys(x.n).every(k=>known(c=>c.subs,k)))return null;
    const p=x.p??{};
    if(!map(p,SUB,v=>str(v,LIMITS.plan))||!Object.keys(p).every(k=>known(c=>c.subs,k)))return null;
    const c=x.c??{};
    if(!map(c,ITEM,v=>v===true)||!Object.keys(c).every(k=>x.r[k]))return null; // 未確認の印は、点のある項目だけ
    const n=Object.fromEntries(Object.entries(x.n).filter(([,v])=>v.trim())),plan=Object.fromEntries(Object.entries(p).filter(([,v])=>v.trim()));
    return {id:x.id,savedAt:x.savedAt,ver:VER,appVer:str(x.appVer,20)?x.appVer:'',rosterRevision:Number.isInteger(x.rosterRevision)?x.rosterRevision:0,
      f:{sid:f.sid,org:f.org,date:f.date,fy:f.fy,who:f.who,...(f.parts.length?{parts:PARTS.filter(v=>f.parts.includes(v))}:{})},r:x.r,...(Object.keys(c).length?{c}:{}),n,...(Object.keys(plan).length?{p:plan}:{}),base:str(x.base,40)&&RID.test(x.base)?x.base:null,
      // 受け付けたときに処理側が付ける（投稿番号と投稿者）。送る側が付けても apply が上書きする
      ...(Number.isInteger(x.issue)&&x.issue>0?{issue:x.issue}:{}),...(str(x.by,40)&&x.by?{by:x.by}:{})}
  }
  const empty=member=>({app:'hph-equity-shared',format:1,member,records:[],removed:[]});
  const validStore=d=>isObj(d)&&d.app==='hph-equity-shared'&&d.format===1&&MEMBER.test(d.member)&&['records','removed'].every(k=>Array.isArray(d[k]));
  const validPayload=p=>isObj(p)&&p.app==='hph-equity-share'&&p.format===1&&typeof p.member==='string'&&MEMBER.test(p.member)&&Array.isArray(p.records);
  const sorted=v=>Array.isArray(v)?v.map(sorted):isObj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
  const same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
  /* 投稿を共有データに反映する。記録は追加だけで、既にあるものは書き換えない。
     evaluable(sid) は公開名簿で評価できる事業所かを返す。info は {by, issue, now} */
  function apply(store,payload,evaluable,info){
    const s=JSON.parse(JSON.stringify(store)),done={records:0,duplicates:0},errors=[];
    if(!validPayload(payload))return{store,done,errors:['投稿の形式が違います。']};
    if(payload.member!==s.member)return{store,done,errors:['会員番号が一致しません。']};
    if(payload.records.length>LIMITS.records)return{store,done,errors:[`一度に送れる記録は${LIMITS.records}件までです。`]};
    const now=Number.isFinite(info.now)?info.now:Date.now(),gone=new Set(s.removed);
    for(const raw of payload.records){
      const x=record(raw);if(!x||!x.f.sid.startsWith(s.member+'-')){errors.push('記録の形式が違います。');continue}
      if(!notFuture(now,[x.savedAt],[x.f.date])){errors.push(`記録 ${x.id}：評価日か保存日時が未来になっています。日付と端末の時計を確認してください。`);continue}
      if(gone.has(x.id)){errors.push(`記録 ${x.id}：管理者が削除した記録です。`);continue}
      const old=s.records.find(v=>v.id===x.id);
      if(old){const strip=r=>({...r,by:0,issue:0,f:{...r.f,org:''}});if(same(strip(old),strip(x)))done.duplicates++;else errors.push(`記録 ${x.id}：同じIDで内容の違う記録があるため、反映しません。`);continue}
      if(!evaluable(x.f.sid)){errors.push(`${x.f.sid} は評価の対象外です。`);continue}
      s.records.push({...x,by:info.by,issue:info.issue});done.records++
    }
    if(bytes(s)>LIMITS.storeBytes&&bytes(s)>bytes(store))return{store,done:{records:0,duplicates:0},errors:['この会員の共有データが上限（約2MB）に達するため、反映できません。管理者に連絡してください。']};
    return{store:s,done,errors}
  }
  // 事業所・年度ごとの最新の記録。どちらも受け付け済み（投稿番号あり）なら受け付けた順、それ以外は保存日時で比べる
  // （端末の時計がずれていても、あとから受け付けた記録が最新になるように）
  const later=(x,o)=>Number.isInteger(x.issue)&&Number.isInteger(o.issue)&&x.issue!==o.issue?x.issue>o.issue:(Date.parse(x.savedAt)-Date.parse(o.savedAt)||(x.id>o.id?1:-1))>0;
  function newest(records){
    const by=new Map();
    for(const x of records){const k=x.f.sid+'|'+x.f.fy,o=by.get(k);if(!o||later(x,o))by.set(k,x)}
    return [...by.values()].sort((a,b)=>a.f.sid.localeCompare(b.f.sid)||a.f.fy-b.f.fy)
  }
  // 投稿の本文に入れる文字列（Z=圧縮、J=圧縮なし）
  const MARK=/HPH-EQ-SHARE-1:([ZJ]):([A-Za-z0-9+/=\s]+?):END/;
  return{apply,empty,validStore,validPayload,record,newest,fyOf,setInstrument,MARK,MEMBER,SID,LIMITS,PARTS,bytes,VER}
})();
if(typeof module!=='undefined')module.exports=ShareCore;
