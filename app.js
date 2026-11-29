import {EX, SPLITS, MEALS, VITAMINS, MARKET_SEED} from './data.js';

/* ============ state ============ */
const KEY = 'wasil.v2';
const DAYS = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
const DAYS_S = ['أحد','إثنين','ثلاثاء','أربعاء','خميس','جمعة','سبت'];
const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const today = () => iso(new Date());
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const nf = n => new Intl.NumberFormat('en-US').format(Math.round(n));

const track=(n,p)=>{ try{ if(window.WASIL_TRACK) window.WASIL_TRACK.track(n,p||{}); }catch(e){} };

let S = load();

function blank(){
  return {
    v:2, onboarded:false,
    profile:{name:'', sex:'m', age:32, height:176, weight:92, target:80, goal:'cut', activity:1.375, days:3, equip:'gym', level:1, conditions:[], deficits:[], sleep:6.5, city:'الطائف'},
    plan:null,
    logs:{weights:[], sessions:{}, meals:{}, water:{}, supp:{}, wake:{}, custom:{}},
    purchases:[], myPlans:[], cart:[],
    settings:{reminders:true, haptics:true, programStart:today()},
    createdAt: Date.now()
  };
}
function load(){
  try{
    const raw = WASIL_STORE.get(KEY);
    if(!raw) return blank();
    const d = JSON.parse(raw);
    return Object.assign(blank(), d, {profile:Object.assign(blank().profile, d.profile||{}), settings:Object.assign(blank().settings, d.settings||{}), logs:Object.assign(blank().logs, d.logs||{})});
  }catch(e){ return blank(); }
}
function save(){ try{ WASIL_STORE.set(KEY, JSON.stringify(S)); }catch(e){} }

/* ============ science ============ */
export function targets(p=S.profile){
  const w = +p.weight, h = +p.height, a = +p.age;
  const bmr = p.sex === 'm' ? 10*w + 6.25*h - 5*a + 5 : 10*w + 6.25*h - 5*a - 161;
  let tdee = bmr * (+p.activity || 1.375);
  let delta = 0;
  if(p.goal === 'cut') delta = -Math.min(650, tdee*0.20);
  if(p.goal === 'gain') delta = Math.min(450, tdee*0.10);
  let kcal = Math.max(p.sex === 'm' ? 1500 : 1200, tdee + delta);
  const bmi = w / Math.pow(h/100,2);
  const refW = bmi > 30 ? Math.max(p.target, h*h*27/10000) : w;
  const pFactor = p.goal === 'cut' ? 2.0 : p.goal === 'gain' ? 1.8 : 1.6;
  const protein = Math.round(clamp(refW * pFactor, 90, 220));
  const fat = Math.round(Math.max(kcal*0.25, refW*0.6) / 9);
  const carbs = Math.max(60, Math.round((kcal - protein*4 - fat*9)/4));
  const water = Math.round(Math.max(2.2, w*0.033) * 10)/10;
  return {bmr:Math.round(bmr), tdee:Math.round(tdee), kcal:Math.round(kcal/10)*10, protein, fat, carbs, bmi:Math.round(bmi*10)/10, water, refW:Math.round(refW)};
}
export function bmiCat(b){
  if(b < 18.5) return {k:'نقص وزن', c:'warn', i:'ابدأ بزيادة تدريجية مع متابعة طبية.'};
  if(b < 25) return {k:'وزن صحي', c:'ok', i:'حافظ على نمطك الحالي وزد القوة.'};
  if(b < 30) return {k:'زيادة وزن', c:'warn', i:'عجز بسيط ٣٠٠–٥٠٠ سعرة يكفي.'};
  if(b < 35) return {k:'سمنة درجة أولى', c:'danger', i:'مسار ١٢ أسبوعًا مع متابعة.'};
  if(b < 40) return {k:'سمنة درجة ثانية', c:'danger', i:'يُفضّل إشراف طبي.'};
  return {k:'سمنة درجة ثالثة', c:'danger', i:'مراجعة طبية ضرورية قبل أي برنامج.'};
}

/* ============ plan generation ============ */
const DAY_SETS = {2:[6,2],3:[6,1,3],4:[6,0,2,4],5:[6,0,1,3,4],6:[6,0,1,2,3,4]};

function pickExercises(focus, p, seed){
  const equip = p.equip === 'gym' ? ['gym','home','body'] : p.equip === 'home' ? ['home','body'] : ['body'];
  const maxL = p.level === 0 ? 1 : p.level === 1 ? 2 : 3;
  const pool = EX.filter(e => focus.includes(e.m) && equip.includes(e.e) && e.l <= maxL && e.m !== 'موبيليتي');
  const out = [];
  focus.forEach((m, mi) => {
    const list = pool.filter(e => e.m === m);
    const take = m === 'كور' ? 1 : 2;
    for(let k=0;k<take;k++){
      const cand = list[(seed + mi + k*2) % Math.max(list.length,1)];
      if(cand && !out.find(o=>o.id===cand.id)) out.push(cand);
    }
  });
  return out.slice(0, 7);
}
function reps(goal, level){
  if(goal === 'cut') return {sets:3, reps:'12–15', rest:45};
  if(goal === 'gain') return {sets:4, reps:'8–10', rest:105};
  return {sets:3, reps:'10–12', rest:75};
}
export function buildPlan(p=S.profile){
  const days = clamp(+p.days || 3, 2, 6);
  const split = SPLITS[days];
  const training = DAY_SETS[days];
  const sessions = split.map((s, i) => {
    const r = reps(p.goal, p.level);
    const exs = pickExercises(s[1], p, i*3 + 1);
    return {
      id:'s'+i, name:s[0], focus:s[1].join(' · '),
      items: exs.map(e => ({id:e.id, name:e.ar, muscle:e.m, sets: r.sets + (e.m==='كور'?0:0), reps:r.reps, rest:r.rest})),
      warm:['catcow','thoracic','hipopener'].slice(0,2),
      finisher: p.goal==='cut' ? 'interval' : null
    };
  });
  const schedule = {};
  for(let d=0; d<7; d++){ schedule[d] = null; }
  training.forEach((d, i) => { schedule[d] = i; });
  return {days, training, sessions, schedule, cardio:[5], generated: today()};
}

/* ============ helpers ============ */
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const esc = s => String(s??'').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const p0 = S.profile;
const T = targets();

function weekStart(d=new Date(), offset=0){
  const x = new Date(d); x.setHours(12,0,0,0);
  const diff = (x.getDay() + 1) % 7; // Saturday = 0
  x.setDate(x.getDate() - diff + offset*7);
  return x;
}
function dateFor(dayIdx, offset=0){
  // dayIdx = JS day (0 Sun ... 6 Sat)
  const ws = weekStart(new Date(), offset);
  const rel = (dayIdx + 1) % 7;
  const d = new Date(ws); d.setDate(ws.getDate() + rel); return d;
}
function fmtDate(d){ return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; }
function sessionDone(key){ return !!S.logs.sessions[key]; }
function streak(){
  let c=0; const d=new Date();
  for(let i=0;i<400;i++){
    const k=iso(d);
    const wd=d.getDay();
    const isTrain = S.plan && S.plan.schedule[wd]!==null;
    if(isTrain){ if(!S.logs.sessions[k]) break; c++; }
    d.setDate(d.getDate()-1);
  }
  return c;
}
function consumed(){
  const k=today(); const m=S.logs.meals[k]||{};
  const base = Object.entries(m).filter(([,v])=>v).reduce((a,[id])=>{
    const meal=MEALS.find(x=>x.id===id); if(!meal) return a;
    return {kcal:a.kcal+meal.kcal, p:a.p+meal.p, c:a.c+meal.c, f:a.f+meal.f};
  },{kcal:0,p:0,c:0,f:0});
  return ((S.logs.custom||{})[k]||[]).reduce((a,x)=>({kcal:a.kcal+(+x.kcal||0), p:a.p+(+x.p||0), c:a.c+(+x.c||0), f:a.f+(+x.f||0)}),base);
}
function suppList(){
  const ids = (S.profile.deficits||[]).filter(x=>x!=='none');
  return ids.length ? ids : ['D','OMEGA'];
}
function greeting(){
  const h=new Date().getHours();
  if(h<12) return 'صباح الخير';
  if(h<17) return 'نهارك هادئ';
  return 'مساء الخير';
}

