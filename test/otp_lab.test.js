'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createApp}=require('../server');
async function fixture(t,opts={}) {
  const app=createApp({apiToken:'otp-admin-test-token-0123456789abcdef',enrollmentToken:'enroll-test',vaultKey:'otp-lab-test-vault-key-32-bytes-minimum',...opts});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>app.close(resolve)));
  const base='http://127.0.0.1:'+app.address().port;
  const call=async(route,token='otp-admin-test-token-0123456789abcdef',method='GET',data)=>{
    const response=await fetch(base+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(data!==undefined?{body:JSON.stringify(data)}:{})});
    return {status:response.status,body:await response.json()};
  };
  return {app,base,call};
}
test('OTP lab requires admin authentication and creates only synthetic sessions',async t=>{
  const {call}=await fixture(t);
  assert.equal((await call('/api/otp-lab/sessions',null,'POST',{label:'owned-app-test'})).status,401);
  const created=await call('/api/otp-lab/sessions',undefined,'POST',{label:'owned-app-test'});
  assert.equal(created.status,201);
  assert.equal(created.body.session.delivery,'simulated-local-gateway');
  assert.equal(created.body.session.status,'pending');
  assert.equal(Object.hasOwn(created.body.session,'code'),false);
});
test('synthetic message is encrypted at rest and reveal is explicit',async t=>{
  let saved;
  const store={save:async state=>{saved=JSON.parse(JSON.stringify(state))}};
  const {call}=await fixture(t,{store});
  const created=await call('/api/otp-lab/sessions',undefined,'POST',{label:'owned-app-inbox'});
  const id=created.body.session.id;
  assert.equal(saved.otpLab.sessions[0].code,undefined);
  assert.equal(saved.otpLab.sessions[0].inboxEnvelope.algorithm,'aes-256-gcm');
  assert.equal(JSON.stringify(saved.otpLab).includes('Verification code: '),false);
  const inbox=await call('/api/otp-lab/sessions/'+id+'/inbox');
  assert.equal(inbox.status,200);
  assert.match(inbox.body.message,/JB RPE LAB TEST ONLY/);
  assert.match(inbox.body.code,/^\d{6}$/);
  assert.equal(inbox.body.mode,'synthetic-only');
});
test('OTP verification succeeds once and rejects replay',async t=>{
  const {call}=await fixture(t);
  const created=await call('/api/otp-lab/sessions',undefined,'POST',{label:'owned-app-replay'});
  const id=created.body.session.id;
  const inbox=await call('/api/otp-lab/sessions/'+id+'/inbox');
  const verified=await call('/api/otp-lab/sessions/'+id+'/verify',undefined,'POST',{code:inbox.body.code});
  assert.equal(verified.status,200);
  assert.equal(verified.body.verified,true);
  const replay=await call('/api/otp-lab/sessions/'+id+'/verify',undefined,'POST',{code:inbox.body.code});
  assert.equal(replay.status,409);
  assert.equal(replay.body.replayRejected,true);
});
test('OTP attempt limit locks the session',async t=>{
  const {call}=await fixture(t);
  const created=await call('/api/otp-lab/sessions',undefined,'POST',{label:'owned-app-bruteforce',maxAttempts:2});
  const id=created.body.session.id;
  const inbox=await call('/api/otp-lab/sessions/'+id+'/inbox');
  const wrongCode=inbox.body.code==='000000'?'000001':'000000';
  assert.equal((await call('/api/otp-lab/sessions/'+id+'/verify',undefined,'POST',{code:wrongCode})).status,401);
  const locked=await call('/api/otp-lab/sessions/'+id+'/verify',undefined,'POST',{code:wrongCode});
  assert.equal(locked.status,429);
  assert.equal(locked.body.sessionStatus,'locked');
});
test('OTP lab validates TTL and applies a per-label session rate limit',async t=>{
  const {call}=await fixture(t);
  assert.equal((await call('/api/otp-lab/sessions',undefined,'POST',{label:'bad-ttl',ttlSeconds:5})).status,400);
  for(let i=0;i<5;i++) assert.equal((await call('/api/otp-lab/sessions',undefined,'POST',{label:'same-lab-target'})).status,201);
  const limited=await call('/api/otp-lab/sessions',undefined,'POST',{label:'same-lab-target'});
  assert.equal(limited.status,400);
  assert.match(limited.body.error,/rate limit/i);
});
test('OTP audit chain verifies and listing never returns code material',async t=>{
  const {call}=await fixture(t);
  await call('/api/otp-lab/sessions',undefined,'POST',{label:'audit-target'});
  const list=await call('/api/otp-lab/sessions');
  assert.equal(list.body.sessions.length,1);
  assert.equal(JSON.stringify(list.body).includes('codeHash'),false);
  assert.equal(JSON.stringify(list.body).includes('inboxEnvelope'),false);
  const audit=await call('/api/otp-lab/audit/verify');
  assert.equal(audit.body.valid,true);
  assert.ok(audit.body.entriesChecked>=1);
});
test('Telegram webhook authenticates the configured operator and ignores other chats',async t=>{
  const {base}=await fixture(t,{telegramBotToken:'not-used-for-unapproved-chat',telegramWebhookSecret:'test-webhook-secret',telegramChatId:'12345'});
  const missing=await fetch(base+'/api/telegram/webhook',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:{chat:{id:12345},text:'/otp status'}})});
  assert.equal(missing.status,401);
  const other=await fetch(base+'/api/telegram/webhook',{method:'POST',headers:{'content-type':'application/json','x-telegram-bot-api-secret-token':'test-webhook-secret'},body:JSON.stringify({message:{chat:{id:999},text:'/otp status'}})});
  assert.equal(other.status,200);
  assert.equal((await other.json()).ignored,true);
});

