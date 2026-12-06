"""Real HTTPS server + fake Campaign API. Never calls production or changes real winners.
Run after Publish-IIS.ps1: python server/tests/session-flow.py
"""
import http.client, http.server, json, os, socket, ssl, subprocess, tempfile, threading, time
from pathlib import Path
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs

root = Path(__file__).resolve().parents[2]
checks = 0
def check(condition, name):
    global checks
    assert condition, name
    checks += 1
    print('PASS', name)
def port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0)); return s.getsockname()[1]

api_port, site_port = port(), port()
site = f'https://localhost:{site_port}'
monitor = 'https://localhost:7019'
request_id = 'e955c405-6213-4f69-931b-961ec859f20c'
round_id = '19d2610b-cf0d-4c48-b3e6-d01271d19b54'
website_token = 'test-website-secret-' + 'W'*40
api_token = 'test-api-session-' + 'S'*40
code = 'valid-launch-' + 'C'*40
used = False
completed = False
revoked = False
upstream_down = False
calls = []
multi = False
stage = 0
finish_fail = False
request2 = "538b6420-09c5-4765-a181-cc8807f94834"
round2 = "a9ac8195-eae1-4a14-88e8-c5e4d32d6019"

class Api(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_POST(self):
        global used, completed, revoked, stage, finish_fail
        if self.headers.get('Transfer-Encoding', '').lower() == 'chunked':
            raw = b''
            while True:
                size = int(self.rfile.readline().strip(), 16)
                if not size:
                    self.rfile.readline(); break
                raw += self.rfile.read(size); self.rfile.read(2)
        else: raw = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        data = json.loads(raw or '{}')
        action = self.path.rsplit('/',1)[-1]
        calls.append((action,data))
        assert self.headers['Authorization'] == 'Bearer ' + website_token
        assert self.headers['X-Draw-Audience'] == site
        status = 200
        session = dict(campaignId=71, taxiCompanyId=51, campaignName='Test campaign', administratorId='observer-1',
                       expiresAtUtc=(datetime.now(timezone.utc)+timedelta(minutes=15)).isoformat(), campaignCompleted=completed,
                       rounds=[dict(prizeId=1,prizeName='Test prize',requestId=request_id,position=1,
                                    state='completed' if completed else 'nominated',roundId=round_id)])
        if multi:
            session['campaignCompleted'] = stage >= 2
            session['rounds'][0]['state'] = 'completed' if stage >= 1 else 'nominated'
            session['rounds'].append(dict(prizeId=2,prizeName='Second prize',requestId=request2,position=2,
                state='completed' if stage >= 2 else 'pending',roundId=round2 if stage >= 2 else None))
        if action == 'exchange':
            if used or data.get('code') != code:
                status=403; result=dict(code='invalid_draw_ticket')
            else:
                used=True; result=dict(sessionToken=api_token,session=session)
        else:
            assert self.headers['X-Draw-Session'] == api_token
            if revoked:
                status=401; result=dict(code='invalid_draw_session')
            elif upstream_down:
                status=503; result=dict(code='database_unavailable')
            elif action == 'state': result=session
            elif action == 'shuffle':
                if multi and data.get('requestId') == request2:
                    result=dict(status='success',state='round_completed' if stage >= 2 else 'nominated',roundId=round2,
                        phoneNumbers=['+359888111111'],winnerPhoneNumber='+359888111111',prizeName='Second prize')
                elif data != dict(requestId=request_id):
                    status=403;result=dict(code='invalid_draw_request')
                else:
                    result=dict(status='success',state='round_completed' if completed or stage >= 1 else 'nominated',roundId=round_id,
                                phoneNumbers=['+359888111111','+359888222222'],winnerPhoneNumber='+359888222222',prizeName='Test prize')
            elif action == 'finish':
                if multi and finish_fail:
                    finish_fail=False;status=503;result=dict(code='database_unavailable')
                elif multi:
                    assert data['roundId'] in [round_id,round2]
                    stage=max(stage,2 if data['roundId']==round2 else 1)
                    result=dict(status='success',winnerPhoneNumber='+359888111111' if data['roundId']==round2 else '+359888222222',
                        prizeName='Second prize' if data['roundId']==round2 else 'Test prize',campaignCompleted=stage>=2)
                else:
                    assert data == dict(roundId=round_id)
                    completed=True
                    result=dict(status='success',winnerPhoneNumber='+359888222222',prizeName='Test prize',campaignCompleted=True)
            elif action == 'logout': revoked=True;result=dict(status='success')
            else: raise AssertionError(action)
        body=json.dumps(result).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(body)

api=http.server.ThreadingHTTPServer(('127.0.0.1',api_port),Api)
threading.Thread(target=api.serve_forever,daemon=True).start()
context=ssl._create_unverified_context()
cookies={}
def call(method,path,body=None,origin=None,csrf=None,cookie=True,form=False):
    headers={}
    if origin:headers['Origin']=origin
    if csrf:headers['X-CSRF-Token']=csrf
    if cookie and cookies:headers['Cookie']='; '.join(k+'='+v for k,v in cookies.items())
    if body is not None:
        headers['Content-Type']='application/x-www-form-urlencoded' if form else 'application/json'
        body=body if form else json.dumps(body)
    c=http.client.HTTPSConnection('localhost',site_port,context=context,timeout=10)
    c.request(method,path,body=body,headers=headers)
    r=c.getresponse();data=r.read().decode();hs=r.getheaders();status=r.status;c.close()
    if cookie:
        for k,v in hs:
            if k.lower()=='set-cookie':
                key,value=v.split(';',1)[0].split('=',1)
                if value:cookies[key]=value
                else:cookies.pop(key,None)
    return status,dict(hs),data,hs

with tempfile.TemporaryDirectory(prefix='6106-draw-test-') as tmp:
    pfx=Path(tmp)/'test.pfx'
    subprocess.run(['powershell','-NoProfile','-ExecutionPolicy','Bypass','-File',str(root/'server/tests/New-TestCertificate.ps1'),'-Path',str(pfx)],check=True)
    env=os.environ.copy()
    env.update(ASPNETCORE_ENVIRONMENT='Development', ASPNETCORE_URLS=site,
        DRAW_WEBSITE_TOKEN=website_token,Raffle__ApiBaseUrl=f'http://127.0.0.1:{api_port}/',Raffle__WebsiteOrigin=site,
        Raffle__AllowedMonitorOrigins__0=monitor,
        ASPNETCORE_Kestrel__Certificates__Default__Path=str(pfx),ASPNETCORE_Kestrel__Certificates__Default__Password='test-only')
    folder=root/'artifacts/iis'
    with open(Path(tmp)/'server.log','w+',encoding='utf-8') as log:
        proc=subprocess.Popen(['dotnet',str(folder/'Taxi6106.Web.dll')],cwd=folder,env=env,stdout=log,stderr=log)
        try:
            for _ in range(100):
                try:call('GET','/');break
                except (ConnectionError,OSError):
                    if proc.poll() is not None:log.seek(0);raise RuntimeError(log.read())
                    time.sleep(.1)
            check(call('GET','/')[0]==200,'home remains public')
            check(call('GET','/tombola')[0]==200,'client raffle remains public')
            check(call('GET','/assets/missing.js')[0]==404,'missing assets do not return HTML')
            for path in ['/tombola/draw','/TOMBOLA/DRAW/','/tombola/draw?token=forged&live=1']:
                s,h,b,_=call('GET',path)
                check(s==403 and 'Отворете' in b and '<html' not in b,'direct draw forbidden: '+path)
            check(not calls,'unauthenticated requests never reach API')
            check(call('POST','/tombola/draw','drawCode='+code,origin='https://evil.example',form=True)[0]==403,'foreign Monitor origin rejected')
            check(call('POST','/tombola/draw','drawCode=invalid',origin=monitor,form=True)[0]==400,'malformed ticket rejected')
            s,h,b,hs=call('POST','/tombola/draw','drawCode='+code,origin=monitor,form=True)
            check(s==303 and h.get('Location')=='/tombola/draw',f'valid ticket redirects to clean URL (HTTP {s})')
            cookie=next(v for k,v in hs if k.lower()=='set-cookie' and v.startswith('__Host-ntaxi-draw='))
            check(all(x in cookie.lower() for x in ['secure','httponly','samesite=lax','path=/','max-age=']),'session cookie has secure flags and bounded lifetime')
            check(api_token not in cookie and code not in cookie and website_token not in cookie,'cookie contains only opaque website session ID')
            check(call('GET','/tombola/draw')[0]==200,'authenticated draw HTML served')
            s,h,b,_=call('GET','/api/tombola/draw/state');state=json.loads(b);csrf=state['csrfToken']
            check(s==200 and state['session']['campaignId']==71 and state['session']['rounds'][0]['requestId']==request_id,'session state uses campaign/prize plan from API')
            check(api_token not in b and website_token not in b and code not in b and 'no-store' in h['Cache-Control'],'API credentials never exposed and state not cached')
            check(call('POST','/api/tombola/draw/shuffle',{'requestId':request_id},origin=site)[0]==403,'missing CSRF rejected')
            check(call('POST','/api/tombola/draw/shuffle',{'requestId':request_id},origin='https://evil.example',csrf=csrf)[0]==403,'foreign action origin rejected')
            check(call('POST','/api/tombola/draw/shuffle',{'requestId':'bad'},origin=site,csrf=csrf)[0]==400,'invalid request ID rejected')
            s,_,b,_=call('POST','/api/tombola/draw/shuffle',{'requestId':request_id,'campaignId':999},origin=site,csrf=csrf)
            check(s==200 and json.loads(b)['winnerPhoneNumber']=='+359888222222' and calls[-1][1]==dict(requestId=request_id),'shuffle forwards only the planned request ID')
            check(call('POST','/api/tombola/draw/finish',{'roundId':round_id},origin=site,csrf=csrf)[0]==200,'finish confirms same round')
            check(call('POST','/api/tombola/draw/finish',{'roundId':round_id},origin=site,csrf=csrf)[0]==200,'finish retry remains stable')
            check(json.loads(call('GET','/api/tombola/draw/state')[2])['session']['campaignCompleted'],'refresh restores completed campaign')
            check(call('POST','/tombola/draw','drawCode='+code,origin=monitor,form=True)[0]==403,'ticket cannot be reused')
            check(call('GET','/tombola/draw/nested')[0]==404,'unknown protected path never returns public SPA')
            check(call('GET','/api/tombola/draw/unknown')[0]==404,'unknown API path does not return public SPA')
            upstream_down=True
            check(call('GET','/api/tombola/draw/state')[0]==503,'upstream outage surfaced without demo fallback')
            upstream_down=False
            check(call('POST','/api/tombola/draw/logout',{},origin=site,csrf=csrf)[0]==200,'logout revokes upstream session')
            check(call('GET','/tombola/draw')[0]==403,'logout removes access')
            used=False; completed=False; revoked=False; multi=True; stage=0; finish_fail=True
            subprocess.run(['node',str(root/'server/tests/browser-flow.mjs'),site,monitor,code],cwd=root,check=True)
            print(f'{checks} checks passed, plus browser flow.')
        finally:
            proc.terminate();proc.wait(timeout=10)
            api.shutdown()
