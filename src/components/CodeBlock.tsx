import React from 'react';
import { Highlight, themes, type Language } from 'prism-react-renderer';
import { cn } from '@/lib/utils';

interface CodeBlockProps {
  code: string;
  language: Language;
  showLineNumbers?: boolean;
  className?: string;
}

export function CodeBlock({
  code,
  language,
  showLineNumbers = false,
  className,
}: CodeBlockProps) {
  return (
    <Highlight theme={themes.oneDark} code={code.trim()} language={language}>
      {({ className: highlightClass, style, tokens, getLineProps, getTokenProps }) => (
        <pre
          className={cn(
            highlightClass,
            'rounded-lg border border-border/80 p-4 font-mono text-xs leading-relaxed overflow-x-auto',
            className
          )}
          style={{
            ...style,
            backgroundColor: '#0B1120',
          }}
        >
          <code>
            {tokens.map((line, i) => {
              const lineProps = getLineProps({ line });
              return (
                <div key={i} {...lineProps} className={cn(lineProps.className, 'table-row')}>
                  {showLineNumbers && (
                    <span className="table-cell select-none pr-4 text-right text-slate-500/70 tabular-nums">
                      {i + 1}
                    </span>
                  )}
                  <span className="table-cell">
                    {line.map((token, key) => (
                      <span key={key} {...getTokenProps({ token })} />
                    ))}
                  </span>
                </div>
              );
            })}
          </code>
        </pre>
      )}
    </Highlight>
  );
}
