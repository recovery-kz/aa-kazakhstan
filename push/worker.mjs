// Web Push without payload. Device language and reminder content stay on the device.
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const encode=value=>new TextEncoder().encode(value);
const alg={name:'ECDSA',namedCurve:'P-256'};
const hosts=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'];
async function init(db){
    await db.batch([
        'CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY, pair TEXT NOT NULL)',
        'CREATE TABLE IF NOT EXISTS reminders(id TEXT PRIMARY KEY, url TEXT UNIQUE, times TEXT, due INTEGER, lease INTEGER DEFAULT 0)',
        'CREATE TABLE IF NOT EXISTS delivery(id TEXT PRIMARY KEY, stamp INTEGER, code INTEGER)',
        'CREATE INDEX IF NOT EXISTS delivery_age ON delivery(stamp)',
        'CREATE INDEX IF NOT EXISTS by_due ON reminders(due)'
    ].map(sql=>db.prepare(sql)));
}
async function keys(db){
    const read=()=>db.prepare('SELECT pair FROM config WHERE id=1').first('pair');
    let raw=await read();
    if(!raw){
        const pair=await crypto.subtle.generateKey(alg,true,['sign','verify']);
        const data={pub:b64(await crypto.subtle.exportKey('raw',pair.publicKey)),jwk:await crypto.subtle.exportKey('jwk',pair.privateKey)};
        await db.prepare('INSERT OR IGNORE INTO config VALUES(1,?)').bind(JSON.stringify(data)).run();
        raw=await read();
    }
    return JSON.parse(raw);
}
async function authorization(pair,aud,sub){
    const json=v=>b64(encode(JSON.stringify(v)));
    const token=json({typ:'JWT',alg:'ES256'})+'.'+json({aud,sub,exp:Math.floor(Date.now()/1000)+3600});
    const key=await crypto.subtle.importKey('jwk',pair.jwk,alg,false,['sign']);
    const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,encode(token));
    return 'vapid t='+token+'.'+b64(signature)+', k='+pair.pub;
}
async function handle(req,env){
    const db=env.DB,path=new URL(req.url).pathname;
    const headers={'Access-Control-Allow-Origin':env.APP_ORIGIN,'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Cache-Control':'no-store'};
    const reply=(status,body=null)=>new Response(body,{status,headers});
    if(path==='/health'&&req.method==='GET'){
        await init(db);
        const tick=await db.prepare("SELECT stamp FROM delivery WHERE id='cron'").first('stamp');
        return reply(200,JSON.stringify({version:3,age:tick?Math.floor((Date.now()-tick)/1000):null}));
    }
    if(req.headers.get('Origin')!==env.APP_ORIGIN)return reply(403);
    if(req.method==='OPTIONS')return reply(204);
    if(path==='/key'&&req.method==='GET'){
        await init(db);
        return reply(200,(await keys(db)).pub);
    }
    if(!['/save','/remove','/status'].includes(path)||req.method!=='POST'||req.headers.get('content-type')!=='application/json')return reply(400);
    if(Number(req.headers.get('content-length'))>65536)return reply(413);
    const raw=await req.text();
    if(raw.length>65536)return reply(413);
    let endpoint,queue,id;
    try{
        const {subscription,times}=JSON.parse(raw);
        const url=new URL(subscription.endpoint);
        endpoint=url.href;
        if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||!hosts.includes(url.hostname)||url.pathname.length<8||endpoint.length>4096)return reply(400);
        const auth=subscription.keys.auth;
        if(!/^[A-Za-z0-9_-]{22}$/.test(auth))return reply(400);
        id=b64(await crypto.subtle.digest('SHA-256',encode(endpoint+'|'+auth)));
        if(path==='/save'){
            const now=Date.now();
            if(!Array.isArray(times)||times.length>3500||times.some(t=>!Number.isSafeInteger(t)||t>now+367*86400000))return reply(400);
            queue=[...new Set(times.filter(t=>t>now))].sort((a,b)=>a-b);
        }
    }catch{return reply(400)}
    if(path==='/status'){
        const stamp=await db.prepare('SELECT stamp FROM delivery WHERE id=?').bind(id).first('stamp');
        const code=await db.prepare('SELECT code FROM delivery WHERE id=?').bind(id).first('code');
        const tick=await db.prepare("SELECT stamp FROM delivery WHERE id='cron'").first('stamp');
        return reply(200,JSON.stringify({stamp,code,active:!!tick && Date.now()-tick<180000}));
    }
    if(path==='/save'){
        // A schedule refresh must not delete a due event before cron has claimed it.
        const old=await db.prepare('SELECT times FROM reminders WHERE id=?').bind(id).first('times');
        const now=Date.now();
        if(old)queue=[...new Set([...JSON.parse(old).filter(t=>t<=now && t>now-300000),...queue])].sort((a,b)=>a-b);
    }else await db.prepare('DELETE FROM delivery WHERE id=?').bind(id).run();
    if(!queue?.length){
        await db.prepare('DELETE FROM reminders WHERE id=?').bind(id).run();
    }else{
        await db.prepare('INSERT INTO reminders(id,url,times,due) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET times=excluded.times,due=excluded.due,lease=CASE WHEN due=excluded.due THEN lease ELSE 0 END')
            .bind(id,endpoint,JSON.stringify(queue),queue[0]).run();
    }
    return reply(204);
}
async function tick(env){
    const db=env.DB,now=Date.now();
    await init(db);
    const record=(id,code)=>db.prepare('INSERT OR REPLACE INTO delivery VALUES(?,?,?)').bind(id,now,code).run();
    await record('cron',0);
    await db.prepare('DELETE FROM delivery WHERE stamp<?').bind(now-86400000).run();
    const {results}=await db.prepare('SELECT * FROM reminders WHERE due<=? AND lease<? ORDER BY due LIMIT 10').bind(now,now).all();
    if(!results.length)return;
    const pair=await keys(db),tokens=new Map();
    await Promise.all(results.map(async row=>{
        const lease=now+55000;
        const claim=await db.prepare('UPDATE reminders SET lease=? WHERE id=? AND due=? AND lease<?').bind(lease,row.id,row.due,now).run();
        if(!claim.meta.changes)return;
        let times=[],invalid=false;
        if(now-row.due<300000){
            try{
            const aud=new URL(row.url).origin;
            if(!tokens.has(aud))tokens.set(aud,authorization(pair,aud,env.CONTACT));
            const headers={Authorization:await tokens.get(aud),TTL:'300',Urgency:'high'};
            let res;
            // Older Workers compatibility dates reject redirect: 'error' before sending.
            // Never forward the signed Authorization header on redirects.
            const controller=new AbortController();
            const timer=setTimeout(()=>controller.abort(),8000);
            try{
                const request=new Request(row.url,{method:'POST',body:new Uint8Array(0),headers,redirect:'manual',signal:controller.signal});
                try{res=await fetch(request)}
                catch{await record(row.id,controller.signal.aborted?-3:-4);return}
            }catch{await record(row.id,-5);return}
            finally{clearTimeout(timer)}
            await record(row.id,res.status);
            if(res.body)await res.body.cancel().catch(()=>{});
            if([404,410].includes(res.status))invalid=true;
            else if(!res.ok)return;
            }catch{await record(row.id,-2);return}
        }
        const latest=await db.prepare('SELECT times FROM reminders WHERE id=? AND lease=?').bind(row.id,lease).first('times');
        if(!latest)return;
        if(!invalid)times=JSON.parse(latest).filter(t=>t>now);
        if(times.length)await db.prepare('UPDATE reminders SET times=?,due=?,lease=0 WHERE id=? AND lease=?').bind(JSON.stringify(times),times[0],row.id,lease).run();
        else await db.prepare('DELETE FROM reminders WHERE id=? AND lease=?').bind(row.id,lease).run();
    }));
}
export default {
    async fetch(req,env){
        try{return await handle(req,env)}catch{return new Response(null,{status:503})}
    },
    async scheduled(event,env){await tick(env)}
};
