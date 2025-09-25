/* alghook-console.js
   Универсальная библиотека хуков для браузерной консоли:
   - alghook.variable.*
   - alghook.text / alghook.dom*
   - alghook.search(...)
   - подписки (subscribe), once, toggle, persist, link
   - alghook.replace(...)
   Используй в DevTools: вставил -> готово.
*/
(function(global){
  if (global.alghook) {
    console.warn('[alghook] already present — skipping re-init');
    return;
  }

  // --- internal storage & helpers ---
  const _store = new Map(); // internal values if not in window
  const _watchers = new Map(); // path -> Set of callbacks
  const _pollIntervals = new Map(); // path -> intervalId
  const DEFAULT_POLL_MS = 200;
  const PREFIX = 'alghook';

  function isObject(x){ return typeof x === 'object' && x !== null; }
  function toStr(v){
    try {
      if (v === null || v === undefined) return String(v);
      return String(v);
    } catch(e){
      return typeof v;
    }
  }
  function safeJSON(v){
    try {
      if (typeof v === 'function' || v === null || v === undefined) {
        return toStr(v);
      }
      return JSON.stringify(v);
    } catch(e){
      return toStr(v);
    }
  }

  // --- watchers (polling for globals) ---
  function addWatcher(path, cb, opts={pollMs: DEFAULT_POLL_MS}) {
    if (!_watchers.has(path)) _watchers.set(path, new Set());
    _watchers.get(path).add(cb);
    // start poll if not running
    if (!_pollIntervals.has(path)) {
      let last = safeJSON(readPath(path));
      const id = setInterval(() => {
        const cur = readPath(path);
        const curJSON = safeJSON(cur);
        if (curJSON !== last) {
          const old = last;
          last = curJSON;
          // notify
          const oldVal = (old === 'undefined' || old === 'null') ? undefined : JSON.parse(old);
          (Array.from(_watchers.get(path) || [])).forEach(fn => {
            try{ fn(cur, oldVal, path); } catch(e){ console.error('[alghook watch cb]', e); }
          });
        }
      }, opts.pollMs || DEFAULT_POLL_MS);
      _pollIntervals.set(path, id);
    }
    // return unsubscribe
    return () => removeWatcher(path, cb);
  }

  function removeWatcher(path, cb) {
    const s = _watchers.get(path);
    if (!s) return;
    s.delete(cb);
    if (s.size === 0) {
      _watchers.delete(path);
      const id = _pollIntervals.get(path);
      if (id) { clearInterval(id); _pollIntervals.delete(path); }
    }
  }

  function removeAllWatchers(path){
    const id = _pollIntervals.get(path);
    if (id) { clearInterval(id); _pollIntervals.delete(path); }
    _watchers.delete(path);
  }

  // --- read / write helpers for "paths" ---
  // path: 'variable.foo.bar' or 'window.some'
  // For variable namespace we'll store in window if exists, otherwise in internal store
  function readPath(fullPath) {
    // expected fullPath like 'variable.foo.bar' -> namespace 'variable', key 'foo.bar'
    const [ns, ...rest] = String(fullPath).split('.');
    const key = rest.join('.');
    if (ns === 'window' || ns === 'global') {
      // direct window property access
      return key ? getByNamePath(window, key) : window;
    }
    // default: variable namespace -> try window[key] first, then internal
    if (key) {
      const windowVal = getByNamePath(window, key);
      if (windowVal !== undefined) return windowVal;
      if (_store.has(fullPath)) return _store.get(fullPath);
      return undefined;
    } else {
      return undefined;
    }
  }

  function writePath(fullPath, value) {
    const [ns, ...rest] = String(fullPath).split('.');
    const key = rest.join('.');
    if (ns === 'window' || ns === 'global') {
      if (!key) return undefined;
      setByNamePath(window, key, value);
      return value;
    }
    // try to set on window if already exists, else set to internal store with fullPath key
    if (key) {
      if (hasNamePath(window, key)) {
        setByNamePath(window, key, value);
        return value;
      }
      _store.set(fullPath, value);
      return value;
    }
    _store.set(fullPath, value);
    return value;
  }

  function hasNamePath(root, pathStr) {
    if (!pathStr) return false;
    const parts = pathStr.split('.');
    let cur = root;
    for (let p of parts) {
      if (cur == null || typeof cur !== 'object' && typeof cur !== 'function') return false;
      if (!(p in cur)) return false;
      cur = cur[p];
    }
    return true;
  }

  function getByNamePath(root, pathStr) {
    const parts = pathStr.split('.');
    let cur = root;
    for (let p of parts) {
      if (cur == null || typeof cur !== 'object' && typeof cur !== 'function') return undefined;
      cur = cur[p];
    }
    return cur;
  }
  function setByNamePath(root, pathStr, val) {
    const parts = pathStr.split('.');
    let cur = root;
    for (let i=0;i<parts.length-1;i++){
      const p = parts[i];
      if (cur[p] == null || typeof cur[p] !== 'object' && typeof cur[p] !== 'function') {
        try {
          cur[p] = {};
        } catch(e){
          console.warn('[alghook] cannot create path', pathStr, e);
          return;
        }
      }
      cur = cur[p];
    }
    const last = parts[parts.length-1];
    try { cur[last] = val; } catch(e){ console.warn('[alghook] cannot set', pathStr, e); }
  }

  // --- variable proxy factory ---
  function makeVariableProxy(pathPrefix='variable') {
    // handler returns proxies for property access variable.foo.bar
    const handler = {
      get(target, prop) {
        if (prop === 'inspect' || prop === 'toString') return () => `[alghook variable proxy ${pathPrefix}]`;
        if (prop === 'dump') return () => ({ store: Array.from(_store.entries()), watchers: Array.from(_watchers.keys()) });
        if (prop === 'search') return (q, opts) => search({query: q, scope:'window', ...opts});
        if (prop === Symbol.toPrimitive) return () => String(target);
        // return sub-proxy for nested names
        const name = String(prop);
        return makeVarAccessor(`${pathPrefix}.${name}`);
      },
      set(target, prop, value) {
        // allow alghook.variable.foo = val
        const full = `${pathPrefix}.${String(prop)}`;
        const old = readPath(full);
        const res = writePath(full, value);
        // notify watchers
        notifyChange(full, res, old);
        return true;
      }
    };
    return new Proxy({}, handler);
  }

  function makeVarAccessor(fullPath) {
    // callable function proxy: call to set, call without args -> get
    const fn = function(v){
      if (arguments.length === 0) return readPath(fullPath);
      const old = readPath(fullPath);
      const res = writePath(fullPath, v);
      notifyChange(fullPath, res, old);
      return res;
    };
    // meta methods
    fn.get = () => readPath(fullPath);
    fn.set = (v) => {
      const old = readPath(fullPath);
      const res = writePath(fullPath, v);
      notifyChange(fullPath, res, old);
      return res;
    };
    Object.defineProperty(fn, 'value', {
      get(){ return readPath(fullPath); },
      set(v){ const old = readPath(fullPath); const res = writePath(fullPath, v); notifyChange(fullPath, res, old); }
    });
    fn.toggle = () => {
      const cur = readPath(fullPath);
      const next = !cur;
      const old = cur;
      const res = writePath(fullPath, next);
      notifyChange(fullPath, res, old);
      return res;
    };
    fn.subscribe = (cb, opts={pollMs: DEFAULT_POLL_MS}) => addWatcher(fullPath, cb, opts);
    fn.off = (cb) => removeWatcher(fullPath, cb);
    fn.once = (cb, opts={pollMs: DEFAULT_POLL_MS}) => {
      let unsub;
      const wrapper = (v, old) => { cb(v, old); if (unsub) unsub(); };
      unsub = addWatcher(fullPath, wrapper, opts);
      return unsub;
    };
    fn.clear = () => { const old = readPath(fullPath); _store.delete(fullPath); notifyChange(fullPath, undefined, old); };
    // allow nested property access: alghook.variable.foo.bar
    return new Proxy(fn, {
      get(target, prop){
        if (prop in target) return target[prop];
        if (typeof prop === 'symbol') return target[prop];
        // nested: create accessor for fullPath + '.' + prop
        return makeVarAccessor(`${fullPath}.${String(prop)}`);
      },
      set(target, prop, value){
        if (prop in target) { target[prop] = value; return true; }
        // set nested
        const newFull = `${fullPath}.${String(prop)}`;
        const old = readPath(newFull);
        const res = writePath(newFull, value);
        notifyChange(newFull, res, old);
        return true;
      },
      apply(target, thisArg, args){
        return target.apply(thisArg, args);
      }
    });
  }

  function notifyChange(path, value, old){
    // notify specific path watchers
    const s = _watchers.get(path);
    if (s) Array.from(s).forEach(cb => { try{ cb(value, old, path); } catch(e){ console.error(e); }});
    // also notify namespace-level watchers (like 'variable')
    const ns = path.split('.')[0];
    const nsSet = _watchers.get(ns);
    if (nsSet) Array.from(nsSet).forEach(cb => { try{ cb({key: path.slice(ns.length+1), value, old}, path); } catch(e){ console.error(e); }});
  }

  // --- DOM helpers & search ---
  function searchDOMByText(query, opts={regex:false, limit:200, includeHidden:false}) {
    const res = [];
    const qIsRegex = opts.regex && (query instanceof RegExp);
    const qStr = String(query).toLowerCase();
    let count = 0;

    const walkAndSearch = (node) => {
      if (count >= (opts.limit || 200)) return;
      if (node.nodeType === Node.TEXT_NODE) {
        if (!opts.includeHidden) {
          const parent = node.parentElement;
          if (!parent) return;
          const style = window.getComputedStyle(parent);
          if (style && (style.visibility === 'hidden' || style.display === 'none')) return;
        }
        const text = node.textContent.trim();
        if (!text) return;
        const matched = qIsRegex ? query.test(text) : text.toLowerCase().includes(qStr);
        if (matched) {
          res.push({ type:'textNode', node, text, snippet: text.slice(0,200), path: domPath(node.parentElement) });
          count++;
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (!opts.includeHidden) {
          const style = window.getComputedStyle(node);
          if (style && (style.visibility === 'hidden' || style.display === 'none')) return;
        }
        node.childNodes.forEach(walkAndSearch);
      }
    };
    walkAndSearch(document.body);
    return res;
  }

  function domPath(el){
    if (!el || el === document.body) return 'body';
    const parts = [];
    while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
      let part = el.tagName.toLowerCase();
      if (el.id) part += `#${el.id}`;
      else if (el.className) part += `.${el.className.toString().trim().replace(/\s+/g,'.')}`;
      parts.unshift(part);
      el = el.parentElement;
    }
    return parts.join(' > ');
  }

  function searchDOMBySelector(sel, opts={limit:200}) {
    try {
      const els = Array.from(document.querySelectorAll(sel)).slice(0, opts.limit||200);
      return els.map(el => ({ type:'element', el, html: el.outerHTML.slice(0,1000), text: el.textContent.trim(), path: domPath(el) }));
    } catch(e) {
      return [{ error: 'invalid selector', message: e.message }];
    }
  }

  // --- window search ---
  function searchWindow(query, opts={byName:true, byValue:true, regex:false, limit:200}) {
    const results = [];
    const qIsRegex = opts.regex && (query instanceof RegExp);
    const qStr = String(query).toLowerCase();
    try {
      const keys = Object.getOwnPropertyNames(window);
      let count = 0;
      for (let k of keys) {
        if (count >= opts.limit) break;
        if (opts.byName) {
          const matchedName = qIsRegex ? query.test(k) : k.toLowerCase().includes(qStr);
          if (matchedName) {
            results.push({ type:'name', key:k, value: window[k] });
            count++;
            continue;
          }
        }
        if (opts.byValue) {
          let val;
          try { val = window[k]; } catch(e){ val = undefined; }
          if (val == null) continue;
          const vs = (typeof val === 'string') ? val : (safeJSON(val) || toStr(val));
          const matchedVal = qIsRegex ? query.test(vs) : vs.toLowerCase().includes(qStr);
          if (matchedVal) {
            results.push({ type:'value', key:k, snippet: vs.slice(0,400), raw: val });
            count++;
          }
        }
      }
    } catch(e) {
      console.warn('[alghook] searchWindow error', e);
    }
    return results;
  }

  // unified search
  function search(opts) {
    // opts: { query, scope: 'both'|'dom'|'window', regex, selector, includeHidden }
    const o = Object.assign({ scope:'both', regex:false, limit:200, includeHidden:false }, opts || {});
    if (!o.query && !o.selector) return { error: 'no query or selector provided' };
    const out = { query: o.query, results: [] };
    if (o.scope === 'both' || o.scope === 'window') {
      if (o.query) {
        out.results.push({ scope:'window', items: searchWindow(o.query, { regex: o.regex, limit: o.limit }) });
      }
    }
    if (o.scope === 'both' || o.scope === 'dom') {
      if (o.selector) {
        out.results.push({ scope:'dom_selector', items: searchDOMBySelector(o.selector, { limit: o.limit }) });
      }
      if (o.query) {
        const q = o.regex ? (o.query instanceof RegExp ? o.query : new RegExp(o.query, 'i')) : o.query;
        out.results.push({ scope:'dom_text', items: searchDOMByText(q, { regex: !!o.regex, limit: o.limit, includeHidden: !!o.includeHidden }) });
      }
    }
    return out;
  }

  // --- replace function for text nodes ---
  function replaceTextInNode(node, find, replaceWith) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent;
      if (text.includes(find)) {
        node.textContent = text.split(find).join(replaceWith);
        return 1;
      }
    }
    let count = 0;
    node.childNodes.forEach(child => {
      count += replaceTextInNode(child, find, replaceWith);
    });
    return count;
  }

  // unified replace
  function replace(opts) {
    const o = Object.assign({ scope: 'dom', find: '', replaceWith: '', regex: false, limit: Infinity }, opts || {});
    if (!o.find) {
      return { error: 'no find query provided' };
    }
    if (o.scope !== 'dom') {
      return { error: `scope "${o.scope}" not supported for replace` };
    }

    let searchResults;
    if (o.selector) {
      searchResults = searchDOMBySelector(o.selector);
    } else {
      searchResults = searchDOMByText(o.find, { regex: o.regex });
    }

    let replacedCount = 0;
    const replacedList = [];

    searchResults.forEach(result => {
      if (replacedCount >= o.limit) return;

      if (result.type === 'element') {
        const el = result.el;
        if (el && el.textContent) {
          const oldText = el.textContent;
          let newText;
          try {
            if (o.regex) {
              const regexFind = new RegExp(o.find, 'g' + (o.ignoreCase ? 'i' : ''));
              newText = oldText.replace(regexFind, o.replaceWith);
            } else {
              newText = oldText.split(o.find).join(o.replaceWith);
            }
            if (newText !== oldText) {
              el.textContent = newText;
              replacedCount++;
              replacedList.push({ type: 'element', element: el, path: domPath(el) });
            }
          } catch(e) {
            console.error('[alghook.replace] error replacing text in element', e);
          }
        }
      } else if (result.type === 'textNode') {
        const node = result.node;
        const oldText = node.textContent;
        let newText;
        try {
          if (o.regex) {
            const regexFind = new RegExp(o.find, 'g' + (o.ignoreCase ? 'i' : ''));
            newText = oldText.replace(regexFind, o.replaceWith);
          } else {
            newText = oldText.split(o.find).join(o.replaceWith);
          }
          if (newText !== oldText) {
            node.textContent = newText;
            replacedCount++;
            replacedList.push({ type: 'textNode', node, path: domPath(node.parentElement) });
          }
        } catch(e) {
          console.error('[alghook.replace] error replacing text in node', e);
        }
      }
    });

    return { count: replacedCount, changed: replacedList };
  }


  // --- DOM subscribe using MutationObserver ---
  const _domObservers = new Map(); // key: selector -> {observer, callbacks}
  function domSubscribe(selectorOrElement, cb) {
    let selector;
    let el;
    if (typeof selectorOrElement === 'string') {
      selector = selectorOrElement;
      el = document.querySelector(selector);
      if (!el) {
        console.warn('[alghook] domSubscribe: element not found for selector', selector);
        // still create observer on body to catch future elements
        el = document.body;
      }
    } else if (selectorOrElement instanceof Element) {
      el = selectorOrElement;
      selector = domPath(el);
    } else {
      el = document.body;
      selector = 'document.body';
    }

    if (!_domObservers.has(selector)) {
      const callbacks = new Set();
      const obs = new MutationObserver((mutations) => {
        callbacks.forEach(cbfn => {
          try { cbfn(mutations, el); } catch(e){ console.error(e); }
        });
      });
      obs.observe(el, { subtree:true, childList:true, characterData:true, attributes:true });
      _domObservers.set(selector, { observer: obs, callbacks });
    }
    _domObservers.get(selector).callbacks.add(cb);
    // return unsubscribe
    return () => {
      const rec = _domObservers.get(selector);
      if (!rec) return;
      rec.callbacks.delete(cb);
      if (rec.callbacks.size === 0) {
        rec.observer.disconnect();
        _domObservers.delete(selector);
      }
    };
  }

  // --- link window variable and DOM element textContent ---
  // alghook.link('variable.foo', 'h1.title')
  function link(pathOrName, selector, opts={syncFromDOM:false, syncToDOM:true}) {
    const fullPath = String(pathOrName).includes('.') ? pathOrName : `variable.${pathOrName}`;
    // when var changes -> update DOM
    const updateDom = (val) => {
      const el = document.querySelector(selector);
      if (!el) return;
      if (opts.syncToDOM) {
        try { el.textContent = toStr(val); } catch(e){ console.warn('[alghook.link] set DOM failed', e); }
      }
    };
    // when DOM changes -> update var (if enabled)
    const updateVarFromDom = () => {
      if (!opts.syncFromDOM) return;
      const el = document.querySelector(selector);
      if (!el) return;
      const txt = el.textContent;
      const old = readPath(fullPath);
      writePath(fullPath, txt);
      notifyChange(fullPath, txt, old);
    };
    const unsubVar = addWatcher(fullPath, (v)=> updateDom(v));
    const unsubDom = domSubscribe(selector, updateVarFromDom);
    // initial sync
    const initial = readPath(fullPath);
    if (initial !== undefined && opts.syncToDOM) updateDom(initial);
    if (initial === undefined && opts.syncFromDOM) updateVarFromDom();
    return () => { if (unsubVar) unsubVar(); if (unsubDom) unsubDom(); };
  }

  // --- persistence (simple) ---
  function persist(fullPath, optKey) {
    const key = optKey || `${PREFIX}:${fullPath}`;
    // save initial
    try {
      const cur = readPath(fullPath);
      localStorage.setItem(key, safeJSON(cur));
    } catch(e){}
    const unsub = addWatcher(fullPath, (v)=> {
      try { localStorage.setItem(key, safeJSON(v)); } catch(e){ console.warn('[alghook persist] save failed', e); }
    }, { pollMs: 300 });
    return {
      key,
      restore() {
        try {
          const raw = localStorage.getItem(key);
          if (raw == null) return null;
          const parsed = JSON.parse(raw);
          writePath(fullPath, parsed);
          notifyChange(fullPath, parsed, undefined);
          return parsed;
        } catch(e){ console.warn('[alghook persist] restore failed', e); return null; }
      },
      stop() { unsub(); }
    };
  }

  // --- inspect util ---
  function inspect(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch(e) {
      return toStr(obj);
    }
  }

  // --- top-level API ---
  const alghook = {
    variable: makeVariableProxy('variable'),
    // direct window access helper
    windowProxy: new Proxy({}, {
      get(_, prop) {
        return makeVarAccessor(`window.${String(prop)}`);
      }
    }),

    // DOM helpers
    text(selector, newValue) {
      const el = document.querySelector(selector);
      if (!el) { console.warn('[alghook.text] not found', selector); return null; }
      if (arguments.length === 1) return el.textContent;
      el.textContent = String(newValue);
      return newValue;
    },
    dom(selector) {
      return document.querySelector(selector);
    },
    domAll(selector) {
      return Array.from(document.querySelectorAll(selector));
    },
    domSubscribe,

    // search across window & dom
    search,

    // find and replace
    replace,

    // link variable <-> dom
    link,

    // persistence
    persist,

    // low level
    read: readPath,
    write: writePath,
    inspect,
    dump() { return { store: Array.from(_store.entries()).slice(0,200), watchers: Array.from(_watchers.keys()), domObservers: Array.from(_domObservers ? _domObservers.keys() : []) }; },

    // helper: show quick usage
    help() {
      console.log('%calghook — quick help', 'font-weight:bold');
      console.log('alghook.variable.foo()             // get');
      console.log('alghook.variable.foo("val")        // set');
      console.log('alghook.variable.foo.value         // get/set via property');
      console.log('alghook.variable.foo.toggle()      // toggle boolean');
      console.log('alghook.variable.foo.subscribe(cb)// subscribe to changes (polling)');
      console.log("alghook.text('h1')                 // get text");
      console.log("alghook.text('h1','new')           // set text");
      console.log("alghook.search({query:'x'})        // search window+DOM text");
      console.log("alghook.replace({find:'old', replaceWith:'new'}) // find and replace text");
      console.log("alghook.link('variable.title','h1') // sync var <-> DOM");
      console.log("alghook.persist('variable.foo')    // persist to localStorage");
      console.log("alghook.windowProxy.someGlobal()   // access explicit window.someGlobal");
      console.log("alghook.domAll('p.item')           // find all elements");
    }
  };

  // expose
  Object.defineProperty(global, 'alghook', {
    value: alghook,
    writable: false,
    configurable: true,
    enumerable: true
  });

  // auto quick message
  console.info('[alghook] ready — run alghook.help() for quick usage.');

})(window);
