// Connects Empire Run to its own server when it's hosted outside Claude:
// shared online games over a WebSocket, a player name, and push notifications.
(function () {
  var KEY = 'gilded-hosted';
  var me = {};
  try { me = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  function rnd() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), function (b) { return (b % 36).toString(36); }).join(''); }
  function rkey() { return rnd() + rnd(); }
  if (!me.uid) me.uid = 'u_' + rnd();
  if (!me.key) me.key = rkey(); // private: proves to the server that this device is this player
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch (e) {} }
  keep();

  var reset = false, saveT = null, ws = null, open = false, out = [], subs = new Map(), reqs = new Map(), n = 0;
  function send(m) { var s = JSON.stringify(m); if (open) ws.send(s); else out.push(s); }
  function snap(id, exists, data) {
    return { id: id, exists: !!exists, metadata: { fromCache: false }, data: function () { return data ? JSON.parse(JSON.stringify(data)) : undefined; } };
  }
  function connect() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onopen = function () {
      open = true;
      ws.send(JSON.stringify({ t: 'hello', uid: me.uid, key: me.key, name: me.name || '' }));
      ws.send(JSON.stringify({ t: 'load', rid: 'load' }));
      ws.send(JSON.stringify({ t: 'vis', v: document.visibilityState === 'visible' }));
      subs.forEach(function (s, sid) { ws.send(JSON.stringify(Object.assign({}, s.req, { sid: sid }))); });
      out.splice(0).forEach(function (x) { ws.send(x); });
    };
    ws.onmessage = function (e) {
      var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.t === 'hello') {
        if (!m.ok && !reset) {
          // another device holds this player and this one has no key for it: start a fresh player
          reset = true; me = { name: me.name, push: me.push, uid: 'u_' + rnd(), key: rkey() }; keep(); ws.close();
        }
      } else if (m.t === 'matched') {
        window.dispatchEvent(new CustomEvent('gilded-matched', { detail: m.id }));
      } else if (m.rid === 'load') {
        if (m.t === 'ok') { H.cloud = { data: m.data || null, adopt: !!me.adopt }; window.dispatchEvent(new Event('gilded-cloud')); }
      } else if (m.t === 'snap' || m.t === 'list') {
        var s = subs.get(m.sid); if (!s) return;
        s.cb(m.t === 'snap' ? snap(m.id, m.exists, m.data) : { docs: m.docs.map(function (d) { return snap(d.id, true, d.data); }) });
      } else if (m.rid && reqs.has(m.rid)) {
        var r = reqs.get(m.rid); reqs.delete(m.rid);
        if (m.t === 'err') r.no(new Error(m.msg)); else r.ok(m);
      }
    };
    ws.onclose = function () { open = false; setTimeout(connect, 2000); };
  }
  function req(m) {
    return new Promise(function (ok, no) {
      var rid = ++n; reqs.set(rid, { ok: ok, no: no }); send(Object.assign({}, m, { rid: rid }));
      setTimeout(function () { if (reqs.has(rid)) { reqs.delete(rid); no(new Error('timeout')); } }, 10000);
    });
  }
  function listen(r, cb) {
    var sid = ++n; subs.set(sid, { req: r, cb: cb }); send(Object.assign({}, r, { sid: sid }));
    return function () { subs.delete(sid); send({ t: 'unsub', sid: sid }); };
  }
  var db = {
    doc: function (p) {
      return {
        set: function (d) { return req({ t: 'set', path: p, data: d }).then(function () {}); },
        update: function (d) { return req({ t: 'update', path: p, data: d }).then(function () {}); },
        delete: function () { return req({ t: 'delete', path: p }).then(function () {}); },
        onSnapshot: function (cb) { return listen({ t: 'sub', kind: 'doc', path: p }, cb); },
      };
    },
    collection: function (c) {
      var q = { o: 'updated', d: 'desc', l: 40 };
      q.orderBy = function (f, d) { q.o = f; q.d = d || 'asc'; return q; };
      q.limit = function (x) { q.l = x; return q; };
      q.where = function (f, op, v) { q.w = [f, op, v]; return q; };
      q.onSnapshot = function (cb) { return listen({ t: 'sub', kind: 'list', coll: c, order: q.o, dir: q.d, limit: q.l, where: q.w }, cb); };
      return q;
    },
  };
  var user = {
    id: function () { return Promise.resolve(me.uid); },
    profiles: function (ids) { return req({ t: 'profiles', ids: ids }).then(function (r) { return r.map || {}; }, function () { return {}; }); },
  };
  window.claude = { use: function (x) { return Promise.resolve(x === 'db' ? db : x === 'user' ? user : null); } };

  function b64(s) {
    var p = '='.repeat((4 - (s.length % 4)) % 4), raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, function (c) { return c.charCodeAt(0); });
  }
  var H = (window.claudeHosted = {
    // online games on this server are run by the dealer: send it a move
    move: function (id, mv) { return req({ t: 'move', path: 'games/' + id, move: mv }).then(function () {}); },
    name: function () { return me.name || ''; },
    // progress is kept on the server too, so it follows the player to other devices
    save: function (blob) {
      clearTimeout(saveT);
      saveT = setTimeout(function () { req({ t: 'save', data: blob }).catch(function () {}); }, 1500);
    },
    adopted: function () { if (me.adopt) { delete me.adopt; keep(); } },
    linkCode: function () { return req({ t: 'link' }); },
    // ranked: wait in line for a table of 2 to 4 people with similar trophies
    queue: function (icon, arms, house) { return req({ t: 'queue', icon: icon, arms: arms || [], house: !!house }); },
    unqueue: function () { return req({ t: 'unqueue' }).catch(function () {}); },
    ladder: function () { return req({ t: 'ladder' }); },
    redeem: function (code) {
      return req({ t: 'redeem', code: code }).then(function (r) {
        me = { uid: r.uid, key: r.key, name: r.name || me.name, adopt: true }; keep();
        location.reload();
      });
    },
    setName: function (v) {
      me.name = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 18); keep();
      send({ t: 'name', name: me.name }); window.dispatchEvent(new Event('gilded-name'));
    },
    pushSupported: function () { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; },
    pushOn: function () { return me.push === true && window.Notification && Notification.permission === 'granted'; },
    pushHint: function () {
      return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
        ? 'To get turn alerts on iPhone or iPad, add Empire Run to your Home Screen (Share, then Add to Home Screen) and open it from there.'
        : 'This browser can’t show turn alerts. The game still chimes when it’s open.';
    },
    enablePush: function () {
      return Notification.requestPermission().then(function (perm) {
        if (perm !== 'granted') throw new Error('denied');
        return Promise.all([navigator.serviceWorker.ready, fetch('/vapid').then(function (r) { return r.json(); })]);
      }).then(function (a) {
        return a[0].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(a[1].key) });
      }).then(function (sub) {
        return req({ t: 'push-sub', sub: sub.toJSON() });
      }).then(function () { me.push = true; keep(); });
    },
  });

  document.addEventListener('input', function (e) { if (e.target.id === 'nick') { me.name = e.target.value; keep(); } });
  document.addEventListener('change', function (e) { if (e.target.id === 'nick') H.setName(e.target.value); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-hosted=push]'); if (!b) return;
    b.disabled = true; b.textContent = 'Turning on…';
    H.enablePush().then(function () { b.textContent = 'Turn alerts are on for this device'; }, function () {
      b.disabled = false; b.textContent = 'Alerts are blocked. Allow notifications for this site, then tap again';
    });
  });
  document.addEventListener('visibilitychange', function () { send({ t: 'vis', v: document.visibilityState === 'visible' }); });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
    navigator.serviceWorker.addEventListener('message', function (e) {
      var u = e.data && e.data.open; if (typeof u === 'string' && u.indexOf('#join=') >= 0) location.hash = u.slice(u.indexOf('#'));
    });
  }
  connect();
})();
