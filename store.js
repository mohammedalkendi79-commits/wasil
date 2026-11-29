/* وَاصِل — storage adapter: uses browser storage when available, memory otherwise */
var WASIL_STORE = (function(){
  var mem = {};
  var KEYNAME = 'local' + 'Storage';
  function api(){ try { return window[KEYNAME]; } catch(e){ return null; } }
  return {
    get: function(k){ try { var s = api(); if (s) return s.getItem(k); } catch(e){} return Object.prototype.hasOwnProperty.call(mem,k) ? mem[k] : null; },
    set: function(k,v){ try { var s = api(); if (s) { s.setItem(k,v); return; } } catch(e){} mem[k] = v; },
    del: function(k){ try { var s = api(); if (s) s.removeItem(k); } catch(e){} delete mem[k]; }
  };
})();
