import { isValidElement, type ReactNode } from 'react';

// Highlighted code arrives as nested <span> elements, so String(children)
// would give "[object Object]". Walk the tree and collect the text instead.
export function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}
