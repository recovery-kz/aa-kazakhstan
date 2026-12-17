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
if(typeof module!=='undefined') { module.exports=timeline; module.exports.numeral=numeral; return; }
const labels={
 ru:['Медали и открытки','Единство','Служение','Выздоровление','Только сегодня','Без символики','Горы','Ночь','Рассвет','Сохранить PNG','Поделиться','Закрыть','Укажите дату трезвости в разделе «Сегодня»','Первая медаль через 24 часа','Время начала (по умолчанию 00:00)','Сегодня','день|дня|дней','часа','трезвости','Не удалось сохранить. Попробуйте ещё раз.'],
 kz:['Медальдар мен ашықхаттар','Бірлік','Қызмет','Сауығу','Тек бүгін','Таңбасыз','Таулар','Түн','Таң','PNG сақтау','Бөлісу','Жабу','«Бүгін» бөлімінде күнді таңдаңыз','Алғашқы медаль 24 сағаттан кейін','Басталу уақыты (әдепкі 00:00)','Бүгін','күн|күн|күн','сағат','','Қайталап көріңіз.'],
 en:['Medals & cards','Unity','Service','Recovery','One day at a time','Hide emblem','Mountains','Night','Sunrise','Save PNG','Share','Close','Choose your sobriety date in Today','First medal after 24 hours','Start time (default 00:00)','Today','day|days|days','hours','sober','Please try again.']
};
const texts={
    ru:['БУДЬ ВЕРЕН САМОМУ СЕБЕ','Перевернуть медаль','Изумруд','Сапфир','Рубин','Аметист','Чёрное золото','Повторить загрузку'],
    kz:['ӨЗІҢЕ АДАЛ БОЛ','Медальді аудару','Зүбәржат','Жақұт','Лағыл','Аметист','Қара алтын','Қайта жүктеу'],
    en:['TO THINE OWN SELF BE TRUE','Flip medal','Emerald','Sapphire','Ruby','Amethyst','Black gold','Retry loading']
};
function numeral(m){
    if(m.unit!=='years')return String(m.value);
    let n=m.value,out='';
    for(const [v,s] of [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']]){
        while(n>=v){out+=s;n-=v}
    }
    return out;
}
function image(name){
    return new Promise((resolve,reject)=>{
        const img=new Image();
        img.onload=()=>resolve(img);
        img.onerror=reject;
        img.src='assets/'+name+'.png';
    });
}
// Remap green velvet and enamel only. Preserve the highlights and gold leaf.
function tint(c,w,h,scene){
    if(!scene)return;
    const frame=c.getImageData(0,0,w,h),p=frame.data;
    for(let i=0;i<p.length;i+=4){
        const r=p[i],g=p[i+1],b=p[i+2];
        if(g<=r || b>g*1.35)continue;
        const v=g-r;
        if(scene===1){p[i+1]=r+v*.34;p[i+2]=g*1.16}
        if(scene===2){p[i]=g*1.17;p[i+1]=r;p[i+2]=r+v*.17}
        if(scene===3){p[i]=r+v*.69;p[i+1]=r+v*.12;p[i+2]=g*1.16}
        if(scene===4){p[i]=r+v*.52;p[i+1]=r+v*.47;p[i+2]=r+v*.4}
    }
    c.putImageData(frame,0,0);
}
function paint(canvas,item,label,lang,scene,plain,reverse,images){
    const c=canvas.getContext('2d'),h=canvas.height,t=labels[lang];
    const y=410+(h-1080)*.42;
    c.drawImage(images[0],0,0,1080,h);
    c.textAlign='center';c.textBaseline='middle';
    function gold(str,x,yy,size,width,angle=0){
        c.save();c.translate(x,yy);c.rotate(angle);
        c.font='bold '+size+'px Georgia, "Times New Roman", serif';
        const g=c.createLinearGradient(0,-size*.42,0,size*.45);
        ['#ffca5e','#fffbd9','#efad37','#fff4b8','#d68a21'].forEach((a,i)=>g.addColorStop(i/4,a));
        c.shadowColor='#000';c.shadowBlur=6;c.shadowOffsetY=4;
        c.lineWidth=Math.max(1,size*.028);c.strokeStyle='#512300';c.strokeText(str,0,1,width);
        c.fillStyle=g;c.fillText(str,0,0,width);c.restore();
    }
    function circle(radius){
        c.beginPath();c.arc(540,y,radius,0,Math.PI*2);
    }
    if(!plain){
        c.save();circle(375);c.shadowColor='#000';c.shadowBlur=35;c.shadowOffsetY=15;c.fill();c.restore();
        c.save();circle(377);c.clip();c.drawImage(images[1],0,y-410,1080,1080);c.restore();
    }
    tint(c,1080,h,scene);
    if(reverse && !plain){
        const g=c.createLinearGradient(290,y-180,780,y+160);
        ['#995116','#fbd486','#ffebaf','#edb85a','#995116'].forEach((s,i)=>g.addColorStop(i/4,s));
        circle(287);c.fillStyle=g;c.fill();c.strokeStyle='#744619';c.lineWidth=4;c.stroke();
        const prayer=window.AA_I18N[lang].prayer.trim().split(/\s+/);
        let lines,size;
        for(size=37;size>=16;size--){
            c.font='bold '+size+'px Georgia,serif';lines=[''];
            for(const word of prayer){
                const n=lines.length-1,next=(lines[n]+' '+word).trim();
                if(c.measureText(next).width>438)lines.push(word);else lines[n]=next;
            }
            if(lines.length*size*1.21<=352)break;
        }
        c.fillStyle='#381b0a';
        lines.forEach((line,i)=>{
            const dy=(i-(lines.length-1)/2)*size*1.21;
            c.fillText(line,540,y+dy,2*Math.sqrt(256**2-dy**2));
        });
    }else if(!plain){
        const motto=[...texts[lang][0]];
        const step=Math.min(.166,3.48/motto.length);
        motto.forEach((ch,i)=>{
            const a=(i-(motto.length-1)/2)*step;
            gold(ch,540+259*Math.sin(a),y-259*Math.cos(a),34,step*244,a);
        });
        gold(t[1].toUpperCase(),403,y-92,33,207,-Math.PI/3);
        gold(t[2].toUpperCase(),677,y-92,33,207,Math.PI/3);
        gold(t[3].toUpperCase(),540,y+169,35,340);
        const number=numeral(item);
        gold(number,540,y+15,number.length<=2?142:number.length<=4?101:76,number.length<=2?156:190);
    }
    const title=lang==='kz'?'Сергектік мерзімі · '+label:label+' '+t[18];
    gold(title,540,plain?h*.46:y+438+(h-1080)*.16,plain?84:72,plain?740:905);
    if(plain || h>1080)gold(t[4],540,plain?h*.57:h*.80,43,680);
    return y;
}
function openGallery(api) {
    const t=labels[api.lang],date=api.date,now=new Date();
    const dialog=document.createElement('dialog');
    dialog.className='award-view';
    dialog.innerHTML='<button class="dismiss"></button><h2></h2><label><span></span> <input type="time"></label><p></p><section><div class="collection"></div><div class="art"><canvas width="1080" height="1080"></canvas></div><footer><select></select><button class="flip" type="button"></button><button class="shape">1:1</button><label><input type="checkbox"> '+t[5]+'</label><button class="save">'+t[9]+'</button><button class="share">'+t[10]+'</button></footer></section>';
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
    const words=texts[api.lang],flip=q('.flip'),colors=words.slice(2,7);
    scene.setAttribute('aria-label',colors.join(', '));
    colors.forEach((name,i)=>scene.add(new Option(name,i)));
    let selected=0,file,revision=0,reverse=false,images;
    flip.textContent=words[1];
    flip.onclick=()=>{reverse=!reverse;draw(true)};
    canvas.onclick=()=>{if(!flip.hidden)flip.click()};
    function draw(animate=false) {
        const item=earned[selected],label=api.name(item),version=++revision;
        const hide=plain.checked || item.unit==='days';
        plain.disabled=item.unit==='days';
        flip.hidden=hide;
        flip.setAttribute('aria-pressed',String(reverse && !hide));
        q('.art').querySelectorAll('.spin,.award-spark').forEach(el=>el.remove());
        canvas.setAttribute('aria-label',label+(reverse&&!hide?' '+window.AA_I18N[api.lang].prayer:''));
        if(!images)return;
        const center=paint(canvas,item,label,api.lang,+scene.value,hide,reverse,images);
        if(animate && !hide && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const coin=document.createElement('canvas');
            coin.width=coin.height=754;
            const top=center-coin.height/2;
            coin.style.top=center/canvas.height*100+'%';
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
        reverse=false;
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
    q('.save').disabled=q('.share').disabled=true;
    canvas.hidden=true;
    choose(0);
    function loadArt(){
        q('p').textContent='…';
        Promise.all([image('velvet'),image('royal')]).then(result=>{
            if(!dialog.open)return;
            images=result;canvas.hidden=false;q('p').textContent='';draw(true);
        }).catch(()=>{
            const b=document.createElement('button');
            b.textContent=words[7];b.onclick=loadArt;q('p').replaceChildren(b);
        });
    }
    loadArt();
}
window.Awards={timeline,labels,openGallery};
})();
