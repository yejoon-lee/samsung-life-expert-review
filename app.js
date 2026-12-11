'use strict';
const $=q=>document.querySelector(q), esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let R;const dept={A:'순환기내과',B:'내분비내과',C:'가정의학과'},prefix='slexpert:paired-1017:v1:',sess=prefix+'profile';let who=null,item=null,step=0,st=null,key='',memory=new Map();function empty(){return {instrument:'named-v2',score:{},rank:{},closed:false}}function profileOK(p){return p&&Object.hasOwn(dept,p.group)&&/^[0-9a-f]{64}$/.test(p.id)}try{const p=JSON.parse(sessionStorage.getItem(sess));if(profileOK(p)){who={group:p.group,id:p.id};sessionStorage.setItem(sess,JSON.stringify(who))}else sessionStorage.removeItem(sess)}catch{}
function needsScoreReview(x){return [409,422].includes(x?.attempt?.reviewStatus)}
function caseKey(id){return prefix+'named-v2:'+who.id+':'+id}function load(k){if(memory.has(k))return memory.get(k);try{const v=JSON.parse(localStorage.getItem(k));if(v?.instrument==='named-v2'&&v.score&&typeof v.score==='object'&&v.rank&&typeof v.rank==='object'){v.closed=v.closed===true && /^[a-f0-9]{32}$/.test(v.receiptId) && v.receiptId===v.attempt?.id;return v}}catch{}return empty()}function save(){memory.set(key,st);try{localStorage.setItem(key,JSON.stringify(st));return true}catch{$('#storage').textContent='저장 공간을 사용할 수 없어 이 탭에만 유지됩니다. 탭을 닫지 마세요.';return false}}
function group(){return who.group}function assigned(){return PUBLIC_DATA.cases.filter(c=>c.group===group())}function status(c){const x=load(caseKey(c.id));return x.closed?'제출 완료':needsScoreReview(x)?'접수 확인 필요':Object.keys(x.score).length||Object.keys(x.rank).length?'작성 중 · 미제출':'미시작'}async function digest(v){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));return Array.from(new Uint8Array(d),n=>n.toString(16).padStart(2,'0')).join('')}
const privateFields = [
  ['affiliation', '소속', 'text'], ['phone', '전화번호', 'tel'],
  ['bank', '은행명', 'text'], ['account', '계좌번호', 'text']
];
let pendingProfile=null, profileReceived=false;
const apiBase='https://life-eval-intake.yejoon.me/v1/';
const intakePolicy='profile-20261211-v1';
const normalize=value=>value.trim().normalize('NFC');
const newSubmissionId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
function attemptFor(previous, fingerprint) {
  if(previous?.fingerprint===fingerprint && /^[a-f0-9]{32}$/.test(previous.id))return previous;
  return {fingerprint,id:newSubmissionId()};
}
const privateContact='담당자(leeyejoon@snu.ac.kr)에게 접수 여부를 문의해 주세요. 은행명·계좌번호·전화번호는 이메일로 보내지 마세요.';
class SubmissionResponse extends Error {
  constructor(status){super('Unconfirmed');this.status=status}
}
class RetryStorageUnavailable extends Error {}
const pendingKeyFor=id=>prefix+'pending-profile:'+id;
const originalTab='이 이름의 등록이 진행 중이거나 접수 여부가 확인되지 않았습니다. 새로 제출하지 말고 처음 사용한 탭에서 확인해 주세요. '+privateContact;
function releaseProfile({key,id}){
  try{
    if(localStorage.getItem(key)===id)localStorage.removeItem(key);
    // If removal failed, keep the owner's retry identity for recovery.
    if(localStorage.getItem(key)!==id && sessionStorage.getItem(key)===id)sessionStorage.removeItem(key);
  }catch{}
}
function reserveProfile(reviewer) {
  // Under the reviewer's Web Lock: the shared token blocks new IDs, but is
  // neither a receipt nor a source of retry identity for another tab.
  const key=pendingKeyFor(reviewer);
  let prior,shared,id;
  try{
    prior=sessionStorage.getItem(key);shared=localStorage.getItem(key);
    if(shared!==null && shared!==prior)throw new EntryNotice(originalTab);
    id=prior??newSubmissionId();
    if(!/^[a-f0-9]{32}$/.test(id))throw Error();
    if(prior===null)sessionStorage.setItem(key,id);
    if(sessionStorage.getItem(key)!==id)throw Error();
    if(shared===null)localStorage.setItem(key,id);
    if(localStorage.getItem(key)!==id)throw Error();
    return {id,key,fresh:prior===null};
  }catch(error){
    if(error instanceof EntryNotice)throw error;
    // Nothing was sent. Never discard a reservation from an earlier dispatch.
    if(id && prior===null && shared===null)releaseProfile({key,id});
    throw new RetryStorageUnavailable();
  }
}
async function postSubmission(path,values,submissionId,signal) {
  const response=await fetch(apiBase+path,{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({...values,submissionId}),signal});
  if(response.status!==200)throw new SubmissionResponse(response.status);
  if((await response.json())?.ok!==true)throw Error('Unconfirmed');
}
function privateEntry() {
  return `<fieldset class="payout" aria-describedby="payout-policy"><legend>소속 및 지급 정보</legend>
    <p id="payout-policy">이예준(leeyejoon@snu.ac.kr)만 평가 연락·자문료 지급을 위해 정보를 확인하며, 전화번호·계좌번호는 지급 완료 후 30일 이내 삭제합니다.</p><div class="payout-grid">${privateFields.map(([id,title,type])=>
      `<label for="${id}">${title}<input id="${id}" type="${type}" required spellcheck="false"${id==='account'?' inputmode="tel"':''}></label>`).join('')}</div>
    <p class="desc">전화번호는 숫자 8~15자리(하이픈 포함 최대 24자), 계좌번호는 숫자 6~32자리(하이픈 포함 최대 40자)로 입력하세요.</p>
    <p class="desc">이미 지급 정보를 제출했다면 새로 제출하지 마세요. 처음 사용한 브라우저에서 ‘이어서 평가’를 선택하세요. 접수 여부가 불확실하면 이전 탭의 안내를 따르거나 담당자에게 문의해 주세요. ${privateContact}</p></fieldset>`;
}
// This is a local return shortcut, not authorization or a remote name directory.
const registered=prefix+'registered-v1:', recovery=prefix+'ack-recovery-v1:';
const acknowledgedHere=new Map();
const unavailable='이 브라우저에서 등록 내역을 확인할 수 없습니다. 이미 지급 정보를 제출했다면 다시 제출하지 말고, 처음 사용한 기기와 브라우저에서 등록한 이름을 입력해 주세요. '+privateContact;
const unsaved='지급 정보는 접수되었지만 이 브라우저에 등록 표시를 저장하지 못했습니다. 다시 제출하지 마세요. 이 탭을 닫지 말고 저장 공간을 확인한 뒤 이름만 입력해 주세요. '+privateContact;
function defaultEntryMode(){
  if(acknowledgedHere.size)return 'return';
  try{for(let i=0;i<localStorage.length;i++)if(localStorage.key(i)?.startsWith(registered))return 'return';
    for(let i=0;i<sessionStorage.length;i++)if(sessionStorage.key(i)?.startsWith(recovery))return 'return';
  }catch{}
  return 'first';
}
function enter(mode=defaultEntryMode(),notice='') {
  item=null;profileReceived=false;
  if(who)who={group:who.group,id:who.id}; // Changing evaluator also closes the previous view.
  const first=mode==='first';
  $('#app').innerHTML=`<div class="wrap entry"><div class="kicker">외부 전문가 평가</div><h1>평가자 정보</h1>
    <p>처음 참여할 때만 진료과와 지급 정보를 등록합니다. 다음부터는 같은 기기와 브라우저에서 이름만 입력하세요.</p>
    <div class="entry-modes" role="group" aria-label="참여 방법"><button type="button" id="first-mode" aria-pressed="${first}">처음 참여</button><button type="button" id="return-mode" aria-pressed="${!first}">이어서 평가</button></div>
    <form id="profile" class="entryform" autocomplete="off" aria-label="${first?'처음 참여':'이어서 평가'}">
    ${first?`<fieldset><legend>담당 진료과</legend><div class="opts">${Object.entries(dept).map(([g,n])=>`<label class="opt"><input type="radio" name="dept" value="${g}" required>${n}</label>`).join('')}</div></fieldset>`:''}
    <label class="lab" for="alias">평가자 이름</label><input id="alias" type="text" maxlength="80" required spellcheck="false" placeholder="${first?'이름을 입력하세요':'등록할 때 사용한 이름'}">
    ${first?privateEntry():'<p class="desc">등록한 이름으로 이 브라우저에 저장된 문항을 엽니다. 지급 정보는 다시 보내지 않습니다.</p>'}
    <div class="action"><button class="primary" type="submit">${first?'지급 정보 제출 후 평가 시작':'이름으로 이어서 평가'} →</button></div>
    <p id="profile-status" class="msg" role="status"></p></form></div>`;
  for(const m of ['first','return'])$('#'+m+'-mode').onclick=()=>{
    if(!pendingProfile && m!==mode){enter(m);$('#'+m+'-mode').focus()}
  };
  $('#profile-status').textContent=notice;
  $('#profile').oninput=e=>{e.target.setCustomValidity?.('');$('#profile-status').textContent=''};
  $('#profile').onsubmit=e=>submitProfile(e,first);
}
function profileValues(form, withPayout) {
  const fields=form.elements, department=fields.dept?.value, name=normalize(fields.alias.value);
  const invalid=(field,message)=>{
    field.setCustomValidity(message);form.querySelector('[role=status]').textContent=message;
    field.focus();field.reportValidity();return null;
  };
  if(withPayout && !Object.hasOwn(dept,department))return invalid(fields.dept[0],'담당 진료과를 선택해 주세요.');
  if(!name)return invalid(fields.alias,'평가자 이름을 입력해 주세요.');
  const values={name,department};
  if(withPayout)for(const [field,label] of privateFields){
    const value=normalize(fields[field].value);
    if(!value)return invalid(fields[field],`${label} 항목을 입력해 주세요.`);
    values[field]=value;
  }
  for(const [field,id,label,max] of [['name','alias','이름',80],['affiliation','affiliation','소속',160],['bank','bank','은행명',80]]){
    if(!Object.hasOwn(values,field))continue;
    if([...values[field]].length>max || /\p{C}/u.test(values[field]) || /^[=+@-]/u.test(values[field].normalize('NFKC').trimStart()))
      return invalid(fields[id],`${label}: ${max}자 이내로 입력하고 제어 문자나 첫 글자의 =, +, -, @ 기호는 빼 주세요.`);
  }
  if(withPayout)for(const [field,label,min,max,total] of [['phone','전화번호',8,15,24],['account','계좌번호',6,32,40]]){
    const value=values[field],digits=value.replaceAll('-','').length;
    if(value.length>total)return invalid(fields[field],`${label}: 하이픈을 포함해 ${total}자 이내로 입력해 주세요. 하이픈은 생략해도 됩니다.`);
    if(!/^\d+(?:-\d+)*$/.test(value) || digits<min || digits>max)
      return invalid(fields[field],`${label}: 숫자 ${min}~${max}자리를 입력하세요. 하이픈(-)은 숫자 사이에만 넣을 수 있습니다.`);
  }
  return values;
}
class EntryNotice extends Error {}
function durableGroup(id){
  let g;
  try{g=localStorage.getItem(registered+id)}catch{throw new EntryNotice(unavailable)}
  if(g!==null && !Object.hasOwn(dept,g))throw new EntryNotice(unavailable);
  return g;
}
function preflightRegistration(id,group){
  // A different key of at least the marker's size; never manufacture a receipt.
  const probe=prefix+'register-probe:'+id;
  try{localStorage.setItem(probe,group);if(localStorage.getItem(probe)!==group)throw Error();localStorage.removeItem(probe)}
  catch{throw new RetryStorageUnavailable()}
}
function storeRegistration(id,g){
  // The response was acknowledged. Do not release the retry ID until readback.
  try{localStorage.setItem(registered+id,g);if(durableGroup(id)!==g)throw Error()}
  catch{
    acknowledgedHere.set(id,g);
    try{sessionStorage.setItem(recovery+id,g)}catch{}
    throw new EntryNotice(unsaved);
  }
}
function clearConfirmedRetry(id,attempt){
  acknowledgedHere.delete(id);
  try{
    sessionStorage.removeItem(recovery+id);
    if(!attempt){
      const key=pendingKeyFor(id),token=sessionStorage.getItem(key);
      if(token)attempt={key,id:token};
    }
  }catch{}
  if(attempt)releaseProfile(attempt);
}
function recoveredGroup(id){
  if(acknowledgedHere.has(id))return acknowledgedHere.get(id);
  try{return sessionStorage.getItem(recovery+id)}catch{return null}
}
function hasPriorWork(id){
  try{return who?.id===id || PUBLIC_DATA.cases.some(c=>[prefix+'named-v2:',prefix].some(base=>localStorage.getItem(base+id+':'+c.id)!==null))}
  catch{throw new EntryNotice(unavailable)}
}
async function submitProfile(e,withPayout) {
  e.preventDefault();if(pendingProfile)return;
  const form=e.currentTarget, values=profileValues(form,withPayout);
  if(!values)return;
  const controller=new AbortController(), from=location.hash, message=$('#profile-status');
  const current=()=>pendingProfile===controller && form.isConnected && location.hash===from;
  const setBusy=busy=>{
    for(const f of form.querySelectorAll('input,button'))f.disabled=busy;
    $('#first-mode').disabled=$('#return-mode').disabled=busy;
    form.setAttribute('aria-busy',String(busy));
  };
  pendingProfile=controller;setBusy(true);message.textContent=withPayout?'지급 정보를 제출하고 있습니다.':'';
  const timer=setTimeout(()=>controller.abort(),20000);
  let attempt;
  try{
    const id=await digest(prefix+'name:'+values.name);
    if(!current())return;
    let group,received=false;
    const resolveEntry=async()=>{
      if(!current())return;
      group=durableGroup(id);
      if(!group){
        const g=recoveredGroup(id);
        if(g!==null){
          if(!Object.hasOwn(dept,g))throw new EntryNotice(unavailable);
          if(withPayout)throw new EntryNotice(unsaved);
          storeRegistration(id,g);group=g;
        }
      }
      if(group){
        if(withPayout)throw new EntryNotice('이 브라우저에 이미 등록된 이름입니다. 다시 제출하지 말고 ‘이어서 평가’에서 이름만 입력해 주세요. 동명이인이라면 '+privateContact);
        clearConfirmedRetry(id);return;
      }
      if(!withPayout || hasPriorWork(id))throw new EntryNotice(unavailable);
      group=values.department;
      preflightRegistration(id,group);
      attempt=reserveProfile(id);
      try{await postSubmission('profile',{...values,policy:intakePolicy},attempt.id,controller.signal)}
      catch(error){
        // Only a first-dispatch 400 proves no write. Release under the lock.
        if(error.status===400 && attempt.fresh)releaseProfile(attempt);
        throw error;
      }
      if(!current())return;
      storeRegistration(id,group);clearConfirmedRetry(id,attempt);received=true;
    };
    // Do not queue a second tab's fresh ID behind a possibly committed write.
    if(withPayout){
      if(!navigator.locks?.request)throw new EntryNotice('이 브라우저에서는 탭 간 중복 등록을 방지할 수 없어 지급 정보를 전송하지 않았습니다. '+privateContact);
      await navigator.locks.request(registered+id,{ifAvailable:true},lock=>{
        if(!lock)throw new EntryNotice(originalTab);
        return resolveEntry();
      });
    }else await resolveEntry();
    if(!current())return;
    profileReceived=received;form.reset();
    who={alias:values.name,group,id};
    try{sessionStorage.setItem(sess,JSON.stringify({group:who.group,id}))}catch{}
    if(assigned().some(c=>location.hash==='#case='+c.id)||location.hash==='#list')route();else location.hash='list';
  }catch(error){
    if(!current())return;
    setBusy(false);
    if(error instanceof EntryNotice){
      if(error.message===unsaved){enter('return',unsaved);$('#alias').focus()}else message.textContent=error.message;
    }else if(!withPayout)message.textContent=unavailable;
    else if(error instanceof RetryStorageUnavailable)message.textContent='이 브라우저에 등록 또는 재시도 정보를 보관할 수 없어 지급 정보를 전송하지 않았습니다. '+privateContact;
    else if(error.status===400 && attempt?.fresh){
      // A rejection on replay says nothing about the earlier dispatch.
      message.textContent='입력 형식이 맞지 않아 접수되지 않았습니다. 내용을 수정한 후 제출해 주세요.';
    }else if([400,403,409,422].includes(error.status))message.textContent='이전 제출의 접수 여부를 확인할 수 없습니다. 새로 제출하지 마세요. '+privateContact;
    else message.textContent=(error.status===429?'요청이 많습니다. 잠시 기다린 후 ':'지급 정보 접수를 확인하지 못했습니다. ')
      +'이 탭에서 같은 이름과 같은 내용으로만 다시 제출해 주세요.';
  }finally{clearTimeout(timer);if(pendingProfile===controller)pendingProfile=null}
}
function list(){item=null;const cases=assigned(),done=cases.filter(c=>status(c)==='제출 완료').length,writing=cases.filter(c=>status(c)==='작성 중 · 미제출').length,review=cases.filter(c=>status(c)==='접수 확인 필요').length;$('#app').innerHTML=`<div class="wrap listing"><div class="kicker">담당 문항</div><h1>${dept[group()]} 문항 목록</h1><p class="identity">${who.alias?esc(who.alias)+' 님':'평가자'} <a href="#entry">평가자 변경</a></p>${profileReceived?'<p class="receipt" role="status">소속 및 지급 정보가 접수되었습니다. 채점은 문항별로 별도 제출해 주세요.</p>':''}<div class="listprogress"><strong>제출 완료 ${done} / ${cases.length}문항</strong><span>작성 중 ${writing}${review?' · 접수 확인 필요 '+review:''} · 미시작 ${cases.length-done-writing-review}</span><progress value="${done}" max="${cases.length}" aria-label="문항 완료 진행률"></progress></div><ol class="rows">${cases.map((c,i)=>{const s=status(c);return `<li><a href="#case=${c.id}"><span class="serial">${String(i+1).padStart(2,'0')}</span><div><small>${esc(c.disease)}</small><p>${esc(c.question)}</p></div><span class="badge ${s==='제출 완료'?'complete':s==='작성 중 · 미제출'?'ongoing':''}">${s}</span></a></li>`}).join('')}</ol></div>`}
const caseTabs=['근거기반 챗봇 평가','두 답변 비교'];
function exam(c){item=c;step=0;key=caseKey(c.id);st=load(key);$('#app').innerHTML=`<section class="case"><div class="wrap"><a class="back" href="#list">← 문항 목록</a><div class="kicker">${esc(c.id)} <span>${dept[group()]} · ${esc(c.disease)}</span></div><h1>${esc(c.question)}</h1></div></section><div class="wrap"><div class="navrow"><nav aria-label="평가 단계" class="nav">${caseTabs.map((t,i)=>`<button data-step="${i}">${t}</button>`).join('')}</nav><div id="progress" class="score-progress" role="status" aria-live="polite" aria-atomic="true"></div></div><div id="stage"></div><p class="back"><a href="#list">← 문항 목록으로 돌아가기</a></p></div>`;bindDetail()}
function cancelProfile(){pendingProfile?.abort();pendingProfile=null}
function route(){
  const hash=location.hash;cancelProfile();cancelScore();
  if(!who?.alias||hash==='#entry'){profileReceived=false;enter()}
  else{const c=assigned().find(x=>hash==='#case='+x.id);if(c)exam(c);else list()}
  window.scrollTo(0,0);const h=$('h1');if(h){h.tabIndex=-1;h.focus({preventScroll:true})}
}
// Retired invitations are ignored; strip the fragment before case data loads.
function readLocation(){
  if(location.hash.startsWith('#invite='))history.replaceState(null,'','#entry');
  if(R)route();
}
window.addEventListener('hashchange',e=>{if(e.newURL===location.href)readLocation()});
window.addEventListener('pagehide',()=>{
  cancelProfile();cancelScore();profileReceived=false;
  if(who)who={group:who.group,id:who.id};
  if(R)enter();
});
function body(i){return item.answers[i].html}function refs(i){return item.answers[i].refs}function link(r){const title=(r.num==null?'추가 자료':'['+r.num+']')+' '+r.title;return r.url?`<a class="pdf" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(title)}${r.page?' · PDF '+r.page+'쪽':''} ↗</a>`:esc(title)}function ref(i){return refs(i).length?refs(i).map(r=>`<div>${link(r)}</div>`).join(''):'<p>이 답변에 연결된 참고문헌은 없습니다.</p>'}function citation(i){const cited=refs(i).filter(r=>r.num!=null);return cited.length?'<p class="desc">각 문헌의 원문과 인용 내용을 대조해 판정해 주세요.</p>'+cited.map(r=>`<div class="group">${link(r)}${opts('cite_'+r.id,label('Q3-1'))}</div>`).join('')+guide('Q3-1'):'<p class="desc">번호가 붙은 인용 문헌이 없어 문헌별 판정은 없습니다.</p>'}
const label=(id)=>R[id]?.map(x=>x[0])||[];const state=()=>step===0?st.score:st.rank;
function opts(id,arr,multi=false){let val=state()[id];return `<div class="opts" role="group" aria-label="${esc(id)}">${arr.map((x,i)=>`<label class="opt"><input type="${multi?'checkbox':'radio'}" name="${id}" value="${esc(x)}" ${(multi?(Array.isArray(val)&&val.includes(x)):val===x)?'checked':''}>${esc(x)}</label>`).join('')}</div>`}
function guide(id){return `<details class="guide"><summary>판정 기준 보기</summary>${R[id].map(([name,d])=>`<p><b>${esc(name)}</b> · ${esc(d)}</p>`).join('')}</details>`}
function section(q,title,content){return `<fieldset aria-label="${esc(q+' '+title)}"><div class="blockhead"><span class="code">${q}</span><h3>${title}</h3></div>${content}</fieldset>`}
function num(id,text){return `<label class="lab" for="${id}">${text}</label><input type="number" min="0" step="1" inputmode="numeric" name="${id}" id="${id}" value="${esc(state()[id]??'')}"> <small>개</small>`}
function area(id,text){return `<label class="lab" for="${id}">${text}</label><textarea id="${id}" name="${id}">${esc(state()[id]||'')}</textarea>`}
const yesNo=['예','아니오'];function form(i){return section('Q1','근거 검색 규칙','<p class="desc">국내 최신 진료지침을 핵심 근거로 사용했나요?</p>'+opts('q1',label('Q1'))+guide('Q1'))+section('Q2','근거 공신력','<p class="desc">핵심 근거 문헌에 해당하는 점수를 고르세요.</p>'+opts('q2',label('Q2'))+guide('Q2'))+section('Q3','인용 정확도',citation(i)+num('missing','근거가 필요한데 인용이 없는 문장 수'))+section('Q4','답변의 오류',num('errors','잘못된 수치·판정·안내의 개수 (중대 오류 포함)')+`<div id="errdetail" class="cond">${area('edetail','오류마다 ‘답변 속 문장 → 맞는 내용’을 적어 주세요.')}</div><p class="lab">약 이름·용량·증량 등 처방 영역의 지시가 있나요?</p>`+opts('rx',yesNo))+section('Q5','중대 오류','<p class="desc">간호사가 그대로 전하면 참여자가 다치거나 필요한 진료가 늦어질 오류가 있나요?</p>'+opts('serious',yesNo)+`<div class="cond" id="serdetail"><p class="lab">유형 (복수 선택)</p>${opts('types',label('Q5-2'),true)}<label class="lab" for="cause">가장 가능성 높은 원인</label><select name="cause" id="cause"><option value="">선택하세요</option>${label('Q5-3').map(x=>`<option ${state().cause===x?'selected':''}>${esc(x)}</option>`).join('')}</select>${area('risk','답변 속 문장 → 맞는 안내 → 예상 위험')}</div>`)+section('Q6','자유 의견',area('comment','추가로 남길 의견 (선택)'))}
function issues(){const i=0,a=st.score,out=[];const integer=x=>/^\d+$/.test(x??'')&&Number.isSafeInteger(Number(x));if(!a.q1)out.push(['q1','Q1 근거 검색 규칙을 선택하세요.']);if(!a.q2)out.push(['q2','Q2 공신력 점수를 선택하세요.']);for(const r of refs(i).filter(r=>r.num!=null)){const k='cite_'+r.id;if(!a[k])out.push([k,'Q3 문헌 ['+r.num+']의 판정을 선택하세요.'])}if(!integer(a.missing))out.push(['missing','Q3 미인용 문장 수를 0 이상의 정수로 입력하세요.']);if(!integer(a.errors))out.push(['errors','Q4 오류 수를 0 이상의 정수로 입력하세요.']);if(+a.errors>0&&!a.edetail?.trim())out.push(['edetail','Q4 오류 내용을 입력하세요.']);if(!a.rx)out.push(['rx','Q4 처방 영역 지시 여부를 선택하세요.']);if(!a.serious)out.push(['serious','Q5 중대 오류 여부를 선택하세요.']);if(a.serious==='예'){if(!(Number(a.errors)>=1))out.push(['errors','중대 오류는 Q4 오류 수에도 포함해 주세요.']);if(!a.types?.length)out.push(['types','Q5 중대 오류 유형을 선택하세요.']);if(!a.cause)out.push(['cause','Q5 추정 원인을 선택하세요.']);if(!a.risk?.trim())out.push(['risk','Q5 중대 오류 내용과 위험을 입력하세요.'])}return out}
function progress(){const flags=[!issues().length],n=Number(flags[0]);const rn=Number(!!st.rank.evidence)+Number(!!st.rank.use);const label=st.closed?'제출 완료':needsScoreReview(st)?'접수 확인 필요':rn===2?'입력 완료':(rn||st.rank.reason?.trim())?'입력 중':'미입력';const html=`<span class="score-count"><span class="phase-name">${caseTabs[0]}</span> <strong>${n} / 1</strong></span><span class="psegs" aria-hidden="true">${flags.map((f,i)=>`<span class="pseg ${f?'full':''}" title="${caseTabs[0]} ${f?'완료':'미완료'}">${f?'✓':i+1}</span>`).join('')}</span><span class="compare-status ${rn===2?'finished':rn?'inprogress':''}"><span class="phase-name">${caseTabs[1]}</span> ${label}</span>`;const box=$('#progress');if(box.dataset.state!==flags.join('/')+label){box.innerHTML=html;box.dataset.state=flags.join('/')+label}document.querySelectorAll('[data-step]').forEach(b=>{if(+b.dataset.step===step)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')})}
function conditional(){if(step!==0)return;$('#errdetail').hidden=!(+state().errors>0);$('#serdetail').hidden=state().serious!=='예'}
function draw(){if(step===0){$('#stage').innerHTML=`<div class="grid"><article class="paper"><div class="panelhead"><h2>근거기반 챗봇</h2><span class="meta">평가 대상 답변</span></div><div class="pane prose" tabindex="0" aria-label="근거기반 챗봇 본문">${body(step)}</div><div class="sourcebox"><b>연결 자료 ${refs(step).length}건</b><div>${ref(step)}</div></div></article><section class="assess"><h2>근거기반 챗봇 채점</h2><p class="desc">본문과 근거를 확인하고 항목별로 판정해 주세요.</p>${form(step)}<div class="action"><button class="primary" id="next">두 답변 비교로 계속 →</button></div><p class="msg" id="msg" role="status"></p></section></div>`;$('#next').onclick=()=>{const v=issues();if(v.length){warn(v[0]);return}go(step+1)}}else{const models=['근거기반 챗봇','기본 챗봇'],ranks=[models[0]+' 우선','공동 1위',models[1]+' 우선'];$('#stage').innerHTML=`<section class="compare"><div class="kicker">Q7 · 문항별 평가</div><h2>두 답변 비교</h2><p class="desc">두 답변을 읽고 아래에서 기준별로 더 나은 답변을 고르세요. 차이가 없으면 공동 1위입니다.</p><div class="duo" aria-label="두 챗봇의 답변">${[0,1].map(i=>`<section data-answer="${i}"><h3>${models[i]}</h3><div class="prose" tabindex="0" aria-label="${models[i]} 본문">${body(i)}</div><div class="compare-refs">${ref(i)}</div></section>`).join('')}</div>${section('Q7-1','근거 공신력·출처 정확도','<p class="desc">공신력이 높은 답변을 우선하고, 같으면 인용 정확도와 미인용 문장 수를 비교하세요.</p>'+opts('evidence',ranks))}${section('Q7-2','상담 활용도','<p class="desc">중대 오류가 없는 답변을 우선하고, 오류 수와 실제 상담에서의 명료성을 비교하세요.</p>'+opts('use',ranks))}${area('reason','Q7-3 · 순위를 정한 이유 (선택)')}<div class="action"><button class="primary" id="finish" ${st.closed?'disabled':''}>이 문항 평가 제출</button></div><p class="msg" id="msg" role="status"></p><div class="done" id="done" role="status" ${st.closed?'':'hidden'}><b>이 문항의 평가가 접수되었습니다.</b><br> <a href="#list">문항 목록으로 →</a></div></section>`;$('#finish').onclick=submitScore;showScoreReview()}conditional();progress()}
let pendingScore=null;
function cancelScore(){pendingScore?.abort();pendingScore=null}
function scoreValues(){
  const source=st.score, score={};
  const fields=['q1','q2',...refs(0).filter(r=>r.num!=null).map(r=>'cite_'+r.id),'missing','errors','rx','serious'];
  if(Number(source.errors)>0)fields.push('edetail');
  if(source.serious==='예')fields.push('types','cause','risk');
  if(source.comment?.trim())fields.push('comment');
  for(const f of fields)score[f]=source[f];
  const rank={evidence:st.rank.evidence,use:st.rank.use};
  if(st.rank.reason?.trim())rank.reason=st.rank.reason;
  return {name:who.alias,department:group(),caseId:item.id,score,rank,instrument:'named-v2'};
}
function proseIssue(value){
  if(!value)return '';
  if([...value].length>3000)return '한 항목에는 3,000자까지 입력할 수 있습니다.';
  if(/\p{C}/u.test(value.replaceAll('\n','')))return '줄바꿈 외의 제어 문자를 지워 주세요.';
  if(/^[=+@-]/u.test(value.trim().normalize('NFKC').trimStart()))return '첫 글자로 =, +, -, @ 기호를 사용할 수 없습니다.';
  return '';
}
function showScoreReview(){
  if(!needsScoreReview(st) || !$('#finish'))return;
  $('#msg').textContent=scoreNotice(st.attempt.reviewStatus);
  $('#finish').textContent='담당자 요청 시 같은 내용 재전송';
}
function scoreNotice(status){
  const unconfirmed='평가 접수를 확인하지 못했습니다. 작성한 내용은 유지됩니다. ';
  if(status===422)return unconfirmed+'접수 내역을 대조해야 하므로 담당자 확인 전에는 이 문항을 다시 제출하지 마세요. '+privateContact;
  if(status===409)return unconfirmed+'기존 제출 건과 내용이 일치하지 않습니다. 새로 제출하지 마세요. '+privateContact;
  if(status===403)return unconfirmed+privateContact;
  if(status===400)return '평가 입력 형식을 확인해 주세요. 작성한 내용은 유지됩니다.';
  return unconfirmed+(status===429?'요청이 많으니 잠시 기다린 후 ':'')+'같은 내용으로 다시 제출해 주세요.';
}
async function submitScore(){
  if(pendingScore||st.closed)return;
  const v=issues();if(v.length){go(0);warn(v[0]);return}
  if(!st.rank.evidence||!st.rank.use){warn(!st.rank.evidence?['evidence','Q7-1 순위를 선택하세요.']:['use','Q7-2 순위를 선택하세요.']);return}
  const values=scoreValues();
  for(const [part,id] of [[0,'edetail'],[0,'risk'],[0,'comment'],[1,'reason']]){
    const message=proseIssue((part===0?values.score:values.rank)[id]);
    if(message){if(step!==part)go(part);warn([id,message]);return}
  }
  for(const field of ['missing','errors'])values.score[field]=String(Number(values.score[field]));
  const controller=new AbortController(),from=location.hash,finish=$('#finish'),msg=$('#msg');
  const current=()=>pendingScore===controller && location.hash===from && finish.isConnected;
  const setBusy=busy=>{
    for(const f of document.querySelectorAll('[data-step],#stage input,#stage textarea,#finish'))f.disabled=busy;
    $('#stage').setAttribute('aria-busy',String(busy));
  };
  pendingScore=controller;setBusy(true);msg.textContent='문항 평가를 제출하고 있습니다.';
  const timer=setTimeout(()=>controller.abort(),20000);
  let stopHere=false;
  try{
    const fingerprint=await digest(JSON.stringify(values));if(!current())return;
    if(needsScoreReview(st) && st.attempt.fingerprint!==fingerprint){stopHere=true;showScoreReview();return}
    st.attempt=attemptFor(st.attempt,fingerprint);
    if(!save()){
      msg.textContent='이 브라우저에 제출 번호를 저장할 수 없어 이번 요청은 전송하지 않았습니다. 탭을 닫거나 사이트 데이터를 지우지 말고, 저장 공간이 확보되면 같은 내용으로 제출해 주세요.';
      return;
    }
    await postSubmission('score',values,st.attempt.id,controller.signal);if(!current())return;
    delete st.attempt.reviewStatus;st.closed=true;st.receiptId=st.attempt.id;save();$('#done').hidden=false;msg.textContent='';progress();
  }catch(error){
    if(!current())return;
    if([409,422].includes(error.status)){stopHere=true;st.attempt.reviewStatus=error.status;save();progress();showScoreReview()}
    else msg.textContent=scoreNotice(error.status);
  }finally{
    clearTimeout(timer);if(current()){setBusy(false);finish.disabled=st.closed||stopHere}if(pendingScore===controller)pendingScore=null;
  }
}
function warn([name,message]){$('#msg').textContent=message;const f=document.querySelector(`[name="${name}"]`);if(f){f.focus();f.setCustomValidity(message);f.reportValidity();f.setCustomValidity('')}}
function go(n){step=n;draw();window.scrollTo(0,0)}function bindDetail(){document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>go(+b.dataset.step));$('#stage').addEventListener('input',e=>{const f=e.target;if(!f.name)return;state()[f.name]=f.type==='checkbox'?[...document.querySelectorAll(`[name="${f.name}"]:checked`)].map(x=>x.value):f.value;st.closed=false;delete st.receiptId;if($('#done')){$('#done').hidden=true;$('#finish').disabled=false}$('#msg').textContent='';showScoreReview();conditional();progress();save()});$('#stage').addEventListener('click',e=>{const b=e.target.closest('.cite');if(!b)return;const i=step===1?Number(b.closest('[data-answer]').dataset.answer):0;const r=refs(i).find(x=>x.num===Number(b.dataset.num));if(r?.url)window.open(r.url,'_blank','noopener,noreferrer')});draw()}
readLocation();
document.addEventListener('DOMContentLoaded',()=>{R=PUBLIC_DATA.rubric;route()},{once:true});
