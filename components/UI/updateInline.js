// Only format the inline syntax used in release notes. All other text stays escaped.
export function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^\s)]+\))/g).map((part, index) => {
    if (index % 2 === 0) return part;
    if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    const end = part.indexOf('](');
    return <a key={index} href={part.slice(end + 2, -1).replace(/^https:\/\/(?:www\.)?ks-code-editor\.com\/$/, "/")} target="_blank" rel="noopener noreferrer">{part.slice(1, end)}</a>;
  });
}
