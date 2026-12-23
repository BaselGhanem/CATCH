// Keep branch-scoped storage and authorization; only expose the active store in this release.
// Re-enable the existing multi-branch UI by turning this flag off when expansion is approved.
export const SINGLE_BRANCH_MODE=true;
export const STORE_BRANCH_ID='main';
export const visibleStoreRows=rows=>SINGLE_BRANCH_MODE?rows.filter(x=>x.id===STORE_BRANCH_ID):rows;
export function bindStoreField(field,id=STORE_BRANCH_ID){
 if(!SINGLE_BRANCH_MODE)return;
 if(!field)throw Error('تعذر تجهيز شاشة التشغيل.');
 field.value=id;field.readOnly=true;field.hidden=true;field.style?.setProperty('display','none','important');
 const label=field.closest?.('label');if(label){label.hidden=true;label.style?.setProperty('display','none','important');}
}
export async function verifyStoreBranch(db,doc,getDocFromServer,profile){
 if(!SINGLE_BRANCH_MODE)return null;
 if(profile?.active!==true)throw Error('الحساب غير مفعل.');
 if(profile.role!=='owner'&&(!profile.branchIds?.includes(STORE_BRANCH_ID)||!profile.permissions?.includes('branch.read')))throw Error('الحساب غير مصرح للعمل في المحل.');
 const snap=await getDocFromServer(doc(db,'erp','catchmobile','branches',STORE_BRANCH_ID));
 if(!snap.exists()||snap.data()?.active!==true)throw Error('المحل غير فعال حاليا.');
 return STORE_BRANCH_ID;
}
export const storeRoleLabel=(role,label)=>SINGLE_BRANCH_MODE&&role==='branch_manager'?'مدير المحل':label;
