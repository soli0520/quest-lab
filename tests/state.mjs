export default async function run({ page, frame }) {
  for (const f of [frame, ...page.frames()]) {
    const r = await f?.evaluate(() => globalThis.__iwsdkBlocks?.lab?.state?.()).catch(() => null);
    if (r) return r;
  }
  throw new Error('lab state not found');
}
