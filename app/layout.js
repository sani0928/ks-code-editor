import './globals.css';
import 'katex/dist/katex.min.css';
import { headers } from 'next/headers';
import DndProvider from '../components/Providers/DndProvider';
import { GoogleTagManagerProvider } from '../components/Providers/GoogleTagManager';
import { homeDescription, isLiveHost, pageMetadata, product, siteOrigin, verificationTags } from '../lib/publicSite';

async function liveRequest() {
  return isLiveHost((await headers()).get('host'));
}

export async function generateMetadata() {
  const live = await liveRequest();
  return {
    ...pageMetadata('/', '백준 온라인 코드 에디터 - AI 힌트·코딩테스트 연습', homeDescription),
    metadataBase: new URL(siteOrigin),
    verification: live ? verificationTags() : undefined,
    formatDetection: { email: false, address: false, telephone: false },
    robots: live ? { index: true, follow: true, 'max-image-preview': 'large' }
      : { index: false, follow: false },
  };
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: product,
  description: homeDescription,
  url: siteOrigin + '/',
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Web Browser',
  featureList: ['백준 문제 불러오기', '전체 테스트 실행', '모의시험', '회원 AI 힌트 및 코드 평가', '코드 복사 후 백준에서 직접 제출'],
  programmingLanguage: ['Python', 'C', 'C++', 'Java', 'JavaScript'],
};

export default async function RootLayout({ children }) {
  const containerId = await liveRequest() ? process.env.NEXT_PUBLIC_GOOGLE_TAG_MANAGER_ID?.trim() : undefined;
  return (
    <html lang="ko">
      <head>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </head>
      <body>
        <GoogleTagManagerProvider containerId={containerId} siteOrigin={siteOrigin}>
          <DndProvider>{children}</DndProvider>
        </GoogleTagManagerProvider>
      </body>
    </html>
  );
}
