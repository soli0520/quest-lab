/**
 * browser run 이 도는 동안은 모든 프레임을 그려 느려지므로, 휘두르기를 예약하고 바로 끝낸다.
 * 오른손 컨트롤러를 앞으로 휘두르다가 쥔 버튼을 놓는다. 프레임마다 위치를 바꿔 실제 던지기 속도를 만든다.
 */
export default async function run({ page, frame }) {
  for (const f of [frame, ...page.frames()]) {
    const ok = await f?.evaluate(() => {
      const device = globalThis.IWER_DEVICE;
      if (!device) return false;
      const c = device.controllers.right;
      const from = [0, 1.15, -0.25];
      const to = [0, 1.45, -0.85];
      const ms = 250;
      setTimeout(() => {
        const t0 = performance.now();
        let released = false;
        const tick = setInterval(() => {
          const t = (performance.now() - t0) / ms;
          const k = Math.min(1.3, t);
          c.position.set(...from.map((a, i) => a + (to[i] - a) * k));
          if (t >= 1 && !released) {
            released = true;
            c.updateButtonValue('squeeze', 0);
          }
          if (t >= 1.3) clearInterval(tick);
        }, 8);
      }, 1500);
      return true;
    }).catch(() => false);
    if (ok) return { thrown: true };
  }
  throw new Error('IWER device not found');
}