/* ============ icons ============ */
function icon(n, s=22){
  const p = {
    today:'<path d="M4 11.2 12 4l8 7.2V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
    plan:'<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17M8 14h3M8 17.5h6"/>',
    food:'<path d="M6 3v7a2 2 0 0 0 4 0V3M8 10v11M16 3c-1.7 1.2-2.5 3-2.5 5.5S14.3 13 16 14v7"/>',
    store:'<path d="M4 9h16l-1.2-5H5.2z"/><path d="M5 9v11h14V9M9.5 20v-6h5v6"/>',
    me:'<circle cx="12" cy="8" r="4"/><path d="M4.5 21c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"/>',
    play:'<path d="M8 5.5v13l11-6.5z"/>',
    check:'<path d="M4.5 12.5 9 17l10-10"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    x:'<path d="M6 6l12 12M18 6 6 18"/>',
    left:'<path d="M15 5l-7 7 7 7"/>',
    right:'<path d="M9 5l7 7-7 7"/>',
    flame:'<path d="M12 3c3 4 5 6 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2.5-5 .3 1.4 1 2.2 2 2.5C11.2 7 11.5 5 12 3z"/>',
    drop:'<path d="M12 3c3.2 3.7 6 7 6 10a6 6 0 0 1-12 0c0-3 2.8-6.3 6-10z"/>',
    weight:'<path d="M5 7h14l2 13H3z"/><circle cx="12" cy="13" r="3.2"/>',
    moon:'<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',
    clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    share:'<path d="M12 16V4M8 8l4-4 4 4M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"/>',
    download:'<path d="M12 4v12M8 12l4 4 4-4M5 20h14"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.3 1a7 7 0 0 0-1.7-1L14.5 3h-4L10 5.6a7 7 0 0 0-1.7 1l-2.3-1-2 3.4L6 11a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 1.7 1L10.5 21h4l.4-2.6a7 7 0 0 0 1.7-1l2.3 1 2-3.4-2-1.5a7 7 0 0 0 .1-1z"/>',
    spark:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v6M12 7.5v.5"/>',
    arrow:'<path d="M5 12h14M14 7l5 5-5 5"/>',
    uturn:'<path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-2"/>',
    heart:'<path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9z"/>',
    bolt:'<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
    barcode:'<path d="M3 5v14M6.5 5v14M10 5v14M13 5v14M16.5 5v14M21 5v14"/>',
    camera:'<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.6"/>',
    trophy:'<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3M12 13v4M9 21h6"/>'
  }[n] || '';
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

/* ============ app shell ============ */
const NAV = [
  {r:'today', i:'today', l:'اليوم'},
  {r:'plan', i:'plan', l:'الخطة'},
  {r:'nutrition', i:'food', l:'التغذية'},
  {r:'market', i:'store', l:'السوق'},
  {r:'me', i:'me', l:'حسابي'}
];

function render(){
  const app = $('#app');
  if(!S.onboarded){ app.innerHTML = viewOnboarding(); window.scrollTo(0,0); return; }
  const route = (location.hash.replace('#/','') || 'today');
  window.__route = route;
  let body = '';
  if(route === 'today') body = viewToday();
  else if(route === 'plan') body = viewPlan();
  else if(route === 'nutrition') body = viewNutrition();
  else if(route === 'market'){ body = viewMarket(); track('market_viewed',{}); }
  else if(route === 'me') body = viewMe();
  else if(route === 'progress') body = viewProgress();
  else if(route === 'coach') body = viewCoach();
  else if(route === 'seller') body = viewSeller();
  else if(route === 'settings') body = viewSettings();
  else if(route === 'purchases') body = viewPurchases();
  else if(route === 'sources') body = viewSources();
  else body = viewToday();

  app.innerHTML = `<div class="screen" id="screen">${body}</div>${viewNav(route)}<div class="scrim" id="scrim" data-act="closesheet"></div><div class="sheet" id="sheet"></div><div class="toast" id="toast"></div>`;
  $('#screen')?.scrollTo(0,0);
  afterRender(route);
}

function viewNav(route){
  return `<nav class="nav">${NAV.map(x=>{
    const on = (x.r===route) || (x.r==='me' && ['progress','coach','seller','settings','purchases','sources'].includes(route));
    return `<button data-act="go" data-to="${x.r}" class="${on?'on':''}" aria-label="${x.l}">${icon(x.i)}<span>${x.l}</span></button>`;
  }).join('')}</nav>`;
}
const MAIN_ROUTES=['today','plan','nutrition','market','me'];
const BACK_FALLBACK={progress:'nutrition',coach:'me',seller:'market',settings:'me',purchases:'me',sources:'me'};
function topbar(sub, right=''){
  const r = window.__route || 'today';
  const canBack = !MAIN_ROUTES.includes(r);
  const back = canBack ? `<button class="iconbtn backbtn" data-act="back" aria-label="رجوع">${icon('right',20)}</button>` : '';
  return `<header class="topbar">
    <div class="row gap10">
      ${back}
      <img src="assets/logo-ink.png" alt="واصل" style="height:30px;width:auto;opacity:.9">
      <div class="who"><b>${esc(S.profile.name || 'صديقي')}</b><span>${sub}</span></div>
    </div>
    ${right}
  </header>`;
}
function goBack(){
  if(document.getElementById('cam')){ closeCam(); return; }
  if($('#sheet')?.classList.contains('on')){ closeSheet(); return; }
  const r = window.__route || 'today';
  if(history.length>1 && window.__navCount>0){ window.__navCount--; history.back(); }
  else { location.hash = '#/'+(BACK_FALLBACK[r]||'today'); }
}
window.__navCount = 0;

function viewToday(){
  const t = T, c = consumed(), k = today();
  const plan = S.plan || (S.plan = buildPlan());
  const wd = new Date().getDay();
  const si = plan.schedule[wd];
  const sess = si===null?null:plan.sessions[si];
  const done = !!S.logs.sessions[k];
  const water = S.logs.water[k] || 0;
  const pct = Math.round((c.kcal / t.kcal) * 100);
  const week = weekStart();
  const dates = Array.from({length:7},(_,i)=>{ const d=new Date(week); d.setDate(week.getDate()+i); return d; });

  return `
  ${topbar(fmtDate(new Date()), `<button class="iconbtn" data-act="go" data-to="settings" aria-label="الإعدادات">${icon('settings',19)}</button>`)}
  <div class="pad stack gap16">
    <div class="hero fade">
      <img class="mark" src="assets/logo-cream.png" alt="">
      <div class="row between" style="align-items:flex-start">
        <div>
          <div class="eyebrow" style="color:rgba(231,227,221,.55)">${sessionDone(k)?'أُنجز اليوم':'خطة اليوم'}</div>
          <h1 class="h2" style="color:var(--cream);margin-top:6px;max-width:210px">${sess? esc(sess.name) : 'يوم استشفاء'}</h1>
          <p class="small" style="margin-top:6px;max-width:200px">${sess? `${sess.items.length} تمارين · ${sess.focus}` : 'مشي خفيف ٣٠ دقيقة + تمدد'}</p>
        </div>
        <div class="ring" style="--p:${clamp(pct,0,100)*3.6}deg;width:104px;height:104px">
          <div class="trk"></div><div class="val"></div>
          <div class="in"><div><div class="big num" style="font-size:24px">${pct}%</div><div class="cap" style="color:rgba(231,227,221,.5)">من السعرات</div></div></div>
        </div>
      </div>
      <div class="divider" style="background:rgba(231,227,221,.14)"></div>
      <div class="row between">
        <div class="small" style="color:rgba(231,227,221,.62)">${nf(c.kcal)} / ${nf(t.kcal)} سعرة</div>
        <button class="btn sm" style="background:var(--cream);color:var(--ink)" data-act="${done?'':'start'}">${done? icon('check',16)+' تم' : 'ابدأ الآن'}</button>
      </div>
    </div>

    <div class="week">
      ${dates.map(d=>{const key=iso(d); const isT=key===k; const train=plan.schedule[d.getDay()]!==null; const dd=sessionDone(key);
        return `<div class="wd ${isT?'today':''}"><span class="d">${DAYS_S[d.getDay()]}</span><span class="n num">${d.getDate()}</span><span class="dot ${dd?'done':train?'':'rest'}"></span></div>`;}).join('')}
    </div>

    <div>
      <div class="row between" style="margin-bottom:10px"><h3 class="h3">مسار اليوم</h3><span class="tiny">${streak()} يوم التزام متتالٍ</span></div>
      <div class="stack gap8">
        ${sess ? rowTask('play', sess.name, `${sess.items.length} تمارين · ${Math.round(sess.items.length*7)} دقيقة`, done?'مكتمل':'ابدأ', done, 'start') : rowTask('moon','استشفاء نشط','مشي ٣٠ دقيقة','ابدأ',done,'start')}
        ${rowTask('food', (MEALS[0].n), `${nf(c.kcal)} من ${nf(t.kcal)} سعرة`, 'سجّل', false, 'go', 'nutrition')}
        ${rowTask('drop','الماء', `${(water*250)} مل من ${Math.round(t.water*1000)} مل`, '+٢٥٠', false, 'water')}
        ${rowTask('spark', `مكمل ${VITAMINS[suppList()[0]].n}`, 'حسب تحليلك · بعد الأكل', S.logs.supp[k]?'تم':'تذكير', !!S.logs.supp[k], 'supp')}
      </div>
    </div>

    <div class="card bone">
      <div class="row between" style="margin-bottom:12px"><h3 class="h3">اليوم بالأرقام</h3><span class="badge">${bmiCat(t.bmi).k}</span></div>
      <div class="stats">
        <div class="stat"><div class="v num">${nf(c.p)}<span style="font-size:10px">غ</span></div><div class="k">بروتين</div></div>
        <div class="stat"><div class="v num">${Math.round(t.water*1000)}</div><div class="k">مل ماء</div></div>
        <div class="stat"><div class="v num">${nf(t.kcal-c.kcal)}</div><div class="k">سعرة متبقية</div></div>
      </div>
    </div>

    <div class="card" style="border-radius:22px">
      <div class="eyebrow">رسالة اليوم</div>
      <p class="body" style="margin-top:8px">اليوم لا يحتاج بطولة. يحتاج أن تصل. ${sess? 'أدِّ التمرين كما هو مكتوب، وسجّل الأرقام.' : 'امشِ، اشرب ماءك، ونم مبكرًا.'}</p>
      <div class="row gap8" style="margin-top:14px"><span class="tag">واصل</span><span class="tag">بدون كمال</span></div>
    </div>
    <p class="tiny center" style="padding:0 10px 10px">واصِل أداة توعية ودعم، وليست تشخيصًا أو وصفة طبية. راجع طبيبك قبل بدء أي برنامج.</p>
  </div>`;
}
function rowTask(ic, title, sub, cta, done, act, to=''){
  return `<button class="card" style="text-align:start;display:flex;gap:12px;align-items:center;padding:13px 14px" data-act="${act}" data-to="${to}">
    <span style="width:36px;height:36px;border-radius:11px;background:${done?'var(--olive)':'var(--bone)'};color:${done?'#fff':'var(--ink-3)'};display:grid;place-items:center;flex:0 0 auto">${icon(done?'check':ic,18)}</span>
    <span class="grow"><span style="display:block;font-size:13.5px;font-weight:600">${title}</span><span style="display:block;font-size:11px;color:var(--muted)">${sub}</span></span>
    <span style="font-size:11.5px;font-weight:600;color:${done?'var(--olive)':'var(--copper)'}">${cta}</span>
  </button>`;
}

function viewPlan(){
  const plan = S.plan || (S.plan = buildPlan());
  const offset = +(S.viewWeek||0);
  const dates = Array.from({length:7},(_,i)=>{const d=new Date(weekStart(new Date(),offset)); d.setDate(d.getDate()+i); return d;});
  const months = new Date();
  return `
  ${topbar('برنامجك الأسبوعي', `<button class="iconbtn" data-act="regen" aria-label="إعادة ترتيب">${icon('spark',19)}</button>`)}
  <div class="pad stack gap16">
    <div class="row between">
      <div><div class="eyebrow">الأسبوع ${offset+1}</div><h2 class="h2" style="margin-top:4px">${plan.days} أيام تمرين</h2></div>
      <div class="row gap6">
        <button class="iconbtn" data-act="wprev" aria-label="الأسبوع السابق">${icon('right',18)}</button>
        <button class="iconbtn" data-act="wnext" aria-label="الأسبوع التالي">${icon('left',18)}</button>
      </div>
    </div>

    <div class="card bone" style="padding:14px">
      <div class="week">
      ${dates.map((d,i)=>{const sid=plan.schedule[d.getDay()]; const key=iso(d); const done=sessionDone(key);
        return `<div class="wd ${key===today()?'today':''}">
          <span class="d">${DAYS_S[d.getDay()]}</span><span class="n num">${d.getDate()}</span>
          <span class="dot ${done?'done':sid!==null?'':'rest'}"></span></div>`;}).join('')}
      </div>
      <div class="tiny" style="margin-top:10px">الجدول يُبنى تلقائيًا حسب أيامك المتاحة، ويعيد توزيع الحصص عند أي تغيير.</div>
    </div>

    ${plan.sessions.map((s,i)=>{
      const dd = plan.training[i]; const key = iso(dateFor(dd, offset)); const done = sessionDone(key);
      return `<div class="card" style="padding:16px">
        <div class="row between" style="align-items:flex-start">
          <div><div class="eyebrow">${DAYS[dd]} · ${done?'مكتمل':'مجدول'}</div><h3 class="h3" style="margin-top:4px">${esc(s.name)}</h3><p class="small">${esc(s.focus)}</p></div>
          <button class="iconbtn" data-act="session" data-i="${i}" aria-label="تفاصيل">${icon(done?'check':'arrow',18)}</button>
        </div>
        <div class="row gap10" style="margin-top:12px">
          <span class="badge mute">${s.items.length} تمارين</span>
          <span class="badge mute">${s.items[0]?.sets||3} × ${s.items[0]?.reps||'12'}</span>
          <span class="badge mute">${Math.round(s.items.length*7)} د</span>
        </div>
      </div>`;
    }).join('')}

    <div>
      <div class="row between" style="margin-bottom:10px"><h3 class="h3">تقويم ${MONTHS[months.getMonth()]}</h3><span class="tiny">تمرين · كارديو · راحة</span></div>
      ${monthGrid(months)}
    </div>

    <button class="btn ghost full" data-act="ics">${icon('download',17)} تصدير الجدول إلى تقويمك (ICS)</button>
    <p class="tiny center">يعمل التصدير مع تقويم آيفون وجوجل وأوتلوك، ويحدّث نفسه عند إعادة التصدير.</p>
  </div>`;
}
function monthGrid(base){
  const y=base.getFullYear(), m=base.getMonth();
  const first=new Date(y,m,1); const start=(first.getDay()+1)%7;
  const days=new Date(y,m+1,0).getDate();
  const cells=[];
  for(let i=0;i<start;i++) cells.push(null);
  for(let d=1;d<=days;d++) cells.push(d);
  const plan=S.plan||buildPlan();
  return `<div class="card" style="padding:12px">
    <div class="calhead">${['س','ح','ن','ث','ر','خ','ج'].map(x=>`<span>${x}</span>`).join('')}</div>
    <div class="cal">${cells.map(d=>{
      if(!d) return `<div class="cell"></div>`;
      const dt=new Date(y,m,d); const wd=dt.getDay(); const sid=plan.schedule[wd];
      const done=sessionDone(iso(dt)); const cardio=plan.cardio.includes(wd);
      return `<div class="cell ${done?'done':sid!==null?'train':cardio?'cardio':''} ${iso(dt)===today()?'today':''}">
        <span>${d}</span>${sid!==null?`<span class="m">${done?'تم':'تمرين'}</span>`:cardio?`<span class="m">مشي</span>`:''}</div>`;
    }).join('')}</div></div>`;
}

function viewNutrition(){
  const t=T, c=consumed(), k=today();
  const eaten=S.logs.meals[k]||{};
  const tab=S.nutTab||'meals';
  const byType = {فطور:[],غداء:[],عشاء:[],سناك:[]};
  MEALS.forEach(m=>byType[m.t]?.push(m));
  const plan=mealPlan(t);

  return `
  ${topbar('التغذية', `<button class="iconbtn" data-act="go" data-to="progress" aria-label="التقدم">${icon('weight',19)}</button>`)}
  <div class="pad stack gap16">
    <div class="row between" style="align-items:flex-end">
      <div><div class="eyebrow">هدفك اليومي</div><h2 class="h2 num" style="margin-top:4px">${nf(t.kcal)} <span style="font-size:13px;color:var(--muted)">سعرة</span></h2></div>
      <div class="small">${nf(c.kcal)} مسجّل</div>
    </div>
    <div class="stack gap10">
      ${macroBar('بروتين', c.p, t.protein, 'غ', 'olive')}
      ${macroBar('كربوهيدرات', c.c, t.carbs, 'غ', 'copper')}
      ${macroBar('دهون', c.f, t.fat, 'غ', '')}
    </div>

    <div class="tabbar">
      <button data-act="ntab" data-t="meals" class="${tab==='meals'?'on':''}">الوجبات</button>
      <button data-act="ntab" data-t="obesity" class="${tab==='obesity'?'on':''}">مسار السمنة</button>
      <button data-act="ntab" data-t="vit" class="${tab==='vit'?'on':''}">الفيتامينات</button>
    </div>

    ${tab==='meals'? `
      ${scanCard()}
      <div class="card bone" style="padding:14px">
        <div class="row between"><span class="small">خطة مقترحة اليوم</span><span class="badge">${nf(plan.total)} سعرة</span></div>
        <div class="divider"></div>
        ${plan.items.map(m=>`<div class="kv"><span>${m.t} — ${m.n}</span><b class="num" style="font-weight:500">${m.kcal}</b></div>`).join('')}
        <button class="btn ghost sm full" style="margin-top:12px" data-act="shuffle">${icon('uturn',15)} استبدل الوجبات</button>
      </div>
      ${['فطور','غداء','عشاء','سناك'].map(type=>`
        <div>
          <div class="row between" style="margin-bottom:8px"><h3 class="h3">${type}</h3><span class="tiny">${byType[type].length} خيارات</span></div>
          ${byType[type].map(m=>{
            const on = !!eaten[m.id];
            return `<button class="card" style="display:flex;gap:12px;align-items:center;padding:12px 14px;margin-bottom:8px;text-align:start;width:100%" data-act="meal" data-id="${m.id}">
              <span style="width:22px;height:22px;border-radius:7px;border:1.5px solid ${on?'var(--olive)':'var(--line)'};background:${on?'var(--olive)':'transparent'};display:grid;place-items:center;color:#fff;flex:0 0 auto">${on?icon('check',13):''}</span>
              <span class="grow"><span style="display:block;font-size:13px;font-weight:500">${m.n}</span><span style="display:block;font-size:10.5px;color:var(--muted)">${m.p}غ بروتين · ${m.tags.join(' · ')}</span></span>
              <span class="num" style="font-size:12.5px">${m.kcal}</span>
            </button>`;
          }).join('')}
        </div>`).join('')}
      `:''}

    ${tab==='obesity'? obesityView(t) : ''}
    ${tab==='vit'? vitView() : ''}

    <p class="tiny center" style="padding:0 6px 8px">الأرقام تقديرية وفق معادلة Mifflin-St Jeor، وتُعدّل مع المتابعة. محتوى تعليمي لا يغني عن الطبيب أو أخصائي التغذية.</p>
  </div>`;
}
function macroBar(label, cur, target, unit, cls){
  const p=clamp(Math.round(cur/target*100),0,100);
  return `<div><div class="row between" style="margin-bottom:5px"><span class="small">${label}</span><span class="tiny"><b style="color:var(--ink);font-weight:600">${Math.round(cur)}</b> / ${target} ${unit}</span></div><div class="bar ${cls} sm"><i style="width:${p}%"></i></div></div>`;
}
function mealPlan(t){
  const k=t.kcal;
  const pick = S.mealShuffle||0;
  const f = [MEALS[0],MEALS[1],MEALS[2]][pick%3];
  const l = [MEALS[3],MEALS[4],MEALS[5]][pick%3];
  const d = [MEALS[6],MEALS[7],MEALS[8]][pick%3];
  const s = MEALS[[9,10,11][pick%3]];
  let items=[f,l,d,s];
  let total=items.reduce((a,m)=>a+m.kcal,0);
  // scale suggestion to target
  let factor = clamp(k/total,0.7,1.35);
  items = items.map(m=>({...m, t:m.t, kcal:Math.round(m.kcal*factor/10)*10}));
  total = items.reduce((a,m)=>a+m.kcal,0);
  return {items, total};
}
function obesityView(t){
  const b=bmiCat(t.bmi);
  const weekly = p0.goal==='cut' ? Math.round(p0.weight*0.007*10)/10 : 0;
  const weeks = Math.max(1, Math.ceil((p0.weight-p0.target)/Math.max(weekly,0.2)));
  return `
    <div class="card ink" style="border-radius:22px">
      <div class="row between"><div><div class="eyebrow" style="color:rgba(231,227,221,.5)">تصنيفك الحالي</div><h3 class="h2" style="color:var(--cream);margin-top:4px">${b.k}</h3></div>
      <div class="ring olive" style="--p:${clamp(t.bmi/45*360,20,340)}deg;width:84px;height:84px"><div class="trk"></div><div class="val"></div><div class="in"><div><div class="big num" style="font-size:20px;color:var(--cream)">${t.bmi}</div><div class="cap" style="color:rgba(231,227,221,.5)">BMI</div></div></div></div></div>
      <p class="small" style="margin-top:12px">${b.i}</p>
      <div class="divider" style="background:rgba(231,227,221,.14)"></div>
      <div class="row between"><span class="small">هدف ${p0.target} كجم</span><span class="small">~${weeks} أسبوع</span></div>
    </div>
    <div class="stack gap10">
      <div class="article"><h4>١ · عجز صغير يثبت</h4><p>${nf(t.tdee)} سعرة حفاظ، وهدفك ${nf(t.kcal)}. عجز ٣٠٠–٥٠٠ سعرة يوميًا يعطي نزولًا ٠٫٣–٠٫٥ كجم أسبوعيًا دون هدم العضل.</p></div>
      <div class="article"><h4>٢ · البروتين أولًا</h4><p>${t.protein}غ بروتين يوميًا موزعة على ٣–٤ وجبات. البروتين يحمي الكتلة العضلية ويقلل الجوع.</p></div>
      <div class="article"><h4>٣ · مقاومة + مشي</h4><p>٣ حصص مقاومة أسبوعيًا، ومشي ٧–٩ آلاف خطوة. المقاومة تحافظ على العضل، والمشي يزيد الإنفاق دون إجهاد.</p></div>
      <div class="article"><h4>٤ · نوم ٧ ساعات</h4><p>قلة النوم ترفع الجوع وتخفض الالتزام. اضبط موعد النوم قبل السعرات.</p></div>
      <div class="article"><h4>٥ · قياس شهري لا يومي</h4><p>قِس الوزن صباحًا مرة أسبوعيًا، ومحيط الخصر شهريًا. التذبذب اليومي طبيعي.</p></div>
    </div>
    <div class="notice"><b>تنبيه طبي:</b> إن كان لديك سكري، ضغط، أو أدوية (خصوصًا أدوية السمنة أو السكري)، لا تغيّر جرعاتك. اعرض الخطة على طبيبك. وَاصِل لا يوصف أدوية.</div>`;
}
function vitView(){
  const ids=(S.profile.deficits||[]).length?S.profile.deficits:['D'];
  const chosen = S.vitOpen || ids[0];
  return `
    <div class="chips">${Object.keys(VITAMINS).map(k=>`<button class="chip ${chosen===k?'on':''}" data-act="vit" data-k="${k}">${VITAMINS[k].n}</button>`).join('')}</div>
    ${Object.entries(VITAMINS).filter(([k])=>k===chosen).map(([k,v])=>`
      <div class="card" style="margin-top:12px">
        <div class="row between"><h3 class="h3">${v.n}</h3><span class="badge warn">حسب التحليل</span></div>
        <p class="body" style="margin-top:8px">${v.why}</p>
        <div class="divider"></div>
        <div class="kv"><span>الاحتياج المرجعي</span><b style="font-weight:500;font-size:12px">${v.rda}</b></div>
        <div class="kv"><span>التحليل</span><b style="font-weight:500;font-size:12px">${v.test}</b></div>
        <div style="margin-top:12px"><div class="eyebrow" style="margin-bottom:6px">مصادر غذائية</div><div class="row gap6" style="flex-wrap:wrap">${v.food.map(f=>`<span class="tag">${f}</span>`).join('')}</div></div>
        <div class="notice" style="margin-top:12px">${v.note}</div>
      </div>`).join('')}
    <div class="card bone" style="margin-top:12px">
      <div class="row gap8"><span style="color:var(--copper)">${icon('info',18)}</span><p class="small">لا نبيع مكملات ولا نصف جرعات. نعرض احتياجك المرجعي ومصادره الغذائية، وقرار المكمل يبقى لطبيبك بعد التحليل.</p></div>
    </div>
    <button class="btn ghost full" style="margin-top:12px" data-act="go" data-to="sources">${icon('info',16)} المصادر العلمية</button>`;
}

function viewMarket(){
  const all=[...MARKET_SEED, ...S.myPlans.map(p=>({...p, mine:true}))];
  const f=S.marketFilter||'all';
  const list = all.filter(p=>f==='all'||p.tags.includes(f));
  return `
  ${topbar('سوق الخطط', `<button class="iconbtn" data-act="go" data-to="seller" aria-label="بِع خطتك">${icon('plus',20)}</button>`)}
  <div class="pad stack gap14">
    <div>
      <div class="eyebrow">خطط من مدربين وأخصائيين</div>
      <h2 class="h2" style="margin-top:4px">أنظمة غذائية جاهزة،<br>أو أنشئ نظامك وبِعه.</h2>
      <p class="small" style="margin-top:8px">واصِل تأخذ ١٠٪ فقط من كل عملية بيع. الباقي لك.</p>
    </div>
    <div class="chips">
      ${[['all','الكل'],['خسارة وزن','خسارة وزن'],['تضخيم','تضخيم'],['رمضان','رمضان'],['سعودي','سعودي'],['مجاني','مجاني']].map(([k,l])=>`<button class="chip ${f===k?'on':''}" data-act="filter" data-f="${k}">${l}</button>`).join('')}
    </div>

    <button class="card" style="display:flex;gap:12px;align-items:center;text-align:start;border-style:dashed" data-act="go" data-to="seller">
      <span style="width:42px;height:42px;border-radius:12px;background:var(--copper-soft);display:grid;place-items:center;color:var(--copper)">${icon('plus',20)}</span>
      <span class="grow"><span style="display:block;font-size:13px;font-weight:600">بِع نظامك</span><span style="display:block;font-size:11px;color:var(--muted)">أنشئ خطة، حدد سعرك، ونحن نتولى العرض والتحصيل.</span></span>
      ${icon('left',16)}
    </button>

    ${list.map(p=>`
      <button class="plan" style="text-align:start;width:100%" data-act="plan" data-id="${p.id}">
        <div class="cover ${p.color||'ink'}">
          <img class="mono" src="assets/logo-cream.png" alt="">
          <div><div class="mk">WASIL MARKET</div><div style="font-size:12px;font-weight:600;margin-top:2px">${p.kcal} سعرة · ${p.days} يوم</div></div>
        </div>
        <div class="body">
          <div class="row between" style="align-items:flex-start">
            <h4>${esc(p.t)}</h4>
            ${p.mine?'<span class="badge">خطتي</span>':''}
          </div>
          <div class="meta">${esc(p.by)} · ${esc(p.role||'')}</div>
          <div class="row between" style="margin-top:10px">
            <span class="stars">★ ${p.rating} <span style="color:var(--muted-2);font-family:var(--font)">(${p.sales} مبيعة)</span></span>
            <span class="price">${p.price?`${p.price} <span style="font-size:10px">ر.س</span>`:'مجاني'}</span>
          </div>
        </div>
      </button>`).join('')}

    <div class="notice">الدفع في هذه النسخة تجريبي لأغراض العرض. في الإصدار التجاري يتم التحصيل عبر بوابة دفع سعودية مرتبطة بعقد البائع، وتُحسب العمولة ١٠٪ تلقائيًا.</div>
  </div>`;
}

function viewMe(){
  const t=T;
  return `
  ${topbar('حسابي', `<button class="iconbtn" data-act="go" data-to="settings" aria-label="الإعدادات">${icon('settings',19)}</button>`)}
  <div class="pad stack gap16">
    <div class="card" style="padding:18px">
      <div class="row gap12">
        <div class="avatar" style="width:52px;height:52px;font-size:16px">${(p0.name||'و').slice(0,1)}</div>
        <div class="grow"><div style="font-size:16px;font-weight:600">${esc(p0.name||'صديقي')}</div><div class="small">${p0.sex==='m'?'رجل':'امرأة'} · ${p0.age} سنة · ${p0.city}</div></div>
        <span class="badge">${bmiCat(t.bmi).k}</span>
      </div>
      <div class="divider"></div>
      <div class="stats" style="background:transparent">
        <div class="stat" style="background:var(--bone)"><div class="v num">${p0.weight}</div><div class="k">كجم الآن</div></div>
        <div class="stat" style="background:var(--bone)"><div class="v num">${p0.target}</div><div class="k">الهدف</div></div>
        <div class="stat" style="background:var(--bone)"><div class="v num">${streak()}</div><div class="k">يوم التزام</div></div>
      </div>
    </div>

    <div class="stack gap8">
      ${menuRow('weight','تقدّمي وقياساتي','وزن، خصر، توقع ١٢ أسبوعًا','progress')}
      ${menuRow('heart','دليل الهرمونات والعادات','رجال / نساء · مبني على الأدلة','coach')}
      ${menuRow('store','خططي المشتراة', S.purchases.length + ' خطة مشتراة')}
      ${menuRow('trophy','استوديو البائع','مبيعاتك وعمولة وَاصِل','seller')}
      <a class="card" href="widget.html" style="display:flex;gap:12px;align-items:center;padding:13px 14px;text-decoration:none">
        <span style="width:34px;height:34px;border-radius:10px;background:var(--bone);display:grid;place-items:center;color:var(--ink-3);flex:0 0 auto">${icon('bolt',17)}</span>
        <span class="grow"><span style="display:block;font-size:13px;font-weight:500">ودجت الشاشة الرئيسية</span><span style="display:block;font-size:10.5px;color:var(--muted)">بطاقة اليوم السريعة</span></span>
        ${icon('left',15)}
      </a>
      ${menuRow('settings','الإعدادات والخصوصية','التذكيرات، البيانات، الشروط','settings')}
      ${menuRow('info','عن وَاصِل والمصادر','منهجية المحتوى والأدلة','sources')}
    </div>

    <div class="card ink" style="border-radius:22px">
      <div class="row between">
        <div><div class="eyebrow" style="color:rgba(231,227,221,.5)">مجاني بالكامل</div><div style="font-size:15px;margin-top:4px">لا اشتراك · لا إعلانات · للأبد</div></div>
        <img src="assets/logo-cream.png" style="height:40px;opacity:.7" alt="">
      </div>
      <p class="small" style="margin-top:10px">كل الميزات مجانية: الخطط، التغذية، الفيتامينات، الودجت، التقويم. إيرادنا الوحيد عمولة ١٠٪ عندما تبيع نظامًا — لا تدفع شيئًا إن لم تبع.</p>
    </div>
    <p class="tiny center">الإصدار ١٫٠ · صُنع في السعودية</p>
  </div>`;
}
function menuRow(ic,title,sub,to){
  return `<button class="card" style="display:flex;gap:12px;align-items:center;padding:13px 14px;text-align:start;width:100%" data-act="go" data-to="${to||'purchases'}">
    <span style="width:34px;height:34px;border-radius:10px;background:var(--bone);display:grid;place-items:center;color:var(--ink-3);flex:0 0 auto">${icon(ic,17)}</span>
    <span class="grow"><span style="display:block;font-size:13px;font-weight:500">${title}</span><span style="display:block;font-size:10.5px;color:var(--muted)">${sub||''}</span></span>
    ${icon('left',15)}
  </button>`;
}

function viewProgress(){
  const ws = S.logs.weights.length ? S.logs.weights : seedWeights();
  const last = ws[ws.length-1].w;
  const first = ws[0].w;
  const diff = Math.round((last-first)*10)/10;
  const pts = ws.slice(-12);
  const min=Math.min(...pts.map(p=>p.w))-1, max=Math.max(...pts.map(p=>p.w))+1;
  const W=320,H=110;
  const coords = pts.map((p,i)=>{
    const x = 6 + i*(W-12)/Math.max(pts.length-1,1);
    const y = H - 8 - ((p.w-min)/(max-min||1))*(H-24);
    return [x,y];
  });
  const path = coords.map((c,i)=>`${i?'L':'M'}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
  const area = `${path} L${coords[coords.length-1][0]},${H} L${coords[0][0]},${H} Z`;
  const t=T;
  return `
  ${topbar('التقدّم', '')}
  <div class="pad stack gap16">
    <div class="row between" style="align-items:flex-end">
      <div><div class="eyebrow">الوزن الحالي</div><div class="statline" style="margin-top:6px"><span class="n num">${last}</span><span class="u">كجم</span></div></div>
      <span class="badge ${diff<=0?'':'warn'}">${diff<=0?'−':'+'}${Math.abs(diff)} كجم منذ البداية</span>
    </div>

    <div class="card" style="padding:16px 14px 10px">
      <svg class="graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3C4A3D" stop-opacity=".18"/><stop offset="100%" stop-color="#3C4A3D" stop-opacity="0"/></linearGradient></defs>
        <path d="${area}" fill="url(#g1)"/>
        <path d="${path}" fill="none" stroke="#3C4A3D" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
        ${coords.map(c=>`<circle cx="${c[0]}" cy="${c[1]}" r="2.4" fill="#3C4A3D"/>`).join('')}
      </svg>
      <div class="row between" style="margin-top:6px"><span class="tiny">${pts[0].d.slice(5)}</span><span class="tiny">${pts[pts.length-1].d.slice(5)}</span></div>
    </div>

    <div class="card">
      <div class="eyebrow" style="margin-bottom:10px">سجّل وزن اليوم</div>
      <div class="row gap8">
        <input class="input" id="wIn" type="number" step="0.1" placeholder="${last}" style="height:48px">
        <button class="btn" style="height:48px" data-act="logw">سجّل</button>
      </div>
      <p class="tiny" style="margin-top:8px">الأفضل: صباحًا، بعد الحمام، قبل الأكل.</p>
    </div>

    <div class="stats">
      <div class="stat"><div class="v num">${t.bmi}</div><div class="k">BMI</div></div>
      <div class="stat"><div class="v num">${nf(t.tdee)}</div><div class="k">حفاظ</div></div>
      <div class="stat"><div class="v num">${nf(t.kcal)}</div><div class="k">هدف</div></div>
    </div>

    <div class="card bone">
      <div class="row between" style="margin-bottom:8px"><h3 class="h3">توقع ١٢ أسبوعًا</h3><span class="badge">${p0.goal==='cut'?'نزول':p0.goal==='gain'?'زيادة':'حفاظ'}</span></div>
      <p class="small">بمعدل ${p0.goal==='cut'?'٠٫٥':'٠٫٢٥'} كجم أسبوعيًا، تصل إلى <b>${p0.goal==='gain'?+p0.target+3:p0.target} كجم</b> حول <b>${projDate()}</b>. التوقع تقديري ويتغير مع الالتزام.</p>
    </div>

    <div>
      <div class="row between" style="margin-bottom:8px"><h3 class="h3">الالتزام</h3><span class="tiny">آخر ١٤ يومًا</span></div>
      <div class="card"><div class="dotline">${Array.from({length:14},(_,i)=>{const d=new Date(); d.setDate(d.getDate()-(13-i)); return `<i class="${sessionDone(iso(d))?'on':''}"></i>`;}).join('')}</div>
      <div class="row between" style="margin-top:10px"><span class="small">حصص مكتملة</span><b style="font-weight:500">${Object.keys(S.logs.sessions).length}</b></div></div>
    </div>
  </div>`;
}
function seedWeights(){
  const base=p0.weight;
  const arr=[]; for(let i=5;i>=0;i--){ const d=new Date(); d.setDate(d.getDate()-i*7); arr.push({d:iso(d), w:Math.round((base + i*0.4)*10)/10}); }
  S.logs.weights=arr; save(); return arr;
}
function projDate(){
  const need = Math.abs(p0.weight - (p0.goal==='gain'? +p0.target+3 : +p0.target));
  const weeks = Math.ceil(need / (p0.goal==='cut'?0.5:0.25));
  const d=new Date(); d.setDate(d.getDate()+weeks*7);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function viewCoach(){
  const tab=S.coachTab||(p0.sex==='m'?'men':'women');
  const men=[
    ['النوم أولًا','٧–٩ ساعات. نقص النوم ليلة واحدة يخفض التستوستيرون بنسبة تصل إلى ١٠–١٥٪ في الدراسات. اجعل موعد النوم ثابتًا قبل أي مكمل.'],
    ['مقاومة ثقيلة معقولة','٣–٤ حصص، ٦–١٢ تكرارًا، تمارين مركبة (سكوات، رفعة، ضغط). الجسم السليم ينتج هرمونه أفضل مع عضلات عاملة.'],
    ['دهون الجسم','الأنسجة الدهنية ترفع الإستراديول عبر إنزيم الأروماتيز. خفض الدهون إلى نطاق صحي يرفع التستوستيرون الحر.'],
    ['فيتامين د وزنك','نقص فيتامين د شائع في السعودية (~٦٠٪). تحقق من التحليل قبل أي مكمل.'],
    ['الكحول والتوتر','قلّل الكحول، واضبط الكورتيزول بالمشي والتنفس والنوم. التوتر المزمن يعاكس الهرمونات.'],
    ['لا تُفرط في التمرين','الإفراط يرفع الكورتيزول ويخفض الهرمون. يومان راحة على الأقل أسبوعيًا.']
  ];
  const women=[
    ['تزامن مع الدورة','أسبوع ١–٢ (الجريبية): شدة أعلى وقوة. أسبوع ٣–٤ (الأصفرية): حجم أعلى، مشي، وتمدد. لا تُقاتل جسمك.'],
    ['الحديد والطاقة','افحص الفيريتين إن كنت متعبة. الحديد مع فيتامين ج، وليس مع الشاي أو القهوة.'],
    ['عظام أقوى','مقاومة + فيتامين د + كالسيوم كافٍ. الحمل التدريجي هو أفضل حماية من الهشاشة لاحقًا.'],
    ['توازن الإستروجين','الدهون الصحية والألياف تدعم التخلص من الإستروجين الزائد. لا حاجة لمكملات «توازن هرموني» بلا تحليل.'],
    ['PCOS','مقاومة + بروتين + مشي بعد الأكل تحسّن حساسية الإنسولين. هذا دعم لنمط الحياة، وليس علاجًا بديلًا.'],
    ['السن الانتقالي','الهبات والتغيرات الهرمونية طبيعية. القوة والبروتين والنوم تخفف الأعراض، والعلاج الهرموني قرار طبيب.']
  ];
  const list = tab==='men'?men:women;
  return `
  ${topbar('دليل الهرمونات والعادات', '')}
  <div class="pad stack gap16">
    <div>
      <div class="eyebrow">مبني على الأدلة · بلا وعود</div>
      <h2 class="h2" style="margin-top:4px">هرموناتك تُبنى<br>بما تفعله كل يوم.</h2>
      <p class="small" style="margin-top:8px">لا نبيع «منشطات» ولا نعد بزيادة سريعة. نعرض ما تدعمه الدراسات من نوم وتدريب وتغذية، ونحوّلك للطبيب عند الحاجة.</p>
    </div>
    <div class="seg"><button data-act="ctab" data-t="men" class="${tab==='men'?'on':''}">رجال</button><button data-act="ctab" data-t="women" class="${tab==='women'?'on':''}">نساء</button></div>
    <div class="chips">${['النوم','التدريب','التغذية','التحاليل'].map(x=>`<span class="chip">${x}</span>`).join('')}</div>
    ${list.map(([h,b],i)=>`<div class="card" style="padding:15px"><div class="row gap10" style="align-items:flex-start"><span class="num" style="font-size:11px;color:var(--copper);padding-top:3px">${String(i+1).padStart(2,'0')}</span><div><h4 style="font-size:13.5px;font-weight:600">${h}</h4><p class="small" style="margin-top:4px">${b}</p></div></div></div>`).join('')}
    <div class="card bone">
      <div class="row gap8"><span style="color:var(--copper)">${icon('info',18)}</span><p class="small">هذا محتوى تعليمي. أي علاج هرموني يحتاج تحاليل وتقييمًا طبيًا، ولا يُبدأ من تطبيق.</p></div>
    </div>
    <button class="btn full" data-act="go" data-to="plan">${icon('plan',17)} ابدأ بخطة تدريب</button>
  </div>`;
}

function viewSeller(){
  const my = S.myPlans;
  const revenue = my.reduce((a,p)=>a + p.price*0.9*(p.sales||0),0);
  return `
  ${topbar('استوديو البائع', '')}
  <div class="pad stack gap16">
    <div class="hero" style="padding:20px">
      <img class="mark" src="assets/logo-cream.png" alt="">
      <div class="eyebrow" style="color:rgba(231,227,221,.55)">نموذج الربح الوحيد</div>
      <h2 class="h2" style="color:var(--cream);margin-top:6px">عمولة ١٠٪ فقط.<br>الباقي لك.</h2>
      <div class="divider" style="background:rgba(231,227,221,.14)"></div>
      <div class="row between"><div><div class="small" style="color:rgba(231,227,221,.55)">صافي أرباحك</div><div class="num" style="font-size:24px">${nf(revenue)} <span style="font-size:11px">ر.س</span></div></div><span class="badge" style="background:rgba(231,227,221,.12);color:var(--cream)">${my.length} خطة منشورة</span></div>
    </div>

    <div class="card">
      <h3 class="h3">أنشئ خطة جديدة</h3>
      <p class="small" style="margin-top:4px">املأ الأساسيات. يمكنك تعديلها لاحقًا.</p>
      <div class="divider"></div>
      <div class="field"><label>اسم الخطة</label><input class="input" id="pTitle" placeholder="مثال: نظام ٦ أسابيع للمبتدئين"></div>
      <div class="row gap8">
        <div class="field grow"><label>السعرات</label><input class="input" id="pKcal" type="number" placeholder="1800"></div>
        <div class="field grow"><label>المدة (يوم)</label><input class="input" id="pDays" type="number" placeholder="42"></div>
      </div>
      <div class="row gap8">
        <div class="field grow"><label>السعر (ر.س)</label><input class="input" id="pPrice" type="number" placeholder="129" inputmode="numeric"></div>
        <div class="field grow"><label>الوسم</label><select class="input" id="pTag"><option>خسارة وزن</option><option>تضخيم</option><option>سعودي</option><option>رمضان</option></select></div>
      </div>
      <div class="field"><label>وصف قصير</label><textarea class="input" id="pDesc" placeholder="لمن هذه الخطة؟ وما الذي يميزها؟"></textarea></div>
      <div class="card bone" style="padding:12px;margin-bottom:12px">
        <div class="kv"><span>سعر البيع</span><b id="calcPrice">0 ر.س</b></div>
        <div class="kv"><span>عمولة وَاصِل (١٠٪)</span><b id="calcFee">0 ر.س</b></div>
        <div class="kv"><span>رسوم التحصيل (~٣٪)</span><b id="calcPay">0 ر.س</b></div>
        <div class="kv"><span>صافي لك</span><b id="calcNet" style="color:var(--olive)">0 ر.س</b></div>
      </div>
      <button class="btn full" data-act="publish">نشر الخطة في السوق</button>
      <p class="tiny" style="margin-top:8px">بالنشر تقرّ بأن الخطة من إعدادك وأنها لا تتضمن ادعاءات علاجية. تُراجع الخطط الجديدة قبل ظهورها للعامة.</p>
    </div>

    ${my.length? `<div><div class="row between" style="margin-bottom:8px"><h3 class="h3">خططي</h3><span class="tiny">تُحدّث فورًا</span></div>
      ${my.map(p=>`<div class="card" style="margin-bottom:8px"><div class="row between"><div><div style="font-size:13px;font-weight:600">${esc(p.t)}</div><div class="tiny">${p.price} ر.س · ${p.sales||0} مبيعة</div></div><span class="badge">${p.published?'منشورة':'قيد المراجعة'}</span></div></div>`).join('')}
    </div>`:''}

    <div class="notice">عمولة المنصّة ١٠٪ تُخصم من سعر البيع، ورسوم التحصيل (~٢٫٩٪ + ١ ر.س) تُخصم من حصتك وتُعرض أعلاه. التطبيق مجاني بالكامل ولا يوجد اشتراك. البيع يتم عبر صفحة الدفع على الويب لأن رسوم المتاجر (١٥–٣٠٪) أكبر من العمولة نفسها.</div>
  </div>`;
}

function viewPurchases(){
  const ps = S.purchases.map(id=>[...MARKET_SEED,...S.myPlans].find(p=>p.id===id)).filter(Boolean);
  return `${topbar('خططي المشتراة', '')}
  <div class="pad stack gap12">
    ${ps.length? ps.map(p=>`<div class="card"><div class="row between"><div><div style="font-size:13.5px;font-weight:600">${esc(p.t)}</div><div class="tiny">${esc(p.by)}</div></div><span class="badge">${p.kcal} سعرة</span></div><button class="btn ghost sm full" style="margin-top:12px" data-act="apply" data-id="${p.id}">تطبيق الخطة على حسابي</button></div>`).join('')
    : `<div class="card center" style="padding:30px 20px"><div style="font-size:34px;color:var(--bone-2)">${icon('store',40)}</div><h3 class="h3" style="margin-top:10px">لا توجد خطط بعد</h3><p class="small" style="margin-top:6px">تصفّح السوق واختر خطة تناسب هدفك.</p><button class="btn sm" style="margin-top:14px" data-act="go" data-to="market">تصفّح السوق</button></div>`}
  </div>`;
}

function viewSettings(){
  return `${topbar('الإعدادات', '')}
  <div class="pad stack gap16">
    <div class="card">
      <h3 class="h3">تحليل الوجبات بالصورة</h3>
      <p class="small" style="margin:6px 0 10px;line-height:1.8">${(window.WASIL_CONFIG&&window.WASIL_CONFIG.visionUrl)?'مفعّل عبر خادم التطبيق.':'للحساب التلقائي للسعرات من الصورة، الصق مفتاح Gemini (مجاني من aistudio.google.com/apikey). يُحفظ على جهازك فقط.'}</p>
      ${(window.WASIL_CONFIG&&window.WASIL_CONFIG.visionUrl)?'':`<input id="gKey" class="input ltr" type="password" placeholder="AIza…" value="${esc(S.settings.geminiKey||'')}">
      <button class="btn olive sm full" style="margin-top:10px" data-act="savekey">حفظ المفتاح</button>`}
    </div>
    <div class="card">
      <h3 class="h3">بياناتك</h3>
      <div class="kv"><span>الاسم</span><b style="font-weight:500">${esc(p0.name||'—')}</b></div>
      <div class="kv"><span>الطول / الوزن</span><b style="font-weight:500">${p0.height} سم · ${p0.weight} كجم</b></div>
      <div class="kv"><span>الهدف</span><b style="font-weight:500">${p0.goal==='cut'?'خسارة دهون':p0.goal==='gain'?'زيادة عضل':'حفاظ'}</b></div>
      <div class="kv"><span>أيام التمرين</span><b style="font-weight:500">${p0.days} أيام</b></div>
      <button class="btn ghost sm full" style="margin-top:12px" data-act="editprofile">تعديل الملف وإعادة بناء الخطة</button>
    </div>
    <div class="card">
      <div class="row between"><div><div style="font-size:13px;font-weight:500">تذكيرات يومية</div><div class="tiny">تمرين، ماء، مكمل</div></div><button class="switch ${S.settings.reminders?'on':''}" data-act="toggle" data-k="reminders" aria-label="التذكيرات"></button></div>
      <div class="divider"></div>
      <div class="row between"><div><div style="font-size:13px;font-weight:500">اهتزاز الأزرار</div><div class="tiny">على الجوال</div></div><button class="switch ${S.settings.haptics?'on':''}" data-act="toggle" data-k="haptics" aria-label="الاهتزاز"></button></div>
    </div>
    <div class="card">
      <h3 class="h3">البيانات والخصوصية</h3>
      <p class="small" style="margin-top:6px">بياناتك الصحية محفوظة على جهازك فقط في هذه النسخة. لا تُرسل لأي طرف ثالث. عند التفعيل التجاري سنطبق ضوابط نظام حماية البيانات الشخصية السعودي (PDPL) للبيانات الصحية.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px">
        <button class="btn ghost sm" style="justify-content:center" data-act="ics">${icon('download',15)} تصدير ICS</button>
        <button class="btn ghost sm" style="justify-content:center" data-act="reset">${icon('uturn',15)} حذف كل بياناتي</button>
        <a class="btn ghost sm" style="justify-content:center;text-align:center" href="privacy.html" target="_blank" rel="noopener">${icon('info',15)} سياسة الخصوصية</a>
        <a class="btn ghost sm" style="justify-content:center;text-align:center" href="download.html">${icon('download',15)} ثبّت التطبيق</a>
      </div>
    </div>
    <div class="card bone">
      <div class="row gap8"><span>${icon('info',18)}</span><p class="small">واصِل ليست جهة صحية مرخّصة ولا تقدم تشخيصًا أو علاجًا. في الحالات الطارئة اتصل ٩٩٧.</p></div>
    </div>
  </div>`;
}

function viewSources(){
  const src=[
    ['GASTAT — إحصاءات محددات الصحة ٢٠٢٤','السمنة ٢٣٫١٪ والزيادة ٤٥٫١٪ (١٥ سنة فأكثر، إبلاغ ذاتي)','https://www.stats.gov.sa/'],
    ['GASTAT — إحصاءات النشاط البدني ٢٠٢٦','٥٩٫٩٪ من البالغين يحققون ١٥٠ دقيقة أسبوعيًا','https://www.stats.gov.sa/'],
    ['WHO / World Obesity Observatory','تقدير ٤٠٫١٪ سمنة لدى البالغين ٢٠٢٤','https://data.worldobesity.org/country/saudi-arabia-186'],
    ['تحليل تلوي — نقص فيتامين د في السعودية','نقص شائع بنسبة تقارب ٦٠٪ من الأصحاء','https://pmc.ncbi.nlm.nih.gov/articles/PMC5774037/'],
    ['NIH Office of Dietary Supplements','الاحتياجات المرجعية للفيتامينات والمعادن','https://ods.od.nih.gov/'],
    ['SFDA — الادعاءات الصحية والتغذوية','ضوابط الادعاءات على المنتجات الغذائية والمكملات','https://www.sfda.gov.sa/'],
    ['SDAIA — نظام حماية البيانات الشخصية','البيانات الصحية بيانات حساسة','https://dgp.sdaia.gov.sa/'],
    ['Apple / Google — رسوم المتاجر','١٥٪ لبرنامج الأعمال الصغيرة، و١٥٪ للاشتراكات','https://developer.apple.com/app-store/small-business-program']
  ];
  return `${topbar('المصادر والمنهجية', '')}
  <div class="pad stack gap14">
    <div><div class="eyebrow">شفافية</div><h2 class="h2" style="margin-top:4px">كل رقم له مصدر.</h2><p class="small" style="margin-top:8px">نستخدم معادلات منشورة (Mifflin-St Jeor)، وأرقامًا مرجعية من NIH وSFDA، وإحصاءات وطنية من الهيئة العامة للإحصاء.</p></div>
    ${src.map(([t,d,u])=>`<a class="card" href="${u}" target="_blank" rel="noopener" style="display:block;text-decoration:none"><div style="font-size:13px;font-weight:600">${t}</div><div class="tiny" style="margin-top:4px">${d}</div><div class="tiny" style="margin-top:6px;color:var(--copper);direction:ltr;text-align:left">${u.replace('https://','')}</div></a>`).join('')}
    <div class="notice">المحتوى تعليمي ولا يُعد نصيحة طبية فردية. لا نبيع مكملات، ولا نصف أدوية أو جرعات علاجية.</div>
  </div>`;
}

/* ============ onboarding ============ */
let ONB = {step:0, total:6};
function viewOnboarding(){
  const p=S.profile;
  const step=ONB.step;
  const steps=[
    `<div class="center" style="padding-top:10px">
      <img class="logo" src="assets/logo-cream.png" alt="واصل">
      <h2 style="margin-top:18px">وَاصِل</h2>
      <p style="margin:10px auto 0;max-width:280px">رفيقك الرياضي والغذائي. خطة تمرين، تغذية، وفيتامينات تُبنى على ظروفك — وتُرتّب نفسها كل يوم.</p>
      <div class="row gap8 center" style="justify-content:center;margin-top:22px;flex-wrap:wrap">
        <span class="chip">تمرين</span><span class="chip">تغذية</span><span class="chip">فيتامينات</span><span class="chip">هرمونات</span><span class="chip">سوق خطط</span>
      </div>
    </div>`,
    `<h2>نبدأ بالأساسيات</h2><p style="margin:6px 0 18px">حتى نبني خطة تناسبك، لا خطة عامة.</p>
      <div class="field"><label>الاسم</label><input class="input" id="oName" value="${esc(p.name)}" placeholder="اسمك"></div>
      <div class="field"><label>الجنس</label><div class="seg"><button data-act="osex" data-v="m" class="${p.sex==='m'?'on':''}">رجل</button><button data-act="osex" data-v="f" class="${p.sex==='f'?'on':''}">امرأة</button></div></div>
      <div class="row gap8"><div class="field grow"><label>العمر</label><input class="input" id="oAge" type="number" value="${p.age}"></div>
      <div class="field grow"><label>المدينة</label><input class="input" id="oCity" value="${esc(p.city)}"></div></div>`,
    `<h2>قياساتك</h2><p style="margin:6px 0 18px">نستخدمها لحساب سعراتك وبروتينك وهدفك.</p>
      <div class="field"><label>الطول (سم)</label><input class="input" id="oHeight" type="number" value="${p.height}"></div>
      <div class="field"><label>الوزن الحالي (كجم)</label><input class="input" id="oWeight" type="number" step="0.1" value="${p.weight}"></div>
      <div class="field"><label>الوزن المستهدف (كجم)</label><input class="input" id="oTarget" type="number" step="0.1" value="${p.target}"></div>
      <div class="tiny">لا تعرف هدفًا واقعيًا؟ اختر وزنًا تعرفه سابقًا، وسنحسب المدة.</div>`,
    `<h2>هدفك</h2><p style="margin:6px 0 18px">سنضبط السعرات والتمارين على هذا الاختيار.</p>
      <div class="stack gap8">
      ${[['cut','خسارة دهون','عجز بسيط + مقاومة للحفاظ على العضل'],['maintain','حفاظ وإعادة تشكيل','نفس الوزن، جسم أقوى'],['gain','زيادة عضل','فائض صغير + بروتين مرتفع']].map(([v,t,d])=>`
        <button class="card" style="text-align:start;border-color:${p.goal===v?'var(--cream)':'rgba(231,227,221,.16)'};background:${p.goal===v?'rgba(231,227,221,.1)':'transparent'}" data-act="ogoal" data-v="${v}">
          <div class="row between"><div><div style="font-size:14px;font-weight:600;color:var(--cream)">${t}</div><div class="tiny" style="color:rgba(231,227,221,.5);margin-top:3px">${d}</div></div><span style="width:18px;height:18px;border-radius:50%;border:1.5px solid ${p.goal===v?'var(--cream)':'rgba(231,227,221,.3)'};background:${p.goal===v?'var(--cream)':''}"></span></div>
        </button>`).join('')}
      </div>`,
    `<h2>تمرينك</h2><p style="margin:6px 0 16px">أين تتمرن، وكم يومًا تستطيع فعلًا؟</p>
      <div class="field"><label>المكان</label><div class="seg">${[['gym','نادي'],['home','منزل بأدوات'],['body','وزن الجسم']].map(([v,t])=>`<button data-act="oequip" data-v="${v}" class="${p.equip===v?'on':''}">${t}</button>`).join('')}</div></div>
      <div class="field"><label>الخبرة</label><div class="seg">${[['0','مبتدئ'],['1','متوسط'],['2','متقدم']].map(([v,t])=>`<button data-act="olevel" data-v="${v}" class="${p.level==v?'on':''}">${t}</button>`).join('')}</div></div>
      <div class="field"><label>أيام التمرين أسبوعيًا</label>
        <div class="row gap6">${[2,3,4,5,6].map(d=>`<button class="chip ${p.days===d?'on':''}" style="flex:1;justify-content:center" data-act="odays" data-v="${d}">${d}</button>`).join('')}</div>
      </div>`,
    `<h2>الصحة والفيتامينات</h2><p style="margin:6px 0 14px">اختر ما ينطبق. هذا لا يستبدل التشخيص.</p>
      <div class="eyebrow">حالات صحية</div>
      <div class="row gap6" style="flex-wrap:wrap;margin:8px 0 16px">
        ${[['none','لا شيء'],['bp','ضغط'],['dm','سكري'],['knee','ركبة'],['back','ظهر']].map(([v,t])=>`<button class="chip ${(p.conditions||[]).includes(v)?'on':''}" data-act="ocond" data-v="${v}">${t}</button>`).join('')}
      </div>
      <div class="eyebrow">نقص مؤكد بتحليل</div>
      <div class="row gap6" style="flex-wrap:wrap;margin:8px 0 16px">
        ${[['none','لا أعرف'],['D','فيتامين د'],['FE','حديد'],['B12','ب١٢'],['ZN','زنك'],['OMEGA','أوميغا ٣']].map(([v,t])=>`<button class="chip ${(p.deficits||[]).includes(v)?'on':''}" data-act="odef" data-v="${v}">${t}</button>`).join('')}
      </div>
      <div class="field"><label>متوسط النوم (ساعات)</label><input class="input" id="oSleep" type="number" step="0.5" value="${p.sleep}"></div>
      <div class="notice" style="border-color:rgba(231,227,221,.16);background:rgba(231,227,221,.05);color:rgba(231,227,221,.7)">بالاستمرار تقرّ بأن وَاصِل أداة توعية ودعم، وليست جهة طبية. راجع طبيبك قبل بدء برنامج رياضي أو غذائي.</div>`
  ];
  return `<div class="onb">
    <div class="prog">${Array.from({length:6},(_,i)=>`<i class="${i<=step?'on':''}"></i>`).join('')}</div>
    <div class="scroll fade">
      ${steps[step]}
    </div>
    <div class="foot">
      <button class="btn full" data-act="onext">${step===5?'ادخل إلى وَاصِل':'متابعة'}</button>
      ${step>0?`<div class="skip" data-act="oback">رجوع</div>`:`<div class="skip" data-act="oskip">تخطّي الإعداد واستخدم بيانات تجريبية</div>`}
    </div>
  </div>`;
}

/* ============ interactions ============ */
function collectOnb(){
  const g=id=>document.getElementById(id)?.value;
  if(ONB.step===1){ S.profile.name=(g('oName')||'').trim(); S.profile.age=+g('oAge')||S.profile.age; S.profile.city=(g('oCity')||'').trim()||S.profile.city; }
  if(ONB.step===2){ S.profile.height=+g('oHeight')||S.profile.height; S.profile.weight=+g('oWeight')||S.profile.weight; S.profile.target=+g('oTarget')||S.profile.target; }
  if(ONB.step===5){ S.profile.sleep=+g('oSleep')||S.profile.sleep; }
}
function startOnboarding(){ track('onboarding_started',{}); }
function finishOnb(){
  if(!S.profile.name) S.profile.name='صديقي';
  S.onboarded=true; S.plan=buildPlan(); S.settings.programStart=today();
  if(!S.logs.weights.length) seedWeights();
  track('onboarding_completed',{goal:S.profile.goal, sex:S.profile.sex, days:S.profile.days, equip:S.profile.equip});
  track('plan_created',{source:'onboarding', days:S.profile.days});
  save(); location.hash='#/today'; render();
  toast('خطتك جاهزة. رتّبنا أسبوعك تلقائيًا.');
}
function toast(msg){
  const t=$('#toast'); if(!t) return;
  t.textContent=msg; t.classList.add('on');
  clearTimeout(window.__tt); window.__tt=setTimeout(()=>t.classList.remove('on'),2400);
}
function openSheet(html){
  const s=$('#sheet'), sc=$('#scrim');
  s.innerHTML=`<div class="grab"></div><button class="iconbtn sheetx" data-act="closesheet" aria-label="إغلاق">${icon('x',16)}</button>${html}`;
  s.classList.add('on'); sc.classList.add('on');
  s.scrollTop=0;
}
function closeSheet(){ $('#sheet')?.classList.remove('on'); $('#scrim')?.classList.remove('on'); }

function sessionSheet(i){
  const plan=S.plan; const s=plan.sessions[i]; if(!s) return;
  const key=iso(dateFor(plan.training[i], S.viewWeek||0));
  const done=sessionDone(key);
  openSheet(`
    <div class="row between"><div><div class="eyebrow">${s.focus}</div><h3>${esc(s.name)}</h3></div><span class="badge">${s.items.length} تمارين</span></div>
    <div class="divider"></div>
    <div class="eyebrow" style="margin-bottom:6px">إحماء ٥ دقائق</div>
    <p class="small" style="margin-bottom:12px">قطة–بقرة · دوران صدري · فتح الورك</p>
    ${s.items.map((it,idx)=>`<div class="ex"><span class="idx">${idx+1}</span><span class="grow"><span class="nm">${it.name}</span><span class="mt">${it.muscle} · راحة ${it.rest} ث</span></span><span class="ss">${it.sets} × ${it.reps}</span></div>`).join('')}
    <div class="divider"></div>
    <div class="row gap8">
      <button class="btn grow" data-act="completesession" data-key="${key}">${done?'مكتمل ✓':'أنجزت التمرين'}</button>
      <button class="btn ghost" data-act="timer">${icon('clock',17)} مؤقت</button>
    </div>
    <p class="tiny" style="margin-top:10px">زد الوزن ٢٫٥٪ عندما تُكمل أعلى نطاق التكرارات بسهولة.</p>`);
}
function timerSheet(){
  openSheet(`<div class="center"><div class="eyebrow">راحة بين المجموعات</div><div class="timer num" id="timerVal" style="margin:14px 0">01:00</div>
  <div class="row gap8" style="justify-content:center"><button class="btn ghost sm" data-act="tadd" data-v="-15">−١٥</button><button class="btn sm" data-act="tstart">ابدأ</button><button class="btn ghost sm" data-act="tadd" data-v="15">+١٥</button></div></div>`);
  window.__tleft=60; window.__trun=false; clearInterval(window.__tint);
}
function planSheet(id){
  const p=[...MARKET_SEED,...S.myPlans].find(x=>x.id===id); if(!p) return;
  const owned=S.purchases.includes(id);
  track('plan_viewed',{plan_id:id, price:p.price||0});
  openSheet(`
    <div class="row between"><span class="badge">${p.kcal} سعرة · ${p.days} يوم</span><span class="stars">★ ${p.rating}</span></div>
    <h3 style="margin-top:10px">${esc(p.t)}</h3>
    <p class="small">${esc(p.by)} · ${esc(p.role||'')}</p>
    <div class="divider"></div>
    <p class="body">${esc(p.desc||'')}</p>
    <div class="row gap6" style="flex-wrap:wrap;margin:12px 0">${(p.tags||[]).map(t=>`<span class="tag">${t}</span>`).join('')}</div>
    <div class="card bone" style="padding:12px">
      <div class="kv"><span>سعر الخطة</span><b>${p.price?p.price+' ر.س':'مجاني'}</b></div>
      <div class="kv"><span>عمولة وَاصِل</span><b>${p.price?Math.round(p.price*0.1)+' ر.س':'—'}</b></div>
      <div class="kv"><span>صافي البائع (قبل رسوم التحصيل)</span><b style="color:var(--olive)">${p.price?Math.round(p.price*0.9)+' ر.س':'—'}</b></div>
    </div>
    <button class="btn full" style="margin-top:14px" data-act="buy" data-id="${p.id}">${owned?'مشتراة · تطبيق الخطة':'شراء وتطبيق الخطة'}</button>
    <p class="tiny center" style="margin-top:10px">دفع تجريبي في نسخة العرض</p>`);
}
function buySheetDone(id){
  const p=[...MARKET_SEED,...S.myPlans].find(x=>x.id===id);
  S.profile.kcalOverride=p.kcal; save();
  toast(`تم. هدفك الآن ${p.kcal} سعرة`);
  closeSheet();
}

/* ICS */
function exportICS(){
  const plan=S.plan||buildPlan();
  const dt=new Date();
  let lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//WASIL//Plan//AR','CALSCALE:GREGORIAN','X-WR-CALNAME:واصل — خطتي'];
  for(let w=0;w<8;w++){
    plan.sessions.forEach((s,i)=>{
      const d=dateFor(plan.training[i], w);
      const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,'0'), dd=String(d.getDate()).padStart(2,'0');
      lines.push('BEGIN:VEVENT',`UID:wasil-${w}-${i}-${dd}${m}@wasil.app`,`DTSTAMP:${new Date().toISOString().replace(/[-:.]/g,'').slice(0,15)}Z`,
        `DTSTART;VALUE=DATE:${y}${m}${dd}`,`SUMMARY:واصل — ${s.name}`,
        `DESCRIPTION:${s.items.map(x=>x.name).join(' / ')}`,'END:VEVENT');
    });
  }
  lines.push('END:VCALENDAR');
  const blob=new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='wasil-plan.ics'; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  toast('تم تصدير الجدول (8 أسابيع)');
}

/* after render */
function afterRender(route){
  if(route==='seller'){
    const price=$('#pPrice');
    price?.addEventListener('input',()=>{
      const v=+price.value||0;
      $('#calcPrice').textContent=v+' ر.س';
      $('#calcFee').textContent=Math.round(v*0.1)+' ر.س';
      const pay=Math.ceil(v*0.029+1);
      $('#calcPay').textContent=pay+' ر.س';
      $('#calcNet').textContent=Math.max(0,Math.round(v*0.9)-pay)+' ر.س';
    });
  }
}


/* ============ تسجيل الوجبات: باركود + تصوير ============ */
const num1 = v => Math.round((+v||0)*10)/10;
function addCustom(entry){
  const k=today(); S.logs.custom=S.logs.custom||{}; S.logs.custom[k]=S.logs.custom[k]||[];
  S.logs.custom[k].push(Object.assign({id:'c'+Date.now()+Math.floor(Math.random()*999), ts:Date.now()}, entry));
  track('meal_logged',{meal_id:entry.src||'custom', kcal:Math.round(entry.kcal)});
  save();
}
function customToday(){ return ((S.logs.custom||{})[today()])||[]; }

function scanCard(){
  const list=customToday();
  return `
  <div class="card ink" style="border-radius:22px;padding:16px">
    <div class="eyebrow" style="color:rgba(231,227,221,.55)">سجّل وجبتك بسرعة</div>
    <div class="row gap10" style="margin-top:12px">
      <button class="btn full" style="background:var(--cream);color:var(--ink);flex-direction:column;height:74px;gap:4px" data-act="scanbarcode">${icon('barcode',24)}<span style="font-size:12.5px">امسح باركود</span></button>
      <button class="btn full" style="background:var(--copper);flex-direction:column;height:74px;gap:4px" data-act="snapmeal">${icon('camera',24)}<span style="font-size:12.5px">صوّر وجبتك</span></button>
    </div>
    <button class="btn ghost sm full" style="margin-top:10px;color:var(--cream);border-color:rgba(231,227,221,.25)" data-act="manualadd">${icon('plus',15)} إضافة يدوية</button>
  </div>
  ${list.length?`<div class="card" style="padding:12px 14px">
    <div class="row between"><h3 class="h3">سجّلته اليوم</h3><span class="badge">${nf(list.reduce((a,x)=>a+(+x.kcal||0),0))} سعرة</span></div>
    <div class="divider"></div>
    ${list.map(x=>`<div class="row between" style="padding:7px 0;gap:10px">
      <span class="grow"><span style="display:block;font-size:13px;font-weight:500">${esc(x.n)}</span><span style="display:block;font-size:10.5px;color:var(--muted)">${x.g?nf(x.g)+' غ · ':''}${x.src==='barcode'?'باركود':x.src==='photo'?'صورة':'يدوي'} · ب ${nf(x.p||0)} · ك ${nf(x.c||0)} · د ${nf(x.f||0)}</span></span>
      <span class="num" style="font-size:13px">${nf(x.kcal)}</span>
      <button class="iconbtn" style="width:30px;height:30px" data-act="delcustom" data-id="${x.id}" aria-label="حذف">${icon('x',14)}</button>
    </div>`).join('')}
  </div>`:''}`;
}

/* ---- شاشة الكاميرا ---- */
let CAM={stream:null, timer:null, det:null, busy:false};
function closeCam(){
  clearInterval(CAM.timer); CAM.timer=null;
  try{ CAM.stream?.getTracks().forEach(t=>t.stop()); }catch(e){}
  CAM.stream=null; CAM.busy=false;
  document.getElementById('cam')?.remove();
}
function loadScript(src){ return new Promise((res,rej)=>{ if(window.ZXing) return res(); const s=document.createElement('script'); s.src=src; s.onload=res; s.onerror=rej; document.head.appendChild(s); }); }
let ZX=null;
async function zxReader(){
  if(ZX) return ZX;
  await loadScript('vendor/zxing.min.js');
  const Z=window.ZXing; const hints=new Map();
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS,[Z.BarcodeFormat.EAN_13,Z.BarcodeFormat.EAN_8,Z.BarcodeFormat.UPC_A,Z.BarcodeFormat.UPC_E,Z.BarcodeFormat.CODE_128,Z.BarcodeFormat.CODE_39]);
  hints.set(Z.DecodeHintType.TRY_HARDER,true);
  const r=new Z.MultiFormatReader(); r.setHints(hints); ZX=r; return r;
}
async function detectCode(src){ // src: video | canvas | ImageBitmap
  if('BarcodeDetector' in window){
    try{
      if(!CAM.det) CAM.det=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128','code_39']});
      const r=await CAM.det.detect(src); if(r&&r[0]?.rawValue) return r[0].rawValue;
      if(src instanceof HTMLVideoElement) return null;
    }catch(e){ CAM.det=null; window.__noBD=true; }
  }
  const Z=window.ZXing||(await zxReader(), window.ZXing); const reader=await zxReader();
  const w=src.videoWidth||src.width, h=src.videoHeight||src.height; if(!w||!h) return null;
  const cv=document.createElement('canvas'); const sc=Math.min(1,1100/Math.max(w,h)); cv.width=Math.round(w*sc); cv.height=Math.round(h*sc);
  cv.getContext('2d',{willReadFrequently:true}).drawImage(src,0,0,cv.width,cv.height);
  try{
    const lum=new Z.HTMLCanvasElementLuminanceSource(cv);
    const bmp=new Z.BinaryBitmap(new Z.HybridBinarizer(lum));
    return reader.decode(bmp).getText();
  }catch(e){
    try{ const inv=new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.InvertedLuminanceSource(new Z.HTMLCanvasElementLuminanceSource(cv)))); return reader.decode(inv).getText(); }catch(e2){ return null; }
  }
}
function camShell(title, inner){
  closeCam(); closeSheet();
  const d=document.createElement('div'); d.id='cam';
  d.innerHTML=`<div class="camtop"><button class="iconbtn camback" data-act="camclose" aria-label="رجوع">${icon('right',20)}</button><b>${title}</b><span style="width:38px"></span></div>${inner}`;
  document.body.appendChild(d);
  return d;
}
async function openBarcodeScanner(){
  const d=camShell('امسح باركود المنتج',`
    <div class="camview"><video id="camv" playsinline muted autoplay></video><div class="camframe"><i></i></div></div>
    <div class="camfoot">
      <p id="camhint" class="small" style="color:#E7E3DD;text-align:center;margin:0">وجّه الكاميرا نحو الباركود داخل الإطار</p>
      <div class="row gap10" style="margin-top:12px">
        <input id="bcIn" inputmode="numeric" pattern="[0-9]*" class="input ltr" placeholder="أو اكتب رقم الباركود" style="flex:1">
        <button class="btn olive sm" data-act="bclookup">بحث</button>
      </div>
      <label class="btn ghost sm full" style="margin-top:10px;color:#E7E3DD;border-color:rgba(231,227,221,.3)">${icon('camera',15)} اختيار صورة باركود<input type="file" accept="image/*" id="bcFile" hidden></label>
    </div>`);
  $('#bcFile').addEventListener('change', async e=>{
    const f=e.target.files[0]; if(!f) return;
    try{ const bmp=await createImageBitmap(f); const code=await detectCode(bmp); if(code) return lookupBarcode(code); toast('لم يُقرأ باركود في الصورة'); }catch(err){ toast('تعذّرت قراءة الصورة'); }
  });
  if(!navigator.mediaDevices?.getUserMedia){ $('#camhint').textContent='الكاميرا غير متاحة هنا. اكتب رقم الباركود أو اختر صورة.'; return; }
  try{
    CAM.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    const v=$('#camv'); if(!v){ closeCam(); return; } v.srcObject=CAM.stream; await v.play().catch(()=>{});
    CAM.timer=setInterval(async()=>{
      if(CAM.busy||!v.videoWidth) return; CAM.busy=true;
      try{ const code=await detectCode(v); if(code){ clearInterval(CAM.timer); if(navigator.vibrate) navigator.vibrate(40); lookupBarcode(code); } }catch(e){}
      CAM.busy=false;
    },350);
  }catch(e){
    const h=$('#camhint'); if(h) h.textContent='لم نتمكن من فتح الكاميرا. اسمح بالوصول للكاميرا من إعدادات الجهاز، أو اكتب الرقم يدويًا.';
  }
}
async function lookupBarcode(code){
  code=String(code).replace(/\D/g,''); if(code.length<6){ toast('رقم باركود غير صحيح'); return; }
  const h=$('#camhint'); if(h) h.textContent='جارٍ البحث عن المنتج…';
  clearInterval(CAM.timer);
  try{
    const r=await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_ar,generic_name,brands,nutriments,serving_size,serving_quantity,quantity`);
    const j=await r.json();
    closeCam();
    if(j.status!==1||!j.product){ notFoundSheet(code); return; }
    productSheet(code,j.product);
  }catch(e){
    closeCam();
    openSheet(`<h3>تعذّر الاتصال</h3><p class="small">تحقّق من الإنترنت ثم أعد المحاولة. الباركود: <span class="ltr">${esc(code)}</span></p><button class="btn full" style="margin-top:14px" data-act="scanbarcode">إعادة المحاولة</button>`);
  }
}
function notFoundSheet(code){
  openSheet(`<h3>المنتج غير موجود في القاعدة</h3>
    <p class="small">الباركود <span class="ltr">${esc(code)}</span> غير مسجّل في Open Food Facts. جرّب تصوير الوجبة أو أضفها يدويًا.</p>
    <div class="stack gap10" style="margin-top:14px">
      <button class="btn full" data-act="snapmeal">${icon('camera',16)} صوّر المنتج أو الوجبة</button>
      <button class="btn ghost full" data-act="manualadd">إضافة يدوية</button>
      <button class="btn ghost full" data-act="scanbarcode">امسح منتجًا آخر</button>
    </div>`);
}
let CUR=null;
function productSheet(code,p){
  const nu=p.nutriments||{};
  let kcal=nu['energy-kcal_100g']; if(kcal==null && nu.energy_100g!=null) kcal=nu.energy_100g/4.184;
  const per100={kcal:+kcal||0, p:+nu.proteins_100g||0, c:+nu.carbohydrates_100g||0, f:+nu.fat_100g||0};
  const name=p.product_name_ar||p.product_name||p.generic_name||'منتج';
  const sv=+p.serving_quantity||0;
  CUR={type:'barcode', name, per100, brand:p.brands||''};
  if(!per100.kcal && !per100.p && !per100.c && !per100.f){
    openSheet(`<h3>${esc(name)}</h3><p class="small">لا تتوفر القيم الغذائية لهذا المنتج. أضفه يدويًا.</p><button class="btn full" style="margin-top:14px" data-act="manualadd">إضافة يدوية</button>`); return;
  }
  openSheet(`<h3>${esc(name)}</h3>
    <p class="small">${esc((p.brands||'').split(',')[0])}${p.quantity?' · '+esc(p.quantity):''}</p>
    <div class="card bone" style="margin:12px 0;padding:12px 14px">
      <div class="kv"><span>لكل ١٠٠ غ</span><b class="num" style="font-weight:500">${nf(per100.kcal)} سعرة</b></div>
    </div>
    <label class="small">الكمية التي تناولتها (غرام)</label>
    <div class="row gap10" style="margin:6px 0 12px">
      <input id="gIn" class="input ltr" type="number" inputmode="decimal" value="${sv||100}" min="1" style="flex:1">
      ${sv?`<button class="btn ghost sm" data-act="gset" data-g="${sv}">حصة ${nf(sv)} غ</button>`:''}
      <button class="btn ghost sm" data-act="gset" data-g="100">١٠٠ غ</button>
    </div>
    <div class="row gap10" id="calcRow"></div>
    <button class="btn full olive" style="margin-top:16px" data-act="addbarcode" data-code="${esc(code)}">${icon('check',16)} أضف إلى اليوم</button>`);
  const upd=()=>{
    const g=+$('#gIn').value||0, f=g/100;
    $('#calcRow').innerHTML=[['سعرة',per100.kcal*f],['بروتين',per100.p*f],['كارب',per100.c*f],['دهون',per100.f*f]].map(([k,v])=>`<div class="stat grow"><div class="v num">${nf(v)}</div><div class="k">${k}</div></div>`).join('');
  };
  $('#gIn').addEventListener('input',upd); upd();
}

