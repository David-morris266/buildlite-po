const test=require('node:test'); const assert=require('node:assert/strict');
const {buildPaymentCertificateSourceAuthority,legacySourceAuthority}=require('../services/paymentCertificateSourceAuthority');
const po=(number,value)=>({poNumber:number,subtotal:value,status:'approved',approval:{status:'approved'}});
const base=(overrides={})=>buildPaymentCertificateSourceAuthority({certificateId:'cert',matrixGross:0,approvedPos:[po('PO-1',1000)],...overrides});

test('ordinary ordered work is reconciled inside approved PO authority',()=>{const result=base({matrixGross:600});assert.equal(result.orderedWorkBackedGross,600);assert.equal(result.unapprovedCertifiedGross,0);});
test('multiple approved POs combine once and historic positive certification consumes authority',()=>{const result=base({matrixGross:500,approvedPos:[po('A',600),po('B',400)],priorLockedCertificates:[{matrixGross:700}]});assert.equal(result.approvedPoAuthority,1000);assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate,300);assert.equal(result.orderedWorkExcessGross,200);assert.equal(result.unapprovedCertifiedGross,200);});
test('payment-discovered positive is scrutiny exposure and signed credit cannot hide it',()=>{const result=base({paymentDiscoveredItems:[{id:'a',signedAmount:250},{id:'b',signedAmount:-100}],commercialLines:[{lineType:'recoveryDeduction',amountThisCertificate:-50}]});assert.equal(result.paymentDiscoveredGross,150);assert.equal(result.unapprovedCertifiedGross,250);assert.equal(result.signedUnapprovedCredits,-100);assert.equal(result.recoverySigned,-50);});
test('approved CE and Issued VO authority remain separately evidenced without double counting',()=>{const lines=[{id:'ce',sourceType:'commercialEvent',amountThisCertificate:100},{id:'vo',sourceType:'variationOrder',amountThisCertificate:80,variationOrderId:'v',variationOrderLineId:'vl'}];const result=base({commercialLines:lines});assert.equal(result.approvedCeGross,100);assert.equal(result.issuedVoGross,80);assert.equal(result.unapprovedCertifiedGross,0);});
test('invalid positive inclusion is exposed while invalid credit stays separate',()=>{const lines=[{id:'bad+',amountThisCertificate:40},{id:'bad-',amountThisCertificate:-20}];const result=base({commercialLines:lines,validatedCommercialLines:new Set()});assert.equal(result.unapprovedCertifiedGross,40);assert.equal(result.signedUnapprovedCredits,-20);});
test('historic credits do not restore consumed ordered authority',()=>{const result=base({matrixGross:200,priorLockedCertificates:[{matrixGross:900},{matrixGross:-500}]});assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate,100);assert.equal(result.unapprovedCertifiedGross,100);});
test('legacy locked certificate is explicitly unavailable rather than fake zero',()=>{assert.deepEqual(legacySourceAuthority().state,'not_captured');assert.equal(legacySourceAuthority().unapprovedCertifiedGross,undefined);});
test('payment-discovered evidence freezes authenticated provenance and identity',()=>{const result=base({paymentDiscoveredItems:[{id:'item-1',signedAmount:25,description:'On account',basis:'QS assessment',costCode:'4330',status:'draft',createdBy:{userId:'u',membershipId:'m',providerUserId:'p',displayName:'QS'}}]});assert.equal(result.evidence.paymentDiscoveredItems[0].id,'item-1');assert.equal(result.evidence.paymentDiscoveredItems[0].createdBy.providerUserId,'p');});
test('later CE or VO regularisation cannot rewrite the frozen payment-discovered classification',()=>{const item={id:'item-1',signedAmount:25,description:'On account',basis:'QS assessment',status:'locked'};const frozen=structuredClone(base({paymentDiscoveredItems:[item]}));item.regularisationLinks=[{authorityType:'commercial_event',commercialEventId:'ce-1'}];assert.equal(frozen.unapprovedCertifiedGross,25);assert.equal(frozen.evidence.paymentDiscoveredItems[0].id,'item-1');assert.equal(frozen.evidence.paymentDiscoveredItems[0].regularisationLinks,undefined);});
test('VA assessment is exposed once as canonical unapproved authority',()=>{const result=base({variationAssessments:[{id:'assessment-1',variationAccountItemId:'va-1',variationReference:'VA-0001',description:'Drainage design changes',currentAssessment:8000,previousCertified:0,cumulativeCertified:8000,basis:'QS assessment'}]});assert.equal(result.variationAssessmentGross,8000);assert.equal(result.unapprovedCertifiedGross,8000);assert.equal(result.paymentDiscoveredGross,0);assert.equal(result.evidence.variationAssessments.length,1);assert.equal(result.evidence.variationAssessments[0].variationReference,'VA-0001');});
test('VA authority classification changes support, not assessed gross',()=>{const variationAuthorityClassifications=new Map([['assessment-1',{calculationVersion:'va_certificate_authority_v1',priorAuthority:4000,unapprovedAmount:0,supportingSources:[{allocationId:'ce-1',appliedAmount:4000}]}]]);const result=base({variationAssessments:[{id:'assessment-1',variationAccountItemId:'va-1',currentAssessment:4000,previousCertified:0,cumulativeCertified:4000}],variationAuthorityClassifications});assert.equal(result.variationAssessmentGross,4000);assert.equal(result.unapprovedCertifiedGross,0);assert.equal(result.evidence.variationAssessments[0].priorAuthority,4000);assert.equal(result.evidence.variationAssessments[0].authorityClassification.supportingSources[0].appliedAmount,4000);});
test('unsupported VA credit remains a signed frozen fact',()=>{const variationAuthorityClassifications=new Map([['assessment-1',{calculationVersion:'va_certificate_authority_v1',priorAuthority:-500,unapprovedAmount:-500}]]);const result=base({variationAssessments:[{id:'assessment-1',variationAccountItemId:'va-1',currentAssessment:-1000,previousCertified:-500,cumulativeCertified:-1500}],variationAuthorityClassifications});assert.equal(result.variationAssessmentGross,-1000);assert.equal(result.unapprovedCertifiedGross,0);assert.equal(result.signedUnapprovedCredits,-500);});

