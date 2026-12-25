import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
for key,value in server.SNAPSHOT.items():
 if isinstance(value,dict):server.CACHE[key]=dict(value,live=True,timestamp=server.time.time())
def check(q):
 r=server.reply(q);print(q,'=>',r['text'][:100]);return r
# Verified organizational questions must not route to a directory listing.
for q, phrase in [('What is this organization?', 'nonprofit organization'),('What is ETIB?', 'nonprofit organization'),('What is your mission?', 'uplift blind'),('Who founded ETIB?', 'Cazerny Bussey'),('Who does ETIB serve?', 'families'),('What programs do you offer?', 'Blind History Revealed'),('How can I contact you?', 'etib@eventhoughimblind.com'),('How can I help?', 'support ETIB'),('What is Seen Through Sound?', 'encouragement'),('What is Community Connect Directory?', 'businesses and services'),('What is ETIB Radio?', 'artists'),('What is ETIB media coverage?', 'paid media coverage')]:
 result=check(q);assert result['action'] is None and phrase.lower() in result['text'].lower(),q
 assert all(server.safe_url(x['url']) for x in result['results'] if 'url' in x)
print('PASS: verified organization, mission, founder, audience, programs, contact and participation answers without rerouting media commands.')

for q, action in [('Play ETIB Radio','play'),('Take me to ETIB Facebook','navigate'),('Take me to Cazerny Instagram','navigate'),('Play the latest Experience episode','play'),('Pause','pause'),('Resume','resume'),('Stop','stop')]:
 r=check(q);assert r['action']['type']==action,(q,r)
print('PASS: existing media and navigation actions')

for q, phrase in [('What kind of organization are you?', 'nonprofit organization'),('What do you do for blind people?', 'nonprofit organization'),('What programs do you have for children?', 'children'),('I just lost my sight. Can ETIB help me?', 'community resources'),('What podcasts do you have?', 'Blind History Revealed'),('What is the difference between Radio and the Experience?', 'music station'),('How do I record a message for Seen Through Sound?', 'recording page'),('How can I book an interview?', 'contact ETIB'),('How can my business sponsor ETIB?', 'sponsorships'),('Can I donate tax deductible?', 'contact ETIB'),('What does ETIB charge for event coverage?', 'pricing'),('How do you use my microphone?', 'online speech service'),('What is the weather tomorrow?', 'cannot verify')]:
 result=check(q);assert result['action'] is None and phrase.lower() in result['text'].lower(),q
 assert all(server.safe_url(x['url']) for x in result['results'] if 'url' in x)
print('PASS: natural visitor phrasing, booking, access, children, sponsorship, speech privacy, and unrelated requests.')