/* ---- تصوير الوجبة ---- */
function snapMeal(){
  closeSheet(); closeCam();
  let inp=document.getElementById('mealFile'); if(inp) inp.remove();
  inp=document.createElement('input'); inp.type='file'; inp.accept='image/*'; inp.setAttribute('capture','environment'); inp.id='mealFile'; inp.hidden=true;
  inp.addEventListener('change',()=>{ const f=inp.files[0]; inp.remove(); if(f) handleMealPhoto(f); });
  document.body.appendChild(inp); inp.click();
}
async function resizeImage(file, max=1024){
  const bmp=await createImageBitmap(file);
  const sc=Math.min(1,max/Math.max(bmp.width,bmp.height));
  const cv=document.createElement('canvas'); cv.width=Math.round(bmp.width*sc); cv.height=Math.round(bmp.height*sc);
  cv.getContext('2d').drawImage(bmp,0,0,cv.width,cv.height);
  const url=cv.toDataURL('image/jpeg',0.82);
  return {url, b64:url.split(',')[1]};
}
const MEAL_PROMPT=`أنت خبير تغذية. حلّل صورة الوجبة وحدّد كل صنف طعام ظاهر وقدّر وزنه بالغرام وسعراته وبروتينه وكربوهيدراته ودهونه بدقة معقولة، مع مراعاة الأطباق الخليجية والعربية (كبسة، مندي، فول، تميس، شاورما...). اكتب أسماء الأصناف بالعربية. إن لم تكن الصورة طعامًا فأعد is_food=false وقائمة فارغة. confidence: high أو medium أو low.`;
const MEAL_SCHEMA={type:'OBJECT',properties:{is_food:{type:'BOOLEAN'},confidence:{type:'STRING'},items:{type:'ARRAY',items:{type:'OBJECT',properties:{name:{type:'STRING'},grams:{type:'NUMBER'},kcal:{type:'NUMBER'},protein:{type:'NUMBER'},carbs:{type:'NUMBER'},fat:{type:'NUMBER'}},required:['name','grams','kcal','protein','carbs','fat']}}},required:['is_food','items']};
async function analyzeMeal(b64){
  const cfg=window.WASIL_CONFIG||{};
  if(cfg.visionUrl){
    const r=await fetch(cfg.visionUrl,{method:'POST',headers:Object.assign({'Content-Type':'application/json'},cfg.anonKey?{apikey:cfg.anonKey,Authorization:'Bearer '+cfg.anonKey}:{}),body:JSON.stringify({image:b64,mime:'image/jpeg'})});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return await r.json();
  }
  const key=S.settings.geminiKey; if(!key) throw new Error('NO_KEY');
  const model=cfg.visionModel||'gemini-3.1-flash-lite';
  const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},
    body:JSON.stringify({contents:[{parts:[{text:MEAL_PROMPT},{inline_data:{mime_type:'image/jpeg',data:b64}}]}],generationConfig:{responseMimeType:'application/json',responseSchema:MEAL_SCHEMA,temperature:0.2}})});
  if(!r.ok) throw new Error('HTTP '+r.status);
  const j=await r.json(); const t=j.candidates?.[0]?.content?.parts?.[0]?.text; if(!t) throw new Error('EMPTY');
  return JSON.parse(t);
}
async function handleMealPhoto(file){
  let img;
  try{ img=await resizeImage(file); }catch(e){ toast('تعذّرت قراءة الصورة'); return; }
  openSheet(`<img src="${img.url}" alt="" style="width:100%;height:190px;object-fit:cover;border-radius:18px">
    <div class="center" style="padding:22px 0"><div class="spin"></div><p class="small" style="margin-top:12px">نحلّل الوجبة ونحسب السعرات…</p></div>`);
  try{
    const res=await analyzeMeal(img.b64);
    const items=(res.items||[]).filter(x=>x&&x.name&&+x.kcal>=0).map(x=>({n:String(x.name),g:Math.max(1,+x.grams||100),kcal:+x.kcal||0,p:+x.protein||0,c:+x.carbs||0,f:+x.fat||0}));
    if(res.is_food===false||!items.length){
      openSheet(`<img src="${img.url}" alt="" style="width:100%;height:150px;object-fit:cover;border-radius:18px"><h3 style="margin-top:12px">لم نتعرّف على طعام</h3><p class="small">جرّب صورة أوضح من الأعلى وبإضاءة جيدة، أو أضف الوجبة يدويًا.</p><div class="stack gap10" style="margin-top:14px"><button class="btn full" data-act="snapmeal">${icon('camera',16)} صوّر مرة أخرى</button><button class="btn ghost full" data-act="manualadd">إضافة يدوية</button></div>`); return;
    }
    CUR={type:'photo', items, base:items.map(x=>({...x})), conf:res.confidence||'medium', img:img.url};
    track('meal_photo_analyzed',{items:items.length});
    photoSheet();
  }catch(e){
    if(e.message==='NO_KEY'){
      openSheet(`<img src="${img.url}" alt="" style="width:100%;height:150px;object-fit:cover;border-radius:18px"><h3 style="margin-top:12px">فعّل تحليل الصور</h3><p class="small" style="line-height:1.8">لحساب السعرات من الصورة تلقائيًا أضف مفتاح Gemini المجاني مرة واحدة من الإعدادات (يُحفظ على جهازك فقط).</p><div class="stack gap10" style="margin-top:14px"><button class="btn full" data-act="go" data-to="settings">فتح الإعدادات</button><button class="btn ghost full" data-act="manualadd">إضافة يدوية الآن</button></div>`);
    } else {
      openSheet(`<h3>تعذّر تحليل الصورة</h3><p class="small">${esc(e.message)} — تحقّق من الاتصال ومن صلاحية المفتاح، ثم أعد المحاولة.</p><div class="stack gap10" style="margin-top:14px"><button class="btn full" data-act="snapmeal">إعادة المحاولة</button><button class="btn ghost full" data-act="manualadd">إضافة يدوية</button></div>`);
    }
  }
}
function photoTotals(){ return CUR.items.reduce((a,x)=>({kcal:a.kcal+x.kcal,p:a.p+x.p,c:a.c+x.c,f:a.f+x.f}),{kcal:0,p:0,c:0,f:0}); }
function photoSheet(){
  const t=photoTotals();
  const confL={high:'ثقة عالية',medium:'ثقة متوسطة',low:'ثقة منخفضة'}[CUR.conf]||'ثقة متوسطة';
  openSheet(`<img src="${CUR.img}" alt="" style="width:100%;height:150px;object-fit:cover;border-radius:18px">
    <div class="row between" style="margin:12px 0 4px"><h3>${nf(t.kcal)} سعرة</h3><span class="badge">${confL}</span></div>
    <p class="tiny">ب ${nf(t.p)} غ · ك ${nf(t.c)} غ · د ${nf(t.f)} غ — تقدير تقريبي، عدّل الكمية إن لزم</p>
    <div class="stack gap10" style="margin-top:12px">
    ${CUR.items.map((x,i)=>`<div class="card" style="padding:10px 12px">
      <div class="row between" style="gap:8px"><b style="font-size:13px;font-weight:600">${esc(x.n)}</b>
        <button class="iconbtn" style="width:28px;height:28px" data-act="photodel" data-i="${i}" aria-label="حذف">${icon('x',13)}</button></div>
      <div class="row gap10" style="margin-top:8px;align-items:center"><input class="input ltr" type="number" inputmode="decimal" value="${Math.round(x.g)}" min="1" data-pg="${i}" style="width:90px;height:38px"><span class="small">غرام</span><span class="grow"></span><span class="num" id="pk${i}">${nf(x.kcal)} سعرة</span></div>
    </div>`).join('')}
    </div>
    <button class="btn full olive" style="margin-top:16px" data-act="addphoto">${icon('check',16)} أضف إلى اليوم</button>`);
  document.querySelectorAll('[data-pg]').forEach(inp=>inp.addEventListener('input',()=>{
    const i=+inp.dataset.pg, b=CUR.base[i], g=Math.max(1,+inp.value||0), f=g/b.g;
    Object.assign(CUR.items[i],{g, kcal:b.kcal*f, p:b.p*f, c:b.c*f, f:b.f*f});
    $('#pk'+i).textContent=nf(CUR.items[i].kcal)+' سعرة';
    const tt=photoTotals(); const h=document.querySelector('#sheet h3'); if(h) h.textContent=nf(tt.kcal)+' سعرة';
  }));
}
function manualSheet(){
  closeCam();
  openSheet(`<h3>إضافة يدوية</h3>
    <div class="stack gap10" style="margin-top:12px">
      <input id="mName" class="input" placeholder="اسم الوجبة">
      <input id="mKcal" class="input ltr" type="number" inputmode="decimal" placeholder="السعرات">
      <div class="row gap10"><input id="mP" class="input ltr" type="number" inputmode="decimal" placeholder="بروتين غ"><input id="mC" class="input ltr" type="number" inputmode="decimal" placeholder="كارب غ"><input id="mF" class="input ltr" type="number" inputmode="decimal" placeholder="دهون غ"></div>
      <button class="btn full olive" data-act="addmanual">أضف إلى اليوم</button>
    </div>`);
}
function afterLog(msg){ closeSheet(); closeCam(); render(); toast(msg); }

