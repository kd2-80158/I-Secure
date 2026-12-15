import test from 'node:test';
import assert from 'node:assert/strict';
import {execute,prepare,passiveReview,summarizeRuns} from './testlab.mjs';
import {checkOpenApi,parseOpenApi} from './openapi.mjs';
const entry={name:'Get order',method:'GET',url:'https://example.invalid/orders/42',headers:[],rules:{status:200,response:{'$.id':{type:'integer',required:true}}}};
test('a collection example executes once and checks its observed response',async()=>{
 let calls=0,clock=0;
 const r=await execute(entry,{budget:1500,clock:()=>clock,request:async(url,opts)=>{
  calls++;assert.equal(url,entry.url);assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
  assert.equal(opts.method,'GET');clock=73;
  return new Response('{"id":42}',{status:200,headers:{'Content-Type':'application/json','X-Content-Type-Options':'nosniff'}});
 }});
 assert.equal(calls,1);assert.equal(r.duration,73);assert.equal(r.checks.filter(x=>x.result==='Fail').length,0);
 assert.equal(summarizeRuns([r]).p95,73);assert.equal(passiveReview(r).find(x=>x.name==='Content sniffing').state,'Present');
});
test('contract failures are visible; unresolved and credential requests cannot run',async()=>{
 const bad={...entry,rules:{status:201,response:{'$.required':{type:'string'}}}};
 const r=await execute(bad,{request:async()=>new Response('{"id":42}',{status:200})});
 assert.ok(r.checks.some(x=>x.result==='Fail'&&x.path==='HTTP status'));
 assert.ok(r.checks.some(x=>x.result==='Fail'&&x.path==='$.required'));
 assert.throws(()=>prepare({...entry,url:'https://example.invalid/{{id}}'}));
 assert.throws(()=>prepare({...entry,headers:[{key:'Authorization',value:'Bearer secret'}]}));
});
test('OpenAPI review identifies mismatched paths and required query parameters',()=>{
 const spec=parseOpenApi({openapi:'3.1.0',paths:{'/orders/{id}':{get:{operationId:'getOrder',parameters:[{in:'query',name:'locale',required:true}],responses:{200:{description:'OK'}}}}}});
 const result=checkOpenApi(spec,[{...entry,response:{code:201}},{...entry,url:'https://example.invalid/unknown'}]);
 assert.equal(result.mapped,1);assert.ok(result.issues.some(x=>/locale/.test(x.detail)));
 assert.ok(result.issues.some(x=>/HTTP 201/.test(x.detail)));assert.ok(result.issues.some(x=>/absent/.test(x.detail)));
});
