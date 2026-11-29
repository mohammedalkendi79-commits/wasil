/* لوحة أرقام وَاصِل — تقرأ من Supabase عبر دالة metrics_summary،
   وتعرض بيانات تجريبية موسومة إذا لم تُضبط الإعدادات. */
(function(){
  var cfg = window.WASIL_CONFIG || {};
  var root = document.getElementById('root');
  var KEY = 'wasil.admin.ok';
  var days = 30;
  var state = { data:null, live:false, error:null, loading:true };

  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function nf(n){ return new Intl.NumberFormat('ar-SA').format(Math.round(n || 0)); }
  function sar(n){ return new Intl.NumberFormat('ar-SA', {maximumFractionDigits:1}).format(n || 0); }

  function unlocked(){
    try { return window['session'+'Storage'].getItem(KEY) === '1'; } catch(e){ return false; }
  }
  function gate(){
    root.innerHTML = '<div class="unlock"><h1>لوحة الأرقام</h1>' +
      '<p class="sub">رمز الدخول موجود في إعدادات التطبيق (adminCode).</p>' +
      '<input id="code" type="password" placeholder="رمز الدخول" autocomplete="off">' +
      '<button id="go">دخول</button></div>';
    document.getElementById('go').onclick = function(){
      var v = document.getElementById('code').value || '';
      if(v === (cfg.adminCode || '')){
        try { window['session'+'Storage'].setItem(KEY,'1'); } catch(e){}
        boot();
      } else {
        document.getElementById('code').style.borderColor = '#8C3A2B';
      }
    };
    document.getElementById('code').addEventListener('keydown', function(e){ if(e.key === 'Enter') document.getElementById('go').click(); });
  }

  // ---------- بيانات تجريبية (موسومة) ----------
  function demo(){
    var daily = [], base = 120, users = 0, salesTot = 0, gmvTot = 0, plansTot = 0;
    var rnd = (function(seed){ return function(){ seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; })(42);
    for(var i = days - 1; i >= 0; i--){
      var d = new Date(); d.setDate(d.getDate() - i);
      var trend = Math.round(base + (days - i) * 1.4);
      var dau = Math.max(30, Math.round(trend * (0.82 + rnd() * 0.4)));
      var nu = Math.max(3, Math.round(dau * 0.22 * (0.6 + rnd() * 0.7)));
      var sales = Math.max(0, Math.round(dau * 0.03 * rnd()));
      var gmv = sales * 289;
      users += nu; salesTot += sales; gmvTot += gmv; plansTot += Math.round(dau * 0.31);
      daily.push({ day: d.toISOString().slice(0,10), dau: dau, new_users: nu, sales: sales, gmv: gmv });
    }
    return {
      demo: true,
      totals: { users: users, new_users: daily.reduce(function(a,b){ return a + b.new_users; },0),
                dau: daily[daily.length-1].dau, plans_created: plansTot,
                sales: salesTot, gmv: gmvTot, revenue: Math.round(gmvTot * 0.1), sellers: Math.round(users * 0.04) },
      daily: daily,
      funnel: { onboarding_started: Math.round(users*1.34), onboarding_completed: users,
                plan_created: plansTot, first_log: Math.round(users*0.71),
                market_viewed: Math.round(users*0.58), checkout_started: Math.round(salesTot*1.4),
                sale_completed: salesTot },
      sellers: [
        { seller_name:'أخصائي تغذية — الرياض', orders: Math.round(salesTot*0.34), net: Math.round(gmvTot*0.34*0.9), last_sale:'منذ يوم' },
        { seller_name:'مدرب مقاومة — جدة', orders: Math.round(salesTot*0.27), net: Math.round(gmvTot*0.27*0.9), last_sale:'منذ يومين' },
        { seller_name:'أخصائية سمنة — الدمام', orders: Math.round(salesTot*0.19), net: Math.round(gmvTot*0.19*0.9), last_sale:'منذ ٤ أيام' }
      ]
    };
  }

  function load(){
    state.loading = true;
    if(window.WASIL_DB && window.WASIL_DB.configured()){
      window.WASIL_DB.rpc('metrics_summary', { p_days: days }).then(function(r){
        if(r && r.ok && r.data){
          state.data = r.data; state.live = true; state.error = null;
        } else {
          state.data = demo(); state.live = false;
          state.error = (r && (r.error || r.status)) || 'تعذّر الاتصال';
        }
        state.loading = false; render();
      });
    } else {
      state.data = demo(); state.live = false; state.loading = false; render();
    }
  }

  function render(){
    var d = state.data || demo();
    var t = d.totals || {};
    var daily = d.daily || [];
    var max = Math.max.apply(null, daily.map(function(x){ return x.dau || 0; }).concat([1]));
    var last = daily.length ? daily[daily.length-1] : {};

    var bars = daily.map(function(x){
      var h = Math.max(2, Math.round((x.dau || 0) / max * 150));
      var dd = String(x.day).slice(8,10);
      return '<div class="bar" style="height:' + h + 'px" title="' + esc(x.day) + ' · ' + nf(x.dau) + ' مستخدم"><span>' + dd + '</span></div>';
    }).join('');

    var f = d.funnel || {};
    var stages = [
      ['بدأ الإعداد', f.onboarding_started, ''],
      ['أتمّ الإعداد', f.onboarding_completed, 'sand'],
      ['أنشأ خطة', f.plan_created, ''],
      ['أول تسجيل', f.first_log, 'sand'],
      ['فتح السوق', f.market_viewed, ''],
      ['بدأ الشراء', f.checkout_started, 'sand'],
      ['أتمّ الشراء', f.sale_completed, '']
    ];
    var fmax = Math.max.apply(null, stages.map(function(s){ return s[1] || 0; }).concat([1]));
    var funnel = stages.map(function(s, i){
      var prev = i ? (stages[i-1][1] || 0) : null;
      var conv = prev ? Math.round((s[1] || 0) / prev * 100) : null;
      return '<div class="frow"><div>' + s[0] + '</div>' +
        '<div class="fbar ' + s[2] + '" style="width:' + Math.max(1, Math.round((s[1] || 0) / fmax * 100)) + '%"></div>' +
        '<div class="muted">' + nf(s[1]) + '</div>' +
        '<div class="muted">' + (conv === null ? '—' : conv + '٪') + '</div></div>';
    }).join('');

    var sellers = (d.sellers || []).map(function(s){
      return '<tr><td>' + esc(s.seller_name || s.seller_id || '—') + '</td><td><b>' + nf(s.orders) + '</b></td><td>' + sar(s.net) + ' ر.س</td><td class="muted">' + esc(s.last_sale || '—') + '</td></tr>';
    }).join('');

    root.innerHTML =
      '<header>' +
        '<div class="brand"><img src="assets/logo-ink.png" alt="وَاصِل"><div><h1>لوحة أرقام المستثمر</h1><small>وَاصِل — رفيقك الرياضي والغذائي</small></div></div>' +
        '<div class="status"><span class="dot ' + (state.live ? 'live' : '') + '"></span>' + (state.live ? 'متصل بقاعدة البيانات' : 'بيانات تجريبية') + '</div>' +
      '</header>' +
      '<div class="banner ' + (state.live ? '' : 'on') + '"><b>تنبيه:</b> هذه أرقام عرض تجريبي مولّدة محليًا لتوضيح شكل اللوحة، وليست مستخدمين حقيقيين. عند ربط Supabase ستُستبدل تلقائيًا بالأرقام الفعلية.' + (state.error ? ' <span class="muted">(' + esc(state.error) + ')</span>' : '') + '</div>' +
      '<div class="controls">' +
        [7,30,90].map(function(n){ return '<button class="chip ' + (days === n ? 'on' : '') + '" data-d="' + n + '">' + (n === 7 ? '٧ أيام' : n === 30 ? '٣٠ يومًا' : '٩٠ يومًا') + '</button>'; }).join('') +
        '<span class="spacer"></span>' +
        '<button class="chip" id="refresh">تحديث</button>' +
      '</div>' +
      '<div class="kpis">' +
        kpi('مستخدمون نشطون اليوم', nf(t.dau), state.live ? 'DAU' : 'DAU (تجريبي)') +
        kpi('مستخدمون جدد', nf(t.new_users), 'خلال الفترة') +
        kpi('خطط أُنشئت', nf(t.plans_created), 'توليد + إعادة ترتيب') +
        kpi('عمليات بيع', nf(t.sales), 'خلال الفترة') +
        kpi('قيمة المبيعات', sar(t.gmv), 'GMV بالريال') +
        kpi('إيراد العمولة', sar(t.revenue), '١٠٪ كحد أقصى') +
      '</div>' +
      '<section><h2>المستخدمون النشطون يوميًا</h2><div class="sub">آخر ' + days + ' يومًا · الأعمدة = DAU</div><div class="chart">' + bars + '</div><div class="legend"><span><i style="background:#E7E3DD"></i>مستخدم نشط</span><span>آخر قيمة: ' + nf(last.dau) + '</span></div></section>' +
      '<section><h2>قمع التحويل</h2><div class="sub">من أول فتح إلى إتمام الشراء — العمود الأخير هو ما يهم المستثمر</div><div class="funnel">' + funnel + '</div></section>' +
      '<section><h2>اقتصاديات البائعين</h2><div class="sub">من يبيع فعلًا، وكم يحقق</div>' +
        (sellers ? '<table><thead><tr><th>البائع</th><th>عمليات</th><th>صافي مبيعاته</th><th>آخر بيع</th></tr></thead><tbody>' + sellers + '</tbody></table>' : '<div class="empty">لا مبيعات مسجّلة بعد</div>') +
      '</section>' +
      '<footer><span>المصدر: ' + (state.live ? 'جدول events وplan_sales في Supabase' : 'توليد محلي للعرض') + '</span><span>لا تُعرض أي بيانات شخصية — أرقام مجمّعة فقط</span></footer>';

    [].forEach.call(document.querySelectorAll('.chip[data-d]'), function(b){
      b.onclick = function(){ days = +b.dataset.d; load(); };
    });
    var r = document.getElementById('refresh'); if(r) r.onclick = load;
  }

  function kpi(t, v, d){
    return '<div class="kpi"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="d">' + d + '</div></div>';
  }

  function boot(){
    state.loading = true;
    render();
    load();
  }

  if(unlocked()) boot(); else gate();
})();
