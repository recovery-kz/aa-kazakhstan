// Set to an HTTPS origin after deploying push/server.cjs. No traffic until opt-in.
const Background=(()=>{
    const origin='https://royal-reminders.shipulin-s-a-328.workers.dev';
    const words={
        ru:['Фоновые напоминания','Сервер ещё не подключён','Включить','Отключить','Избранные собрания и юбилеи. Сервис получает данные подписки и время напоминаний. На экране — нейтральный текст.','Уведомления недоступны. Проверьте разрешение и подключение.','Нет связи с сервером. Расписание могло не обновиться.'],
        kz:['Фондық еске салулар','Сервер әлі қосылмаған','Қосу','Өшіру','Таңдаулы жиналыстар мен мерейтойлар. Серверге жазылым және хабарландыру уақыты жіберіледі. Экранда бейтарап мәтін көрсетіледі.','Рұқсат пен байланысты тексеріңіз.','Сервермен байланыс жоқ. Кесте жаңармауы мүмкін.'],
        en:['Background reminders','Server not connected yet','Enable','Disable','Favourite meetings and milestones. Sends subscription and notification times to the server. Neutral alert text.','Check notification permission and connectivity.','Offline. Schedule may be outdated.']
    };
    const categories=['meeting','award','morning','evening','news','event','version'];
    const copy={
        ru:['Избранные собрания','Юбилеи трезвости','Ежедневные размышления','Вечерний итог дня','Новые публикации','Новые мероприятия','Новая версия приложения','Время на телефоне. Для собраний действует «Напоминать заранее». Новости, анонсы мероприятий и обновления отправляются сразу после обнаружения. Проверяем публикации каждую минуту. Сервис получает время, подписку и выбранные категории публикаций.','Настройки сохранены','Нажмите «Включить», чтобы получать уведомления.'],
        kz:['Таңдаулы жиналыстар','Сергектік мерейтойлары','Күнделікті ойлар','Күн қорытындысы','Жаңа жазбалар','Жаңа іс-шаралар','Қолданбаның жаңа нұсқасы','Телефон уақыты. Жиналыстарға алдын ала еске салу қолданылады. Жаңалықтар, іс-шаралар туралы хабарландырулар мен жаңартулар анықталған бойда жіберіледі. Жарияланымдар әр минут сайын тексеріледі. Сервиске уақыт, жазылым және жарияланым санаттары жіберіледі.','Баптаулар сақталды','Хабарландыру алу үшін «Қосу» түймесін басыңыз.'],
        en:['Favourite meetings','Sobriety milestones','Daily reflections','Evening review','New posts','New events','App updates','Device time. Meetings use your advance notice setting. News, event announcements and updates are sent as soon as detected. We check every minute. The service receives your subscription, times and selected publication categories.','Settings saved','Tap Enable to receive reminders.']
    };
    const defaults=['','09:00','08:00','21:00'];
    const validTime=s=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
    const prefs=categories.map((name,i)=>{
        let saved;
        try{saved=JSON.parse(localStorage.getItem('reminder_pref_'+name))}catch{}
        let initial=i<2;
        if(i===0&&!saved){
            try{
                const old=JSON.parse(localStorage.getItem('aa_internal_notification_settings_v1')||'{}');
                initial=old.master!==false && old.favorites!==false;
                localStorage.setItem('reminder_pref_meeting',JSON.stringify({on:initial}));
            }catch{}
        }
        return {on:saved?.on??initial,time:validTime(saved?.time)?saved.time:defaults[i]};
    });
    let rerender;
    function controls(box){
        const labels=copy[lang];
        let list=box.querySelector('.push-choices');
        if(list?.lang===lang)return;
        list?.remove();
        list=document.createElement('div');list.className='push-choices';list.lang=lang;
        box.querySelector('p').after(list);
        categories.forEach((name,i)=>{
            const row=document.createElement('div'),pref=prefs[i];
            row.innerHTML='<label><input type="checkbox"> '+labels[i]+'</label>'+(i>0&&i<4?'<input type="time">':'');
            const [toggle,time]=row.querySelectorAll('input');
            toggle.checked=pref.on;
            if(time){time.value=pref.time;time.disabled=!pref.on;time.setAttribute('aria-label',labels[i])}
            const save=()=>{
                pref.on=toggle.checked;
                if(time){
                    if(validTime(time.value))pref.time=time.value;
                    time.value=pref.time;time.disabled=!pref.on;
                }
                localStorage.setItem('reminder_pref_'+name,JSON.stringify(pref));
                box.querySelector('small').textContent=enabled()?'…':labels[9];
                rerender();
                if(enabled()&&!busy)sync('settings');
            };
            toggle.onchange=save;if(time)time.onchange=save;
            list.append(row);
        });
    }
    function atTime(date,time){
        const at=new Date(date),[h,m]=time.split(':').map(Number);
        at.setHours(h,m,0,0);return +at;
    }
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
                const {times,topics,local}=JSON.parse(snapshot);
                if(action==='test')testAt=Date.now()+12000;
                if(testAt>Date.now())times.push(testAt);
                const cache=await caches.open('reminder-locale');
                await cache.put('./reminder-language',new Response(lang));
                const payload=origin.endsWith('.workers.dev')
                    ? {subscription:{endpoint:sub.endpoint,keys:{auth:sub.toJSON().keys.auth}},times,topics}
                    : {subscription:sub,lang,times};
                await request('/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
                await cache.put('./reminder-plan',new Response(JSON.stringify({local,topics:Object.keys(topics).length>0})));
                if(action==='test')localStorage.setItem('reminder_test_at',String(testAt));
                localStorage.setItem(key,'1');last=snapshot;
                retry=Date.now()+86400000;
            }
            if(action!=='refresh'||document.querySelector('#push-box small').textContent==='…')document.querySelector('#push-box small').textContent=action==='test'?checks[lang][9]:action==='disable'?'':copy[lang][8];
            return true;
        }catch{
            if(action==='test')testAt=0;
            last='';
            retry=Date.now()+60000;
            document.querySelector('#push-box small').textContent=words[lang][action==='enable'?5:6];
        }finally{
            busy=false;
            if(enabled() && last && last!==pending)queueMicrotask(()=>sync('settings'));
            btn.disabled=test.disabled=false;test.hidden=document.querySelector("#push-box .push-status").hidden=!enabled();btn.textContent=words[lang][localStorage.getItem(key)?3:2];
        }
    }
    function update(language,slots,before,dates) {
        lang=language;
        const t=words[lang],box=document.getElementById('push-box');
        if(!box)return;
        if(!origin){box.textContent=t[0]+' · '+t[1];return}
        if(!box.children.length)box.innerHTML='<strong></strong><p></p><button type="button" class="feature-primary"></button><button type="button" class="feature-secondary test-push" hidden></button><button type="button" class="feature-secondary push-status" hidden></button><small style="display:block;margin-top:10px" role="status"></small>';
        box.querySelector('strong').textContent=t[0];
        box.querySelector('p').textContent=copy[lang][7];
        rerender=()=>update(language,slots,before,dates);
        controls(box);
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
        if(!enabled()&&!busy){
            btn.onclick=()=>{busy=true;try{rerender()}finally{busy=false}sync('enable')};
            return;
        }
        const local={},topics={},times=new Set(),now=Date.now(),clock=AA_SCHEDULE.clock();
        if(prefs[0].on)for(let i=0;i<=90;i++)for(const slot of slots){
            if(slot.d!==(clock.weekday+i)%7)continue;
            const at=+AA_SCHEDULE.instant(clock.year,clock.month,clock.day+i,slot.s)-before*60000;
            if(at>now)times.add(at);
        }
        if(prefs[1].on)for(const m of dates){
            const at=Math.max(+m.at,atTime(m.at,prefs[1].time));
            if(at>now && at<now+366*86400000){times.add(at);local[at]='award'}
        }
        for(const i of [2,3])if(prefs[i].on){
            const day=new Date(now);
            for(let d=0;d<=180;d++){
                const at=atTime(day,prefs[i].time);
                if(at>now){times.add(at);local[at]=categories[i]}
                day.setDate(day.getDate()+1);
            }
        }
        for(const i of [4,5,6])if(prefs[i].on){
            // Presence means opt-in. Zero keeps older Worker builds compatible.
            topics[categories[i]]=0;
        }
        const next=JSON.stringify({lang,topics,local,times:[...times].sort((a,b)=>a-b)});
        const changed=pending!==next;
        pending=next;
        if(enabled() && (Date.now()>=retry || (pending!==last && (changed || last))))sync('refresh');
    }
    async function allowNews(){
        if(!rerender||busy||!window.Notification||!navigator.serviceWorker||!window.PushManager)return false;
        const prior=prefs.map(p=>p.on),active=enabled();
        prefs.forEach((p,i)=>p.on=i===4||i===6||(active&&prior[i]));
        busy=true;
        try{rerender()}finally{busy=false}
        const ok=await sync('enable');
        prefs.forEach((p,i)=>{
            if(ok)localStorage.setItem('reminder_pref_'+categories[i],JSON.stringify(p));
            else p.on=prior[i];
        });
        document.querySelector('#push-box .push-choices')?.remove();
        busy=true;
        try{rerender()}finally{busy=false}
        return ok;
    }
    return {update,allowNews,subscribed:()=>enabled()&&window.Notification?.permission==='granted'&&(prefs[4].on||prefs[6].on)};
})();