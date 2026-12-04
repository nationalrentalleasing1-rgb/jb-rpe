'use strict';
const http=require('node:http'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {sealVault,openVault}=require('./tools/ceo_vault');
const MAX_EVENTS=500,MAX_VAULT_RECORDS=500,MAX_VAULT_AUDIT=2000,severities=new Set(['info','low','medium','high','critical']),types=new Set(['heartbeat','auth_failure','suspicious_login','malware_alert','policy_violation','system_health','test']);
const clean=(v,n=120)=>String(v??'').split('').filter(ch=>{const c=ch.charCodeAt(0);return c>=32&&c!==127}).join('').slice(0,n);
function equal(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y)}
function token(req){const h=String(req.headers.authorization||'');return h.slice(0,7).toLowerCase()==='bearer '?h.slice(7).trim():''}
function body(req,maxBytes=16384){return new Promise((ok,no)=>{let s='';req.on('data',c=>{s+=c;if(Buffer.byteLength(s)>maxBytes){no(Error('Request body too large'));req.destroy()}});req.on('end',()=>{try{ok(JSON.parse(s||'{}'))}catch{no(Error('Invalid JSON'))}});req.on('error',no)})}
function createApp(opts={}) {
 const initial=opts.initialState||{};let vaultAuditAnchorHash=initial.vaultAuditAnchorHash||'0'.repeat(64);const vaultRecords=Array.isArray(initial.vaultRecords)?initial.vaultRecords:[];const vaultAudit=Array.isArray(initial.vaultAudit)?initial.vaultAudit:[];const agents=new Map(initial.agents||[]),events=Array.isArray(initial.events)?initial.events:[],jobs=new Map(initial.jobs||[]);const persist=async()=>{if(opts.store)await opts.store.save({agents:[...agents.entries()],events,jobs:[...jobs.entries()],vaultRecords,vaultAudit,vaultAuditAnchorHash})};
 const vaultToken=opts.vaultToken??process.env.JB_RPE_VAULT_TOKEN??'',vaultKey=opts.vaultKey??process.env.JB_RPE_VAULT_KEY??'';const admin=opts.apiToken??process.env.JB_RPE_API_TOKEN??'',enroll=opts.enrollmentToken??process.env.JB_RPE_ENROLLMENT_TOKEN??'';
 const adminOK=req=>!!admin&&equal(token(req),admin);const vaultOK=req=>!!vaultToken&&!!vaultKey&&equal(token(req),vaultToken);const vaultAuditAdd=(action,recordId,details={})=>{const previousHash=vaultAudit[0]?.hash||vaultAuditAnchorHash;const entry={id:crypto.randomUUID(),timestamp:new Date().toISOString(),action,recordId:recordId||null,details,previousHash};entry.hash=crypto.createHmac('sha256',vaultKey).update(previousHash+JSON.stringify(entry)).digest('hex');vaultAudit.unshift(entry);if(vaultAudit.length>MAX_VAULT_AUDIT){const removed=vaultAudit.pop();vaultAuditAnchorHash=removed.hash}};
 const agentOK=req=>{const t=token(req);if(!t)return null;const h=crypto.createHash('sha256').update(t).digest('hex');for(const a of agents.values())if(equal(a.hash,h))return a;return null};
 const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY'});res.end(JSON.stringify(data))};
 const server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost');try{
  if(req.method==='GET'&&(u.pathname==='/'||u.pathname==='/index.html')){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY'});return res.end(fs.readFileSync(path.join(__dirname,'public','index.html')))}
  if(req.method==='GET'&&u.pathname==='/healthz')return send(res,200,{ok:true,service:'jb-rpe',uptimeSeconds:Math.floor(process.uptime())});
  if(req.method==='GET'&&u.pathname==='/api/status'){const counts={info:0,low:0,medium:0,high:0,critical:0};for(const e of events)counts[e.severity]++;const online=[...agents.values()].filter(a=>a.lastSeen&&Date.now()-Date.parse(a.lastSeen)<180000).length;return send(res,200,{name:'JB RPE',status:'operational',mode:'authorized-device-operations',uptimeSeconds:Math.floor(process.uptime()),eventsStored:events.length,deviceCount:agents.size,onlineDevices:online,severityCounts:counts,latestEventAt:events[0]?.timestamp||null,storage:opts.store?'postgresql':'in-memory; records reset on restart',vault:{configured:!!vaultToken&&!!vaultKey,records:vaultRecords.length,auditEntries:vaultAudit.length}})}
  if(req.method==='POST'&&u.pathname==='/api/agents/enroll'){if(!enroll||!equal(token(req),enroll))return send(res,401,{error:'Valid enrollment token required'});const b=await body(req),name=clean(b.name,80).trim(),platform=clean(b.platform,40).trim();if(!name||!platform)return send(res,400,{error:'name and platform are required'});const id=crypto.randomUUID(),secret=crypto.randomBytes(32).toString('base64url'),now=new Date().toISOString();agents.set(id,{id,name,platform,arch:clean(b.arch,40),agentVersion:clean(b.agentVersion,24),hash:crypto.createHash('sha256').update(secret).digest('hex'),enrolledAt:now,lastSeen:null,metrics:{}});await persist();return send(res,201,{enrolled:true,agentId:id,agentToken:secret,message:'Save this token securely; it is shown only once.'})}
  if(req.method==='POST'&&u.pathname==='/api/agents/heartbeat'){const a=agentOK(req);if(!a)return send(res,401,{error:'Valid agent token required'});const b=await body(req);if(b.agentId!==a.id)return send(res,403,{error:'Agent identity mismatch'});const m=b.metrics||{};a.lastSeen=new Date().toISOString();a.metrics={hostname:clean(m.hostname),platform:clean(m.platform,40),arch:clean(m.arch,40),uptimeSeconds:Number.isFinite(m.uptimeSeconds)?Math.max(0,Math.floor(m.uptimeSeconds)):null,totalMemoryBytes:Number.isFinite(m.totalMemoryBytes)?Math.max(0,Math.floor(m.totalMemoryBytes)):null,freeMemoryBytes:Number.isFinite(m.freeMemoryBytes)?Math.max(0,Math.floor(m.freeMemoryBytes)):null,loadAverage:Array.isArray(m.loadAverage)?m.loadAverage.slice(0,3):[]};await persist();return send(res,200,{accepted:true,receivedAt:a.lastSeen})}
  if(req.method==='POST'&&u.pathname.startsWith('/api/agents/')&&u.pathname.endsWith('/jobs')){if(!adminOK(req))return send(res,401,{error:'Valid admin API token required'});const id=decodeURIComponent(u.pathname.split('/')[3]),a=agents.get(id);if(!a)return send(res,404,{error:'Device not found'});const b=await body(req);const allowed=new Set(['hostname','system_summary','disk_summary','process_summary','service_summary','agent_logs','workspace_list','workspace_read','workspace_write','workspace_delete','service_action']);if(!allowed.has(b.command))return send(res,400,{error:'Unsupported diagnostic command'});const args={};if(['workspace_read','workspace_write','workspace_delete'].includes(b.command)){if(typeof b.path!=='string'||b.path.length>240||!b.path||b.path.startsWith('/')||b.path.split('/').includes('..')||b.path.includes(String.fromCharCode(92)))return send(res,400,{error:'Invalid workspace-relative path'});args.path=b.path;if(b.command==='workspace_write'){if(b.approved!==true||typeof b.content!=='string'||Buffer.byteLength(b.content)>6000)return send(res,400,{error:'workspace_write requires approved:true and content up to 6 KiB'});args.content=b.content}if(b.command==='workspace_delete'&&b.approved!==true)return send(res,400,{error:'workspace_delete requires approved:true'})}if(b.command==='service_action'){const action=String(b.action||'');const service=String(b.service||'');const allow=(process.env.JB_RPE_ALLOWED_SERVICES||'').split(',').map(x=>x.trim()).filter(Boolean);if(!['start','stop','restart'].includes(action)||!allow.includes(service)||b.approved!==true)return send(res,400,{error:'Service action requires approved:true, a supported action, and a service in JB_RPE_ALLOWED_SERVICES'});args.action=action;args.service=service}const job={id:crypto.randomUUID(),agentId:id,command:b.command,args,status:'queued',createdAt:new Date().toISOString(),result:null};jobs.set(job.id,job);await persist();return send(res,202,{queued:true,jobId:job.id,command:job.command})}
  if(req.method==='GET'&&u.pathname==='/api/agents/jobs/next'){const a=agentOK(req);if(!a)return send(res,401,{error:'Valid agent token required'});const job=[...jobs.values()].find(j=>j.agentId===a.id&&j.status==='queued');if(!job)return send(res,200,{job:null});job.status='running';job.startedAt=new Date().toISOString();await persist();return send(res,200,{job:{id:job.id,command:job.command,args:job.args||{}}})}
  if(req.method==='POST'&&u.pathname.startsWith('/api/agents/jobs/')&&u.pathname.endsWith('/result')){const a=agentOK(req);if(!a)return send(res,401,{error:'Valid agent token required'});const id=decodeURIComponent(u.pathname.split('/')[4]),job=jobs.get(id);if(!job||job.agentId!==a.id)return send(res,404,{error:'Job not found'});if(job.status!=='running')return send(res,409,{error:'Job is not running'});const b=await body(req);const encoded=JSON.stringify(b.result??null);if(Buffer.byteLength(encoded)>8192)return send(res,413,{error:'Result too large'});job.result=JSON.parse(encoded);job.status=job.result&&job.result.ok===false?'failed':'completed';job.completedAt=new Date().toISOString();if(job.status==='failed')job.failure=clean(job.result.error||'Endpoint operation failed',300);await persist();return send(res,200,{accepted:true,jobId:id,status:job.status})}
  if(req.method==='GET'&&u.pathname==='/api/jobs'){if(!adminOK(req))return send(res,401,{error:'Valid admin API token required'});const list=[...jobs.values()].map(({id,agentId,command,status,createdAt,startedAt,completedAt,result,failure})=>({id,agentId,command,status,createdAt,startedAt,completedAt,result,...(failure?{failure}:{})}));return send(res,200,{jobs:list})}
  if(req.method==='GET'&&u.pathname==='/api/agents'){if(!adminOK(req))return send(res,401,{error:'Valid admin API token required'});const list=[...agents.values()].map(({hash,...a})=>({...a,status:a.lastSeen&&Date.now()-Date.parse(a.lastSeen)<180000?'online':'offline'}));return send(res,200,{agents:list})}
  if(req.method==='DELETE'&&u.pathname.startsWith('/api/agents/')){if(!adminOK(req))return send(res,401,{error:'Valid admin API token required'});const id=decodeURIComponent(u.pathname.slice('/api/agents/'.length));if(!agents.delete(id))return send(res,404,{error:'Device not found'});await persist();return send(res,200,{revoked:true,agentId:id})}
  // Secure Vault: payloads are AES-256-GCM encrypted before entering persistent state.
  if(u.pathname.startsWith('/api/vault/')){
   if(!vaultOK(req))return send(res,vaultToken&&vaultKey?401:503,{error:vaultToken&&vaultKey?'Valid vault token required':'Vault unavailable: configure JB_RPE_VAULT_TOKEN and JB_RPE_VAULT_KEY'});
   if(req.method==='POST'&&u.pathname==='/api/vault/records'){
    const b=await body(req),types=new Set(['credential','finding','evidence','assessment','rat-analysis','note']);
    const type=clean(b.type,24),title=clean(b.title,120).trim();
    if(!types.has(type)||!title)return send(res,400,{error:'Supported type and non-empty title are required'});
    if(b.content===undefined||b.content===null)return send(res,400,{error:'content is required'});
    const tags=Array.isArray(b.tags)?b.tags.slice(0,10).map(x=>clean(x,32).trim()).filter(Boolean):[];
    const metadata=b.metadata&&typeof b.metadata==='object'&&!Array.isArray(b.metadata)?b.metadata:{};
    const id=crypto.randomUUID(),now=new Date().toISOString();
    let envelope;try{envelope=sealVault({content:b.content,metadata},vaultKey)}catch(e){return send(res,400,{error:'Could not encrypt vault record: '+e.message})}
    vaultRecords.unshift({id,type,title,tags,createdAt:now,updatedAt:now,envelope});
    if(vaultRecords.length>MAX_VAULT_RECORDS)vaultRecords.length=MAX_VAULT_RECORDS;
    vaultAuditAdd('record_created',id,{type});
    await persist();return send(res,201,{saved:true,id,type,title,createdAt:now,encrypted:true});
   }
   if(req.method==='GET'&&u.pathname==='/api/vault/records'){
    const q=clean(u.searchParams.get('q')||'',100).toLowerCase(),type=clean(u.searchParams.get('type')||'',24);
    const records=vaultRecords.filter(r=>(!type||r.type===type)&&(!q||r.title.toLowerCase().includes(q)||r.tags.some(t=>t.toLowerCase().includes(q))));
    return send(res,200,{records:records.map(({envelope,...r})=>({...r,encrypted:true})),total:records.length});
   }
   if(req.method==='GET'&&u.pathname==='/api/vault/audit/verify'){let expected=vaultAuditAnchorHash,valid=true;for(const entry of [...vaultAudit].reverse()){const {hash,...base}=entry;if(entry.previousHash!==expected){valid=false;break}const calculated=crypto.createHmac('sha256',vaultKey).update(entry.previousHash+JSON.stringify(base)).digest('hex');if(calculated!==hash){valid=false;break}expected=hash}return send(res,200,{valid,entriesChecked:vaultAudit.length,headHash:vaultAudit[0]?.hash||vaultAuditAnchorHash})}
   if(req.method==='GET'&&u.pathname==='/api/vault/backup')return send(res,200,{format:'jb-rpe-vault-backup',version:1,createdAt:new Date().toISOString(),auditAnchorHash:vaultAuditAnchorHash,records:vaultRecords,audit:vaultAudit});
   if(req.method==='POST'&&u.pathname==='/api/vault/restore'){
    if(vaultRecords.length||vaultAudit.length)return send(res,409,{error:'Restore is allowed only into an empty vault; export the current vault before any replacement workflow'});
    const b=await body(req,20_000_000);
    if(b.confirmRestore!==true||b.format!=='jb-rpe-vault-backup'||b.version!==1||!Array.isArray(b.records)||!Array.isArray(b.audit)||typeof b.auditAnchorHash!=='string'||!/^[a-f0-9]{64}$/.test(b.auditAnchorHash))return send(res,400,{error:'A valid version-1 backup and confirmRestore:true are required'});
    if(b.records.length>MAX_VAULT_RECORDS||b.audit.length>MAX_VAULT_AUDIT)return send(res,413,{error:'Backup exceeds vault retention limits'});
    try{
     for(const r of b.records){if(!r||typeof r.id!=='string'||typeof r.title!=='string'||!['credential','finding','evidence','assessment','rat-analysis','note'].includes(r.type)||!Array.isArray(r.tags)||!r.envelope)throw Error('Invalid record metadata');openVault(r.envelope,vaultKey)}
     let expected=b.auditAnchorHash;
     for(const entry of [...b.audit].reverse()){const {hash,...base}=entry;if(entry.previousHash!==expected)throw Error('Audit chain predecessor mismatch');const calculated=crypto.createHmac('sha256',vaultKey).update(entry.previousHash+JSON.stringify(base)).digest('hex');if(calculated!==hash)throw Error('Audit chain authentication failed');expected=hash}
    }catch(e){return send(res,400,{error:'Backup validation failed: '+e.message})}
    vaultRecords.push(...b.records);vaultAudit.push(...b.audit);vaultAuditAnchorHash=b.auditAnchorHash;
    vaultAuditAdd('backup_restored',null,{recordCount:b.records.length});await persist();
    return send(res,200,{restored:true,records:vaultRecords.length,auditEntries:vaultAudit.length});
   }
   if(req.method==='GET'&&u.pathname==='/api/vault/audit')return send(res,200,{entries:vaultAudit});
   const revealMatch=u.pathname.match(/^\/api\/vault\/records\/([a-f0-9-]+)$/);
   if(req.method==='GET'&&revealMatch){
    const record=vaultRecords.find(r=>r.id===revealMatch[1]);if(!record)return send(res,404,{error:'Vault record not found'});
    let opened;try{opened=openVault(record.envelope,vaultKey)}catch{return send(res,500,{error:'Vault authentication failed; record was not revealed'})}
    vaultAuditAdd('record_revealed',record.id,{type:record.type});await persist();
    const {envelope,...safe}=record;return send(res,200,{record:safe,content:opened.content,metadata:opened.metadata});
   }
   const deleteMatch=u.pathname.match(/^\/api\/vault\/records\/([a-f0-9-]+)$/);
   if(req.method==='DELETE'&&deleteMatch){
    const index=vaultRecords.findIndex(r=>r.id===deleteMatch[1]);if(index<0)return send(res,404,{error:'Vault record not found'});
    const [removed]=vaultRecords.splice(index,1);vaultAuditAdd('record_deleted',removed.id,{type:removed.type});await persist();return send(res,200,{deleted:true,id:removed.id});
   }
   return send(res,404,{error:'Vault route not found'});
  }
  if(req.method==='GET'&&u.pathname==='/api/events'){if(!adminOK(req))return send(res,401,{error:'Valid admin API token required'});return send(res,200,{events})}
  if(req.method==='POST'&&u.pathname==='/api/events'){const isAdmin=adminOK(req),a=isAdmin?null:agentOK(req);if(!isAdmin&&!a)return send(res,401,{error:'Valid API token required'});const b=await body(req),severity=clean(b.severity||'info',12).toLowerCase(),type=clean(b.type,40);if(!types.has(type))return send(res,400,{error:'Unsupported event type'});if(!severities.has(severity))return send(res,400,{error:'Unsupported severity'});const e={id:crypto.randomUUID(),timestamp:new Date().toISOString(),type,severity,source:a?a.name:clean(b.source||'unspecified',80),message:clean(b.message,500),metadata:b.metadata&&typeof b.metadata==='object'&&!Array.isArray(b.metadata)?b.metadata:{}};events.unshift(e);if(events.length>MAX_EVENTS)events.length=MAX_EVENTS;await persist();return send(res,201,{accepted:true,eventId:e.id})}
  return send(res,404,{error:'Not found'});
 }catch(e){return send(res,e.code==='DB_STORAGE_ERROR'?500:400,{error:e.message||'Invalid request'})}});return server;
}
if(require.main===module){
 (async()=>{
  if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is required; refusing to start without persistent storage');
  const {createStore}=require('./storage/postgres');
  const store=createStore();
  await store.init();
  const initialState=await store.load();
  const app=createApp({store,initialState});
  app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>{
   console.log('JB RPE listening with PostgreSQL persistence');
   if(!process.env.JB_RPE_API_TOKEN)console.warn('Admin API locked: JB_RPE_API_TOKEN missing');
   if(!process.env.JB_RPE_ENROLLMENT_TOKEN)console.warn('Enrollment disabled: JB_RPE_ENROLLMENT_TOKEN missing');
  });
  const shutdown=()=>app.close(async()=>{try{await store.close()}finally{process.exit(0)}});
  process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
 })().catch(error=>{console.error('JB RPE startup failed:',error.message);process.exit(1)});
}
module.exports={createApp};
