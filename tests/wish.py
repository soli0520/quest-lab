"""소원 게임 검사(대본 모드). 서버를 켜고(`npx iwsdk dev up --ai-mode agent --allow-browser-automation`)
VR에 들어간 뒤(`npx iwsdk xr enter`) 실행한다. 사용: python3 tests/wish.py [스크린샷 폴더]"""
import sys, time, json, subprocess, pathlib
from emulator import cli, shot, check, press, move, squeeze, fails

HERE = pathlib.Path(__file__).parent
def run(script):
    r = subprocess.run(['npx', 'iwsdk', 'browser', 'run', str(script)], capture_output=True, text=True, timeout=90)
    d = json.loads(r.stdout)
    if not d.get('ok'): raise RuntimeError(r.stdout[-600:])
    return d['data']['result']
def state(): return run('tests/wish-state.mjs')
def do(*cmd):
    f = HERE / '.wish-cmd.mjs'
    f.write_text((HERE / 'wish-do.mjs').read_text().replace('__CMD__', json.dumps(cmd, ensure_ascii=False)))
    try: return run('tests/.wish-cmd.mjs')
    finally: f.unlink()
def until(test, limit=45):
    end = time.time() + limit
    while time.time() < end:
        s = state()
        if test(s): return s
        time.sleep(.4)
    raise RuntimeError('시간 초과: ' + json.dumps(s, ensure_ascii=False)[:700])
def wish(text):
    do('propose', 'wish', text); time.sleep(.5)
    return until(lambda s: s['phase'] not in ('busy', 'confirm'))
def look(x, y, z): cli('xr', 'look-at', {'device': 'headset', 'target': {'x': x, 'y': y, 'z': z}})
def rel(s, p): return [p[i] - s['player'][i] for i in range(3)]
def grab(s, name, t=1.0, dy=0):
    p = rel(s, s['things'][name]['at']); p[1] += dy
    move(p, t); time.sleep(t + .2); squeeze(1); time.sleep(.4)
def park():
    squeeze(0); cli('xr', 'set-transform', {'device': 'controller-right', 'position': {'x': .25, 'y': 1.3, 'z': -.25}, 'orientation': {'pitch': 0, 'yaw': 0, 'roll': 0}})

def cake():
    do('startStage', 'cake'); park(); time.sleep(1); look(.5, 1.6, -1.6); shot('cake-start')
    s = state(); check('케이크가 선반 위에 가만히 있음', abs(s['things']['cake']['at'][1] - 2.67) < .03, s['things']['cake']['at'])
    do('propose', 'wish', '저 케 이크를 줘'); time.sleep(.8); s = state()
    check('금지어는 소원을 쓰지 않음', s['wishesLeft'] == 3 and s['phase'] == 'ready')
    look(0, 1.2, -1.4); press('card-1'); s = state(); check('카드 → 확인 단계', s['phase'] == 'confirm', s['pending']); shot('cake-confirm')
    press('wish'); time.sleep(1.5); shot('cake-thinking'); s = until(lambda s: s['phase'] == 'ready')
    m = s['things'].get('made-1', {}); check('3cm 사다리', m and max(m['size']) < .05 and m['motion'] == 'static' and s['wishesLeft'] == 2, m); shot('cake-ladder')
    s = wish('튼튼한 발판을 만들어줘'); s = until(lambda s: s['climbable'], 10)
    check('발판에 올라설 수 있음', s['climbable'] == 'made-2'); look(1.0, 1.4, -1.3); shot('cake-step')
    press('climb'); s = until(lambda s: s['climbing'], 10); check('올라서면 시점이 90cm 높아짐', abs(s['player'][1] - .9) < .03, s['player'])
    look(0, 1.75, -.58); shot('cake-climbed'); s = state(); grab(s, 'cake'); s = state()
    check('케이크를 손으로 잡음', s['things']['cake']['held'])
    h = rel(s, s['head']); move([h[0], h[1] - .1, h[2] - .12], .8); time.sleep(1.2); s = state()
    check('입에 대면 성공', s['phase'] == 'won', s['phase']); shot('cake-won'); park()

