'use strict';
const $=id=>document.getElementById(id);
const requestInput={value:'',focus:()=>primaryVoiceControl().focus()};
let radioItem=null,latestAudio={},latestAudioAt=0,resumeTime=0,audioQueue=[];
fetch('/api/audio').then(r=>r.json()).then(items=>{latestAudio=items;latestAudioAt=Date.now()}).catch(()=>{});
fetch('/api/registry').then(r=>r.json()).then(rows=>{const r=rows.find(x=>x.id==='radio');if(r)radioItem={...r,title:r.name,preview:false}}).catch(()=>{});
let session={},selected=null,voiceInput=null,controller=null,busy=false,embedded=false, spotifyController=null, spotifyActive=false, spotifyState="Ready";
const approvedHosts=new Set(['eventhoughimblind.com','eventhoughimblind.wordpress.com','cazernybussey.github.io','zeno.fm','stream.zeno.fm','open.spotify.com','p.scdn.co','podcasts.apple.com','anchor.fm','podcasters.spotify.com','creators.spotify.com','donorbox.org','form.jotform.com','www.facebook.com','www.instagram.com','youtube.com','www.youtube.com','www.tiktok.com','twitter.com','x.com','www.linkedin.com','www.threads.net','www.threads.com','cazernybussey.substack.com','flickr.com','calendly.com','eventhoughimblind.us22.list-manage.com','cfly-ai.zapier.app','eventhoughimblind.zapier.app','elevenlabs.io','www.imperfektlymade.com','eyeslikemine.org','etib-community-connect-1.onrender.com','eepurl.com','a.co','music.amazon.com','www.iheart.com','wrczpnhesorptjzwdizd.supabase.co']);
function safeURL(value,media=false){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&(approvedHosts.has(u.hostname)||(u.hostname==='www.eventbrite.com'&&/^\/e\/[a-z0-9-]+-tickets-[0-9]+\/?$/.test(u.pathname))||(media&&(u.hostname.endsWith('.cloudfront.net')||u.hostname.endsWith('.spotify.com')||u.hostname.endsWith('.scdn.co'))))?u.href:null}catch{return null}}
// Native short cue; avoid changing AudioSession or suspending Web Audio during capture.
function isCue(){return $('audio').getAttribute('src')==='/listening-cue.wav';}
function prepareListeningCue(){const audio=$('audio');if(selected&&!isCue())resumeTime=audio.currentTime||0;audio.pause();audio.src='/listening-cue.wav';audio.currentTime=0;void audio.play().catch(()=>{});}
function restoreSelectedAudio(){if(!selected?.media)return;const audio=$('audio');if(audio.getAttribute('src')!==selected.media){audio.src=selected.media;const at=resumeTime,target=selected;resumeTime=0;if(at>0)audio.addEventListener('loadedmetadata',()=>{if(selected===target&&audio.getAttribute('src')===target.media)audio.currentTime=Math.min(at,Number.isFinite(audio.duration)?audio.duration:at)},{once:true});}}
function status(text){$('status').textContent=text==='Ready.'?'':text}
let spokenUtterance=null, speechTimer=null, lastSpokenAnswer='';
let lastCloudAudio='',lastCloudText='',cloudUrl='',cloudToken=null;
const cloudAudio=new Audio('/api/voice-prime');cloudAudio.preload='auto';
let cloudPrimed=false,cloudPriming=false;
function primeCloudAudio(){
 if(cloudPrimed||cloudPriming||cloudToken)return;
 cloudPriming=true;cloudAudio.src='/api/voice-prime';
 cloudAudio.play().then(()=>{cloudPrimed=true}).catch(()=>{}).finally(()=>{cloudPriming=false});
}
function stopCloud(){
 if(!cloudToken&&!cloudUrl)return;
 cloudToken=null;cloudAudio.onended=null;cloudAudio.onerror=null;cloudAudio.onplaying=null;
 if(!cloudAudio.paused)cloudAudio.pause();
 if(cloudUrl){URL.revokeObjectURL(cloudUrl);cloudUrl='';cloudAudio.removeAttribute('src');}
}
function spokenFinished(){
 $('voice-status').textContent=handsFree?'Answer finished. Listening again shortly.':'';
 if(handsFree)nextHandsTurn();
}
function cloudRead(text,explicit){
 const token={};cloudToken=token;spokenUtterance=token;
 const fail=()=>{if(cloudToken!==token)return;clearTimeout(speechTimer);stopCloud();spokenUtterance=null;readNative(text,explicit);};
 try{
   const bytes=Uint8Array.from(atob(lastCloudAudio),c=>c.charCodeAt(0));
   cloudUrl=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
   cloudAudio.src=cloudUrl;
   cloudAudio.onended=()=>{if(cloudToken!==token)return;clearTimeout(speechTimer);stopCloud();spokenUtterance=null;spokenFinished();};
   cloudAudio.onerror=fail;
   cloudAudio.onplaying=()=>{if(cloudToken!==token)return;clearTimeout(speechTimer);$('voice-status').textContent='ETIB is speaking.';};
   $('voice-status').textContent='Starting ETIB voice…';
   speechTimer=setTimeout(fail,10000);cloudAudio.play().catch(fail);
 }catch(e){fail();}
}

