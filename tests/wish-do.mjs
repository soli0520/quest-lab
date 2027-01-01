/** 검사용: 환경 변수 대신 window에 넣어 둔 명령을 실행한다. 사용처는 tests/wish.py */
export default async ({ page, frame }) => (frame ?? page).evaluate((cmd) => {
  const w = window.__iwsdkBlocks.wish;
  const [name, ...args] = cmd;
  const out = w[name](...args);
  if (name === 'propose' && w.state().phase === 'confirm') void w.submit();
  return out === undefined ? 'ok' : 'done';
}, __CMD__);
