/* eslint-disable @next/next/no-html-link-for-pages -- Full navigations recheck the session and reset per-document GTM state. */
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { pageMetadata } from '../../../../lib/publicSite';
import { updateResponse } from '../../../../lib/updateDocs';
import { inline } from '../../../../components/UI/updateInline';
import { Capture } from '../../Guide';
import styles from '../../public.module.css';

const articleFor = cache(async version => {
  if (version === 'latest') notFound();
  const response = await updateResponse([version]);
  if (!response.ok) notFound();
  return (await response.json()).article;
});

export async function generateMetadata({ params }) {
  const { version, title, blocks } = await articleFor((await params).version);
  const image = blocks.find(block => block.type === 'image');
  const intro = blocks.find(block => block.type === 'paragraph' && block.text.length > 30);
  return pageMetadata('/updates/' + version, 'v' + version + ' 업데이트 · ' + title,
    intro?.text || title, image && '/screens/' + version + '/' + image.src);
}

export default async function Update({ params }) {
  const { version, title, date, blocks } = await articleFor((await params).version);
  return (
    <article className={styles.article}>
      <p className={styles.label}>v{version} 업데이트 · <time dateTime={date}>{date}</time></p>
      <h1>{title}</h1>
      {blocks.map((block, i) => {
        switch (block.type) {
          case 'heading': return <h2 key={i}>{block.text}</h2>;
          case 'note': return <aside key={i}>{inline(block.text)}</aside>;
          case 'list': return <ul key={i}>{block.items.map((item, j) => <li key={j}>{inline(item)}</li>)}</ul>;
          case 'image': return <Capture key={i} {...block} src={'/screens/' + version + '/' + block.src} />;
          default: return <p key={i}>{inline(block.text)}</p>;
        }
      })}
      <a className={styles.action} href="/#problem">에디터에서 연습하기 →</a>
    </article>
  );
}