let handsFree=false,handsTimer=null,handsLimit=null,handsStarting=false,handsReadPreference=false;
const handsButton=document.createElement('button');
handsButton.type='button';handsButton.id='hands-free';handsButton.className='primary';handsButton.textContent='Start talking';handsButton.setAttribute('aria-describedby','hands-help');
$('speak').parentElement.insertBefore(handsButton,$('speak'));
const handsHelp=document.createElement('p');handsHelp.id='hands-help';handsHelp.hidden=true;handsHelp.textContent='Speak after the tone. Say “end conversation” to stop.';
$('voice-status').before(handsHelp);
// Conversation-first layout, with the composer following the latest answer.
const chatHistory=document.createElement('section');chatHistory.id='chat-history';chatHistory.setAttribute('aria-label','Previous conversation');chatHistory.hidden=true;
const currentQuestion=document.createElement('p');currentQuestion.id='current-question';$('response-heading').before(currentQuestion);
const mainVoiceGroup=$('speak').parentElement;
mainVoiceGroup.before(chatHistory,$('response'),$('player'));
let lastTurn=null;
function primaryVoiceControl(){return handsButton.hidden?$('speak'):handsButton;}
// Turn only ETIB's verified public contact addresses into native email links.
function renderAnswerText(container,value){
 const text=String(value??'');
 const addresses=new Set(['etib@eventhoughimblind.com','eventhoughimblind@gmail.com']);
 const nodes=[];
 let end=0;
 for(const match of text.matchAll(/[\w.+%-]+@[\w-]+(?:\.[\w-]+)+/gi)){
  const address=match[0].toLowerCase();
  if(!addresses.has(address))continue;
  nodes.push(document.createTextNode(text.slice(end,match.index)));
  const a=document.createElement('a');
  a.href='mailto:'+address;
  a.textContent=match[0];
  nodes.push(a);
  end=match.index+match[0].length;
 }
 nodes.push(document.createTextNode(text.slice(end)));
 container.replaceChildren(...nodes);
}
function archiveTurn(){
 if(!lastTurn)return;
 const exchange=document.createElement('article');
 const q=document.createElement('p'),r=document.createElement('p');
 q.textContent='You: '+lastTurn.question;renderAnswerText(r,'ETIB: '+lastTurn.answer);
 exchange.append(q,r);chatHistory.append(exchange);chatHistory.hidden=false;
 while(chatHistory.children.length>6)chatHistory.firstElementChild.remove();
 lastTurn=null;
}

