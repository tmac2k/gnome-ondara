import http.server,sys,os,email.parser,email.policy,re
os.chdir(os.path.dirname(os.path.abspath(__file__))); os.makedirs('out',exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        n=int(self.headers['Content-Length']); body=self.rfile.read(n)
        msg=email.parser.BytesParser(policy=email.policy.HTTP).parsebytes(b'Content-Type: '+self.headers['Content-Type'].encode()+b'\r\n\r\n'+body)
        saved=[]; ret='https://chatgpt.com/'
        for part in msg.iter_parts():
            fn=part.get_filename(); name=part.get_param('name',header='content-disposition')
            if fn:
                fn=re.sub(r'[^A-Za-z0-9._-]','_',os.path.basename(fn)); data=part.get_payload(decode=True)
                open(os.path.join('out',fn),'wb').write(data); saved.append(f'{fn} {len(data)}')
            elif name: saved.append(f'[{name}] '+part.get_content().strip()[:2000])
        open('out/_log.txt','a').write('\n'.join(saved)+'\n')
        self.send_response(200); self.send_header('Content-Type','text/html'); self.end_headers()
        self.wfile.write(('<!doctype html><title>saved</title><pre id=r>SAVED '+str(len(saved))+'\n'+'\n'.join(saved)+'</pre>').encode())
    def log_message(self,*a): pass
http.server.ThreadingHTTPServer(('127.0.0.1',8765),H).serve_forever()
