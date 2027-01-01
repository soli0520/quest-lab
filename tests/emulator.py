"""에뮬레이터 기능 검사. 먼저 `npx iwsdk dev up --ai-mode agent` 로 서버를 켠 뒤 실행한다.
사용: python3 tests/emulator.py [스크린샷 폴더]"""
import json, subprocess, sys, time, os
SHOTS = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(SHOTS, exist_ok=True)
fails = []

def cli(domain, action, data=None, extra=()):
    cmd = ['npx', 'iwsdk', domain, action, '--input-json', json.dumps(data or {}), *extra]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    try: out = json.loads(r.stdout)
    except ValueError: raise RuntimeError(f'{domain} {action}: {r.stdout[-400:]} {r.stderr[-400:]}')
    if not out.get('ok'): raise RuntimeError(f'{domain} {action}: {json.dumps(out)[:500]}')
    return out['data'].get('result')

def shot(name): cli('browser', 'screenshot', {}, ['--output-file', f'{SHOTS}/{name}.png'])
def state():
    r = subprocess.run(['npx', 'iwsdk', 'browser', 'run', 'tests/state.mjs'], capture_output=True, text=True, timeout=90)
    out = json.loads(r.stdout)
    if not out.get('ok'): raise RuntimeError(r.stdout[-600:])
    d = out['data']
    return d['result'] if 'toys' in d.get('result', {}) else d['result']['result']
def check(label, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + label, info, flush=True)
    if not ok: fails.append(label)
def squeeze(v): cli('xr', 'set-gamepad-state', {'device': 'controller-right', 'buttons': [{'index': 1, 'value': v}]})
def move(p, t, device='controller-right'): cli('xr', 'animate-to', {'device': device, 'position': dict(zip('xyz', p)), 'duration': t})

def target(name):
    for t in cli('xr', 'list-targets')['targets']:
        if t['name'] == name: return t['position']
    raise RuntimeError('target not found: ' + name)
def press(name, device='controller-right'):
    """광선으로 가리키고 트리거를 당긴다."""
    cli('xr', 'look-at', {'device': device, 'target': target(name)}); time.sleep(.3)
    cli('xr', 'select', {'device': device}); time.sleep(.7)
def stick(x, y): cli('xr', 'set-gamepad-state', {'device': 'controller-right', 'axes': [{'index': 0, 'value': x}, {'index': 1, 'value': y}]})
def rest():
    cli('xr', 'set-transform', {'device': 'controller-right', 'position': {'x': .25, 'y': 1.3, 'z': -.3}, 'orientation': {'pitch': 0, 'yaw': 0, 'roll': 0}})
def teleport(x, z):
    """XR 기준 바닥 위치를 향해 포물선을 조준하고 이동한다."""
    rest(); cli('xr', 'look-at', {'device': 'controller-right', 'target': {'x': x, 'y': 0, 'z': z}})
    stick(0, 1); time.sleep(.8); stick(0, 0); time.sleep(1)

