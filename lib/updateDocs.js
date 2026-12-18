import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const versionName = /^\d+(?:\.\d+){1,2}$/;
const imageName = /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.png$/;

export async function listUpdates() {
  const directory = path.join(process.cwd(), 'update_docs');
  const entries = await readdir(directory, { withFileTypes: true });
  const versions = entries.filter(entry => entry.isDirectory() && versionName.test(entry.name))
    .map(entry => entry.name)
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  return Promise.all(versions.map(async version => {
    const files = await readdir(path.join(directory, version), { withFileTypes: true });
    const articles = files.filter(file => file.isFile() && /^\d{4}-\d{2}-\d{2}\.md$/.test(file.name));
    if (articles.length !== 1) throw new Error(`update_docs/${version}에 YYYY-MM-DD.md 한 개가 필요합니다.`);
    const date = articles[0].name.slice(0, 10);
    if (new Date(date).toISOString().slice(0, 10) !== date) throw new Error(`잘못된 날짜 ${date}`);
    return { version, date };
  }));
}

// Only the article's local PNG references are published. Reject links at every directory level.
async function checkImage(version, src) {
  let file = path.join(process.cwd(), 'update_docs', version);
  for (const segment of src.split('/')) {
    file = path.join(file, segment);
    if ((await lstat(file)).isSymbolicLink()) throw new Error(`이미지 링크는 사용할 수 없습니다. ${src}`);
  }
}

export async function readUpdate({ version, date }) {
  const folder = path.join(process.cwd(), 'update_docs', version);
  const markdown = await readFile(path.join(folder, `${date}.md`), 'utf8');
  const [heading, ...lines] = markdown.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!heading?.startsWith('# ')) throw new Error(`${version} 글 제목이 필요합니다.`);
  const blocks = [];
  for (const line of lines) {
    const image = line.match(/^!\[(.+?)\]\((.+)\)$/);
    if (image) {
      const [, caption, src] = image;
      if (!imageName.test(src)) throw new Error(`지원하지 않는 이미지 경로 ${src}`);
      blocks.push({ type: 'image', caption, src });
    } else if (line.startsWith('![')) throw new Error(`이미지 형식을 확인하세요. ${line}`);
    else if (line.startsWith('## ')) blocks.push({ type: 'heading', text: line.slice(3) });
    else if (line.startsWith('> ')) blocks.push({ type: 'note', text: line.slice(2) });
    else if (line.startsWith('- ')) {
      if (blocks.at(-1)?.type !== 'list') blocks.push({ type: 'list', items: [] });
      blocks.at(-1).items.push(line.slice(2));
    } else blocks.push({ type: 'paragraph', text: line });
  }
  return { version, date, title: heading.slice(2), blocks };
}

export async function updateResponse(slug) {
  const versions = await listUpdates();
  const [name, ...parts] = slug;
  const entry = name === 'latest' ? versions[0] : versions.find(item => item.version === name);
  if (!entry) return new Response(null, { status: 404 });
  const article = await readUpdate(entry);
  const folder = path.join(process.cwd(), 'update_docs', entry.version);
  if (!parts.length) {
    await Promise.all(article.blocks.map(async block => {
      if (block.type !== 'image') return;
      await checkImage(entry.version, block.src);
      const { width, height, format } = await sharp(path.join(folder, block.src)).metadata();
      if (format !== 'png') throw new Error(`PNG 파일이 필요합니다. ${block.src}`);
      Object.assign(block, { width, height });
    }));
    return Response.json({ versions, article });
  }
  const image = article.blocks.find(block => block.type === 'image' && block.src === parts.join('/'));
  if (!image || name === 'latest') return new Response(null, { status: 404 });
  await checkImage(entry.version, image.src);
  const data = await readFile(path.join(folder, image.src));
  return new Response(data, { headers: { 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff' } });
}
