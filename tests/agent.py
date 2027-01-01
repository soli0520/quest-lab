"""NPC 작업실 검사. 서버를 켜고(`npx iwsdk dev up --ai-mode agent --allow-browser-automation`)
VR에 들어간 뒤(`npx iwsdk xr enter`) 실행한다. 사용: python3 tests/agent.py [스크린샷 폴더]"""
import sys, time, json, subprocess
from emulator import cli, shot, check, press, fails

def state():
    r = subprocess.run(['npx', 'iwsdk', 'browser', 'run', 'tests/agent-state.mjs'], capture_output=True, text=True, timeout=90)
    d = json.loads(r.stdout)
    if not d.get('ok'): raise RuntimeError(r.stdout[-500:])
    return d['data']['result']

def look(x, y, z): cli('xr', 'look-at', {'device': 'headset', 'target': {'x': x, 'y': y, 'z': z}})

def follow(name, limit=75):
    """부탁이 끝날 때까지 지켜보며 처음 보는 상태마다 한 장씩 찍는다."""
    seen, end = [], time.time() + limit
    while time.time() < end:
        s = state()
        if s['phase'] not in seen:
            seen.append(s['phase'])
            if s['busy']: time.sleep(.5); shot(f'{name}-{len(seen)}-{s["phase"]}')
        if not s['busy']: return seen, s
    raise RuntimeError(f'{name}: 끝나지 않음 {state()}')

def main():
    look(0, 1.25, -1.6)
    check('시작은 대기 상태', state()['phase'] == 'idle')
    press('card-1'); seen, s = follow('tree')
    check('나무: 고민 → 찾기 → 제작 → 전달 → 말하기', all(p in seen for p in ('thinking', 'reading', 'building', 'speaking')), seen)
    check('나무: 방에 생김', 'tree' in s['world'] and s['made'] == 1, s['world'])
    check('버린 생각이 종이로 남음', s['papers'] == 2, s['papers'])
    look(-.9, 1.1, -2.7); shot('tree-room'); look(0, 1.25, -1.6)

    press('card-3'); time.sleep(3); press('talk'); time.sleep(.5); s = state()
    check('그만하기로 중단', not s['busy'] and s['phase'] == 'idle', s['phase'])
    press('card-3'); seen, s = follow('moon')
    check('중단 뒤 다시 부탁', 'moon' in s['world'] and s['made'] == 2, s)

    cli('xr', 'set-input-mode', {'mode': 'hand'}); time.sleep(1)
    cli('xr', 'run-sequence', {'device': 'hand-right', 'steps': [{'target': 'card-2', 'press': {}}]}, ['--timeout', '45000'])
    time.sleep(.5); check('맨손 손끝으로 카드 누르기', state()['question'].startswith('꽃'), state()['question'])
    seen, s = follow('flowers'); check('꽃밭 완성', 'flowers' in s['world'], s['world'])
    cli('xr', 'set-input-mode', {'mode': 'controller'}); time.sleep(1); look(0, 1.25, -1.6)
    press('card-4'); seen, s = follow('mirror'); check('사람은 왜 필요해?', s['made'] == 4, s['shelf'])
    look(0, 1.1, -3); shot('all')

    # 음성: 에뮬레이터에는 마이크가 없으므로 가짜 음성 인식기로 흐름만 확인한다.
    for mode, want in (('ok', '달을 띄워줘'), ('not-allowed', None)):
        subprocess.run(['npx', 'iwsdk', 'browser', 'run', f'tests/fake-voice-{mode}.mjs'], check=True, capture_output=True)
        press('talk'); time.sleep(.6); s = state()
        if want:
            check('말하기: 듣는 상태', s['phase'] == 'listening', s['phase']); shot('listening')
            time.sleep(5); s = state(); check("말하기: 들은 말로 시작", s['busy'] and s['question'] == want, s['question'])
            press('talk')
        else: check('마이크 거부 시 안내', s['phase'] == 'confused' and not s['busy'], s['phase']); shot('mic-denied')
    bad = [l['message'][:160] for l in cli('browser', 'logs', {'count': 200})
           if l['level'] == 'error' and 'ERR_TUNNEL' not in l['message']]
    check('콘솔 오류 없음', not bad, bad)
    print(f'\n실패 {len(fails)}건', fails); sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
