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
}finally{globalThis.fetch=original;db.close()}
console.log('Web Push: subscription, clock, mocked delivery and removal OK');
