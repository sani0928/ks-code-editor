import * as cheerio from 'cheerio';
import { escapeHtml, convertTierLevel, getTierColor } from '../../../lib/utils.js';
import { getBojProblem, getSolvedAcTags } from '../../../lib/solvedAc.js';
import { recordEvent } from '../../../lib/monitoringEvents.js';

const problemTags = new Set('p div span br hr h2 h3 h4 b i strong em u s code pre blockquote ul ol li dl dt dd table thead tbody tfoot tr th td sup sub img a figure figcaption'.split(' '));
const problemAttributes = new Set(['alt', 'title', 'width', 'height', 'colspan', 'rowspan', 'start']);

export async function POST(request) {
  let started;
  let elapsedMs;
  let success = false;
  try {
    const payload = await request.json().catch(() => null);
    const value = payload?.problemId;
    const problemId = typeof value === 'number' || typeof value === 'string' ? String(value).trim() : '';
    if (!/^[1-9]\d{0,8}$/.test(problemId)) {
      return Response.json({ error: '올바른 백준 문제 번호를 입력하세요.' }, { status: 400 });
    }

    const url = `https://www.acmicpc.net/problem/${problemId}`;
    started = performance.now();
    const [response, solvedProblem, catalog] = await Promise.all([
      fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        },
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
      }),
      getBojProblem(problemId, request.signal),
      getSolvedAcTags(),
    ]);
    if (!response.ok) {
      const notFound = response.status === 404;
      return Response.json({
        error: notFound ? '해당 백준 문제를 찾지 못했습니다.' : '백준 문제 서버가 응답하지 않습니다.',
      }, { status: notFound ? 404 : 502 });
    }
    const level = solvedProblem?.level;
    const tier = Number.isInteger(level) && level > 0 && level <= 30 ? convertTierLevel(level) : null;
    const contests = (Array.isArray(solvedProblem?.contests) ? solvedProblem.contests : [])
      .map(contest => contest?.name).filter(name => typeof name === 'string' && name.trim()).slice(0, 5);
    const tags = (Array.isArray(solvedProblem?.tags) ? solvedProblem.tags : [])
      .filter(tag => !tag?.isMeta && typeof tag?.key === 'string').map(tag => catalog.get(tag.key) ?? tag.key).slice(0, 15);
    const solvedCount = Number.isSafeInteger(solvedProblem?.solvedUserCount) && solvedProblem.solvedUserCount >= 0
      ? solvedProblem.solvedUserCount.toLocaleString('ko-KR') : null;
    const html = await response.text();
    elapsedMs = performance.now() - started;
    const $ = cheerio.load(html);

    // 문제 정보 추출
    const title = $('#problem_title').text().trim();
    if (!title || !$('#problem_description').length) {
      return Response.json({ error: '백준 문제 페이지 형식을 확인할 수 없습니다.' }, { status: 502 });
    }
    
    // 문제 통계 정보 추출
    const problemInfo = {
      timeLimit: null,
      memoryLimit: null,
      submissions: null,
      correctAnswers: null,
      correctUsers: null,
      correctRate: null
    };
    
    const infoTable = $('#problem_title').closest('div').nextAll('table').first();
    const tableToUse = infoTable.length > 0 ? infoTable : $('table').first();
    
    if (tableToUse.length > 0) {
      const rows = tableToUse.find('tr');
      
      if (rows.length >= 2) {
        const headerRow = rows.eq(0);
        const headers = headerRow.find('th, td').map((i, el) => $(el).text().trim()).get();
        
        const dataRow = rows.eq(1);
        const values = dataRow.find('td').map((i, el) => $(el).text().trim()).get();
        
        headers.forEach((header, index) => {
          if (index < values.length) {
            const value = values[index];
            const headerLower = header.toLowerCase();
            
            if (headerLower.includes('시간') || headerLower.includes('time')) {
              problemInfo.timeLimit = value;
            } else if (headerLower.includes('메모리') || headerLower.includes('memory')) {
              problemInfo.memoryLimit = value;
            } else if (headerLower.includes('제출') || headerLower.includes('submission')) {
              problemInfo.submissions = value;
            } else if ((headerLower.includes('정답') || headerLower.includes('correct')) && 
                       !headerLower.includes('비율') && !headerLower.includes('rate') && 
                       !headerLower.includes('맞힌') && !headerLower.includes('맞은') &&
                       !headerLower.includes('people')) {
              problemInfo.correctAnswers = value;
            } else if (headerLower.includes('맞힌 사람') || headerLower.includes('맞은 사람') || 
                       (headerLower.includes('people') && headerLower.includes('right'))) {
              problemInfo.correctUsers = value;
            } else if (headerLower.includes('정답 비율') || headerLower.includes('rate') || 
                       headerLower.includes('정답률')) {
              problemInfo.correctRate = value;
            }
          }
        });
      }
    }
    
    const cleanFragment = (fragment) => {
      const $fragment = cheerio.load(fragment, {}, false);
      $fragment('script, style, iframe, object, embed, form, template, svg, math, link, meta').remove();
      for (const element of $fragment('*').toArray()) {
        const tag = element.tagName;
        const node = $fragment(element);
        if (!problemTags.has(tag)) {
          node.replaceWith(node.contents());
          continue;
        }
        for (const name of Object.keys(element.attribs)) {
          const urlAttribute = tag === 'img' && name === 'src' || tag === 'a' && name === 'href';
          if (urlAttribute) {
            try {
              const link = new URL(element.attribs[name], response.url || url);
              if (link.protocol !== 'https:' && link.protocol !== 'http:') throw new Error('Unsupported URL');
              node.attr(name, link.href);
            } catch {
              node.removeAttr(name);
            }
          } else if (!problemAttributes.has(name)) {
            node.removeAttr(name);
          }
        }
      }
      return $fragment.html();
    };
    const problemDescription = cleanFragment($('#problem_description').html() || '');
    const inputDescription = cleanFragment($('#problem_input').html() || '');
    const outputDescription = cleanFragment($('#problem_output').html() || '');
    const sectionText = (html) => {
      const section = cheerio.load(html, {}, false);
      section('img').each((_, element) => {
        const label = section(element).attr('alt')?.trim() || section(element).attr('title')?.trim();
        section(element).replaceWith(label ? ` ${escapeHtml(label)} ` : ' ');
      });
      return section.root().text().trim();
    };

    // 예제 입력/출력 추출
    const sampleInputs = [];
    const sampleOutputs = [];

    const cleanText = (text) => text.replace(/\r\n?/g, '\n');

    $('pre[id^="sample-input"]').each((i, elem) => {
      sampleInputs.push(cleanText($(elem).text()));
    });
    $('pre[id^="sample-output"]').each((i, elem) => {
      sampleOutputs.push(cleanText($(elem).text()));
    });

    if (sampleInputs.length === 0) {
      $('pre.sampledata').each((i, elem) => {
        const text = cleanText($(elem).text());
        if (i % 2 === 0) {
          sampleInputs.push(text);
        } else {
          sampleOutputs.push(text);
        }
      });
    }



    // problem.html 내용 생성 (HTML 형식 - 이미지 포함)
    let problemHtml = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>문제 ${problemId}: ${escapeHtml(title || '제목 없음')}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      line-height: 1.6;
      max-width: 1200px;
      margin: 0 auto;
      padding: 20px;
      background-color: var(--color-bg-main, #1e1e1e);
      color: var(--color-text-primary, #cccccc);
    }
    h1 {
      color: var(--color-button-secondary-bg, #2d8474);
      border-bottom: 2px solid var(--color-border-default, #3e3e42);
      padding-bottom: 10px;
    }
    h2 {
      color: var(--color-button-secondary-bg, #2d8474);
      margin-top: 30px;
      border-bottom: 1px solid var(--color-border-default, #3e3e42);
      padding-bottom: 5px;
    }
    h3 {
      color: var(--color-text-primary, #cccccc);
      margin-top: 20px;
    }
    .tier {
      display: inline-block;
      color: var(--color-text-button, #ffffff);
      padding: 4px 12px;
      border-radius: 4px;
      font-size: 14px;
      margin-bottom: 20px;
      font-weight: 600;
    }
    pre {
      background-color: var(--color-bg-sidebar, #252526);
      padding: 15px;
      border-radius: 5px;
      overflow-x: auto;
      border: 1px solid var(--color-border-default, #3e3e42);
      margin: 0;
    }
    pre code {
      background-color: transparent;
      padding: 0;
      border-radius: 0;
      font-family: 'Consolas', 'Courier New', monospace;
      color: var(--color-text-primary, #cccccc);
    }
    code {
      background-color: var(--color-bg-sidebar, #252526);
      padding: 2px 6px;
      border-radius: 3px;
      font-family: 'Consolas', 'Courier New', monospace;
      color: var(--color-text-primary, #cccccc);
    }
    img {
      max-width: 100%;
      height: auto;
      margin: 10px 0;
      border: 1px solid var(--color-border-default, #3e3e42);
      border-radius: 5px;
    }
    hr {
      border: none;
      border-top: 1px solid var(--color-border-default, #3e3e42);
      margin: 30px 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 20px 0;
      background-color: var(--color-bg-sidebar, #252526);
      border: 1px solid var(--color-border-default, #3e3e42);
      border-radius: 5px;
    }
    thead {
      background-color: var(--color-bg-header, #2d2d30);
    }
    th {
      padding: 10px;
      text-align: left;
      border: 1px solid var(--color-border-default, #3e3e42);
      color: var(--color-text-primary, #cccccc);
    }
    td {
      padding: 10px;
      border: 1px solid var(--color-border-default, #3e3e42);
      color: var(--color-text-primary, #cccccc);
    }
  </style>
</head>
<body>
  <h1><a href="${url}">문제 ${problemId}: ${escapeHtml(title || '제목 없음')}</a></h1>
  ${tier ? `<div class="tier" style="background-color: ${getTierColor(tier)};">${escapeHtml(tier)}</div>` : ''}
  ${solvedCount !== null ? `<p>solved.ac 해결자 ${solvedCount}명</p>` : ''}
  ${contests.length ? `<p>출처 · ${contests.map(escapeHtml).join(' · ')}</p>` : ''}
  ${tags.length ? `<details><summary>알고리즘 분류 보기</summary><p>${tags.map(escapeHtml).join(' · ')}</p></details>` : ''}
  
  ${(problemInfo.timeLimit || problemInfo.memoryLimit || problemInfo.submissions || 
      problemInfo.correctAnswers || problemInfo.correctUsers || problemInfo.correctRate) ? `
  <table style="width: 100%; border-collapse: collapse; margin: 20px 0; background-color: var(--color-bg-sidebar, #252526); border: 1px solid var(--color-border-default, #3e3e42); border-radius: 5px;">
    <thead>
      <tr style="background-color: var(--color-bg-header, #2d2d30);">
        <th style="padding: 12px 15px; text-align: left; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-weight: 600; font-size: 14px;">시간 제한</th>
        <th style="padding: 12px 15px; text-align: left; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-weight: 600; font-size: 14px;">메모리 제한</th>
        <th style="padding: 12px 15px; text-align: left; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-weight: 600; font-size: 14px;">제출</th>
        <th style="padding: 12px 15px; text-align: left; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-weight: 600; font-size: 14px;">정답</th>
        <th style="padding: 12px 15px; text-align: left; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-weight: 600; font-size: 14px;">맞힌 사람</th>
        <th style="padding: 12px 15px; text-align: left; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-weight: 600; font-size: 14px;">정답 비율</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding: 12px 15px; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-size: 14px; font-weight: 500;">${problemInfo.timeLimit ? escapeHtml(problemInfo.timeLimit) : '-'}</td>
        <td style="padding: 12px 15px; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-size: 14px; font-weight: 500;">${problemInfo.memoryLimit ? escapeHtml(problemInfo.memoryLimit) : '-'}</td>
        <td style="padding: 12px 15px; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-size: 14px; font-weight: 500;">${problemInfo.submissions ? escapeHtml(problemInfo.submissions) : '-'}</td>
        <td style="padding: 12px 15px; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-size: 14px; font-weight: 500;">${problemInfo.correctAnswers ? escapeHtml(problemInfo.correctAnswers) : '-'}</td>
        <td style="padding: 12px 15px; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-size: 14px; font-weight: 500;">${problemInfo.correctUsers ? escapeHtml(problemInfo.correctUsers) : '-'}</td>
        <td style="padding: 12px 15px; border: 1px solid var(--color-border-default, #3e3e42); color: var(--color-text-primary, #cccccc); font-size: 14px; font-weight: 500;">${problemInfo.correctRate ? escapeHtml(problemInfo.correctRate) : '-'}</td>
      </tr>
    </tbody>
  </table>
  ` : ''}
  
  <hr>`;

    if (problemDescription) {
      problemHtml += `\n  <h2>문제 설명</h2>\n  <div>${problemDescription}</div>\n`;
    }

    if (inputDescription) {
      problemHtml += `\n  <h2>입력</h2>\n  <div>${inputDescription}</div>\n`;
    }

    if (outputDescription) {
      problemHtml += `\n  <h2>출력</h2>\n  <div>${outputDescription}</div>\n`;
    }

    // 예제 입력과 출력을 번갈아가면서 표시
    const maxExamples = Math.max(sampleInputs.length, sampleOutputs.length);
    if (maxExamples > 0) {
      for (let i = 0; i < maxExamples; i++) {
        problemHtml += `\n  <h2>예제 ${i + 1}</h2>\n`;
        
        if (i < sampleInputs.length) {
          problemHtml += `\n  <h3>예제 입력 ${i + 1}</h3>\n<pre><code>${escapeHtml(sampleInputs[i])}</code></pre>\n`;
        }
        
        if (i < sampleOutputs.length) {
          problemHtml += `\n  <h3>예제 출력 ${i + 1}</h3>\n<pre><code>${escapeHtml(sampleOutputs[i])}</code></pre>\n`;
        }
      }
    }

    problemHtml += `\n</body>\n</html>`;

    const result = Response.json({
      success: true,
      problemHtml: problemHtml,
      problemInfo: {
        problemId,
        title,
        tags,
        tier,
        problemDescription,
        inputDescription,
        outputDescription,
        problemText: sectionText(problemDescription),
        inputText: sectionText(inputDescription),
        outputText: sectionText(outputDescription),
        sampleInputs,
        sampleOutputs,
        statistics: problemInfo
      }
    });

    success = true;
    return result;
  } catch {
    return Response.json(
      { error: '백준 문제를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 502 }
    );
  } finally {
    if (started != null) await recordEvent({
      feature: 'problem', outcome: request.signal.aborted ? 'cancelled' : success ? 'success' : 'failed',
      elapsedMs: elapsedMs ?? performance.now() - started,
    });
  }
}

