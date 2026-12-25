'use strict';
const $ = id => document.getElementById(id);
const form = $('inputs');
const field = name => form.elements.namedItem(name);
// Only the clean, published entry point goes to the clipboard or the share sheet.
const shareData = Object.freeze({title:'利润试算',url:document.querySelector('link[rel=canonical]').href});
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
const manual=$('manual');
const area=manual.querySelector('textarea');
manual.addEventListener('close',()=>{area.value=''});
$('copyResult').onclick=()=>{if(savedResult)$('confirmCopy').showModal()};
$('confirmDetails').onclick=async()=>{
  $('confirmCopy').close();
  const text=savedResult;
  if(!text)return;
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制试算明细');
  } catch {
    if(text!==savedResult||document.querySelector('dialog[open]'))return;
    area.value=text;manual.showModal();area.select();
  }
};
const shared=$('shared');
const qr=$('shareQr');
function shareStatus(msg=''){
  $('shareStatus').textContent=msg;
  $('shareStatus').hidden=!msg;
}
function noQr(){
  qr.hidden=true;
  $('shareHint').textContent='二维码暂时无法加载。可复制链接，分享时不含报价。';
}
qr.addEventListener('error',noQr);
if(qr.complete&&!qr.naturalWidth)noQr();
$('share').onclick=()=>{
  shareStatus();
  $('sendLink').hidden=typeof navigator.share!=='function';
  shared.showModal();
};
$('copyLink').onclick=async()=>{
  try{
    await navigator.clipboard.writeText(shareData.url);
    shared.close();
    toast('已复制工具链接');
  }catch{
    // Do not display the account-bearing URL even when clipboard access is blocked.
    shareStatus(qr.hidden?'复制失败，请联网刷新后重试。':'此浏览器无法复制。可让同事扫码，或长按保存二维码。');
  }
};
$('sendLink').onclick=async()=>{
  try{
    await navigator.share(shareData);
    shared.close();
  }catch(e){
    if(e.name!=='AbortError')shareStatus('当前无法调起系统分享，请复制链接。');
  }
};
form.addEventListener('reset',()=>{
  savedResult='';
  area.value='';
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

// Keep the original fee fields as the form state and the fallback for older browsers.
(function initFeePickers() {
  const root = document.getElementById("inputs");
  const panel = document.createElement("dialog");
  if (!root || typeof panel.showModal !== "function") return;
  const controls = [...root.querySelectorAll(".choose select[name=warehouse], .choose select[name=platform]")];
  if (!controls.length) return;
  const narrow = matchMedia("(max-width:600px)");
  const head = document.createElement("div");
  const heading = document.createElement("h2");
  const dismiss = document.createElement("button");
  const list = document.createElement("div");
  const icon = d => {
    const el = document.createElementNS("http://www.w3.org/2000/svg","svg");
    const line = document.createElementNS(el.namespaceURI,"path");
    el.setAttribute("viewBox","0 0 24 24");
    el.setAttribute("aria-hidden","true");
    line.setAttribute("d",d); el.append(line);
    return el;
  };
  panel.className = "fee-panel";
  panel.id = "fee-panel";
  head.className = "fee-head";
  dismiss.type = "button";
  dismiss.className = "fee-dismiss";
  dismiss.setAttribute("aria-label","关闭");
  dismiss.append(icon("M5 5 19 19M19 5 5 19"));
  head.append(heading, dismiss);
  list.className = "fee-options";
  list.setAttribute("role","listbox");
  panel.append(head,list);
  document.body.append(panel);

  let active = null;
  const map = new Map();
  function sync(src) {
    map.get(src).out.textContent = src.selectedOptions[0]?.textContent.trim() || "";
  }
  function place() {
    if (!active || !panel.open) return;
    panel.style.removeProperty("left");
    panel.style.removeProperty("top");
    panel.style.removeProperty("width");
    if (narrow.matches) return;
    const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight;
    const box = active.button.parentElement.getBoundingClientRect();
    panel.style.width = Math.max(204, box.width)+"px";
    const gap = 6;
    const edge = active.src.name==="warehouse" ? box.left : box.right-panel.offsetWidth;
    const x = Math.max(12,Math.min(w-panel.offsetWidth-12,edge));
    const low = box.bottom+gap, high = box.top-gap-panel.offsetHeight;
    const y = low+panel.offsetHeight <= h-12 ? low : high>=12 ? high : Math.max(12,h-panel.offsetHeight-12);
    panel.style.left = Math.round(x)+"px";
    panel.style.top = Math.round(y)+"px";
  }
  function restore() {
    if (!active || panel.open) return;
    const button = active.button;
    button.setAttribute("aria-expanded","false");
    active = null;
    button.focus({preventScroll:true});
  }
  function close() {
    if (panel.open) panel.close();
    restore();
  }
  function selectRow(index) {
    if (!active) return;
    const src = active.src;
    const changed = src.selectedIndex !== index;
    src.selectedIndex = index;
    sync(src);
    close();
    if (changed) {
      src.dispatchEvent(new Event("change",{bubbles:true}));
    }
  }
  function focusAt(index) {
    for (const [i, child] of [...list.children].entries()) child.tabIndex = i===index ? 0 : -1;
    const row = list.children[index];
    if(row){
      row.focus({preventScroll:true});
      const rect = row.getBoundingClientRect(), frame = panel.getBoundingClientRect();
      if(rect.bottom>frame.bottom-5 || rect.top<frame.top+5) row.scrollIntoView({block:"nearest"});
    }
  }
  function open(src,startKey) {
    if(panel.open) return;
    const {button, caption} = map.get(src);
    active = {src, button};
    const label = caption.textContent;
    heading.textContent = label;
    panel.setAttribute("aria-label","选择"+label);
    list.setAttribute("aria-label",label);
    list.replaceChildren();
    [...src.options].forEach((item,index) => {
      const option = document.createElement("div");
      option.className = "fee-option";
      option.setAttribute("role","option");
      option.setAttribute("aria-selected",String(item.selected));
      option.tabIndex = item.selected ? 0 : -1;
      const raw = item.textContent.trim();
      const [title, price = ""] = raw.split(/\s+(?=[\d.]+‰$)/u);
      const name = document.createElement("span");
      const rate = document.createElement("span");
      name.textContent = title;
      rate.className = "fee-rate";
      rate.textContent = price;
      option.setAttribute("aria-label",raw);
      option.append(name, rate, icon("m4.5 12 5 5 10-10"));
      option.addEventListener("click",()=>selectRow(index));
      list.append(option);
    });
    button.setAttribute("aria-expanded","true");
    panel.showModal();
    place();
    panel.scrollTop = 0;
    focusAt(startKey==="Home"?0:startKey==="End"?src.options.length-1:Math.max(0,src.selectedIndex));
  }
  for (const src of controls) {
    const holder = src.closest("label");
    const box = src.closest(".choose");
    const caption = document.createElement("span");
    caption.id = "fee-name-"+src.name;
    caption.textContent = holder.firstChild.textContent.trim();
    const button = document.createElement("button");
    button.type = "button";
    button.id = "fee-"+src.name;
    button.className = "fee-trigger";
    button.setAttribute("aria-haspopup","dialog");
    button.setAttribute("aria-expanded","false");
    button.setAttribute("aria-controls",panel.id);
    const out = document.createElement("span");
    out.id = "fee-value-"+src.name;
    button.setAttribute("aria-labelledby",caption.id+" "+out.id);
    button.append(out);
    map.set(src,{button,caption,out});
    sync(src);
    // Preserve native form state and the existing calculator’s input listeners.
    src.hidden = true;
    src.replaceWith(button);
    root.append(src);
    holder.classList.add("fee-row");
    holder.htmlFor = button.id;
    holder.replaceChildren(caption,box);
    button.addEventListener("click",()=>open(src));
    button.addEventListener("keydown",e=>{
      if (["ArrowDown","ArrowUp","Home","End"].includes(e.key)) {
        e.preventDefault();
        open(src,e.key);
      }
    });
    src.addEventListener("input",()=>sync(src));
    src.addEventListener("change",()=>sync(src));
  }
  list.addEventListener("keydown",e=>{
    const i = [...list.children].indexOf(e.target), last = list.children.length-1;
    if(i<0) return;
    if(e.key==="Enter" || e.key===" "){
      e.preventDefault(); selectRow(i); return;
    }
    const slot = {ArrowUp:Math.max(0,i-1),ArrowDown:Math.min(last,i+1),Home:0,End:last}[e.key];
    if(typeof slot==="number"){e.preventDefault();focusAt(slot)}
  });
  panel.addEventListener("keydown",e=>{
    if(e.key==="Tab"&&!narrow.matches) close();
  });
  dismiss.addEventListener("click",close);
  panel.addEventListener("cancel",e=>{e.preventDefault();close()});
  panel.addEventListener("close",restore);
  const outside = e=>{
    const b = panel.getBoundingClientRect();
    return e.target===panel && (e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom);
  };
  let fromOutside=false;
  panel.addEventListener("pointerdown",e=>{fromOutside=outside(e)});
  panel.addEventListener("click",e=>{if(fromOutside && outside(e)) close(); fromOutside=false});
  // The browser restores the native controls after the reset event has finished.
  root.addEventListener("reset",()=>{close();requestAnimationFrame(()=>controls.forEach(sync))});
  window.addEventListener("pageshow",()=>controls.forEach(sync));
  window.addEventListener("resize",place);
  window.visualViewport?.addEventListener("resize",place);
})();
