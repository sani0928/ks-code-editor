'use client';

import Skeleton from '../UI/Skeleton.js';
import { useState } from 'react';
import { PiArrowClockwise, PiArrowSquareOut, PiCaretRight, PiMedal, PiSparkle } from 'react-icons/pi';
import { getTierColor } from '../../lib/utils.js';
import styles from './LearningProfile.module.css';

const number = (value, unit = '') => value == null ? '미확인' : value.toLocaleString('ko-KR') + unit;

function ImageOrFallback({ url, fallback }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return fallback;
  // Public solved.ac CDN images load directly, without forwarding the editor URL.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

function Rating({ info }) {
  const parts = [
    ['문제 난이도', info.ratingByProblemsSum],
    ['클래스', info.ratingByClass],
    ['해결 문제 수', info.ratingBySolvedCount],
  ];
  const total = parts.every(([, value]) => value != null)
    ? parts.reduce((sum, [, value]) => sum + value, 0) : 0;
  return (
    <section className={styles.card}>
      <h3>레이팅 구성</h3>
      {total > 0 && <div className={styles.bar} aria-hidden="true">
        {parts.map(([label, value]) => <span key={label} style={{ flex: value }} />)}
      </div>}
      <dl className={styles.legend}>
        {parts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{number(value, '점')}</dd></div>)}
      </dl>
    </section>
  );
}

function Activity({ days }) {
  const peak = Math.max(1, ...(days ?? []).map(day => day.count ?? 0));
  return (
    <section className={styles.card}>
      <div className={styles.row}><h3>최근 7일 활동</h3><small>해결 수</small></div>
      {days?.length && days.some(day => day.count != null) ? (
        <>
          <ol className={styles.days}>
            {days.map(({ day, count }) => (
              <li key={day}>
                <strong>{count ?? '–'}</strong>
                <span aria-hidden="true"><i style={{ height: (count ?? 0) * 100 / peak + '%' }} /></span>
                <time dateTime={day}>{day.slice(5).replace('-', '/')}</time>
              </li>
            ))}
          </ol>
          {days.some(day => day.count == null) && <small>일일 초기화 시점: 오전 6시</small>}
        </>
      ) : <p>공개된 일별 활동을 확인할 수 없습니다.</p>}
    </section>
  );
}

export default function LearningProfile({ loading, error, info, retry, onOpenProblem, onRecommend }) {
  if (loading && !info) return <Skeleton variant="profile" label="solved.ac 프로필을 불러오는 중" />;
  if (!info) return (
    <div className={styles.profile}>
      <section className={styles.card} role="alert">
        <h3>solved.ac 프로필</h3>
        <p>{error || '계정 정보를 확인하지 못했습니다.'}</p>
        <button type="button" onClick={retry}>다시 시도</button>
      </section>
    </div>
  );

  const metrics = [
    ['레이팅', number(info.rating)], ['누적 해결', number(info.solvedCount, '문제')],
    ['현재 스트릭', number(info.currentStreak, '일')], ['최장 스트릭', number(info.maxStreak, '일')],
  ];
  return (
    <div className={styles.profile}>
      <section className={styles.card}>
        <div className={styles.identity}>
          <div className={styles.avatar} aria-hidden="true">
            <ImageOrFallback url={info.profileImageUrl} fallback={info.handle[0].toUpperCase()} />
          </div>
          <div className={styles.account}>
            <h3>@{info.handle}</h3>
            <div className={styles.labels}>
              <span style={{ '--tier': getTierColor(info.tier) }}>{info.tier || (info.tierNumber === 0 ? 'Unrated' : '티어 미확인')}</span>
              <span>Class {number(info.class)}{info.classPlus && info.class > 0 && '+'}</span>
              {info.badge && <span><ImageOrFallback url={info.badge.imageUrl} fallback={<PiMedal aria-hidden="true" />} />{info.badge.name}</span>}
            </div>
          </div>
          <div className={styles.source}>
            <a href={'https://solved.ac/profile/' + encodeURIComponent(info.handle)} target="_blank" rel="noopener noreferrer">
              solved.ac <PiArrowSquareOut aria-hidden="true" />
            </a>
            <button type="button" onClick={retry} aria-label="프로필 새로고침" title="프로필 새로고침"><PiArrowClockwise aria-hidden="true" /></button>
          </div>
        </div>
        {info.bio && <p className={styles.bio}>{info.bio}</p>}
        <dl className={styles.metrics}>
          {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </section>
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Rating info={info} />
          <Activity days={info.activity} />
        </div>
        <section className={styles.card + ' ' + styles.problems}>
          <div className={styles.row}><h3>최근 해결한 문제</h3><small>백준 · 최대 5개</small></div>
          {info.recent?.length ? (
            <ol>
              {info.recent.map(({ id, title, day }) => (
                <li key={id}>
                  <button type="button" onClick={() => onOpenProblem(id)}>
                    <strong>{id}번</strong><span>{title || '문제 열기'}</span>
                    <time dateTime={day}>{day.slice(5).replace('-', '/')}</time><PiCaretRight aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
          ) : <p>{info.recent ? '최근 공개 활동에 해결한 백준 문제가 없습니다.' : '공개된 해결 기록을 확인할 수 없습니다.'}</p>}
          <button type="button" className={styles.recommend} onClick={() => onRecommend('내 프로필에서 덜 풀어본 알고리즘 문제를 추천해줘')}>
            <PiSparkle aria-hidden="true" />내 프로필로 문제 추천
          </button>
        </section>
      </div>
      {(info.tierNumber == null || !info.activity || !info.recent) && <div className={styles.row}>
        <small>일부 정보가 비공개이거나 조회되지 않았습니다.</small>
        <button type="button" onClick={retry}>다시 시도</button>
      </div>}
    </div>
  );
}
