# THREE=<three's folder> INHUB=<the social-media-production-schedule repo> python3 shoot.py 0.3 <name[:part][:turn]>...
# Takes a picture of each piece of kit.js into out/, and writes down where its foot stands (out/at.json).
import sys,base64,http.server,threading,json,os
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.abspath(__file__)); IH=os.environ['INHUB']; THREE=os.environ['THREE']; WALL={'window','frame','ledge','clock','vines','lights'}; CUPS={'ontime','first','help','early','reel','idea'}
class S(http.server.SimpleHTTPRequestHandler):
    def translate_path(self,p): p=p.split('?')[0]; return IH+p[3:] if p.startswith('/ih/') else ROOT+p[5:] if p.startswith('/home/') else ROOT+p
    def log_message(self,*a): pass
h=http.server.ThreadingHTTPServer(('127.0.0.1',0),S); threading.Thread(target=h.serve_forever,daemon=True).start(); port=h.server_address[1]; tilt=float(sys.argv[1]); os.makedirs(ROOT+'/out',exist_ok=True); J=ROOT+'/out/at.json'; at=json.load(open(J)) if os.path.exists(J) else {}
with sync_playwright() as pw:
    br=pw.chromium.launch(args=['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']); pg=br.new_page(viewport={'width':1200,'height':900}); errs=[]; pg.on('console',lambda m: errs.append(m.text[:300]) if m.type=='error' else None); pg.on('pageerror',lambda e: errs.append(str(e)[:400]))
    def three(r): r.fulfill(path=THREE+'/build/'+r.request.url.split('/')[-1].replace('three.module.min.js','three.module.js'),content_type='text/javascript',headers={'access-control-allow-origin':'*'})
    pg.route('https://cdn.jsdelivr.net/**',three); pg.goto(f'http://127.0.0.1:{port}/home/rig.html'); print(pg.evaluate('begin()'),errs[:3])
    for a in sys.argv[2:]:
        q=a.split(':'); k,part,turn=q[0],(q[1] if len(q)>1 else ''),float(q[2]) if len(q)>2 else 0
        try:
            whole=at.get(k) if part=='front' else None; wall=k in WALL; r=pg.evaluate('([k,p,t,g,u,f])=>shot(k,p||undefined,t,g,u,f)',[k,part,.1 if wall else tilt if k not in CUPS else .16,(not wall and k!='toy' and k not in CUPS and part!='front'),turn,whole])
            n=k+('-front' if part=='front' else ''); open(f'{ROOT}/out/{n}.png','wb').write(base64.b64decode(r['png'].split(',')[1])); at[n]=r['at']; print(n,[round(x,2) for x in r['at']],errs[-1:] if errs else '')
        except Exception as e: print('FAILED',a,str(e)[:300],errs[-2:])
    json.dump(at,open(J,'w')); br.close()
