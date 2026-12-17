// Проверка новых разделов: «Я здесь впервые», «Я родственник», «Рядом»,
// фильтры «Женские»/«Қазақша», вечерний итог дня, годовщины и PIN-код.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const groups=JSON.parse(fs.readFileSync(path.join(__dirname,'..','groups.json'),'utf8'));
(async()=>{
await import('./push.mjs');
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
let page;
try{
const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},timezoneId:'Asia/Almaty',acceptDownloads:true,permissions:['geolocation'],geolocation:{latitude:43.2389,longitude:76.8897}});
await context.route(/gc\.zgo\.at|goatcounter\.com/,route=>route.abort());
page=await context.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>localStorage.setItem('aa_coachmarks_v2',JSON.stringify({swipe:true,favorite:true})));
await page.goto(process.env.APP_URL||'http://127.0.0.1:8080');
await page.locator('#app-splash').waitFor({state:'detached'}).catch(()=>{});
const dismiss=async()=>{for(const s of ['#whats-new-close','#install-close','#coachmark-close'])if(await page.locator(s).isVisible())await page.locator(s).click();};
await page.waitForTimeout(1500);
assert.equal(await page.locator('#release-push').innerText(),'Разрешить уведомления');
await dismiss();

await page.locator('#btn-p').click();
await page.locator('#btn-settings-head').click();
await page.locator('#push-box .push-choices').waitFor({state:'visible'});
await page.locator('.feedback-stars input').nth(3).check();
assert.equal(await page.locator('.feedback-stars .chosen').count(),4);
await page.locator('#feedback-text').fill('Тест & ☀');
const draft=await page.evaluate(()=>{
    const previous=window.open;
    let result;
    try{
        window.open=url=>{result=url};
        document.querySelector('#feedback-send').click();
    }finally{window.open=previous}
    return result;
});
assert.equal(new URL(draft).pathname,'/77051871335');
assert.equal(new URL(draft).host,'wa.me');
assert(new URL(draft).searchParams.get('text').includes('4/5'));
assert(new URL(draft).searchParams.get('text').endsWith('Тест & ☀'));
await page.locator('#feedback-reset').click();
assert.equal(await page.locator('.feedback-stars .chosen').count(),0);
await page.locator('#btn-settings-head').click();
await page.locator('#btn-c').click();
const options=page.locator('.push-choices input[type=checkbox]');
assert.equal(await options.count(),7);
assert.equal(await page.locator('.push-choices input[type=time]').count(),3);
for(const i of [4,5,6]){
    const input=options.nth(i);
    assert.equal(await input.evaluate(el=>el.closest('div').querySelector('input[type=time]')===null),true);
    await input.evaluate(el=>el.click());
    assert(await input.isChecked());
    await input.evaluate(el=>el.click());
}
assert.equal(await options.nth(2).isChecked(),false);
await options.nth(2).evaluate(el=>el.click());
assert.equal(await page.locator('.push-choices input[type=time]').nth(1).isDisabled(),false);
await options.nth(2).evaluate(el=>el.click());
assert.equal(await page.locator('#settings-version-value').textContent(),'4.0');
await page.locator('#btn-n.unread-post').click();
const release=page.locator('.news-card').first();
await release.locator('.release-guide').waitFor();
assert((await release.locator('.news-title').innerText()).includes('4.0'));
assert.equal(await page.locator('#btn-n.unread-post').count(),0);
assert.equal(await release.locator('details').count(),9);
await release.locator('summary').first().click();
await release.locator('[data-release-open="0"]').click();
await page.locator('#newcomer-modal').waitFor({state:'visible'});
await page.locator('#newcomer-close').click();
// «Я здесь впервые»
await page.locator('#open-newcomer').click();
assert(await page.locator('#newcomer-modal').isVisible());
assert((await page.locator('#newcomer-body').innerText()).includes('Открытые и закрытые'));
assert.equal(await page.locator('#self-test').count(),1,'self-test shown');
await page.locator('[data-newcomer-go="today"]').click();
assert(await page.locator('#tab-groups').isVisible());
assert.equal(await page.locator('#todayFilter').getAttribute('aria-pressed'),'true');
await page.locator('#todayFilter').click();

// «Я родственник»
await page.locator('#btn-c').click();
await page.locator('#open-relatives').click();
assert.equal(await page.locator('#relatives-body a[href^="https://wa.me/"]').getAttribute('href'),'https://wa.me/77027124764');
assert(await page.locator('#relatives-body a[href="mailto:kso@al-anon.kz"]').count()===1);
await page.locator('#relatives-close').click();

