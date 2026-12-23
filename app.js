'use strict';
const $ = id => document.getElementById(id);
const form = $('inputs');
const field = name => form.elements.namedItem(name);
const canonical = document.querySelector('link[rel=canonical]').href;
const extras = [
  ['freight','自付运费','元/台','0'], ['bonus','签收奖励','元/台','0'],
  ['month','月返比例','%','0'], ['year','年返比例','%','0'],
  ['policy','其他采购政策','%','0'], ['interest','资金日利率','%','0.02'],
  ['labor','人力费率','%','0.75'], ['other','其他后端费率','%','0.12'],
  ['tax','增值税率','%','13']
];
for (const [key,name,unit,initial] of extras) {
  $('extra').insertAdjacentHTML('beforeend','<label>'+name+'<span class="box"><input name="'+key+'" inputmode="decimal" maxlength="14" value="'+initial+'"><span>'+unit+'</span></span></label>');
}
const rules = {
  direct:'无仓代发按采购单价的 2‰ 计，每台最高 8 元。',
  bulk:'无仓集采按采购单价的 5‰ 计，每台最高 1 元。',
  legacy:'按销售单价的 5‰ 计，每台最高 1 元。',
  none:'无仓服务费为 0 元。'
};
const labels = {revenue:'销售总额',net:'采购净额',service:'无仓服务费',platform:'平台手续费',interest:'资金利息',labor:'人力成本',vat:'进销税差',other:'其他后端费用',freight:'自付运费'};
for (const [key,label] of Object.entries(labels)){
  $('items').insertAdjacentHTML('beforeend','<div><dt>'+label+'</dt><dd id="sum-'+key+'"></dd></div>');
}
const format = new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const cash = n => n == null ? '—' : (n < 0 ? '−' : '')+'¥'+format.format(Math.abs(n));
const percent = n => n == null ? '—' : n.toFixed(2)+'%';
let savedResult='';
let timer;
function toast(msg){
  clearTimeout(timer);
  $('toast').textContent=msg;
  $('toast').hidden=false;
  timer=setTimeout(()=>{$('toast').hidden=true},2200);
}
function digits(el) {
  return el.value.trim().normalize('NFKC').replace(/。/g,'.').replace(/^¥\s*/,'').replace(/^(\d{1,3}(?:,\d{3})+)(?=\.|$)/,s=>s.replace(/,/g,''));
}
function read(key,label,decimals,max,optional=false){
  const el=field(key);
  let s=digits(el);
  const reject=msg=>{
    el.setAttribute('aria-invalid','true');
    throw new Error(label+msg);
  };
  if (!s && optional) return 0;
  if (/^\.\d/.test(s)) s='0'+s;
  const shape=decimals?new RegExp('^\\d+(?:\\.\\d{0,'+decimals+'})?$'):/^\d+$/;
  if(!shape.test(s)) reject(decimals?'请填非负数字，最多 '+decimals+' 位小数':'请填非负整数');
  if (Number(s)>max) reject('不能超过 '+max);
  if(['qty','cost','sale'].includes(key) && !Number(s)) reject('需大于 0');
  return Math.round(Number(s)*10**decimals);
}
function values(){
  const v={warehouse:field('warehouse').value,platform:field('platform').value};
  v.cost=read('cost','采购单价',2,9999999.99,true);
  v.sale=read('sale','销售单价',2,9999999.99,true);
  v.qty=read('qty','数量',0,999999);
  v.days=read('days','占款天数',0,99999,true);
  v.target=read('target','目标利润率',5,100);
  for (const [key,label,unit] of extras) v[key]=unit==='%'?read(key,label,5,100):read(key,label,2,9999999.99,true);
  if(v.policy+v.month+v.year>=10000000) throw new Error('采购政策与返利合计需低于 100%');
  return v;
}
function fit(){
  for(const id of ['profit','margin','each']){
    const el=$(id);
    el.style.fontSize='';
    const width=el.clientWidth;
    if(width && el.scrollWidth>width){
      el.style.fontSize=Math.floor(parseFloat(getComputedStyle(el).fontSize)*width/el.scrollWidth*.98)+'px';
    }
  }
}
function update(){
  $('custom').textContent=extras.some(([k])=>+digits(field(k))!==+field(k).defaultValue)?'已调整':'';
  $('feeRule').textContent=rules[field('warehouse').value]+'平台手续费单独按销售额计。';
  form.querySelectorAll('[aria-invalid]').forEach(el=>el.removeAttribute('aria-invalid'));
  $('target').removeAttribute('aria-invalid');
  let v, r={}, error='';
  try{
    v=values();
    if(v.cost) r=Quote.calculate(v);
    if(r.balance===null) error='当前费用下无法保本，或所需售价超出范围。';
    else if(r.goal===null) error='当前目标报价超出可计算范围，请检查目标利润率和费率。';
  }catch(e){error=e.message}
  $('error').textContent=error;
  $('error').hidden=!error;
  $('profit').parentNode.dataset.state=r.status||'empty';
  $('profit').textContent=cash(r.profit);
  if(r.profit!==undefined) {
    const mark=document.createElement('span');
    mark.textContent=r.profit<0?'−¥':'¥';
    $('profit').replaceChildren(mark,format.format(Math.abs(r.profit)));
  }
  $('margin').textContent=percent(r.margin);
  for(const k of ['each','balance','goal','total']) $(k).textContent=r[k]===null?'超出范围':cash(r[k]);
  for(const k of Object.keys(labels)) $('sum-'+k).textContent=cash(r[k]??r.fees?.[k]);
  savedResult='';
  if(v && r.balance!=null && r.goal!=null) {
    const text=['采购单价 '+cash(v.cost/100)+'，数量 '+v.qty+' 台'];
    if(v.sale) text.push('销售单价 '+cash(v.sale/100)+'，利润率 '+percent(r.margin),'每台利润 '+cash(r.each)+'，总利润 '+cash(r.profit));
    text.push('保本单价 '+cash(r.balance),'目标利润率 '+v.target/100000+'%，每台报价 '+cash(r.goal));
    text.push('占款 '+v.days+' 天，无仓'+field('warehouse').selectedOptions[0].text+'，平台'+field('platform').selectedOptions[0].text);
    for(const [k,label,unit] of extras) if(Number(digits(field(k)))!==Number(field(k).defaultValue)) text.push(label+' '+(digits(field(k))||'0')+unit);
    savedResult=text.join('\n');
  }
  $('copyResult').disabled=!savedResult;
  fit();
}
async function copyText(text,msg){
  try {
    await navigator.clipboard.writeText(text);
    if($('shared').open) $('shared').close();
    toast(msg);
  } catch {
    if($('shared').open) $('shared').close();
    const area=$('manual').querySelector('textarea');
    area.value=text;$('manual').showModal();area.select();
  }
}
$('copyResult').onclick=()=>copyText(savedResult,'已复制核算结果');
$('copyLink').onclick=()=>copyText(canonical,'已复制链接');
$('url').onclick=e=>e.target.select();
$('share').onclick=async()=>{
  if(navigator.share && matchMedia('(pointer:coarse)').matches){
    try{ await navigator.share({title:'利润试算',url:canonical});return; }
    catch(e){if(e.name==='AbortError')return}
  }
  $('shared').showModal();
};
form.addEventListener('reset',()=>{
  $('params').open=$('breakdown').open=false;
  requestAnimationFrame(update);
});
document.addEventListener('input',event=>{
  if(event.target.form===form)update();
});
document.addEventListener('change',event=>{
  if(event.target.form===form)update();
});
document.addEventListener('focusin',event=>{
  if(event.target.tagName==='INPUT'&&event.target.form===form)event.target.select();
});
form.addEventListener('submit',e=>e.preventDefault());
form.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.target.nodeName==='INPUT'){
    e.preventDefault();
    if(e.target===field('cost'))field('sale').focus();else e.target.blur();
  }
});
window.addEventListener('resize',fit);
window.addEventListener('pageshow',update);
update();
if(location.protocol==='https:' && 'serviceWorker' in navigator){
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}
