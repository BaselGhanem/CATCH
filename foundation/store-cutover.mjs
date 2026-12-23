// Application-level cutover; Firestore rules protect each exact opening and freeze
// the existing owner record once cutover has been committed.
import {inspectSingleStore} from './store-cutover-model.mjs';
import {digest} from './model.mjs';
import {verifyStaged} from './staging.mjs';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
export async function prepareCutover({state,taxBySku,manifest,loadArchive}){
 check(state?.cutover==null,'تم تفعيل المتجر سابقا');
 const p=await inspectSingleStore(state,{taxBySku});
 check(p.readyForOpening,p.blockers.join(' | '));check(manifest?.status==='verified'&&manifest.sourceHash===p.sourceHash,'الارشيف لا يطابق المصدر الحالي.');
 check(await verifyStaged(manifest.counts,loadArchive)===manifest.resultHash,'بصمة الارشيف غير مطابقة.');
 return {...p,archiveResultHash:manifest.resultHash};
}
export function openingDocuments(row,actor,now){
 const {sku,name,qty,costFils,sellFils,taxBps}=row;const barcode=sku;
 return {openingRecords:{name,barcode,qty,sellFils,costFils,taxBps,actor,at:now},catalog:{productId:sku,sku,name,barcode,trackSerial:false,active:true,openedAt:now},inventory:{productId:sku,qty,costVersion:sku,openedAt:now},priceLists:{productId:sku,sellFils,taxBps,active:true,openedAt:now},costVersions:{productId:sku,costFils,openedAt:now}};
}
const omitTime=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!['at','openedAt'].includes(k)));
export function exactOpening(actual,expected){
 return Object.keys(expected).every(k=>actual[k]&&Object.keys(omitTime(actual[k])).length===Object.keys(omitTime(expected[k])).length&&Object.entries(omitTime(expected[k])).every(([p,v])=>actual[k][p]===v));
}
export const markerFor=(p,at)=>({version:1,archiveId:p.archiveId,sourceHash:p.sourceHash,resultHash:p.archiveResultHash,at,openingSku:p.opening[0].sku,openingQty:p.totals.units,openingCostFils:p.totals.stockValue});
export const isCutoverMarker=m=>m?.version===1&&/^store-[a-f0-9]{64}$/.test(m.archiveId)&&m.archiveId==='store-'+m.sourceHash&&/^[a-f0-9]{64}$/.test(m.resultHash)&&typeof m.at==='string'&&Number.isFinite(Date.parse(m.at))&&/^[A-Z0-9_-]{1,70}$/.test(m.openingSku)&&Number.isSafeInteger(m.openingQty)&&m.openingQty>=0&&Number.isSafeInteger(m.openingCostFils)&&m.openingCostFils>=0;
export async function matchesArchivedSource(state,marker){if(!isCutoverMarker(marker))return false;const {cutover,...original}=state;return await digest(original)===marker.sourceHash;}
