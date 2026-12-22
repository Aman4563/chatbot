import React, { useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight, Copy } from 'lucide-react';
import { textOf } from './textOf';

export default function CodeBlock({ className, children }: { className?: string; children?: ReactNode }) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);
  const code = textOf(children).replace(/\n$/, '');
  const language = className?.replace(/language-/, '') || 'text';
  const lines = code.split('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  return (
    <div className="my-4 rounded-lg overflow-hidden border border-gray-200 shadow-sm bg-white">
      {/* Code block header */}
      <div className="bg-gray-50 px-2 md:px-4 py-2.5 flex items-center justify-between gap-2 border-b border-gray-200">
        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          {lines.length > 10 && (
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="text-gray-500 hover:text-gray-700 transition-colors p-1 rounded hover:bg-gray-200"
              title={isCollapsed ? 'Expand code' : 'Collapse code'}
            >
              {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          )}
          <span className="text-gray-600 text-sm font-medium capitalize truncate">
            {language === 'text' ? 'Code' : language}
          </span>
          <span className="text-gray-500 text-xs whitespace-nowrap">
            {lines.length} line{lines.length !== 1 ? 's' : ''}
          </span>
        </div>
        <button
          onClick={copy}
          className="flex items-center gap-2 px-2.5 py-1 bg-white hover:bg-gray-100 text-gray-600 text-sm rounded border border-gray-300 transition-all duration-200"
          title="Copy code"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      {isCollapsed ? (
        <div className="bg-gray-50 px-4 py-3 text-sm text-gray-600">
          <span className="italic">Code block collapsed ({lines.length} lines)</span>
        </div>
      ) : (
        <pre className="bg-gray-900 text-gray-100 p-3 md:p-4 overflow-auto text-sm font-mono leading-relaxed custom-scrollbar max-h-96">
          <code className={`language-${language}`}>{children}</code>
        </pre>
      )}
    </div>
  );
}
