import React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/atom-one-dark.css';
import { visit } from 'unist-util-visit';
import CodeBlock from './CodeBlock';
import { textOf } from './textOf';

type HastRoot = Parameters<typeof visit>[0];

function rehypeStripHljs() {
  return (tree: HastRoot) => {
    visit(tree, 'element', (node: { tagName?: string; properties?: { className?: unknown } }) => {
      const className = node.properties?.className;
      if (node.tagName === 'code' && Array.isArray(className)) {
        node.properties!.className = className.filter((c) => c !== 'hljs');
      }
    });
  };
}

// Defined once, outside any component. A new object on every render would
// remount the code blocks and reset their collapsed and copied state.
const components: Components = {
  code: ({ node: _node, className, children, ...props }) => {
    // Single-line code with no language is inline code.
    if (!className && !textOf(children).replace(/\n$/, '').includes('\n')) {
      return (
        <code className="bg-gray-100 text-gray-800 px-1.5 py-0.5 rounded text-sm font-mono break-all" {...props}>
          {children}
        </code>
      );
    }
    return <CodeBlock className={className}>{children}</CodeBlock>;
  },
  pre: ({ children }) => <>{children}</>,
  p: ({ node: _node, children, ...props }) => (
    <p className="mb-3 last:mb-0 leading-relaxed text-gray-700" {...props}>
      {children}
    </p>
  ),
  ul: ({ node: _node, children, ...props }) => (
    <ul className="list-disc ml-5 mb-3 space-y-1" {...props}>
      {children}
    </ul>
  ),
  ol: ({ node: _node, children, ...props }) => (
    <ol className="list-decimal ml-5 mb-3 space-y-1" {...props}>
      {children}
    </ol>
  ),
  li: ({ node: _node, children, ...props }) => (
    <li className="text-gray-700 leading-relaxed" {...props}>
      {children}
    </li>
  ),
  blockquote: ({ node: _node, children, ...props }) => (
    <blockquote className="border-l-4 border-gray-300 pl-4 italic text-gray-600 my-3 bg-gray-50 py-2 rounded-r" {...props}>
      {children}
    </blockquote>
  ),
  h1: ({ node: _node, children, ...props }) => (
    <h1 className="text-xl font-bold mb-3 text-gray-800 border-b border-gray-200 pb-1" {...props}>
      {children}
    </h1>
  ),
  h2: ({ node: _node, children, ...props }) => (
    <h2 className="text-lg font-bold mb-2 text-gray-800" {...props}>
      {children}
    </h2>
  ),
  h3: ({ node: _node, children, ...props }) => (
    <h3 className="text-base font-semibold mb-2 text-gray-800" {...props}>
      {children}
    </h3>
  ),
  h4: ({ node: _node, children, ...props }) => (
    <h4 className="text-sm font-semibold mb-1 text-gray-800" {...props}>
      {children}
    </h4>
  ),
  strong: ({ node: _node, children, ...props }) => (
    <strong className="font-semibold text-gray-800" {...props}>
      {children}
    </strong>
  ),
  em: ({ node: _node, children, ...props }) => (
    <em className="italic text-gray-700" {...props}>
      {children}
    </em>
  ),
  table: ({ node: _node, children, ...props }) => (
    <div className="overflow-x-auto my-3">
      <table className="min-w-full border border-gray-300 rounded overflow-hidden text-sm" {...props}>
        {children}
      </table>
    </div>
  ),
  thead: ({ node: _node, children, ...props }) => (
    <thead className="bg-gray-100" {...props}>
      {children}
    </thead>
  ),
  tbody: ({ node: _node, children, ...props }) => (
    <tbody className="bg-white" {...props}>
      {children}
    </tbody>
  ),
  tr: ({ node: _node, children, ...props }) => (
    <tr className="border-b border-gray-200" {...props}>
      {children}
    </tr>
  ),
  th: ({ node: _node, children, ...props }) => (
    <th className="px-3 py-2 text-left font-semibold text-gray-800 border-r border-gray-200 last:border-r-0" {...props}>
      {children}
    </th>
  ),
  td: ({ node: _node, children, ...props }) => (
    <td className="px-3 py-2 text-gray-700 border-r border-gray-200 last:border-r-0" {...props}>
      {children}
    </td>
  ),
  a: ({ node: _node, href, children, ...props }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800 underline" {...props}>
      {children}
    </a>
  ),
};

export default function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeHighlight, rehypeStripHljs]}
      components={components}
    >
      {text}
    </ReactMarkdown>
  );
}
