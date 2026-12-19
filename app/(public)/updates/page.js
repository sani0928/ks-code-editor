import Image from 'next/image';
import Link from 'next/link';
import { pageMetadata } from '../../../lib/publicSite';
import { listUpdates, readUpdate } from '../../../lib/updateDocs';
import styles from './updates.module.css';

export const metadata = pageMetadata('/updates', '업데이트 내역',
  'KS Code Editor에 새로 추가된 기능과 개선 사항을 버전별로 살펴보세요.');

const summaries = {
  '2.2': '옜다반례로 예제에서 놓친 입력을 찾고, 매일 문제를 풀며 에디터 펫을 키워 보세요.',
  '2.1': '내 학습에서 풀이 기록을 돌아보고, 옜다추천으로 다음 문제를 고르거나 모의시험에 도전해 보세요.',
};

export default async function Updates() {
  const entries = await listUpdates();
  const articles = await Promise.all(entries.sort((a, b) => b.date.localeCompare(a.date)).map(readUpdate));
  return (
    <section className={styles.updates}>
      <h1>업데이트 내역</h1>
      {articles.map(({ version, date, title, blocks }, index) => {
        const image = blocks.find(block => block.type === 'image');
        const summary = summaries[version] ?? blocks.find(block => block.type === 'paragraph')?.text;
        return (
          <Link className={styles.release} href={'/updates/' + version} key={version}>
            {image && <div className={styles.cover}>
              <Image src={'/screens/' + version + '/' + image.src} alt="" fill
                sizes="(max-width: 700px) 90vw, 360px" loading={index ? 'lazy' : 'eager'} />
            </div>}
            <div>
              <div className={styles.releaseDate}><strong>v{version}</strong><time dateTime={date}>{date}</time></div>
              <h2>{title}</h2>
              {summary && <p>{summary}</p>}
              <span>자세히 보기 →</span>
            </div>
          </Link>
        );
      })}
    </section>
  );
}
