(()=>{
'use strict';
const D=JSON.parse(document.getElementById('payload').textContent);
const $=s=>document.querySelector(s);
const topicNames={hospital:'临床医疗',consumer:'消费健康',research:'研究证据',business:'商业动态',regulation:'监管进展'};
const sectionCategories={research:{all:'全部',papers:'论文精选',methods:'工具方法',policy:'政策动态'},industry:{all:'全部',products:'新品方案',technology:'技术进展',business:'融资合作',regulation:'市场准入'}};
const selectedCategory={research:'all',industry:'all'};
const stageNames={design:'研究设计',data:'数据处理',analysis:'AI 分析',validation:'研究验证'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl=u=>{try{const x=new URL(u);return /^https?:$/.test(x.protocol)?x.href:'#';}catch{return '#';}};
const now=new Date();
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const todayMs=Date.parse(today+'T00:00:00Z');
const isCurrent=i=>{const age=(todayMs-Date.parse(i.date+'T00:00:00Z'))/86400000;return i.freshness==='fresh'&&i.tier!=='archive'&&age>=0&&age<=10;};
const current=D.items.filter(isCurrent),byId=Object.fromEntries(current.map(i=>[i.id,i]));
const history=(D.historyItems||[]).filter(i=>{const age=(todayMs-Date.parse(i.date+'T00:00:00Z'))/86400000;return age>=0&&age<=20&&!byId[i.id];});
const archiveById={...Object.fromEntries(history.concat(D.publishedArchiveItems||[],D.items.filter(i=>i.readerEvent)).map(i=>[i.id,i])),...byId};
if(D.publishedIssues)$('#v-daily').dataset.industry='';
const searchText=new Map(Object.values(archiveById).map(i=>[i.id,[i.t,i.te,i.s,i.se,i.src].join(' ').toLowerCase()]));
const hot=D.hot30.filter(i=>byId[i.id]);

const readerLaneLabels={consumer:'消费健康科技',medical:'医药研发与临床'};
const readerLaneFilters={
 consumer:{all:'全部',sleep:'睡眠呼吸',wearables:'可穿戴',home:'居家健康'},
 medical:{all:'全部',research:'研发进展',business:'融资交易',opinion:'行业观点'},
};
const readerPatterns={
 sleep:/睡眠|呼吸机|sleep|cpap|apnea/i,
 wearables:/可穿戴|智能戒指|手环|wearable|fitness tracker|smart ring|\boura\b|\bfitbit\b|\bwhoop\b/i,
 home:/居家|家用|家庭监测|home health|home monitoring|at-home/i,
 business:/融资|并购|收购|种子轮|天使轮|重组|funding|financ|acqui|merger|restructur|\bipo\b/i,
};
function readerLane(i){
 if(i.readerEvent)return i.readerEvent.lane;
 if(i.topics?.includes('consumer'))return 'consumer';
 const title=[i.t,i.te,i.src].join(' ');
 if(Object.values(readerPatterns).slice(0,3).some(pattern=>pattern.test(title)))return 'consumer';
 return 'medical';
}
function readerLabel(i){
 const kind=i.editorial?.reviews?.[0]?.kind;
 if(kind==='opinion')return '行业观点';
 if(readerPatterns.business.test([i.t,i.te].join(' '))&&/融资|种子轮|天使轮|funding|financ|seed round|investment/i.test([i.t,i.te].join(' ')))return '资本下注';
 if(kind==='research')return '研发进展';
 return '产业大事';
}
function newsTopic(i){
 const lane=readerLane(i),kind=i.editorial?.reviews?.[0]?.kind;
 if(i.readerEvent?.topic)return i.readerEvent.topic;
 if(lane==='medical')return kind==='policy'?'policy':kind==='product'?'approval':kind==='opinion'?'opinion':'business';
 const subject=[i.t,i.te,i.s].join(' ');
 if(readerPatterns.sleep.test(subject))return 'sleep';
 if(readerPatterns.home.test(subject)||/血糖|血压|监测系统/.test(subject))return 'home';
 return kind==='industry'?'business':'wearables';
}
function newsCard(i){
 const lane=readerLane(i),topic=D.newsroom.topics[lane][newsTopic(i)],event=i.readerEvent;
 const url=safeUrl(i.u),more=(i.provenance?.evidence_urls||[]).filter(u=>u!==i.u&&safeUrl(u)!=='#');
 return `<article class="reader-card news-card" data-event="${esc(event.id)}">
 <div class="reader-meta"><span>${esc(topic)}</span><span class="reader-stage">${esc(event.stage_label)}</span><span>${esc(i.src)}</span><time datetime="${esc(i.date)}">${esc(i.date)}</time><span class="reader-score">阅读价值 ${score(i)}</span></div>
 <h3><a href="${esc(articleHref(i))}">${esc(i.t||i.te)}</a></h3><p>${esc(i.s||i.se)}</p>
 <p class="reader-why"><strong>为什么看</strong> ${esc(event.why)}</p>
 <footer><a class="text-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">原文 ↗</a>${more.length?`<a class="text-link" href="${esc(articleHref(i))}">核验资料 →</a>`:''}</footer></article>`;
}
function readerCard(i,showReason){
 const label=i.readerEvent?.stage_label||readerLabel(i),reason=i.reasons?.[articleAudience(i)]||i.editorial?.reason;
 const url=safeUrl(i.u);
 return `<article class="reader-card"><div class="reader-meta"><span>${esc(label)}</span><span>${esc(readerLaneLabels[readerLane(i)])}</span><span>${esc(i.src)}</span><time datetime="${esc(i.date)}">${esc(i.date)}</time></div><h3><a href="${esc(articleHref(i))}">${esc(i.t||i.te)}</a></h3><p>${esc(excerpt(i,showReason?130:100))}</p>${showReason&&reason?`<p class="reader-why"><strong>为什么看</strong> ${esc(reason)}</p>`:''}${url!=='#'?`<a class="text-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">原文 ↗</a>`:''}</article>`;
}
function readerTimeline(rows,showReason){
 const groups=new Map();
 [...rows].sort((a,b)=>b.date.localeCompare(a.date)||(b.rel||0)-(a.rel||0)).forEach(i=>{
  if(!groups.has(i.date))groups.set(i.date,[]);
  groups.get(i.date).push(i);
 });
 return [...groups].map(([day,items])=>`<section class="reader-day"><h2><span>${day===today?'今天 · ':''}${esc(day)}</span>${D.newsroom?`<span class="news-day-count">${items.length} 条</span>`:''}</h2>${items.map(i=>D.newsroom&&i.readerEvent?newsCard(i):readerCard(i,showReason)).join('')}</section>`).join('')||'<p class="empty">这个范围暂无已核验动态。</p>';
}
function renderMarketWatch(target,show){
 const market=D.marketWatch;
 $(target).innerHTML=show&&market?.signals?.length?`<details class="panel market-watch"><summary>市场观察 · ${esc(market.date)} · ${market.signals.length} 个信号</summary><ul>${market.signals.map(signal=>`<li><small>${esc(signal.label)} · <time>${esc(signal.date)}</time></small><strong>${esc(signal.title)}</strong><p>${esc(signal.detail)}</p><a class="text-link" href="${esc(safeUrl(signal.url))}" rel="noopener noreferrer" target="_blank">${esc(signal.source)} 原文 ↗</a>${signal.support?` <a class="text-link" href="${esc(safeUrl(signal.support))}" rel="noopener noreferrer" target="_blank">交叉核对 ↗</a>`:''}</li>`).join('')}</ul></details>`:'';
}
function renderSelected(requested){
 const lane=Object.hasOwn(readerLaneLabels,requested)?requested:'all';
 renderMarketWatch('#selectedMarket',lane!=='medical');
 $('#selectedLanes').innerHTML=Object.entries({all:'全部',...readerLaneLabels}).map(([key,label])=>`<a href="#selected?lane=${key}" ${key===lane?'aria-current="page"':''}>${label}</a>`).join('');
 const publication=D.publicationIssue?.kind==='industry_edition'||D.publicationIssue?.date===today?D.publicationIssue:null;
 const issue=publication||currentEditions[0];
 const inLane=i=>lane==='all'||readerLane(i)===lane;
 if(D.newsroom){
  const rows=current.filter(inLane),ranked=hot.filter(inLane).slice(0,5);
  $('#selectedWindow').hidden=false;
  $('#selectedWindow').textContent=rows.length+` 条已核验动态 · 原文发布于 ${D.newsroom.days} 天内`;
  $('#selectedLayout').classList.toggle('newsroom-layout',ranked.length>0);
  $('#selectedHeadlinePanel').className='panel newsroom-hot';
  $('#selectedHeadlinePanel').hidden=!ranked.length;
  $('#selectedHeadlinePanel').innerHTML=`<header><h2>当前热点</h2><a class="text-link" href="#hot">完整榜单 →</a></header><ol id="selectedHighlights">${ranked.map((i,n)=>`<li><a href="${esc(articleHref(i))}"><span class="rank">${n+1}</span><span>${esc(i.t||i.te)}</span><span class="rank" aria-label="阅读价值 ${score(i)}">${score(i)}</span></a></li>`).join('')}</ol>`;
  $('#selectedRows').innerHTML=readerTimeline(rows,true);
  return;
 }
 const headlines=(issue?.item_ids||[]).map(id=>byId[id]).filter(i=>i&&inLane(i)).slice(0,5);
 $('#selectedHeadlinePanel').hidden=!headlines.length;
 $('#selectedHeadlinePanel h2').textContent=issue?.date===today?'今日看点':(issue?.date||'')+' 看点';
 $('#selectedHighlights').innerHTML=headlines.map(i=>`<li><a href="${esc(articleHref(i))}"><span>${esc(readerLabel(i))}</span> ${esc(i.t||i.te)}</a></li>`).join('');
 $('#selectedRows').innerHTML=readerTimeline(current.filter(inLane),true);
}
function renderReaderLane(lane,requested){
 const filters=D.newsroom?{all:'全部',...D.newsroom.topics[lane]}:readerLaneFilters[lane],key=Object.hasOwn(filters,requested)?requested:'all';
 const wanted=$('#'+lane+'Search').value.trim().toLowerCase();
 if(lane==='consumer')renderMarketWatch('#consumerMarket',key==='all'&&!wanted);
 $('#'+lane+'Filters').innerHTML=Object.entries(filters).map(([code,label])=>`<a href="#${lane}?kind=${code}" ${code===key?'aria-current="page"':''}>${label}</a>`).join('');
 const inFilter=i=>{
  if(key==='all')return true;
  if(D.newsroom&&i.readerEvent)return newsTopic(i)===key;
  if(key==='research')return i.editorial?.reviews?.[0]?.kind==='research'||i.categories?.research?.includes('papers');
  if(key==='opinion')return readerLabel(i)==='行业观点';
  return readerPatterns[key].test([i.t,i.te,i.src].join(' '));
 };
 const pool=D.publishedIssues?current:[...new Map(history.concat(current).map(i=>[i.id,i])).values()];
 const rows=pool.filter(i=>readerLane(i)===lane&&inFilter(i)&&(!wanted||searchText.get(i.id)?.includes(wanted)));
 $('#'+lane+'Status').textContent=D.newsroom?rows.length+` 条已核验动态 · 原文发布于 ${D.newsroom.days} 天内`:rows.length?rows.length+' 条动态':'';
 $('#'+lane+'Rows').classList.toggle('newsroom-timeline',!!D.newsroom);
 $('#'+lane+'Rows').innerHTML=readerTimeline(rows.filter(i=>!i.historical||i.editorial?.selected),!!D.publishedIssues);
}
for(const lane of Object.keys(readerLaneLabels)){
 $('#'+lane+'Search').addEventListener('input',()=>renderReaderLane(lane,new URLSearchParams(location.hash.split('?')[1]||'').get('kind')));
}

const collected=Date.parse(D.generatedAt),ageHours=(now-collected)/3600000;
const cstHour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hourCycle:'h23'}).format(now));
let warning='';
if(!Number.isFinite(collected)||ageHours>36)warning='数据更新已延迟，以下内容来自最近成功批次。请核对原文日期，稍后再查看更新。';
else if(D.asOf<today&&cstHour>=9)warning='今天的早间更新尚未完成，当前展示最近成功批次。';

