import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../docs/' + path, import.meta.url), 'utf8');
const loader = read('mina-measure.js');
const base = 'https://djnaoyaman.github.io/form_tone/';
const consent = 'mina:consent:form_tone:v1';
const routes = {
  '': 'index', 'designs/': 'designs', 'logos/': 'logos', 'original.html': 'original',
  'designs/a.html': 'designs_a', 'designs/b.html': 'designs_b', 'designs/c.html': 'designs_c'
};

// Offline DOM double. A script tag is recorded in memory and never fetched.
function fixture({url=base, settings={}, flags={}, navigator={}, cookie='', unavailable=false, framed=false}={}) {
  const node = () => ({
    children: [], setAttribute(k,v) { this[k] = v; }, append(...xs) { this.children.push(...xs); },
    addEventListener(type,fn) { this[type] = fn; }, focus() {}
  });
  const store = new Map(Object.entries(settings));
  const localStorage = {
    getItem(k) { if (unavailable) throw Error('blocked'); return store.get(k) ?? null; },
    setItem(k,v) { if (unavailable) throw Error('blocked'); store.set(k,v); }
  };
  const panel = node(), scripts = [], listeners = {};
  const subscribe = (type,fn) => { listeners[type] = fn; };
  const window = {...flags, addEventListener:subscribe};
  window.self = window;
  window.top = framed ? {} : window;
  const document = {
    querySelector: s => s === '[data-mina-consent]' ? panel : null,
    head: {appendChild: script => scripts.push(script)}, createElement: node, cookie, addEventListener:subscribe
  };
  const context = vm.createContext({window,document,location:new URL(url),navigator,URLSearchParams,
    localStorage,sessionStorage:{getItem(){return null;}}});
  vm.runInContext(loader,context);
  vm.runInContext(loader,context); // accidental second include
  const sent = () => Array.from(window.dataLayer || []).filter(x => x[0] === 'event');
  const click = label => panel.children[1].children.find(e => e.textContent === label).click();
  function interact(id,selector='',isTrusted=true) {
    const button = {matches:s => s === selector, closest:s => s === 'section[id]' && {id}};
    listeners.click?.({isTrusted,target:{closest:s => s === 'main button' && button}});
  }
  return {scripts,window,sent,store,listeners,click,interact};
}

test('sitemap, canonical, consent panel and relative loader agree on all public pages', () => {
  const locs = Array.from(read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g), m => m[1]);
  assert.deepEqual(locs.sort(),Object.keys(routes).map(p => base + p).sort());
  assert.equal(new Set(Object.values(routes)).size, locs.length);
  for (const route of Object.keys(routes)) {
    const html = read(route && !route.endsWith('/') ? route : route + 'index.html');
    const prefix = route.includes('/') ? '../' : './';
    for (const part of ['<div data-mina-consent>', '<link rel="canonical" href="' + base + route + '">',
      'href="' + prefix + 'mina-measure.css"', 'src="' + prefix + 'mina-measure.js"']) {
      assert.equal(html.split(part).length,2,part);
    }
    assert.doesNotMatch(html, /googletagmanager\.com|google-analytics\.com|gtag\(/);
  }
});

test('previews, iframes, opt-outs, other hosts, unknown paths and automation stay silent', () => {
  for (const options of [
    {url:'http://127.0.0.1:8000/form_tone/'}, {url:base+'404.html'}, {framed:true},
    {url:base+'designs/a.html?preview=1'}, {url:base+'?mina_no_track=1'},
    {url:base+'#debug'}, {url:base+'?gtm_debug=1'}, {settings:{'mina:production':'1'}},
    {settings:{'mina:opt-out':'1'}}, {settings:{analytics_consent:'denied'}},
    {flags:{'ga-disable-G-H8FLV1B8H1':true}}, {cookie:'mina_internal=1'}, {flags:{gtag:true}},
    {navigator:{webdriver:true}}, {navigator:{globalPrivacyControl:true}}, {navigator:{doNotTrack:'1'}},
    {unavailable:true}
  ]) {
    const f = fixture({...options,settings:{[consent]:'granted',...options.settings}});
    f.interact('shape');
    assert.equal(f.scripts.length,0,JSON.stringify(options));
    assert.equal(f.sent().length,0);
  }
});

test('a single clean view per consenting page including index aliases, no raw inputs or repeats', () => {
  for (const [route,id] of Object.entries(routes)) {
    const variants = !route || route.endsWith('/') ? [route,route+'index.html'] : [route];
    for (const variant of variants) {
      const f = fixture({url:base+variant+'?token=secret#answer'});
      const args = id === 'logos' ? ['studies','.logo-open'] :
        id === 'designs' ? ['live','[data-enlarge],[data-preview]'] : ['shape',''];
      f.interact(...args);
      assert.equal(f.scripts.length,0);
      assert.equal(f.sent().length,0);
      f.click('許可する');
      f.listeners.pageshow();
      f.listeners.visibilitychange();
      f.listeners.storage();
      assert.equal(f.scripts.length,1);
      assert.equal(f.scripts[0].src,'https://www.googletagmanager.com/gtm.js?id=GTM-5C8NB8QH');
      assert.equal(f.window.dataLayer.find(x => x[0] === 'set')[1].send_page_view,false);
      f.interact(...args,false);
      f.interact('studies','.favorite-chip');
      f.interact('private');
      assert.equal(f.window.minaTrack('page_view'),false);
      assert.equal(f.window.minaTrack('art_interaction',{item_id:'shape',control_type:'range'}),false);
      assert.equal(f.sent().length,1);
      assert.equal(f.sent()[0][1],'page_view');
      for (let i=0; i<40; i++) f.interact(...args);
      assert.equal(f.sent().length,2);
      assert.equal(f.sent()[1][1],'art_interaction');
      assert.equal(f.sent()[1][2].item_id, id === 'logos' ? 'logo_preview' : id === 'designs' ? 'comparison' : 'shape');
      for (const [, ,v] of f.sent()) {
        assert.equal(v.site_id,'form_tone');
        assert.equal(v.site_category,'art_design');
        assert.equal(v.content_group,'exhibition');
        assert.equal(v.content_id,id);
        assert.equal(v.send_to,'G-H8FLV1B8H1');
        assert.equal(v.page_location,base+route);
        assert.equal(v.page_referrer,'');
        assert.doesNotMatch(JSON.stringify(v),/secret|answer|frequency|private|token|favorite/);
      }
      f.click('許可しない');
      f.interact('harmony');
      assert.equal(f.sent().length,2);
      assert.equal(f.window['ga-disable-G-H8FLV1B8H1'],true);
    }
  }
});

test('only fixed fields are copied and later opt-out or loader failure suppresses actions', () => {
  for (const error of [false,true]) {
    const f = fixture({settings:{[consent]:'granted'}});
    assert.equal(f.sent().length,1);
    f.window.minaTrack('art_interaction',{item_id:'top',control_type:'button',frequency:990,token:'secret'});
    assert.equal(f.sent().length,2);
    assert.doesNotMatch(JSON.stringify(f.sent()),/frequency|990|secret/);
    if (error) f.scripts[0].onerror();
    else { f.store.delete(consent); f.listeners.storage(); }
    f.interact('divide');
    assert.equal(f.sent().length,2);
  }
});