test('expired OTP is rejected and marked expired',async t=>{
  const state={sessions:[],audit:[],auditAnchor:'0'.repeat(64),rate:[]};
  const {call}=await fixture(t,{initialState:{otpLab:state}});
  const created=await call('/api/otp-lab/sessions',undefined,'POST',{label:'expiry-test'});
  state.sessions[0].expiresAt=new Date(Date.now()-1000).toISOString();
  const result=await call('/api/otp-lab/sessions/'+created.body.session.id+'/verify',undefined,'POST',{code:'123456'});
  assert.equal(result.status,410);
  assert.equal(result.body.sessionStatus,'expired');
});

test('Telegram commands create and reveal only synthetic OTPs with update deduplication',async t=>{
  const labState={sessions:[],audit:[],auditAnchor:'0'.repeat(64),rate:[]};
  const {base}=await fixture(t,{initialState:{otpLab:labState},telegramBotToken:'fake-token',telegramWebhookSecret:'test-webhook-secret',telegramChatId:'12345'});
  const originalFetch=global.fetch;
  const sent=[];
  global.fetch=async(url,options)=>{
    if(String(url).startsWith('https://api.telegram.org/')) {
      sent.push(JSON.parse(options.body));
      return {ok:true,json:async()=>({ok:true})};
    }
    return originalFetch(url,options);
  };
  t.after(()=>{global.fetch=originalFetch});
  const sendUpdate=async(update)=>fetch(base+'/api/telegram/webhook',{method:'POST',headers:{'content-type':'application/json','x-telegram-bot-api-secret-token':'test-webhook-secret'},body:JSON.stringify(update)});
  const created=await sendUpdate({update_id:100,message:{chat:{id:12345},text:'/otp new telegram-lab'}});
  assert.equal(created.status,200);
  assert.equal(labState.sessions.length,1);
  const sessionId=labState.sessions[0].id;
  const repeated=await sendUpdate({update_id:100,message:{chat:{id:12345},text:'/otp new telegram-lab'}});
  assert.equal(repeated.status,200);
  assert.equal((await repeated.json()).duplicate,true);
  assert.equal(sent.length,2);
  assert.equal(labState.sessions.length,1);
  const inboxResponse=await sendUpdate({update_id:101,message:{chat:{id:12345},text:'/otp inbox '+sessionId}});
  assert.equal(inboxResponse.status,200);
  const code=(sent[2].text.match(/code: (\\d{6})/)||[])[1];
  assert.ok(code);
  const verifyResponse=await sendUpdate({update_id:102,message:{chat:{id:12345},text:'/otp verify '+sessionId+' '+code}});
  assert.equal(verifyResponse.status,200);
  assert.match(sent[3].text,/verified/);
  assert.equal(labState.sessions[0].status,'verified');
});
test('OTP lab fails closed without the vault encryption key',async t=>{
  const {call}=await fixture(t,{vaultKey:''});
  const result=await call('/api/otp-lab/sessions',undefined,'POST',{label:'no-key'});
  assert.equal(result.status,503);
});