if(warning){$('#staleNotice').textContent=warning;$('#staleNotice').hidden=false;}
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,3200);}
async function copy(value,message){try{await navigator.clipboard.writeText(value);toast(message);return true;}catch{toast('复制未成功，请长按选中页面文字复制。');return false;}}

const archiveMonths=(D.archiveMonths||[]).filter(m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m.month));
const monthlyData=new Map(),archiveRequests=new Map();
function loadArchive(month){
 if(monthlyData.has(month))return Promise.resolve(monthlyData.get(month));
 if(!archiveMonths.some(m=>m.month===month))return Promise.reject(Error('Unknown month'));
 if(!archiveRequests.has(month))archiveRequests.set(month,(async()=>{
  const response=await fetch('api/v1/archive/'+month+'.json');if(!response.ok)throw Error('Archive unavailable');
  const data=await response.json();if(data.month!==month||data.kind!=='retrospective'||!Array.isArray(data.items)||!Array.isArray(data.editions))throw Error('Invalid archive');
  monthlyData.set(month,data);return data;
 })().finally(()=>archiveRequests.delete(month)));
 return archiveRequests.get(month);
}
function awaitArchive(month,target,rerender){
 const hash=location.hash;target.innerHTML='<p class="empty" role="status">正在载入月度资料…</p>';
 loadArchive(month).then(()=>{if(location.hash===hash)rerender();}).catch(()=>{if(location.hash!==hash)return;target.innerHTML='<div class="empty" role="alert">月度资料暂时无法载入。<br><button class="button secondary" type="button">重试</button></div>';target.querySelector('button').onclick=()=>awaitArchive(month,target,rerender);});
}
function articleAudience(i,section){return ['research','industry'].includes(section)&&(i.sections||[]).includes(section)?section:(i.sections||[]).includes('research')?'research':'industry';}
function articleHref(i,section){return '#article?'+new URLSearchParams({id:i.id,section:articleAudience(i,section),...(i.archiveMonth?{month:i.archiveMonth}:{})});}
function renderArticle(params){
 const month=params.get('month');if(month&&archiveMonths.some(m=>m.month===month)&&!monthlyData.has(month)){awaitArchive(month,$('#articleReader'),()=>renderArticle(params));return;}
 const id=params.get('id'),i=month?monthlyData.get(month)?.items.find(i=>i.id===id):(Object.hasOwn(archiveById,id)?archiveById[id]:null);
 if(!i){$('#articleReader').innerHTML='<a class="text-link" href="#jingxuan">← 返回医学科研</a><h1>这篇内容暂不可用</h1><p class="muted">请返回信息流查看当前收录的内容。</p>';return;}
 const audience=articleAudience(i,params.get('section')),event=i.readerEvent;
 const home=event?.lane||(audience==='research'?'jingxuan':'industry'),reason=i.reasons?.[audience],url=safeUrl(i.u);
 const evidence=(event?i.provenance?.evidence_urls||[]:[]).filter(u=>u!==i.u&&safeUrl(u)!=='#');
 const details=event?`<span>${esc(event.region)}</span><span>${esc(event.stage_label)}</span><span>事件日期 ${esc(event.event_date)}</span>`:'';
 $('#articleReader').innerHTML=`<a class="text-link" href="#${home}${month?'?month='+encodeURIComponent(month):''}">← 返回${readerLaneLabels[home]||(audience==='research'?'医学科研':'产业前沿')}</a><h1>${esc(i.t||i.te)}</h1><div class="meta"><span>${esc(i.src)}</span><span class="pill">${esc(i.sourceType)}</span><time>${esc(i.date)}</time>${details}</div>${reason?`<section class="reader-reason"><h2>推荐理由</h2><p>${esc(reason)}</p></section>`:''}<section class="reader-summary"><h2>内容摘要</h2><p>${esc(i.s||i.se||'来源未提供摘要，请前往来源阅读。')}</p></section><div class="reader-source">${url!=='#'?`<a class="button" href="${esc(url)}" target="_blank" rel="noopener noreferrer">前往来源阅读全文 ↗</a>`:'<p class="muted">原文链接暂不可用。</p>'}</div>${evidence.length?`<section class="news-evidence"><h2>核验资料</h2><ul>${evidence.map((u,n)=>`<li><a class="text-link" href="${esc(safeUrl(u))}" target="_blank" rel="noopener noreferrer">${esc(new URL(u).hostname)} · 资料 ${n+1} ↗</a></li>`).join('')}</ul></section>`:''}`;
 document.querySelectorAll(`.nav-link[href="#${home}"],.mobile-nav a[href="#${home}"]`).forEach(a=>a.setAttribute('aria-current','page'));
}
function score(i){return Number.isFinite(i.rel)?Math.round(Math.max(0,Math.min(98,i.rel))):'待评';}
function excerpt(i,limit=210){const text=(i.s||i.se||'来源未提供摘要，请阅读原文。').trim();if(text.length<=limit)return text;const head=text.slice(0,limit);const stop=Math.max(head.lastIndexOf('。'),head.lastIndexOf('. '),head.lastIndexOf('；'));return stop>limit/2?head.slice(0,stop+1):head+'…';}
function hotVisual(i){
 const image=safeUrl(i.image),source=safeUrl(i.imageSource||i.u);
 if(image==='#'||source==='#')return '';
 return `<figure class="hot-visual"><a href="${esc(source)}" target="_blank" rel="noopener noreferrer"><img src="${esc(image)}" alt="${esc(i.imageAlt||i.src+'的原文配图')}" loading="lazy" decoding="async" referrerpolicy="no-referrer"><figcaption>原文配图 ↗</figcaption></a></figure>`;
}
function renderHot(){
 const rows=hot.slice(0,10);
 $('#hotUpdated').textContent=(Number.isFinite(collected)?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(collected))+' 更新 · ':'')+'按阅读价值排序';
 $('#hotRows').innerHTML=rows.length?'<div class="hot-podium">'+rows.slice(0,3).map((i,n)=>`<article class="hot-card hot-place-${n+1}${hotVisual(i)?' has-image':''}"><div class="hot-kicker">${String(n+1).padStart(2,'0')} <span>${esc(i.sourceType)}</span></div><div class="hot-feature-body"><div><h2><a href="${esc(articleHref(i))}">${esc(i.t||i.te)}</a></h2><p class="hot-summary">${esc(excerpt(i,n===0?220:110))}</p></div>${hotVisual(i)}</div><div class="hot-bottom"><div><span>${esc(i.src)}</span><time>原文 ${esc(i.date)}</time></div><div class="hot-number">${score(i)}<small>阅读价值</small></div></div></article>`).join('')+'</div>'+(rows.length>3?'<div class="hot-list-heading">继续看 <span>04—'+String(rows.length).padStart(2,'0')+'</span></div>':'')+'<div class="hot-list">'+rows.slice(3).map((i,n)=>`<article class="hot-row${hotVisual(i)?' has-image':''}"><span class="hot-order">${String(n+4).padStart(2,'0')}</span><div><h3><a href="${esc(articleHref(i))}">${esc(i.t||i.te)}</a></h3><p>${esc(excerpt(i,120))}</p><span class="meta">${esc(i.src)} · ${esc(i.date)}</span></div>${hotVisual(i)}<div class="hot-number">${score(i)}<small>阅读价值</small></div></article>`).join('')+'</div>':'<p class="empty">当前暂无符合条件的热点。</p>';
 $('#hotRows').querySelectorAll('.hot-visual img').forEach(img=>img.addEventListener('error',()=>{const figure=img.closest('figure');figure.closest('article').classList.remove('has-image');figure.remove();},{once:true}));
}

