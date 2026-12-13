"""Live koppeling met een draaiende Blender (GUI).

Start Blender met:
    blender ../art/Stadje_Kampvuur_v01.blend --python tools/blender_live.py

Luistert alleen op 127.0.0.1:9877. Opdrachten (JSON, één per verbinding):
    {"cmd": "exec", "code": "..."}       Python uitvoeren in Blender (bpy beschikbaar); geeft print-uitvoer terug
    {"cmd": "shot", "path": "/x.png"}    3D-venster vastleggen zoals de gebruiker het ziet
    {"cmd": "reload"}                    bestand opnieuw van schijf laden
    {"cmd": "view"}                      3D-venster naar camera + materiaalweergave
Alles draait op de hoofdthread van Blender (via een timer), dus veilig voor bpy.
De namespace van exec blijft bewaard tussen opdrachten.
"""
import bpy, socket, threading, queue, json, io, contextlib, traceback

HOST, PORT = '127.0.0.1', 9877
jobs = queue.Queue()
namespace = {'bpy': bpy}


def view3d():
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type == 'VIEW_3D':
                region = next(r for r in area.regions if r.type == 'WINDOW')
                return win, area, region
    return None, None, None


def setup_view():
    win, area, region = view3d()
    if not area:
        return 'geen 3D-venster'
    sc = win.scene
    if sc.camera is None:
        cams = [o for o in sc.objects if o.type == 'CAMERA']
        if cams:
            sc.camera = cams[0]
    sp = area.spaces.active
    sp.shading.type = 'MATERIAL'
    sp.overlay.show_relationship_lines = False
    sp.region_3d.view_perspective = 'CAMERA'
    with bpy.context.temp_override(window=win, area=area, region=region):
        bpy.ops.view3d.view_center_camera()
    area.tag_redraw()
    return 'camera %s' % (sc.camera.name if sc.camera else None)


def run(req):
    cmd = req.get('cmd')
    if cmd == 'exec':
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                exec(req['code'], namespace)
            return {'ok': True, 'out': out.getvalue()}
        except Exception:
            return {'ok': False, 'out': out.getvalue(), 'error': traceback.format_exc()}
    if cmd == 'shot':
        win, area, region = view3d()
        with bpy.context.temp_override(window=win, area=area, region=region):
            bpy.ops.screen.screenshot_area(filepath=req['path'])
        return {'ok': True, 'out': req['path']}
    if cmd == 'reload':
        bpy.ops.wm.revert_mainfile()
        return {'ok': True, 'out': 'herladen'}
    if cmd == 'view':
        return {'ok': True, 'out': setup_view()}
    return {'ok': False, 'error': 'onbekende opdracht %r' % cmd}


def pump():
    while not jobs.empty():
        req, done, box = jobs.get()
        try:
            box.update(run(req))
        except Exception:
            box.update({'ok': False, 'error': traceback.format_exc()})
        done.set()
    return 0.05


def serve():
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((HOST, PORT))
    srv.listen(4)
    while True:
        conn, _ = srv.accept()
        with conn:
            data = b''
            while True:
                chunk = conn.recv(65536)
                if not chunk:
                    break
                data += chunk
            box, done = {}, threading.Event()
            try:
                jobs.put((json.loads(data), done, box))
                if not done.wait(300):
                    box = {'ok': False, 'error': 'time-out'}
            except Exception:
                box = {'ok': False, 'error': traceback.format_exc()}
            conn.sendall(json.dumps(box).encode())


@bpy.app.handlers.persistent
def on_load(*_):
    bpy.app.timers.register(setup_view_timer, first_interval=0.5)


def setup_view_timer():
    try:
        setup_view()
    except Exception as e:
        print('blender_live:', e)
    return None


if not getattr(bpy, '_stadje_live', False):
    bpy._stadje_live = True
    threading.Thread(target=serve, daemon=True).start()
    bpy.app.timers.register(pump, persistent=True)
    bpy.app.handlers.load_post.append(on_load)
    bpy.app.timers.register(setup_view_timer, first_interval=1.5)
    print('blender_live: luistert op %s:%d' % (HOST, PORT))
