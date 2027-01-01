"""AI 다리 검사. 가짜 서버(tests/fake_ai.py 9911)와, 그 주소를 쓰는 개발 서버가 켜져 있어야 한다."""
import json, subprocess, sys
BASE = 'https://localhost:8081'; fails = []
def curl(path, body=None, origin=BASE, base=BASE, extra=()):
    cmd = ['curl', '-sk', '--noproxy', 'localhost,127.0.0.1,192.0.2.2', '-w', '\n%{http_code}', *extra, base + path]
    if origin: cmd += ['-H', 'origin: ' + origin]
    if body is not None: cmd += ['-H', 'content-type: application/json', '-d', json.dumps(body)]
    text, code = subprocess.run(cmd, capture_output=True, text=True).stdout.rsplit('\n', 1)
    try: return int(code), json.loads(text)
    except ValueError: return int(code), text
def check(label, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + label, info, flush=True)
    if not ok: fails.append(label)
def setup(provider, model, key='fake-good-123456', **more):
    return curl('/api/setup', {'provider': provider, 'model': model, 'effort': 'low', 'budgetUsd': 5, 'krwPerUsd': 1340, 'key': key, **more})
def ask(text, kind='wish'):
    return curl('/api/ask', {'kind': kind, 'stage': 'cake', 'distortion': 2, 'text': text, 'wishesLeft': 3, 'history': [], 'scene': []})[1]

check('키 없이는 대본 모드', curl('/api/status')[1]['live'] is False)
# 사람이 손으로 계산한 값: 입력 1000, 캐시쓰기 200, 캐시읽기 2000, 출력 700 (Gemini는 입력 1200, 읽기 2000, 출력 700)
EXPECT = {
    ('anthropic', 'claude-sonnet-5-6'): (1000*2 + 200*2.5 + 2000*.1 + 700*10) / 1e6,
    ('anthropic', 'claude-haiku-5-5'): (1000*.1 + 200*.125 + 2000*.01 + 700*.5) / 1e6,
    ('openai', 'gpt-6.2-sol'): (1000*2 + 200*2.5 + 2000*.1 + 700*10) / 1e6,
    ('google', 'gemini-3.8-flash'): (1200*1.5 + 2000*.15 + 700*7.5) / 1e6,
    ('google', 'gemini-3.5-flash-lite'): (1200*.3 + 2000*.03 + 700*2.5) / 1e6,
}
total = 0
for (p, m), usd in EXPECT.items():
    code, r = setup(p, m); check(f'{m}: 키 저장과 확인', code == 200 and r['ok'], r['message'].split('\n')[0])
    r = ask('끈적한 낚싯대를 줘'); total += usd
    check(f'{m}: 소원과 요금', r['ok'] and abs(r['usd'] - usd) < 1e-9 and sum(r['usage'].values()) == 3900, [r.get('usd'), r['usage']])
check('누적 요금', abs(r['spentUsd'] - total) < 1e-9, r['spentUsd'])
for p, m in (('anthropic', 'claude-sonnet-5-6'), ('openai', 'gpt-6.2-sol'), ('google', 'gemini-3.8-flash')):
    setup(p, m)
    for word, want in (('거절해', '들어줄 수 없어요'), ('길게끊겨', '끊겼어요'), ('깨진답', '돌려드릴게요')):
        r = ask(word); check(f'{p}: {word} → 안내하고 요금은 계산', not r['ok'] and want in r['error'] and r['usd'] > 0, r['error'])
    r = ask('얼마나 높아?', 'question'); check(f'{p}: 질문', r['ok'] and r['say'] == '2m 60cm예요.')
code, r = setup('openai', 'gpt-6.2-sol', 'fake-bad-9999999'); check('틀린 키 안내', not r['ok'] and '맞지 않아요' in r['message'], r['message'].split('\n')[0])
r = ask('뭐든'); check('틀린 키로 소원', not r['ok'] and r['usd'] == 0, r['error'])
setup('anthropic', 'claude-sonnet-5-6', budgetUsd=.05); r = ask('뭐든'); check('한도에 닿으면 보내지 않음', not r['ok'] and '한도' in r['error'] and r['usd'] == 0, r['error'])
# 보안
code, page = curl('/setup', origin=None); check('설정 페이지에 키가 노출되지 않음', code == 200 and 'fake-good' not in page)
check('status에 키가 없음', 'fake-' not in json.dumps(curl('/api/status')[1]))
code, _ = curl('/setup', origin=None, base='https://192.0.2.2:8081'); check('다른 기기 주소로는 설정 불가', code == 403, code)
code, _ = curl('/api/setup', {'provider': 'openai'}, base='https://192.0.2.2:8081', origin='https://192.0.2.2:8081'); check('다른 기기에서 설정 변경 불가', code == 403, code)
code, _ = curl('/api/ask', {}, origin='https://evil.example'); check('다른 사이트에서 부르기 불가', code == 403, code)
code, _ = curl('/setup', origin=None, extra=['-H', 'host: evil.example']); check('가짜 주소(Host) 차단', code == 403, code)
code, r = setup('anthropic', 'claude-sonnet-5-6', key='', forget=True); check('키 지우기', r['ok'] and not r['keys']['anthropic'])
print(f'\n실패 {len(fails)}건', fails); sys.exit(1 if fails else 0)
