'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createApp}=require('../server');

async function start(t,opts){
  const app=createApp(opts);
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>app.close(resolve)));
  const base='http://127.0.0.1:'+app.address().port;
  return async(route,token,method='GET',data)=>{
    const response=await fetch(base+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});
    return {status:response.status,body:await response.json()};
  };
}

test('enrolled devices, heartbeat and events survive a server restart',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jb-rpe-state-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const stateFile=path.join(dir,'state.json');
  const first=await start(t,{apiToken:'admin-test',enrollmentToken:'enroll-test',stateFile});
  const enrolled=await first('/api/agents/enroll','enroll-test','POST',{name:'owned-lab-host',platform:'linux'});
  assert.equal(enrolled.status,201);
  const agentToken=enrolled.body.agentToken;
  assert.equal((await first('/api/agents/heartbeat',agentToken,'POST',{agentId:enrolled.body.agentId,metrics:{hostname:'owned-lab-host'}})).status,200);
  assert.equal((await first('/api/events',agentToken,'POST',{type:'system_health',severity:'low',message:'test event'})).status,201);

  const second=await start(t,{apiToken:'admin-test',enrollmentToken:'enroll-test',stateFile});
  const inventory=await second('/api/agents','admin-test');
  assert.equal(inventory.status,200);
  assert.equal(inventory.body.agents.length,1);
  assert.equal(inventory.body.agents[0].name,'owned-lab-host');
  assert.equal(inventory.body.agents[0].status,'online');
  assert.equal('hash' in inventory.body.agents[0],false);
  const events=await second('/api/events','admin-test');
  assert.equal(events.body.events.length,1);
  assert.equal(events.body.events[0].message,'test event');

  assert.equal((await second('/api/agents/'+enrolled.body.agentId,'admin-test','DELETE')).status,200);
  const third=await start(t,{apiToken:'admin-test',enrollmentToken:'enroll-test',stateFile});
  assert.equal((await third('/api/agents','admin-test')).body.agents.length,0);
});

test('corrupt durable state blocks startup rather than resetting records',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jb-rpe-corrupt-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'state.json');
  fs.writeFileSync(file,'{broken');
  assert.throws(()=>createApp({stateFile:file}),/refusing to reset it/);
});