function editorialDetails(i){const e=i.editorial;if(!e?.reviews?.length)return '';const names={significance:'实质份量',novelty:'信息增量',evidence:'证据支持',relevance:'读者相关',usefulness:'可用性'};return `<details class="editorial-details"><summary>评分依据 · 两次评估</summary>${e.reviews.map((r,n)=>`<p>第 ${n+1} 次：${esc(r.total)} 分 · ${Object.entries(r.axes||{}).map(([k,v])=>`${esc(names[k]||k)} ${esc(v)}`).join(' / ')}</p>`).join('')}<p>基于来源摘要或官方原文摘录；入选门槛 ${esc(e.threshold)} 分。模型：${esc(e.reviews[0].receipt?.model||'')}。</p></details>`;}
function card(i,n,section){const audience=articleAudience(i,section);const reason=i.reasons?.[audience];return `<article class="intel"><div class="meta"><span>${esc(i.src)}</span><span class="pill">${esc(i.sourceType)}</span><time>${esc(i.date)}</time><span class="score-badge" title="两次模型评估的阅读价值；不是临床证据评级">阅读价值 <b>${score(i)}</b></span></div><div class="card-head"><h3><a href="${esc(articleHref(i,audience))}">${esc(i.t||i.te)}</a></h3></div><p class="summary">${esc(excerpt(i))}</p><div class="card-tags">${i.topics.slice(0,2).map(t=>`<span class="pill">${esc(topicNames[t]||t)}</span>`).join('')}${(audience==='research'?(i.stages||[]):[]).map(t=>`<span class="pill">${esc(stageNames[t]||t)}</span>`).join('')}</div>${reason?`<p class="recommendation"><strong>${audience==='research'?'研究价值':'产业价值'}：</strong>${esc(reason)}</p>`:''}${editorialDetails(i)}</article>`;}