/* أحداث الميزة */
document.addEventListener('click', e=>{
  const el=e.target.closest('[data-act]'); if(!el) return; const act=el.dataset.act;
  if(act==='scanbarcode') openBarcodeScanner();
  else if(act==='camclose') closeCam();
  else if(act==='bclookup'){ const v=$('#bcIn')?.value; if(v) lookupBarcode(v); else toast('اكتب رقم الباركود'); }
  else if(act==='gset'){ const i=$('#gIn'); if(i){ i.value=el.dataset.g; i.dispatchEvent(new Event('input')); } }
  else if(act==='addbarcode'){
    const g=+$('#gIn').value||0; if(g<=0){ toast('أدخل كمية صحيحة'); return; }
    const f=g/100, b=CUR.per100;
    addCustom({n:CUR.name,g,kcal:b.kcal*f,p:b.p*f,c:b.c*f,f:b.f*f,src:'barcode',code:el.dataset.code});
    afterLog('أُضيف '+nf(b.kcal*f)+' سعرة');
  }
  else if(act==='snapmeal') snapMeal();
  else if(act==='photodel'){ CUR.items.splice(+el.dataset.i,1); CUR.base.splice(+el.dataset.i,1); if(!CUR.items.length) closeSheet(); else photoSheet(); }
  else if(act==='addphoto'){ CUR.items.forEach(x=>addCustom({n:x.n,g:x.g,kcal:x.kcal,p:x.p,c:x.c,f:x.f,src:'photo'})); afterLog('أُضيفت الوجبة إلى اليوم'); }
  else if(act==='manualadd') manualSheet();
  else if(act==='addmanual'){
    const n=$('#mName').value.trim(), k=+$('#mKcal').value; if(!n||!(k>0)){ toast('أدخل الاسم والسعرات'); return; }
    addCustom({n,kcal:k,p:+$('#mP').value||0,c:+$('#mC').value||0,f:+$('#mF').value||0,src:'manual'}); afterLog('أُضيفت الوجبة');
  }
  else if(act==='delcustom'){ const k=today(); S.logs.custom[k]=(S.logs.custom[k]||[]).filter(x=>x.id!==el.dataset.id); save(); render(); }
  else if(act==='savekey'){ S.settings.geminiKey=($('#gKey').value||'').trim(); save(); toast(S.settings.geminiKey?'حُفظ المفتاح':'حُذف المفتاح'); render(); }
});

