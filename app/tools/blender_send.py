"""Stuur een opdracht naar de live Blender (zie tools/blender_live.py).

    python3 tools/blender_send.py exec "print(bpy.context.scene.name)"
    python3 tools/blender_send.py exec-file script.py
    python3 tools/blender_send.py shot /tmp/beeld.png
    python3 tools/blender_send.py reload | view
"""
import json, socket, sys

cmd = sys.argv[1]
req = {'cmd': cmd}
if cmd == 'exec':
    req['code'] = sys.argv[2]
elif cmd == 'exec-file':
    req = {'cmd': 'exec', 'code': open(sys.argv[2]).read()}
elif cmd == 'shot':
    req['path'] = sys.argv[2]

s = socket.create_connection(('127.0.0.1', 9877), timeout=310)
s.sendall(json.dumps(req).encode())
s.shutdown(socket.SHUT_WR)
data = b''
while True:
    chunk = s.recv(65536)
    if not chunk:
        break
    data += chunk
res = json.loads(data)
if res.get('out'):
    print(res['out'], end='' if res['out'].endswith('\n') else '\n')
if not res.get('ok'):
    print(res.get('error', 'mislukt'), file=sys.stderr)
    sys.exit(1)
