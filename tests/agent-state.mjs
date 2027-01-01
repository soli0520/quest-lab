/** NPC 상태를 읽는다. `iwsdk browser run tests/agent-state.mjs` */
export default async ({ page, frame }) => (frame ?? page).evaluate(() => window.__iwsdkBlocks.agent.state());
