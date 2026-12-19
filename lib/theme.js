/**
 * 테마 관리 유틸리티
 */

import { previousPalette, solvedAcLoginColors, themeFile, themeTemplates } from '../constants/skeletonCode.js';
import { legacyOverrides, previewOverrides } from './legacyTheme.js';
import { loadLastKnownTheme } from './storage.js';

/**
 * CSS 내용에서 CSS 변수 값만 추출 (주석 제거)
 * @param {string} cssContent - CSS 내용
 * @returns {Object} CSS 변수 객체
 */
export function extractCSSVariables(cssContent) {
  if (!cssContent) return {};
  
  // :root 블록 찾기
  const rootBlockMatch = cssContent.match(/:root\s*\{([^}]+)\}/s);
  if (!rootBlockMatch) {
    return {};
  }

  const rootContent = rootBlockMatch[1];
  
  // 주석 제거 (/* ... */ 형식)
  const withoutComments = rootContent.replace(/\/\*[\s\S]*?\*\//g, '');
  
  // CSS 변수 파싱 (--변수명: 값; 형식)
  const variableRegex = /--([\w-]+)\s*:[ \t]*([^;\r\n]+);/g;
  let match;
  const variables = {};
  
  while ((match = variableRegex.exec(withoutComments)) !== null) {
    const variableName = match[1].trim();
    const variableValue = match[2].trim();
    variables[variableName] = variableValue;
  }
  
  return variables;
}

const defaults = Object.fromEntries(Object.entries(themeTemplates).map(([mode, css]) =>
  [mode, extractCSSVariables(css)]));
const modes = ['dark', 'light'];
const palettes = Object.fromEntries(modes.map(mode => {
  const old = previousPalette[mode];
  return [mode, [defaults[mode], old, { ...old, ...legacyOverrides[mode] }, { ...old, ...previewOverrides[mode] }]];
}));

function matchMode(values) {
  for (const mode of modes) {
    if (palettes[mode].some(palette => {
      const current = palette === defaults[mode] ? values : { ...solvedAcLoginColors[mode], ...values };
      return Object.keys(current).length === Object.keys(palette).length
        && Object.entries(palette).every(([key, value]) => current[key] === value);
    })) return mode;
  }
  return 'custom';
}

const customTitle = /^\s*\/\* KS Code Editor · Custom \((Dark|Light)\) \*\//;

export function detectThemeMode(cssContent) {
  if (customTitle.test(cssContent)) return 'custom';
  return matchMode(extractCSSVariables(cssContent));
}

