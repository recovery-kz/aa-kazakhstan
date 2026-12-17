import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import worker from '../push/worker.mjs';
const db=new DatabaseSync(':memory:');
const env={APP_ORIGIN:'https://recovery-kz.github.io',CONTACT:'https://github.com/recovery-kz/aa-kazakhstan',DB:{
    batch:queries=>queries.map(q=>q.run()),
    prepare(sql){
        const stmt=()=>db.prepare(sql);
        let args=[];
        return {
            bind(...params){args=params;return this},
            run(){return {meta:stmt().run(...args)}},
            first(k){return stmt().get(...args)?.[k]},
            all(){return {results:stmt().all(...args)}}
        };
    }
}};
const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/test-only',keys:{auth:'a'.repeat(22)}};
const req=(path,body,origin=env.APP_ORIGIN)=>worker.fetch(new Request('https://example.com/'+path,{
    method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)
}),env);
const key=await (await req('key')).text();
assert.equal(key.length,87);
assert.equal(await (await req('key')).text(),key);
const future=Date.now()+90000;
const payload={subscription,times:[future,future]};
assert.equal((await req('save',payload,'https://example.com')).status,403);
assert.equal((await req('save',payload)).status,204);
const row=()=>db.prepare('SELECT * FROM reminders').get();
assert.deepEqual(JSON.parse(row().times),[future]);
const original=globalThis.fetch;
let sent=0;
globalThis.fetch=async request=>{
    assert.equal(request.url,subscription.endpoint);
    assert.equal(request.redirect,'manual');
    assert.equal(request.method,'POST');
    assert.match(request.headers.get('Authorization'),/^vapid t=/);
    assert.equal((await request.arrayBuffer()).byteLength,0);
    sent++;
    return new Response(null,{status:201});
};
try{
    await worker.scheduled({},env);
    assert.equal(sent,0);
    db.exec('UPDATE reminders SET due='+(Date.now()-500));
    await worker.scheduled({},env);
    assert.equal(sent,1);
    const report=await (await req('status',{subscription})).json();
    assert.equal(report.code,201);
    assert.equal(report.active,true);
    const past=Date.now()-10000;
    db.prepare('UPDATE reminders SET times=?,due=?').run(JSON.stringify([past,future]),past);
    await req('save',payload);
    assert.equal(row().due,past);
    for(const [result,expected] of [[302,302],[0,-4]]){
        globalThis.fetch=async()=>{if(!result)throw new TypeError('network');return new Response(null,{status:result})};
        await worker.scheduled({},env);
        assert.equal((await (await req('status',{subscription})).json()).code,expected);
        assert.equal(row().due,past);
        db.exec('UPDATE reminders SET lease=0');
    }
    globalThis.fetch=async()=>new Response(null,{status:410});
    await worker.scheduled({},env);
    assert.equal(row(),undefined);
    assert.equal((await (await req('status',{subscription})).json()).code,410);
    await req('save',payload);
    assert.equal(row().due,future);
    assert.equal((await req('remove',{subscription})).status,204);
    assert.equal(row(),undefined);
    env.FEED_ENABLED='1';
    let items=[{id:'baseline',title:'Old'}],version='3.0';
    globalThis.fetch=async url=>Response.json(url.endsWith('news.json')?items:{version});
    const poll=async()=>{db.exec("DELETE FROM delivery WHERE id='poll'");await worker.scheduled({},env)};
    const save=topics=>req('save',{subscription,times:[],topics});
    const choices={news:720,event:780,version:1080};
    const queued=()=>db.prepare('SELECT kind FROM topics WHERE due IS NOT NULL ORDER BY kind').all().map(r=>r.kind);
    assert.equal((await save({event:1440})).status,400);
    assert.equal((await save(choices)).status,204);
    await poll();
    assert.deepEqual(queued(),[]);
    items.unshift({id:'new',title:'Заметка'},{id:'new2',title:'Форум'});
    version='3.1';
    await poll();
    assert.deepEqual(queued(),['event','news','version']);
    await save({version:1080});
    assert.deepEqual(queued(),['version']);
    db.exec('UPDATE topics SET due='+(Date.now()-1000));
    globalThis.fetch=async()=>new Response(null,{status:201});
    await worker.scheduled({},env);
    assert.equal((await (await req('status',{subscription})).json()).kind,'version');
    assert.deepEqual(queued(),[]);
    await req('remove',{subscription});
    assert.equal(db.prepare('SELECT count(*) AS n FROM topics').get().n,0);
    await save(choices);
    db.exec(`UPDATE feeds SET value='4.0' WHERE name='version';
        UPDATE feeds SET value='["2026-12-17-aa-4-0"]' WHERE name='news';
        INSERT INTO topics(id,kind,url,minute) VALUES ('b','news','https://fcm.googleapis.com/fcm/send/b',0),('c','event','https://fcm.googleapis.com/fcm/send/c',0),('d','version','https://fcm.googleapis.com/fcm/send/d',0)`);
    const broadcasts=new Set(),clock=Date.now;
    Date.now=()=>Date.parse('2026-12-17T11:30Z');
    db.exec("UPDATE delivery SET stamp="+Date.now()+" WHERE id='poll'");
    globalThis.fetch=async r=>{assert(!broadcasts.has(r.url));broadcasts.add(r.url);return new Response(null,{status:201})};
    try{await worker.scheduled({},env);await worker.scheduled({},env)}finally{Date.now=clock}
    assert.equal(broadcasts.size,3);
    assert.equal(db.prepare('SELECT count(*) n FROM release40 WHERE state=201').get().n,3);
    assert(!broadcasts.has('https://fcm.googleapis.com/fcm/send/c'));
}finally{globalThis.fetch=original;db.close()}
console.log('Web Push: subscription, clock, mocked delivery and removal OK');
