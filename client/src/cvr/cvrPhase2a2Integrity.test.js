import {describe,it,expect} from 'vitest';
import {createRequire} from 'node:module';
import {enrichCvrForecastRow,applyCostCentreSaveToCvrRow} from './cvrForecastEngine';
const require=createRequire(import.meta.url);
const server=require('../../../server/services/cvrCloseFormulas');
function source({budget=0,commitment=0,ordered=0,certified=0,formal=0,actual=0,accrual=0,adjustment=0,forecast=8000}={}){
 const va={variationAccountItemId:'va',effectiveVaExposure:forecast,authorityAlreadyInCurrentContract:formal,cumulativeLockedCertification:certified};
 const exposure=forecast-formal;
 return {originalBudget:budget,currentBudget:budget,committed:commitment+formal,certified:ordered+certified,actualCost:actual,manualAccrual:accrual,commercialAdjustment:adjustment,commercialReason:adjustment?'QS reconciliation':'',changeExposure:exposure,changeExposureEvidence:[{va,resultingExposure:exposure}],displayMetadata:{commercialEvidence:{exposure:{total:exposure,supportingTotal:exposure,reconciliation:'reconciled',items:[{type:'variationAccount',includedAmount:exposure}]}}}};
}
describe('Phase 2A.2 client/server commercial parity',()=>{
 it('independently specified A-F remain stable through certification/formalisation',()=>{
  for(const certified of [0,2000,5000,8000])for(const formal of [0,4000,8000])for(const [input,expected] of [[{certified,formal},8000],[{budget:100000,commitment:100000,ordered:100000,certified,formal},108000],[{budget:100000,commitment:100000,ordered:50000,certified,formal},108000],[{budget:100000,commitment:90000,certified,formal,adjustment:-10000},98000],[{budget:100000,commitment:90000,certified,formal,adjustment:-8000},100000]]){
   const row=source(input),a=enrichCvrForecastRow(row),b=server.enrichCvrForecastRow(row);expect(a.finalForecast).toBe(expected);expect(b.finalForecast).toBe(expected);expect(a.uncommittedForecast).toBe(Math.max(input.budget-a.recognisedObligation,0)||0);expect(a.changeExposure).toBe(b.changeExposure);
  }
 });
 it('uncertain accounting remains evidence plus QS judgement, not an invented match',()=>{
  for(const [input,expected] of [[{actual:2000},10000],[{actual:2000,adjustment:-2000},8000],[{actual:1000},9000],[{actual:1000,adjustment:-1000},8000],[{actual:10000,adjustment:-50000},10000],[{actual:1000,accrual:1000,adjustment:-2000},8000]]){
   const row=source({certified:2000,...input}),a=enrichCvrForecastRow(row),b=server.enrichCvrForecastRow(row);expect(a.finalForecast).toBe(expected);expect(b.finalForecast).toBe(expected);expect(a.actualCost).toBe(input.actual);expect(a.manualAccrual).toBe(input.accrual||0);expect(a.displayMetadata.forecastOverlap.accountingOverlapUncertain).toBe(true);
  }
 });
 it('does not warn merely because accounting exists beneath an unaffected obligation',()=>{
  const row=source({budget:100000,commitment:100000,ordered:50000,certified:2000,actual:1000,accrual:1000});
  for(const enrich of [enrichCvrForecastRow,server.enrichCvrForecastRow]){const value=enrich(row);expect(value.finalForecast).toBe(108000);expect(value.displayMetadata.forecastOverlap.accountingOverlapUncertain).toBe(false);expect(value.displayMetadata.forecastOverlap.reason).toBe(null);expect(value.actualCost).toBe(1000);expect(value.manualAccrual).toBe(1000);}
 });
 it('re-enrichment after a save is idempotent and preserves evidence reconciliation',()=>{
  const a=enrichCvrForecastRow(source({certified:2000})),b=applyCostCentreSaveToCvrRow(a,{commercialAdjustment:0});expect(b.finalForecast).toBe(8000);expect(b.changeExposure).toBe(6000);expect(b.displayMetadata.commercialEvidence.exposure.supportingTotal).toBe(6000);expect(b.displayMetadata.commercialEvidence.exposure.items.filter(i=>i.type==='variation_forecast_overlap')).toHaveLength(1);
 });
 it('signed credits retain existing QS authority and formal commitment',()=>{
  const row=source({budget:100000,commitment:100000,ordered:100000,certified:-2000,formal:-4000,forecast:-8000,adjustment:-4000});expect(enrichCvrForecastRow(row).finalForecast).toBe(92000);expect(server.enrichCvrForecastRow(row).finalForecast).toBe(92000);
 });
});
