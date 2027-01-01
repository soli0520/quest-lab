/** 소원 게임 상태를 읽는다. */
export default async ({ page, frame }) => (frame ?? page).evaluate(() => window.__iwsdkBlocks.wish.state());
