// Set to an HTTPS origin after deploying push/server.cjs. No traffic until opt-in.
const Background=(()=>{
    const origin='https://royal-reminders.shipulin-s-a-328.workers.dev';
    const words={
        ru:['Фоновые напоминания','Сервер ещё не подключён','Включить','Отключить','Избранные собрания и юбилеи. Сервис получает данные подписки и время напоминаний. На экране — нейтральный текст.','Уведомления недоступны. Проверьте разрешение и подключение.','Нет связи с сервером. Расписание могло не обновиться.'],
        kz:['Фондық еске салулар','Сервер әлі қосылмаған','Қосу','Өшіру','Таңдаулы жиналыстар мен мерейтойлар. Серверге жазылым және хабарландыру уақыты жіберіледі. Экранда бейтарап мәтін көрсетіледі.','Рұқсат пен байланысты тексеріңіз.','Сервермен байланыс жоқ. Кесте жаңармауы мүмкін.'],
        en:['Background reminders','Server not connected yet','Enable','Disable','Favourite meetings and milestones. Sends subscription and notification times to the server. Neutral alert text.','Check notification permission and connectivity.','Offline. Schedule may be outdated.']
    };
    let pending,last='',busy=false,lang='ru',retry=0;
    const key='aa_push_enabled';
    const checks={
        ru:['Проверить сейчас','Показать результат','Ожидает отправки','Телефон получил push, уведомление передано системе','Служба приняла push. Телефон пока не подтвердил получение','Ошибка доставки','Планировщик не отвечает','Нет активной подписки. Включите уведомления заново','Тест ещё не запускался','Тест поставлен в очередь. Закройте приложение и через 2 минуты проверьте результат.','Телефон получил push, но показ уведомления не удался'],
        en:['Test now','Show result','Waiting to send','Push received and passed to the system','Push accepted, device receipt not confirmed','Delivery error','Scheduler unavailable','Please enable notifications again','No test yet','Queued. Close the app and check in 2 minutes.','Push received but display failed'],
        kz:['Қазір тексеру','Нәтижені көру','Жіберуді күтуде','Телефон хабарламаны алып, жүйеге жіберді','Қызмет қабылдады. Телефон әлі растаған жоқ','Жеткізу қатесі','Жоспарлаушы жауап бермейді','Хабарландыруларды қайта қосыңыз','Сынақ әлі басталған жоқ','Кезекте. Қолданбаны жауып, 2 минуттан кейін тексеріңіз.','Хабарлама келді, бірақ көрсетілмеді']
    };
    async function report(){
        const t=checks[lang],label=document.querySelector('#push-box small');
        label.textContent='…';
        try{
            if(!testAt){label.textContent=t[8];return}
            const cache=await caches.open('reminder-locale');
            const receipt=await (await cache.match('./push-receipt'))?.json();
            if(receipt?.at>=testAt){label.textContent=t[receipt.ok?3:10];return}
            const sub=await (await navigator.serviceWorker.ready).pushManager.getSubscription();
            if(!sub){label.textContent=t[7];return}
            const subscription={endpoint:sub.endpoint,keys:{auth:sub.toJSON().keys.auth}};
            const status=await (await request('/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription})})).json();
            const {stamp,code,active}=status;
            label.textContent=stamp>=testAt
              ? (code>=200 && code<300?t[4]:t[5])+' ('+code+')'
              : !active?t[6]:Date.now()>testAt+300000?t[5]+' (timeout)':t[2];
        }catch{label.textContent=words[lang][6]}
    }
    let testAt=Number(localStorage.getItem('reminder_test_at'))||0;
    const enabled=()=>localStorage.getItem(key)==='1';
    async function request(path,options) {
        const res=await fetch(origin+path,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000),...options});
        if(!res.ok)throw Error('Push unavailable');
        return res;
    }
    async function sync(action) {
        if(busy)return;
        busy=true;
        const btn=document.querySelector('#push-box button');
        const test=document.querySelector('#push-box .test-push');
        btn.disabled=test.disabled=true;
        let sub;
        try {
            if(action==='enable' && await Notification.requestPermission()!=='granted')throw Error();
            const registration=await navigator.serviceWorker.getRegistration();
            if(!registration)throw Error("No service worker");
            const manager=registration.pushManager;
            sub=await manager.getSubscription();
            if(action==='disable'){
                const saved=sub && {endpoint:sub.endpoint,keys:{auth:sub.toJSON().keys.auth}};
                if(sub && !(await sub.unsubscribe()))throw Error();
                localStorage.removeItem(key);last='';testAt=0;localStorage.removeItem('reminder_test_at');
                if(sub)await request('/remove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription:saved})});
            } else {
                if(!sub && action==='enable'){
                    const pub=await (await request('/key')).text();
                    const bin=atob(pub.replace(/-/g,'+').replace(/_/g,'/'));
                    sub=await manager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(bin,c=>c.charCodeAt(0))});
                }
                if(!sub){localStorage.removeItem(key);throw Error()}
                const snapshot=pending;
                const {times}=JSON.parse(snapshot);
                if(action==='test')testAt=Date.now()+12000;
                if(testAt>Date.now())times.push(testAt);
                const cache=await caches.open('reminder-locale');
                await cache.put('./reminder-language',new Response(lang));
                const payload=origin.endsWith('.workers.dev')
                    ? {subscription:{endpoint:sub.endpoint,keys:{auth:sub.toJSON().keys.auth}},times}
                    : {subscription:sub,lang,times};
                await request('/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
                if(action==='test')localStorage.setItem('reminder_test_at',String(testAt));
                localStorage.setItem(key,'1');last=snapshot;
                retry=Date.now()+86400000;
            }
            if(action!=='refresh')document.querySelector('#push-box small').textContent=action==='test'?checks[lang][9]:'';
        }catch{
            if(action==='test')testAt=0;
            last='';
            retry=Date.now()+60000;
            document.querySelector('#push-box small').textContent=words[lang][action==='enable'?5:6];
        }finally{
            busy=false;btn.disabled=test.disabled=false;test.hidden=document.querySelector("#push-box .push-status").hidden=!enabled();btn.textContent=words[lang][localStorage.getItem(key)?3:2];
        }
    }
    function update(language,slots,before,dates) {
        lang=language;
        const t=words[lang],box=document.getElementById('push-box');
        if(!box)return;
        if(!origin){box.textContent=t[0]+' · '+t[1];return}
        if(!box.children.length)box.innerHTML='<strong></strong><p></p><button type="button" class="feature-primary"></button><button type="button" class="feature-secondary test-push" hidden></button><button type="button" class="feature-secondary push-status" hidden></button><small style="display:block;margin-top:10px" role="status"></small>';
        box.querySelector('strong').textContent=t[0];
        box.querySelector('p').textContent=t[4];
        const btn=box.querySelector('button'),test=box.querySelector('.test-push');
        test.hidden=!enabled();test.textContent=checks[lang][0];
        const status=box.querySelector('.push-status');
        status.textContent=checks[lang][1];status.hidden=!enabled();status.onclick=report;
        test.onclick=()=>sync('test');
        btn.textContent=t[localStorage.getItem(key)?3:2];
        btn.onclick=()=>sync(localStorage.getItem(key)?'disable':'enable');
        
        if(!enabled() && !busy && !(window.Notification && navigator.serviceWorker && window.PushManager)){
            btn.disabled=true;box.querySelector('small').textContent=t[5];return;
        }
        const times=new Set(),now=Date.now(),clock=AA_SCHEDULE.clock();
        for(let i=0;i<=90;i++)for(const slot of slots){
            if(slot.d!==(clock.weekday+i)%7)continue;
            const at=+AA_SCHEDULE.instant(clock.year,clock.month,clock.day+i,slot.s)-before*60000;
            if(at>now)times.add(at);
        }
        for(const m of dates) {
            const at=new Date(m.at);
            if(at.getHours()<9)at.setHours(9,0,0,0);
            if(+at>now && +at<now+366*86400000)times.add(+at);
        }
        const next=JSON.stringify({lang,times:[...times].sort((a,b)=>a-b)});
        const changed=pending!==next;
        pending=next;
        if(enabled() && (Date.now()>=retry || (pending!==last && (changed || last))))sync('refresh');
    }
    return {update};
})();