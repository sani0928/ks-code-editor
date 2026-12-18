/* eslint-disable @next/next/no-html-link-for-pages -- Full navigations recheck the session and reset per-document GTM state. */
import Image from 'next/image';
import { featureNames } from '../../lib/publicSite';
import GoogleTagManager from '../../components/Providers/GoogleTagManager';
import { listUpdates } from '../../lib/updateDocs';
import styles from './public.module.css';

export default async function PublicLayout({ children }) {
  const versions = await listUpdates();
  return (
    <div className={styles.site}>
      <GoogleTagManager publicPage />
      <a className={styles.skip} href="#content">본문 바로가기</a>
      <header className={styles.header}>
        <a className={styles.brand} href="/about"><Image src="/icon.svg" width={32} height={32} alt="" unoptimized />KS Code Editor</a>
        <nav aria-label="주요 메뉴">
          <a href="/about#features">기능 소개</a>
          <a href="/guide">시작 가이드</a>
          {versions.length > 0 && <a href={'/updates/' + versions[0].version}>업데이트</a>}
        </nav>
        <a className={styles.enter} href="/">에디터 열기 ↗</a>
      </header>
      <main id="content">{children}</main>
      <footer id="features" className={styles.footer}>
        <h2>다른 기능 살펴보기</h2>
        <nav aria-label="기능별 사용법">
          {Object.entries(featureNames).map(([slug, name]) => <a key={slug} href={'/features/' + slug}>{name}<span aria-hidden="true">↗</span></a>)}
        </nav>
        <div><a href="/about">KS Code Editor 소개</a><a href="/guide">백준 1000번 가이드</a>
          {versions.map(({ version }) => <a key={version} href={'/updates/' + version}>v{version} 업데이트</a>)}
        </div>
      </footer>
    </div>
  );
}
