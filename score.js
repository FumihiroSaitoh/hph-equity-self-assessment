// 点数の計算。アプリと、毎日の集計（tools/summary.mjs）の両方で使う。
// 画面：該当なしと未回答は分母から外す。MED-TFのスコアカード：該当なしは公式どおり0点。
const Score=(()=>{
  const MAX=5;
  const items=ins=>ins.standards.flatMap(s=>s.substandards.flatMap(b=>b.items.map(i=>({...i,std:s.code,sub:b.code}))));
  const num=v=>/^[1-5]$/.test(v||'')?+v:null;
  function standards(r,ins){
    return ins.standards.map(s=>{
      const list=s.substandards.flatMap(b=>b.items);let scored=0,na=0,sum=0;
      for(const i of list){const v=r[i.code];if(v==='NA')na++;else if(num(v)!=null){scored++;sum+=num(v)}}
      return{code:s.code,title:s.title,items:list.length,scored,na,unanswered:list.length-scored-na,sum,
        pct:scored?Math.round(sum/(scored*MAX)*1000)/10:null,official:sum,officialMax:list.length*MAX}
    })
  }
  // 点の低い項目（該当なし・未回答を除く）。同点は評価票の順
  const lowest=(r,ins,n=5)=>items(ins).map((i,order)=>({i,order,v:num(r[i.code])})).filter(x=>x.v!=null).sort((a,b)=>a.v-b.v||a.order-b.order).slice(0,n).map(x=>({...x.i,score:x.v}));
  const answered=(r,ins)=>items(ins).filter(i=>r[i.code]).length;
  // 年度ごとのネットワーク平均。records は事業所・年度ごとの最新の記録
  function network(records,ins){
    const out={};
    for(const x of records){
      const fy=String(x.f.fy),o=out[fy]||(out[fy]={n:0,std:{},item:{}});o.n++;
      for(const s of standards(x.r,ins))if(s.pct!=null){const a=o.std[s.code]||(o.std[s.code]=[0,0]);a[0]+=s.pct;a[1]++}
      for(const i of items(ins)){const v=num(x.r[i.code]);if(v!=null){const a=o.item[i.code]||(o.item[i.code]=[0,0]);a[0]+=v;a[1]++}}
    }
    const avg=m=>Object.fromEntries(Object.entries(m).map(([k,[s,c]])=>[k,{mean:Math.round(s/c*10)/10,n:c}]));
    return Object.fromEntries(Object.entries(out).map(([fy,o])=>[fy,{n:o.n,std:avg(o.std),item:avg(o.item)}]))
  }
  return{MAX,items,num,standards,lowest,answered,network}
})();
if(typeof module!=='undefined')module.exports=Score;
