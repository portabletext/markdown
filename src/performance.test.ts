import {describe, test} from 'vitest'
import {markdownToPortableText, portableTextToMarkdown} from './index'

// Each test prints its duration with `console.warn` as feedback for whoever
// works on the converters. The print is what the test is for, so keep it, and
// keep durations out of the asserts, since runner speed varies.
describe('Performance', () => {
  test('Converting 1 MiB of Markdown to Portable Text', () => {
    const section = [
      '# Research notes',
      'Teams compare **marked prose** and *emphasis* with [source material](https://example.com/research). Findings offer useful context for readers.',
      '- First observation\n- Second observation\n  - Supporting detail',
      '> A quoted note from the field.',
      '',
    ].join('\n\n')
    const markdown = section
      .repeat(Math.ceil((1024 * 1024) / section.length))
      .slice(0, 1024 * 1024)

    const start = performance.now()
    const blocks = markdownToPortableText(markdown)
    const duration = performance.now() - start

    console.warn(
      `Converted 1 MiB of Markdown to ${blocks.length} blocks in ${duration.toFixed(2)}ms`,
    )
  })

  test('Converting 1000 blocks of Portable Text to Markdown', () => {
    const blocks = Array.from({length: 1000}, (_, i) => ({
      _type: 'block',
      _key: `b${i}`,
      style: i % 25 === 0 ? 'h2' : 'normal',
      ...(i % 10 >= 6 ? {listItem: 'bullet', level: 1} : {}),
      markDefs: [
        {_type: 'link', _key: 'l0', href: 'https://example.com/research'},
      ],
      children: [
        {
          _type: 'span',
          _key: `s${i}a`,
          text: `Paragraph ${i} compares `,
          marks: [],
        },
        {
          _type: 'span',
          _key: `s${i}b`,
          text: 'marked prose',
          marks: ['strong'],
        },
        {_type: 'span', _key: `s${i}c`, text: ' with ', marks: []},
        {_type: 'span', _key: `s${i}d`, text: 'source material', marks: ['l0']},
        {
          _type: 'span',
          _key: `s${i}e`,
          text: ' and practical observations from a long article, with `code`, *asterisks* and [brackets] that need escaping.',
          marks: [],
        },
      ],
    }))

    const start = performance.now()
    const markdown = portableTextToMarkdown(blocks)
    const duration = performance.now() - start

    console.warn(
      `Converted 1000 blocks to ${markdown.length} characters of Markdown in ${duration.toFixed(2)}ms`,
    )
  })
})
