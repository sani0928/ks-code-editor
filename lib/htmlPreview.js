import DOMPurify from 'dompurify';

export function renderHtmlPreview(container, css, source, title, transformBody) {
  const html = DOMPurify.sanitize(source, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    USE_PROFILES: { html: true },
    ADD_TAGS: ['style'],
    FORBID_TAGS: ['script', 'form', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
    FORBID_ATTR: ['srcset', 'ping', 'autofocus', 'download'],
  });
  const head = html?.querySelector('head');
  const body = html?.querySelector('body');
  if (!head || !body) {
    container.replaceChildren();
    return;
  }
  body.classList.add('html-preview-container');
  transformBody?.(body);

  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'";
  const viewport = document.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=device-width, initial-scale=1';
  const style = document.createElement('style');
  // Keep workspace defaults below the source document's CSS in the cascade.
  style.textContent = `@layer editor-preview-defaults {\n${css.replace(/<\/style/gi, '<\\/style')}\n}`;
  head.prepend(policy, viewport, style);
  for (const link of body.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href').trim();
    if (href.startsWith('#')) {
      link.target = '_self';
      continue;
    }
    if (!/^https?:\/\//i.test(href)) {
      link.removeAttribute('href');
      continue;
    }
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }

  const frame = document.createElement('iframe');
  frame.title = title;
  frame.className = 'workspace-html-preview';
  frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
  frame.referrerPolicy = 'no-referrer';
  frame.srcdoc = '<!DOCTYPE html>' + html.outerHTML;
  container.replaceChildren(frame);
}
