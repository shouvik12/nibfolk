import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
const at=path=>new URL('../modules/siftling/'+path,import.meta.url)
const core=readFileSync(at('parts/core.js'),'utf8')
const {parseValue,runList,sortChoices,pageNumbers}=new Function(core+'\nreturn {parseValue,runList,sortChoices,pageNumbers}')()

// Numbers and dates as people write them
const number=text=>parseValue(text,'number')
assert.equal(number('$1,299.50'),1299.5)
assert.equal(number('₹1,05,000'),105000)
assert.equal(number('1.299,50 €'),1299.5)
assert.equal(number('18.4k'),18400)
assert.equal(number('-$20'),-20)
assert.equal(number('★★★★☆'),4)
assert(number('900 KB')<number('3 MB')&&number('3 MB')<number('1.5 GB'))
assert.equal(number('n/a'),null)
const date=(text,type='date')=>parseValue(text,type)
assert(date('5 months ago')<date('2 weeks ago')&&date('2 weeks ago')<date('yesterday')&&date('yesterday')<date('1 hour ago'))
assert(date('04/12/2026','dmy')<date('11/12/2026','dmy'))
assert(date('2026-03-12','dmy')>date('14/02/2026','dmy'),'ISO date in a day-first column is not read as 26 Mar 2012')
assert.equal(date('2026-03-12','dmy'),date('12/03/2026','dmy'))
assert.equal(date('3/4/26','dmy'),Date.UTC(2026,3,3),'short day-first dates still read day first')
assert(date('0 days ago')>date('5 hours ago'),'0 days ago is today, not yesterday')
assert(date('an hour ago')<date('5 minutes ago')&&date('a day ago')<date('an hour ago'),'a/an still count as one')
assert(date('Added 9 Sep 2026')<date('12 Nov 2026'))

// Search, filter, sort and pages together
const rows=[['Zed','Red','12'],['amy','Blue','9'],['Bob','Red','n/a'],['Éva','Blue','40']].map(([name,team,points])=>({name,team,points}))
const fields=[{key:'name',label:'Name',type:'text',search:true,sort:true},{key:'team',label:'Team',type:'text',search:true,filter:true},{key:'points',label:'Points',type:'number',sort:true}]
const view=(state,opts={})=>runList(rows,(row,f)=>row[f.key],{fields,...opts},{query:'',sort:'',picks:{},page:1,...state})
const names=(...a)=>view(...a).rows.map(r=>r.name).join()
assert.equal(names({}),'Zed,amy,Bob,Éva')
assert.equal(names({sort:'name:asc'}),'amy,Bob,Éva,Zed')
assert.equal(names({sort:'points:asc'}),'amy,Zed,Éva,Bob','missing values go last')
assert.equal(names({sort:'points:desc'}),'Éva,Zed,amy,Bob','missing values go last both ways')
assert.equal(names({query:'red z'}),'Zed')
assert.equal(names({picks:{team:'Blue'}}),'amy,Éva')
assert.deepEqual([view({page:9},{pageSize:3}).page,names({page:2},{pageSize:3})],[2,'Éva'])
assert.equal(names({page:2},{pageSize:2,more:true}),'Zed,amy,Bob,Éva')
assert.deepEqual(pageNumbers(5,9),[1,'…',4,5,6,'…',9])
assert.equal(sortChoices(fields)[2].label,'Points, low to high')

// Code goes in just before </body>, and comes out leaving every byte as it was
const site=await import('../modules/siftling/site.js')
const code='<script>\n(() => {})();\n</script>'
for(const page of [
  '<html>\n  <body>\n  <ul></ul>\n  </body>\n</html>\n','<html>\r\n<body>\r\n<p>\r\n\t</body>\r\n</html>','<body><p>one line</p></body></html>','\uFEFF<!doctype html><body>é</BODY >',
  '<ul><li>no body tag</ul>','<body>a<script>"</body>"</script></body><!-- </body> -->\n','<html><p>x</p>\n</html>','',
]){
  const added=site.addCode(page,code)
  assert(site.hasCode(added)&&site.removeCode(added)===page,JSON.stringify(page))
  assert.equal(site.addCode(added,code),added,'adding twice changes nothing')
  assert.equal(site.removeCode(site.addCode(added,code+'<!-- $& $1 -->')),page,'updating replaces the old code')
  if(page.includes('\r\n'))assert(!/[^\r]\n/.test(added),'keeps Windows line endings')
}
assert(site.addCode('<body>a<script>"</body>"</script></body>',code).endsWith('siftling:end -->\n</body>'))
assert.equal(site.decode(new Uint8Array([0x63,0x61,0x66,0xe9])),null,'never rewrites a file that is not UTF-8')
assert.deepEqual(site.targets('docs/a/index.html','../css/x.css?v=1#y'),['docs/css/x.css'])
assert(site.targets('docs/a.html','/repo/css/x.css').includes('docs/css/x.css'))
for(const away of ['https://a.example/x.css','//a.example/x.css','data:text/css,a','#top',''])assert.deepEqual(site.targets('a.html',away),[])
assert(site.isTemplate('---\ntitle: x\n---\n<p>')&&site.isTemplate('<li>{% for a in b %}')&&site.isTemplate('<p>{{ page.title }}</p>')&&site.isTemplate('<?php echo 1 ?>'))
assert(!site.isTemplate('<p>plain</p><script>const a={b:{}};x=`{{y}}`</script>'))
assert(site.isBuilt('_site/a/index.html',site.builder(['_config.yml']))&&!site.isBuilt('a/index.html',site.builder(['_config.yml'])))
assert(!site.isBuilt('public/list.html',site.builder(['vite.config.js'])),'a Vite app keeps its own pages in public')
assert(site.skipFolder('node_modules')&&site.skipFolder('.git')&&!site.skipFolder('docs'))

// Nothing here may call home. The one web address is a Tailwind tag written into the person's own page.
for(const file of ['ui.js','folder.js','site.js','codegen.mjs','stage.js',...readdirSync(at('parts')).map(f=>'parts/'+f)]){
  const urls=(readFileSync(at(file),'utf8').match(/https?:\/\/[^\s'"`)]+/g)||[]).filter(u=>!u.startsWith('http://www.w3.org/'))
  assert.deepEqual(urls.filter(u=>!(file==='codegen.mjs'&&u.includes('@tailwindcss/browser'))),[],file)
}
const manifest=JSON.parse(readFileSync(new URL('../manifest.json',import.meta.url),'utf8'))
assert.deepEqual(manifest.sandbox.pages,['modules/siftling/stage.html'])
console.log('SIFTLING node checks passed')
