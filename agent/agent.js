#!/usr/bin/env node
'use strict';
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const base=(process.env.JB_RPE_URL||'').replace(/\\/$/,'');
const enrollToken=process.env.JB_RPE_ENROLLMENT_TOKEN||'';
const stateDir=process.env.JB_RPE_AGENT_HOME||path.join(os.homedir(),'.jb-rpe');
const stateFile=path.join(stateDir,'agent.json'),version='1.0.0';
async function post(route,token,data){const r=await fetch(base+route,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error((d.error||'Request failed')+' (HTTP '+r.status+')');return d}
async function enroll(){if(!enrollToken)throw Error('Set JB_RPE_ENROLLMENT_TOKEN first');const d=await post('/api/agents/enroll',enrollToken,{name:os.hostname(),platform:os.platform(),arch:os.arch(),agentVersion:version});fs.mkdirSync(stateDir,{recursive:true,mode:0o700});fs.writeFileSync(stateFile,JSON.stringify({agentId:d.agentId,agentToken:d.agentToken,baseUrl:base}),{mode:0o600});try{fs.chmodSync(stateFile,0o600)}catch{}return JSON.parse(fs.readFileSync(stateFile,'utf8'))}
async function main(){if(!/^https:\\/\\//i.test(base))throw Error('JB_RPE_URL must be your HTTPS dashboard URL');let s;try{s=JSON.parse(fs.readFileSync(stateFile,'utf8'))}catch{s=await enroll()}if(s.baseUrl!==base)throw Error('Agent token belongs to a different server URL');const beat=async()=>{await post('/api/agents/heartbeat',s.agentToken,{agentId:s.agentId,metrics:{hostname:os.hostname(),platform:os.platform(),arch:os.arch(),uptimeSeconds:os.uptime(),totalMemoryBytes:os.totalmem(),freeMemoryBytes:os.freemem(),loadAverage:os.loadavg()}});console.log(new Date().toISOString(),'heartbeat accepted:',os.hostname())};await beat();const timer=setInterval(()=>beat().catch(e=>console.error(e.message)),60000);const stop=()=>{clearInterval(timer);process.exit(0)};process.on('SIGINT',stop);process.on('SIGTERM',stop)}
main().catch(e=>{console.error('JB RPE agent:',e.message);process.exit(1)});
