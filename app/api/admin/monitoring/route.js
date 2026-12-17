import { getDb } from '../../../../lib/db.js';
import { getSessionUser, privateHeaders } from '../../../../lib/memberAuth.js';
import { emptyReport, monitoringPeriod, readMonitoring, readPricing } from '../../../../lib/monitoring.js';
import { checkDependencies } from '../../../../lib/monitoringDependencies.js';

const reply = (data, status = 200) => Response.json(data, { status, headers: privateHeaders });

export async function GET(request) {
  let member;
  try {
    member = await getSessionUser(request);
  } catch {
    return reply({ error: '관리자 권한을 확인하지 못했습니다.' }, 503);
  }
  if (!member) return reply({ error: '로그인이 필요합니다.' }, 401);
  if (!member.is_admin) return reply({ error: '관리자 권한이 필요합니다.' }, 403);
  const params = new URL(request.url).searchParams;
  const days = params.get('days') ?? '7';
  if (!['1', '7', '30'].includes(days) || params.getAll('days').length > 1) {
    return reply({ error: '조회 기간은 1일, 7일, 30일 중 선택해 주세요.' }, 400);
  }

  const db = getDb();
  const period = monitoringPeriod(Number(days));
  const pricing = readPricing(period.to);
  const [dependencies, report] = await Promise.all([
    checkDependencies(db), readMonitoring(db, period, pricing).catch(() => null),
  ]);
  if (!report) {
    const unavailable = emptyReport(period, pricing);
    unavailable.notes.push('집계를 읽지 못했습니다. DB 연결과 008 마이그레이션 적용 여부를 확인해 주세요.');
    return reply({ ...unavailable, dependencies });
  }
  return reply({ ...report, dependencies });
}
