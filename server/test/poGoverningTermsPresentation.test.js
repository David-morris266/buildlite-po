const test=require('node:test');const assert=require('node:assert/strict');const {mapPOToContext}=require('../services/pdf');
test('PO printed terms follow frozen bound revision rather than legacy editable version text',()=>{
 const po={poNumber:'S0018',type:'S',items:[],clauses:{termsEnabled:true,termsVersion:'WRONG'},governingTerms:{state:'bound',version:{id:'rev3',familyName:'Valhalla Standard',versionLabel:'Rev 3',revisionNumber:3,sourceDocument:{reference:'VH-SC-UAT-003'}}}};
 const before=JSON.stringify(po),result=mapPOToContext(po);assert.match(result.clauses.join(' '),/Valhalla Standard.*Rev 3.*Revision 3.*VH-SC-UAT-003/);assert.doesNotMatch(result.clauses.join(' '),/WRONG/);assert.equal(JSON.stringify(po),before);
 assert.equal(result.po.subtotal,0);
});
test('unbound legacy printed reference and prospectively confirmed historical terms are preserved',()=>{
 const po={items:[],clauses:{termsEnabled:true,termsVersion:'Legacy 1'}};const legacy=mapPOToContext(po).clauses;assert.match(legacy.join(' '),/Legacy 1/);
 assert.deepEqual(mapPOToContext({...po,governingTerms:{state:'bound',legacyProspective:true,version:{familyName:'Later prospective terms'}}}).clauses,legacy);
});

test('bound PO terms render through the existing PDF generator without changing financial values',async()=>{
 const previous=process.env.PUPPETEER_EXECUTABLE_PATH;const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';if(process.platform==='win32'&&require('fs').existsSync(chrome))process.env.PUPPETEER_EXECUTABLE_PATH=chrome;
 try{const context=mapPOToContext({poNumber:'S0018',type:'S',status:'Approved',items:[{description:'Garage scaffolding',quantity:20,rate:1750,amount:35000}],governingTerms:{state:'bound',version:{familyName:'Valhalla Standard',revisionNumber:3,sourceDocument:{reference:'VH-SC-UAT-003'}}}});assert.equal(context.po.subtotal,35000);assert.equal(context.po.vat,7000);assert.equal(context.po.total,42000);const pdf=await require('../services/pdf').renderPOToPDF(context);assert.equal(Buffer.from(pdf).subarray(0,4).toString(),'%PDF');assert.ok(pdf.length>5000);}finally{if(previous==null)delete process.env.PUPPETEER_EXECUTABLE_PATH;else process.env.PUPPETEER_EXECUTABLE_PATH=previous;}
});

for (const type of ['S','P']) test('actual PDF renderer preserves '+type+' order wording with an existing bound terms record',async()=>{
 const fs=require('fs');
 const previous=process.env.PUPPETEER_EXECUTABLE_PATH;
 const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
 if(process.platform==='win32'&&fs.existsSync(chrome))process.env.PUPPETEER_EXECUTABLE_PATH=chrome;
 const po={type,status:'Approved',poNumber:type+'0018',items:[{description:'Supply',quantity:2,rate:100,amount:200}],clauses:{termsEnabled:true,termsVersion:'Existing wording'},governingTerms:{state:'bound',version:{familyName:'Frozen subcontract terms',sourceDocument:{reference:'BOUND-SC-003'}}}};
 const before=JSON.stringify(po),context=mapPOToContext(po),legacy=mapPOToContext({...po,governingTerms:undefined});
 const renderedHtml=require('../hbs-helpers').compile(fs.readFileSync(require('path').join(__dirname,'../templates/po.hbs'),'utf8'))({...context,draft:false});
 try{
  const pdf=await require('../services/pdf').renderPOToPDF(context);
  assert.equal(pdf.subarray(0,4).toString(),'%PDF');assert.ok(pdf.length>5000);
  if(type==='S'){assert.match(renderedHtml,/BOUND-SC-003/);assert.doesNotMatch(renderedHtml,/Existing wording/);}
  else{assert.doesNotMatch(renderedHtml,/BOUND-SC-003|Frozen subcontract terms/);assert.match(renderedHtml,/Existing wording/);assert.deepEqual(context.clauses,legacy.clauses);}
  assert.equal(context.po.subtotal,200);assert.equal(context.po.total,240);assert.equal(JSON.stringify(po),before);
 }finally{if(previous==null)delete process.env.PUPPETEER_EXECUTABLE_PATH;else process.env.PUPPETEER_EXECUTABLE_PATH=previous;}
});