// Фильтры
await page.locator('#btn-g').click();
await page.locator('#group-filter-women').click();
assert.equal(await page.locator('.group-card').count(),groups.filter(g=>g.f).length);
await page.locator('#group-filter-kazakh').click();
assert.equal(await page.locator('.group-card').count(),groups.filter(g=>g.k).length);
await page.locator('#group-filter-nearby').click();
await page.locator('.nearby-banner').filter({hasText:/6|\d+ из/}).first().waitFor();
assert.equal(await page.locator('.group-card').count(),groups.filter(g=>!g.online).length);
const km=(await page.locator('.distance-chip').allTextContents()).map(t=>{const v=parseFloat(t.replace(/[^\d,.]/g,'').replace(',','.'));return /км/.test(t)?v:v/1000;});
assert.equal(km.length,groups.filter(g=>Array.isArray(g.ll)).length);
assert.deepEqual(km,[...km].sort((a,b)=>a-b),'groups sorted by distance');
assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>/geo|position|location/i.test(k)).length),0,'location is not stored');

// Тест «12 вопросов» по одному вопросу (подставляем вопросы-заглушки)
await page.route(/features-text\.js/,async route=>{const r=await route.fetch();route.fulfill({response:r,body:(await r.text())+"\nwindow.AA_SELF_TEST.ru=Array.from({length:12},(_,i)=>'Тестовый вопрос '+(i+1)+'?');"});});
await page.reload();await page.waitForTimeout(1500);await dismiss();
await page.locator('#open-newcomer').click();
await page.locator('[data-test="start"]').click();
assert.match(await page.locator('.test-counter').innerText(),/вопрос 1 из 12/i);
assert((await page.locator('.test-question').innerText()).includes('Тестовый вопрос 1'));
for(let i=0;i<12;i++){await page.locator(i<5?'[data-test="yes"]':'[data-test="no"]').click();await page.waitForTimeout(260);}
assert((await page.locator('.test-result-score').innerText()).includes('5 из 12'));
assert(await page.locator('.test-result.likely').count()===1);
await page.locator('[data-test="restart"]').click();
await page.locator('[data-test="no"]').click();await page.waitForTimeout(260);
await page.locator('[data-test="back"]').click();
assert((await page.locator('.test-question').innerText()).includes('Тестовый вопрос 1'));
await page.locator('#newcomer-close').click();
await page.unroute(/features-text\.js/);

// Годовщина ровно год назад
const d=new Date();d.setFullYear(d.getFullYear()-1);
const iso=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
await page.locator('#btn-c').click();
await page.locator('#date-input').fill(iso);await page.locator('#date-input').dispatchEvent('change');
assert((await page.locator('#anniversary-card').innerText()).includes('1 год'));
// Actual mobile gallery, localised obverse, prayer and PNG at each language.
await page.emulateMedia({reducedMotion:'reduce'});
for(const [lang,word,color] of [['en','UNITY','1'],['kz','БІРЛІК','3'],['ru','ЕДИНСТВО','0']]){
    await page.locator('#l-'+lang).click();
    await page.locator('#btn-p').click();
    await page.evaluate(()=>{
        window.lines=[];
        const proto=CanvasRenderingContext2D.prototype;
        if(!window.realFill){
            window.realFill=proto.fillText;
            proto.fillText=function(...args){window.lines.push(args[0]);return window.realFill.apply(this,args)};
        }
    });
    await page.locator('#awards-open').click();
    const gallery=page.locator('.award-view');
    await gallery.locator('select').selectOption(color);
    await page.waitForFunction(()=>document.querySelector('.award-view .save')?.disabled===false);
    assert(await page.evaluate(w=>window.lines.includes(w)&&window.lines.includes('I'),word));
    await gallery.locator('canvas').first().screenshot({path:'test-results/royal-'+lang+'.png'});
    await gallery.locator('.flip').click();
    await page.waitForFunction(()=>!document.querySelector('.award-view .save').disabled);
    assert(await page.evaluate(l=>window.lines.join(' ').includes(window.AA_I18N[l].prayer.replace(/\s+/g,' ')),lang));
    const download=page.waitForEvent('download');
    await gallery.locator('.save').click();
    assert.equal((await download).suggestedFilename(),'card.png');
    await gallery.locator('.dismiss').click();
    await page.locator('#btn-c').click();
}
await page.locator('[data-anniversary="close"]').click();
assert(!await page.locator('#anniversary-card').isVisible());

// Вечерний итог дня
await page.locator('#btn-p').click();
await page.locator('#btn-journal-head').click();
await page.locator('[data-journal-q="0"]').fill('Позвонил спонсору');
await page.locator('#journal-save').click();
assert.equal(JSON.parse(await page.evaluate(()=>localStorage.getItem('aa_journal_v1')))[0].answers[0],'Позвонил спонсору');
const dl=page.waitForEvent('download');await page.locator('#journal-reminder-add').click();
const ics=fs.readFileSync(await (await dl).path(),'utf8');
assert(ics.includes('RRULE:FREQ=DAILY'));
assert(!/SUMMARY:.*(АА|AA)/.test(ics),'reminder title is neutral');
await page.locator('#btn-journal-head').click();

