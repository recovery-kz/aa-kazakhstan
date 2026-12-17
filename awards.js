(() => {
'use strict';
const DAY = 86400000;
function timeline(date, time='', now=new Date()) {
    const start = new Date(date+'T'+(time||'00:00'));
    if (!date || !Number.isFinite(+start)) return [];
    const y=start.getFullYear(), m=start.getMonth(), d=start.getDate();
    const list=[{at:new Date(+start+DAY), value:24, unit:'hours'}];
    for(let i=1;i<=12 || i<=12*(now.getFullYear()-y+2);i+=i<12?1:12) {
        const day=Math.min(d,new Date(y,m+i+1,0).getDate());
        list.push({at:new Date(y,m+i,day),value:i<12?i:i/12,unit:i<12?'months':'years'});
    }
    return list;
}
if(typeof module!=='undefined') { module.exports=timeline; return; }
const labels={
 ru:['Медали и открытки','Единство','Служение','Выздоровление','Только сегодня','Без символики','Горы','Ночь','Рассвет','Сохранить PNG','Поделиться','Закрыть','Укажите дату трезвости в разделе «Сегодня»','Первая медаль через 24 часа','Время начала (по умолчанию 00:00)','Сегодня','день|дня|дней','часа','трезвости','Не удалось сохранить. Попробуйте ещё раз.'],
 kz:['Медальдар мен ашықхаттар','Бірлік','Қызмет','Сауығу','Тек бүгін','Таңбасыз','Таулар','Түн','Таң','PNG сақтау','Бөлісу','Жабу','«Бүгін» бөлімінде күнді таңдаңыз','Алғашқы медаль 24 сағаттан кейін','Басталу уақыты (әдепкі 00:00)','Бүгін','күн|күн|күн','сағат','','Қайталап көріңіз.'],
 en:['Medals & cards','Unity','Service','Recovery','One day at a time','Hide emblem','Mountains','Night','Sunrise','Save PNG','Share','Close','Choose your sobriety date in Today','First medal after 24 hours','Start time (default 00:00)','Today','day|days|days','hours','sober','Please try again.']
};
const enamel=['#eceefa','#b42737','#df991d','#00835f','#62b4df','#784eb4','#214aa0','#009797','#872446','#b84e98','#096449','#b9c6d7'];
function paint(canvas,item,title,t,scene,plain) {
    const c=canvas.getContext('2d'), h=canvas.height;
    c.save();
    const gradient=(x,y,X,Y,colors)=>{
        const g=c.createLinearGradient(x,y,X,Y);
        colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
        return g;
    };
    const sky=[['#174c84','#8dcceb','#ffdfae'],['#040d28','#194574','#c3defe'],['#673d64','#ee8d61','#ffebba']][scene];
    c.fillStyle=gradient(0,0,0,h*.39,sky);
    c.fillRect(0,0,1080,h);
    function disk(x,y,r,color) {
        c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    }
    c.shadowBlur=70;c.shadowColor='#fff4bb';
    disk(scene===1?190:810,h*.135,48,'#fff6db');c.shadowBlur=0;
    let seed=41;
    const rand=()=> (seed=seed*16807%2147483647)/2147483647;
    for(let layer=0;layer<4;layer++) {
        const points=[];
        for(let i=0;i<=90;i++) {
            const x=i*12, y=h*(.215+layer*.068)+Math.sin(i*.17+layer)*45+Math.sin(i*.42)*19+rand()*19;
            points.push([x,y]);
        }
        c.beginPath();c.moveTo(0,h);points.forEach(p=>c.lineTo(...p));c.lineTo(1080,h);
        c.fillStyle=gradient(0,h*(.15+layer*.068),0,h*.62,
           [layer===0?'#fff5ee':['','#486687','#203e5d','#0c233b'][layer],'#071423']);
        c.fill();
        if(!layer) points.forEach(([x,y],i)=>{
            if(i%5 || y>h*.21)return;
            c.fillStyle='#5a7292';c.beginPath();c.moveTo(x,y);c.lineTo(x+76,y+110);c.lineTo(x+13,y+62);c.fill();
        });
    }
    c.textAlign='center';c.textBaseline='middle';
    const cy=h*.44, r=Math.min(380,h*.278);
    if(!plain) {
        c.save();c.translate(540,cy);c.scale(r/360,r/360);
        const annual=item.unit==='years', silver=!annual && (item.value===24||item.value===11);
        const colors=silver?['#62687a','#ffffff','#9ca7ba','#fcfcff','#596274']:
            annual && item.value%5?['#683119','#ffd7a0','#98562e','#ffd199','#5d321d']:
            ['#8a510d','#fff4bb','#c48622','#ffe59a','#70420b'];
        const metal=gradient(-265,-260,258,266,colors);
        c.shadowColor='#000a';c.shadowBlur=36;c.shadowOffsetY=20;
        disk(0,0,357,metal);c.shadowBlur=c.shadowOffsetY=0;
        for(let i=0;i<160;i++) {
            c.rotate(Math.PI/80);c.fillStyle='#22180d88';c.fillRect(-2,344,3,12);
        }
        disk(0,0,341,'#31221e');disk(0,0,337,metal);
        disk(0,0,249,'#352918');disk(0,0,243,metal);
        c.beginPath();c.moveTo(0,-237);c.lineTo(206,119);c.lineTo(-206,119);c.closePath();
        c.fillStyle=gradient(0,-238,0,154,[annual?colors[2]:enamel[item.value%24],'#151623']);
        c.fill();c.lineWidth=10;c.strokeStyle=metal;c.stroke();
        for(let i=0;i<17000;i++) {
            const a=rand()*6.283,b=337*Math.sqrt(rand());
            c.fillStyle=i%2?'#0002':'#fff3';c.fillRect(Math.cos(a)*b,Math.sin(a)*b,1.6,1.6);
        }
        c.shadowColor='#351907';c.shadowOffsetY=3;c.shadowBlur=3;
        c.fillStyle='#fff4ce';c.font='bold 146px Georgia,serif';
        c.fillText(item.value,0,41,186);
        c.shadowBlur=c.shadowOffsetY=0;
        c.fillStyle='#201712';c.font='bold 38px Georgia,serif';
        function arc(word,mid,dir) {
            const chars=[...word.toUpperCase()],step=dir*Math.min(.111,1.78/chars.length);
            chars.forEach((ch,i)=>{
                const a=mid+(i-(chars.length-1)/2)*step;
                c.save();c.rotate(a);c.translate(0,-291);if(dir<0)c.rotate(Math.PI);
                c.fillText(ch,0,0,28);c.restore();
            });
        }
        arc(t[1],-.73,1);arc(t[2],.73,1);arc(t[3],Math.PI,-1);
        for(const a of [0,1.63,-1.63])disk(291*Math.sin(a),-291*Math.cos(a),7,'#482d17');
        c.restore();
    }
    const base=plain?h*.55:cy+r+86;
    c.fillStyle='#fff2ce';c.font='bold 83px Georgia,serif';c.fillText(title,540,base,980);
    c.font='italic 47px Georgia,serif';c.fillText(t[4],540,base+85,930);
    c.strokeStyle='#d7af70';c.lineWidth=5;
    for(const dir of [-1,1]) {
        c.save();c.translate(540,h-60);c.scale(dir,1);
        c.beginPath();c.moveTo(0,0);c.bezierCurveTo(80,-90,94,55,154,-6);
        c.bezierCurveTo(199,-60,106,-49,139,-13);c.moveTo(165,-8);c.lineTo(390,-8);c.stroke();c.restore();
    }
    c.restore();
}

function openGallery(api) {
    const t=labels[api.lang],date=api.date,now=new Date();
    const dialog=document.createElement('dialog');
    dialog.className='award-view';
    dialog.innerHTML='<button class="dismiss"></button><h2></h2><label><span></span> <input type="time"></label><p></p><section><div class="collection"></div><div class="art"><canvas width="1080" height="1350"></canvas></div><footer><select></select><button class="shape">4:5</button><label><input type="checkbox"> '+t[5]+'</label><button class="save">'+t[9]+'</button><button class="share">'+t[10]+'</button></footer></section>';
    const q=s=>dialog.querySelector(s);
    q('h2').textContent=t[0];q('span').textContent=t[14];
    q('.dismiss').textContent=t[11];q('.dismiss').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);dialog.showModal();
    const time=q('input');
    time.value=api.time;time.disabled=!date;
    time.onchange=()=>{
        localStorage.setItem('aa_first_time',JSON.stringify([date,time.value]));
        dialog.close();api.refresh();api.reopen();
    };
    const earned=timeline(date,api.time,now).filter(m=>m.at<=now).reverse();
    if(!earned.length) {
        q('section').hidden=true;q('p').textContent=date?t[13]:t[12];return;
    }
    const days=Math.floor((now-new Date(date+'T'+(api.time||'00:00')))/DAY);
    earned.push({value:days,unit:'days'});
    const canvas=q('canvas'),scene=q('select'),plain=q('[type=checkbox]');
    scene.setAttribute('aria-label',t.slice(6,9).join(', '));
    t.slice(6,9).forEach((name,i)=>scene.add(new Option(name,i)));
    let selected=0,file,revision=0;
    function draw(animate=false) {
        const item=earned[selected],label=api.name(item),version=++revision;
        const hide=plain.checked || item.unit==='days';
        plain.disabled=item.unit==='days';
        canvas.setAttribute('aria-label',label);
        paint(canvas,item,[label,t[18]].join(' ').trim(),t,+scene.value,hide);
        if(animate && !hide && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const coin=document.createElement('canvas');
            coin.width=coin.height=Math.min(760,canvas.height*.556);
            const top=canvas.height*.44-coin.height/2;
            coin.getContext('2d').drawImage(canvas,(1080-coin.width)/2,top,coin.width,coin.height,0,0,coin.width,coin.height);
            coin.className='spin';coin.style.width=coin.width/10.8+'%';
            q('.art').append(coin);
            for(let i=0;i<28;i++){
                const star=document.createElement('i');
                star.className='award-spark';
                const angle=i*2*Math.PI/28;
                star.style.setProperty('--dx',Math.cos(angle)*(120+i%5*16)+'px');
                star.style.setProperty('--dy',Math.sin(angle)*(120+i%5*16)+'px');
                star.style.animationDelay=(.45+i%4*.07)+'s';
                star.onanimationend=()=>star.remove();
                q('.art').append(star);
            }
            coin.onanimationend=()=>coin.remove();
        }
        file=null;q('.save').disabled=q('.share').disabled=true;
        canvas.toBlob(blob=>{
            if(version!==revision)return;
            if(!blob){q('p').textContent=t[19];return;}
            file=new File([blob],'card.png',{type:'image/png'});
            q('.save').disabled=q('.share').disabled=false;
            q('.share').hidden=!navigator.canShare?.({files:[file]});
        });
    }
    function choose(i) {
        selected=i;
        [...q('.collection').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
        scene.value=String(earned[i].unit==='hours'?1:earned[i].unit==='years'?2:0);
        q('.spin')?.remove();draw(true);
    }
    earned.forEach((m,i)=>{
        const b=document.createElement('button');
        b.textContent=api.name(m);b.onclick=()=>choose(i);q('.collection').append(b);
    });
    scene.onchange=plain.onchange=()=>{q('.art').querySelectorAll('.spin,.award-spark').forEach(e=>e.remove());draw()};
    q('.shape').onclick=()=>{
        canvas.height=canvas.height===1350?1920:canvas.height===1920?1080:1350;
        q('.shape').textContent=canvas.height===1350?'4:5':canvas.height===1920?'9:16':'1:1';
        scene.onchange();
    };
    q('.save').onclick=()=>{
        const a=document.createElement('a');a.href=URL.createObjectURL(file);
        a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    };
    q('.share').onclick=async()=>{
        try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')q('p').textContent=t[19]}
    };
    choose(0);
}
window.Awards={timeline,labels,openGallery};
})();
