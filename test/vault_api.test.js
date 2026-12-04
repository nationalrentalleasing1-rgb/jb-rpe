'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('../server');

async function fixture(t,initialState={}){
  let saved=null;
  const store={save:async state=>{saved=JSON.parse(JSON.stringify(state))}};
  const app=createApp({apiToken:'admin-test',enrollmentToken:'enroll-test',vaultToken:'vault-test',vaultKey:'0123456789abcdef0123456789abcdef',store,initialState});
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
  const integrity=await call('/api/vault/audit/verify','vault-test');
  assert.equal(integrity.body.valid,true);
  assert.equal(integrity.body.entriesChecked,2);
});

test('vault records deletion in audit',async t=>{
  const {call,getSaved}=await fixture(t);
  const created=await call('/api/vault/records','vault-test','POST',{type:'evidence',title:'Lab evidence',content:'harmless test evidence'});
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

test('vault backup exports ciphertext and restores only into an empty vault after validation',async t=>{
  const source=await fixture(t);
  const marker='synthetic-lab-value-556677';
  await source.call('/api/vault/records','vault-test','POST',{type:'credential',title:'Backup lab credential',content:{value:marker}});
  const backup=await source.call('/api/vault/backup','vault-test');
  assert.equal(backup.body.format,'jb-rpe-vault-backup');
  assert.equal(JSON.stringify(backup.body).includes(marker),false);
  assert.ok(backup.body.records[0].envelope);
  const target=await fixture(t);
  const restored=await target.call('/api/vault/restore','vault-test','POST',{...backup.body,confirmRestore:true});
  assert.equal(restored.status,200);
  const records=await target.call('/api/vault/records','vault-test');
  assert.equal(records.body.total,1);
  const revealed=await target.call('/api/vault/records/'+records.body.records[0].id,'vault-test');
  assert.equal(revealed.body.content.value,marker);
  assert.equal((await target.call('/api/vault/audit/verify','vault-test')).body.valid,true);
  const overwrite=await target.call('/api/vault/restore','vault-test','POST',{...backup.body,confirmRestore:true});
  assert.equal(overwrite.status,409);
  const tamperedTarget=await fixture(t);
  const tampered=JSON.parse(JSON.stringify(backup.body));
  tampered.records[0].envelope.data=Buffer.from('broken-ciphertext').toString('base64');
  const rejected=await tamperedTarget.call('/api/vault/restore','vault-test','POST',{...tampered,confirmRestore:true});
  assert.equal(rejected.status,400);
});