function endHandsFree(reason='',cancel=false){
 if(!handsFree)return;handsFree=false;clearTimeout(handsTimer);clearTimeout(handsLimit);handsTimer=handsLimit=null;
 handsButton.textContent='Start talking';$('read-aloud').checked=handsReadPreference;
 $('voice-status').setAttribute('aria-live','polite');
 voiceInput?.abort();
 if(cancel){controller?.abort();silence();}
 if(reason)$('voice-status').textContent=reason;
}
function beginHandsTurn(){
 if(!handsFree||busy)return;
 if(document.hidden||spotifyActive||(!$('audio').paused&&!isCue())){endHandsFree('Hands-free conversation ended. Start again when ready.');return;}
 handsStarting=true;try{$('speak').click()}finally{handsStarting=false}
}
function nextHandsTurn(){
 if(!handsFree)return;
 clearTimeout(handsTimer);handsTimer=setTimeout(()=>{if(!handsFree)return;if(busy){nextHandsTurn();return;}beginHandsTurn()},550);
}
function startHandsFree(){
 if(handsFree){endHandsFree('Hands-free conversation ended.',true);return;}
 if(busy||!Speech)return;
 primeCloudAudio();
 handsFree=true;handsReadPreference=$('read-aloud').checked;$('read-aloud').checked=true;
 handsButton.textContent='End conversation';
 // Avoid VoiceOver announcements becoming microphone input; the tone signals listening.
 $('voice-status').setAttribute('aria-live','off');
 handsLimit=setTimeout(()=>endHandsFree('Hands-free session ended after ten minutes. Start again when ready.',true),600000);
 beginHandsTurn();
}
handsButton.addEventListener('click',startHandsFree);
function handsFeedback(text){
 if(handsFree&&/^(No speech|Microphone (blocked|unavailable|did not|could not)|Speech service|Voice unavailable|Listening stopped)/i.test(text)){endHandsFree(/^No speech/i.test(text)?'No speech received. Select Start talking to try again.':text+' More microphone options are in Help and options.');return;}
 $('voice-status').textContent=/^Ready\.?$/i.test(text.trim())?'':text;
}
function manualHandsStop(){if(handsFree&&!handsStarting)endHandsFree('Hands-free conversation ended.',true);}
$('speak').addEventListener('click',manualHandsStop,true);
$('online-speak').addEventListener('click',manualHandsStop,true);
for(const id of ['silence','clear','greet','play','pause','stop','close','cancel-request','read-answer'])$(id).addEventListener('click',manualHandsStop,true);
// Permission sheets can temporarily hide iOS Safari. pagehide and bounded recognition handle cleanup; do not cancel the permission prompt.
window.addEventListener('pagehide',()=>endHandsFree('',true));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&handsFree){event.preventDefault();event.stopImmediatePropagation();endHandsFree('Hands-free conversation ended.',true);handsButton.focus();}},true);

