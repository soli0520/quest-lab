/** 막대(made-1)의 분홍 끈끈이 끝 위치. */
export default async ({ page, frame }) => (frame ?? page).evaluate(() => window.__iwsdkBlocks.wish.point('made-1', [0, 0.68, 0]));