function list(el,items){el.innerHTML=items.length?items.map((i,n)=>card(i,n+1)).join(''):'<p class="empty">今日暂无新条目，或没有符合条件的情报。</p>';}
const dateOpen={research:new Map(),industry:new Map()};
function timelineArchives(section){
 const missing=archiveMonths.filter(m=>!monthlyData.has(m.month));
 const status=$('#'+section+'ArchiveStatus');
 if(!missing.length){status.replaceChildren();return;}
 status.textContent='正在载入过往内容…';
 const hash=location.hash;
 Promise.all(missing.map(m=>loadArchive(m.month))).then(()=>{if(location.hash===hash)renderSection(section);}).catch(()=>{
  if(location.hash!==hash)return;
  status.innerHTML='过往内容暂未载入。<button class="text-link" type="button">重试</button>';
  status.querySelector('button').onclick=()=>timelineArchives(section);
 });
}
function renderSection(section){
 const category=selectedCategory[section],q=$('#'+section+'Search').value.trim().toLowerCase();
 const extra=section==='research'?$('#researchStage').value:$('#industryScope').value;
 const requested=new URLSearchParams(location.hash.split('?')[1]||'').get('month');
 const month=archiveMonths.some(m=>m.month===requested)?requested:null;
 if(month&&!monthlyData.has(month)){awaitArchive(month,section==='research'?$('#topRows'):$('#industryRows'),()=>renderSection(section));return;}
 if(!month)timelineArchives(section);
 const pool=month?monthlyData.get(month).items:[...new Map(history.concat([...monthlyData.values()].flatMap(m=>m.items),current).map(i=>[i.id,i])).values()];
 const rows=pool.filter(i=>(i.sections||[]).includes(section)&&
   (section!=='industry'||byId[i.id]||(i.editorial?.status==='scored'&&i.editorial.selected&&i.sections?.length===1&&i.editorial.policy_version===D.editorialPolicyVersion))&&(category==='all'||(i.categories?.[section]||[]).includes(category))&&
   (extra==='all'||(section==='research'?(i.stages||[]):i.topics).includes(extra))&&
   (!q||(searchText.get(i.id)||[i.t,i.te,i.s,i.se,i.src].join(' ').toLowerCase()).includes(q)));
 const routeName=section==='research'?'jingxuan':'industry';
 $('#'+section+'Tabs').innerHTML=Object.entries(sectionCategories[section]).map(([key,label])=>`<a href="#${routeName}?category=${key}" ${key===category?'aria-current="page"':''}>${label}</a>`).join('');
 const highlights=rows.filter(i=>byId[i.id]&&Number.isFinite(i.rel)).sort((a,b)=>(b.rel||0)-(a.rel||0)).slice(0,5);
 $('#'+section+'Highlights').innerHTML=highlights.length?highlights.map(i=>`<li><a href="${esc(articleHref(i,section))}"><strong>${esc(i.t||i.te)}</strong><span class="highlight-summary">${esc(excerpt(i,100))}</span></a><span class="highlight-score">${score(i)}<small>阅读价值</small></span></li>`).join(''):'<li>当前没有符合条件的内容</li>';
 $('#'+section+'Count').textContent=`${rows.length} 条匹配内容`;
 const groups=new Map();
 [...rows].sort((a,b)=>b.date.localeCompare(a.date)).forEach(i=>{if(!groups.has(i.date))groups.set(i.date,[]);groups.get(i.date).push(i);});
 if(section==='research'){const show=category==='policy';$('#researchHighlights').closest('.highlights').hidden=show;$('#researchSearch').closest('.section-filters').hidden=show;$('#researchArchiveStatus').hidden=show;$('#topRows').hidden=show;$('#policyMap').hidden=!show;if(show)renderPolicies();}
 const target=section==='research'?$('#topRows'):$('#industryRows');
 target.innerHTML=rows.length?[...groups].map(([day,items],index)=>{
  const open=dateOpen[section].has(day)?dateOpen[section].get(day):index===0;
  const d=new Date(day+'T00:00:00Z'),label=Number(day.slice(5,7))+'月'+Number(day.slice(8))+'日';
  const weekday=new Intl.DateTimeFormat('zh-CN',{weekday:'long',timeZone:'UTC'}).format(d);
  return `<details class="date-group" data-date="${esc(day)}" ${open?'open':''}><summary><time datetime="${esc(day)}">${esc(label)}</time><span class="date-chevron" aria-hidden="true">›</span><span class="date-meta">${esc(weekday)} · ${items.length} 条</span></summary><div class="date-articles">${items.map((i,n)=>card(i,n+1,section)).join('')}</div></details>`;
 }).join(''):'<p class="empty">当前暂无符合条件的内容。可以切换栏目或清除筛选条件。</p>';
 target.querySelectorAll('.date-group').forEach(group=>group.addEventListener('toggle',()=>dateOpen[section].set(group.dataset.date,group.open)));

}
for(const section of ['research','industry']){
 $('#'+section+'Search').addEventListener('input',()=>renderSection(section));
}
$('#researchStage').addEventListener('change',()=>renderSection('research'));
$('#industryScope').addEventListener('change',()=>renderSection('industry'));
function renderFeed(){const q=$('#search').value.trim().toLowerCase(),topic=$('#topicFilter').value,source=$('#sourceFilter').value;const rows=current.filter(i=>(topic==='all'||i.topics.includes(topic))&&(source==='all'||i.sourceType===source)&&(!q||(searchText.get(i.id)||[i.t,i.te,i.s,i.se,i.src].join(' ').toLowerCase()).includes(q)));list($('#feedRows'),rows);$('#resultCount').textContent=`找到 ${rows.length} 条情报`;}