function replySpeech(data){const text=String(data?.text||'');const titles=(data?.results||[]).map(x=>String(x?.title||'').trim()).filter(x=>x&&!text.toLowerCase().includes(x.toLowerCase())).slice(0,5);return [text,...(titles.length?['Results: '+titles.join('; ')+'.']:[])].join(' ');}
function silence(){stopCloud();if(isCue())$('audio').pause();if(!$('greeting-audio').paused)$('greeting-audio').pause();clearTimeout(speechTimer);spokenUtterance=null;if('speechSynthesis'in window&&(window.speechSynthesis.speaking||window.speechSynthesis.pending))window.speechSynthesis.cancel()}
function read(text,explicit=false){
 if(!explicit&&!$('read-aloud').checked)return;
 if(lastCloudAudio&&text===lastCloudText){silence();if(explicit){voiceInput?.abort();if(selected&&(!$('audio').paused||spotifyActive))pause();}else if(!$('audio').paused||spotifyActive)return;cloudRead(text,explicit);return;}
 readNative(text,explicit);
}
function readNative(text,explicit=false){
 if(!explicit&&!$('read-aloud').checked)return;
 if(!('speechSynthesis'in window)){ $('voice-status').textContent='Spoken output is unavailable in this browser. Your screen reader can read the greeting and answers.';if(handsFree)endHandsFree('Spoken output unavailable. Please use the text answer.');return; }
 if(!text){if(handsFree)endHandsFree('No spoken answer was available.');return;}
 silence();if(explicit){voiceInput?.abort();if(selected&&(!$('audio').paused||spotifyActive))pause();}else if(!$('audio').paused||spotifyActive)return;
 
 const utterance=new SpeechSynthesisUtterance(text.slice(0,3500));spokenUtterance=utterance;utterance.lang='en-US';
 const voices=window.speechSynthesis.getVoices();utterance.voice=voices.find(v=>v.lang==='en-US'&&v.localService)||voices.find(v=>v.lang.startsWith('en'))||null;
 utterance.onstart=()=>{clearTimeout(speechTimer);$('voice-status').textContent='Speaking. Stop spoken response is in Help and options.'};
 utterance.onend=()=>{if(spokenUtterance!==utterance)return;clearTimeout(speechTimer);spokenUtterance=null;if(handsFree){$('voice-status').textContent='Answer finished. Listening again shortly.';nextHandsTurn();}else $('voice-status').textContent=''};
 utterance.onerror=e=>{if(spokenUtterance!==utterance)return;clearTimeout(speechTimer);spokenUtterance=null;if(handsFree)endHandsFree('Spoken output interrupted. Restart hands-free conversation when ready.');else if(!['canceled','interrupted'].includes(e.error))$('voice-status').textContent='Your browser could not speak this message. Try Hear last response, or use your screen reader.'};
 $('voice-status').textContent='Starting spoken message…';window.speechSynthesis.resume();window.speechSynthesis.speak(utterance);
 speechTimer=setTimeout(()=>{if(spokenUtterance===utterance&&!window.speechSynthesis.speaking){if(handsFree)endHandsFree('Spoken output did not start. Select Hear last response or use your screen reader.',true);else $('voice-status').textContent='Spoken output did not start. Select Hear last response, check your device volume, or use your screen reader.'}},6000);
}
function link(url,label){const a=document.createElement('a');a.href=safeURL(url);a.target='_top';a.textContent=label;return a}
function directoryWebsite(item){if(item.category!=='directory'||!safeURL(item.url)||new URL(item.url).hostname!=='etib-community-connect-1.onrender.com')return null;try{const u=new URL(item.website_url);return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&u.hostname.includes('.')&&!/^[0-9.]+$/.test(u.hostname)&&!u.hostname.endsWith('.local')&&!u.hostname.endsWith('.internal')?u.href:null}catch{return null}}
function resultCard(item){const card=document.createElement('article');card.className='result';if(item.category==='directory')card.dataset.directory='true';const h=document.createElement('h3');h.textContent=item.show_name?item.show_name+' — '+item.title:item.title;card.append(h);if(item.date){const p=document.createElement('p');p.className='date';const date=new Date(item.date.length===10?item.date+'T12:00:00':item.date);p.textContent=Number.isNaN(date.getTime())?item.date:date.toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'America/New_York'});card.append(p)}if(item.description){const p=document.createElement('p');p.textContent=item.description.slice(0,700);card.append(p)}if(safeURL(item.url))card.append(link(item.url,item.preview?'Listen to the full episode on Spotify':item.link_label||'Open '+item.title));if(item.choice_request){const choose=document.createElement('button');choose.type='button';choose.textContent=item.choice_label;choose.addEventListener('click',()=>send(item.choice_request));card.append(document.createElement('br'),choose)}for(const platform of item.platforms||[]){if(safeURL(platform.url)){card.append(document.createElement('br'),link(platform.url,platform.label+' — '+(item.show_name||item.title)))}}const website=directoryWebsite(item);if(website){const a=document.createElement('a');a.href=website;a.textContent='Visit '+item.title+' website';card.append(document.createElement('br'),a)}if(item.media&&safeURL(item.media,true)){const button=document.createElement('button');button.type='button';button.textContent=(item.preview?'Play preview: ':'Play: ')+item.title;button.addEventListener('click',()=>load(item));card.append(document.createElement('br'),button)}return card}
async function play(){await voiceInput?.abort();if(spotifyActive){silence();$('media-status').textContent='Activate Play inside the Spotify player to start or resume this episode.';$('spotify-player').querySelector('iframe')?.focus();return}if(!selected){status('Choose audio first.');return}$('audio').hidden=false;silence();restoreSelectedAudio();const target=selected;try{await Promise.race([$('audio').play(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Playback timeout')),12000))])}catch(e){if(selected!==target||e.name==='AbortError')return;if(e.name!=='NotAllowedError'&&selected.preview_media&&!selected.preview){await load({...selected,media:selected.preview_media,preview:true});return}$('media-status').textContent='Playback needs your permission or the source is unavailable. Activate Play, or open the media’s official page.';$('play').focus()}}
function pause(){voiceInput?.abort();silence();if(spotifyActive){$('media-status').textContent='Use Pause inside the Spotify player.';$('spotify-player').querySelector('iframe')?.focus();return}if(selected){$('audio').pause();$('media-status').textContent='Paused: '+selected.title}else status('No audio is selected.')}
function stop(){voiceInput?.abort();audioQueue=[];silence();if(spotifyActive){spotifyController?.destroy();spotifyController=null;spotifyActive=false;spotifyState='Stopped';$('spotify-player').replaceChildren(Object.assign(document.createElement('div'),{id:'spotify-mount'}));$('spotify-player').hidden=true;$('audio').hidden=false;}$('audio').pause();if(selected){resumeTime=0;$('audio').removeAttribute('src');$('audio').load();$('audio').hidden=true;$('play').hidden=false;$('pause').hidden=false;$('media-status').textContent='Stopped: '+selected.title}}
async function load(item,queue=[]){await voiceInput?.abort();if(spotifyActive)stop();const url=safeURL(item.media,true);if(!url){status('This source cannot play here. Open its official page.');return}audioQueue=Array.isArray(queue)?queue.filter(x=>x&&x.category==='seen'&&safeURL(x.media,true)).slice(0,99):[];voiceInput?.abort();silence();$('audio').pause();selected=item;if(['experience','radio_podcast'].includes(item.category))session.podcast=item.category;resumeTime=0;setPodcastLink(item);session.playing_id=item.id;session.last_id=item.id;$('player').hidden=false;$('track').textContent=item.title+(item.preview?' — Spotify preview':'');setTrackDestination(item);$('audio').hidden=false;$('play').hidden=false;$('pause').hidden=false;$('audio').muted=false;$('audio').src=url;$('media-status').textContent='Loading: '+$('track').textContent;await play()}
function advanceQueue(){if(selected?.category!=='seen'||!audioQueue.length)return false;const next=audioQueue[0],remaining=audioQueue.slice(1);void load(next,remaining);return true}
function setTrackDestination(item){
 const trackLink=$('track-link');
 trackLink.target='_top';
 const spotify=safeURL(item.spotify_url);
 const official=safeURL(item.url);
 const podcast=['experience','radio_podcast'].includes(item.category);
 const episode=podcast&&(spotify&&new URL(spotify).pathname.startsWith('/episode/')?spotify:official);
 trackLink.href=episode||spotify||official;
 if(episode&&!item.preview&&!new URL(episode).pathname.startsWith('/show/'))trackLink.textContent='Open episode: '+item.title;
}
function setPodcastLink(item){$('track-link').textContent=item.preview?'Listen to the full episode on Spotify':item.category==='radio_podcast'?'Open Radio Podcast on Spotify':item.category==='experience'?'Open Experience on Spotify':'Official page';}
function navigate(url){url=safeURL(url);if(!url){status('This destination is not approved.');return}stop();if(embedded){window.parent.postMessage({type:'etib:navigate',url},parentOrigin);status('Opening the requested destination.')}else location.assign(url)}
async function send(message,{typed=false,fromHands=false}={}){if(busy)return;if(handsFree&&!fromHands)endHandsFree('Hands-free conversation ended.');const result=$('response');message=message.trim().replace(/\bpod\s+cast\b/gi,'podcast');if(!message)return;const command=message.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();if(handsFree&&/^(please )?(end (the )?conversation|stop listening|stop voice mode|end hands free conversation|exit voice mode|goodbye)( please)?$/.test(command)){endHandsFree('Hands-free conversation ended.');return;}if(handsFree&&/^(please )?(play|listen|pause|stop|resume|unpause|open|take me there)\b/.test(command))endHandsFree('Hands-free conversation ended.');if(/^(please )?(pause|stop|resume|unpause|play)( (it|audio|the radio|the podcast|the episode|the music))?( please)?$/.test(command)&&(!/^(please )?play\b/.test(command)||selected)){voiceInput?.abort();$('error').textContent='';$('response').hidden=true;$('answer').textContent='';$('results').replaceChildren();if(command.includes('pause')&&!command.includes('unpause'))pause();else if(command.includes('stop'))stop();else{if(selected&&!$('audio').getAttribute('src'))$('audio').src=selected.media;await play()}requestInput.value='';$('voice-status').textContent='';return}if(radioItem&&/\b(play|listen|start)\b/.test(command)&&/\bradio\b/.test(command)&&!/\b(podcast|pod|spotify)\b/.test(command)&&!command.replace(/\b(please|play|listen|to|the|a|start|latest|newest|even|though|i|am|m|im|blind|etib|e|t|b|radio|station|it)\b/g,'').trim()){voiceInput?.abort();$('error').textContent='';$('response').hidden=true;$('answer').textContent='';$('results').replaceChildren();await load(radioItem);requestInput.value='';$('voice-status').textContent='';return}const cached=latestAudio[/\bexperience\b/.test(command)?'experience':/\bradio\b/.test(command)&&/\bpodcast\b/.test(command)?'radio_podcast':''];if(cached&&Date.now()-latestAudioAt<300000&&/\b(play|listen)\b/.test(command)&&!command.replace(/\b(please|play|listen|to|the|latest|newest|even|though|i|m|im|blind|etib|radio|experience|podcast|episode)\b/g,'').trim()){voiceInput?.abort();$('error').textContent='';$('response').hidden=true;await load(cached);requestInput.value='';$('voice-status').textContent='';return}archiveTurn();currentQuestion.textContent='You: '+message;busy=true;voiceInput?.abort();voiceInput?.setBusy(true);controller=new AbortController();const timer=setTimeout(()=>controller?.abort(),45000);$('cancel-request').hidden=false;$('error').textContent='';$('response').hidden=true;$('answer').textContent='';$('results').replaceChildren();$('response').setAttribute('aria-busy','true');status('Opening…');silence();
try{const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,session,enhanced_ai:!!$('enhanced-ai')?.checked,voice_reply:!!$('read-aloud').checked}),signal:controller.signal});const data=await response.json();if(!response.ok)throw new Error(data.error||'This request could not be completed.');session=data.session||{};renderAnswerText($('answer'),data.text);if(data.text&&!data.action)lastTurn={question:message,answer:String(data.text)};$('results').replaceChildren(...(data.results||[]).map(resultCard));$('response').hidden=!!data.action&&['play','spotify','pause','resume','stop'].includes(data.action.type)&&data.action.item?.category!=='blind_history';$('read-answer').hidden=false;status('Ready.');const a=data.action;if(a&&handsFree)endHandsFree('Hands-free conversation ended for this action.');if(!a||a.type==='navigate'){stop();selected=null;$('player').hidden=true;}lastCloudAudio=typeof data.voice_audio==='string'?data.voice_audio:'';lastCloudText=lastCloudAudio?data.voice_text:'';lastSpokenAnswer=lastCloudAudio?lastCloudText:replySpeech(data);if(!a||!['play','spotify','resume','pause','stop','identify'].includes(a.type))read(lastSpokenAnswer);if(a?.type==='play')await load(a.item,a.queue);if(a?.type==='spotify'){if(a.item?.media)await load(a.item);else spotify(a.item);}if(a?.type==='pause')pause();if(a?.type==='resume'){if(selected?.provider==='spotify'&&!selected?.media&&!spotifyActive){spotify(selected)}else{if(selected&&!$('audio').getAttribute('src'))$('audio').src=selected.media;void play()}}if(a?.type==='stop')stop();if(a?.type==='identify'){$('answer').textContent=selected?spotifyActive?'Selected in Spotify: '+selected.title+'. Playback is controlled inside the Spotify player.':($('audio').getAttribute('src')?$('audio').ended?'Finished: ':$('audio').paused?'Paused: ':'Playing: ':'Stopped: ')+selected.title+(selected.preview?' — preview':''):'Nothing is playing.';lastSpokenAnswer=$('answer').textContent;read(lastSpokenAnswer)}if(a?.type==='navigate')navigate(a.url);
}catch(e){if(handsFree)endHandsFree('Hands-free conversation ended because the request failed.');$('error').textContent=e.name==='AbortError'?'Request canceled or timed out. Try again.':'Could not retrieve an answer. '+e.message;status('Ready to try again.');requestInput.focus()}finally{clearTimeout(timer);busy=false;voiceInput?.setBusy(false);controller=null;$('cancel-request').hidden=true;$('response').removeAttribute('aria-busy');requestInput.value='';if(!$('error').textContent&&!spokenUtterance)$('voice-status').textContent='';if(!handsFree&&document.activeElement!==$('play')){if(!result.hidden&&!$('error').textContent)$('response-heading').focus();else if(typed)$('fallback-request').focus();else primaryVoiceControl().focus();}}}
document.querySelectorAll('[data-question]').forEach(button=>button.addEventListener('click',()=>{voiceInput?.abort();prepareListeningCue();send(button.dataset.question)}));
$('cancel-request').addEventListener('click',()=>controller?.abort());$('play').addEventListener('click',()=>{if(selected?.provider==='spotify'&&!selected?.media&&!spotifyActive){spotify(selected);return}if(selected&&!$('audio').getAttribute('src'))$('audio').src=selected.media;play()});$('pause').addEventListener('click',pause);$('stop').addEventListener('click',stop);$('silence').addEventListener('click',()=>{silence();$('voice-status').textContent='Spoken message stopped.'});$('read-aloud').addEventListener('change',()=>{if(handsFree&&!$('read-aloud').checked){endHandsFree('Hands-free conversation ended.',true);$('read-aloud').checked=false;}if(!$('read-aloud').checked)silence();else if($('answer').textContent)read(lastSpokenAnswer||$('answer').textContent,true)});$('clear').addEventListener('click',()=>{controller?.abort();stop();session={};lastTurn=null;chatHistory.replaceChildren();chatHistory.hidden=true;currentQuestion.textContent='';selected=null;$('results').replaceChildren();$('answer').textContent='';$('response').hidden=true;$('read-answer').hidden=true;$('player').hidden=true;status('Conversation cleared.');requestInput.focus()});
$('audio').addEventListener('playing',()=>{if(isCue())return;$('media-status').textContent='Playing: '+$('track').textContent});$('audio').addEventListener('pause',()=>{if(isCue())return;if(selected&&!$('audio').ended&&$('audio').getAttribute('src'))$('media-status').textContent='Paused: '+$('track').textContent});$('audio').addEventListener('ended',()=>{if(isCue()||!selected||$('audio').getAttribute('src')!==safeURL(selected.media,true))return;if(advanceQueue())return;$('media-status').textContent=(selected.category==='seen'?'Playlist finished: ':'Finished: ')+$('track').textContent});$('audio').addEventListener('error',()=>{if(isCue())return;if(selected?.category==='seen'&&$('audio').getAttribute('src')===safeURL(selected.media,true)&&advanceQueue())return;if(selected?.preview_media&&!selected.preview){const item={...selected,media:selected.preview_media,preview:true};void load(item);return}if(selected&&$('audio').getAttribute('src')){$('media-status').textContent='Audio could not be loaded. Select Play to retry, or open Spotify.';$('play').focus()}});
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
const listeningTone=createListeningTone(window.AudioContext||window.webkitAudioContext);
const canHandsFree=!!Speech;
if(!canHandsFree){handsButton.hidden=true;handsHelp.textContent='Speak after the tone.';$('speak').setAttribute('aria-describedby','hands-help voice-status');}
// Keep one visible microphone control. If the browser cannot do hands-free, keep the single-turn control instead.
const options=$('player-options').querySelector('details');
if(options){const backup=document.createElement('div');backup.className='controls voice-controls';backup.setAttribute('role','group');backup.setAttribute('aria-label','Alternative microphone controls');if(canHandsFree)backup.append($('speak'));if(Speech)backup.append($('online-speak'));if(backup.children.length)options.querySelector('summary').after(backup);const readSetting=$('read-aloud').closest('label');const aiSetting=$('enhanced-ai').closest('label');if(readSetting&&aiSetting){options.append(aiSetting,readSetting,$('silence'));$('ai-privacy').textContent='Please don’t share private or sensitive information.';}}
const sharedVoice={feedback:handsFeedback,onRequest:message=>{requestInput.value=message;send(message,{fromHands:handsFree})},onListening:()=>listeningTone.play(),onRelease:()=>listeningTone.cancel(),onUnavailable:()=>{$('fallback-request').focus()}};
const beforeVoice=()=>{primeCloudAudio();listeningTone.arm();const audio=$('audio');const wasPlaying=!audio.paused||!$('greeting-audio').paused||!!window.speechSynthesis?.speaking||!!cloudToken;silence();if(!audio.paused){audio.pause();if(selected)$('media-status').textContent='Paused: '+selected.title}return wasPlaying&&window.webkitSpeechRecognition?400:0};
if(Speech){
 let device,online;
 $('online-speak').hidden=false;
 device=createVoiceInput({...sharedVoice,Speech,button:$('speak'),onBeforeListen:()=>{online?.abort();return beforeVoice()}});
 online=createManagedVoiceInput({...sharedVoice,Conversation:window.ETIBConversation,button:$('online-speak'),idleLabel:'Try online microphone',onBeforeListen:()=>{device?.abort();return beforeVoice()}});
 voiceInput={abort:()=>Promise.all([device.abort(),online.abort()]),setBusy:value=>{device.setBusy(value);online.setBusy(value)},isListening:()=>device.isListening()||online.isListening()};
}else{
 voiceInput=createManagedVoiceInput({...sharedVoice,Conversation:window.ETIBConversation,button:$('speak'),onBeforeListen:beforeVoice});
}
$('greet').addEventListener('click',()=>{voiceInput?.abort();silence();if(selected&&(!$('audio').paused||spotifyActive))pause();const audio=$('greeting-audio');audio.hidden=false;audio.currentTime=0;audio.play().catch(()=>{$('voice-status').textContent='Greeting playback could not start. Use Play in the greeting audio controls, or check your device volume.';audio.focus()})});
$('greeting-audio').addEventListener('playing',()=>{$('voice-status').textContent='Playing greeting. Use Stop spoken response to stop.'});
$('greeting-audio').addEventListener('ended',()=>{$('voice-status').textContent='Greeting finished. Select Speak now to tell ETIB what to open or play.'});
$('read-answer').addEventListener('click',()=>{primeCloudAudio();read(lastSpokenAnswer||$('answer').textContent,true)});
if('speechSynthesis'in window)window.speechSynthesis.getVoices();

const allowedParents=new Set([location.origin,'https://eventhoughimblind.com','https://eventhoughimblind.wordpress.com']);
window.addEventListener('message',e=>{if(!allowedParents.has(e.origin)||e.source!==window.parent)return;if(e.data?.type==='etib:initialize'){embedded=true;parentOrigin=e.origin;$('close').hidden=false;requestInput.focus()}if(e.data?.type==='etib:typed'&&embedded&&e.origin===parentOrigin&&typeof e.data.message==='string'&&e.data.message.length<=1000){
 void send(e.data.message,{typed:true});return;
}if(e.data?.type==='etib:stop'){endHandsFree('',true);controller?.abort();stop();silence();voiceInput?.abort();selected=null;delete session.playing_id;$('player').hidden=true;notifyWidget()}if(e.data?.type==='etib:minimize'){endHandsFree('',true);voiceInput?.abort()}if(e.data?.type==='etib:command'){if(e.data.command==='pause')pause();if(e.data.command==='resume')void play();if(e.data.command==='stop'){stop();notifyWidget();}}});
let parentOrigin=location.origin;
$('close').addEventListener('click',()=>{controller?.abort();stop();silence();window.parent.postMessage({type:'etib:close'},parentOrigin)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&embedded){e.preventDefault();$('close').click()}});
if(window.parent!==window)window.parent.postMessage({type:'etib:ready',typed:true},'*');
function releaseVoice(){voiceInput?.abort();if(isCue())$('audio').pause();}
window.addEventListener('pagehide',()=>{stop();silence();releaseVoice();$('audio').pause()});
// A microphone permission sheet can temporarily hide Safari. Pagehide and the
// bounded recognizer lifecycle handle cleanup without canceling that sheet.
window.addEventListener('pageshow',event=>{if(event.persisted)releaseVoice();if(!busy&&!voiceInput?.isListening())$('voice-status').textContent='';});

