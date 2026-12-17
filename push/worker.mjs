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
        'CREATE TABLE IF NOT EXISTS release40(id TEXT PRIMARY KEY,state INTEGER DEFAULT 0)',
        'CREATE TABLE IF NOT EXISTS feeds(name TEXT PRIMARY KEY,value TEXT)',
        'CREATE TABLE IF NOT EXISTS topics(id TEXT,kind TEXT,url TEXT,minute INTEGER,due INTEGER,lease INTEGER DEFAULT 0,PRIMARY KEY(id,kind))',
        'CREATE INDEX IF NOT EXISTS topic_due ON topics(due)',
        'CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY,kind TEXT,stamp INTEGER)',
        'CREATE INDEX IF NOT EXISTS notice_age ON notices(stamp)',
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
const kinds=['news','event','version'];
function classify(post){
    if(['event','news'].includes(post.pushType))return post.pushType;
    return /событи|мероприяти|форум|конференц|встреч|семинар|юбилей|фестивал|слёт|слет|іс-шара|кездесу|event|conference/i.test([post.category,post.title,post.title_kz,post.title_en].join(' '))?'event':'news';
}
async function refreshFeeds(env,now){
    const db=env.DB;
    for(const name of ['news','version']){
        try{
            const res=await fetch(env.APP_ORIGIN+'/aa-kazakhstan/'+name+'.json?minute='+Math.floor(now/60000),{signal:AbortSignal.timeout(5000)});
            if(!res.ok)continue;
            const data=await res.json();
            const old=await db.prepare('SELECT value FROM feeds WHERE name=?').bind(name).first('value');
            let value,changed=[];
            if(name==='news'){
                if(!Array.isArray(data)||!data.length||data.some(p=>!p.id))continue;
                const seen=new Set(old?JSON.parse(old):[]);
                for(const p of data){
                    if(old&&!seen.has(p.id))changed.push(classify(p));
                    seen.add(p.id);
                }
                value=JSON.stringify([...seen]);
            }else{
                if(!/^\d+\.\d+(\.\d+)?$/.test(data.version))continue;
                value=data.version;
                if(old && old!==value && value.localeCompare(old,'en',{numeric:true})>0)changed.push('version');
            }
            // First successful read per feed is a silent baseline, even on
            // existing databases. Keep old IDs and never lower a release watermark.
            const marker='instant-v1-'+name;
            const ready=await db.prepare('SELECT value FROM feeds WHERE name=?').bind(marker).first('value');
            if(name==='version'&&old&&value.localeCompare(old,'en',{numeric:true})<0)value=old;
            if(!ready){
                await db.batch([
                    db.prepare('INSERT INTO feeds(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value WHERE feeds.value=?').bind(name,value,old??null),
                    db.prepare("INSERT OR IGNORE INTO feeds VALUES(?,'1')").bind(marker)
                ]);
                continue;
            }
            if(value===old)continue;
            // Compare and enqueue in a single D1 transaction. A concurrent poll
            // cannot schedule the same change after a successful delivery.
            const statements=[];
            for(const kind of new Set(changed)){
                statements.push(db.prepare('UPDATE topics SET due=? WHERE kind=? AND due IS NULL AND (SELECT value FROM feeds WHERE name=?)=?')
                    .bind(now,kind,name,old));
            }
            statements.push(db.prepare('INSERT INTO feeds(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value WHERE feeds.value=?')
                .bind(name,value,old??null));
            await db.batch(statements);
        }catch{ /* retain the previous baseline and retry on the next poll */ }
    }
}
async function handle(req,env){
    const db=env.DB,path=new URL(req.url).pathname;
    const headers={'Access-Control-Allow-Origin':env.APP_ORIGIN,'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Cache-Control':'no-store'};
    const reply=(status,body=null)=>new Response(body,{status,headers});
    if(path==='/health'&&req.method==='GET'){
        await init(db);
        const tick=await db.prepare("SELECT stamp FROM delivery WHERE id='cron'").first('stamp');
        return reply(200,JSON.stringify({version:4,instantFeeds:await db.prepare("SELECT count(*) AS n FROM feeds WHERE name IN ('instant-v1-news','instant-v1-version')").first('n'),release40:await db.prepare("SELECT value FROM feeds WHERE name='broadcast40'").first('value'),accepted:await db.prepare('SELECT COUNT(*) AS n FROM release40 WHERE state BETWEEN 200 AND 299').first('n'),total:await db.prepare('SELECT COUNT(*) AS n FROM release40').first('n'),feeds:(await db.prepare('SELECT count(*) AS n FROM feeds').first('n')),age:tick?Math.floor((Date.now()-tick)/1000):null}));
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
    let endpoint,queue,id,topics;
    try{
        const parsed=JSON.parse(raw);
        const {subscription,times}=parsed;
        topics=parsed.topics;
        if(topics!==undefined && (!topics || typeof topics!=='object' || Object.entries(topics).some(([k,v])=>!kinds.includes(k)||!Number.isInteger(v)||v<0||v>=1440)))return reply(400);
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
        const kind=await db.prepare('SELECT kind FROM notices WHERE id=? AND stamp>?').bind(id,Date.now()-300000).first('kind');
        const stamp=await db.prepare('SELECT stamp FROM delivery WHERE id=?').bind(id).first('stamp');
        const code=await db.prepare('SELECT code FROM delivery WHERE id=?').bind(id).first('code');
        const tick=await db.prepare("SELECT stamp FROM delivery WHERE id='cron'").first('stamp');
        return reply(200,JSON.stringify({stamp,code,kind,active:!!tick && Date.now()-tick<180000}));
    }
    if(path==='/save'){
        // A schedule refresh must not delete a due event before cron has claimed it.
        const old=await db.prepare('SELECT times FROM reminders WHERE id=?').bind(id).first('times');
        const now=Date.now();
        if(old)queue=[...new Set([...JSON.parse(old).filter(t=>t<=now && t>now-300000),...queue])].sort((a,b)=>a-b);
    }else await db.prepare('DELETE FROM delivery WHERE id=?').bind(id).run();
    if(path==='/remove'||topics!==undefined){
        await init(db);
        await db.batch(kinds.map(kind=>topics?.[kind]===undefined||path==='/remove'
            ?db.prepare('DELETE FROM topics WHERE id=? AND kind=?').bind(id,kind)
            :db.prepare('INSERT INTO topics(id,kind,url,minute) VALUES(?,?,?,?) ON CONFLICT(id,kind) DO UPDATE SET url=excluded.url')
                .bind(id,kind,endpoint,0)));
    }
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
    if(env.FEED_ENABLED==='1'){
        // Retire only legacy publication timers. Personal reminders and delivery
        // records are separate. A failed migration aborts before dispatch.
        const migrated=await db.prepare("SELECT value FROM feeds WHERE name='instant-v1'").first('value');
        if(!migrated)await db.batch([
            db.prepare("UPDATE topics SET due=NULL,lease=0 WHERE NOT EXISTS (SELECT 1 FROM feeds WHERE name='instant-v1')"),
            db.prepare("INSERT OR IGNORE INTO feeds VALUES('instant-v1','1')")
        ]);
        await refreshFeeds(env,now);
        const poll=await db.prepare("SELECT stamp FROM delivery WHERE id='poll'").first('stamp');
        if(!poll||now-poll>=270000){
            await record('poll',0);
            await db.prepare('DELETE FROM notices WHERE stamp<?').bind(now-600000).run();
        }
    }
    const due=await db.prepare('SELECT * FROM topics WHERE due<=? AND lease<? ORDER BY due LIMIT 5').bind(now,now).all();
    for(const row of due.results)if(!results.some(r=>r.id===row.id))results.push(row);
    if(!results.length)return;
    const pair=await keys(db),tokens=new Map();
    await Promise.all(results.map(async row=>{
        const lease=now+55000;
        const claim=row.kind?await db.prepare("UPDATE topics SET lease=? WHERE id=? AND kind=? AND due=? AND lease<?").bind(lease,row.id,row.kind,row.due,now).run():await db.prepare('UPDATE reminders SET lease=? WHERE id=? AND due=? AND lease<?').bind(lease,row.id,row.due,now).run();
        if(!claim.meta.changes)return;
        let times=[],invalid=false;
        if(now-row.due<(row.kind?86400000:300000)){
            await db.prepare('INSERT OR REPLACE INTO notices VALUES(?,?,?)').bind(row.id,row.kind||'scheduled',now).run();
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
        if(invalid){
            await db.batch(['topics','reminders'].map(table=>db.prepare('DELETE FROM '+table+' WHERE id=?').bind(row.id)));
            return;
        }
        if(row.kind){
            await db.prepare('UPDATE topics SET due=NULL,lease=0 WHERE id=? AND kind=? AND lease=?').bind(row.id,row.kind,lease).run();
            return;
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
