import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
for key,value in server.SNAPSHOT.items():
 if isinstance(value,dict):server.CACHE[key]=dict(value,live=True,timestamp=server.time.time())
for q, phrase in [('Hello','glad you’re here'),('Thank you','You’re welcome'),('What is your tagline?','Empowering Vision Worldwide'),('I need a donation receipt','etib@eventhoughimblind.com'),('Can I submit music?','does not guarantee airplay'),('How do I submit my music?','does not guarantee airplay'),('Do you guarantee Community Connect providers?','does not guarantee third-party'),('Can you provide legal advice?','cannot provide legal'),('Can I donate tax deductible?','contact ETIB')]:
 r=server.reply(q);assert phrase.lower() in r['text'].lower() and r['action'] is None,(q,r);print(q,'=>',r['text'])
a=server.reply('What is Community Connect Directory?')
b=server.reply('Thank you',a['session'])
assert server.reply('Take me there',b['session'])['action']['url']==a['results'][0]['url']
print('PASS: warm welcome, courteous acknowledgement, verified contact escalation, no promises, context after thanks.')
