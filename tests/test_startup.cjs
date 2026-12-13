const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
class Element{
 constructor(tag){this.tag=tag;this.attrs={};this.events={};this.children=[];this.hidden=false;this.dataset={};this.classList={toggle:(k,v)=>{this.classes??={};this.classes[k]=v}};this.contentWindow={postMessage:(data,origin)=>messages.push({data,origin})};}
 setAttribute(k,v){this.attrs[k]=v}addEventListener(k,f){this.events[k]=f}append(...xs){this.children.push(...xs)}focus(){document.activeElement=this}querySelector(s){return this.lookup?.[s]||null}fire(k,e={}){return this.events[k]?.(e)}
}
const messages=[],a=new Element('button'),b=new Element('button'),dock=new Element('div'),feedback=new Element('p'),pause=new Element('button'),stop=new Element('button');dock.lookup={'[data-etib-feedback]':feedback,'[data-etib-pause]':pause,'[data-etib-stop]':stop};pause.hidden=stop.hidden=true;
const body=new Element('body'),elements=[];const document={currentScript:{src:'https://talk-to-etib.onrender.com/launcher.js',dataset:{}},body,activeElement:a,querySelectorAll:()=>[a,b],querySelector:s=>s==='[data-etib-bottom]'?dock:null,createElement:tag=>{const e=new Element(tag);elements.push(e);return e}};
document.visibilityState='visible';document.readyState='complete';document.addEventListener=()=>{};
const events={},window={addEventListener(k,f){events[k]=f},requestIdleCallback(fn){events.idle=fn}};
const navigator={connection:{saveData:true}};
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../wordpress/talk-to-etib-widget/widget.js'),'utf8'),{document,window,URL,location:{pathname:'/'},navigator,setTimeout,clearTimeout});
(async()=>{
 const el=t=>elements.find(e=>e.tag===t),frame=el('iframe'),form=el('form'),input=el('input'),submit=form.children[2];
 events.idle();assert.equal(frame.src,undefined);
 navigator.connection.saveData=false;events.idle();
 assert.equal(frame.src,'https://talk-to-etib.onrender.com/');
 assert.equal(body.children[0].hidden,true);assert.equal(messages.length,0);
 const e={preventDefault(){}};
 a.fire('click',e);input.focus();input.value='Play ETIB Radio';
 form.fire('submit',e);assert.equal(messages.length,0);assert.equal(submit.disabled,true);
 await events.message({origin:'https://talk-to-etib.onrender.com',source:frame.contentWindow,data:{type:'etib:ready',typed:true}});
 assert.equal(document.activeElement,input);assert.equal(messages.length,0);assert.equal(submit.disabled,false);
 form.fire('submit',e);form.fire('submit',e);
 assert.equal(messages.length,2);assert.equal(messages[0].data.type,'etib:initialize');
 assert.equal(messages[1].data.type,'etib:typed');assert.equal(messages[1].data.message,'Play ETIB Radio');
 assert.equal(input.value,'');assert.equal(frame.hidden,false);
 console.log('PASS: idle preload, data saver, draft preservation, explicit submit once');
})().catch(e=>{console.error(e);process.exitCode=1});
