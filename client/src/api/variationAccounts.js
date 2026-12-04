const API_BASE=(import.meta.env.VITE_API_URL||'http://localhost:3001').replace(/\/+$/,'');
async function json(response){const body=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(new Error(body.message||'Variation Account request failed.'),{status:response.status});return body;}
const base=id=>`${API_BASE}/api/variation-account/${encodeURIComponent(id)}`;
export async function loadPackageVariationAccount(packageId){const body=await json(await fetch(`${API_BASE}/api/variation-account?packageId=${encodeURIComponent(packageId)}`));return {items:body.items||[],packageExposure:body.packageExposure||null};}
export async function listVariationAccount(packageId){return (await loadPackageVariationAccount(packageId)).items;}
export async function createVariationAccountItem(payload){const body=await json(await fetch(`${API_BASE}/api/variation-account`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));return body.item;}
export async function createVariationAccountForecastFromCommercialEvent(commercialEventId,payload){const body=await json(await fetch(`${API_BASE}/api/variation-account/from-commercial-event/${encodeURIComponent(commercialEventId)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));return body.item;}
export async function reviseVariationForecast(id,payload){const body=await json(await fetch(`${base(id)}/forecast`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));return body.item;}
export async function updateVariationChangeIdentity(id,payload){const body=await json(await fetch(`${base(id)}/change-identity`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));return body.item;}
export async function listVariationChangeIdentities(id){const body=await json(await fetch(`${base(id)}/change-identities`));return body.sources||[];}
export async function listEligibleVariationAuthority(id){const body=await json(await fetch(`${base(id)}/eligible-authorities`));return body.sources||[];}
export async function allocateVariationAuthority(id,payload){const body=await json(await fetch(`${base(id)}/authority-allocations`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));return body.projection;}
export async function appendVariationAuthoritySubstitution(id,payload){return json(await fetch(`${base(id)}/authority-substitutions`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));}
export async function reverseVariationAuthority(id,allocationId,reason){const body=await json(await fetch(`${base(id)}/authority-allocations/${encodeURIComponent(allocationId)}/reverse`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason})}));return body.projection;}

export async function getVariationAccountEvidence(id){const body=await json(await fetch(base(id)));return body.item;}

// PO-001 Slice 6: multi-cost-code variation grouping (contractual packages only).
export async function listVariationGroups(packageId){const body=await json(await fetch(`${API_BASE}/api/variation-account/groups?packageId=${encodeURIComponent(packageId)}`));return {groupingAvailable:Boolean(body.groupingAvailable),multiCodeAccount:body.multiCodeAccount!==false,costCodes:body.costCodes||[],groups:body.groups||[]};}
export async function proposeVariationProRata(payload){const body=await json(await fetch(`${API_BASE}/api/variation-account/groups/pro-rata-proposal`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));return body.proposal;}
export async function saveVariationGroup(payload){const response=await fetch(`${API_BASE}/api/variation-account/groups/save`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const body=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(new Error(body.message||'The variation could not be saved.'),{status:response.status,code:body.code||null});return body;}
