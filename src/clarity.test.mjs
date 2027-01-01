import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import worker from './worker.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const marker = '<!-- End Google tag -->';
const close = '</script>';

function files(dir = root) {
  return fs.readdirSync(dir, {withFileTypes:true}).flatMap(e => {
    if (e.name === '.git' || e.name === 'node_modules') return [];
    const full = path.join(dir,e.name);
    return e.isDirectory() ? files(full) : full.endsWith('.html') ? [full] : [];
  });
}

function environment(base = root) {
  return {ASSETS:{async fetch(request) {
    let p = new URL(request.url).pathname;
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(base,p);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('missing',{status:404});
    if (request.headers.get('If-None-Match') === '"original"') return new Response(null,{status:304});
    const headers = {'content-type':file.endsWith('.html')?'text/html; charset=utf-8':'text/plain',ETag:'"original"'};
    return new Response(request.method === 'HEAD' ? null : fs.readFileSync(file),{headers});
  }}};
}

function loads(html, host) {
  const start = '<script id="tz-clarity" type="text/javascript">';
  const js = html.split(start)[1].split(close)[0];
  const added = [];
  const document = {
    location:{hostname:host},
    createElement(){return {};},
    getElementsByTagName(){return [{parentNode:{insertBefore(el){added.push(el.src);}}}];}
  };
  vm.runInNewContext(js,{window:{},document});
  assert.equal(/unmask|consent/i.test(js),false);
  return added;
}

async function checkPages(base) {
  const env = environment(base);
  for (const file of files(base)) {
    const rel = path.relative(base,file).split(path.sep).join('/');
    const urlPath = '/' + (rel === 'index.html' ? '' : rel.endsWith('/index.html') ? rel.slice(0,-10) : rel);
    const response = await worker.fetch(new Request('https://www.trainingzoneutah.com'+urlPath),env);
    assert.equal(response.status,200,rel);
    const html = await response.text();
    assert.equal(html.split('id="tz-clarity"').length-1,1,rel);
    if (html.includes(marker)) {
      assert.equal(html.slice(html.indexOf(marker)+marker.length,html.indexOf('<!-- Microsoft Clarity -->')).trim(),'',rel);
    } else {
      assert.ok(html.indexOf('id="tz-clarity"') < html.indexOf('</head>'),rel);
    }
    assert.deepEqual(loads(html,'www.trainingzoneutah.com'),['https://www.clarity.ms/tag/1021y4f8547']);
    assert.deepEqual(loads(html,'trainingzoneutah.com'),['https://www.clarity.ms/tag/1021y4f8547']);
    for (const host of ['tz-academy-site.trainingzonetech.workers.dev','preview-tz.workers.dev','preview.pages.dev','localhost']) {
      assert.deepEqual(loads(html,host),[],host);
    }
  }
}

test('every HTML page receives Clarity next to Google Analytics',async()=>{
  assert.ok(files().length>0);
  await checkPages(root);
  if (process.env.TZ_ADDITIONAL_PAGES) await checkPages(process.env.TZ_ADDITIONAL_PAGES);
});

test('Academy variants, caching, redirects and assets are preserved',async()=>{
  const env=environment();
  const variant=await worker.fetch(new Request('https://www.trainingzoneutah.com/academy/?variant=b'),env);
  assert.equal(variant.headers.get('X-Academy-Variant'),'variant-b');
  assert.match(variant.headers.get('Set-Cookie'),/tz_academy_variant=variant-b/);
  assert.match(await variant.text(),/id="tz-clarity"/);

  const old=await worker.fetch(new Request('https://www.trainingzoneutah.com/',{headers:{'If-None-Match':'"original"'}}),env);
  assert.equal(old.status,200);
  assert.notEqual(old.headers.get('ETag'),'"original"');
  const cached=await worker.fetch(new Request('https://www.trainingzoneutah.com/',{headers:{'If-None-Match':old.headers.get('ETag')}}),env);
  assert.equal(cached.status,304);

  const asset=await worker.fetch(new Request('https://www.trainingzoneutah.com/robots.txt'),{ASSETS:{fetch:async()=>new Response('robots',{headers:{'content-type':'text/plain'}})}});
  assert.equal(await asset.text(),'robots');
  const redirect=await worker.fetch(new Request('https://www.trainingzoneutah.com/old/'),{ASSETS:{fetch:async()=>Response.redirect('https://www.trainingzoneutah.com/',301)}});
  assert.equal(redirect.status,301);
  const head=await worker.fetch(new Request('https://www.trainingzoneutah.com/',{method:'HEAD'}),env);
  assert.equal(await head.text(),'');
});
