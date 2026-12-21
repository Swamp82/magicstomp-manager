// Extra tools on top of the page: change effect type, single preset files, compare, undo, setlist, install.

// ---- tools for the open preset ----
function fromDefaults(type){
  const b=Uint8Array.from(atob(DEFAULTS[type]),c=>c.charCodeAt(0));
  return {common:[...b.slice(0,32)],effect:[...b.slice(32)]};
}
let comparing=false; // true while the pedal plays the stored version

function refreshTools(){
  if(editing===null)return;
  const p=slots[editing],select=$('edtype');
  if(!select.options.length)select.append(...TYPES.map((name,t)=>[name,t]).filter(([,t])=>DEFAULTS[t])
    .sort((a,b)=>a[0].localeCompare(b[0])).map(([name,t])=>new Option(name,t)));
  select.value=p.common[1];
  const can=!demo&&midi&&pedal[editing]&&!same(p,pedal[editing]);
  if(!can)comparing=false;
  $('edab').disabled=!can;
  $('edab').textContent=comparing?'Hearing stored: back to my edit':'Compare with stored';
  $('edab').setAttribute('aria-pressed',comparing);
}
const drawEditorOnly=drawEditor;
drawEditor=function(){drawEditorOnly();refreshTools()};
const touchedOnly=touched;
touched=function(){touchedOnly();refreshTools()};
const auditionOnly=audition;
audition=async function(){comparing=false;refreshTools();await auditionOnly()};
$('edsend').onclick=()=>audition();
// turning a knob while comparing goes back to the edit first
const liveOnly=live;
live=async function(o,l){
  if(comparing)return audition();
  await liveOnly(o,l);
};
$('edab').onclick=async()=>{
  if(busy||editing===null)return;
  if(comparing)return audition();
  const n=editing;
  await job(async()=>{await sendPatch(pedal[n],n,0x03);comparing=true;say('You are hearing patch '+(n+1)+' as stored, without your changes.')});
  refreshTools();
};

// replace the open preset, keeping it on screen
async function replaceOpen(p,message){
  slots[editing]=p;show(editing);say(message);record();
  await audition();
}
$('edtype').onchange=async e=>{
  const type=+e.target.value,p=slots[editing];
  if(busy||!confirm('Change "'+nameOf(p)+'" to '+TYPES[type]+'? Its settings are replaced by the defaults of the new effect. Undo brings them back.'))return refreshTools();
  const fresh=fromDefaults(type);setName(fresh,nameOf(p));
  await replaceOpen(fresh,'Effect changed to '+TYPES[type]+'.');
};
$('edsave').onclick=()=>{
  const p=slots[editing];
  save(new Uint8Array(messages(p,editing).flat()),'magicstomp-'+(nameOf(p).replace(/[^A-Za-z0-9 _-]/g,'').trim()||'preset')+'.syx');
};
$('edload').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  const found=parseFile(new Uint8Array(await f.arrayBuffer())).filter(Boolean);e.target.value='';
  if(editing===null||busy)return;
  if(found.length!==1)return say(found.length?f.name+' holds '+found.length+' patches. Use "Open a backup" for it.':'No patch found in '+f.name+'.');
  if(found[0].odd)return say('The patch in '+f.name+' has damaged data.');
  if(!confirm('Replace "'+nameOf(slots[editing])+'" in slot '+(editing+1)+' with "'+nameOf(found[0])+'" from the file?'))return;
  await replaceOpen(copy(found[0]),'Loaded "'+nameOf(found[0])+'" into slot '+(editing+1)+'.');
};

// ---- undo ----
let history_=[],last=null,timer=0;
const shot=()=>JSON.stringify(slots);
function record(){
  clearTimeout(timer);timer=0;
  if(busy)return later();
  const now=shot();
  if(last&&now!==last.text){history_.push(last);if(history_.length>100)history_.shift()}
  last={text:now,slots:slots.map(copy)};
  $('back').disabled=!history_.length;
}
const later=()=>{clearTimeout(timer);timer=setTimeout(record,400)};
function forget(){history_=[];last=null;record()}
async function undo(){
  if(busy)return;
  record();
  const before=history_.pop();if(!before)return say('Nothing to undo.');
  slots=before.slots.map(copy);last=before;
  $('back').disabled=!history_.length;
  if(editing!==null&&!slots[editing])closeEditor();
  show(editing);say('Undone.');
  if(editing!==null)await audition();
}
for(const type of ['change','click','input','wheel','keyup'])document.addEventListener(type,later,true);
$('back').onclick=undo;
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&!/^(text|search)$/.test(e.target.type)){e.preventDefault();undo()}
});
// reading, demo mode and opening a backup start a new history
for(const id of ['read','demo']){const run=$(id).onclick;$(id).onclick=async(...a)=>{await run(...a);forget();drawSetlist()}}
const openBackup=$('open').onchange;
$('open').onchange=async e=>{const had=pedal.some(Boolean);await openBackup(e);if(!had)forget()};

