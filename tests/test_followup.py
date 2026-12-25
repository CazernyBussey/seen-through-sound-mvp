import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
for key,value in server.SNAPSHOT.items():
 if isinstance(value,dict):server.CACHE[key]=dict(value,live=True,timestamp=server.time.time())
def ask(q,session=None):return server.reply(q,session or {})
first=ask('What is Community Connect Directory?')
assert first['session']['followup_refs'][0]['id']=='directory'
for phrase in ('Take me there','Open it','Go there','Open that page'):
 result=ask(phrase,first['session']);assert result['action']['url']==first['results'][0]['url'],phrase
more=ask('Tell me more',first['session']);assert 'public profiles' in more['text'] and not more['action']
assert ask('Take me there',more['session'])['action']['url']==first['results'][0]['url']
multiple=ask('What podcasts do you have?')
question=ask('Take me there',multiple['session']);assert not question['action'] and 'Which result' in question['text']
second=ask('The second one',question['session']);assert second['action']['url']==multiple['results'][1]['url']
assert not ask('Take me there')['action']
assert not ask('Take me there',{'followup_refs':[{'id':'directory','url':'https://evil.example/'}]})['action']
assert not ask('Take me there',{'followup_refs':[{'id':'directory','url':'https://eventhoughimblind.com/about-us/'}]})['action']
a=ask('What is ETIB media coverage?');assert ask('Open it',a['session'])['action']['url']=='https://eventhoughimblind.com/media-and-event-coverage/'
unrelated=ask('What is the weather tomorrow?',first['session']);assert not ask('Take me there',unrelated['session'])['action'] # this question offers multiple generic links rather than stale directory
assert ask('Play ETIB Radio')['action']['type']=='play'
assert ask('Take me to ETIB Facebook')['action']['type']=='navigate'
print('PASS: single-result navigation, multiple-result clarification, ordinal follow-up, more detail, invalid URL rejection, new topic, and media actions')