// PO-001 Slice 2 (PO decision): governed ordered-work progress corrections restore the
// ordered authority they previously consumed; all other historic credits stay conservative.
// Hand-calculated: PO 100,000; C1 +25% 25,000; C2 -1% -1,000 (reasoned); C3 +6% 6,000.
const roads = (n, pct, value, previousValue, extra = {}) => ({ certificateNumber: n, status: 'locked', matrixGross: value,
  valuationSnapshot: { totals: { matrixGrossThisCertificate: value }, cells: [{ plotId: 'roads', stageKey: 'Roads', thisCertificatePct: pct, thisCertificateValue: value, previousValue, ...extra }] } });
const reasoned = { correctionReason: 'Overstated on certificate 1' };
const history = () => [roads(1, 25, 25000, 0), roads(2, -1, -1000, 25000, reasoned), roads(3, 6, 6000, 24000)];
const ordered = (overrides) => buildPaymentCertificateSourceAuthority({ certificateId: 'c4', approvedPos: [po('S0201', 100000)], ...overrides });

test('governed progress correction restores exactly its consumed ordered authority (completion to 100%)', () => {
  const result = ordered({ matrixGross: 70000, priorLockedCertificates: history() });
  assert.equal(result.priorOrderedWorkCertifiedPositive, 30000);
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 1000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 70000);
  assert.equal(result.orderedWorkExcessGross, 0);
  assert.equal(result.unapprovedCertifiedGross, 0);
  assert.deepEqual(result.exceptions, []);
});

