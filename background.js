// Set to an HTTPS origin after deploying push/server.cjs. No traffic until opt-in.
const Background=(()=>{
    const origin='';
    const words={
        ru:['Фоновые напоминания','Сервер ещё не подключён','Включить','Отключить','Избранные собрания и юбилеи. На сервер передаются подписка, язык и время уведомлений. На экране — нейтральный текст.','Уведомления недоступны. Проверьте разрешение и подключение.','Нет связи с сервером. Расписание могло не обновиться.'],
        kz:['Фондық еске салулар','Сервер әлі қосылмаған','Қосу','Өшіру','Таңдаулы жиналыстар мен мерейтойлар. Серверге жазылым, тіл және хабарландыру уақыты жіберіледі. Экранда бейтарап мәтін көрсетіледі.','Рұқсат пен байланысты тексеріңіз.','Сервермен байланыс жоқ. Кесте жаңармауы мүмкін.'],
        en:['Background reminders','Server not connected yet','Enable','Disable','Favourite meetings and milestones. Sends subscription, language and notification times to the server. Neutral alert text.','Check notification permission and connectivity.','Offline. Schedule may be outdated.']
    };
    let pending,last='',busy=false,lang='ru',retry=0;
    const key='aa_push_enabled';
    async function request(path,options) {
        const res=await fetch(origin+path,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000),...options});
        if(!res.ok)throw Error('Push unavailable');
        return res;
    }
    async function sync(action) {
        if(busy)return;
        busy=true;
        const btn=document.querySelector('#push-box button');
        btn.disabled=true;
        let sub;
        try {
            if(action==='enable' && await Notification.requestPermission()!=='granted')throw Error();
            const registration=await navigator.serviceWorker.getRegistration();
            const manager=registration.pushManager;
            sub=await manager.getSubscription();
            if(action==='disable'){
                if(sub && !(await sub.unsubscribe()))throw Error();
                localStorage.removeItem(key);last='';
                if(sub)await request('/remove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription:sub})});
            } else {
                if(!sub && action==='enable'){
                    const pub=await (await request('/key')).text();
                    const bin=atob(pub.replace(/-/g,'+').replace(/_/g,'/'));
                    sub=await manager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(bin,c=>c.charCodeAt(0))});
                }
                if(!sub){localStorage.removeItem(key);throw Error()}
                const snapshot=pending;
                await request('/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription:sub,...JSON.parse(snapshot)})});
                localStorage.setItem(key,'1');last=snapshot;
                retry=Date.now()+86400000;
            }
            document.querySelector('#push-box small').textContent='';
        }catch{
            retry=Date.now()+60000;
            document.querySelector('#push-box small').textContent=words[lang][action==='enable'?5:6];
        }finally{
            busy=false;btn.disabled=false;btn.textContent=words[lang][localStorage.getItem(key)?3:2];
        }
    }
    function update(language,slots,before,dates) {
        lang=language;
        const t=words[lang],box=document.getElementById('push-box');
        if(!box)return;
        if(!origin){box.textContent=t[0]+' · '+t[1];return}
        if(!box.children.length)box.innerHTML='<strong></strong><p></p><button type="button" class="feature-primary"></button><small role="status"></small>';
        box.querySelector('strong').textContent=t[0];
        box.querySelector('p').textContent=t[4];
        const btn=box.querySelector('button');
        btn.textContent=t[localStorage.getItem(key)?3:2];
        btn.onclick=()=>sync(localStorage.getItem(key)?'disable':'enable');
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
        if(localStorage.getItem(key) && ((changed && pending!==last)||Date.now()>=retry))sync('refresh');
    }
    return {update};
})();