function hex(value) {
  if (/^#[\da-f]{6}$/i.test(value)) return value.toLowerCase();
  if (/^#[\da-f]{3}$/i.test(value)) return '#' + [...value.slice(1)].map(c => c + c).join('').toLowerCase();
  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(value)?.slice(1).map(Number);
  if (rgb?.every(n => n <= 255)) return '#' + rgb.map(n => n.toString(16).padStart(2, '0')).join('');
}

function pixels(value, min, max, fallback) {
  if (!/^\d{1,4}px$/.test(value)) return fallback;
  return Math.max(min, Math.min(max, parseInt(value, 10))) + 'px';
}

function themeValues(values, mode) {
  const base = defaults[mode];
  const result = { ...base };
  for (const [key, value] of Object.entries(values)) {
    if (key === 'editor-font-size') result[key] = pixels(value, 10, 32, base[key]);
    else if (key === 'editor-line-height') result[key] = pixels(value, 14, 64, base[key]);
    else if (key === 'editor-font-family') {
      if (value.length <= 160 && value.split(',').every(font =>
        /^(?:'[\p{L}\d _-]+'|"[\p{L}\d _-]+"|[\p{L}_-][\p{L}\d _-]*)$/u.test(font.trim()))) result[key] = value;
    } else if (key === 'color-tab-drag-indicator-width') result[key] = pixels(value, 1, 8, '2px');
    else if (key in base || key in previousPalette[mode]) {
      const color = hex(value);
      if (color) result[key] = color;
    } else if (/^[\w-]+$/.test(key) && !/[{};<>]/.test(value)) result[key] = value;
  }
  result['editor-line-height'] = Math.max(parseInt(result['editor-line-height'], 10),
    parseInt(result['editor-font-size'], 10) + 2) + 'px';
  // Older themes derived these colors from the surrounding workspace.
  for (const [key, parent] of Object.entries({
    'editor-cursor-color': 'color-accent-primary', 'editor-line-number': 'color-text-secondary',
    'editor-line-highlight': 'color-bg-header', 'color-bg-output': 'color-bg-main',
    'color-bg-dialog': 'color-bg-main',
  })) if (!(key in values) && parent in values) result[key] = result[parent];
  return result;
}

export function resolveTheme(cssContent) {
  const values = extractCSSVariables(cssContent);
  const mode = customTitle.test(cssContent) ? 'custom' : matchMode(values);
  if (mode !== 'custom') return { mode, variables: defaults[mode] };
  const bg = hex(values['color-bg-main']);
  const base = cssContent?.match(customTitle)?.[1].toLowerCase()
    ?? modes.find(key => palettes[key].some(p => p['color-bg-main'] === bg))
    ?? cssContent?.match(/KS Code Editor · (Dark|Light)/)?.[1].toLowerCase()
    ?? (loadLastKnownTheme() === 'light' ? 'light' : 'dark');
  return { mode: base, variables: themeValues(values, base) };
}

// Format at load/switch boundaries only. Monaco must keep partial edits and undo history intact.
export function editableTheme(source, mode = detectThemeMode(source)) {
  if (mode !== 'custom') return themeTemplates[mode];
  const values = extractCSSVariables(source);
  if (!Object.keys(values).length && source?.trim() && !/:root\s*\{\s*\}/.test(source)) return source;
  const base = resolveTheme(source).mode;
  const fields = Object.keys(defaults[base]);
  const keys = Object.keys(values);
  // Already on the common layout. Keep handwritten comments and original value formatting.
  if (fields.every((key, i) => keys[i] === key) && source.includes('/* 코드 에디터 */')) {
    return source.replace(/^\/\* KS Code Editor · (Dark|Light) \*\//, '/* KS Code Editor · Custom ($1) */');
  }
  const formatted = themeFile(base, values);
  const block = source?.match(/:root\s*\{[^}]*\}/);
  if (!block) return formatted;
  const before = source.slice(0, block.index).trim();
  const after = source.slice(block.index + block[0].length).trim();
  const oldHeader = before.includes('테마 설정 파일') || before.includes('KS Code Editor ·');
  return [formatted, oldHeader ? '' : before, after].filter(Boolean).join('\n\n');
}

export function themeForSwitch(current, next, memberId) {
  const key = 'kscode_custom_theme:' + (memberId == null ? 'guest' : 'member:' + memberId);
  if (next === 'custom') {
    const saved = localStorage.getItem(key);
    if (saved !== null) return editableTheme(saved, 'custom');
    return themeFile(resolveTheme(current).mode, {});
  }
  if (!modes.includes(next)) throw new Error('Unknown theme');
  if (detectThemeMode(current) === 'custom') localStorage.setItem(key, current);
  return themeTemplates[next];
}

export function editorTypography(variables) {
  return {
    fontSize: parseInt(variables['editor-font-size'], 10),
    lineHeight: parseInt(variables['editor-line-height'], 10),
    fontFamily: variables['editor-font-family'],
  };
}

function hoverColor(value, mode) {
  const target = mode === 'dark' ? 255 : 0;
  return '#' + value.slice(1).match(/../g).map(pair =>
    Math.round(parseInt(pair, 16) * .8 + target * .2).toString(16).padStart(2, '0')).join('');
}

let appliedKeys = [];

/**
 * CSS에서 :root 블록의 CSS 변수를 파싱하여 적용
 * @param {string} cssContent - CSS 내용
 */
export function applyCSSVariables(cssContent) {
  if (typeof window === 'undefined') return;
  
  const root = document.documentElement;
  const { variables: colors, mode: themeMode } = resolveTheme(cssContent);
  const variables = {
    ...solvedAcLoginColors[themeMode],
    'color-scrollbar-thumb-hover': hoverColor(colors['color-scrollbar-thumb'], themeMode),
    ...colors,
  };
  root.dataset.ksTheme = themeMode;
  for (const key of appliedKeys) {
    if (!Object.hasOwn(variables, key)) root.style.removeProperty('--' + key);
  }
  appliedKeys = Object.keys(variables);
  for (const key of appliedKeys) root.style.setProperty('--' + key, variables[key]);

  // Monaco Editor 테마 업데이트
  if (window.monaco && variables['color-bg-editor'] && variables['color-text-editor']) {
    try {
      const themeColors = {
        'editor.background': variables['color-bg-editor'],
        'editor.foreground': variables['color-text-editor'],
        'editor.lineHighlightBackground': variables['editor-line-highlight'],
        'editor.selectionBackground': variables['editor-selection-bg'],
        'editorCursor.foreground': variables['editor-cursor-color'],
        'editorWhitespace.foreground': (variables['color-border-default'] || '#3e3e42') + '40',
        'editorIndentGuide.background': (variables['color-border-default'] || '#3e3e42') + '40',
        'editorIndentGuide.activeBackground': variables['color-border-default'] || '#3e3e42',
        'editorLineNumber.foreground': variables['editor-line-number'],
        'editorLineNumber.activeForeground': variables['color-text-primary'] || '#cccccc',
        'editorGutter.background': variables['color-bg-editor'] || '#1e1e1e',
        'editorWidget.background': variables['color-bg-sidebar'] || '#252526',
        'editorWidget.border': variables['color-border-default'] || '#3e3e42',
        'editorSuggestWidget.background': variables['color-bg-sidebar'] || '#252526',
        'editorSuggestWidget.border': variables['color-border-default'] || '#3e3e42',
        'editorSuggestWidget.foreground': variables['color-text-primary'] || '#cccccc',
        'editorSuggestWidget.selectedBackground': variables['color-bg-header'] || '#2d2d30',
        'editorHoverWidget.background': variables['color-bg-sidebar'] || '#252526',
        'editorHoverWidget.border': variables['color-border-default'] || '#3e3e42',
        'input.background': variables['color-bg-input'] || '#1e1e1e',
        'input.border': variables['color-border-input'] || '#3e3e42',
        'input.foreground': variables['color-text-input'] || '#cccccc',
        'inputOption.activeBorder': variables['color-accent-primary'] || '#007acc',
        'dropdown.background': variables['color-bg-sidebar'] || '#252526',
        'dropdown.border': variables['color-border-default'] || '#3e3e42',
        'dropdown.foreground': variables['color-text-primary'] || '#cccccc',
        'list.activeSelectionBackground': variables['color-bg-header'] || '#2d2d30',
        'list.activeSelectionForeground': variables['color-text-primary'] || '#cccccc',
        'list.hoverBackground': variables['color-bg-header'] || '#2d2d30',
        'list.inactiveSelectionBackground': variables['color-bg-header'] || '#2d2d30',
        'scrollbar.shadow': (variables['color-border-default'] || '#3e3e42') + '40',
        'scrollbarSlider.background': variables['color-scrollbar-thumb'] || (variables['color-border-default'] || '#3e3e42') + '80',
        'scrollbarSlider.hoverBackground': variables['color-scrollbar-thumb-hover'] || variables['color-border-default'] || '#3e3e42',
        'scrollbarSlider.activeBackground': variables['color-scrollbar-thumb-hover'] || variables['color-border-default'] || '#3e3e42'
      };
      
      // Light 테마일 때만 연산자 색상 규칙 추가
      const rules = themeMode === 'light' ? [
        // Light 테마: 연산자와 특수 문자를 더 어둡게 설정하여 가독성 향상
        { token: 'operator', foreground: '#000000' },
        { token: 'delimiter', foreground: '#000000' },
        { token: 'delimiter.bracket', foreground: '#000000' },
        { token: 'delimiter.parenthesis', foreground: '#000000' },
        { token: 'delimiter.square', foreground: '#000000' },
        { token: 'delimiter.curly', foreground: '#000000' },
        { token: 'delimiter.angle', foreground: '#000000' },
        { token: 'delimiter.comma', foreground: '#000000' },
        { token: 'delimiter.semicolon', foreground: '#000000' },
        { token: 'delimiter.colon', foreground: '#000000' },
        { token: 'delimiter.dot', foreground: '#000000' },
      ] : [];
      
      // base 테마도 테마 모드에 따라 변경
      const baseTheme = themeMode === 'light' ? 'vs' : 'vs-dark';
      
      window.monaco.editor.defineTheme('custom-theme', {
        base: baseTheme,
        inherit: true,
        rules: rules,
        colors: themeColors
      });
      
      // 모든 에디터 인스턴스에 테마 적용
      if (window.monaco && window.monaco.editor) {
        window.monaco.editor.setTheme('custom-theme');
      }
    } catch (error) {
      console.error('Monaco Editor 테마 업데이트 오류:', error);
    }
  }
}

