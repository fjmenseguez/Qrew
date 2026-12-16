import { useEffect, useRef } from 'react';
import { Bold, Heading3, Italic, Link2, List, ListOrdered } from 'lucide-react';

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'h2',
  'h3',
  'ul',
  'ol',
  'li',
  'a',
  'blockquote',
]);

export function sanitizeHtml(raw: string | null | undefined): string {
  if (!raw) {
    return '';
  }
  const cleaned = raw
    .replace(/<(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed)[^>]*\/?>/gi, '')
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (match, tagName: string, attrs: string) => {
      const tag = tagName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        return '';
      }
      if (match.startsWith('</')) {
        return `</${tag}>`;
      }
      if (tag === 'a') {
        const hrefMatch = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
        const rawHref = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '').trim();
        if (/^https?:\/\//i.test(rawHref) || /^mailto:/i.test(rawHref)) {
          return `<a href="${rawHref.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer" class="text-brand underline">`;
        }
        return '<a>';
      }
      return tag === 'br' ? '<br />' : `<${tag}>`;
    });
  return cleaned;
}

interface RichTextEditorProps {
  value: string;
  onChange: (nextHtml: string) => void;
  placeholder?: string;
}

export function RichTextEditor({ value, onChange, placeholder }: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastHtmlRef = useRef<string>(value);

  useEffect(() => {
    if (editorRef.current && value !== lastHtmlRef.current) {
      editorRef.current.innerHTML = sanitizeHtml(value);
      lastHtmlRef.current = value;
    }
  }, [value]);

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML === '' && value) {
      editorRef.current.innerHTML = sanitizeHtml(value);
      lastHtmlRef.current = value;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function exec(command: string, arg?: string) {
    editorRef.current?.focus();
    document.execCommand(command, false, arg);
    sync();
  }

  function sync() {
    if (!editorRef.current) {
      return;
    }
    const html = sanitizeHtml(editorRef.current.innerHTML);
    lastHtmlRef.current = html;
    onChange(html);
  }

  function onLink() {
    const url = window.prompt('Enter link URL (https://…):');
    if (url && /^https?:\/\//i.test(url.trim())) {
      exec('createLink', url.trim());
    }
  }

  return (
    <div className="overflow-hidden rounded-[12px] border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-1 border-b border-border bg-muted/40 px-2 py-1.5">
        <button
          type="button"
          onClick={() => exec('bold')}
          title="Bold"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-fg-secondary hover:bg-muted hover:text-fg"
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => exec('italic')}
          title="Italic"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-fg-secondary hover:bg-muted hover:text-fg"
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => exec('formatBlock', 'h3')}
          title="Section heading"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-fg-secondary hover:bg-muted hover:text-fg"
        >
          <Heading3 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => exec('insertUnorderedList')}
          title="Bullet list"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-fg-secondary hover:bg-muted hover:text-fg"
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => exec('insertOrderedList')}
          title="Numbered list"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-fg-secondary hover:bg-muted hover:text-fg"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onLink}
          title="Insert link"
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-fg-secondary hover:bg-muted hover:text-fg"
        >
          <Link2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={sync}
        data-placeholder={placeholder ?? 'Write job description…'}
        className="min-h-[140px] px-3 py-2.5 text-[14px] text-fg focus:outline-none [&_h3]:mt-2 [&_h3]:text-[15px] [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-5"
      />
    </div>
  );
}
