// アプリの版番号。公開する内容を変えるたびに上げ、CHANGELOG.md に記録する。
const APP_VERSION='0.2.0';
// 会員名簿（members.json）の共通処理。index.html と admin.html で使う。
const Roster=(()=>{
  const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
  const NO=/^\d{4}-\d{4}$/,BR=/^(0[1-9]|[1-9]\d)$/,ST=['active','stopped'];
  const str=v=>typeof v==='string',full=v=>str(v)&&!!v.trim();
  const uniq=a=>new Set(a).size===a.length;
  function valid(d){
    return isObj(d)&&d.app==='hph-members'&&Number.isInteger(d.revision)&&d.revision>=1&&str(d.updated)&&Array.isArray(d.members)
     &&d.members.every(m=>isObj(m)&&str(m.no)&&NO.test(m.no)&&full(m.corp)&&str(m.group)&&ST.includes(m.status)&&typeof m.whole==='boolean'&&Array.isArray(m.sites)
       &&m.sites.every(s=>isObj(s)&&str(s.br)&&BR.test(s.br)&&full(s.name)&&ST.includes(s.status))&&uniq(m.sites.map(s=>s.br)))
     &&uniq(d.members.map(m=>m.no));
  }
  // 公開してよい項目だけを残す
  const clean=d=>({app:'hph-members',revision:d.revision,updated:d.updated,members:d.members.slice().sort((a,b)=>a.no.localeCompare(b.no)).map(m=>({no:m.no,corp:m.corp,group:m.group,status:m.status,whole:m.whole,sites:m.sites.slice().sort((a,b)=>a.br.localeCompare(b.br)).map(s=>({br:s.br,name:s.name,status:s.status}))}))});
  // 対象（会員番号-枝番）の一覧
  function subjects(d){
    const out=[];
    for(const m of d?.members||[]){
      const off=m.status!=='active';
      if(m.whole)out.push({id:m.no+'-00',name:m.group||(m.sites.length?m.corp+'（全体）':m.corp),corp:m.corp,stopped:off});
      for(const s of m.sites)out.push({id:`${m.no}-${s.br}`,name:`${m.corp} ${s.name}`,corp:m.corp,stopped:off||s.status!=='active'});
    }
    return out;
  }
  function find(d,id){
    const x=subjects(d).find(s=>s.id===id);if(x)return x;
    // -00の評価を不可にした後も、過去の記録の名称は表示できるようにする
    const m=d?.members.find(m=>m.no+'-00'===id);
    return m?{id,name:m.group||m.corp+'（全体）',corp:m.corp,stopped:m.status!=='active',disabled:true}:null;
  }
  const evaluable=(d,id)=>{const x=find(d,id);return !!x&&!x.stopped&&!x.disabled};
  return{valid,clean,subjects,find,evaluable,isObj};
})();
