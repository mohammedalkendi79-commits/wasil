/* وَاصِل — عميل Supabase خفيف (REST) بلا مكتبات خارجية
   يعمل بلا اتصال: كل دالة ترجع نتيجة آمنة إن لم تُضبط الإعدادات. */
(function(){
  var C = window.WASIL_CONFIG || {};
  var base = (C.url || '').replace(/\/+$/, '');
  var key  = C.anonKey || '';

  function configured(){ return !!base && !!key; }

  function headers(extra){
    var h = {
      'apikey': key,
      'Authorization': 'Bearer ' + key,
      'Content-Type': 'application/json'
    };
    if(extra) for(var k in extra) h[k] = extra[k];
    return h;
  }

  function url(path, query){
    var u = base + path;
    if(query){
      var p = [];
      for(var k in query){ if(query[k]!==undefined && query[k]!==null) p.push(encodeURIComponent(k)+'='+encodeURIComponent(query[k])); }
      if(p.length) u += '?' + p.join('&');
    }
    return u;
  }

  function req(path, opts, query){
    if(!configured()) return Promise.resolve({ok:false, skipped:'not-configured'});
    opts = opts || {};
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var to = ctl ? setTimeout(function(){ ctl.abort(); }, 12000) : null;
    return fetch(url(path, query), {
      method: opts.method || 'GET',
      headers: headers(opts.headers),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: ctl ? ctl.signal : undefined
    }).then(function(r){
      if(to) clearTimeout(to);
      if(!r.ok) return r.text().then(function(t){
        return {ok:false, status:r.status, error:t.slice(0,300)};
      });
      return r.text().then(function(t){
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch(e){ data = t; }
        return {ok:true, data:data};
      });
    }).catch(function(e){
      if(to) clearTimeout(to);
      return {ok:false, error:String(e && e.message || e)};
    });
  }

  window.WASIL_DB = {
    configured: configured,
    insert: function(table, rows){
      return req('/rest/v1/' + table, {
        method:'POST',
        headers:{'Prefer':'return=minimal'},
        body: rows
      });
    },
    rpc: function(fn, args){
      return req('/rest/v1/rpc/' + fn, { method:'POST', body: args || {} });
    },
    select: function(view, query){
      return req('/rest/v1/' + view, {}, query);
    }
  };
})();