def stick():
    do('startStage', 'cake'); park(); time.sleep(.5); s = wish('끈적끈적한 긴 막대기를 줘'); time.sleep(1.5); s = state()
    t = s['things']['made-1']; check('끈적한 막대', 'sticky' in t['traits'] and max(t['size']) > 1.2, t)
    grab(s, 'made-1'); s = state(); check('막대를 잡음', s['things']['made-1']['held'], s['things']['made-1'])
    shot('stick-held')
    # 막대 끝이 케이크에 닿도록 손을 옮긴다
    for _ in range(10):
        s = state()
        if s['things']['cake']['stuck']: break
        t, c = s['things']['made-1'], s['things']['cake']['at']
        ctl = cli('xr', 'get-transform', {'device': 'controller-right'})['position']
        tip = tip_of(); d = [c[i] - tip[i] for i in range(3)]; n = max(1, (sum(v * v for v in d) ** .5) / .5)
        move([ctl['x'] + d[0] / n, ctl['y'] + d[1] / n, ctl['z'] + d[2] / n], .6); time.sleep(.8)
    s = state(); check('케이크가 막대에 붙음', s['things']['cake']['stuck'] == 'made-1', s['things']['cake']); look(.8, 1.8, -1.4); shot('stick-cake')
    c, h = s['things']['cake']['at'], s['head']; ctl = cli('xr', 'get-transform', {'device': 'controller-right'})['position']
    move([ctl['x'] + h[0] - c[0], ctl['y'] + h[1] - c[1] - .1, ctl['z'] + h[2] - c[2] - .1], 1.2); time.sleep(1.6)
    check('막대로 가져와 먹기', state()['phase'] == 'won'); park()
def tip_of():
    return run('tests/wish-tip.mjs')

def cat():
    do('startStage', 'cat'); park(); time.sleep(1); look(.1, .85, -.9); shot('cat-start')
    s = state(); check('고양이 판: 곡해도 0', s['distortion'] == 0 and s['alert'] == 0)
    do('propose', 'question', '고양이가 뭘 좋아해?'); time.sleep(.5); s = until(lambda s: s['phase'] == 'ready')
    check('질문은 소원을 쓰지 않음', s['wishesLeft'] == 3)
    s = wish('따뜻한 손난로를 만들어줘'); x0 = s['things']['cat']['at'][0]
    s = until(lambda s: s['things']['key']['motion'] == 'dynamic', 30)
    check('고양이가 온기를 따라 비켜남', s['things']['cat']['at'][0] - x0 > .0 and s['phase'] == 'ready', [s['things']['cat']['at'], s['alert']]); shot('cat-moved')
    time.sleep(1); s = state(); p = s['things']['key']['at']; move([p[0], p[1] + .1, p[2] + .12], 1.5); time.sleep(1.7)
    grab(s, 'key', .8); s = state(); check('열쇠를 잡음', s['things']['key']['held'], s['things']['key'])
    c = s['things']['key']['at']; move([c[0] - .1, c[1] + .25, c[2] + .2], 1.5); time.sleep(1.8); s = state()
    check('열쇠를 꺼내면 성공', s['phase'] == 'won' and s['alert'] < 1, [s['phase'], s['alert']]); look(.1, 1.1, -1.2); shot('cat-won'); park()

    do('startStage', 'cat'); time.sleep(.5); s = wish('작은 자석을 줘'); time.sleep(3); s = state(); print('   자석 뒤', s['things']['key'], s['things']['made-1']['at'], flush=True)
    do('startStage', 'cat'); time.sleep(.5); s = wish('신선한 생선을 줘'); check('생선 냄새에 깨면 실패', s['phase'] == 'lost' and s['alert'] == 1, s['phase']); shot('cat-lost')
    do('startStage', 'cat'); time.sleep(.5); c = state()['things']['cat']['at']; move([c[0], c[1] + .05, c[2]], .5)
    s = until(lambda s: s['phase'] == 'lost', 12); check('고양이를 만지고 있으면 깸', s['alert'] == 1); park()

def live():
    """가짜 AI 서버와 연결된 상태에서만: 영수증이 서버 계산과 같은지."""
    do('startStage', 'cake'); park(); time.sleep(1.5); s = state(); check('AI 연결 상태', s['live'])
    s = wish('끈적한 낚싯대를 줘'); check('영수증: 토큰과 요금', s['tokens'] == 3900 and abs(s['usd'] - .0097) < 1e-9 and s['calls'] == 1, [s['tokens'], s['usd']])
    look(.35, 1.0, -1.2); shot('receipt'); n = s['wishesLeft']
    s = wish('깨진답'); check('깨진 답이면 소원은 그대로, 요금은 표시', s['wishesLeft'] == n and s['calls'] == 2 and abs(s['usd'] - .0194) < 1e-9, [s['wishesLeft'], s['usd']])

def logs():
    bad = [l['message'][:200] for l in cli('browser', 'logs', {'count': 200}) if l['level'] == 'error' and not any(w in l['message'] for w in ('ERR_TUNNEL', 'preview_reload'))]
    check('콘솔 오류 없음', not bad, bad)

if __name__ == '__main__':
    only = sys.argv[2:] or ['cake', 'stick', 'cat']
    for name in only:
        try: globals()[name]()
        except Exception as e: check(name, False, str(e)[:700]); park()
    logs(); print(f'\n실패 {len(fails)}건', fails); sys.exit(1 if fails else 0)
