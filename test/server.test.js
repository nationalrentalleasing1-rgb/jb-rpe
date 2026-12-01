'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createApp}=require('../server');
async function fixture(t){const app=createApp({apiToken:'admin-test',enrollmentToken:'enroll-test'});await new Promise(r=>app.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>app.close(r)));const base='http://127.0.0.1:'+app.address().port;return async(route,token,method='GET',data)=>{const r=await fetch(base+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,body:await r.json()}}}
test('health and status',async t=>{const call=await fixture(t);assert.equal((await call('/healthz')).body.ok,true);assert.equal((await call('/api/status')).body.status,'operational')});
test('enrollment, heartbeat, inventory and revocation',async t=>{const call=await fixture(t);assert.equal((await call('/api/agents/enroll','wrong','POST',{name:'host',platform:'linux'})).status,401);const e=await call('/api/agents/enroll','enroll-test','POST',{name:'lab-host',platform:'linux'});assert.equal(e.status,201);assert.ok(e.body.agentToken);const h=await call('/api/agents/heartbeat',e.body.agentToken,'POST',{agentId:e.body.agentId,metrics:{hostname:'lab-host',totalMemoryBytes:1024}});assert.equal(h.status,200);const list=await call('/api/agents','admin-test');assert.equal(list.body.agents[0].status,'online');assert.equal((await call('/api/agents/'+e.body.agentId,'admin-test','DELETE')).status,200);assert.equal((await call('/api/agents/heartbeat',e.body.agentToken,'POST',{agentId:e.body.agentId,metrics:{}})).status,401)});
test('event ingestion requires authentication and validates severity',async t=>{const call=await fixture(t);assert.equal((await call('/api/events','bad','POST',{type:'test'})).status,401);assert.equal((await call('/api/events','admin-test','POST',{type:'test',severity:'unknown'})).status,400);assert.equal((await call('/api/events','admin-test','POST',{type:'test',severity:'info'})).status,201)});

test('account operations require admin authentication and explicit ownership confirmation',async t=>{
 const call=await fixture(t);
 assert.equal((await call('/api/accounts','bad')).status,401);
 assert.equal((await call('/api/accounts/platforms')).status,200);
 assert.equal((await call('/api/accounts','admin-test','POST',{platform:'github',displayName:'Lab account',providerAccountId:'123'})).status,400);
 const created=await call('/api/accounts','admin-test','POST',{platform:'github',displayName:'Lab account',providerAccountId:'123',ownerConfirmed:true,authMethods:['oauth2','webauthn'],mfaStatus:'enabled'});
 assert.equal(created.status,201);
 const id=created.body.account.id;
 assert.equal(created.body.account.mfaStatus,'enabled');
 assert.equal((await call('/api/accounts','admin-test')).body.accounts.length,1);
 assert.equal((await call('/api/accounts/'+id+'/verification','admin-test','POST',{state:'verified'})).status,400);
 assert.equal((await call('/api/accounts/'+id+'/verification','admin-test','POST',{state:'verified',humanAttested:true,evidenceRef:'operator-check-1'})).status,200);
 assert.equal((await call('/api/accounts/'+id+'/findings','admin-test','POST',{type:'mfa_review',severity:'medium',summary:'Recovery process needs review'})).status,201);
 assert.equal((await call('/api/accounts/'+id,'admin-test')).body.account.findings.length,1);
 assert.equal((await call('/api/accounts/'+id,'admin-test','DELETE')).body.scope,'local JB RPE record only');
});
