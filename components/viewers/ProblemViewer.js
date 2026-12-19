'use client';

import { useEffect, useRef } from 'react';
import renderMathInElement from 'katex/contrib/auto-render';
import { themeTemplates } from '../../constants/skeletonCode';
import { resolveTheme } from '../../lib/theme';
import { renderHtmlPreview } from '../../lib/htmlPreview';
import { problemImages } from '../../lib/problemImages';
import { useProblemSolveStatus } from './ProblemSolveStatus';

// Apply the same layout to saved HTML and new problems without changing the source.
function renderProblemContent(body, status) {
  const heading = body.querySelector(':scope > h1');
  if (heading && status) {
    const badge = document.createElement('span');
    badge.className = 'my-solve-status';
    badge.dataset.solved = String(status === '해결');
    badge.textContent = status === '해결' ? '✓ 해결' : status;
    badge.title = 'solved.ac 내 풀이 기록';
    heading.append(badge);
  }
  const table = body.querySelector(':scope > table');
  const [time, memory, submissions] = Array.from(table?.rows[0]?.cells ?? [], cell => cell.textContent.trim());
  if (heading && time === '시간 제한' && memory === '메모리 제한' && submissions === '제출' && table.rows[1]) {
    const limits = document.createElement('div');
    limits.className = 'problem-limits';
    for (const [index, name] of [time, memory].entries()) {
      const value = document.createElement('span');
      value.textContent = name + ' ' + (table.rows[1].cells[index]?.textContent.trim() || '미확인');
      limits.append(value);
    }
    const tier = body.querySelector(':scope > .tier');
    (tier ?? heading).after(limits);
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = '제출 통계 보기';
    table.replaceWith(details);
    details.append(summary, table);
    table.style.whiteSpace = 'nowrap';
    const count = Array.from(body.children).find(el => el.tagName === 'P' && el.textContent.startsWith('solved.ac 해결자'));
    if (count) summary.after(count);
  }
  for (const item of body.querySelectorAll('table')) {
    const scroll = document.createElement('div');
    scroll.style.overflowX = 'auto';
    scroll.tabIndex = 0;
    item.replaceWith(scroll);
    scroll.append(item);
  }

  for (const image of body.querySelectorAll('img')) {
    const source = image.getAttribute('src')?.trim();
    if (source && /^(?:http:\/\/|\/)/i.test(source)) {
      const url = URL.parse(source, 'https://www.acmicpc.net');
      if (url?.protocol === 'http:') url.protocol = 'https:';
      const [asset] = url ? problemImages([{ url: url.href }]) : [];
      if (asset) image.setAttribute('src', asset.url);
    }
    const label = image.getAttribute('alt')?.trim() || image.getAttribute('title')?.trim();
    if (!image.getAttribute('src') && label) image.replaceWith(label);
  }

  renderMathInElement(body, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\(', right: '\\)', display: false },
      { left: '\\[', right: '\\]', display: true },
    ],
    output: 'mathml',
    trust: false,
    maxExpand: 500,
    maxSize: 25,
    errorCallback: () => {},
  });
}

/**
 * CSS 변수를 :root 스타일 문자열로 변환
 */
const getCSSVariablesStyle = (themeMode, css) => {
  let cssToParse = css;
  
  // CSS가 없거나 themeMode에 따라 기본 테마 템플릿 사용
  if (!cssToParse || themeMode === 'dark' || themeMode === 'light') {
    cssToParse = themeTemplates[themeMode] || themeTemplates.dark;
  }
  
  const { variables } = resolveTheme(cssToParse);
  
  // CSS 변수를 :root 스타일로 변환
  const variableDeclarations = Object.entries(variables)
    .map(([key, value]) => `      --${key}: ${value};`)
    .join('\n');
  
  return `:root {\n${variableDeclarations}\n    }`;
};

/**
 * 문제 HTML 미리보기 컴포넌트
 */
