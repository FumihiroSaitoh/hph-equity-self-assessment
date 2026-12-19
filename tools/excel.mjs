// 事務局向けの表（毎日作る）。dataブランチの summary/ に書き出す。
//  latest.xlsx    … 事業所・年度ごとの最新記録の一覧、コメント一覧
//  scorecard.xlsx … MED-TF向けスコアカード（該当なしは公式どおり0点）。一覧と、事業所・年度ごとのシート
// 使い方: node tools/excel.mjs <dataブランチのフォルダ>
// 文字はすべて文字列として書く（数式としては書かない）。
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {load,readStores,root} from './lib.mjs';

const {INSTRUMENT:INS,ShareCore,Score,Roster}=load();
const dataDir=process.argv[2],outDir=path.join(dataDir,'summary');fs.mkdirSync(outDir,{recursive:true});
const roster=JSON.parse(fs.readFileSync(path.join(root,'members.json'),'utf8'));
const stores=readStores(dataDir,ShareCore);
const latest=ShareCore.newest(stores.flatMap(d=>d.records.map(ShareCore.record).filter(Boolean)));
const items=Score.items(INS),subs=INS.standards.flatMap(s=>s.substandards);
const nameOf=x=>(Roster.valid(roster)&&Roster.find(roster,x.f.sid)?.name)||x.f.org;
const jst=v=>new Date(Date.parse(v)+9*36e5).toISOString().slice(0,16).replace('T',' ');
const official=v=>v==='NA'?0:Score.num(v);
const label=v=>v==='NA'?'該当なし':Score.num(v);
const bold={bold:true};
const stamp=`作成：${new Date(Date.now()+9*36e5).toISOString().slice(0,16).replace('T',' ')}（日本時間）　評価票：${ShareCore.VER}　対象：事業所・年度ごとの最新記録 ${latest.length}件`;
const fixed=(wb,note)=>{wb.creator='hph-equity-self-assessment';wb.created=new Date(0);wb.modified=new Date(0);const ws=wb.addWorksheet('説明');for(const t of[stamp,...note])ws.addRow([t]);ws.getColumn(1).width=110};

