const { getBrandContextForClient } = require('./brandProfile');
const { dateOnly } = require('./paymentCertificateTimetable');
const { buildValuationSchedule } = require('./paymentCertificateValuationSchedule');
const { presentCertificateCostCodeSchedule } = require('./certificateCostCodeSchedule');

const money=value=>value==null?null:Number(value);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
const addressOf=value=>{
  if(typeof value==='string')return value;
  const source=object(value);
  return [source.address1,source.address2,source.addressLine1,source.addressLine2,source.city,source.town,source.county,source.postcode]
    .filter(Boolean).join(', ');
};

async function buildPaymentCertificateRenderPayload(db, client, packageId, certificateId, {includeValuationSchedule=true}={}){
  const certificate=(await db.query(`SELECT * FROM package_payment_certificates
    WHERE client_id=$1 AND package_id=$2 AND id=$3`,[client.id,packageId,certificateId])).rows[0];
  if(!certificate)return {ok:false,status:404,message:'Certificate not found.'};
  if(certificate.status!=='locked')return {ok:false,status:409,message:'Only a Locked Payment Certificate can generate a formal document.'};
  for(const field of ['gross_value','retention','recovery_signed','vat','net_value']) {
    if(certificate[field]==null || String(certificate[field]).trim()==='' || !Number.isFinite(Number(certificate[field]))) return {ok:false,status:409,message:`Locked financial summary is incomplete: ${field}.`};
  }
  const pkg=(await db.query(`SELECT * FROM packages WHERE client_id=$1 AND id=$2 AND development_id=$3`,[client.id,packageId,certificate.development_id])).rows[0];
  if(!pkg)return {ok:false,status:404,message:'Package not found.'};
  const development=(await db.query(`SELECT * FROM developments WHERE client_id=$1 AND id=$2`,[client.id,pkg.development_id])).rows[0];
  const supplier=(await db.query(`SELECT * FROM suppliers WHERE client_id=$1 AND id=$2`,[client.id,pkg.supplier_id])).rows[0]||null;
  const po=(await db.query(`SELECT po.po_number,po.payload FROM package_purchase_orders ppo JOIN purchase_orders po
    ON po.client_id=ppo.client_id AND po.po_number=ppo.po_number WHERE ppo.client_id=$1 AND ppo.package_id=$2 ORDER BY po.po_number LIMIT 1`,[client.id,packageId])).rows[0]||null;
  const timetable=(await db.query(`SELECT * FROM package_payment_certificate_deadline_snapshots
    WHERE client_id=$1 AND certificate_id=$2 AND stage='locked' ORDER BY captured_at DESC LIMIT 1`,[client.id,certificateId])).rows[0]||null;
  const payload=object(certificate.payload),valuation=object(payload.valuationSnapshot),cells=Array.isArray(valuation.cells)?valuation.cells:[];
  const commercialLines=Array.isArray(payload.commercialLines)?payload.commercialLines:[];
  const priorCertificates=(await db.query(`SELECT id,certificate_number,gross_value,recovery_signed,payload FROM package_payment_certificates
    WHERE client_id=$1 AND package_id=$2 AND status='locked' AND certificate_number<$3 ORDER BY certificate_number`,[client.id,packageId,certificate.certificate_number])).rows;
  const decisions=includeValuationSchedule?(await db.query(`SELECT d.* FROM payment_authority_decisions d
    WHERE d.client_id=$1 AND d.package_id=$2 AND d.certificate_id=$3 ORDER BY d.approved_at,d.id`,[client.id,packageId,certificateId])).rows:[];
  const decisionLines=decisions.length?(await db.query(`SELECT * FROM payment_authority_decision_lines
    WHERE client_id=$1 AND package_id=$2 AND certificate_id=$3`,[client.id,packageId,certificateId])).rows:[];
  let schedule;
  try { if(includeValuationSchedule) schedule=buildValuationSchedule(certificate,priorCertificates,decisions.map(decision=>({...decision,decision_lines:decisionLines.filter(line=>line.decision_id===decision.id)}))); }
  catch(error) { return {ok:false,status:409,message:error.message}; }
  const previousCertified=schedule?schedule.totals.previousCertified:priorCertificates.reduce((sum,row)=>sum+Math.round(Number(row.gross_value)*100),0)/100;
  const certifiedToDate=schedule?schedule.totals.certifiedToDate:Math.round((previousCertified+money(certificate.gross_value))*100)/100;
  const supplierData={...object(supplier?.payload),name:supplier?.name||pkg.supplier_label||pkg.supplier_id};
  // Resolve the contracting tenant even when a background worker has only its ID.
  const company=(await db.query('SELECT id,name FROM clients WHERE id=$1',[client.id])).rows[0];
  if(!company?.name?.trim())return {ok:false,status:409,message:'Contracting company identity is unavailable; no payer can be inferred.'};
  const poData=object(po?.payload),developmentData=object(development?.payload),brand=await getBrandContextForClient(client.id,company,db);
  const application=object(payload.lockedApplicationSnapshot),terms=object(payload.lockedGoverningTermsSnapshot);
  const applicationAmount=money(application.comparison?.applicationCurrentGross??application.application?.currentPeriodGrossClaimed);
  const assessedGross=money(certificate.gross_value);
  const applicationComparable=application.comparison?.comparable===true&&applicationAmount!=null&&assessedGross!=null;
  const applicationDifference=applicationComparable?assessedGross-applicationAmount:null;
  const reference=`PC-${certificate.certificate_number}`;
  // PO-001 Slice 5: frozen per-cost-code schedule, verified; absent for legacy certificates.
  // Verified against independent frozen evidence and the earlier Locked certificates (Codex P1-2).
  const asScheduleDocument=row=>{const rowPayload=object(row.payload);return {id:row.id,packageId,certificateNumber:Number(row.certificate_number),status:'locked',grossValue:row.gross_value,recoverySigned:row.recovery_signed,commercialLines:Array.isArray(rowPayload.commercialLines)?rowPayload.commercialLines:[],valuationSnapshot:object(rowPayload.valuationSnapshot)};};
  const costCodeSchedule=presentCertificateCostCodeSchedule(asScheduleDocument(certificate),{priorCertificates:priorCertificates.map(asScheduleDocument),clientId:client.id});
  // PO-001 Slice 7B: a multi-code account's header names the account's codes, not one display code.
  const packageCode=await require('./contractAccountCostCodes').packageCodePresentation(db,client.id,pkg.id,pkg.cost_code);
  const presentation={
    payer:{name:brand.contractingCompany,address:brand.address,companyNumber:brand.companyNo,vatNumber:brand.vatNo,phone:brand.phone,email:brand.email,website:brand.website,logo:brand.logo,accentColor:brand.color,footer:brand.strapline},
    payee:{id:pkg.supplier_id,name:supplierData.name,address:addressOf(supplierData),contactName:supplierData.contactName||'',email:supplierData.email||supplierData.contactEmail||'',phone:supplierData.phone||supplierData.contactPhone||''},
    development:{id:development?.id||pkg.development_id,number:development?.job_number||pkg.development_number||'',name:development?.development_name||pkg.development_name||pkg.development_id,address:addressOf(developmentData.siteAddress||developmentData.address||developmentData)},
    package:{id:pkg.id,description:pkg.payload?.description||poData.description||poData.title||'',costCode:packageCode,poReference:po?.po_number||'',orderKey:pkg.order_key},
  };
  return {ok:true,documentReference:reference,recipientSnapshot:presentation.payee,sourceSnapshotIds:{
    valuationCapturedAt:valuation.capturedAt||null,applicationId:application.application?.id||application.id||null,
    governingTermsVersionId:terms.termsVersionId||null,deadlineSnapshotId:timetable?.id||null,
    paymentAuthorityDecisionIds:decisions.map(decision=>decision.id),
  },renderPayload:{schemaVersion:1,templateVersion:'payment-certificate-v1',document:{type:'payment_certificate',reference,certificateNumber:Number(certificate.certificate_number),generatedAt:null},presentation,
    authority:{certificateId:certificate.id,packageId:pkg.id,developmentId:certificate.development_id,status:'locked',certificateVersion:Number(certificate.version),certificateDate:dateOnly(certificate.certificate_date),contractualValuationDate:dateOnly(certificate.contractual_valuation_date),submittedBy:certificate.submitted_by||null,submittedAt:certificate.submitted_at||null,approvedBy:certificate.approved_by||null,approvedAt:certificate.approved_at||null},
    application:{reference:application.application?.applicationReference||application.applicationReference||null,amountApplied:applicationAmount,assessedGross,comparisonBasis:application.comparison?.comparisonBasis||null,comparable:applicationComparable,difference:applicationDifference,differenceAmount:applicationComparable?Math.abs(applicationDifference):null,differenceDirection:applicationComparable?(applicationDifference<0?'lower':applicationDifference>0?'higher':'equal'):null},
    financials:{previousCertified, grossThisCertificate:money(certificate.gross_value),certifiedToDate,retention:money(certificate.retention),recoveries:money(certificate.recovery_signed),vat:money(certificate.vat),netPayment:money(certificate.net_value)},
    valuation:{schedule,...(costCodeSchedule?{costCodeSchedule}:{}),cells:cells.map(cell=>({plot:cell.plotLabel||cell.plotKey||'',stage:cell.stageLabel||cell.stageKey||'',contractValue:money(cell.contractValue),previousCertified:money(cell.previousValue),thisCertificate:money(cell.thisCertificateValue),certifiedToDate:money(cell.certifiedToDateValue)}))},
    commercialLines:commercialLines.filter(line=>line.lineType==='recoveryDeduction').map(line=>({type:'Recovery / contra deduction (outside gross)',reference:line.sourceReference||line.sourceEventNumber||line.eventNumber||line.variationOrderReference||'',description:line.description||'',amount:money(line.amountThisCertificate)})),
    terms:{familyName:terms.familyName||null,versionLabel:terms.versionLabel||null,revisionNumber:terms.revisionNumber||null,source:terms.source||null},
    timetable:{valuationDate:dateOnly(timetable?.contractual_valuation_date||certificate.contractual_valuation_date),dueDate:dateOnly(timetable?.due_date),paymentNoticeDeadline:dateOnly(timetable?.payment_notice_deadline),finalDateForPayment:dateOnly(timetable?.final_date_for_payment),payLessDeadline:dateOnly(timetable?.pay_less_notice_deadline),state:timetable?'locked_snapshot':'not_captured'},
  }};
}

module.exports={buildPaymentCertificateRenderPayload};
