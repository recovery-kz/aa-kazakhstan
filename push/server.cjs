// One process, behind an HTTPS reverse proxy. Never serve the database as static files.
const http=require('node:http');
const crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const push=require('web-push');
const {APP_ORIGIN,VAPID_CONTACT,VAPID_PUBLIC,VAPID_PRIVATE,DB_PATH}=process.env;
if(!APP_ORIGIN?.startsWith('https://')||!DB_PATH)throw Error('Set APP_ORIGIN and DB_PATH');
push.setVapidDetails(VAPID_CONTACT,VAPID_PUBLIC,VAPID_PRIVATE);
process.umask(0o077);
const db=new DatabaseSync(DB_PATH);
db.exec('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, sub TEXT, lang TEXT, times TEXT, due INTEGER); CREATE INDEX IF NOT EXISTS next ON jobs(due)');
const save=db.prepare('INSERT OR REPLACE INTO jobs VALUES(?,?,?,?,?)');
const remove=db.prepare('DELETE FROM jobs WHERE id=?');
const allowed=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','notify.windows.com']);
function validate(sub){
    const u=new URL(sub.endpoint);
    if(u.protocol!=='https:'||u.username||u.password||u.port||!allowed.has(u.hostname)||sub.endpoint.length>4096)throw Error();
    const {auth,p256dh}=sub.keys;
    if(typeof auth!=='string'||typeof p256dh!=='string'||Buffer.from(auth,'base64url').length!==16||Buffer.from(p256dh,'base64url').length!==65)throw Error();
    return crypto.createHash('sha256').update(sub.endpoint+'|'+auth).digest('hex');
}
http.createServer(async(req,res)=>{
    const end=(status,body='')=>{res.writeHead(status);res.end(body)};
    if(req.headers.origin!==APP_ORIGIN)return end(403);
    res.setHeader('Access-Control-Allow-Origin',APP_ORIGIN);
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    res.setHeader('Cache-Control','no-store');
    if(req.method==='OPTIONS')return end(204);
    if(req.method==='GET'&&req.url==='/key')return end(200,VAPID_PUBLIC);
    if(req.method!=='POST'||!['/save','/remove'].includes(req.url)||req.headers['content-type']!=='application/json')return end(400);
    try{
        let raw='';
        for await(const chunk of req){raw+=chunk;if(raw.length>65536)return end(413)}
        const {subscription,lang,times}=JSON.parse(raw);
        const id=validate(subscription);
        if(req.url==='/remove'){remove.run(id);return end(204)}
        const now=Date.now();
        if(!['ru','kz','en'].includes(lang)||!Array.isArray(times)||times.length>3500||
           times.some(t=>!Number.isSafeInteger(t)||t>now+367*86400000))return end(400);
        const queue=[...new Set(times.filter(t=>t>now))].sort((a,b)=>a-b);
        if(queue.length)save.run(id,JSON.stringify({endpoint:subscription.endpoint,keys:subscription.keys}),lang,JSON.stringify(queue),queue[0]);
        else remove.run(id);
        end(204);
    }catch{end(400)}
}).listen(8787,'127.0.0.1');
const advance=db.prepare('UPDATE jobs SET times=?,due=? WHERE id=? AND due=?');
const drop=db.prepare('DELETE FROM jobs WHERE id=? AND due=?');
async function tick(){
    const rows=db.prepare('SELECT * FROM jobs WHERE due<=? ORDER BY due LIMIT 100').all(Date.now());
    for(const row of rows){
        const times=JSON.parse(row.times);
        if(Date.now()-row.due<300000){
            try{
                await push.sendNotification(JSON.parse(row.sub),row.lang,{TTL:300,timeout:7000});
            }catch(err){
                if([404,410].includes(err.statusCode))drop.run(row.id,row.due);
                continue;
            }
        }
        times.shift();
        if(times.length)advance.run(JSON.stringify(times),times[0],row.id,row.due);
        else drop.run(row.id,row.due);
    }
}
async function poll(){
    try{await tick()}catch{console.error('Reminder queue failed')}
    setTimeout(poll,15000);
}
poll();
