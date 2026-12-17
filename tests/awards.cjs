const timeline=require('../awards.js');
function check(ok,why){if(!ok)throw Error(why)}
const now=new Date('2026-07-01T12:00');
const list=timeline('2024-01-31','13:10',now);
check(list[0].at-new Date('2024-01-31T13:10')===86400000,'24h');
check(list[1].at.getDate()===29 && list[1].at.getMonth()===1,'February');
check(list[2].at.getDate()===31,'March');
check(list[11].unit==='months'&&list[11].value===11,'11 months');
check(list[12].unit==='years'&&list[12].value===1,'year');
check(list[13].value===2 && list[13].at.getFullYear()===2026,'second year');
const leap=timeline('2024-02-29','',now);
check(leap[12].at.getMonth()===1 && leap[12].at.getDate()===28,'leap anniversary');
check(leap[15].at.getDate()===29,'leap restored');
check(timeline('').length===0,'empty');
check(timeline('bad').length===0,'invalid');
check(timeline('2026-07-01','',now).every(m=>m.at>now),'no early award');

for(const [value,expected] of [[1,'I'],[4,'IV'],[5,'V'],[9,'IX'],[14,'XIV'],[28,'XXVIII'],[40,'XL'],[99,'XCIX'],[100,'C']]){
    check(timeline.numeral({value,unit:'years'})===expected,'year '+value);
}
check(timeline.numeral({value:24,unit:'hours'})==='24','hours');
check(timeline.numeral({value:11,unit:'months'})==='11','months');