function spotify(item){
 voiceInput?.abort();
 const url=safeURL(item.url);if(!url||!/^https:\/\/open\.spotify\.com\/episode\/[A-Za-z0-9]+$/.test(url)){status('Use the official episode link to listen.');return}
 stop();selected={...item,provider:'spotify',preview:false};setPodcastLink(item);session.playing_id=item.id;session.last_id=item.id;spotifyActive=true;spotifyState='Selected in Spotify';$('play').hidden=true;$('pause').hidden=true;$('player').hidden=false;$('audio').hidden=true;$('track').textContent=item.title+' — Spotify player';$('track-link').href=url;$('spotify-player').hidden=false;$('media-status').textContent='Use Play inside the Spotify player. Spotify may provide only a preview here. The full episode link is above.';
 const frame=document.createElement('iframe');frame.src='https://open.spotify.com/embed/episode/'+new URL(url).pathname.split('/').pop();frame.title='Spotify player: '+item.title;frame.width='100%';frame.height='232';frame.setAttribute('allow','autoplay; encrypted-media');frame.addEventListener('load',()=>{if(spotifyActive)frame.focus()});$('spotify-player').replaceChildren(frame);
}

const textForm=$('fallback-form');
textForm.addEventListener('submit',event=>{
 event.preventDefault();
 const input=$('fallback-request');
 const message=input.value.trim();
 if(!message||busy)return;
 send(message,{typed:true});
 input.value='';
});

function notifyWidget(){if(!embedded)return;window.parent.postMessage({type:'etib:playback',text:selected?$('media-status').textContent||'Ready.':'Ready.',playing:!!selected&&!$('audio').paused&&!$('audio').ended,selected:!!selected},parentOrigin);}
['playing','pause','ended','error','emptied'].forEach(event=>$('audio').addEventListener(event,notifyWidget));