/* events */
document.addEventListener('click', e=>{
  const el=e.target.closest('[data-act]'); if(!el) return;
  const act=el.dataset.act;
  if(S.settings.haptics && navigator.vibrate) navigator.vibrate(6);

  if(act==='go'){ if(location.hash!=='#/'+el.dataset.to){ window.__navCount++; } location.hash='#/'+el.dataset.to; render(); closeSheet(); }
  else if(act==='back'){ goBack(); }
  else if(act==='closesheet'){ closeSheet(); }
  else if(act==='start'||act==='session'){ sessionSheet(el.dataset.i!==undefined?+el.dataset.i:(S.plan.schedule[new Date().getDay()]||0)); }
  else if(act==='timer'){ timerSheet(); }
  else if(act==='tadd'){ const v=+el.dataset.v; window.__tleft=Math.max(15,(window.__tleft||60)+v); $('#timerVal').textContent=fmtT(window.__tleft); }
  else if(act==='tstart'){
    clearInterval(window.__tint);
    window.__tint=setInterval(()=>{ window.__tleft--; const n=$('#timerVal'); if(n) n.textContent=fmtT(window.__tleft);
      if(window.__tleft<=0){ clearInterval(window.__tint); toast('انتهت الراحة'); if(navigator.vibrate) navigator.vibrate([80,40,80]); } },1000);
    toast('بدأ المؤقت');
  }
  else if(act==='completesession'){ S.logs.sessions[el.dataset.key]=true; track('session_completed',{key:el.dataset.key}); save(); closeSheet(); render(); toast('سُجّل الإنجاز. واصل.'); }
  else if(act==='water'){ const k=today(); S.logs.water[k]=Math.min(20,(S.logs.water[k]||0)+1); track('water_logged',{glasses:S.logs.water[k]}); save(); render(); }
  else if(act==='supp'){ const k=today(); S.logs.supp[k]=true; save(); render(); toast('تم تذكير المكمل'); }
  else if(act==='meal'){ const k=today(); S.logs.meals[k]=S.logs.meals[k]||{}; const on=!S.logs.meals[k][el.dataset.id]; S.logs.meals[k][el.dataset.id]=on; if(on) track('meal_logged',{meal_id:el.dataset.id}); save(); render(); }
  else if(act==='ntab'){ S.nutTab=el.dataset.t; save(); render(); }
  else if(act==='vit'){ S.vitOpen=el.dataset.k; save(); render(); }
  else if(act==='shuffle'){ S.mealShuffle=(S.mealShuffle||0)+1; save(); render(); }
  else if(act==='regen'){ S.plan=buildPlan(); S.viewWeek=0; track('plan_created',{source:'regenerate'}); save(); render(); toast('أعدنا ترتيب أسبوعك'); }
  else if(act==='wprev'){ S.viewWeek=Math.max(0,(S.viewWeek||0)-1); save(); render(); }
  else if(act==='wnext'){ S.viewWeek=Math.min(11,(S.viewWeek||0)+1); save(); render(); }
  else if(act==='ics'){ track('calendar_exported',{}); exportICS(); }
  else if(act==='plan'){ planSheet(el.dataset.id); }
  else if(act==='buy'){ if(S.purchases.includes(el.dataset.id)){ buySheetDone(el.dataset.id); } else { const pl=[...MARKET_SEED,...S.myPlans].find(x=>x.id===el.dataset.id); track('checkout_started',{plan_id:el.dataset.id, price:(pl&&pl.price)||0}); S.purchases.push(el.dataset.id); track('sale_completed',{plan_id:el.dataset.id, price:(pl&&pl.price)||0}); save(); buySheetDone(el.dataset.id); render(); } }
  else if(act==='apply'){ const p=[...MARKET_SEED,...S.myPlans].find(x=>x.id===el.dataset.id); S.profile.kcalOverride=p.kcal; save(); toast('طُبّقت الخطة على أهدافك'); }
  else if(act==='filter'){ S.marketFilter=el.dataset.f; save(); render(); }
  else if(act==='ctab'){ S.coachTab=el.dataset.t; save(); render(); }
  else if(act==='toggle'){ S.settings[el.dataset.k]=!S.settings[el.dataset.k]; save(); render(); if(el.dataset.k==='reminders'&&S.settings.reminders&&'Notification' in window){ Notification.requestPermission?.(); } }
  else if(act==='logw'){
    const v=parseFloat($('#wIn')?.value); if(!v||v<30||v>300){ toast('أدخل وزنًا صحيحًا'); return; }
    const k=today(); const arr=S.logs.weights.filter(x=>x.d!==k); arr.push({d:k,w:v}); arr.sort((a,b)=>a.d.localeCompare(b.d));
    S.logs.weights=arr; S.profile.weight=v; save(); render(); toast('سُجّل الوزن');
  }
  else if(act==='editprofile'){ S.onboarded=false; ONB.step=1; save(); render(); }
  else if(act==='reset'){ if(confirm('سيتم حذف كل بياناتك على هذا الجهاز. متابعة؟')){ WASIL_STORE.del(KEY); S=blank(); ONB.step=0; render(); } }
  else if(act==='publish'){
    const t=$('#pTitle')?.value.trim(); const kcal=+$('#pKcal')?.value; const price=+$('#pPrice')?.value; const days=+$('#pDays')?.value;
    if(!t||!kcal||!price){ toast('أكمل الاسم والسعرات والسعر'); return; }
    const p={id:'my'+Date.now(), t, by:S.profile.name||'أنا', role:'بائع مستقل', price, kcal, days:days||42, rating:'جديد', sales:0, tags:[$('#pTag')?.value||'خسارة وزن'], desc:$('#pDesc')?.value||'', color:'olive', mine:true, published:true};
    S.myPlans.unshift(p); track('plan_published',{plan_id:p.id, price, days:p.days}); save(); render(); toast('نُشرت خطتك في السوق');
  }
  else if(act==='onext'){
    if(ONB.step===0) startOnboarding();
    collectOnb();
    if(ONB.step<5){ ONB.step++; save(); render(); }
    else finishOnb();
  }
  else if(act==='oback'){ collectOnb(); ONB.step=Math.max(0,ONB.step-1); render(); }
  else if(act==='oskip'){ track('onboarding_skipped',{}); S.profile.name=S.profile.name||'ماجد'; finishOnb(); }
  else if(act==='osex'){ S.profile.sex=el.dataset.v; save(); render(); }
  else if(act==='ogoal'){ S.profile.goal=el.dataset.v; save(); render(); }
  else if(act==='oequip'){ S.profile.equip=el.dataset.v; save(); render(); }
  else if(act==='olevel'){ S.profile.level=+el.dataset.v; save(); render(); }
  else if(act==='odays'){ S.profile.days=+el.dataset.v; save(); render(); }
  else if(act==='ocond'||act==='odef'){
    const key=act==='ocond'?'conditions':'deficits'; const v=el.dataset.v;
    let arr=S.profile[key]||[];
    if(v==='none'){ arr=['none']; }
    else { arr=arr.filter(x=>x!=='none'); arr=arr.includes(v)?arr.filter(x=>x!==v):[...arr,v]; if(!arr.length) arr=['none']; }
    S.profile[key]=arr; save(); render();
  }
});
function fmtT(s){ s=Math.max(0,s); return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; }
addEventListener('hashchange', render);

/* boot */
if(!S.plan && S.onboarded) S.plan=buildPlan();
if(!S.profile.name && S.onboarded) S.profile.name='صديقي';
render();

/* service worker */
if('serviceWorker' in navigator){ addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{})); }
