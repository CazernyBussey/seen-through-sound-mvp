const vm=require('node:vm'), assert=require('node:assert/strict'), fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const nodes={},uploads=[],rows=[];
let fault='',released=0,tick,active;
function element(id){
 return nodes[id]??={value:'',checked:false,focus(){},classList:{add(){},remove(){},toggle(){}},
  setAttribute(){},removeAttribute(){},pause(){},reset(){},reportValidity(){return true},
  querySelectorAll(){return [element('speakerName')]},addEventListener(k,v){this[k]=v}};
}
class Recorder{
 constructor(){active=this;this.mimeType='audio/webm'}
 addEventListener(k,v){this[k+'Handler']=v}
 start(){if(fault==='mic')throw Error();this.state='recording'}
 stop(){this.state='inactive';if(fault!=='empty')this.dataavailableHandler({data:new Blob(['test'])});this.stopHandler()}
}
const db={
 storage:{from:()=>({
  async upload(path,blob,options){
   assert.equal(options.upsert,false);uploads.push(path);
   if(fault==='disconnect')throw Error();
   return fault==='existing'?{error:{error:'Duplicate'}}:{};
  },
  getPublicUrl:path=>({data:{publicUrl:path}})
 })},
 from:()=>({async insert(row){
  rows.push(row);
  if(fault==='timeout')throw Error();
  if(fault==='db')return {error:{code:'500'}};
  if(fault==='slug'||fault==='primary')return {error:{code:'23505',message:fault==='slug'?'submissions_share_slug_key':'submissions_pkey'}};
  return {};
 }})
};
const c={document:{getElementById:element},window:{supabase:{createClient:()=>db},MediaRecorder:Recorder},
 MediaRecorder:Recorder,Blob,URL,crypto:require('node:crypto'),clearInterval(){},setInterval(f){tick=f},
 navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){released++}}]})}}};
vm.runInNewContext(source,c);
const submit=()=>nodes.submissionForm.submit({preventDefault(){}}), record=async()=>{await c.startRecording();c.stopRecording()};
(async()=>{
 await record();assert.equal(released,1);fault='db';
 await Promise.all([submit(),submit()]);assert.equal(uploads.length,1);assert.equal(rows.length,1);
 assert.equal(nodes.submitButton.disabled,false);assert.match(nodes.statusText.textContent,/Keep this page open/);
 fault='';await submit();assert.equal(uploads.length,1);assert.deepEqual(rows[0],rows[1]);
 assert.equal(nodes.submitButton.disabled,true);assert.match(nodes.statusText.textContent,/received/);
 await record();fault='disconnect';await submit();fault='existing';await submit();
 assert.notEqual(uploads[0],uploads[1]);assert.equal(uploads[1],uploads[2]);assert.equal(rows.length,3);
 await record();fault='timeout';await submit();fault='slug';await submit();assert.equal(nodes.submitButton.disabled,false);
 fault='primary';await submit();assert.equal(nodes.submitButton.disabled,true);assert.equal(rows[3].id,rows[5].id);
 fault='';await record();fault='db';await submit();c.resetRecording();await record();fault='';await submit();
 assert.notEqual(uploads.at(-1),uploads.at(-2));assert.notEqual(rows.at(-1).id,rows.at(-2).id);
 const previous=released;fault='mic';await c.startRecording();assert.equal(released,previous+1);
 fault='empty';await record();assert.equal(nodes.submitButton.disabled,true);
 fault='';await c.startRecording();for(let i=0;i<90;i++)tick();
 assert.equal(active.state,'inactive');assert.equal(nodes.submitButton.disabled,false);
 await c.startRecording();active.errorHandler({});assert.equal(nodes.submitButton.disabled,false);
 assert.equal(nodes.recordButton.disabled,false);assert.equal(released,previous+4);
 console.log('PASS: retries, duplicate taps, interrupted writes, new takes, mic cleanup, empty audio and timer');
})().catch(e=>{console.error(e);process.exitCode=1});