// ---- 一覧表 ----
{
  const wb=new ExcelJS.Workbook();
  const ws=wb.addWorksheet('一覧');
  ws.addRow(['事業所ID','事業所名','年度','評価日','保存日時（日本時間）','評価者','評価に加わった人','回答数','該当なし','前回値のまま（件数）','前回値のままの項目',
    ...INS.standards.map(s=>`基準${s.code} 実施度(%)`),...INS.standards.map(s=>`基準${s.code} 合計(公式)`),'総合計(公式)',...items.map(i=>i.code),'投稿番号','投稿者']).font=bold;
  for(const x of latest){
    const st=Score.standards(x.r,INS);
    const carried=Object.keys(x.c||{});
    ws.addRow([x.f.sid,nameOf(x),x.f.fy,x.f.date,jst(x.savedAt),x.f.who,(x.f.parts||[]).join('、'),Score.answered(x.r,INS),items.filter(i=>x.r[i.code]==='NA').length,carried.length,carried.join(' '),
      ...st.map(s=>s.pct),...st.map(s=>s.official),st.reduce((a,s)=>a+s.official,0),...items.map(i=>label(x.r[i.code])??''),x.issue??'',x.by??''])
  }
  ws.views=[{state:'frozen',xSplit:2,ySplit:1}];ws.getColumn(2).width=30;
  const wc=wb.addWorksheet('コメント');
  wc.addRow(['事業所ID','事業所名','年度','副基準','副基準の内容','コメント','次の一手']).font=bold;
  for(const x of latest)for(const b of subs)if(x.n[b.code]||x.p?.[b.code])wc.addRow([x.f.sid,nameOf(x),x.f.fy,b.code,b.title,x.n[b.code]||'',x.p?.[b.code]||'']);
  wc.getColumn(2).width=30;wc.getColumn(5).width=40;wc.getColumn(6).width=60;wc.getColumn(7).width=60;wc.views=[{state:'frozen',ySplit:1}];
  wc.name='コメント・次の一手';
  fixed(wb,['実施度＝1〜5の点の合計÷（点を付けた項目数×5）。該当なしと未回答は分母から外す（画面と同じ）。','「前回値のまま」は、前年度などの記録の点を確かめずにそのまま保存した項目（点は集計に含む）。','投稿者は、中継を通した保存では中継の鍵の持ち主のアカウントになる。','合計(公式)は、該当なしを0点とした合計（MED-TFのスコアカードと同じ）。満点は基準1から順に35・50・50・45・20、総合計200。',
    '同じ事業所・同じ年度に複数の記録があるときは、保存日時が最新のものだけを載せる。','共有データはすべて公開されている（GitHubの公開リポジトリの data ブランチ）。']);
  await wb.xlsx.writeFile(path.join(outDir,'latest.xlsx'))
}
// ---- MED-TF向けスコアカード ----
{
  const wb=new ExcelJS.Workbook();
  const ws=wb.addWorksheet('一覧');
  ws.addRow(['事業所ID','事業所名','年度','回答数','未回答',...items.map(i=>i.code),...INS.standards.map(s=>`基準${s.code}合計`),'総合計']).font=bold;
  const maxRow=['','満点','','','',...items.map(()=>Score.MAX),...INS.standards.map(s=>s.substandards.flatMap(b=>b.items).length*Score.MAX),items.length*Score.MAX];
  ws.addRow(maxRow).font={italic:true};
  for(const x of latest){const st=Score.standards(x.r,INS),a=Score.answered(x.r,INS);ws.addRow([x.f.sid,nameOf(x),x.f.fy,a,items.length-a,...items.map(i=>official(x.r[i.code])),...st.map(s=>s.official),st.reduce((a,s)=>a+s.official,0)])}
  ws.views=[{state:'frozen',xSplit:5,ySplit:2}];ws.getColumn(2).width=30;
  const used=new Set();
  for(const x of latest){
    let name=`${x.f.sid}_${x.f.fy}`;let n=2;while(used.has(name))name=`${x.f.sid}_${x.f.fy}_${n++}`;used.add(name);
    const s1=wb.addWorksheet(name.slice(0,31));
    s1.columns=[{header:'基準',width:8},{header:'副基準',width:8},{header:'測定項目',width:10},{header:'内容',width:60},{header:'点数（該当なし=0）',width:18},{header:'該当なし',width:10}];
    s1.getRow(1).font=bold;
    const st=Score.standards(x.r,INS);
    for(const s of INS.standards){
      for(const b of s.substandards)for(const i of b.items)s1.addRow([s.code,b.code,i.code,i.text,official(x.r[i.code]),x.r[i.code]==='NA'?'該当なし':'']);
      const t=st.find(v=>v.code===s.code);s1.addRow([s.code,'','',`${s.title} 合計（満点 ${t.officialMax}）`,t.official]).font=bold
    }
    s1.addRow(['','','',`総合計（満点 ${items.length*Score.MAX}）`,st.reduce((a,s)=>a+s.official,0)]).font=bold;
    s1.addRow([]);s1.addRow(['','','',`事業所：${nameOf(x)}（${x.f.sid}）　年度：${x.f.fy}年度　評価日：${x.f.date}`]);
    s1.addRow(['','','',`未回答の項目は空欄。評価票の版：${ShareCore.VER}`])
  }
  fixed(wb,['点数は1〜5。該当なしは公式どおり0点。未回答は空欄。','MED-TFへの提出用Excelの原本が手に入ったら、その書式に合わせて直す。']);
  await wb.xlsx.writeFile(path.join(outDir,'scorecard.xlsx'))
}
console.log(`一覧表・スコアカード：${latest.length}件`);
