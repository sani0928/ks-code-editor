import { listUpdates, readUpdate, updateResponse } from '../../../lib/updateDocs.js';

export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  const paths = [];
  for (const entry of await listUpdates()) {
    const { blocks } = await readUpdate(entry);
    for (const block of blocks) {
      if (block.type === 'image') paths.push({ slug: [entry.version, ...block.src.split('/')] });
    }
  }
  return paths;
}

export async function GET(_request, { params }) {
  const { slug } = await params;
  if (slug.length < 2) return new Response(null, { status: 404 });
  return updateResponse(slug);
}
