'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const MAX_EVENTS = 500, agents = new Map(), events = [];
const severities = new Set(['info','low','medium','high','critical']);
const types = new Set(['heartbeat','auth_failure','suspicious_login','malware_alert','policy_violation','system_health','test']);
const clean = (v,n=120) => String(v ?? '').replace(/[\\u0000-\\u001f\\u007f]/g,'').slice(0,n);
function equal(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y)}
function token(req){const m=/^Bearer\\s+(.+)$/i.exec(req.headers.authorization||'');return m?m[1]:''}
function body(req){return new Promise((ok,no)=>{let s='';req.on('data',c=>{s+=c;if(Buffer.byteLength(s)>16384){no(Error('Request body too large'));req.destroy()}});req.on('end',()=>{try{ok(JSON.parse(s||'{}'))}catch{no(Error('Invalid JSON'))}});req.on('error',no)})}
function createApp(opts={}) {
 const admin=opts.apiToken??process.env.JB_RPE_API_TOKEN??'';
 const enroll=opts.enrollmentToken??process.env.JB_RPE_ENROLLMENT_TOKEN??'';
 const adminOK=req=>!!admin&&equal(token(req),admin);
 const agentOK=req=>{const t=token(req);if(!t)return null;const h=crypto.createHash('sha256').update(t).digest('hex');for(const a of agents.values())if(equal(a.hash,h))return a;return null};
 const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY'});res.end(JSON.stringify(data))};
 const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://localhost');
  try{
   if(req.method==='GET'&&(u.pathname==='/'||u.pathname==='/index.html')){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY'});return res.end(fs.readFileSync(path.join(__dirname,'public','index.html')))}
   if(req.method==='GET'&&u.pathname==='/healthz')return send(res,200,{ok:true,service:'jb-rpe',uptimeSeconds:Math.floor(process.uptime())});
   if(req.method==='GET'&&u.pathname==='/api/status'){const counts={info:0,low:0,medium:0,high:0,critical:0};for(const e of events)counts[e.severity]++;const online=[...agents.values()].filter(a=>a.lastSeen&&Date.now()-Date.parse(a.lastSeen)<180000).length;return send(res,200,{name:'JB RPE',status:'operational',mode:'authorized-device-operations',uptimeSeconds:Math.floor(process.uptime()),eventsStored:events.length,deviceCount:agents.size,onlineDevices:online,severityCounts:counts,latestEventAt:events[0]?.timestamp||null,storage:'in-memory; records reset on restart'})}
   if(req.method==='POST'&&u.pathname==='/api/agents/enroll'){if(!enroll||!equal(token(req),enroll))return send(res,401,{error:'Valid enrollment token required'});const b=await body(req),name=clean(b.name,80).trim(),platform=clean(b.platform,40).trim();if(!name||!platform)return send(res,400,{error:'name and platform are required'});const id=crypto.randomUUID(),secret=crypto.randomBytes(32).toString('base64url'),now=new Date().toISOString();agents.set(id,{id,name,platform,arch:clean(b.arch,40),agentVersion:clean(b.agentVersion,24),hash:crypto.createHash('sha256').update(secret).digest('hex'),enrolledAt:now,lastSeen:null,metrics:{}});return send(res,201,{enrolled:true,agentId:id,agentToken:secret,message:'Save this token securely; it is shown only once.'})}
   if(req.method==='POST'&&u.pathname==='/api/agents/heartbeat'){const a=agentOK(req);if(!a)return send(res,401,{error:'Valid agent token required'});const b=await body(req);if(b.agentId!==a.id)return send(res,403,{error:'Agent identity mismatch'});const m=b.metrics||{};a.lastSeen=new Date().toISOString();a.metrics={hostname:clean(m.hostname),platform:clean(m.platform,40),arch:clean(m.arch,40),uptimeSeconds:Number.isFinite(m.uptimeSeconds)?Math.max(0,Math.floor(m.uptimeSeconds)):null,totalMemoryBytes:Number.isFinite(m.totalMemoryBytes)?Math.max(0,Math.floor(m.totalMemoryBytes)):null,freeMemoryBytes:Number.isFinite(m.freeMemoryBytes)?Math.max(0,Math.floor(m.freeMemoryBytes)):null,loadAverage:Array.isArray(m.loadAverage)?m.loadAverage.slice(0,3):[]};return send(res,200,{accepted:true,receivedAt:a.lastSeen})}
   if(req.method==='GET'&&u.pathname==='/api/agents'){if(!adminOK(req))return send(res,401,{error:'Valid admin API token required'});const list=[...agents.values()].map(({hash,...a})=>({...a,status:a.lastSeen&&Date.now()-Date.parse(a.lastSeen)<180000?'online':'offline'}));return send(res,200,{agents:list})}
   if(req.method==='DELETE'&&u.pathname.startsWith('/api/agents/')){if(!adminOK(req))return send(res,401,{error:'Valid admin API token required'});const id=decodeURIComponent(u.pathname.slice(13));if(!agents.delete(id))return send(res,404,{error:'Device not found'});return send(res,200,{revoked:true,agentId:id})}
   if(req.method==='GET'&&u.pathname==='/api/events'){if(!adminOK(req))return send(res,401,{error:'Valid admin API token required'});return send(res,200,{events})}
   if(req.method==='POST'&&u.pathname==='/api/events'){const isAdmin=adminOK(req),a=isAdmin?null:agentOK(req);if(!isAdmin&&!a)return send(res,401,{error:'Valid API token required'});const b=await body(req),severity=clean(b.severity||'info',12).toLowerCase(),type=clean(b.type,40);if(!types.has(type))return send(res,400,{error:'Unsupported event type'});if(!severities.has(severity))return send(res,400,{error:'Unsupported severity'});const e={id:crypto.randomUUID(),timestamp:new Date().toISOString(),type,severity,source:a?a.name:clean(b.source||'unspecified',80),message:clean(b.message,500),metadata:b.metadata&&typeof b.metadata==='object'&&!Array.isArray(b.metadata)?b.metadata:{}};events.unshift(e);if(events.length>MAX_EVENTS)events.length=MAX_EVENTS;return send(res,201,{accepted:true,eventId:e.id})}
   return send(res,404,{error:'Not found'});
  }catch(e){return send(res,400,{error:e.message||'Invalid request'})}
 });
 return server;
}
if(require.main===module){const app=createApp();app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>{console.log('JB RPE listening');if(!process.env.JB_RPE_API_TOKEN)console.warn('Admin API locked: JB_RPE_API_TOKEN missing');if(!process.env.JB_RPE_ENROLLMENT_TOKEN)console.warn('Enrollment disabled: JB_RPE_ENROLLMENT_TOKEN missing')});process.on('SIGTERM',()=>app.close(()=>process.exit(0)))}
module.exports={createApp};
