import { Fragment, type ReactNode } from 'react';

export interface BulletinClassNames {
  h3?: string;
  p?: string;
  ul?: string;
  li?: string;
  strong?: string;
  em?: string;
}

interface LooseNode {
  type?: unknown;
  text?: unknown;
  content?: unknown;
  marks?: unknown;
}

function asNode(value: unknown): LooseNode | null {
  return value !== null && typeof value === 'object' ? (value as LooseNode) : null;
}

function childNodes(node: LooseNode): LooseNode[] {
  if (!Array.isArray(node.content)) return [];
  return node.content.map(asNode).filter((child): child is LooseNode => child !== null);
}

function hasText(node: LooseNode): boolean {
  return childNodes(node).some((child) => child.type === 'text' && typeof child.text === 'string' && child.text !== '');
}

function renderInline(node: LooseNode, key: number, cls: BulletinClassNames): ReactNode {
  if (node.type !== 'text' || typeof node.text !== 'string') return null;
  let out: ReactNode = node.text;
  const marks = Array.isArray(node.marks) ? node.marks : [];
  for (const mark of marks) {
    const type = asNode(mark)?.type;
    if (type === 'bold') out = <strong className={cls.strong}>{out}</strong>;
    else if (type === 'italic') out = <em className={cls.em}>{out}</em>;
    // Jede andere Mark wird bewusst verworfen (nur der Text bleibt).
  }
  return <Fragment key={key}>{out}</Fragment>;
}

function renderInlineChildren(node: LooseNode, cls: BulletinClassNames): ReactNode[] {
  return childNodes(node).map((child, index) => renderInline(child, index, cls));
}

function renderList(node: LooseNode, key: number, cls: BulletinClassNames): ReactNode {
  return (
    <ul key={key} className={cls.ul}>
      {childNodes(node)
        .filter((item) => item.type === 'listItem')
        .map((item, index) => (
          <li key={index} className={cls.li}>
            {childNodes(item).map((child, childIndex) => {
              if (child.type === 'paragraph') return <Fragment key={childIndex}>{renderInlineChildren(child, cls)}</Fragment>;
              if (child.type === 'bulletList') return renderList(child, childIndex, cls);
              return null;
            })}
          </li>
        ))}
    </ul>
  );
}

function renderBlock(node: LooseNode, key: number, cls: BulletinClassNames): ReactNode {
  switch (node.type) {
    case 'heading':
      return hasText(node) ? (
        <h3 key={key} className={cls.h3}>
          {renderInlineChildren(node, cls)}
        </h3>
      ) : null;
    case 'paragraph':
      return hasText(node) ? (
        <p key={key} className={cls.p}>
          {renderInlineChildren(node, cls)}
        </p>
      ) : null;
    case 'bulletList':
      return renderList(node, key, cls);
    default:
      // Unbekannte Knoten (Bild, Script, ...) werden ignoriert, nie als HTML ausgegeben.
      return null;
  }
}

/**
 * Übersetzt ein (bereits per bulletin-doc.ts validiertes) Brett-Dokument in React-Elemente. Es gibt keinen
 * HTML-String und kein dangerouslySetInnerHTML: nur die Allowlist unten wird zu Elementen, alles andere fällt weg.
 */
export function renderBulletinDoc(doc: unknown, classNames: BulletinClassNames = {}): ReactNode[] {
  const root = asNode(doc);
  if (!root || root.type !== 'doc') return [];
  return childNodes(root).map((node, index) => renderBlock(node, index, classNames));
}