$('#search').addEventListener('input',renderFeed);$('#topicFilter').addEventListener('change',renderFeed);$('#sourceFilter').addEventListener('change',renderFeed);
const digestLabels={policy:'政策动态',papers:'论文研究',methods:'工具方法',business:'融资合作',regulation:'市场准入',products:'新品方案',technology:'技术进展',overview:'产业动态'};
function digestCategory(i){const cats=Object.values(i.categories||{}).flat();return Object.keys(digestLabels).find(k=>cats.includes(k))||'overview';}
const currentEditions=(D.dailyIssues||[]).map(e=>({...e,item_ids:e.item_ids.filter(id=>byId[id]&&byId[id].date===e.date)})).filter(e=>e.item_ids.length);
const editions=[...currentEditions,...(D.historyIssues||[]).filter(e=>!currentEditions.some(c=>c.date===e.date)).map(e=>({...e,item_ids:e.item_ids.filter(id=>archiveById[id]?.date===e.date)})).filter(e=>e.item_ids.length)].sort((a,b)=>b.date.localeCompare(a.date));
let briefing='';
function allEditions(){
 const map=new Map(editions.map(e=>[e.date,{...e,headline:archiveById[e.item_ids[0]]?.t||archiveById[e.item_ids[0]]?.te,count:e.item_ids.length}]));
 for(const month of archiveMonths)for(const e of monthlyData.get(month.month)?.editions||month.editions)map.set(e.date,{...e,archiveMonth:month.month,count:e.count??e.item_ids?.length});
 for(const e of D.publishedIssues||[])map.set(e.date,{...e,headline:archiveById[e.headline_id]?.t||(e.review_status==='awaiting_review'?'稿件待核验':'本期暂无达标事件'),count:e.item_ids.length});
 return [...map.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
function reportKey(date,period){
 if(period==='month')return date.slice(0,7);
 const monday=new Date(date+'T00:00:00Z');
 monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
 return monday.toISOString().slice(0,10);
}
function renderPeriod(period,requested){
 const label=period==='week'?'奇点周报':'奇点月报';
 const link=key=>'#daily?period='+period+'&edition='+key;
 const publication=D.publicationIssue?.date===today?D.publicationIssue:null;
 const catalog=allEditions().filter(e=>!publication||e.date!==publication.date);
 if(publication)catalog.unshift(publication);
 const groups=new Map();
 for(const e of catalog){
  const key=reportKey(e.date,period);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(e);
 }
 const key=groups.has(requested)?requested:groups.keys().next().value;
 $('#periodIndexTitle').textContent=label;
 $('#periodTitle').textContent=key?label+' · '+key:label;
 $('#periodDates').innerHTML=[...groups.keys()].map(k=>`<a href="${esc(link(k))}" ${k===key?'aria-current="page"':''}>${esc(k)}</a>`).join('');
 $('#periodSelect').innerHTML=[...groups.keys()].map(k=>`<option value="${esc(k)}">${esc(k)}</option>`).join('');
 $('#periodSelect').value=key||'';
 $('#periodSelect').disabled=!key;
 $('#periodSelect').onchange=e=>{location.hash=link(e.target.value);};
 const entries=groups.get(key)||[];
 const missing=[...new Set(entries.map(e=>e.archiveMonth).filter(m=>m&&!monthlyData.has(m)))];
 $('#periodStories').replaceChildren();
 $('#periodCopy').disabled=true;
 if(missing.length){
  const expectedHash=location.hash;
  $('#periodStatus').textContent='正在载入日报档案…';
  Promise.all(missing.map(loadArchive)).then(()=>{if(location.hash===expectedHash)renderPeriod(period,key);},()=>{
   if(location.hash!==expectedHash)return;
   const retry=document.createElement('button');
   retry.type='button';retry.textContent='重试';retry.onclick=()=>renderPeriod(period,key);
   $('#periodStatus').replaceChildren('日报档案加载失败。 ',retry);
  });
  return;
 }
 const rows=new Map();
 for(const e of entries){
  const items=e.archiveMonth?monthlyData.get(e.archiveMonth).items:null;
  for(const id of e.item_ids||[]){
   const item=items?items.find(i=>i.id===id):archiveById[id];
   if(item&&!rows.has(id))rows.set(id,{item,date:e.date});
  }
 }
 $('#periodStatus').textContent=rows.size?`依据 ${entries.length} 期已收录日报汇编 · ${rows.size} 条${entries.some(e=>e.archiveMonth)?' · 含回溯整理':''}`:'这段时间暂无已收录日报。';
 $('#periodStories').innerHTML=Object.entries(readerLaneLabels).map(([lane,name])=>{
  const items=[...rows.values()].filter(({item})=>readerLane(item)===lane);
  return items.length?`<section class="reader-day"><h2>${name}</h2>${items.map(({item,date})=>readerCard(item,false)+`<a class="text-link" href="#daily?date=${esc(date)}">回看 ${esc(date)} 日报 →</a>`).join('')}</section>`:'';
 }).join('');
 const reportUrl=new URL(link(key||''),location.href).href;
 $('#periodShare').disabled=!key;
 $('#periodShare').onclick=()=>copy(reportUrl,'本期链接已复制');
 $('#periodCopy').disabled=!rows.size;
 $('#periodCopy').onclick=()=>copy([label+' · '+key,...[...rows.values()].map(({item})=>(item.t||item.te)+'\n'+safeUrl(item.u))].join('\n\n'),'本期已复制');
}
function renderReports(params){
 const requested=params.get('period');
 const period=['week','month'].includes(requested)?requested:'day';
 document.querySelectorAll('#reportTabs a').forEach((link,i)=>{
  if(period===['day','week','month'][i])link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
 });
 $('#periodReport').hidden=period==='day';
 $('#periodReport').nextElementSibling.hidden=period!=='day';
 if(period==='day')renderDaily(params.get('date'));
 else renderPeriod(period,params.get('edition'));
}
function dailyCalendar(dateValue,catalog,publication){
 const [year,month,day]=dateValue.split('-').map(Number),first=new Date(Date.UTC(year,month-1,1)),days=new Date(Date.UTC(year,month,0)).getUTCDate();
 const prefix=dateValue.slice(0,7),available=new Set(catalog.filter(e=>e.date.startsWith(prefix)).map(e=>e.date));if(publication?.date.startsWith(prefix))available.add(publication.date);
 const weeks=['一','二','三','四','五','六','日'],weekday=weeks[(new Date(dateValue+'T00:00:00Z').getUTCDay()+6)%7];
 const cells=Array.from({length:(first.getUTCDay()+6)%7},()=>'<span class="calendar-gap"></span>');
 for(let n=1;n<=days;n++){const key=prefix+'-'+String(n).padStart(2,'0');cells.push(available.has(key)?`<a href="#daily?date=${key===publication?.date?'today':key}" aria-label="${key} 日报" ${n===day?'aria-current="date"':''}><span aria-hidden="true"></span></a>`:`<span class="calendar-empty" aria-label="${key} 未收录日报" title="${n} 日 · 未收录日报"></span>`);}
 return `<div class="calendar-stamp"><small>阅读档案</small><strong>${String(day).padStart(2,'0')}</strong><span>${year} 年 ${month} 月</span><span>星期${weekday}</span></div><div class="calendar-month"><header><b>${month} 月</b><span>本月 ${available.size} 期</span></header><div class="calendar-week">${weeks.map(w=>'<span>'+w+'</span>').join('')}</div><div class="calendar-grid">${cells.join('')}</div></div>`;
}
function renderDaily(requested){
 const publication=D.publicationIssue?.date===today?D.publicationIssue:null,catalog=allEditions();
 const selected=D.publishedIssues?(!requested||requested==='today'?D.publicationIssue.date:requested):requested||(publication?'today':catalog[0]?.date);
 const edition=selected==='today'?publication:catalog.find(e=>e.date===selected);
 const isPublication=edition===publication&&!!publication;
 const selectedDate=edition?.date||(/^\d{4}-\d{2}-\d{2}$/.test(selected||'')?selected:today);
 $('#editorialIssue').hidden=selectedDate!=='2026-11-23';
 const groups=new Map();for(const e of catalog){const month=e.date.slice(0,7);if(!groups.has(month))groups.set(month,[]);groups.get(month).push(e);}
 $('#dailyDates').innerHTML=(publication&&publication.kind!=='industry_edition'?`<a class="today-edition" href="#daily?date=today" ${isPublication?'aria-current="page"':''}><time>${esc(publication.date.slice(8))}</time><span>今日要闻<small>${publication.item_ids.length} 篇精选</small></span></a>`:'')+[...groups].map(([month,rows])=>`<details class="digest-month" ${selectedDate.startsWith(month)?'open':''}><summary>${esc(month.replace('-',' 年 '))} 月 <span>${rows.length}</span></summary>${rows.map(e=>`<a href="#daily?date=${esc(e.date)}" ${e.date===selectedDate?'aria-current="page"':''}><time datetime="${esc(e.date)}">${esc(e.date.slice(8))}</time><span>${esc(e.headline||'历史日报')}<small>${e.archiveMonth?'回溯整理 · ':''}${e.count} 条</small></span></a>`).join('')}</details>`).join('')||'<p class="digest-no-dates">暂无日报</p>';
 $('#dailyDateSelect').innerHTML=(publication&&!D.publishedIssues?`<option value="today">${esc(publication.date)} · 今日出刊</option>`:'')+catalog.map(e=>`<option value="${esc(e.date)}">${esc(e.date)} · ${e.count} 件大事${e.archiveMonth?' · 回溯':''}</option>`).join('');
 $('#dailyDateSelect').value=isPublication?'today':edition?edition.date:'';$('#dailyDateSelect').disabled=!catalog.length&&!publication;
 $('#dailyCalendar').innerHTML=dailyCalendar(selectedDate,catalog,publication);
 $('#dailyDate').textContent=selectedDate.replaceAll('-','.');
 const month=edition?.archiveMonth;
 $('#monthlyLinks').innerHTML=month?`<p>本月资料按原文日期回溯整理，未收录的日期不补写日报。</p><div class="actions"><a href="#jingxuan?month=${month}" class="text-link">浏览本月科研资料 →</a><a href="#industry?month=${month}" class="text-link">浏览本月产业资料 →</a><a href="archive/${month}/daily.md" download class="text-link">下载日报合订本 ↓</a><a href="archive/${month}/records.json" download class="text-link">原始记录 ↓</a></div>`:'';
 if(month&&!monthlyData.has(month)){$('#dailyTitle').textContent='历史日报';$('#dailyMeta').textContent='正在载入';$('#dailyUpdate').textContent='按原文日期回溯整理，不代表当日实际出刊。';$('#copyBtn').disabled=true;awaitArchive(month,$('#dailyStories'),()=>renderDaily(requested));return;}
 const source=month?Object.fromEntries(monthlyData.get(month).items.map(i=>[i.id,i])):archiveById;
 const rows=edition?(edition.item_ids||[]).map(id=>source[id]).filter(Boolean):[];
 $('#shareBtn').textContent=D.publishedIssues?'分享本期日报':'分享网站';
 $('#shareBtn').dataset.date=D.publishedIssues&&edition?edition.date:'';
 if(edition?.kind==='industry_edition'){
  renderIndustryEdition(edition,rows);
  return;
 }
 $('#dailyTitle').textContent=rows.length?`${isPublication?'今日阅读 ·':month?'历史回溯 ·':'这一天的'} ${rows.length} 件 AI 医疗大事`:'这一天暂无已收录要闻';
 $('#dailyUpdate').textContent=month?'按原文日期回溯整理，不代表当日实际出刊。':'更新于 '+(Number.isFinite(collected)?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(new Date(collected)):'未知')+'（北京时间）'+(isPublication?' · 本期选自近三日原文，每篇保留原始发布日期。':' · 按原文发布日期归档。');
 $('#dailyMeta').innerHTML=rows.length?`<span><b>${rows.length}</b> 件大事</span><span><b>${new Set(rows.map(i=>i.src)).size}</b> 个来源</span><span class="digest-minutes">约 ${edition.minutes} 分钟读完</span>`:'有值得关注的新进展时，会整理在这里。';
 $('#dailyStories').innerHTML=rows.map((i,n)=>`<article class="digest-story"><span class="digest-number">${String(n+1).padStart(2,'0')}</span><div><p class="digest-category">${esc(digestLabels[digestCategory(i)])}</p><h2><a href="${esc(articleHref(i))}">${esc(i.t||i.te)}</a></h2><p class="digest-summary">${esc(excerpt(i,360))}</p><div class="digest-source"><span>${esc(i.src)}</span><time>原文 ${esc(i.date)}</time><a href="${esc(safeUrl(i.u))}" target="_blank" rel="noopener noreferrer">原文 ↗</a></div></div></article>`).join('');
 briefing=rows.length?`奇点医研 · 奇点日报 · ${edition.date}\n${month?'历史回溯整理 · ':''}${rows.length} 件 AI 医疗大事\n\n`+rows.map((i,n)=>`${String(n+1).padStart(2,'0')} · ${digestLabels[digestCategory(i)]}\n${i.t||i.te}\n${i.s||i.se||'来源未提供摘要，请阅读原文。'}\n${i.src} · ${i.date}\n${safeUrl(i.u)}\n`).join('\n'):'这一天暂无已收录条目。';
 if(isPublication)briefing=publication.text;
 $('#copyBtn').disabled=!rows.length;
}
function renderIndustryEdition(edition,rows){
 const updated=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'}).format(new Date(edition.updated_at));
 const awaiting=edition.review_status==='awaiting_review';
 $('#dailyTitle').textContent=rows.length?`${rows.length} 件健康产业要闻`:awaiting?'本期稿件待核验':'本期暂无达标事件';
 $('#dailyUpdate').textContent='更新于 '+updated+'（北京时间）';
 $('#dailyMeta').textContent=rows.length?`约 ${edition.minutes} 分钟读完`:awaiting?'核验完成后更新。':'本期暂无通过核验和评分的产业事件。';
 const story=(i,headline=false)=>`<article class="edition-story${headline?' edition-headline':''}" data-event="${esc(i.readerEvent.id)}"><p class="digest-category">${headline?'头条 · '+esc(readerLaneLabels[i.readerEvent.lane])+' · ':''}${esc(i.readerEvent.stage_label)}</p><${headline?'h2':'h3'}><a href="${esc(articleHref(i))}">${esc(i.t)}</a></${headline?'h2':'h3'}><p>${esc(i.s)}</p><p><strong>为什么看</strong> ${esc(i.readerEvent.why)}</p><div class="digest-source"><span>${esc(i.src)}</span><time datetime="${esc(i.date)}">原文 ${esc(i.date)}</time><a href="${esc(safeUrl(i.u))}" target="_blank" rel="noopener noreferrer">原文 ↗</a></div></article>`;
 const rest=rows.filter(i=>i.id!==edition.headline_id),lead=rows.find(i=>i.id===edition.headline_id);
 const lanes=Object.entries(readerLaneLabels).map(([lane,label])=>`<section data-lane="${lane}"><h2>${label}</h2>${rest.filter(i=>i.readerEvent.lane===lane).map(i=>story(i)).join('')||'<p class="muted">暂无其他达标事件</p>'}</section>`);
 const revisions=(edition.revisions||[]).map(r=>`<li>${esc(r.date)} · ${esc(r.note)}</li>`).join('');
 const previous=edition.last_published_date;
 const previousLink=!lead&&/^\d{4}-\d{2}-\d{2}$/.test(previous||'')?`<p><a class="text-link" href="#daily?date=${previous}">读 ${previous} 日报 →</a></p>`:'';
 $('#dailyStories').innerHTML=previousLink+(lead?story(lead,true)+'<div class="edition-lanes">'+lanes.join('')+'</div>':'')+(revisions?'<h2>修订记录</h2><ul>'+revisions+'</ul>':'');
 briefing=edition.text;
 $('#copyBtn').disabled=false;
}
$('#dailyDateSelect').onchange=e=>{location.hash='daily?date='+e.target.value;};
$('#copyBtn').onclick=()=>copy(briefing,'日报已复制');$('#copyWechat').onclick=()=>copy('13028564458','微信号已复制，请到微信搜索添加');

function renderPolicies(){
 const region=$('#policyRegion').value;
 const rows=(D.policyTimeline?.items||[]).filter(i=>region==='all'||(region==='pilot'?i.pilot:i.country===region)).sort((a,b)=>a.date.localeCompare(b.date));
 $('#policyRows').innerHTML=['中国','美国'].map((country,index)=>{
  const nodes=rows.filter(i=>i.country===country);if(!nodes.length)return '';
  return `<section class="policy-lane" data-country="${country}"><header class="policy-lane-header"><h2 id="policy-country-${index}">${country}<small>${nodes.length} 个政策节点</small></h2><p>早期 → 近期 · 左右滑动</p></header><div class="policy-scroll" role="region" tabindex="0" aria-labelledby="policy-country-${index}"><ol class="policy-track">${nodes.map(i=>`<li class="policy-stop"><a class="policy-node" href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(i.date+' '+i.title+'，打开官方原文')}"><time datetime="${esc(i.date)}">${esc(i.date)}</time><div class="policy-node-body"><span class="pill">${esc(i.kind)}</span><h3>${esc(i.title)}</h3><p class="policy-change">${esc(i.change)}</p><span class="policy-open">${esc(i.source)} · 原文 ↗</span></div></a><details class="policy-detail"><summary>政策解读与适用边界</summary><p><strong>对你意味着什么 · 编辑解读：</strong>${esc(i.meaning)}</p><p>${esc(i.boundary)}</p>${i.date_note?`<p>${esc(i.date_note)}</p>`:''}</details></li>`).join('')}</ol></div></section>`;
 }).join('')||'<p class="empty">暂无相关节点</p>';
}
$('#policyRegion').addEventListener('change',renderPolicies);
if(today>='2026-10-05'){$('#groupCode').hidden=true;$('#groupDownload').hidden=true;$('#groupExpiry').textContent='本期入群二维码已过期，请添加下方微信获取新的入群方式。';}

const themeQuery=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
function applyTheme(mode){
 document.documentElement.dataset.themeMode=mode;
 const dark=mode==='dark'||(mode==='system'&&themeQuery?.matches);
 document.documentElement.dataset.theme=dark?'dark':'light';
 document.querySelector('meta[name="theme-color"]').content=dark?'#171d1f':'#f7f8f5';
 document.querySelectorAll('[data-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeChoice===mode)));
 document.querySelectorAll('.theme-caption').forEach(el=>el.textContent={dark:'深色模式',light:'浅色模式',system:'跟随系统'}[mode]);
}
for(const b of document.querySelectorAll('[data-theme-choice]'))b.onclick=()=>{const mode=b.dataset.themeChoice;try{localStorage.setItem('sih-theme',mode);}catch{}applyTheme(mode);};
themeQuery?.addEventListener('change',()=>{if(document.documentElement.dataset.themeMode==='system')applyTheme('system');});
applyTheme(document.documentElement.dataset.themeMode||'system');
const base='https://zhangminton731-a11y.github.io/ai-health-intel/';
$('#rssUrl').textContent=base+'feed.xml';$('#copyRss').onclick=()=>copy(base+'feed.xml','RSS 地址已复制');
$('#accessFreshness').textContent='数据截至 '+D.asOf;
$('#connectPreviewHint').hidden=!(location.protocol==='file:'||['localhost','127.0.0.1'].includes(location.hostname));
$('#skillPrompt').textContent=`请从 ${base}sih-intel.zip 下载奇点医研 Skill，先检查文件，再按照当前客户端的技能安装规则安装。已有同名技能时先比较差异并保留旧版本，不直接覆盖。安装后告知是否需要新开会话，再读取来源健康并返回医学科研精选最多 5 条，附日期、来源和原文；不足则如实说明。`;
$('#mcpConfig').textContent=JSON.stringify({mcpServers:{'sih-intel':{command:'/absolute/path/to/.venv/bin/python',args:['/absolute/path/to/sih-mcp/server.py']}}},null,2);
$('#apiUrls').textContent=['health','items','briefing'].map(x=>'GET '+base+'api/v1/'+x+'.json').join('\n');
$('#apiExample').textContent='curl "'+base+'api/v1/health.json"\ncurl "'+base+'api/v1/items.json"';
for(const button of document.querySelectorAll('[data-copy-target],[data-copy-value]'))button.onclick=()=>copy(button.dataset.copyValue||document.getElementById(button.dataset.copyTarget).textContent,'已复制');
function showAccess(tab){if(!['skill','mcp','rss','api'].includes(tab))tab='skill';document.querySelectorAll('.access-panel').forEach(p=>p.hidden=p.id!=='access-'+tab);document.querySelectorAll('[data-access-tab]').forEach(a=>{if(a.dataset.accessTab===tab)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});}
let screenshotUrl='',screenshotName='';
function feedbackChanged(){$('#feedbackCount').textContent=$('#feedbackText').value.length+' / 2000';$('#copyFeedback').disabled=!$('#feedbackText').value.trim()||$('#feedbackText').value.length>2000||!$('#feedbackEmail').checkValidity();$('#feedbackStatus').textContent='';}
$('#feedbackText').addEventListener('input',feedbackChanged);$('#feedbackEmail').addEventListener('input',feedbackChanged);
function removeScreenshot(){if(screenshotUrl)URL.revokeObjectURL(screenshotUrl);screenshotUrl='';screenshotName='';$('#previewImage').removeAttribute('src');$('#imagePreview').hidden=true;$('#feedbackImage').value='';$('#imageName').textContent='';}
function setScreenshot(file){
 removeScreenshot();$('#feedbackError').textContent='';if(!file)return;
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024||file.size===0){$('#feedbackError').textContent='请选择不超过 5 MB 的 PNG、JPEG 或 WebP 图片。';return;}
 screenshotUrl=URL.createObjectURL(file);screenshotName=file.name;$('#previewImage').src=screenshotUrl;$('#imageName').textContent=file.name;$('#imagePreview').hidden=false;
}
$('#previewImage').onerror=()=>{removeScreenshot();$('#feedbackError').textContent='图片无法读取，请换一张有效截图。';};
$('#feedbackImage').addEventListener('change',e=>setScreenshot(e.target.files[0]));$('#removeImage').onclick=()=>{removeScreenshot();$('#feedbackError').textContent='';};
$('#imageDrop').addEventListener('dragover',e=>e.preventDefault());$('#imageDrop').addEventListener('drop',e=>{e.preventDefault();setScreenshot(e.dataTransfer.files[0]);});
$('#feedbackForm').addEventListener('paste',e=>{const item=[...(e.clipboardData?.items||[])].find(x=>x.kind==='file');if(item){e.preventDefault();setScreenshot(item.getAsFile());}});
$('#feedbackForm').addEventListener('submit',async e=>{
 e.preventDefault();feedbackChanged();if($('#copyFeedback').disabled){$('#feedbackError').textContent='请填写 1–2000 字反馈，并检查选填邮箱格式。';return;}
 const body=['【奇点医研网站反馈】',$('#feedbackText').value.trim(),$('#feedbackEmail').value?'联系邮箱：'+$('#feedbackEmail').value:'',screenshotName?'截图：'+screenshotName+'（请在微信中另行添加）':'','网站：'+base].filter(Boolean).join('\n\n');
 const ok=await copy(body,'反馈已复制，请到微信发送');$('#feedbackStatus').textContent=ok?'反馈已复制，尚未发送。请粘贴到与商务微信 13028564458 的聊天中，截图另行添加。':'复制未成功，请手动选择反馈文字，再到微信发送。';
});
window.addEventListener('pagehide',removeScreenshot);
$('#shareBtn').onclick=async()=>{const date=$('#shareBtn').dataset.date,url=date?base+'#daily?date='+date:base;const title=date?'奇点日报 · '+date:'奇点医研 · AI 健康产业情报';if(navigator.share){try{await navigator.share({title,url});}catch(e){if(e.name!=='AbortError')copy(url,'链接已复制');}}else copy(url,'链接已复制');};
let riverLoading=false;
function renderAbout(){
 const sources=(D.srcs||[]).filter(s=>s.status!=='inactive');
 $('#aboutSourceCount').textContent=sources.length;
 const publication=D.publicationIssue;
 const dailyCount=publication&&publication.date===today?(publication.item_ids||[]).filter(id=>current.some(i=>i.id===id)).length:0;
 const metrics=[['采集',sources.length,'个启用信源','持续关注论文、机构与产业发布，从源头找到值得阅读的进展。'],['收录',D.nItems??D.items.length,'条本批记录','记录来源与原文日期，规范内容、去重后进入资料池。'],['精选',current.length,'条当前推荐','模型独立评估两次，按实质份量、信息增量、证据支持、读者相关性和可用性筛选。'],['成刊',dailyCount,'条今日要闻','从当前推荐生成奇点日报，也可通过 RSS、API、MCP 和 Skill 读取。']];
 $('#aboutMetrics').innerHTML=metrics.map(([label,value,unit,note],i)=>`<article><div class="metric-stage"><span>0${i+1}</span>${label}</div><div class="metric-value"><strong>${value.toLocaleString('zh-CN')}</strong><small>${unit}</small></div><p>${note}</p></article>`).join('');
 $('#aboutSnapshot').textContent=`数据快照 · ${D.generatedAt?new Date(D.generatedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):D.asOf}（北京时间）；收录为本批记录，非历史累计。`;
 $('#aboutSources').innerHTML=sources.map(s=>`<article class="source-card"><h3>${esc(s.name)}</h3><p>${esc(s.role||'公开信息来源')}</p><small>${Number(s.n)||0} 条本批记录</small></article>`).join('')||'<p class="muted">暂无信源目录</p>';
 const latest=[...current].sort((a,b)=>b.date.localeCompare(a.date))[0];
 $('#riverLatest').innerHTML=latest?`<small>最近推荐</small><a href="${articleHref(latest)}">${esc(latest.t||latest.te)}</a><span>${esc(latest.src)}</span>`:'<small>等待新的推荐</small>';
 if(window.SihSignalRiver){window.SihSignalRiver.mount($('#signalRiver'),sources);return;}
 if(!riverLoading){riverLoading=true;const script=document.createElement('script');script.src='assets/signal-river.bfd40536503985fc.js';script.onload=()=>{if($('#v-about').classList.contains('active'))window.SihSignalRiver?.mount($('#signalRiver'),sources);};script.onerror=()=>{riverLoading=false;script.remove();};document.head.append(script);}
}
function route(){
 const [path,query]=(location.hash.slice(1)||'selected').split('?');
 const params=new URLSearchParams(query||'');
 let v=path==='policy'?'jingxuan':path;
 if(!document.getElementById('v-'+v))v='selected';
 document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='v-'+v));
 document.querySelectorAll('.nav-link,.mobile-nav a').forEach(a=>{
  const inMore=a.closest('.mobile-nav')&&['more','connect','about','changelog','feedback'].includes(v);
  if(a.getAttribute('href')===(inMore?'#more':'#'+v))a.setAttribute('aria-current','page');
  else a.removeAttribute('aria-current');
 });
 if(v==='selected')renderSelected(params.get('lane'));
 if(Object.hasOwn(readerLaneLabels,v))renderReaderLane(v,params.get('kind'));
 if(v==='feed'){const topic=params.get('topic');if(topic&&topicNames[topic])$('#topicFilter').value=topic;renderFeed();}
 if(v==='jingxuan'||v==='industry'){
  const section=v==='jingxuan'?'research':'industry',category=path==='policy'?'policy':params.get('category')||'all';
  selectedCategory[section]=Object.hasOwn(sectionCategories[section],category)?category:'all';
  renderSection(section);
 }
 if(v==='about')renderAbout();
 else window.SihSignalRiver?.stop();
 if(v==='hot')renderHot();
 if(v==='article')renderArticle(params);
 if(v==='daily')renderReports(params);
 if(v==='connect')showAccess(params.get('tab')||'skill');
 if(params.get('list')==='1'&&(v==='jingxuan'||v==='industry')){
  (v==='jingxuan'?$('#topRows'):$('#industryRows')).scrollIntoView?.({block:'start'});
 }else window.scrollTo(0,0);
}
window.addEventListener('hashchange',route);route();
})();