'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('../server');

async function fixture(t){
  let saved=null;
  const store={save:async state=>{saved=JSON.parse(JSON.stringify(state))}};
  const app=createApp({apiToken:'admin-test',enrollmentToken:'enroll-test',vaultToken:'vault-test',vaultKey:'0123456789abcdef0123456789abcdef',store});
  await new Promise(r=>app.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>app.close(r)));
  const base='http://127.0.0.1:'+app.address().port;
  const call=async(route,token,method='GET',data)=>{const r=await fetch(base+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(data!==undefined?{body:JSON.stringify(data)}:{})});return {status:r.status,body:await r.json()}};
  return {call,getSaved:()=>saved};
}

test('vault rejects missing and incorrect vault credentials',async t=>{
  const {call}=await fixture(t);
  assert.equal((await call('/api/vault/records')).status,401);
  assert.equal((await call('/api/vault/records','admin-test')).status,401);
  assert.equal((await call('/api/vault/records','vault-test')).status,200);
});

test('vault encrypts before persistence, lists metadata, reveals only on request, and audits access',async t=>{
  const {call,getSaved}=await fixture(t);
  const secret='LAB_ONLY_PASSWORD_very_private_932';
  const created=await call('/api/vault/records','vault-test','POST',{type:'credential',title:'QA lab account',tags:['staging','login'],content:{username:'qa-user',password:secret}});
  assert.equal(created.status,201);
  assert.equal(created.body.encrypted,true);
  assert.ok(getSaved().vaultRecords[0].envelope);
  assert.equal(JSON.stringify(getSaved()).includes(secret),false);
  const listed=await call('/api/vault/records?q=staging','vault-test');
  assert.equal(listed.body.total,1);
  assert.equal(JSON.stringify(listed.body).includes(secret),false);
  assert.equal(JSON.stringify(listed.body).includes('envelope'),false);
  const revealed=await call('/api/vault/records/'+created.body.id,'vault-test');
  assert.equal(revealed.status,200);
  assert.equal(revealed.body.content.password,secret);
  assert.equal(getSaved().vaultAudit[0].action,'record_revealed');
  assert.equal(getSaved().vaultAudit[1].action,'record_created');
});

test('vault rejects tampered ciphertext and records deletion in audit',async t=>{
  const {call,getSaved}=await fixture(t);
  const created=await call('/api/vault/records','vault-test','POST',{type:'evidence',title:'Lab evidence',content:'harmless test evidence'});
  getSaved().vaultRecords[0].envelope.data=Buffer.from('tampered').toString('base64');
  const reveal=await call('/api/vault/records/'+created.body.id,'vault-test');
  assert.equal(reveal.status,500);
  const deleted=await call('/api/vault/records/'+created.body.id,'vault-test','DELETE');
  assert.equal(deleted.status,200);
  assert.equal(getSaved().vaultRecords.length,0);
  assert.equal(getSaved().vaultAudit[0].action,'record_deleted');
});

test('vault rejects unsupported record types and missing content',async t=>{
  const {call}=await fixture(t);
  assert.equal((await call('/api/vault/records','vault-test','POST',{type:'password-dump',title:'bad',content:'x'})).status,400);
  assert.equal((await call('/api/vault/records','vault-test','POST',{type:'finding',title:'missing body'})).status,400);
});
