const {toPence,fromPence}=require('./variationAccountAuthorityRepository');
const conflict=message=>Object.assign(new Error(message),{status:409,httpStatus:409});

// All variation writers take the existing package row before item/source rows.
// This is a transaction fence, not another financial ledger.
async function lockPackage(db,clientId,packageId){
  return (await db.query('SELECT id FROM packages WHERE client_id=$1 AND id=$2 FOR NO KEY UPDATE',[clientId,packageId])).rows[0];
}
async function lockItemPackage(db,clientId,itemId){
  const item=(await db.query('SELECT package_id FROM package_variation_account_items WHERE client_id=$1 AND id=$2',[clientId,itemId])).rows[0];
  if(item)await lockPackage(db,clientId,item.package_id);
  return item;
}

function buildPositions({items=[],allocations=[],substitutions=[],supportUsages=[],voLines=[],ceLinks=[],headerLinks=[],certificates=[],assessments=[],legacy=[]}={}){
  const parents=new Map(),node=(type,id)=>id?`${type}:${id}`:null;
  function root(key){if(!parents.has(key))parents.set(key,key);if(parents.get(key)!==key)parents.set(key,root(parents.get(key)));return parents.get(key);}
  function link(a,b){if(a&&b)parents.set(root(a),root(b));}
  for(const item of items){root(node('va',item.id));link(node('va',item.id),node('ce',item.source_commercial_event_id));}
  // An allocation is a bounded share of authority, not an identity equivalence.
  // In particular a split CE must not merge its recipient VA items.
  const reversals=new Map();for(const a of allocations)if(a.reverses_allocation_id)reversals.set(a.reverses_allocation_id,(reversals.get(a.reverses_allocation_id)||0)+toPence(a.signed_allocated_amount));
  const effectiveAllocations=allocations.filter(a=>!['reversal','credit_retirement'].includes(a.allocation_kind)&&toPence(a.signed_allocated_amount)+(reversals.get(a.id)||0)!==0);
  for(const l of voLines){link(node('vo',l.id),node('va',l.direct_item_id));link(node('vo',l.id),node('ce',l.normal_source_commercial_event_id));}
  for(const l of ceLinks)link(node('vo',l.variation_order_line_id),node('ce',l.commercial_event_id));
  const byOrder=new Map();for(const l of voLines){const rows=byOrder.get(l.variation_order_id)||[];rows.push(l);byOrder.set(l.variation_order_id,rows);}
  for(const [id,lines] of byOrder){const sources=headerLinks.filter(l=>l.variation_order_id===id);if(sources.length===1)for(const l of lines)link(node('vo',l.id),node('ce',sources[0].commercial_event_id));}
  // A one-line order's explicit supersedes/reverses relationship is unambiguous.
  for(const l of voLines){const prior=byOrder.get(l.supersedes_id||l.reverses_id)||[];if(prior.length===1&&(byOrder.get(l.variation_order_id)||[]).length===1)link(node('vo',l.id),node('vo',prior[0].id));}
  const groups=new Map();
  function group(key){const id=root(key);if(!groups.has(id))groups.set(id,{items:[],entries:[]});return groups.get(id);}
  for(const item of items)group(node('va',item.id)).items.push(item);
  const certById=new Map(certificates.map(c=>[c.id,c]));
  const known=new Map(),problems=new Map();
  function problem(key,message){if(key)problems.set(root(key),message);}
  function add(key,certificateId,amount,evidenceId,snapshot=null){const c=certById.get(certificateId);if(!c||c.status!=='locked')return;if(amount==null||String(amount).trim()===''||!Number.isFinite(Number(amount))){problem(key,'Historical variation certification evidence is incomplete.');return;}const prior=known.get(evidenceId);if(prior){if(prior.certificateId!==certificateId||prior.amount!==toPence(amount)||prior.key!==root(key))problem(key,'Historical variation certification evidence is inconsistent.');if(!prior.snapshot?.authorityClassification&&snapshot?.authorityClassification)prior.snapshot=snapshot;return;}const entry={key:root(key),certificateId,number:Number(c.certificate_number),amount:toPence(amount),evidenceId,snapshot};known.set(evidenceId,entry);group(key).entries.push(entry);}
  for(const a of assessments)if(a.status==='locked')add(node('va',a.variation_account_item_id),a.certificate_id,a.signed_current_assessment,`assessment:${a.id}`,a.source_authority_snapshot);
  for(const l of legacy)add(node('va',l.variation_account_item_id),l.certificate_id,l.signed_amount,`legacy:${l.id}`);
  for(const c of certificates){
    for(const l of c.payload?.commercialLines||[]){
      if(l.lineType&&l.lineType!=='valueInclusion')continue;
      const key=l.sourceType==='variationOrder'?node('vo',l.variationOrderLineId):node('ce',l.commercialEventId);
      if(key)add(key,c.id,l.amountThisCertificate,`line:${c.id}:${l.id||key}`);
    }
    // Frozen legacy snapshots are usable only with explicit item and assessment IDs.
    for(const a of c.payload?.sourceAuthoritySnapshot?.evidence?.variationAssessments||[]){
      if(!a.id||!a.variationAccountItemId){problem(node('va',a.variationAccountItemId),'Historical variation assessment identity is incomplete; commercial review is required.');continue;}
      add(node('va',a.variationAccountItemId),c.id,a.signedAmount,`assessment:${a.id}`,a.sourceAuthoritySnapshot||a);
    }
  }
  function position(type,id,before=Infinity,excludeCertificateId=null){
    const key=root(node(type,id)),g=group(key),entries=new Map(g.entries.map(e=>[e.evidenceId,e]));let message=problems.get(key)||null;
    if(g.items.length>1)message='Conflicting explicit variation identities require commercial review before certification.';
    const edges=effectiveAllocations.filter(a=>a.commercial_event_id||a.variation_order_line_id);
    const sourceKey=a=>root(a.variation_order_line_id?node('vo',a.variation_order_line_id):node('ce',a.commercial_event_id));
    if(type==='va')for(const a of edges.filter(a=>root(node('va',a.variation_account_item_id))===key)){
      const source=sourceKey(a);if(source===key)continue;
      const sourceEntries=group(source).entries.filter(e=>!e.evidenceId.startsWith('assessment:')&&!e.evidenceId.startsWith('legacy:'));
      const recipients=new Set(edges.filter(x=>sourceKey(x)===source).map(x=>root(node('va',x.variation_account_item_id))));
      if(sourceEntries.length&&recipients.size>1){message='Direct certification against a split authority source needs explicit attribution to this VA before further certification.';continue;}
      if(problems.has(source))message=problems.get(source);
      for(const e of sourceEntries)entries.set(e.evidenceId,e);
    }
    if(type!=='va')for(const a of allocations.filter(a=>!['reversal','credit_retirement'].includes(a.allocation_kind)&&(a.commercial_event_id||a.variation_order_line_id)&&sourceKey(a)===key)){
      const vaKey=root(node('va',a.variation_account_item_id));if(vaKey===key)continue;
      for(const e of group(vaKey).entries){
        const amount=(e.snapshot?.authorityClassification?.supportingSources||e.snapshot?.supportingSources||[]).filter(s=>s.allocationId===a.id).reduce((sum,s)=>sum+toPence(s.appliedAmount),0);
        if(amount)entries.set(`${e.evidenceId}:${a.id}`,{...e,amount});
      }
      // Support granted after lock is separate from the frozen prior support.
      // It consumes the source too, but is not a second VA expenditure entry.
      for(const usage of supportUsages.filter(u=>u.authority_allocation_id===a.id)){
        const e=known.get(`assessment:${usage.assessment_id}`);
        if(e)entries.set(`support:${usage.id}`,{...e,amount:toPence(usage.signed_applied_amount)});
        else message='Existing support lacks attributable frozen certification evidence; review this source before certification.';
      }
      // Explicit replacement of PA establishes formalisation; an Additional
      // allocation alone does not. Retain the audited substitution attribution.
      for(const sub of substitutions.filter(s=>s.successor_allocation_id===a.id)){
        const predecessor=allocations.find(p=>p.id===sub.predecessor_allocation_id&&p.source_type==='payment_authority');
        const original=predecessor&&known.get(`assessment:${predecessor.payment_authority_assessment_id}`);
        if(original)entries.set(`substitution:${sub.id}`,{...original,amount:toPence(sub.signed_substituted_amount)});
        else if(predecessor)message='Replacement Payment Authority lacks attributable frozen assessment evidence; review this source before certification.';
      }
    }
    if(type==='vo'){
      const l=voLines.find(line=>line.id===id),prior=byOrder.get(l?.supersedes_id||l?.reverses_id)||[];
      if(prior.length&&!prior.some(old=>root(node('vo',old.id))===root(node('vo',id)))&&prior.some(old=>group(node('vo',old.id)).entries.some(e=>e.amount)))message='VO successor needs explicit line attribution of prior certification before this line can be certified. Review the predecessor schedule.';
      const sources=headerLinks.filter(source=>source.variation_order_id===l?.variation_order_id);
      if(sources.length>1&&!sources.some(source=>root(node('ce',source.commercial_event_id))===root(node('vo',id)))&&sources.some(source=>group(node('ce',source.commercial_event_id)).entries.some(e=>e.amount)))message='Historical multi-source VO needs explicit line allocation before certification.';
    }
    return {item:items.find(item=>item.id===id)||g.items[0]||null,previousCertified:message?null:fromPence([...entries.values()].filter(e=>e.number<before&&e.certificateId!==excludeCertificateId).reduce((s,e)=>s+e.amount,0)),entries:[...entries.values()],conflict:message};
  }
  function identity(type,id){return root(node(type,id));}
  function formalVoTotal(type,id){const key=identity(type,id);return fromPence(voLines.filter(l=>l.live_authority&&identity('vo',l.id)===key).reduce((s,l)=>s+toPence(l.net_value),0));}
  function relatedVaIds(type,id){const key=identity(type,id);return [...new Set([...group(key).items.map(i=>i.id),...effectiveAllocations.filter(a=>a.commercial_event_id||a.variation_order_line_id).filter(a=>identity(a.variation_order_line_id?'vo':'ce',a.variation_order_line_id||a.commercial_event_id)===key).map(a=>a.variation_account_item_id)])];}
  function assertPosition(type,id,before){const p=position(type,id,before);if(p.conflict)throw conflict(p.conflict);return p;}
  return {position,assertPosition,identity,formalVoTotal,relatedVaIds,certificates};
}

