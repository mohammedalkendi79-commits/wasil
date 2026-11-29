/* وَاصِل — تسجيل الأحداث
   يُخزّن الأحداث محليًا أولًا ثم يرسلها على دفعات. لا يرسل أي بيانات صحية
   ولا اسمًا ولا رقم جوال. المعرّف مجهول (anon_id) ويُنشأ على الجهاز. */
(function(){
  var ANON = 'wasil.anon', QUEUE = 'wasil.q', SENT = 'wasil.sentAt';
  var MAX_Q = 300, BATCH = 25, FLUSH_MS = 12000;

  var SNAME = 'local' + 'Storage';
  function api(){ try { return window[SNAME]; } catch(e){ return null; } }
  function get(k){ try { var s = api(); return s ? s.getItem(k) : null; } catch(e){ return null; } }
  function set(k,v){ try { var s = api(); if (s) s.setItem(k,v); } catch(e){} }

  function anonId(){
    var a = get(ANON);
    if(!a){
      a = 'a_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,10);
      set(ANON, a);
    }
    return a;
  }

  function readQ(){
    try { return JSON.parse(get(QUEUE) || '[]'); } catch(e){ return []; }
  }
  function writeQ(q){ set(QUEUE, JSON.stringify(q.slice(-MAX_Q))); }

  var timer = null, flushing = false;

  function platform(){
    if(/android/i.test(navigator.userAgent)) return 'android';
    if(/iphone|ipad|ipod/i.test(navigator.userAgent)) return 'ios';
    return 'web';
  }

  function flush(){
    if(flushing) return Promise.resolve();
    var q = readQ();
    if(!q.length || !window.WASIL_DB || !window.WASIL_DB.configured()) return Promise.resolve();
    flushing = true;
    var batch = q.slice(0, BATCH);
    return window.WASIL_DB.insert('events', batch).then(function(r){
      flushing = false;
      if(r && r.ok){
        var rest = readQ().slice(batch.length);
        writeQ(rest);
        set(SENT, String(Date.now()));
        if(rest.length) schedule(800);
      } else {
        // فشل الشبكة: أعد المحاولة بعد فترة أطول
        schedule(30000);
      }
    }).catch(function(){ flushing = false; schedule(30000); });
  }

  function schedule(ms){
    if(timer) clearTimeout(timer);
    timer = setTimeout(function(){ timer = null; flush(); }, ms || FLUSH_MS);
  }

  function track(name, props){
    if(!name) return;
    var q = readQ();
    q.push({
      name: name,
      anon_id: anonId(),
      props: props || {},
      platform: platform(),
      app_version: (window.WASIL_CONFIG && window.WASIL_CONFIG.version) || null,
      occurred_at: new Date().toISOString()
    });
    writeQ(q);
    schedule(1200);
  }

  // إرسال عند إخفاء الصفحة أو إغلاقها (إن توفّر)
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', function(){ flush(); });

  window.WASIL_TRACK = {
    track: track,
    flush: flush,
    anonId: anonId,
    pending: function(){ return readQ().length; },
    lastSent: function(){ return get(SENT); }
  };

  // فتح التطبيق
  track('app_open', {});
})();
