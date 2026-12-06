import ReactMarkdown from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'

export function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex]}
      components={{
        a: ({ ...props }) => (
          <a {...props} target="_blank" rel="noreferrer">
            {props.children}
          </a>
        ),
      }}
    >
      {children}
    </ReactMarkdown>
  )
}
