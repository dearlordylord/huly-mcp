import os,sys,subprocess,selectors,json,time,signal
start=time.monotonic();p=subprocess.Popen(['/opt/homebrew/bin/node','/tmp/hulymcp-perf-startup/dist/perf-initialization.cjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
sel=selectors.DefaultSelector();sel.register(0,selectors.EVENT_READ,'in');sel.register(p.stdout,selectors.EVENT_READ,'out');buffers={'in':b'','out':b''};pending={}
def stop(sig,frame):
 if p.poll() is None:p.send_signal(sig)
signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
try:
 while sel.get_map():
  for key,_ in sel.select(1):
   data=os.read(key.fd,65536);direction=key.data
   if not data:
    sel.unregister(key.fileobj)
    if direction=='in':p.stdin.close()
    continue
   buffers[direction]+=data
   while b'\n' in buffers[direction]:
    line,buffers[direction]=buffers[direction].split(b'\n',1)
    try:
     message=json.loads(line);identifier=message.get('id');method=message.get('method')
     if direction=='in' and method in ['initialize','server/discover','tools/list','resources/list','resources/templates/list','tools/call']:
      pending[identifier]=method;print('[PERF-wire] '+json.dumps({'pid':p.pid,'direction':'request','method':method,'ms':(time.monotonic()-start)*1000}),file=sys.stderr,flush=True)
     elif direction=='out' and identifier in pending:
      print('[PERF-wire] '+json.dumps({'pid':p.pid,'direction':'response','method':pending.pop(identifier),'ms':(time.monotonic()-start)*1000}),file=sys.stderr,flush=True)
    except (ValueError,TypeError):pass
   if direction=='in':p.stdin.write(data);p.stdin.flush()
   else:os.write(1,data)
  if p.poll() is not None:break
finally:
 if p.poll() is None:p.terminate()
 try:p.wait(timeout=5)
 except subprocess.TimeoutExpired:p.kill();p.wait()