// PIN-код
await page.locator('#btn-settings-head').click();
await page.locator('[data-privacy="enable"]').click();
const press=async pin=>{for(const k of pin)await page.locator(`[data-pin-key="${k}"]`).click();await page.waitForTimeout(250);};
await press('1234');await press('1234');
assert(!await page.locator('#pin-modal').isVisible());
assert(!(await page.evaluate(()=>localStorage.getItem('aa_pin_v1'))).includes('1234'),'PIN is stored only as a hash');
await page.reload();await page.waitForTimeout(1500);await dismiss();
assert(await page.locator('#counter-lock').isVisible());
await page.locator('#btn-p').click();
await page.locator('#btn-nt-head').click();
assert(await page.locator('#pin-modal').isVisible());
assert(!await page.locator('#acc-notes').isVisible());
await press('0000');
assert.equal(await page.locator('#pin-error').innerText(),'Неверный PIN-код');
await press('1234');
assert(await page.locator('#acc-notes').isVisible());
// Сброс PIN удаляет только личные данные
await page.reload();await page.waitForTimeout(1500);await dismiss();
await page.locator('#counter-lock').click();
await page.locator('#pin-forgot').click();
await page.locator('#pin-reset-confirm').click();
const left=await page.evaluate(()=>({pin:localStorage.getItem('aa_pin_v1'),sober:localStorage.getItem('aa_sober_v3'),journal:localStorage.getItem('aa_journal_v1'),lang:localStorage.getItem('aa_lang')}));
assert.equal(left.pin,null);assert.equal(left.sober,null);assert.equal(left.journal,null);
assert(await page.locator('#counter-empty').isVisible());

// Три языка
for(const lang of ['kz','en','ru']){await page.locator(`#l-${lang}`).click();assert((await page.locator('#newcomer-tile-text').innerText()).length>3);}
assert.equal(new Set(groups.map(g=>g.shareId)).size,groups.length);
assert(groups.every(g=>/^g[0-9]+$/.test(g.shareId)));
await page.evaluate(()=>{
    Object.defineProperty(navigator,'canShare',{configurable:true,value:payload=>payload.files?.length===1});
    Object.defineProperty(navigator,'share',{configurable:true,value:async payload=>{window.payload=payload}});
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async url=>{window.copied=url}}});
});
const checkLink=async(selector,kind,id)=>{
    const button=page.locator(selector);
    await button.click();
    const code=kind==='news'?'n40':'g012';
    const expected='https://recovery-kz.github.io/aa-kazakhstan/p/'+code+'.html';
    await page.locator('#share-link').click();
    assert.deepEqual(await page.evaluate(()=>window.payload),{url:expected});
    await page.locator('#share-file').click({timeout:5000});
    assert.deepEqual(await page.evaluate(()=>[window.payload.files[0].type,window.payload.text]),['image/jpeg',expected]);
    assert.equal(await page.locator('#save-picture').getAttribute('download'),code+'.jpg');
    await page.locator('#copy-link').click();
    const url=await page.evaluate(()=>window.copied);
    assert.equal(url,expected);
    await page.locator('#share-modal .feature-close').click();
    const fresh=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
    await fresh.route(/gc\.zgo\.at|goatcounter\.com/,r=>r.abort());
    const target=await fresh.newPage();
    const html=fs.readFileSync(path.join(__dirname,'..','p',code+'.html'),'utf8');
    assert(html.includes('property="og:image" content="https://recovery-kz.github.io/aa-kazakhstan/p/'+code+'.jpg"'));
    assert(html.includes('property="og:url" content="'+expected+'"'));
    if(kind==='group')assert(!/zoom|tel:|\+7/i.test(html));
    await target.goto((process.env.APP_URL||'http://127.0.0.1:8080')+'/p/'+new URL(url).pathname.split('/').pop());
    const card=target.locator('.content-section.active .linked-card');
    await card.waitFor({timeout:8000});
    assert.equal(await card.getAttribute('data-link-id'),id);
    await target.waitForTimeout(1100);
    assert.equal(await target.locator('#whats-new-modal.open').count(),0);
    await target.evaluate(k=>location.hash=k+'/deleted-record',kind);
    await target.locator('.content-section.active .link-unavailable').waitFor({timeout:4000});
    await fresh.close();
};
await page.locator('#btn-n').click();
await checkLink('[data-share-news="2026-12-17-aa-4-0"]','news','2026-12-17-aa-4-0');
await page.locator('#btn-g').click();
await page.evaluate(()=>location.hash='group/g012');
await checkLink('[data-link-id="g012"] [data-group-action="share"]','group','g012');
assert.deepEqual(errors,[]);
console.log('OK: newcomer, relatives, nearby, women/kazakh filters, anniversary, evening review, PIN lock/reset, languages');
}catch(error){if(page)await page.screenshot({path:'test-results/new-features-failure.png',fullPage:true}).catch(()=>{});console.error(error);process.exitCode=1;}
finally{await browser.close();}
})();
