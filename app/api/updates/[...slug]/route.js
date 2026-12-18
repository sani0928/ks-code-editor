import { listUpdates, readUpdate, updateResponse } from '../../../../lib/updateDocs.js';

// Include the articles and screenshots in Next's build output without a public/ mirror.
export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  const params = [{ slug: ['latest'] }];
  for (const entry of await listUpdates()) {
    const { blocks } = await readUpdate(entry);
    params.push({ slug: [entry.version] });
    for (const block of blocks) {
      if (block.type === 'image') params.push({ slug: [entry.version, ...block.src.split('/')] });
    }
  }
  return params;
}

export async function GET(_request, { params }) {
  return updateResponse((await params).slug);
}
