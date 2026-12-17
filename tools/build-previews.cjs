// Run with Node + sharp from repository root after changing groups.json or news.json.
// Keep existing shareId and news id values. Never reuse them for another record.
const sharp=require('sharp'),fs=require('node:fs');
const root='https://recovery-kz.github.io/aa-kazakhstan/';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const addr=g=>g.online||/https?:|www\.|zoom|@|тел\.|уточнять по номеру|(?:\d[\s()-]*){7}|по ссылке/i.test(g.a)?'':g.a||'';
function graphic(g){
 const lines=[];
 for(const word of addr(g).split(/\s+/)){
    if(!lines.length||lines.at(-1).length+word.length>36)lines.push(word);
    else lines[lines.length-1]+=' '+word;
 }
 const size=Math.min(96,Math.floor(1530/g.n.length));
 const txt=(y,size,str,color='#fff9ec',weight=500)=>`<text x="600" y="${y}" font-size="${size}" font-family="DejaVu Sans" font-weight="${weight}" text-anchor="middle" fill="${color}">${esc(str)}</text>`;
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
 <defs><radialGradient id="bg" cx="50%" cy="0%" r="95%"><stop stop-color="#194561"/><stop offset="1" stop-color="#071326"/></radialGradient>
 <linearGradient id="gold"><stop stop-color="#987345"/><stop offset=".5" stop-color="#ffe293"/><stop offset="1" stop-color="#987345"/></linearGradient></defs>
 <rect width="1200" height="630" fill="url(#bg)"/>
 <path d="M0 443L95 372 146 411 205 370 360 495 510 550 786 495 922 419 950 447 1070 324 1200 437V630H0" fill="#17374c"/>
 <path d="M0 489L135 421 297 533 493 576 705 531 803 558 984 501 1120 419 1200 459V630H0" fill="#0d263b"/>
 <path d="M0 529L135 475 333 559 595 590 889 557 1047 529 1200 461V630H0" fill="#071729"/>
 <g stroke="url(#gold)" fill="none" stroke-width="3"><rect x="23" y="23" width="1154" height="584" rx="31"/>
 <circle cx="600" cy="110" r="52"/><path d="M600 61L644 135H556Z M211 110H511 M689 110H989 M478 110l14 -10 14 10 -14 10z M694 110l14 -10 14 10 -14 10z"/></g>
 ${txt(125,27,'AA','#ffda85',700)}
 ${txt(225,42,g.c,'#ffdc87',700)}
 ${txt(343,size,g.n,'#fffaf1',700)}
 ${lines.map((s,i)=>txt(425+i*51,41,s,'#ddebfa')).join('')}
 <path fill="#f5c869" d="M600 559l11 11 -11 11 -11 -11z"/></svg>`;
 return sharp(Buffer.from(svg)).jpeg({quality:88}).toBuffer();
}
function pages(groups,news){
 const files={},map={};
 const buttons={ru:['Открыть в приложении','Объявление','Новость'],kz:['Қолданбада ашу','Хабарландыру','Жаңалық'],en:['Open in app','Announcement','News']};
 for(const item of [...groups,...news]){
    const group=!!item.shareId,kind=group?'group':'news',id=group?item.shareId:item.id;
    const key=kind+'/'+id;
    let hash=0;
    for(const c of id)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
    const code=group?id:id==='2026-12-17-aa-4-0'?'n40':'n'+hash.toString(36);
    if(!/^[a-z0-9]+$/.test(code)||Object.values(map).includes(code))throw Error('Duplicate or invalid card ID');
    map[key]=code;
    for(const lang of Object.keys(buttons)){
        const [open,announcement,newsLabel]=buttons[lang];
        const title=group?item.n:(item['title_'+lang]||item.title||announcement);
        const summary=group?[item.c,addr(item)].filter(Boolean).join(', '):
            (item.id==='2026-12-17-aa-4-0'?{ru:'Медали и открытки, напоминания и новые разделы для новичков и близких.',kz:'Медальдар мен ашықхаттар, еске салғыштар және жаңадан келгендер мен жақындарға арналған бөлімдер.',en:'Medals, postcards, reminders and guides for newcomers and families.'}[lang]:[item['category_'+lang]||item.category||newsLabel,item.date].filter(Boolean).join(' · '));
        const target=root+'#'+kind+'/'+encodeURIComponent(id);
        const path='p/'+code+(lang==='ru'?'':'-'+lang)+'.html';
        const img=root+'p/'+code+'.jpg';
        files[path]=`<!doctype html>
<html lang="${lang==='kz'?'kk':lang}"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(summary)}">
<meta property="og:type" content="article">
<meta property="og:url" content="${root+path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(summary)}">
<meta property="og:image" content="${img}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${img}">
<style>body{margin:6vh auto;background:#081527;color:#fff;font:18px/1.45 system-ui;max-width:620px;padding:16px;text-align:center}img{max-width:100%;max-height:48vh;border-radius:18px}h1{font-size:1.35em}a{display:block;background:#ffcc59;color:#081527;padding:14px;border-radius:14px;text-decoration:none;font-weight:bold}</style>
</head><body><img src="${img}" alt="${esc(title)}"><h1>${esc(title)}</h1><p>${esc(summary)}</p><a href="${esc(target)}">${open}</a>
<script>location.replace(document.querySelector('a').href)</script></body></html>
`;
    }
 }
 files['preview-map.js']='window.AA_PREVIEWS='+JSON.stringify(map,null,2)+';\n';
 return {files,map};
}
(async()=>{
 const groups=require('../groups.json'),news=require('../news.json');
 const {files,map}=pages(groups,news);
 fs.mkdirSync('p',{recursive:true});
 for(const g of groups)fs.writeFileSync('p/'+g.shareId+'.jpg',await graphic(g));
 for(const post of news)await sharp(post.images[0]).resize({width:1200,height:1200,fit:'inside',withoutEnlargement:true}).jpeg({quality:86}).toFile('p/'+map['news/'+post.id]+'.jpg');
 for(const [path,html] of Object.entries(files))fs.writeFileSync(path,html);
})().catch(err=>{console.error(err);process.exitCode=1});
