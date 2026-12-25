const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const nodes=new Map();let voice,backendCalls=0,voiceAborts=0;const windowEvents={},documentEvents={};
class Element{
 constructor(id){this.id=id;this.attrs={};this.events={};this.paused=true;this.currentTime=0;this.hidden=false;this.dataset={};this.textContent='';}
 set src(v){this.attrs.src=v;this.currentTime=0}get src(){return this.attrs.src||''}
 getAttribute(k){return this.attrs[k]||null}setAttribute(k,v){this.attrs[k]=v}removeAttribute(k){delete this.attrs[k]}
 addEventListener(k,f){(this.events[k]??=[]).push(f)}fire(k){for(const f of this.events[k]||[])f()}
 play(){this.lastPlayed=this.src;this.paused=false;this.fire('playing');return Promise.resolve()}pause(){this.paused=true;this.fire('pause')}load(){}focus(){doc.activeElement=this}replaceChildren(){}append(){}querySelector(){return null}
}
const get=id=>{if(!nodes.has(id))nodes.set(id,new Element(id));return nodes.get(id)};
const doc={getElementById:get,querySelectorAll:()=>[],createElement:()=>new Element('created'),addEventListener(k,f){documentEvents[k]=f},activeElement:null};
const experience={id:'experience-latest',category:'experience',title:'Newest Experience',media:'https://d3ctxlq1ktw2nl.cloudfront.net/full.mp3',preview_media:'https://p.scdn.co/preview.mp3',spotify_url:'https://open.spotify.com/show/2ejjSEAbngiJDrvqiN6vR6',preview:false};
const radio={id:'radio-latest',category:'radio_podcast',title:'Newest Radio Podcast',media:'https://d3ctxlq1ktw2nl.cloudfront.net/radio-full.m4a',url:'https://open.spotify.com/episode/abc',preview:false};
const seen=[1,2,3].map(i=>({id:'seen-'+i,category:'seen',title:'Message '+i,url:'https://cazernybussey.github.io/seen-through-sound-mvp/playlist.html',media:'https://wrczpnhesorptjzwdizd.supabase.co/storage/v1/object/public/audio/message-'+i+'.mp3',preview:false}));
const spoken=[];let canceled=0;const win={addEventListener(k,f){windowEvents[k]=f},parent:null,speechSynthesis:{speaking:false,pending:false,getVoices:()=>[{lang:'en-US',localService:true}],resume(){},speak(u){spoken.push(u.text);this.speaking=true;u.onstart?.()},cancel(){canceled++;this.speaking=false}}};win.parent=win;get('read-aloud').checked=true;
const ctx=vm.createContext({document:doc,window:win,SpeechSynthesisUtterance:class{constructor(text){this.text=text}},URL,location:{origin:'https://test.example',href:'https://test.example',assign(url){this.destination=url}},AbortController,setTimeout:()=>1,clearTimeout(){},createListeningTone(){return{arm(){},play(){},cancel(){}}},createManagedVoiceInput(o){voice=o;return{abort(){voiceAborts++},setBusy(){},isListening(){return false}}},fetch:async (url,options)=>({ok:true,json:async()=>url==='/api/audio'?{experience,radio_podcast:radio}:url==='/api/registry'?[{id:'radio',name:'ETIB Radio',url:'https://eventhoughimblind.com/even-though-im-blind-radio/',media:'https://stream.zeno.fm/qvlhys2h2odvv',category:'media'}]:(backendCalls++,JSON.parse(options.body).message.includes('Seen Through Sound')?{text:'',session:{},action:{type:'play',item:seen[0],queue:[seen[1],{...seen[1],id:'unsafe',media:'https://evil.example/no.mp3'},seen[2]]}}:{text:'Here is what I found.',results:[{title:'ETIB Experience'},{title:'ETIB Radio'}],session:{},action:null})})});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8'),ctx);
(async()=>{
 await new Promise(setImmediate);
 await ctx.send('What programs do you offer?',{typed:true});
 assert.equal(spoken.length,1);assert.match(spoken[0],/Here is what I found.*ETIB Experience.*ETIB Radio/);
 assert.equal(get('read-answer').hidden,false);
 get('silence').fire('click');assert.equal(win.speechSynthesis.speaking,false);assert.ok(canceled);
 get('read-aloud').checked=false;get('read-aloud').fire('change');
 await ctx.send('What programs do you offer?',{typed:true});assert.equal(spoken.length,1);
 get('read-answer').fire('click');assert.equal(spoken.length,2);
 await ctx.send('Play Even Though I’m Blind Experience');
 assert.equal(spoken.length,2);assert.equal(get('audio').lastPlayed,experience.media);
 assert.equal(win.speechSynthesis.speaking,false);
 console.log('PASS: automatic free speech, result titles, replay, stop, opt-out, and playback separation');
})().catch(e=>{console.error(e);process.exitCode=1});