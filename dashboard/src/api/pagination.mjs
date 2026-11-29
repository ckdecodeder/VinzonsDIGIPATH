// Explicitly collect every metadata page for callers that require complete totals.
export async function collectPages(fetchPage, options = {}) {
  const first = await fetchPage({ page: 1, limit: 100 }, options);
  if (!Array.isArray(first?.items) || !Number.isSafeInteger(first.total)) throw new Error('Invalid paginated API response');
  const pages = Math.ceil(first.total / first.limit);
  if (!Number.isFinite(pages) || pages > 10000) throw new Error('Dataset is too large. Use filtered reports or paginated browsing.');
  const items = [...first.items];
  // Bounded parallelism keeps complete exports from exhausting the API pool.
  for (let page = 2; page <= pages; page += 3) {
    const results = await Promise.all(Array.from({ length: Math.min(3, pages - page + 1) }, (_, index) => fetchPage({ page: page + index, limit: first.limit }, options)));
    for (const result of results) items.push(...result.items);
  }
  return [...new Map(items.map((item) => [item.id, item])).values()];
}
export async function collectBatches(fetchPage, options = {}) {
  const items = [];
  const cursors = new Set();
  let after, through;
  for (let page = 0; page < 10000; page++) {
    options.signal?.throwIfAborted();
    const batch = await fetchPage({ mode: 'complete', limit: 100, after, through }, options);
    if (!Array.isArray(batch?.items) || batch.items.length > 100 ||
        (through !== undefined && through !== batch.through)) throw new Error('Invalid collection response');
    items.push(...batch.items);
    if (batch.nextAfter === null) return items;
    if (typeof batch.through !== 'string' || typeof batch.nextAfter !== 'string' || !batch.nextAfter || cursors.has(batch.nextAfter) ||
        batch.nextAfter !== batch.items.at(-1)?.id) throw new Error('Invalid collection continuation');
    cursors.add(batch.nextAfter);
    through = batch.through;
    after = batch.nextAfter;
  }
  throw new Error('Dataset is too large. Use filtered reports or paginated browsing.');
}
// Batches arrive in database ID order. Stable sort preserves its collation on ties.
export function orderBatches(items, fields, descending = false) {
  if (descending) items.reverse();
  return items.sort((a, b) => {
    for (const field of fields) {
      const x = a[field] ?? null;
      const y = b[field] ?? null;
      if (x === y) continue;
      const order = x === null || (y !== null && x > y) ? 1 : -1;
      return descending ? -order : order;
    }
    return 0;
  });
}

export function toDocumentSummary(document) {
  const { scannedImageUrl, scannedFiles, scannedText, timeline, ...metadata } = document;
  return { ...metadata, attachmentCount: scannedFiles?.length || (scannedImageUrl ? 1 : document.attachmentCount || 0), _summary: true };
}