test('a credit without governed correction evidence keeps the conservative treatment', () => {
  for (const [label, c2] of [
    ['no reason', roads(2, -1, -1000, 25000)],
    ['not locked (draft or submitted)', { ...roads(2, -1, -1000, 25000, reasoned), status: 'submitted' }],
    ['no stable identity', roads(2, -1, -1000, 25000, { ...reasoned, plotId: '', stageKey: '' })],
    ['frozen cells do not reconcile to frozen matrix gross', { ...roads(2, -1, -1000, 25000, reasoned), matrixGross: -1500, valuationSnapshot: { totals: { matrixGrossThisCertificate: -1500 }, cells: roads(2, -1, -1000, 25000, reasoned).valuationSnapshot.cells } }],
  ]) {
    const result = ordered({ matrixGross: 70000, priorLockedCertificates: [roads(1, 25, 25000, 0), c2, roads(3, 6, 6000, 24000)] });
    assert.equal(result.priorOrderedProgressCorrectionsRestored, 0, label);
    assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 69000, label);
    assert.equal(result.orderedWorkExcessGross, 1000, label);
  }
});

test('replay of the same Locked certificate cannot restore authority twice', () => {
  const result = ordered({ matrixGross: 70000, priorLockedCertificates: [...history(), roads(2, -1, -1000, 25000, reasoned)] });
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 1000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 70000);
});

test('restoration is bounded by the corrected cell own previously certified value', () => {
  // A cell previously certified at 1,000 cannot restore 5,000.
  const result = ordered({ matrixGross: 0, priorLockedCertificates: [roads(1, 1, 1000, 0), roads(2, -5, -5000, 1000, reasoned)] });
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 1000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 100000);
});

test('a correction and positive progress in one certificate are not double counted', () => {
  // C2: plot A -3,000 (reasoned) and plot B +10,000 -> matrix gross 7,000 consumed, as before.
  const c2 = { certificateNumber: 2, status: 'locked', matrixGross: 7000, valuationSnapshot: { totals: { matrixGrossThisCertificate: 7000 }, cells: [
    { plotId: 'a', stageKey: 'Base', thisCertificatePct: -5, thisCertificateValue: -3000, previousValue: 30000, ...reasoned },
    { plotId: 'b', stageKey: 'Base', thisCertificatePct: 25, thisCertificateValue: 10000, previousValue: 0 }] } };
  // C1 consumes 30,000 on plot A itself, so the 3,000 correction is corroborated. (Re-anchored on A
  // 2 Dec 2026: against an unrelated cell the credit is unsupported and no longer nets against B.)
  const c1 = { certificateNumber: 1, status: 'locked', matrixGross: 30000, valuationSnapshot: { totals: { matrixGrossThisCertificate: 30000 }, cells: [
    { plotId: 'a', stageKey: 'Base', thisCertificatePct: 50, thisCertificateValue: 30000, previousValue: 0 }] } };
  const result = ordered({ matrixGross: 0, priorLockedCertificates: [c1, c2] });
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 3000);
  assert.equal(result.priorOrderedWorkCertifiedPositive, 37000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 63000);
});

test('recoveries, payment-discovered and variation credits never restore ordered authority', () => {
  const result = ordered({ matrixGross: 70000, priorLockedCertificates: [roads(1, 25, 25000, 0), roads(2, 6, 6000, 25000)],
    commercialLines: [{ lineType: 'recoveryDeduction', amountThisCertificate: -3000 }],
    paymentDiscoveredItems: [{ id: 'pd', signedAmount: -2000 }] });
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 0);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 69000);
  assert.equal(result.orderedWorkExcessGross, 1000);
});

test('the current certificate governed correction is an ordered-work correction, not an unapproved credit', () => {
  const cells = [{ plotId: 'roads', stageKey: 'Roads', thisCertificatePct: -1, thisCertificateValue: -1000, previousValue: 25000, ...reasoned }];
  const governed = ordered({ matrixGross: -1000, matrixCells: cells, priorLockedCertificates: [roads(1, 25, 25000, 0)] });
  assert.equal(governed.orderedProgressCorrectionGross, -1000);
  assert.equal(governed.signedUnapprovedCredits, 0);
  const ungoverned = ordered({ matrixGross: -1000, priorLockedCertificates: [roads(1, 25, 25000, 0)] });
  assert.equal(ungoverned.signedUnapprovedCredits, -1000);
});