def main():
    s = state()
    check('시작: VR 방 표시', s['room'] and not s['mr'])
    shot('01-start')

    # 1. 잡기, 던지기
    b = s['toys']['ball-mint']['at']
    move((b[0], b[1], b[2] - 4.5), .5); time.sleep(.6); squeeze(1); time.sleep(.3)
    s = state(); check('1a 컨트롤러로 잡기', s['toys']['ball-mint']['held'])
    move((.15, 1.2, -.3), .5); time.sleep(.6)
    s = state(); at = s['toys']['ball-mint']['at']; check('1b 잡은 물건이 손을 따라옴', at[1] > 1.05, at)
    shot('02-held'); squeeze(0); time.sleep(.6)
    for n, name in enumerate(['cube-red', 'ball-yellow', 'cube-violet'] * 2):
        b = state()['toys'][name]['at']
        if abs(b[0]) > .6 or b[1] < .8: continue
        move((b[0], b[1], b[2] - 4.5), .4); time.sleep(.5); squeeze(1); time.sleep(.3)
        move((0, 1.15, -.25), .4); time.sleep(.6)
        r = subprocess.run(['npx', 'iwsdk', 'browser', 'run', 'tests/throw.mjs'], capture_output=True, text=True)
        if r.returncode: raise RuntimeError(r.stdout[-400:])
        time.sleep(3.5); squeeze(0)
        s = state(); print('   던진 뒤', name, [round(v, 2) for v in s['toys'][name]['at']], flush=True)
        if s['hits']: break
    check('1c 던져서 통에 넣기', s['hits'] > 0 and 'grab' in s['done']); shot('03-thrown')

    # 2. 컨트롤러와 맨손
    rest()
    cli('xr', 'set-input-mode', {'mode': 'hand'}); time.sleep(1.2)
    s = state(); check('2a 맨손 전환 인식', s['input'] == 'Hands' and 'input' in s['done'], s['input'])
    seq = lambda steps: cli('xr', 'run-sequence', {'device': 'hand-right', 'steps': steps}, ['--timeout', '45000'])
    seq([{'target': 'ball-mint', 'approach': {'distance': .06}, 'pinch': {'value': 1, 'at': 'arrival'}},
         {'position': {'x': .2, 'y': 1.2, 'z': -.5}, 'depart': {'distance': .08}}])
    s = state(); check('2b 손가락으로 집어 들기', s['toys']['ball-mint']['held'] and s['toys']['ball-mint']['at'][1] > 1.05, s['toys']['ball-mint'])
    shot('04-hand'); seq([{'pinch': 0, 'duration': .15}])
    time.sleep(.5); check('2c 손을 펴면 놓기', not state()['toys']['ball-mint']['held'])
    cli('xr', 'set-input-mode', {'mode': 'controller'}); time.sleep(1)
    cli('xr', 'set-transform', {'device': 'headset', 'position': {'x': 0, 'y': 1.6, 'z': 0}, 'orientation': {'pitch': 0, 'yaw': 0, 'roll': 0}})
    check('2d 컨트롤러로 복귀', state()['input'] == 'Controllers')

    # 4. 공간 UI (이동 전에 검사)
    press('volume-inc'); s = state()
    check('4a 패널 음량 올리기', s['volume'] > .7 and 'ui' in s['done'], round(s['volume'], 2))
    rest(); press('reset'); time.sleep(1); s = state()
    check('4b 물건 되돌리기', all(abs(t['at'][2] - 3.75) < .05 and t['at'][1] > .85 for t in s['toys'].values()),
          {k: [round(v, 2) for v in t['at']] for k, t in s['toys'].items()})

    # 5. 공간 음향: 버튼으로 켜고 다가가기
    rest(); press('sound'); s = state(); check('5a 라디오 재생', s['radioOn'] and s['radioPlaying'])

    # 3. 회전과 이동
    rest(); stick(1, 0); time.sleep(.4); stick(0, 0); time.sleep(.6)
    s = state(); check('3a 스틱 회전', abs(s['yaw']) > .3, round(s['yaw'], 2)); shot('05-turned')
    stick(-1, 0); time.sleep(.4); stick(0, 0); time.sleep(.6)
    s = state(); check('3b 반대로 회전', abs(s['yaw']) < .05, round(s['yaw'], 2))
    for name, goal in (('3c 초록 원으로 순간이동', (-1.5, .6)), ('5b 라디오 앞으로 이동', (1.3, .7))):
        for _ in range(4):
            p = state()['player']; dx, dz = goal[0] - p[0], goal[1] - p[2]
            if (dx * dx + dz * dz) ** .5 < .45: break
            teleport(dx, dz)
        p = state()['player']; d = ((goal[0] - p[0]) ** 2 + (goal[1] - p[2]) ** 2) ** .5
        check(name, d < .45, [round(v, 2) for v in p])
    s = state(); check('3d 이동 항목 완료', 'move' in s['done']); check('5c 음향 항목 완료', 'audio' in s['done'])
    shot('06-radio')

    # 6. 패스스루: 물리 버튼은 출발점에 있으므로 패널 버튼으로 켠다
    rest(); press('mr'); s = state()
    check('6a 현실 보기 켜기', s['mr'] and not s['room']); check('6b 출발 위치로 복귀', abs(s['player'][2] - 4.5) < .1 and abs(s['player'][0]) < .1, s['player'])
    cli('xr', 'look-at', {'device': 'headset', 'target': {'x': 0, 'y': 1.1, 'z': -1.5}}); shot('07-mr')
    z = s['player']; stick(0, 1); time.sleep(.8); stick(0, 0); time.sleep(.8)
    p = state()['player']; check('6c 현실 보기 중 이동 잠금', abs(p[0] - z[0]) + abs(p[2] - z[2]) < .1, p)
    rest(); press('mr-button'); s = state()
    check('6d 파란 버튼으로 VR 복귀', not s['mr'] and s['room'] and 'mr' in s['done'])
    teleport(0, -3.2); p = state()['player']; check('6e 복귀 후 이동 가능', p[2] < 3.5, [round(v, 2) for v in p])

    s = state(); check('체크리스트 6개 완료', len(s['done']) == 6, s['done']); shot('08-end')
    logs = cli('browser', 'logs', {'count': 200})
    bad = [l['message'][:160] for l in logs if l['level'] == 'error' and 'ERR_TUNNEL' not in l['message']]
    check('콘솔 오류 없음', not bad, bad)
    print(f'\n실패 {len(fails)}건', fails); sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
