import {load} from '../tools/lib.mjs';
export const lib=load();
const {INSTRUMENT,Score}=lib;
export const ITEMS=Score.items(INSTRUMENT);
// 試験用の記録。r は全項目に同じ点、over で一部を変える
export function rec({id='abc-def',sid='1750-0003-01',date='2026-05-10',savedAt='2026-05-10T01:00:00Z',v='3',over={},n={}}={}){
  return {id,savedAt,ver:'MEDTF-SAT-2024-ja',appVer:'0.1.0',rosterRevision:1,f:{sid,org:'大泉生協病院',date,fy:lib.ShareCore.fyOf(date),who:'委員会'},
    r:Object.fromEntries(ITEMS.map(i=>[i.code,over[i.code]??v])),n,base:null}
}
