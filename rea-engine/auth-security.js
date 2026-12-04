'use strict';
const crypto = require('node:crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buffer) {
  let bits=0,value=0,out='';
  for(const byte of buffer){value=(value<<8)|byte;bits+=8;while(bits>=5){out+=ALPHABET[(value>>>(bits-5))&31];bits-=5;}}
  if(bits)out+=ALPHABET[(value<<(5-bits))&31];
  return out;
}
function base32Decode(input) {
  const s=String(input||'').toUpperCase().replace(/=+$/,'').replace(/\s/g,'');
  if(!s||!/^[A-Z2-7]+$/.test(s))throw new Error('Invalid Base32 TOTP secret');
  let bits=0,value=0,out=[];
  for(const ch of s){value=(value<<5)|ALPHABET.indexOf(ch);bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8;}}
  return Buffer.from(out);
}
function hotp(secret,counter,digits=6) {
  const key=Buffer.isBuffer(secret)?secret:base32Decode(secret);
  const msg=Buffer.alloc(8);msg.writeBigUInt64BE(BigInt(counter));
  const h=crypto.createHmac('sha1',key).update(msg).digest(),offset=h[h.length-1]&15;
  const binary=((h[offset]&127)<<24)|((h[offset+1]&255)<<16)|((h[offset+2]&255)<<8)|(h[offset+3]&255);
  return String(binary%10**digits).padStart(digits,'0');
}
function totp(secret,options={}) {
  const period=options.period||30,digits=options.digits||6,now=options.now??Date.now();
  return hotp(secret,Math.floor(now/1000/period),digits);
}
function verifyTotp(secret,code,options={}) {
  const period=options.period||30,window=options.window??1,digits=options.digits||6,now=options.now??Date.now();
  if(!new RegExp('^\\d{'+digits+'}$').test(String(code||'')))return {valid:false,matchedStep:null};
  const current=Math.floor(now/1000/period);
  for(let drift=-window;drift<=window;drift++){const step=current+drift;if(step>=0&&hotp(secret,step,digits)===String(code))return {valid:true,matchedStep:step};}
  return {valid:false,matchedStep:null};
}
function auditMfaPolicy(config={}) {
  const checks=[
    ['mfaRequired','MFA is required for all privileged accounts'],
    ['phishingResistantMfa','Phishing-resistant MFA (passkeys or FIDO2) is supported for privileged accounts'],
    ['totpReplayPrevention','OTP verification rejects reuse of an already accepted time-step/code'],
    ['otpAttemptLimit','OTP attempts are rate-limited and temporarily locked after repeated failures'],
    ['recoveryCodesHashed','Recovery codes are stored hashed and are single-use'],
    ['recoveryRequiresReauth','MFA recovery requires strong identity re-verification'],
    ['sessionRotationAfterMfa','Session identifiers rotate after successful MFA'],
    ['mfaChangeNotification','Users are notified when MFA methods change'],
    ['backupFactor','A separately protected backup factor is available'],
    ['auditLogging','MFA enrollment, challenge, recovery, and factor changes are audit-logged']
  ];
  const findings=checks.filter(([key])=>config[key]!==true).map(([rule,title])=>({rule,severity:['mfaRequired','totpReplayPrevention','otpAttemptLimit','recoveryRequiresReauth'].includes(rule)?'high':'medium',title,recommendation:({
    mfaRequired:'Require MFA for every privileged account and enforce it server-side.',
    phishingResistantMfa:'Offer WebAuthn/passkeys or FIDO2 security keys for privileged access.',
    totpReplayPrevention:'Persist the last accepted TOTP time-step per account and reject reuse atomically.',
    otpAttemptLimit:'Apply per-account and per-challenge throttling with progressive delay and alerting.',
    recoveryCodesHashed:'Store only strong hashes of recovery codes and invalidate each code after one use.',
    recoveryRequiresReauth:'Require strong identity proof and an independent approval path for recovery.',
    sessionRotationAfterMfa:'Rotate the session ID after MFA succeeds and invalidate the pre-MFA session.',
    mfaChangeNotification:'Notify users through an existing trusted channel after factor changes.',
    backupFactor:'Provide a separately protected backup method and test its recovery controls.',
    auditLogging:'Record security-relevant MFA lifecycle events without logging OTP values or secrets.'
  })[rule]}));
  return {engine:'REA MFA Policy Audit',passed:findings.length===0,checked:checks.length,findings,summary:findings.length?findings.length+' control(s) need attention':'All declared MFA controls passed'};
}
function createLab(options={}) {
  const challenges=new Map(),attemptsMax=Math.max(1,Math.min(20,options.maxAttempts||5)),ttlMs=Math.max(1000,Math.min(900000,options.ttlMs||300000)),maxActive=Math.max(1,Math.min(500,options.maxActive||100));
  function prune(now=Date.now()) {
    for(const [id,c] of challenges) if(c.expiresAt<now || c.consumed) challenges.delete(id);
  }
  function start(label='local-test-account') {
    const now=Date.now();prune(now);
    if(challenges.size>=maxActive) throw new Error('Lab challenge capacity reached; wait for existing challenges to expire');
    const secret=base32Encode(crypto.randomBytes(20)),id=crypto.randomUUID();
    const challenge={id,label:String(label).slice(0,80),secret,createdAt:now,expiresAt:now+ttlMs,attempts:0,locked:false,consumed:false};
    challenges.set(id,challenge);
    return {challengeId:id,label:challenge.label,secret,code:totp(secret,{now}),periodSeconds:30,expiresAt:new Date(challenge.expiresAt).toISOString(),purpose:'LOCAL LAB ONLY — not sent to any phone, email, or third-party service'};
  }
  function verify(id,code,now=Date.now()) {
    const c=challenges.get(String(id));
    if(!c)return {accepted:false,reason:'unknown_challenge'};
    if(c.consumed)return {accepted:false,reason:'challenge_consumed'};
    if(c.locked)return {accepted:false,reason:'locked'};
    if(now>c.expiresAt){challenges.delete(c.id);return {accepted:false,reason:'expired'};}
    const check=verifyTotp(c.secret,code,{now,window:0});
    if(!check.valid){c.attempts++;if(c.attempts>=attemptsMax)c.locked=true;return {accepted:false,reason:c.locked?'locked':'invalid_code',attemptsRemaining:Math.max(0,attemptsMax-c.attempts)};}
    c.consumed=true;c.secret=null;
    return {accepted:true,reason:'valid',verifiedAt:new Date(now).toISOString(),replayProtection:'challenge consumed; all subsequent verification attempts rejected'};
  }
  return {start,verify,prune};
}
module.exports={base32Encode,base32Decode,hotp,totp,verifyTotp,auditMfaPolicy,createLab};