export default function ProblemViewer({ html, css, problemNumber, memberId, visible, themeMode = 'dark' }) {
  const status = useProblemSolveStatus(problemNumber, memberId, visible);
  const containerRef = useRef(null);


  // 기본 스타일 리셋 및 개선
  const getBaseStyles = () => {
    return `
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      :host {
        display: block;
        width: 100%;
        height: 100%;
        overflow: hidden;
      }
      
      .html-preview-container {
        width: 100%;
        min-height: 100%;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
        font-size: 14px;
        line-height: 1.8;
        color: var(--color-text-primary, #cccccc);
        background-color: var(--color-bg-main, #1e1e1e);
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        box-sizing: border-box;
        letter-spacing: 0.01em;
      }
      
      /* body 스타일을 컨테이너에 적용 */
      body {
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
        font-size: 14px;
        line-height: 1.8;
        color: var(--color-text-primary, #cccccc);
        background-color: var(--color-bg-main, #1e1e1e);
        letter-spacing: 0.01em;
      }
      
      /* 스크롤바 스타일 */
      ::-webkit-scrollbar {
        width: 10px;
        height: 10px;
      }
      
      ::-webkit-scrollbar-track {
        background: var(--color-scrollbar-track, var(--color-bg-sidebar, #252526));
      }
      
      ::-webkit-scrollbar-thumb {
        background: var(--color-scrollbar-thumb, #424242);
        border-radius: 5px;
      }
      
      ::-webkit-scrollbar-thumb:hover {
        background: var(--color-scrollbar-thumb-hover, color-mix(in srgb, var(--color-scrollbar-thumb) 80%, var(--color-text-primary)));
      }
      
      /* 기본 링크 스타일 */
      a {
        color: inherit;
        text-decoration: underline;
        text-underline-offset: .2em;
      }
      
      a:hover {
        text-decoration: underline;
      }
      
      /* 기본 제목 스타일 */
      h1 {
        font-size: 1.8em;
        margin-top: 0;
        margin-bottom: 0.8em;
        font-weight: 700;
        line-height: 1.3;
        color: var(--color-text-primary, #ffffff);
        letter-spacing: -0.02em;
      }
      
      /* h1 내부 링크 스타일 */
      h1 a {
        color: inherit;
        text-decoration: none;
        transition: opacity 0.2s;
      }
      
      h1 a:hover {
        opacity: 0.8;
      }
      
      h2 {
        font-size: 1.5em;
        margin-top: 1.2em;
        margin-bottom: 0.7em;
        font-weight: 600;
        line-height: 1.3;
        color: var(--color-text-primary, #f0f0f0);
        letter-spacing: -0.01em;
      }
      
      h3 {
        font-size: 1.3em;
        margin-top: 1em;
        margin-bottom: 0.6em;
        font-weight: 600;
        line-height: 1.4;
        color: var(--color-text-primary, #f0f0f0);
      }
      
      h4, h5, h6 {
        font-size: 1.1em;
        margin-top: 0.8em;
        margin-bottom: 0.5em;
        font-weight: 600;
        line-height: 1.4;
        color: var(--color-text-primary, #e8e8e8);
      }
      
      /* 기본 문단 스타일 */
      p {
        margin-bottom: 1.2em;
        line-height: 1.8;
        color: var(--color-text-primary, #cccccc);
      }
      
      /* 리스트 스타일 */
      ul, ol {
        margin-bottom: 1.2em;
        padding-left: 1.5em;
        line-height: 1.8;
      }
      
      li {
        margin-bottom: 0.5em;
        color: var(--color-text-primary, #cccccc);
      }
      
      /* 테이블 스타일 */
      table {
        width: 100%;
        border-collapse: collapse;
        margin: 1.2em 0;
        font-size: 0.95em;
      }
      
      th, td {
        padding: 0.6em 0.8em;
        border: 1px solid var(--color-border-default, #3e3e42);
        text-align: left;
      }
      
      th {
        background-color: var(--color-bg-header, #2d2d30);
        font-weight: 600;
        color: var(--color-text-primary, #ffffff);
      }
      
      td {
        background-color: var(--color-bg-sidebar, #252526);
        color: var(--color-text-primary, #cccccc);
      }
      
      /* 코드 블록 스타일 */
      pre {
        background-color: var(--color-bg-sidebar, #252526);
        padding: 16px;
        border-radius: 6px;
        overflow-x: auto;
        border: 1px solid var(--color-border-default, #3e3e42);
        margin: 1.2em 0;
        line-height: 1.6;
        font-size: 0.9em;
      }
      
      code {
        font-family: 'Consolas', 'Courier New', 'Monaco', monospace;
        font-size: 0.9em;
        color: var(--color-text-primary, #cccccc);
        background-color: var(--color-bg-sidebar, #252526);
        padding: 2px 6px;
        border-radius: 3px;
      }
      
      pre code {
        background-color: transparent;
        padding: 0;
        border: none;
        color: var(--color-text-primary, #cccccc);
        font-size: 0.9em;
        line-height: 1.6;
      }
      
      /* 인라인 코드 스타일 */
      p code, li code, td code {
        font-size: 0.9em;
        padding: 2px 6px;
        background-color: var(--color-bg-sidebar, #252526);
        border-radius: 3px;
      }

      img { max-width: 100%; height: auto; }
    `;
  };

  useEffect(() => {
    if (!containerRef.current) return;

    // CSS 변수 주입
    const cssVariablesStyle = getCSSVariablesStyle(themeMode, css);
    
    // 모든 CSS 통합
    const baseStyles = getBaseStyles();
    const containerStyles = `
      .html-preview-container {
        padding: 24px;
        padding-right: 32px;
        width: 100%;
        min-height: 100%;
        box-sizing: border-box;
        max-width: 100%;
      }
      
      /* Saved problem HTML has unlayered heading rules using button backgrounds. */
      .html-preview-container > :is(h1, h2, h3) {
        color: ${themeMode === 'dark' ? '#ededee' : themeMode === 'light' ? '#171a20' : 'var(--color-text-primary)'} !important;
      }
      .html-preview-container h1 { overflow-wrap: anywhere; word-break: keep-all; }
      .my-solve-status {
        display: inline-block; vertical-align: middle; margin-inline-start: .6rem;
        font: 600 13px/1.6 sans-serif; padding: 0 .55rem; border-radius: 1rem;
        background: color-mix(in srgb, currentColor 12%, transparent); white-space: nowrap;
      }
      .my-solve-status[data-solved="true"] { color: ${themeMode === 'light' ? '#08734c' : '#63dfa9'}; }
      .problem-limits { display: flex; flex-wrap: wrap; gap: .25rem 1rem; font-weight: 600; margin-bottom: .75rem; }
      .html-preview-container summary { cursor: pointer; padding: .3rem 0; }
      .html-preview-container :is(.katex-display, pre) { max-width: 100%; overflow-x: auto; }
      @media (max-width: 540px) {
        .html-preview-container { padding: 14px !important; }
        .html-preview-container h1 { font-size: 1.35rem; }
        .html-preview-container .tier { margin-bottom: .5rem; }
      }

      /* 텍스트 선택 시 색상 */
      ::selection {
        background-color: var(--color-button-primary-bg, #34669d);
        color: var(--color-text-button, #ffffff);
        opacity: 0.6;
      }
      
      ::-moz-selection {
        background-color: var(--color-button-primary-bg, #34669d);
        color: var(--color-text-button, #ffffff);
        opacity: 0.6;
      }
    `;
    const allCSS = [cssVariablesStyle, baseStyles, containerStyles].join('\n');
    renderHtmlPreview(containerRef.current, allCSS, html || '', problemNumber ? `문제 ${problemNumber}` : '문제 미리보기',
      body => renderProblemContent(body, status));
  }, [html, css, problemNumber, themeMode, status]);

  return (
    <div 
      ref={containerRef}
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        overflow: 'auto',
        backgroundColor: 'var(--color-bg-main)',
        boxSizing: 'border-box'
      }}
    />
  );
}