// ---- setlist ----
const demoList=[];
let storedList=[];
try{storedList=JSON.parse(localStorage.getItem('magicstomp-setlist'))||[]}catch(e){}
const setlist=()=>demo?demoList:storedList; // demo entries are never saved
function keep(){
  if(!demo)try{localStorage.setItem('magicstomp-setlist',JSON.stringify(storedList))}catch(e){}
}
function drawSetlist(){
  if($('setlist').hidden)return;
  const list=setlist(),change=()=>{keep();drawSetlist()};
  const chosen=$('setadd').value;
  $('setadd').replaceChildren(...slots.flatMap((p,n)=>p?[new Option((n+1)+'  '+nameOf(p),n)]:[]));
  if(slots[chosen])$('setadd').value=chosen;
  $('setput').disabled=!slots.some(Boolean);
  $('setrows').replaceChildren(...list.map((item,i)=>{
    const p=slots[item.slot],moved=p&&nameOf(p)!==item.name;
    const button=(text,title,fn,off)=>el('button',{textContent:text,title,onclick:fn,disabled:!!off});
    const swap=j=>{[list[i],list[j]]=[list[j],list[i]];change()};
    return el('li',{},
      el('input',{value:item.song,placeholder:'Song or part',maxLength:60,ariaLabel:'Song '+(i+1),onchange:e=>{item.song=e.target.value;keep()}}),
      el('b',{textContent:String(item.slot+1).padStart(2,'0')}),
      button(item.name,'Open this preset',()=>openEditor(item.slot),!p||p.odd),
      el('em',{textContent:moved?'slot now holds "'+nameOf(p)+'"':''}),
      el('span',{className:'act'},button('▲','Earlier',()=>swap(i-1),!i),button('▼','Later',()=>swap(i+1),i===list.length-1),
        button('✕','Remove from the setlist',()=>{list.splice(i,1);change()})));
  }));
}
$('setbtn').onclick=()=>{$('setlist').hidden=!$('setlist').hidden;drawSetlist()};
$('setput').onclick=()=>{
  const n=+$('setadd').value;if(!slots[n])return;
  setlist().push({slot:n,name:nameOf(slots[n]),song:''});keep();drawSetlist();
};
$('setprint').onclick=()=>{
  document.body.classList.add('printing-setlist');
  window.print();
  document.body.classList.remove('printing-setlist');
};
const renderOnly=render;
render=function(){renderOnly();drawSetlist()};

// ---- install as an app ----
let offer=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();offer=e;$('install').hidden=false});
window.addEventListener('appinstalled',()=>{$('install').hidden=true});
$('install').onclick=async()=>{if(!offer)return;offer.prompt();await offer.userChoice;offer=null;$('install').hidden=true};
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js').catch(()=>{});

forget();

// ---- connect dialog at start ----
const pedalFound=()=>!!midi&&[midi.inputs,midi.outputs].every(ports=>[...ports.values()].some(p=>p.state!=='disconnected'&&/magicstomp|ub9/i.test(p.name)));

// always show whether the pedal is there
const linkBadge=el('span',{id:'link',role:'status'});
document.querySelector('h1').append(linkBadge);
function drawBadge(){
  const [state,text]=demo?['demo','Demo mode']:pedalFound()?['on','Connected']:['off','Not connected'];
  if(linkBadge.className!==state){linkBadge.className=state;linkBadge.textContent=text}
}
const renderBare=render;
render=function(){renderBare();drawBadge()};
drawBadge();
function connected(){
  drawBadge();
  if(!$('welcome').open||!pedalFound())return;
  $('welcome').close();
  say('Pedal connected. Press "Read patches" to load them.');
}
$('welgo').onclick=async()=>{
  $('welgo').disabled=true;$('welmsg').textContent='Looking for the pedal…';
  await $('connect').onclick();
  $('welgo').disabled=false;
  if(pedalFound())return connected();
  if(midi)midi.addEventListener('statechange',connected); // plugged in while the dialog is open
  $('welmsg').textContent=midi?'No Magicstomp found. Check that it is switched on, the USB cable is in and the Yamaha USB-MIDI driver is installed.':$('status').textContent;
  $('welgo').textContent='Try again';
  $('weldemo').hidden=false;
};
$('weldemo').onclick=async()=>{$('welcome').close();if(!demo)await $('demo').onclick()};
$('welskip').onclick=()=>$('welcome').close();
if($('welcome').showModal)$('welcome').showModal();
