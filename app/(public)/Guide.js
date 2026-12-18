import Image from 'next/image';
import { featureNames, pageMetadata } from '../../lib/publicSite';
import { guides, screenshotPath } from '../../lib/featureGuides';
import styles from './public.module.css';

export function guideMetadata(slug) {
  const guide = guides[slug];
  return pageMetadata(slug === 'about' ? '/about' : '/features/' + slug,
    guide.title, guide.lead, screenshotPath(guide));
}

export function Capture({ src, caption, width, height, eager }) {
  return (
    <figure className={styles.capture}>
      <a href={src} target="_blank" rel="noopener noreferrer">
        <Image unoptimized src={src} alt={caption} width={width} height={height} loading={eager ? 'eager' : 'lazy'} />
        <span>원본 보기 ↗</span>
      </a>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export default function Guide({ slug }) {
  const guide = guides[slug];
  return (
    <>
      <section className={styles.hero}>
        <div>
          <p className={styles.label}>{featureNames[slug] || '에디터 소개'}</p>
          <h1>{guide.heading}</h1>
          <p className={styles.lead}>{guide.lead}</p>
          <a className={styles.action} href={'/#' + (guide.target || slug)}>{guide.action} <span aria-hidden="true">→</span></a>
          <p className={styles.condition}>{guide.condition}</p>
        </div>
        <div>
          <Capture src={screenshotPath(guide)} caption={guide.caption} width={guide.size[0]} height={guide.size[1]} eager />
          <p className={styles.disclosure}>가상 계정과 예시 응답으로 구성한 v2.1 화면입니다.</p>
        </div>
      </section>
      <section className={styles.walk}>
        <div>
          <h2>{guide.section}</h2>
          <ol>{guide.steps.map(([title, detail]) => <li key={title}><h3>{title}</h3><p>{detail}</p></li>)}</ol>
        </div>
        <aside>
          <p className={styles.label}>연습 노트</p>
          <h3>{guide.example[0]}</h3>
          <p>{guide.example[1]}</p>
          <a href="/guide">백준 1000번으로 시작하기 →</a>
        </aside>
      </section>
    </>
  );
}