async function loadPositions(db,clientId,packageId){
  const read=async(sql)=>(await db.query(sql,[clientId,packageId])).rows;
  const items=await read('SELECT * FROM package_variation_account_items WHERE client_id=$1 AND package_id=$2');
  const allocations=await read(`SELECT a.*,l.assessment_id payment_authority_assessment_id FROM package_variation_account_authority_allocations a LEFT JOIN payment_authority_decision_lines l ON l.client_id=a.client_id AND l.id=a.payment_authority_decision_line_id WHERE a.client_id=$1 AND a.package_id=$2`);
  const substitutions=await read('SELECT * FROM package_variation_account_authority_substitutions WHERE client_id=$1 AND package_id=$2');
  const supportUsages=await read(`SELECT u.*,l.assessment_id FROM payment_authority_support_usages u JOIN payment_authority_decision_lines l ON l.client_id=u.client_id AND l.id=u.decision_line_id WHERE u.client_id=$1 AND l.package_id=$2`);
  const voLines=await read(`SELECT l.id,l.net_value,vo.id variation_order_id,vo.supersedes_id,vo.reverses_id,vo.normal_source_commercial_event_id,
    COALESCE((SELECT link->>'variationAccountItemId' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(vo.terms_override->'directInstruction'->'lineLinks')='array' THEN vo.terms_override->'directInstruction'->'lineLinks' ELSE '[]'::jsonb END) link WHERE link->>'lineId'=l.id::text LIMIT 1),
      vo.terms_override->'directInstruction'->>'variationAccountItemId') direct_item_id,
    (vo.status='issued' AND vo.reverses_id IS NULL AND NOT EXISTS(SELECT 1 FROM variation_orders successor WHERE successor.client_id=vo.client_id AND (successor.supersedes_id=vo.id OR successor.reverses_id=vo.id) AND successor.status='issued')) live_authority
    FROM variation_order_lines l JOIN variation_orders vo ON vo.client_id=l.client_id AND vo.id=l.variation_order_id WHERE vo.client_id=$1 AND vo.package_id=$2`);
  const ceLinks=await read(`SELECT x.* FROM variation_order_line_commercial_event_allocations x JOIN variation_orders vo ON vo.client_id=x.client_id AND vo.id=x.variation_order_id WHERE vo.client_id=$1 AND vo.package_id=$2`);
  const headerLinks=await read(`SELECT x.* FROM variation_order_commercial_events x JOIN variation_orders vo ON vo.client_id=x.client_id AND vo.id=x.variation_order_id WHERE vo.client_id=$1 AND vo.package_id=$2`);
  const certificates=await read("SELECT id,certificate_number,status,payload FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND status='locked'");
  const assessments=await read("SELECT * FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND package_id=$2 AND status='locked'");
  const legacy=await read(`SELECT d.id,d.certificate_id,d.signed_amount,x.variation_account_item_id FROM package_payment_discovered_items d JOIN package_variation_account_payment_discovered_links x ON x.client_id=d.client_id AND x.payment_discovered_item_id=d.id WHERE d.client_id=$1 AND d.package_id=$2 AND d.status='locked'`);
  return buildPositions({items,allocations,substitutions,supportUsages,voLines,ceLinks,headerLinks,certificates,assessments,legacy});
}
function assertCeiling(item,cumulative){
  const exceeds=(value,limit)=>limit>=0?toPence(value)>toPence(limit):toPence(value)<toPence(limit);
  if(item.forecast_status!=='pending'&&item.current_qs_forecast!=null&&exceeds(cumulative,Number(item.current_qs_forecast)))throw conflict('Cumulative variation assessment exceeds the current assessed QS Forecast. Refresh and reconcile before approval.');
  if(item.current_contractor_value!=null&&exceeds(cumulative,Number(item.current_contractor_value)))throw conflict('Cumulative variation assessment exceeds the recorded contractor position. Reconcile before approval.');
}
async function validateCertificate(db,clientId,packageId,certificate,assessments=[],history=null){
  // All affected writers take the package fence before certificate/source rows.
  // Read-only access never takes this fence and returns identity-local conflicts.
  const positions=history||await loadPositions(db,clientId,packageId),seen=new Map(),current=new Map(),vaCurrent=new Map();
  for(const a of assessments){const p=positions.assertPosition('va',a.variationAccountItemId,certificate.certificate_number);if(!p.item||p.item.status!=='active')throw conflict('Variation identity is no longer active.');
    const cumulative=fromPence(toPence(p.previousCertified)+toPence(a.currentAssessment));assertCeiling(p.item,cumulative);
    if(toPence(a.previousCertified)!==toPence(p.previousCertified))throw conflict('Previous variation certification changed. Refresh and reassess before approval.');
    seen.set(positions.identity('va',a.variationAccountItemId),'va');
    const audit=(await db.query("SELECT detail FROM package_variation_account_certificate_assessment_audit WHERE client_id=$1 AND assessment_id=$2 AND action IN ('created','revised') ORDER BY created_at DESC,id DESC LIMIT 1",[clientId,a.id])).rows[0];
    if(audit?.detail?.previousCertified!=null&&toPence(audit.detail.previousCertified)!==toPence(p.previousCertified))throw conflict('Previous certification changed since this assessment was saved. Reassess before approval.');
  }
  const legacy=(await db.query(`SELECT d.id,d.signed_amount,x.variation_account_item_id FROM package_payment_discovered_items d JOIN package_variation_account_payment_discovered_links x ON x.client_id=d.client_id AND x.payment_discovered_item_id=d.id WHERE d.client_id=$1 AND d.package_id=$2 AND d.certificate_id=$3 AND d.status<>'withdrawn'`,[clientId,packageId,certificate.id])).rows;
  for(const entry of legacy){const key=positions.identity('va',entry.variation_account_item_id);if(seen.has(key))throw conflict('The same variation is included through legacy and VA assessment routes.');seen.set(key,'legacy');const p=positions.assertPosition('va',entry.variation_account_item_id,certificate.certificate_number);if(p.item)assertCeiling(p.item,fromPence(toPence(p.previousCertified)+toPence(entry.signed_amount)));}
  for(const l of certificate.payload?.commercialLines||[]){if(l.lineType&&l.lineType!=='valueInclusion')continue;const type=l.sourceType==='variationOrder'?'vo':'ce',id=type==='vo'?l.variationOrderLineId:l.commercialEventId;if(!id)continue;for(const vaId of positions.relatedVaIds(type,id)){if(['va','legacy'].includes(seen.get(positions.identity('va',vaId))))throw conflict('The same variation is included through competing certificate routes. Use one assessment route.');}const key=positions.identity(type,id),route=seen.get(key);if(route&&route!==type)throw conflict('The same variation is included through competing certificate routes. Use one assessment route.');seen.set(key,type);const entry=current.get(key)||{type,id,amount:0};entry.amount+=toPence(l.amountThisCertificate);current.set(key,entry);}
  for(const entry of current.values()){
    const p=positions.assertPosition(entry.type,entry.id,certificate.certificate_number),cumulative=fromPence(toPence(p.previousCertified)+entry.amount);
    if(p.item)assertCeiling(p.item,cumulative);
    const recipients=positions.relatedVaIds(entry.type,entry.id);
    if(recipients.length>1)throw conflict('Direct certification against a split source needs explicit VA attribution. Assess the individual VA items instead.');
    for(const id of recipients)vaCurrent.set(id,(vaCurrent.get(id)||0)+entry.amount);
    if(entry.type==='vo'){
      const formal=positions.formalVoTotal('vo',entry.id);
      const balance=toPence(formal)-toPence(p.previousCertified);
      if(entry.amount&&(Math.sign(entry.amount)!==Math.sign(balance)||Math.abs(entry.amount)>Math.abs(balance)))throw conflict('Combined variation certification exceeds remaining Issued VO authority.');
    }else{
      const ce=(await db.query("SELECT value,status FROM commercial_events WHERE client_id=$1 AND package_id=$2 AND id=$3",[clientId,packageId,entry.id])).rows[0];
      if(!ce||!['approved','includedInCertificate','closed'].includes(ce.status))throw conflict('Commercial Event authority changed; refresh before approval.');
      const balance=toPence(ce.value)-toPence(p.previousCertified);
      if(entry.amount&&(Math.sign(entry.amount)!==Math.sign(balance)||Math.abs(entry.amount)>Math.abs(balance)))throw conflict('Combined certification exceeds remaining Commercial Event authority.');
    }
  }
  for(const [id,amount] of vaCurrent){const p=positions.assertPosition('va',id,certificate.certificate_number);if(p.item)assertCeiling(p.item,fromPence(toPence(p.previousCertified)+amount));}
  return positions;
}
module.exports={lockPackage,lockItemPackage,buildPositions,loadPositions,assertCeiling,validateCertificate,conflict};
