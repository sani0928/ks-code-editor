import DOMPurify from 'dompurify';

export function renderHtmlPreview(shadowRoot, css, content) {
  const style = document.createElement('style');
  style.textContent = css;
  const preview = document.createElement('div');
  preview.className = 'html-preview-container';
  preview.append(DOMPurify.sanitize(content, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['style', 'srcset', 'ping'],
    RETURN_DOM_FRAGMENT: true,
  }));
  for (const link of preview.querySelectorAll('a[href]')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  shadowRoot.replaceChildren(style, preview);
}
