'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createApp}=require('../server');
async function fixture(t, dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'jb-rpe-test-'))){t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));const app=createApp({apiToken:'admin-test',enrollmentToken:'enroll-test',dataDir});await new Promise(r=>app.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>app.close(r)));const base='http://127.0.0.1:'+app.address().port;return async(route,token,method='GET',data)=>{const r=await fetch(base+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,body:await r.json()}}}
test('health and status',async t=>{const call=await fixture(t);assert.equal((await call('/healthz')).body.ok,true);assert.equal((await call('/api/status')).body.status,'operational')});
test('enrollment, heartbeat, inventory and revocation',async t=>{const call=await fixture(t);assert.equal((await call('/api/agents/enroll','wrong','POST',{name:'host',platform:'linux'})).status,401);const e=await call('/api/agents/enroll','enroll-test','POST',{name:'lab-host',platform:'linux'});assert.equal(e.status,201);assert.ok(e.body.agentToken);const h=await call('/api/agents/heartbeat',e.body.agentToken,'POST',{agentId:e.body.agentId,metrics:{hostname:'lab-host',totalMemoryBytes:1024}});assert.equal(h.status,200);const list=await call('/api/agents','admin-test');assert.equal(list.body.agents[0].status,'online');assert.equal((await call('/api/agents/'+e.body.agentId,'admin-test','DELETE')).status,200);assert.equal((await call('/api/agents/heartbeat',e.body.agentToken,'POST',{agentId:e.body.agentId,metrics:{}})).status,401)});
test('event ingestion requires authentication and validates severity',async t=>{const call=await fixture(t);assert.equal((await call('/api/events','bad','POST',{type:'test'})).status,401);assert.equal((await call('/api/events','admin-test','POST',{type:'test',severity:'unknown'})).status,400);assert.equal((await call('/api/events','admin-test','POST',{type:'test',severity:'info'})).status,201)});

test('agents and events survive a server restart',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jb-rpe-restart-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const first=await fixture(t,dir);
 const enrolled=await first('/api/agents/enroll','enroll-test','POST',{name:'persistent-host',platform:'linux'});
 assert.equal(enrolled.status,201);
 await first('/api/agents/heartbeat',enrolled.body.agentToken,'POST',{agentId:enrolled.body.agentId,metrics:{hostname:'persistent-host'}});
 await first('/api/events','admin-test','POST',{type:'test',severity:'low',message:'survives restart'});
 // Close the first listener before starting a fresh app against the same directory.
 const app2=createApp({apiToken:'admin-test',enrollmentToken:'enroll-test',dataDir:dir});
 await new Promise(resolve=>app2.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>app2.close(resolve)));
 const base='http://127.0.0.1:'+app2.address().port;
 const get=async(route,token)=>{const r=await fetch(base+route,{headers:{authorization:'Bearer '+token}});return {status:r.status,body:await r.json()}};
 const agents=await get('/api/agents','admin-test');
 assert.equal(agents.status,200);
 assert.equal(agents.body.agents.length,1);
 assert.equal(agents.body.agents[0].name,'persistent-host');
 const events=await get('/api/events','admin-test');
 assert.equal(events.body.events.length,1);
 assert.equal(events.body.events[0].message,'survives restart');
 const heartbeat=await fetch(base+'/api/agents/heartbeat',{method:'POST',headers:{authorization:'Bearer '+enrolled.body.agentToken,'content-type':'application/json'},body:JSON.stringify({agentId:enrolled.body.agentId,metrics:{hostname:'persistent-host'}})});
 assert.equal(heartbeat.status,200);
});
