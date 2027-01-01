/** PC 브라우저에서만 열리는 AI 설정 페이지. */
import { PROVIDERS } from '../src/wish/cost.js';
import { EFFORTS, type Settings } from './settings.js';

export function setupPage(s: Settings, spentUsd: number): string {
  // 저장된 키는 페이지로 보내지 않고, 있는지만 알린다.
  const data = { ...s, keys: Object.fromEntries(PROVIDERS.map((p) => [p.id, !!s.keys[p.id]])), spentUsd, providers: PROVIDERS };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>모루의 두뇌 설정</title><style>
*{box-sizing:border-box}body{margin:0;background:#f3ece0;color:#2a2320;font:16px/1.6 system-ui,sans-serif}
main{max-width:620px;margin:0 auto;padding:36px 20px 60px}h1{font-size:26px;margin:0 0 4px}p{margin:6px 0}
fieldset{border:0;padding:0;margin:26px 0 0}legend,label.t{display:block;font-weight:700;margin-bottom:8px;padding:0}
.row{display:flex;flex-wrap:wrap;gap:10px}.pick{flex:1 1 160px;position:relative}.pick input{position:absolute;opacity:0}
.pick span{display:block;padding:12px 14px;border:2px solid #d8cbb5;border-radius:12px;background:#fffdf8;cursor:pointer}
.pick small{display:block;color:#6b6258}.pick input:checked+span{border-color:#c2411c;background:#fff3ea}
.pick input:focus-visible+span,button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #1f6fb2;outline-offset:2px}
input[type=password],input[type=number],select{width:100%;padding:12px;border:1px solid #b9ab93;border-radius:10px;font:inherit;background:#fff;color:inherit}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px}.hint{color:#6b6258;font-size:14px}
button{margin-top:26px;padding:13px 22px;border:0;border-radius:11px;background:#c2411c;color:#fff;font:700 16px system-ui;cursor:pointer}
button.quiet{background:none;color:#8f2f12;text-decoration:underline;padding:13px 8px}
#result{margin-top:16px;padding:12px 14px;border-radius:10px;background:#fffdf8;min-height:24px;white-space:pre-line}#result:empty{display:none}
#result.good{background:#dff3e6}#result.bad{background:#fbdfe1}a{color:#1f5f99}</style></head><body><main>
<h1>모루의 두뇌 설정</h1><p>키는 이 PC에만 저장됩니다. Quest, GitHub, 공개 페이지로는 보내지 않습니다.</p>
<form id="f" autocomplete="off">
<fieldset><legend>어느 AI를 쓸까요?</legend><div class="row" id="providers"></div></fieldset>
<fieldset><legend>모델</legend><div class="row" id="models"></div><p class="hint">100만 토큰당 요금입니다. 소원 한 번에는 보통 수천 토큰을 씁니다.</p></fieldset>
<fieldset><label class="t" for="key">API 키</label><input id="key" type="password" autocomplete="off" spellcheck="false"><p class="hint" id="keyhint"></p></fieldset>
<fieldset class="two"><div><label class="t" for="budget">최대 금액 (달러)</label><input id="budget" type="number" min="0.05" max="100" step="0.05"><p class="hint">서버를 한 번 켰을 때의 한도</p></div>
<div><label class="t" for="krw">환율 (원/달러)</label><input id="krw" type="number" min="100" max="10000" step="1"><p class="hint">원화 표시에만 씁니다</p></div>
<div><label class="t" for="effort">생각의 깊이</label><select id="effort"></select><p class="hint">깊을수록 느리고 비쌉니다</p></div></fieldset>
<button type="submit">저장하고 키 확인하기</button> <button type="button" class="quiet" id="forget">이 키 지우기</button>
<div id="result" role="status"></div></form></main>
<script type="application/json" id="data">${json}</script><script>
const D=JSON.parse(document.getElementById('data').textContent),$=(i)=>document.getElementById(i);let P=D.provider,M=D.model;
const el=(t,p)=>Object.assign(document.createElement(t),p);
function pick(box,name,items,chosen,on){box.replaceChildren(...items.map(i=>{const l=el('label',{className:'pick'}),r=el('input',{type:'radio',name,value:i.id,checked:i.id===chosen}),s=el('span',{textContent:i.label});s.append(el('small',{textContent:i.sub}));r.onchange=()=>on(i.id);l.append(r,s);return l}))}
function draw(){const p=D.providers.find(x=>x.id===P);if(!p.models.some(m=>m.id===M))M=p.models[0].id;
pick($('providers'),'p',D.providers.map(x=>({id:x.id,label:x.label,sub:D.keys[x.id]?'키 저장됨':'키 없음'})),P,v=>{P=v;$('key').value='';draw()});
pick($('models'),'m',p.models.map(m=>({id:m.id,label:m.label+' · '+m.note,sub:'입력 $'+m.rate.input+' · 출력 $'+m.rate.output})),M,v=>{M=v});
$('key').placeholder=D.keys[P]?'저장됨 (바꿀 때만 입력)':'여기에 붙여넣기';$('forget').hidden=!D.keys[P];
const a=el('a',{href:p.keyPage,target:'_blank',rel:'noreferrer',textContent:p.label+' 키 발급 페이지'});$('keyhint').replaceChildren(a,' · 구독과 별개로 API 요금이 나올 수 있습니다. '+(p.priceNote||''))}
for(const [v,t] of [['low','얕게 (추천)'],['medium','보통'],['high','깊게']])$('effort').append(el('option',{value:v,textContent:t}));
$('budget').value=D.budgetUsd;$('krw').value=D.krwPerUsd;$('effort').value=D.effort;draw();
async function post(body){const r=$('result');r.className='';r.textContent='확인하는 중…';try{const x=await(await fetch('/api/setup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})).json();
if(x.keys)D.keys=x.keys;$('key').value='';draw();r.className=x.ok?'good':'bad';r.textContent=x.message}catch{r.className='bad';r.textContent='서버에 연결하지 못했습니다. npm run dev가 켜져 있는지 확인해 주세요.'}}
const form=()=>({provider:P,model:M,effort:$('effort').value,budgetUsd:+$('budget').value,krwPerUsd:+$('krw').value});
$('f').onsubmit=e=>{e.preventDefault();post({...form(),key:$('key').value.trim()})};
$('forget').onclick=()=>{if(confirm('이 PC에 저장된 키를 지울까요?'))post({...form(),forget:true})};
</script></body></html>`;
}
export { EFFORTS };
