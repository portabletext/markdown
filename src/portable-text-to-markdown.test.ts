import {
  compileSchema,
  defineSchema,
  type BlockObjectDefinition,
} from '@portabletext/schema'
import {createTestKeyGenerator} from '@portabletext/test'
import {
  isPortableTextBlock,
  isPortableTextListItemBlock,
  isPortableTextSpan,
} from '@portabletext/toolkit'
import type {
  ArbitraryTypedObject,
  PortableTextBlock,
  TypedObject,
} from '@portabletext/types'
import {afterEach, describe, expect, test, vi} from 'vitest'
import {
  defaultCalloutObjectDefinition,
  defaultCodeObjectDefinition,
  defaultHorizontalRuleObjectDefinition,
  defaultHtmlObjectDefinition,
  defaultImageObjectDefinition,
  defaultSchema,
  defaultTableObjectDefinition,
} from './default-schema'
import type {SerializeDegradation} from './from-portable-text/degradation-report'
import {portableTextToMarkdown} from './from-portable-text/portable-text-to-markdown'
import {DefaultListItemRenderer} from './from-portable-text/renderers/list-item'
import {
  DefaultBlockquoteObjectRenderer,
  DefaultCodeBlockRenderer,
  DefaultListRenderer,
  DefaultTableRenderer,
} from './from-portable-text/renderers/type'
import {markdownToPortableText} from './to-portable-text/markdown-to-portable-text'
import {buildObjectMatcher} from './to-portable-text/matchers'

describe(portableTextToMarkdown.name, () => {
  test('empty array', () => {
    const markdown = ''
    const portableText = markdownToPortableText(markdown)
    expect(portableTextToMarkdown(portableText)).toBe(markdown)
  })

  describe('keys for exported blocks', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    const keyless = (text: string) => ({
      _type: 'block',
      style: 'normal',
      markDefs: [],
      children: [{_type: 'span', _key: 's', text, marks: []}],
    })

    test('keyless blocks export with one crypto fill', () => {
      const random = vi.spyOn(crypto, 'getRandomValues')
      expect(portableTextToMarkdown([keyless('one'), keyless('two')])).toBe(
        'one\n\ntwo',
      )
      expect(random).toHaveBeenCalledTimes(1)
    })

    test('keyed blocks export with no crypto fill', () => {
      const random = vi.spyOn(crypto, 'getRandomValues')
      const keyGenerator = createTestKeyGenerator()
      const blocks = markdownToPortableText('paragraph', {keyGenerator})
      expect(portableTextToMarkdown(blocks)).toBe('paragraph')
      expect(random).not.toHaveBeenCalled()
    })
  })

  describe('custom block name', () => {
    test('numbered list starting deeper than level 1', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown([
          {
            _type: 'myBlock',
            _key: keyGenerator(),
            style: 'normal',
            listItem: 'number',
            level: 3,
            markDefs: [],
            children: [
              {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
            ],
          },
          {
            _type: 'myBlock',
            _key: keyGenerator(),
            style: 'normal',
            listItem: 'number',
            level: 3,
            markDefs: [],
            children: [
              {_type: 'span', _key: keyGenerator(), text: 'bar', marks: []},
            ],
          },
          {
            _type: 'myBlock',
            _key: keyGenerator(),
            style: 'normal',
            listItem: 'number',
            level: 4,
            markDefs: [],
            children: [
              {_type: 'span', _key: keyGenerator(), text: 'baz', marks: []},
            ],
          },
        ]),
      ).toBe('1. foo\n2. bar\n   1. baz')
    })

    test('callout content in the blockquote style', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown([
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'note',
            content: [
              {
                _type: 'myBlock',
                _key: keyGenerator(),
                style: 'blockquote',
                markDefs: [],
                children: [
                  {
                    _type: 'span',
                    _key: keyGenerator(),
                    text: 'foo',
                    marks: [],
                  },
                ],
              },
            ],
          },
        ]),
      ).toBe('> [!NOTE]\n> foo')
    })

    test('structured blockquote content in the blockquote style', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'blockquote',
              _key: keyGenerator(),
              content: [
                {
                  _type: 'myBlock',
                  _key: keyGenerator(),
                  style: 'blockquote',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'foo',
                      marks: [],
                    },
                  ],
                },
              ],
            },
          ],
          {types: {blockquote: DefaultBlockquoteObjectRenderer}},
        ),
      ).toBe('> foo')
    })

    test('an empty line between hard breaks uses a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown([
          {
            _type: 'myBlock',
            _key: keyGenerator(),
            style: 'blockquote',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: keyGenerator(),
                text: 'foo\n\nbar',
                marks: [],
              },
            ],
          },
        ]),
      ).toBe('> foo  \n> \\\n> bar')
    })
  })

  describe('paragraph', () => {
    test('one paragraph', () => {
      const markdown = 'foo'
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('one paragraph with hard breaks', () => {
      const markdown = 'foo  \nbar  \nbaz'
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('multiple lines', () => {
      const markdown = ['foo', '', 'bar', '', 'baz'].join('')
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })
  })

  describe('block spacing', () => {
    const markdown = ['foo', '', 'bar', '', 'baz', '', '- fizz', '- buzz'].join(
      '\n',
    )
    const portableText = markdownToPortableText(markdown)

    test('default', () => {
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('custom list item spacing', () => {
      expect(
        portableTextToMarkdown(portableText, {
          blockSpacing: ({current, next}) => {
            if (
              isPortableTextListItemBlock(current) &&
              isPortableTextListItemBlock(next)
            ) {
              return '\n\n'
            }

            return undefined
          },
        }),
      ).toBe(
        ['foo', '', 'bar', '', 'baz', '', '- fizz', '', '- buzz'].join('\n'),
      )
    })

    test('custom blockquote spacing', () => {
      const markdown = ['foo', '', '> bar', '>', '> baz', '', 'fizz'].join('\n')
      const portableText = markdownToPortableText(markdown)
      expect(
        portableTextToMarkdown(portableText, {
          blockSpacing: ({current, next}) => {
            if (
              isPortableTextBlock(current) &&
              isPortableTextBlock(next) &&
              current.style === 'blockquote' &&
              next.style === 'blockquote'
            ) {
              return '\n\n'
            }

            return undefined
          },
        }),
      ).toBe(['foo', '', '> bar', '', '> baz', '', 'fizz'].join('\n'))
    })

    test('an empty text block emits no blank lines', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        ...markdownToPortableText('# foo', {keyGenerator}),
        {
          _key: keyGenerator(),
          _type: 'block',
          style: 'normal',
          markDefs: [],
          children: [
            {_key: keyGenerator(), _type: 'span', text: '', marks: []},
          ],
        },
        ...markdownToPortableText('bar', {keyGenerator}),
      ]

      expect(portableTextToMarkdown(portableText)).toEqual('# foo\n\nbar')
    })

    test('a whitespace-only text block emits no blank lines', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        ...markdownToPortableText('# foo', {keyGenerator}),
        {
          _key: keyGenerator(),
          _type: 'block',
          style: 'normal',
          markDefs: [],
          children: [
            {_key: keyGenerator(), _type: 'span', text: ' ', marks: []},
          ],
        },
        ...markdownToPortableText('bar', {keyGenerator}),
      ]

      expect(portableTextToMarkdown(portableText)).toEqual('# foo\n\nbar')
    })

    test('an empty block between blockquote-style blocks keeps them intact', () => {
      const stored = [
        {
          _type: 'block',
          _key: 'q1',
          style: 'blockquote',
          markDefs: [],
          children: [{_type: 'span', _key: 's1', text: 'quote one', marks: []}],
        },
        {
          _type: 'block',
          _key: 'e1',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'es1', text: '', marks: []}],
        },
        {
          _type: 'block',
          _key: 'q2',
          style: 'blockquote',
          markDefs: [],
          children: [{_type: 'span', _key: 's2', text: 'quote two', marks: []}],
        },
      ]
      const markdown = portableTextToMarkdown(stored)
      expect(markdown).toEqual('> quote one\n>\n> quote two')
      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'quote one', marks: []}],
        },
        {
          _type: 'block',
          _key: 'k2',
          style: 'blockquote',
          markDefs: [],
          children: [{_type: 'span', _key: 'k3', text: 'quote two', marks: []}],
        },
      ])
    })

    test('an empty block between list items joins the list', () => {
      expect(
        portableTextToMarkdown([
          {
            _type: 'block',
            _key: 'l1',
            style: 'normal',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [{_type: 'span', _key: 's1', text: 'item a', marks: []}],
          },
          {
            _type: 'block',
            _key: 'e1',
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: 'es1', text: '', marks: []}],
          },
          {
            _type: 'block',
            _key: 'l2',
            style: 'normal',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [{_type: 'span', _key: 's2', text: 'item b', marks: []}],
          },
        ]),
      ).toEqual('- item a\n- item b')
    })

    test('an empty list item keeps its visible marker', () => {
      expect(
        portableTextToMarkdown([
          {
            _type: 'block',
            _key: 'l1',
            style: 'normal',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [{_type: 'span', _key: 's1', text: 'item a', marks: []}],
          },
          {
            _type: 'block',
            _key: 'l2',
            style: 'normal',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [{_type: 'span', _key: 's2', text: '', marks: []}],
          },
          {
            _type: 'block',
            _key: 'l3',
            style: 'normal',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [{_type: 'span', _key: 's3', text: 'item c', marks: []}],
          },
        ]),
      ).toEqual('- item a\n- \n- item c')
    })

    test('blank lines inside a code block are content and survive', () => {
      expect(
        portableTextToMarkdown([
          {
            _type: 'code',
            _key: 'c1',
            language: 'js',
            code: 'one\n\ntwo\n\n\nthree',
          },
        ]),
      ).toEqual('```js\none\n\ntwo\n\n\nthree\n```')
    })

    test('an empty block next to a code fence emits no blank lines', () => {
      expect(
        portableTextToMarkdown([
          {_type: 'code', _key: 'c1', language: 'js', code: 'const a = 1'},
          {
            _type: 'block',
            _key: 'e1',
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: 'es1', text: '', marks: []}],
          },
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: 's1', text: 'after', marks: []}],
          },
        ]),
      ).toEqual('```js\nconst a = 1\n```\n\nafter')
    })

    test('an empty block inside a callout emits no blank quote lines', () => {
      expect(
        portableTextToMarkdown([
          {
            _type: 'callout',
            _key: 'co1',
            tone: 'note',
            content: [
              {
                _type: 'block',
                _key: 'c1',
                style: 'normal',
                markDefs: [],
                children: [
                  {_type: 'span', _key: 's1', text: 'first', marks: []},
                ],
              },
              {
                _type: 'block',
                _key: 'e1',
                style: 'normal',
                markDefs: [],
                children: [{_type: 'span', _key: 'es1', text: '', marks: []}],
              },
              {
                _type: 'block',
                _key: 'c2',
                style: 'normal',
                markDefs: [],
                children: [
                  {_type: 'span', _key: 's2', text: 'second', marks: []},
                ],
              },
            ],
          },
        ]),
      ).toEqual('> [!NOTE]\n> first\n>\n> second')
    })

    test('an empty block inside a structured blockquote emits no blank quote lines', () => {
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'blockquote',
              _key: 'bq1',
              content: [
                {
                  _type: 'block',
                  _key: 'c1',
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 's1', text: 'first', marks: []},
                  ],
                },
                {
                  _type: 'block',
                  _key: 'e1',
                  style: 'normal',
                  markDefs: [],
                  children: [{_type: 'span', _key: 'es1', text: '', marks: []}],
                },
                {
                  _type: 'block',
                  _key: 'c2',
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 's2', text: 'second', marks: []},
                  ],
                },
              ],
            },
          ],
          {types: {blockquote: DefaultBlockquoteObjectRenderer}},
        ),
      ).toEqual('> first\n>\n> second')
    })

    test('an empty block inside a list item leaves no gap', () => {
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'list',
              _key: 'l1',
              kind: 'bullet',
              items: [
                {
                  _type: 'list-item',
                  _key: 'li1',
                  content: [
                    {
                      _type: 'block',
                      _key: 'c1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 's1', text: 'item', marks: []},
                      ],
                    },
                    {
                      _type: 'block',
                      _key: 'e1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 'es1', text: '', marks: []},
                      ],
                    },
                    {
                      _type: 'block',
                      _key: 'c2',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 's2', text: 'more', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
          {types: {list: DefaultListRenderer}},
        ),
      ).toEqual('- item\n\n  more')
    })

    test('a leading empty block does not promote a nested list onto the marker line', () => {
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'list',
              _key: 'l1',
              kind: 'bullet',
              items: [
                {
                  _type: 'list-item',
                  _key: 'li1',
                  content: [
                    {
                      _type: 'block',
                      _key: 'e1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 'es1', text: '', marks: []},
                      ],
                    },
                    {
                      _type: 'list',
                      _key: 'l2',
                      kind: 'bullet',
                      items: [
                        {
                          _type: 'list-item',
                          _key: 'li2',
                          content: [
                            {
                              _type: 'block',
                              _key: 'c1',
                              style: 'normal',
                              markDefs: [],
                              children: [
                                {
                                  _type: 'span',
                                  _key: 's1',
                                  text: 'sub',
                                  marks: [],
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
          {types: {list: DefaultListRenderer}},
        ),
      ).toEqual('-\n  - sub')
    })

    test('a leading empty block promotes the following text block onto the marker line', () => {
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'list',
              _key: 'l1',
              kind: 'bullet',
              items: [
                {
                  _type: 'list-item',
                  _key: 'li1',
                  content: [
                    {
                      _type: 'block',
                      _key: 'e1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 'es1', text: '', marks: []},
                      ],
                    },
                    {
                      _type: 'block',
                      _key: 'c1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 's1', text: 'more', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
          {types: {list: DefaultListRenderer}},
        ),
      ).toEqual('- more')
    })

    test('a multi-line block on the marker line keeps its continuation lines inside the item', () => {
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'list',
              _key: 'l1',
              kind: 'bullet',
              items: [
                {
                  _type: 'list-item',
                  _key: 'li1',
                  content: [
                    {_type: 'code', _key: 'c1', code: 'foo', language: 'js'},
                  ],
                },
                {
                  _type: 'list-item',
                  _key: 'li2',
                  content: [
                    {
                      _type: 'block',
                      _key: 'c2',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 's2', text: 'bar', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
          {types: {list: DefaultListRenderer, code: DefaultCodeBlockRenderer}},
        ),
      ).toEqual('- ```js\n  foo\n  ```\n- bar')
    })

    test('a multi-line block promoted past a leading empty block stays inside the item', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'bullet',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'normal',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '', marks: []},
                    ],
                  },
                  {_type: 'code', _key: 'c1', code: 'foo', language: 'js'},
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer, code: DefaultCodeBlockRenderer}},
      )
      expect(markdown).toEqual('- ```js\n  foo\n  ```')

      // The flat form of "an item whose content is a code block": the
      // `listItem` block carries the item, the code block follows it, the
      // same shape `- intro` plus an indented fence parses to.
      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'bullet',
          level: 1,
        },
        {_type: 'code', _key: 'k2', code: 'foo', language: 'js'},
      ])
    })

    test('a task item never takes a non-text block onto its checkbox line', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'normal',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '', marks: []},
                    ],
                  },
                  {_type: 'code', _key: 'c1', code: 'foo', language: 'js'},
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer, code: DefaultCodeBlockRenderer}},
      )
      expect(markdown).toEqual('- [x]\n\n  ```js\n  foo\n  ```')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '[x]', marks: []}],
          listItem: 'bullet',
          level: 1,
        },
        {_type: 'code', _key: 'k2', code: 'foo', language: 'js'},
      ])
    })

    test('a task item promotes a text block onto its checkbox line', () => {
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'list',
              _key: 'l1',
              kind: 'task',
              items: [
                {
                  _type: 'list-item',
                  _key: 'li1',
                  checked: false,
                  content: [
                    {
                      _type: 'block',
                      _key: 'e1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 'es1', text: '', marks: []},
                      ],
                    },
                    {
                      _type: 'block',
                      _key: 'c1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 's1', text: 'do it', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
          {types: {list: DefaultListRenderer}},
        ),
      ).toEqual('- [ ] do it')
    })

    test('a task item whose only content is an empty text block keeps its checkbox with an empty comment', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'normal',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '', marks: []},
                    ],
                  },
                ],
              },
              {
                _type: 'list-item',
                _key: 'li2',
                checked: false,
                content: [
                  {
                    _type: 'block',
                    _key: 'e2',
                    style: 'normal',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es2', text: '', marks: []},
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('- [x] <!-- -->\n- [ ] <!-- -->')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'task',
          level: 1,
          checked: true,
        },
        {
          _type: 'block',
          _key: 'k2',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k3', text: '', marks: []}],
          listItem: 'task',
          level: 1,
          checked: false,
        },
      ])
    })

    test('a task item whose only text is spaces keeps its checkbox with an empty comment', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'normal',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '   ', marks: []},
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('- [x] <!-- -->')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'task',
          level: 1,
          checked: true,
        },
      ])
    })

    test('a task item whose only text is a hard break keeps its checkbox with an empty comment', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'normal',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '\n', marks: []},
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('- [x] <!-- -->')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'task',
          level: 1,
          checked: true,
        },
      ])
    })

    test('an empty quoted task item keeps its checkbox and its style', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'blockquote',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '', marks: []},
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('- [x] > <!-- -->')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'task',
          level: 1,
          checked: true,
        },
      ])
    })

    test('an empty h1 task item keeps its checkbox and its style', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: false,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'h1',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '', marks: []},
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('- [ ] # <!-- -->')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h1',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'task',
          level: 1,
          checked: false,
        },
      ])
    })

    test('a quoted task item whose only text is a hard break keeps its checkbox with an empty comment', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'blockquote',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '\n', marks: []},
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('- [x] > <!-- -->')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'task',
          level: 1,
          checked: true,
        },
      ])
    })

    test('a quoted task item whose text is a hard break followed by words keeps the break on the marker line', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'blockquote',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '\nfoo', marks: []},
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('- [x] >   \n  > foo')
    })

    test('a task item whose text is a hard break followed by words keeps the break and the words', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'normal',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: '\nfoo', marks: []},
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('- [x] <!-- -->  \n  foo')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '\nfoo', marks: []}],
          listItem: 'task',
          level: 1,
          checked: true,
        },
      ])
    })

    test('a task item whose block renders to spaces keeps its checkbox with an empty comment', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'block',
                    _key: 'e1',
                    style: 'normal',
                    markDefs: [],
                    children: [
                      {_type: 'span', _key: 'es1', text: 'foo', marks: []},
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}, block: {normal: () => '   '}},
      )
      expect(markdown).toEqual('- [x] <!-- -->')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'task',
          level: 1,
          checked: true,
        },
      ])
    })

    test('a nested list as the only content of a task item round-trips with the checkbox', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'task',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                checked: true,
                content: [
                  {
                    _type: 'list',
                    _key: 'l2',
                    kind: 'bullet',
                    items: [
                      {
                        _type: 'list-item',
                        _key: 'li2',
                        content: [
                          {
                            _type: 'block',
                            _key: 'c1',
                            style: 'normal',
                            markDefs: [],
                            children: [
                              {
                                _type: 'span',
                                _key: 's1',
                                text: 'sub',
                                marks: [],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      // The marker goes on its own line because `- [x] - sub` would reparse
      // with the whole nested list flattened into the task item's text.
      expect(markdown).toEqual('- [x]\n  - sub')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'task',
          level: 1,
          checked: true,
        },
        {
          _type: 'block',
          _key: 'k2',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k3', text: 'sub', marks: []}],
          listItem: 'bullet',
          level: 2,
        },
      ])
    })

    test('a nested list as the first content of an item stays below a bare marker', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'bullet',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                content: [
                  {
                    _type: 'list',
                    _key: 'l2',
                    kind: 'bullet',
                    items: [
                      {
                        _type: 'list-item',
                        _key: 'li2',
                        content: [
                          {
                            _type: 'block',
                            _key: 'c1',
                            style: 'normal',
                            markDefs: [],
                            children: [
                              {
                                _type: 'span',
                                _key: 's1',
                                text: 'sub',
                                marks: [],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('-\n  - sub')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
          listItem: 'bullet',
          level: 1,
        },
        {
          _type: 'block',
          _key: 'k2',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k3', text: 'sub', marks: []}],
          listItem: 'bullet',
          level: 2,
        },
      ])
    })

    test('a hard break in the marker-line block keeps its trailing spaces', () => {
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: 'l1',
            kind: 'bullet',
            items: [
              {
                _type: 'list-item',
                _key: 'li1',
                content: [
                  {
                    _type: 'block',
                    _key: 'c1',
                    style: 'normal',
                    markDefs: [],
                    children: [
                      {
                        _type: 'span',
                        _key: 's1',
                        text: 'one\ntwo',
                        marks: [],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {types: {list: DefaultListRenderer}},
      )
      expect(markdown).toEqual('- one  \n  two')

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'one\ntwo', marks: []}],
          listItem: 'bullet',
          level: 1,
        },
      ])
    })

    test('empty blocks do not make a list loose', () => {
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'list',
              _key: 'l1',
              kind: 'bullet',
              items: [
                {
                  _type: 'list-item',
                  _key: 'li1',
                  content: [
                    {
                      _type: 'block',
                      _key: 'c1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 's1', text: 'foo', marks: []},
                      ],
                    },
                    {
                      _type: 'block',
                      _key: 'e1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 'es1', text: '', marks: []},
                      ],
                    },
                  ],
                },
                {
                  _type: 'list-item',
                  _key: 'li2',
                  content: [
                    {
                      _type: 'block',
                      _key: 'c2',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 's2', text: 'bar', marks: []},
                      ],
                    },
                    {
                      _type: 'block',
                      _key: 'e2',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 'es2', text: '', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
          {types: {list: DefaultListRenderer}},
        ),
      ).toEqual('- foo\n- bar')
    })

    test('a custom renderer returning an empty string leaves no residue', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        ...markdownToPortableText('first', {keyGenerator}),
        {_key: keyGenerator(), _type: 'x'},
        ...markdownToPortableText('second', {keyGenerator}),
      ]

      expect(
        portableTextToMarkdown(portableText, {types: {x: () => ''}}),
      ).toEqual('first\n\nsecond')
    })

    test('the empty-block fixture reparses to just the two non-empty blocks', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        ...markdownToPortableText('# foo', {keyGenerator}),
        {
          _key: keyGenerator(),
          _type: 'block',
          style: 'normal',
          markDefs: [],
          children: [
            {_key: keyGenerator(), _type: 'span', text: '', marks: []},
          ],
        },
        ...markdownToPortableText('bar', {keyGenerator}),
      ]
      const markdown = portableTextToMarkdown(portableText)

      const reparseKeyGenerator = createTestKeyGenerator()
      const expectedKeyGenerator = createTestKeyGenerator()
      expect(
        markdownToPortableText(markdown, {keyGenerator: reparseKeyGenerator}),
      ).toEqual([
        {
          _key: expectedKeyGenerator(),
          _type: 'block',
          style: 'h1',
          markDefs: [],
          children: [
            {
              _key: expectedKeyGenerator(),
              _type: 'span',
              text: 'foo',
              marks: [],
            },
          ],
        },
        {
          _key: expectedKeyGenerator(),
          _type: 'block',
          style: 'normal',
          markDefs: [],
          children: [
            {
              _key: expectedKeyGenerator(),
              _type: 'span',
              text: 'bar',
              marks: [],
            },
          ],
        },
      ])
    })
  })

  describe('decorators', () => {
    describe('strong', () => {
      const markdown = 'foo **bar** baz'
      const portableText = markdownToPortableText(markdown)

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('custom renderer', () => {
        expect(
          portableTextToMarkdown(portableText, {
            marks: {
              strong: ({children}) => `*${children}*`,
            },
          }),
        ).toBe('foo *bar* baz')
      })
    })

    describe('emphasis', () => {
      const markdown = 'foo *bar* baz'
      const portableText = markdownToPortableText(markdown)

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('reads `_bar_` and writes it with `*`', () => {
        expect(
          portableTextToMarkdown(markdownToPortableText('foo _bar_ baz')),
        ).toBe('foo *bar* baz')
      })
    })

    describe('repair of bare delimiters and mixed runs', () => {
      test('writes a backslash break after an em `*` indented by up to three spaces at the start of a line', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'normal',
            children: [
              {_type: 'span', _key: keyGenerator(), text: 'foo\n ', marks: []},
              {_type: 'span', _key: keyGenerator(), text: '\nx', marks: ['em']},
            ],
            markDefs: [],
          },
        ]
        expect(portableTextToMarkdown(portableText)).toBe('foo  \n *\\\nx*')
      })

      test('escapes an em and strike-through `*` followed by an unmarked `*`', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'normal',
            children: [
              {
                _type: 'span',
                _key: keyGenerator(),
                text: '*',
                marks: ['em', 'strike-through'],
              },
              {_type: 'span', _key: keyGenerator(), text: '*', marks: []},
            ],
            markDefs: [],
          },
        ]
        expect(portableTextToMarkdown(portableText)).toBe('*~~\\*~~*\\*')
      })

      test('falls back from `_` to `*` for em next to an inline object', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'normal',
            children: [
              {_type: 'widget', _key: keyGenerator()},
              {_type: 'span', _key: keyGenerator(), text: 'a', marks: ['em']},
              {
                _type: 'span',
                _key: keyGenerator(),
                text: 'b',
                marks: ['em', 'strong'],
              },
            ],
            markDefs: [],
          },
        ]
        expect(
          portableTextToMarkdown(portableText, {
            types: {widget: () => 'x'},
          }),
        ).toBe('x*a**b***')
      })
    })

    test.each([
      ['em', '\u{10100}', '(a)', '😀', '\u{10100}*(a)*&#x1F600;'],
      ['strong', '😀', '(a)', '\u{10100}', '&#x1F600;**(a)**\u{10100}'],
      ['strike-through', '\u{10100}', '(a)', '😀', '\u{10100}~~(a)~~😀'],
      ['em', 'x\ud800', 'a', '\udc00y', 'x\ud800*a*\udc00y'],
      ['strong', 'a\n\t', 'b', '*', 'a  \n&#9;**b**\\*'],
    ])('writes %s across %j, %j, %j', (mark, before, text, after, markdown) => {
      expect(
        portableTextToMarkdown([
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: before, marks: []},
              {_type: 'span', _key: 's2', text, marks: [mark]},
              {_type: 'span', _key: 's3', text: after, marks: []},
            ],
          },
        ]),
      ).toBe(markdown)
    })

    describe('em and strong delimiters GitHub reads as marks', () => {
      // Every `markdown` here was checked on GitHub's GFM renderer, which
      // shows each listed span with its marks.
      test.each([
        {
          name: 'em inside a word',
          spans: [
            {text: 'foo', marks: []},
            {text: 'bar', marks: ['em']},
            {text: 'baz', marks: []},
          ],
          markdown: 'foo*bar*baz',
        },
        {
          name: 'strong starting with punctuation after a letter',
          spans: [
            {text: 'x', marks: []},
            {text: '.y', marks: ['strong']},
          ],
          markdown: '&#x78;**.y**',
        },
        {
          name: 'em starting with punctuation after a letter',
          spans: [
            {text: 'x', marks: []},
            {text: '(y)', marks: ['em']},
          ],
          markdown: '&#x78;*(y)*',
        },
        {
          name: 'em wrapped in punctuation between letters',
          spans: [
            {text: 'x', marks: []},
            {text: '(y)', marks: ['em']},
            {text: 'z', marks: []},
          ],
          markdown: '&#x78;*(y)*&#x7A;',
        },
        {
          name: 'em starting with a space between letters',
          spans: [
            {text: 'x', marks: []},
            {text: ' y', marks: ['em']},
            {text: 'z', marks: []},
          ],
          markdown: '&#x78;*&#x20;y*z',
        },
        {
          name: 'em holding a single space between letters',
          spans: [
            {text: 'x', marks: []},
            {text: ' ', marks: ['em']},
            {text: 'z', marks: []},
          ],
          markdown: '&#x78;*&#x20;*&#x7A;',
        },
        {
          name: 'em starting with a symbol after a letter',
          spans: [
            {text: 'x', marks: []},
            {text: '©b', marks: ['em']},
          ],
          markdown: '&#x78;*©b*',
        },
        {
          name: 'em holding a lone `*`',
          spans: [{text: '*', marks: ['em']}],
          markdown: '*\\**',
        },
        {
          name: 'em after a literal backslash before a letter',
          spans: [
            {text: 'a\\x', marks: []},
            {text: '.y', marks: ['em']},
          ],
          markdown: 'a\\\\&#x78;*.y*',
        },
        {
          name: 'em and strong on the same text',
          spans: [{text: 'x', marks: ['em', 'strong']}],
          markdown: '**_x_**',
        },
        {
          name: 'em inside strong, sharing its closing edge',
          spans: [
            {text: 'a ', marks: ['strong']},
            {text: 'b', marks: ['em', 'strong']},
          ],
          markdown: '**a _b_**',
        },
        {
          name: 'strong inside em, sharing its closing edge',
          spans: [
            {text: 'a ', marks: ['em']},
            {text: 'b', marks: ['em', 'strong']},
          ],
          markdown: '_a **b**_',
        },
        {
          name: 'strong inside em, touching letters on both sides',
          spans: [
            {text: 'a', marks: ['em']},
            {text: 'b', marks: ['em', 'strong']},
            {text: 'c', marks: ['em']},
          ],
          markdown: '*a**b**c*',
        },
        {
          name: 'em followed by strong',
          spans: [
            {text: 'a', marks: ['em']},
            {text: 'b', marks: ['strong']},
          ],
          markdown: '_a_**b**',
        },
        {
          name: 'strong followed by em',
          spans: [
            {text: 'a', marks: ['strong']},
            {text: 'b', marks: ['em']},
          ],
          markdown: '**a**_b_',
        },
        {
          name: 'em ending with a space followed by strong',
          spans: [
            {text: 'a ', marks: ['em']},
            {text: 'b', marks: ['strong']},
          ],
          markdown: '_a&#x20;_**b**',
        },
        {
          name: 'em and strong around a code span after a letter',
          spans: [
            {text: 'x', marks: []},
            {text: 'b', marks: ['code', 'em', 'strong']},
          ],
          markdown: '&#x78;**_`b`_**',
        },
        {
          name: 'strong inside em, touching both ends of it',
          spans: [
            {text: 'a', marks: ['em', 'strong']},
            {text: 'b', marks: ['em']},
            {text: 'c', marks: ['em', 'strong']},
          ],
          markdown: '_**a**b**c**_',
        },
        {
          name: 'em inside strong, touching both ends of it',
          spans: [
            {text: 'a', marks: ['strong']},
            {text: 'b', marks: ['em', 'strong']},
            {text: 'c', marks: ['strong']},
          ],
          markdown: '**a*b*c**',
        },
        {
          name: 'em around strong, sharing its opening edge',
          spans: [
            {text: 'a', marks: ['em', 'strong']},
            {text: 'b', marks: ['em']},
          ],
          markdown: '_**a**b_',
        },
        {
          name: 'em around strong, sharing its closing edge',
          spans: [
            {text: 'a', marks: ['em']},
            {text: 'b', marks: ['em', 'strong']},
          ],
          markdown: '_a**b**_',
        },
        {
          name: 'em around strong between letters, where `_` cannot open',
          spans: [
            {text: 'x', marks: []},
            {text: 'a', marks: ['em', 'strong']},
            {text: 'b', marks: ['em']},
            {text: 'z', marks: []},
          ],
          markdown: '&#x78;_**a**b_&#x7A;',
        },
        {
          name: 'em and strong on the same text between letters',
          spans: [
            {text: 'x', marks: []},
            {text: 'a', marks: ['em', 'strong']},
            {text: 'z', marks: []},
          ],
          markdown: '&#x78;**_a_**&#x7A;',
        },
        {
          name: 'em after strong, before a letter',
          spans: [
            {text: 'a', marks: ['strong']},
            {text: 'b', marks: ['em']},
            {text: 'z', marks: []},
          ],
          markdown: '**a**_b_&#x7A;',
        },
        {
          name: 'em and strong on a code span touching another code span',
          spans: [
            {text: 'x', marks: []},
            {text: 'a', marks: ['code']},
            {text: 'b', marks: ['code', 'em', 'strong']},
          ],
          markdown: 'x`a`**_`b`_**',
        },
      ])('$name', ({spans, markdown}) => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: spans.map((span, index) => ({
              _type: 'span',
              _key: `s${index}`,
              ...span,
            })),
          },
        ]

        expect(portableTextToMarkdown(portableText)).toBe(markdown)

        const [block] = markdownToPortableText(markdown)
        expect(
          block !== undefined &&
            isPortableTextBlock(block) &&
            block.children.map((child) =>
              isPortableTextSpan(child)
                ? {text: child.text, marks: [...(child.marks ?? [])].sort()}
                : child,
            ),
        ).toEqual(spans)
      })

      test.each([
        'foo*bar*baz',
        '~~`old`~~',
        '<u>`u`</u>',
        '**`a`**`b`',
        '[`a`](https://example.com)`b`',
      ])('%s round-trips byte-identical', (markdown) => {
        expect(portableTextToMarkdown(markdownToPortableText(markdown))).toBe(
          markdown,
        )
      })
    })

    describe('strike-through', () => {
      const markdown = 'foo ~~bar~~ baz'
      const portableText = markdownToPortableText(markdown)

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })
    })

    describe('underline', () => {
      const markdown = 'foo <u>bar</u> baz'
      const portableText = markdownToPortableText(markdown)

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('round-trips back to portable text with the underline', () => {
        const keyGenerator = createTestKeyGenerator()
        const stored = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'foo ', marks: []},
              {_type: 'span', _key: 's2', text: 'bar', marks: ['underline']},
              {_type: 'span', _key: 's3', text: ' baz', marks: []},
            ],
          },
        ]
        expect(
          markdownToPortableText(portableTextToMarkdown(stored), {
            keyGenerator,
          }),
        ).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'foo ', marks: []},
              {_type: 'span', _key: 'k2', text: 'bar', marks: ['underline']},
              {_type: 'span', _key: 'k3', text: ' baz', marks: []},
            ],
          },
        ])
      })
    })

    describe('code', () => {
      test('strike-through around a code span wraps it', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 's1',
                text: 'old',
                marks: ['strike-through', 'code'],
              },
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('~~`old`~~')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 'k1',
                text: 'old',
                marks: ['strike-through', 'code'],
              },
            ],
          },
        ])
      })

      test('underline around a code span wraps it', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 's1',
                text: 'u',
                marks: ['underline', 'code'],
              },
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('<u>`u`</u>')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 'k1',
                text: 'u',
                marks: ['underline', 'code'],
              },
            ],
          },
        ])
      })

      test('emphasis around a code span wraps it', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['em', 'code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('*`a`*')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: ['em', 'code']},
            ],
          },
        ])
      })

      test('strong around a code span wraps it', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['strong', 'code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('**`a`**')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: ['strong', 'code']},
            ],
          },
        ])
      })

      test('a link around a code span wraps it', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [
              {_type: 'link', _key: 'm1', href: 'https://example.com'},
            ],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['m1', 'code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('[`a`](https://example.com)')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [
              {_type: 'link', _key: 'k1', href: 'https://example.com'},
            ],
            children: [
              {_type: 'span', _key: 'k2', text: 'a', marks: ['k1', 'code']},
            ],
          },
        ])
      })

      test('a strike-through code span between letters keeps only the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's3', text: 'c', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a`b`c')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: []},
              {_type: 'span', _key: 'k2', text: 'b', marks: ['code']},
              {_type: 'span', _key: 'k3', text: 'c', marks: []},
            ],
          },
        ])
      })

      test('a strike-through code span between digits keeps only the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: '1', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's3', text: '2', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('1`b`2')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: '1', marks: []},
              {_type: 'span', _key: 'k2', text: 'b', marks: ['code']},
              {_type: 'span', _key: 'k3', text: '2', marks: []},
            ],
          },
        ])
      })

      test('a strike-through code span ending the block after a letter keeps only the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a`b`')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: []},
              {_type: 'span', _key: 'k2', text: 'b', marks: ['code']},
            ],
          },
        ])
      })

      test('a strike-through code span starting the block before a letter keeps only the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 's1',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's2', text: 'c', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('`b`c')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'b', marks: ['code']},
              {_type: 'span', _key: 'k2', text: 'c', marks: []},
            ],
          },
        ])
      })

      test('a strike-through code span after an escaped tilde run keeps the strike-through', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a~~', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's3', text: ' c', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a\\~\\~~~`b`~~ c')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a~~', marks: []},
              {
                _type: 'span',
                _key: 'k2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 'k3', text: ' c', marks: []},
            ],
          },
        ])
      })

      test.each([
        {
          name: 'before it, an escaped tilde run',
          before: '~~',
          after: ' c',
          markdown: '\\~\\~~~`b`~~ c',
        },
        {
          name: 'after it, an escaped tilde run',
          before: 'a ',
          after: '~~c',
          markdown: 'a ~~`b`~~\\~\\~c',
        },
        {
          name: 'after it, an escaped tilde run with nothing following',
          before: 'a ',
          after: '~~',
          markdown: 'a ~~`b`~~\\~\\~',
        },
        {
          name: 'before it, an escaped backslash and tilde run',
          before: '\\~~',
          after: ' c',
          markdown: '\\\\\\~\\~~~`b`~~ c',
        },
        {
          name: 'after it, a backslash before a letter',
          before: 'a ',
          after: '\\a',
          markdown: 'a ~~`b`~~\\a',
        },
        {
          name: 'after it, a backslash before a non-ASCII symbol',
          before: 'a ',
          after: '\\©',
          markdown: 'a ~~`b`~~\\©',
        },
        {
          name: 'after it, two backslashes',
          before: 'a ',
          after: '\\\\c',
          markdown: 'a ~~`b`~~\\\\\\c',
        },
        {
          name: 'after it, an entity-looking text',
          before: 'a ',
          after: '&#32;',
          markdown: 'a ~~`b`~~\\&#32;',
        },
        {
          name: 'before it, an entity-looking text',
          before: '&#x20;',
          after: ' c',
          markdown: '\\&#x20;~~`b`~~ c',
        },
      ])(
        'a strike-through code span keeps the strike-through with $name',
        ({before, after, markdown: expected}) => {
          const markdown = portableTextToMarkdown([
            {
              _type: 'block',
              _key: 'b1',
              style: 'normal',
              markDefs: [],
              children: [
                {_type: 'span', _key: 's1', text: before, marks: []},
                {
                  _type: 'span',
                  _key: 's2',
                  text: 'b',
                  marks: ['strike-through', 'code'],
                },
                {_type: 'span', _key: 's3', text: after, marks: []},
              ],
            },
          ])
          expect(markdown).toBe(expected)

          const keyGenerator = createTestKeyGenerator()
          expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
            {
              _type: 'block',
              _key: 'k0',
              style: 'normal',
              markDefs: [],
              children: [
                {_type: 'span', _key: 'k1', text: before, marks: []},
                {
                  _type: 'span',
                  _key: 'k2',
                  text: 'b',
                  marks: ['strike-through', 'code'],
                },
                {_type: 'span', _key: 'k3', text: after, marks: []},
              ],
            },
          ])
        },
      )

      test('a strike-through code span after a generated line-start entity keeps the strike-through', () => {
        const markdown = portableTextToMarkdown([
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a\n\t', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's3', text: ' c', marks: []},
            ],
          },
        ])
        expect(markdown).toBe('a  \n&#9;~~`b`~~ c')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a\n\t', marks: []},
              {
                _type: 'span',
                _key: 'k2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 'k3', text: ' c', marks: []},
            ],
          },
        ])
      })

      test('a strike-through code span after a tilde keeps the strike-through', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a~', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's3', text: ' c', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a\\~~~`b`~~ c')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a~', marks: []},
              {
                _type: 'span',
                _key: 'k2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 'k3', text: ' c', marks: []},
            ],
          },
        ])
      })

      test('a strike-through code span between spaces wraps the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a ', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's3', text: ' c', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a ~~`b`~~ c')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a ', marks: []},
              {
                _type: 'span',
                _key: 'k2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 'k3', text: ' c', marks: []},
            ],
          },
        ])
      })

      test('a strike-through code span between punctuation wraps the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: '(', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's3', text: ')', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('(~~`b`~~)')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: '(', marks: []},
              {
                _type: 'span',
                _key: 'k2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 'k3', text: ')', marks: []},
            ],
          },
        ])
      })

      test('a strike-through code span starting the block before a space wraps the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 's1',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's2', text: ' c', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('~~`b`~~ c')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 'k1',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 'k2', text: ' c', marks: []},
            ],
          },
        ])
      })

      test('a strike-through code span ending the block after a space wraps the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a ', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a ~~`b`~~')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a ', marks: []},
              {
                _type: 'span',
                _key: 'k2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
            ],
          },
        ])
      })

      test('an underlined code span between letters wraps the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['underline', 'code'],
              },
              {_type: 'span', _key: 's3', text: 'c', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a<u>`b`</u>c')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: []},
              {
                _type: 'span',
                _key: 'k2',
                text: 'b',
                marks: ['underline', 'code'],
              },
              {_type: 'span', _key: 'k3', text: 'c', marks: []},
            ],
          },
        ])
      })

      test('a linked code span between letters wraps the code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [
              {_type: 'link', _key: 'm1', href: 'https://example.com'},
            ],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: []},
              {_type: 'span', _key: 's2', text: 'b', marks: ['m1', 'code']},
              {_type: 'span', _key: 's3', text: 'c', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a[`b`](https://example.com)c')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [
              {_type: 'link', _key: 'k2', href: 'https://example.com'},
            ],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: []},
              {_type: 'span', _key: 'k3', text: 'b', marks: ['k2', 'code']},
              {_type: 'span', _key: 'k4', text: 'c', marks: []},
            ],
          },
        ])
      })

      test('a strong code span touching a plain code span between letters keeps its mark', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'x', marks: []},
              {_type: 'span', _key: 's2', text: 'a', marks: ['strong', 'code']},
              {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
              {_type: 'span', _key: 's4', text: 'y', marks: []},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('&#x78;**`a`**`b`y')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'x', marks: []},
              {_type: 'span', _key: 'k2', text: 'a', marks: ['strong', 'code']},
              {_type: 'span', _key: 'k3', text: 'b', marks: ['code']},
              {_type: 'span', _key: 'k4', text: 'y', marks: []},
            ],
          },
        ])
      })

      test('an emphasized code span touching a plain code span between letters keeps its mark', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'x', marks: []},
              {_type: 'span', _key: 's2', text: 'a', marks: ['em', 'code']},
              {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
              {_type: 'span', _key: 's4', text: 'y', marks: []},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('&#x78;*`a`*`b`y')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'x', marks: []},
              {_type: 'span', _key: 'k2', text: 'a', marks: ['em', 'code']},
              {_type: 'span', _key: 'k3', text: 'b', marks: ['code']},
              {_type: 'span', _key: 'k4', text: 'y', marks: []},
            ],
          },
        ])
      })

      test('an underlined code span touching a plain code span between letters stays separate', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'x', marks: []},
              {
                _type: 'span',
                _key: 's2',
                text: 'a',
                marks: ['underline', 'code'],
              },
              {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
              {_type: 'span', _key: 's4', text: 'y', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('x<u>`a`</u>`b`y')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 'k1',
                text: 'x',
                marks: [],
              },
              {
                _type: 'span',
                _key: 'k2',
                text: 'a',
                marks: ['underline', 'code'],
              },
              {_type: 'span', _key: 'k3', text: 'b', marks: ['code']},
              {_type: 'span', _key: 'k4', text: 'y', marks: []},
            ],
          },
        ])
      })

      test('a strong code span touching a plain code span stays separate', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['strong', 'code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('**`a`**`b`')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: ['strong', 'code']},
              {_type: 'span', _key: 'k2', text: 'b', marks: ['code']},
            ],
          },
        ])
      })

      test('a plain code span touching a strong code span stays separate', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['strong', 'code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('`a`**`b`**')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 'k2', text: 'b', marks: ['strong', 'code']},
            ],
          },
        ])
      })

      test('a linked code span touching a plain code span stays separate', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [
              {_type: 'link', _key: 'm1', href: 'https://example.com'},
            ],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['m1', 'code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('[`a`](https://example.com)`b`')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [
              {_type: 'link', _key: 'k1', href: 'https://example.com'},
            ],
            children: [
              {_type: 'span', _key: 'k2', text: 'a', marks: ['k1', 'code']},
              {_type: 'span', _key: 'k3', text: 'b', marks: ['code']},
            ],
          },
        ])
      })

      test('a plain code span touching a strike-through code span stays separate', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {
                _type: 'span',
                _key: 's2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('`a`~~`b`~~')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: ['code']},
              {
                _type: 'span',
                _key: 'k2',
                text: 'b',
                marks: ['strike-through', 'code'],
              },
            ],
          },
        ])
      })

      test('an underlined code span touching a plain code span stays separate', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 's1',
                text: 'a',
                marks: ['underline', 'code'],
              },
              {_type: 'span', _key: 's2', text: 'b', marks: ['code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('<u>`a`</u>`b`')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: 'k1',
                text: 'a',
                marks: ['underline', 'code'],
              },
              {_type: 'span', _key: 'k2', text: 'b', marks: ['code']},
            ],
          },
        ])
      })

      test('a strong code span between two plain code spans stays separate on both sides', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['strong', 'code']},
              {_type: 'span', _key: 's3', text: 'c', marks: ['code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('`a`**`b`**`c`')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 'k2', text: 'b', marks: ['strong', 'code']},
              {_type: 'span', _key: 'k3', text: 'c', marks: ['code']},
            ],
          },
        ])
      })

      test('a code span ending in a backtick keeps its padded fence next to a strong code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a`', marks: ['code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['strong', 'code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('`` a` ``**`b`**')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a`', marks: ['code']},
              {_type: 'span', _key: 'k2', text: 'b', marks: ['strong', 'code']},
            ],
          },
        ])
      })

      test('touching code spans inside surrounding text stay separate', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'x ', marks: []},
              {_type: 'span', _key: 's2', text: 'a', marks: ['strong', 'code']},
              {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
              {_type: 'span', _key: 's4', text: ' y', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('x **`a`**`b` y')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'x ', marks: []},
              {_type: 'span', _key: 'k2', text: 'a', marks: ['strong', 'code']},
              {_type: 'span', _key: 'k3', text: 'b', marks: ['code']},
              {_type: 'span', _key: 'k4', text: ' y', marks: []},
            ],
          },
        ])
      })

      test('two touching code spans carrying the same marks write as one code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('`ab`')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'ab', marks: ['code']},
            ],
          },
        ])
      })

      test('a custom `code` renderer keeps the text of every touching code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['other', 'code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText, {
          marks: {
            code: ({children}) => children,
            other: ({children}) => children,
          },
        })
        expect(markdown).toBe('ab')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: 'k1', text: 'ab', marks: []}],
          },
        ])
      })

      test('a custom mark renderer writing its own `text` writes that text once', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['other', 'code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText, {
          marks: {other: ({text}) => text},
        })
        expect(markdown).toBe('`ab`')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'ab', marks: ['code']},
            ],
          },
        ])
      })

      test('a custom mark renderer writing nothing leaves one code span, not two touching ones', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['omit', 'code']},
              {_type: 'span', _key: 's3', text: 'c', marks: ['code']},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText, {
          marks: {omit: () => ''},
        })
        expect(markdown).toBe('`abc`')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'abc', marks: ['code']},
            ],
          },
        ])
      })

      test('an empty span carrying another mark between two code spans writes neither the mark nor a second code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: '', marks: ['strong', 'code']},
              {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('`ab`')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'ab', marks: ['code']},
            ],
          },
        ])
      })

      test('an empty strike-through code span between two code spans writes neither the mark nor a second code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {
                _type: 'span',
                _key: 's2',
                text: '',
                marks: ['strike-through', 'code'],
              },
              {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('`ab`')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'ab', marks: ['code']},
            ],
          },
        ])
      })

      test('an empty underlined code span between two code spans writes neither the mark nor a second code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {
                _type: 'span',
                _key: 's2',
                text: '',
                marks: ['underline', 'code'],
              },
              {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('`ab`')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'ab', marks: ['code']},
            ],
          },
        ])
      })

      test('an empty linked code span between two code spans writes neither the link nor a second code span', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [
              {_type: 'link', _key: 'm1', href: 'https://example.com'},
            ],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: '', marks: ['m1', 'code']},
              {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('`ab`')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'ab', marks: ['code']},
            ],
          },
        ])
      })

      test('an empty code span between a strong code span and a plain code span keeps them apart', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['strong', 'code']},
              {_type: 'span', _key: 's2', text: '', marks: ['code']},
              {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('**`a`**`b`')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: ['strong', 'code']},
              {_type: 'span', _key: 'k2', text: 'b', marks: ['code']},
            ],
          },
        ])
      })

      test('an empty marked code span before a code span at the block start writes nothing of its own', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: '', marks: ['strong', 'code']},
              {_type: 'span', _key: 's2', text: 'b', marks: ['code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('`b`')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: 'k1', text: 'b', marks: ['code']}],
          },
        ])
      })

      test('an empty marked code span after a code span at the block end writes nothing of its own', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: '', marks: ['strong', 'code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('`a`')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: 'k1', text: 'a', marks: ['code']}],
          },
        ])
      })

      test('an empty code span after a strong code span at the block end writes no bare fence', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'x', marks: ['strong', 'code']},
              {_type: 'span', _key: 's2', text: '', marks: ['code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('**`x`**')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'x', marks: ['strong', 'code']},
            ],
          },
        ])
      })

      test('an empty code span before a strong code span at the block start writes no bare fence', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: '', marks: ['code']},
              {_type: 'span', _key: 's2', text: 'x', marks: ['strong', 'code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('**`x`**')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'x', marks: ['strong', 'code']},
            ],
          },
        ])
      })

      test('an empty marked code span between a code span and a strong code span keeps the marks of both', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 's2', text: '', marks: ['strong', 'code']},
              {_type: 'span', _key: 's3', text: 'b', marks: ['strong', 'code']},
            ],
          },
        ]

        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(portableText, {onDegradation})
        expect(markdown).toBe('`a`**`b`**')
        expect(onDegradation).not.toHaveBeenCalled()

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 'k1', text: 'a', marks: ['code']},
              {_type: 'span', _key: 'k2', text: 'b', marks: ['strong', 'code']},
            ],
          },
        ])
      })
    })
  })

  describe('block renderer', () => {
    test('a single function renders every block style', () => {
      const portableText = markdownToPortableText('# Title\n\npara')

      expect(
        portableTextToMarkdown(portableText, {
          block: ({value}) => `[${value.style}]`,
        }),
      ).toBe('[h1]\n\n[normal]')
    })
  })

  describe('link', () => {
    const markdown = 'foo [bar](https://example.com) baz'
    const portableText = markdownToPortableText(markdown)

    test('default renderer', () => {
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('custom renderer', () => {
      expect(
        portableTextToMarkdown(portableText, {
          marks: {
            link: ({children, value}) =>
              `<a href="${value.href}">${children}</a>`,
          },
        }),
      ).toBe('foo <a href="https://example.com">bar</a> baz')
    })

    test('with title', () => {
      const markdown = 'foo [bar](https://example.com "Link Title") baz'
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('with quote in title', () => {
      const keyGenerator = createTestKeyGenerator()
      const linkKey = keyGenerator()
      const portableText = [
        {
          _key: keyGenerator(),
          _type: 'block',
          children: [
            {
              _key: keyGenerator(),
              _type: 'span',
              text: 'click here',
              marks: [linkKey],
            },
          ],
          style: 'normal',
          markDefs: [
            {
              _key: linkKey,
              _type: 'link',
              href: 'https://example.com',
              title: 'My "Cool" Page',
            },
          ],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '[click here](https://example.com "My \\"Cool\\" Page")',
      )
    })

    test('escaped link', () => {
      const markdownIn = 'foo [b\\[ar](https://example.com) baz'
      const markdownOut = 'foo [b\\[ar](https://example.com) baz'
      const portableText = markdownToPortableText(markdownIn)
      expect(portableTextToMarkdown(portableText)).toBe(markdownOut)
    })

    test('link with bracket in text', () => {
      const keyGenerator = createTestKeyGenerator()
      const linkKey = keyGenerator()
      const portableText = [
        {
          _key: keyGenerator(),
          _type: 'block',
          children: [
            {
              _key: keyGenerator(),
              _type: 'span',
              text: 'foo ',
              marks: [],
            },
            {
              _key: keyGenerator(),
              _type: 'span',
              text: 'b[ar',
              marks: [linkKey],
            },
            {
              _key: keyGenerator(),
              _type: 'span',
              text: ' baz',
              marks: [],
            },
          ],
          style: 'normal',
          markDefs: [
            {
              _key: linkKey,
              _type: 'link',
              href: 'https://example.com',
            },
          ],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        'foo [b\\[ar](https://example.com) baz',
      )
    })

    test('link with bracket in text and link', () => {
      const keyGenerator = createTestKeyGenerator()
      const linkKey = keyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo ',
              marks: [],
            },
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'b[ar',
              marks: [linkKey],
            },
            {
              _type: 'span',
              _key: keyGenerator(),
              text: ' baz',
              marks: [],
            },
          ],
          markDefs: [
            {
              _key: linkKey,
              _type: 'link',
              href: 'https://en.wikipedia.org/wiki/Antenna_(radio)',
            },
          ],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        'foo [b\\[ar](https://en.wikipedia.org/wiki/Antenna_(radio)) baz',
      )
    })

    test('link with backslash in text', () => {
      const markdownIn = 'foo [b\\ar](https://example.com) baz'
      const markdownOut = 'foo [b\\\\ar](https://example.com) baz'
      const portableText = markdownToPortableText(markdownIn)
      expect(portableTextToMarkdown(portableText)).toBe(markdownOut)
    })

    test('link with backslash before bracket in text', () => {
      const keyGenerator = createTestKeyGenerator()
      const linkKey = keyGenerator()
      const portableText = [
        {
          _key: keyGenerator(),
          _type: 'block',
          children: [
            {
              _key: keyGenerator(),
              _type: 'span',
              text: 'foo ',
              marks: [],
            },
            {
              _key: keyGenerator(),
              _type: 'span',
              text: 'b\\]ar',
              marks: [linkKey],
            },
            {
              _key: keyGenerator(),
              _type: 'span',
              text: ' baz',
              marks: [],
            },
          ],
          style: 'normal',
          markDefs: [
            {
              _key: linkKey,
              _type: 'link',
              href: 'https://example.com',
            },
          ],
        },
      ]
      // Should produce: click [a\\\]b](https://example.com) here
      // But currently produces: click [a\\]b](https://example.com) here
      // which parses as link text "a\" with "b](..." outside the link
      expect(portableTextToMarkdown(portableText)).toBe(
        'foo [b\\\\\\]ar](https://example.com) baz',
      )
    })

    test('link label containing "](" round-trips instead of double-escaping into a lost label and destination', () => {
      // The label's own `]` is already escaped once by
      // `escapeLinkLabelBrackets`; the line-level `]`-before-`(` rule must
      // skip it too, or the second backslash reopens the label early on
      // reparse.
      const inKeys = createTestKeyGenerator()
      const linkKey = inKeys()
      const portableText = [
        {
          _type: 'block',
          _key: inKeys(),
          style: 'normal',
          children: [
            {_type: 'span', _key: inKeys(), text: 'a](b', marks: [linkKey]},
          ],
          markDefs: [
            {_key: linkKey, _type: 'link', href: 'https://example.com'},
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('[a\\](b](https://example.com)')

      const outKeys = createTestKeyGenerator()
      const outBlockKey = outKeys()
      const outLinkKey = outKeys()
      const outSpanKey = outKeys()
      const reparsed = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })
      expect(reparsed).toEqual([
        {
          _type: 'block',
          _key: outBlockKey,
          style: 'normal',
          markDefs: [
            {_key: outLinkKey, _type: 'link', href: 'https://example.com'},
          ],
          children: [
            {
              _type: 'span',
              _key: outSpanKey,
              text: 'a](b',
              marks: [outLinkKey],
            },
          ],
        },
      ])
    })
  })

  describe('hard breaks', () => {
    test('a URL ending in a backslash keeps its break in a heading', () => {
      const markdown = portableTextToMarkdown([
        {
          _type: 'block',
          style: 'h3',
          markDefs: [],
          children: [{_type: 'span', text: 'http://e.co/a\\\nb', marks: []}],
        },
      ])
      expect(markdown).toEqual('### http://e.co/a\\\\<br>b')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h3',
          markDefs: [{_key: 'k1', _type: 'link', href: 'http://e.co/a'}],
          children: [
            {_type: 'span', _key: 'k2', text: 'http://e.co/a', marks: ['k1']},
            {_type: 'span', _key: 'k3', text: '\\\nb', marks: []},
          ],
        },
      ])
    })

    test('a URL ending in a backslash keeps its break in a table cell', () => {
      const markdown = portableTextToMarkdown([
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', text: 'http://e.co/a\\\nb', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
      expect(markdown).toEqual('| http://e.co/a\\\\<br />b |\n| --- |')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'table',
          _key: 'k6',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: 'k5',
              cells: [
                {
                  _type: 'cell',
                  _key: 'k4',
                  value: [
                    {
                      _type: 'block',
                      _key: 'k0',
                      style: 'normal',
                      markDefs: [
                        {_key: 'k1', _type: 'link', href: 'http://e.co/a'},
                      ],
                      children: [
                        {
                          _type: 'span',
                          _key: 'k2',
                          text: 'http://e.co/a',
                          marks: ['k1'],
                        },
                        {_type: 'span', _key: 'k3', text: '\\\nb', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('a custom table renderer cannot leave a cell break on a later root render', () => {
      const block = {
        _type: 'block',
        _key: 'b1',
        style: 'normal',
        markDefs: [],
        children: [{_type: 'span', _key: 's1', text: 'a\nb', marks: []}],
      }
      const table = {
        _type: 'table',
        _key: 't1',
        headerRows: 1,
        rows: [
          {
            _type: 'row',
            _key: 'r1',
            cells: [{_type: 'cell', _key: 'c1', value: [block]}],
          },
        ],
      }
      portableTextToMarkdown([table], {
        types: {
          table: (options) =>
            DefaultTableRenderer({...options, renderNode: () => 'CELL'}),
        },
      })
      expect(portableTextToMarkdown([block])).toBe('a  \nb')
    })

    test('literal break text between a URL and email survives a round trip', () => {
      const markdown = portableTextToMarkdown([
        {
          _type: 'block',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', text: 'http://e.co<br>a@b.co', marks: []}],
        },
      ])
      expect(markdown).toEqual('http://e.co\\<br>a@b.co')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [
            {_key: 'k1', _type: 'link', href: 'http://e.co'},
            {_key: 'k4', _type: 'link', href: 'mailto:a@b.co'},
          ],
          children: [
            {_type: 'span', _key: 'k2', text: 'http://e.co', marks: ['k1']},
            {_type: 'span', _key: 'k3', text: '<br>', marks: []},
            {_type: 'span', _key: 'k5', text: 'a@b.co', marks: ['k4']},
          ],
        },
      ])
    })

    test('break tags write root h3', () => {
      const value = [
        {
          _type: 'block',
          style: 'h3',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('### foo<br>bar')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'block',
          style: 'h3',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ])
    })
    test('break tags write list h3', () => {
      const value = [
        {
          _type: 'block',
          style: 'h3',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
          listItem: 'bullet',
          level: 1,
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('- ### foo<br>bar')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual(value)
    })
    test('break tags write custom heading', () => {
      const value = [
        {
          _type: 'block',
          style: 'h3',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ]
      const markdown = portableTextToMarkdown(value, {
        block: {h3: ({children}) => `### ${children}`},
      })
      expect(markdown).toBe('### foo<br>bar')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'block',
          style: 'h3',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ])
    })
    test('break tags write h1 without mark definitions', () => {
      const value = [
        {
          _type: 'block',
          style: 'h1',
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('# foo<br>bar')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'block',
          style: 'h1',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ])
    })
    test('break tags write middle cell break', () => {
      const value = [
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'foo\nbar', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('| foo<br />bar |\n| --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'foo\nbar', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write middle cell break in callout', () => {
      const value = [
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [
                            {_type: 'span', text: 'foo\nbar', marks: []},
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('> [!NOTE]\n> | foo<br />bar |\n> | --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [
                            {_type: 'span', text: 'foo\nbar', marks: []},
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write leading cell break', () => {
      const value = [
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: '\nfoo', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('| <br />foo |\n| --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: '\nfoo', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write leading cell break in callout', () => {
      const value = [
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [{_type: 'span', text: '\nfoo', marks: []}],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('> [!NOTE]\n> | <br />foo |\n> | --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [{_type: 'span', text: '\nfoo', marks: []}],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write trailing cell break', () => {
      const value = [
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'foo\n', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('| foo<br /> |\n| --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'foo\n', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write trailing cell break in callout', () => {
      const value = [
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [{_type: 'span', text: 'foo\n', marks: []}],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('> [!NOTE]\n> | foo<br /> |\n> | --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [{_type: 'span', text: 'foo\n', marks: []}],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write consecutive cell break', () => {
      const value = [
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', text: 'foo\n\nbar', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('| foo<br /><br />bar |\n| --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', text: 'foo\n\nbar', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write consecutive cell break in callout', () => {
      const value = [
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [
                            {_type: 'span', text: 'foo\n\nbar', marks: []},
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('> [!NOTE]\n> | foo<br /><br />bar |\n> | --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [
                            {_type: 'span', text: 'foo\n\nbar', marks: []},
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write backslash cell break', () => {
      const value = [
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', text: 'foo\\\nbar', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('| foo\\\\<br />bar |\n| --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', text: 'foo\\\nbar', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write backslash cell break in callout', () => {
      const value = [
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [
                            {_type: 'span', text: 'foo\\\nbar', marks: []},
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('> [!NOTE]\n> | foo\\\\<br />bar |\n> | --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [
                            {_type: 'span', text: 'foo\\\nbar', marks: []},
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write cell break before paragraph', () => {
      const value = [
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'foo\n', marks: []}],
                    },
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'bar', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('| foo<br /><br><br>bar |\n| --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'foo\n', marks: []}],
                    },
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'bar', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write cell break before paragraph in callout', () => {
      const value = [
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [{_type: 'span', text: 'foo\n', marks: []}],
                        },
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [{_type: 'span', text: 'bar', marks: []}],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('> [!NOTE]\n> | foo<br /><br><br>bar |\n> | --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'callout',
          tone: 'note',
          content: [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [{_type: 'span', text: 'foo\n', marks: []}],
                        },
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [{_type: 'span', text: 'bar', marks: []}],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags write h1 setext control', () => {
      const value = [
        {
          _type: 'block',
          style: 'h1',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('foo  \nbar\n===')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'block',
          style: 'h1',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ])
    })
    test('break tags write h2 setext control', () => {
      const value = [
        {
          _type: 'block',
          style: 'h2',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('foo  \nbar\n---')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'block',
          style: 'h2',
          markDefs: [],
          children: [{_type: 'span', text: 'foo\nbar', marks: []}],
        },
      ])
    })
    test('break tags write plain cell control', () => {
      const value = [
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'foo', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(value)
      expect(markdown).toBe('| foo |\n| --- |')
      expect(
        JSON.parse(
          JSON.stringify(markdownToPortableText(markdown), (key, value) =>
            key === '_key' ? undefined : value,
          ),
        ),
      ).toEqual([
        {
          _type: 'table',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              cells: [
                {
                  _type: 'cell',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      markDefs: [],
                      children: [{_type: 'span', text: 'foo', marks: []}],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })
    test('break tags preserve custom hardBreak in heading control', () => {
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'block',
              style: 'h3',
              markDefs: [],
              children: [{_type: 'span', text: 'foo\nbar', marks: []}],
            },
          ],
          {hardBreak: () => '!'},
        ),
      ).toBe('### foo!bar')
    })
    test('break tags preserve custom hardBreak in cell control', () => {
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [
                        {
                          _type: 'block',
                          style: 'normal',
                          markDefs: [],
                          children: [
                            {_type: 'span', text: 'foo\nbar', marks: []},
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
          {hardBreak: () => '!'},
        ),
      ).toBe('| foo!bar |\n| --- |')
    })

    test('default', () => {
      const markdown = 'foo  \nbar  \nbaz'
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('trailing newline', () => {
      const markdownIn = 'foo\n'
      const markdownOut = 'foo'
      const portableText = markdownToPortableText(markdownIn)
      expect(portableTextToMarkdown(portableText)).toBe(markdownOut)
    })

    test('custom renderer', () => {
      const markdownIn = 'foo  \nbar  \nbaz'
      const markdownOut = 'foo<br />bar<br />baz'
      const portableText = markdownToPortableText(markdownIn)
      expect(
        portableTextToMarkdown(portableText, {
          hardBreak: () => '<br />',
        }),
      ).toBe(markdownOut)
    })

    test('from explicit PT with newline in span', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          children: [{_type: 'span', _key: 'k1', text: 'foo\nbar', marks: []}],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('foo  \nbar')
    })

    test('an emphasis run spanning a custom hard break with no newline of its own round-trips instead of turning into markup', () => {
      // `<br />` carries no newline: the leaves on either side land on the
      // same rendered line, so the two `_` can pair up into an `em` on
      // reparse unless the plan walls the break off instead of treating it
      // as a real line boundary.
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          children: [{_type: 'span', _key: 'k1', text: 'a _\n_ b', marks: []}],
          markDefs: [],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        hardBreak: () => '<br />',
      })
      expect(markdown).toBe('a \\_<br />\\_ b')

      const reparsed = markdownToPortableText(markdown, {
        html: {inline: 'text'},
      })
      const block = reparsed.at(0)
      if (!block || !isPortableTextBlock(block)) {
        throw new Error('Expected the first node to be a portable text block')
      }
      expect(
        block.children
          .filter(isPortableTextSpan)
          .map((span) => span.text)
          .join(''),
      ).toBe('a _\n_ b')
    })

    test('the same underscore shape stays unescaped and round-trips with the default hard break, unaffected by the sentinel fix', () => {
      // markdown-it itself never pairs a delimiter run across a `hardbreak`
      // token, so the default renderer (a real newline) never needed
      // escaping here; the sentinel only changes behavior for a renderer
      // whose hard-break output carries no newline.
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          children: [{_type: 'span', _key: 'k1', text: 'a _\n_ b', marks: []}],
          markDefs: [],
        },
      ]

      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('a _  \n_ b')

      const reparsed = markdownToPortableText(markdown)
      const block = reparsed.at(0)
      if (!block || !isPortableTextBlock(block)) {
        throw new Error('Expected the first node to be a portable text block')
      }
      expect(
        block.children
          .filter(isPortableTextSpan)
          .map((span) => span.text)
          .join(''),
      ).toBe('a _\n_ b')
      expect(
        block.children.every(
          (child) => !isPortableTextSpan(child) || !child.marks?.includes('em'),
        ),
      ).toBe(true)
    })

    test('multiple hard breaks from explicit PT', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          children: [
            {_type: 'span', _key: 'k1', text: 'foo\nbar\nbaz', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('foo  \nbar  \nbaz')
    })

    test('hard break in list item from explicit PT', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          listItem: 'bullet',
          level: 1,
          children: [{_type: 'span', _key: 'k1', text: 'foo\nbar', marks: []}],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('- foo  \nbar')
    })

    test('an empty line between hard breaks uses a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('foo  \n\\\nbar')
    })

    test('two empty lines between hard breaks use a backslash break each', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('foo  \n\\\n\\\nbar')
    })

    test('an empty line between hard breaks in a blockquote uses a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'blockquote',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('> foo  \n> \\\n> bar')
    })

    test('a hard break in a quoted list item stays in the item', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          listItem: 'bullet',
          level: 1,
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'foo\nbar', marks: []}],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('- > foo  \n  > bar')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual(portableText)
    })

    test('a hard break in a quoted task item stays in the task', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          listItem: 'task',
          level: 1,
          checked: true,
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'foo\nbar', marks: []}],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('- [x] > foo  \n  bar')
    })

    test('an empty line in a quoted task item stays in the task', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          listItem: 'task',
          level: 1,
          checked: true,
          markDefs: [],
          children: [
            {_type: 'span', _key: 'k1', text: 'foo\n\nbar', marks: []},
          ],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '- [x] > foo  \n  \\\n  bar',
      )
    })

    test('a quoted task item ending in a hard break gains no backslash', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          listItem: 'task',
          level: 1,
          checked: true,
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'foo\n', marks: []}],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('- [x] > foo')
    })

    test('a quoted task item keeps a non-breaking space at the end of a line', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          listItem: 'task',
          level: 1,
          checked: true,
          markDefs: [],
          children: [
            {
              _type: 'span',
              _key: 'k1',
              text: 'foo\n\u00a0\nbar\u00a0',
              marks: [],
            },
          ],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '- [x] > foo  \n  \u00a0  \n  bar\u00a0',
      )
    })

    test('a hard break in a quoted numbered list item stays in the item', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          listItem: 'number',
          level: 1,
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'foo\nbar', marks: []}],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('1. > foo  \n   > bar')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual(portableText)
    })

    test('a hard break in a nested quoted list item stays in the item', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          listItem: 'bullet',
          level: 1,
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'foo', marks: []}],
        },
        {
          _type: 'block',
          _key: 'k2',
          style: 'blockquote',
          listItem: 'bullet',
          level: 2,
          markDefs: [],
          children: [{_type: 'span', _key: 'k3', text: 'bar\nbaz', marks: []}],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('- foo\n   - > bar  \n     > baz')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual(portableText)
    })

    test('an empty line between hard breaks in a quoted list item stays in the item', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'k0',
          style: 'blockquote',
          listItem: 'bullet',
          level: 1,
          markDefs: [],
          children: [
            {_type: 'span', _key: 'k1', text: 'foo\n\nbar', marks: []},
          ],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('- > foo  \n  > \\\n  > bar')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual(portableText)
    })

    test('an empty line between hard breaks in a list item uses a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'bullet',
          level: 1,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('- foo  \n\\\nbar')
    })

    test('an empty line between hard breaks in a nested list item keeps the default break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'bullet',
          level: 2,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('- foo  \n  \nbar')
    })

    test('an empty line between hard breaks in a heading keeps the default break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h3',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('### foo<br><br>bar')
    })

    test('an empty line between hard breaks keeps a custom hard break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(
        portableTextToMarkdown(portableText, {hardBreak: () => '  \n'}),
      ).toBe('foo  \n  \nbar')
    })

    test('an empty line between hard breaks keeps the default break with a custom block spacing', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'baz', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(
        portableTextToMarkdown(portableText, {blockSpacing: () => ''}),
      ).toBe('foo  \n  \nbarbaz')
    })

    test('an empty line between hard breaks uses a backslash break when the text next to strong delimiters is escaped', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: '**\n\n**',
              marks: ['strong'],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '**\\*\\*  \n\\\n\\*\\***',
      )
    })

    test('an empty line between hard breaks uses a backslash break when the text before a closing strong delimiter is escaped', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\n**',
              marks: ['strong'],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('**foo  \n\\\n\\*\\***')
    })

    test('an empty line between hard breaks keeps the default break when an empty strike-through span opens a fence', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\n\n', marks: []},
            {
              _type: 'span',
              _key: keyGenerator(),
              text: '',
              marks: ['strike-through'],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('foo  \n  \n~~~~')
    })

    test('an empty line between hard breaks keeps the default break when a leading underline tag opens an HTML block', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: '\nfoo\n\nbar',
              marks: ['underline'],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '<u>  \nfoo  \n  \nbar</u>',
      )
    })

    test('an empty line between hard breaks keeps the default break when a leading empty strike-through span opens a fence', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: '',
              marks: ['strike-through'],
            },
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('~~~~foo  \n  \nbar')
    })

    test('an empty line between hard breaks keeps the default break inside an HTML block the previous block leaves open', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {_type: 'html', _key: keyGenerator(), html: '<pre>'},
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '<pre>\n\nfoo  \n  \nbar',
      )
    })

    test('an empty line between hard breaks keeps the default break inside an HTML comment the previous block leaves open', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {_type: 'html', _key: keyGenerator(), html: '<!--'},
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '<!--\n\nfoo  \n  \nbar',
      )
    })

    test('an empty line between hard breaks keeps the default break inside an HTML block opened two blocks earlier', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {_type: 'html', _key: keyGenerator(), html: '<pre>'},
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'baz', marks: []},
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '<pre>\n\nbaz\n\nfoo  \n  \nbar',
      )
    })

    test('an empty line between hard breaks keeps the default break inside an HTML comment opened three blocks earlier', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {_type: 'html', _key: keyGenerator(), html: '<!--'},
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'baz', marks: []},
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'qux', marks: []},
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '<!--\n\nbaz\n\nqux\n\nfoo  \n  \nbar',
      )
    })

    test('an empty line between hard breaks keeps the default break inside a fence a custom renderer leaves open', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {_type: 'opener', _key: keyGenerator()},
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(
        portableTextToMarkdown(portableText, {
          types: {opener: () => '```'},
        }),
      ).toBe('```\n\nfoo  \n  \nbar')
    })

    test('an empty line between hard breaks keeps the default break when the backslash form would pull the next block into the list item', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'bullet',
          level: 1,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
        {_type: 'indented', _key: keyGenerator()},
      ]
      expect(
        portableTextToMarkdown(portableText, {
          types: {indented: () => '  baz'},
        }),
      ).toBe('- foo  \n  \nbar\n\n  baz')
    })

    test('an empty line between hard breaks in the first block uses a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'baz', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('foo  \n\\\nbar\n\nbaz')
    })

    test('an empty line between hard breaks after a dropped empty block uses a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: '', marks: []},
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('foo  \n\\\nbar')
    })

    test('an empty line between hard breaks in two adjacent blocks uses a backslash break in each', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'baz\n\nqux',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        'foo  \n\\\nbar\n\nbaz  \n\\\nqux',
      )
    })

    test('an empty line between hard breaks in two adjacent list items uses a backslash break in each', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'bullet',
          level: 1,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'bullet',
          level: 1,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'baz\n\nqux',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '- foo  \n\\\nbar\n- baz  \n\\\nqux',
      )
    })

    test('an empty line between hard breaks in a list item followed by a paragraph uses a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'bullet',
          level: 1,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'baz', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '- foo  \n\\\nbar\n\nbaz',
      )
    })

    test('an empty line between hard breaks in a blockquote followed by a blockquote uses a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'blockquote',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'blockquote',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'baz', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '> foo  \n> \\\n> bar\n>\n> baz',
      )
    })

    test('an empty line between hard breaks uses a backslash break in every block when the escaped strong text no longer needs the default break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: '**\n\n**',
              marks: ['strong'],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'baz\n\nqux',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        'foo  \n\\\nbar\n\n**\\*\\*  \n\\\n\\*\\***\n\nbaz  \n\\\nqux',
      )
    })

    describe('a line break that ends bold, italic or strike-through', () => {
      const keyGenerator = createTestKeyGenerator()
      const span = (text: string, marks: Array<string> = []) => ({
        _type: 'span',
        _key: keyGenerator(),
        text,
        marks,
      })
      const block = (
        children: Array<ReturnType<typeof span>>,
        markDefs: Array<Record<string, string>> = [],
        extra: Record<string, unknown> = {},
      ) => ({
        _type: 'block',
        _key: keyGenerator(),
        style: 'normal',
        markDefs,
        children,
        ...extra,
      })
      // The text and marks a reader finds in the markdown, with link marks
      // named by their href.
      const readBack = (markdown: string) =>
        markdownToPortableText(markdown).map((node) => {
          const {children = [], markDefs = []} = node as unknown as {
            children?: Array<{text: string; marks?: Array<string>}>
            markDefs?: Array<{_key: string; href?: string}>
          }
          return children.map((child) => [
            child.text,
            (child.marks ?? []).map(
              (mark) => markDefs.find((def) => def._key === mark)?.href ?? mark,
            ),
          ])
        })

      test.each(['em', 'strong', 'strike-through'])(
        '%s ending in a line break is closed before the break',
        (mark) => {
          const delimiter = {'em': '*', 'strong': '**', 'strike-through': '~~'}[
            mark
          ]
          const markdown = portableTextToMarkdown([
            block([span('foo\n', [mark]), span('after')]),
          ])
          expect(markdown).toBe(`${delimiter}foo${delimiter}  \nafter`)
          expect(readBack(markdown)).toEqual([
            [
              ['foo', [mark]],
              ['\nafter', []],
            ],
          ])
        },
      )

      test('em with a break at the end of the block', () => {
        const markdown = portableTextToMarkdown([
          block([span('foo\n', ['em'])]),
        ])
        expect(markdown).toBe('*foo*  \n')
        expect(readBack(markdown)).toEqual([[['foo', ['em']]]])
      })

      test('em holding only a line break', () => {
        const markdown = portableTextToMarkdown([
          block([span('a'), span('\n', ['em']), span('after')]),
        ])
        expect(markdown).toBe('a  \nafter')
        expect(readBack(markdown)).toEqual([[['a\nafter', []]]])
      })

      test('em holding strong that ends in a line break', () => {
        const markdown = portableTextToMarkdown([
          block([
            span('a', ['em']),
            span('foo\n', ['em', 'strong']),
            span('after'),
          ]),
        ])
        expect(markdown).toBe('_a**foo**_  \nafter')
        expect(readBack(markdown)).toEqual([
          [
            ['a', ['em']],
            ['foo', ['em', 'strong']],
            ['\nafter', []],
          ],
        ])
      })

      test('a line break stays inside a link that holds the emphasis', () => {
        const markdown = portableTextToMarkdown([
          block(
            [span('foo\n', ['em', 'l1']), span('after')],
            [{_key: 'l1', _type: 'link', href: 'https://example.com'}],
          ),
        ])
        expect(markdown).toBe('[*foo*  \n](https://example.com)after')
        expect(readBack(markdown)).toEqual([
          [
            ['foo', ['https://example.com', 'em']],
            ['\n', ['https://example.com']],
            ['after', []],
          ],
        ])
      })

      test('a line break inside a link stays inside it when emphasis holds the link', () => {
        const markdown = portableTextToMarkdown([
          block(
            [span('x', ['em']), span('foo\n', ['em', 'l1']), span('after')],
            [{_key: 'l1', _type: 'link', href: 'https://example.com'}],
          ),
        ])
        expect(markdown).toBe('*x[foo  \n](https://example.com)*&#x61;fter')
        expect(readBack(markdown)).toEqual([
          [
            ['x', ['em']],
            ['foo\n', ['em', 'https://example.com']],
            ['after', []],
          ],
        ])
      })

      test('the break after emphasis ends a list item without a stray marker', () => {
        const markdown = portableTextToMarkdown([
          block([span('foo\n\n', ['em'])], [], {listItem: 'number', level: 1}),
          block([span('bar')], [], {listItem: 'number', level: 1}),
        ])
        expect(markdown).toBe('1. *foo*  \n  \n\n2. bar')
        expect(readBack(markdown)).toEqual([[['foo', ['em']]], [['bar', []]]])
      })

      test('a heading keeps its break tag inside the emphasis', () => {
        expect(
          portableTextToMarkdown([
            {...block([span('foo\n', ['em']), span('after')]), style: 'h2'},
          ]),
        ).toBe('## *foo<br>*&#x61;fter')
      })

      test('a table cell keeps its break tag inside the emphasis', () => {
        expect(
          portableTextToMarkdown([
            {
              _type: 'table',
              headerRows: 1,
              rows: [
                {
                  _type: 'row',
                  cells: [
                    {
                      _type: 'cell',
                      value: [block([span('foo\n', ['em']), span('after')])],
                    },
                  ],
                },
              ],
            },
          ]),
        ).toBe('| *foo<br />*&#x61;fter |\n| --- |')
      })

      test('a decorator dropped from emphasis that holds no text is still reported', () => {
        const onDegradation = vi.fn()
        const markdown = portableTextToMarkdown(
          [
            block([
              span('', ['em', 'highlight']),
              span('\n', ['em']),
              span('after'),
            ]),
          ],
          {onDegradation},
        )
        expect(markdown).toBe('  \nafter')
        expect(
          onDegradation.mock.calls[0]?.[0].degradations.map(
            (degradation: {type: string}) => degradation.type,
          ),
        ).toEqual(['decorator-dropped'])
      })

      test('the break moves out past a dropped decorator that holds no text', () => {
        const markdown = portableTextToMarkdown([
          block([
            span('foo\n', ['em']),
            span('', ['em', 'highlight']),
            span('after'),
          ]),
        ])
        expect(markdown).toBe('*foo*  \nafter')
      })

      test('empty bold left inside the emphasis writes no delimiters', () => {
        expect(
          portableTextToMarkdown([
            block([
              span('', ['em', 'strong']),
              span('\n', ['em']),
              span('after'),
            ]),
          ]),
        ).toBe('  \nafter')
      })

      test('empty bold after the break writes no delimiters', () => {
        expect(
          portableTextToMarkdown([
            block([
              span('foo\n', ['em']),
              span('', ['em', 'strong']),
              span('after'),
            ]),
          ]),
        ).toBe('*foo*  \nafter')
      })

      test('the break stays inside the emphasis before a dropped decorator holding a link', () => {
        expect(
          portableTextToMarkdown([
            block(
              [
                span('foo\n', ['em']),
                span('', ['em', 'highlight', 'l1']),
                span('after'),
              ],
              [{_key: 'l1', _type: 'link', href: 'https://example.com'}],
            ),
          ]),
        ).toBe(
          portableTextToMarkdown([
            block(
              [span('foo\n', ['em']), span('', ['em', 'l1']), span('after')],
              [{_key: 'l1', _type: 'link', href: 'https://example.com'}],
            ),
          ]),
        )
      })

      test('the break stays inside the emphasis before a dropped decorator holding a custom mark', () => {
        const markdown = portableTextToMarkdown(
          [
            block([
              span('foo\n', ['em']),
              span('', ['em', 'highlight', 'custom']),
              span('after'),
            ]),
          ],
          {marks: {custom: () => 'CUSTOM'}},
        )
        expect(markdown).not.toContain('*foo*')
        expect(markdown).toContain('CUSTOM')
      })

      test('a custom break without a newline stays inside the emphasis', () => {
        expect(
          portableTextToMarkdown(
            [block([span('foo\n', ['em']), span('after')])],
            {hardBreak: () => '<br />'},
          ),
        ).toBe('*foo<br />*&#x61;fter')
      })

      test('a custom break that ends in text stays inside the emphasis', () => {
        expect(
          portableTextToMarkdown(
            [block([span('foo\n', ['em']), span('after')])],
            {hardBreak: () => '\nVISIBLE'},
          ),
        ).toBe('*foo\nVISIBLE*after')
      })
    })

    test("an empty line between hard breaks keeps the default break when dropping the previous list item's backslash break turns this item into a continuation", () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'number',
          level: 1,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\n',
              marks: ['em'],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'number',
          level: 1,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'bar\n\nbaz',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '1. *foo*  \n  \n\n2. bar  \n\\\nbaz',
      )
    })

    test("an empty line between hard breaks uses backslash breaks around strong text when dropping the previous list item's backslash break turns this item into a continuation", () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'number',
          level: 1,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\n',
              marks: ['strong'],
            },
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'number',
          level: 1,
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'bar\n\nbaz',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '1. **foo**  \n  \n\n2. bar  \n\\\nbaz',
      )
    })

    test('an empty line between hard breaks before an HTML block left open uses a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
        {_type: 'html', _key: keyGenerator(), html: '<pre>'},
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'baz\n\nqux',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        'foo  \n\\\nbar\n\n<pre>\n\nbaz  \n  \nqux',
      )
    })
  })

  describe('setext headings', () => {
    test('an h1 with a hard break is written as a setext heading', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h1',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \nbar\n===')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h1',
          children: [{_type: 'span', _key: 'k1', text: 'foo\nbar', marks: []}],
          markDefs: [],
        },
      ])
    })

    test('an h2 with a hard break is written as a setext heading', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \nbar\n---')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h2',
          children: [{_type: 'span', _key: 'k1', text: 'foo\nbar', marks: []}],
          markDefs: [],
        },
      ])
    })

    test('an h1 with an empty line between hard breaks is written as a setext heading with a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h1',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \n\\\nbar\n===')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h1',
          children: [
            {_type: 'span', _key: 'k1', text: 'foo\n\nbar', marks: []},
          ],
          markDefs: [],
        },
      ])
    })

    test('an h2 with an empty line between hard breaks is written as a setext heading with a backslash break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \n\\\nbar\n---')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h2',
          children: [
            {_type: 'span', _key: 'k1', text: 'foo\n\nbar', marks: []},
          ],
          markDefs: [],
        },
      ])
    })

    test('an h2 with strong across a hard break is written as a setext heading', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo ', marks: []},
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'bar\nbaz',
              marks: ['strong'],
            },
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo **bar  \nbaz**\n---')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h2',
          children: [
            {_type: 'span', _key: 'k1', text: 'foo ', marks: []},
            {_type: 'span', _key: 'k2', text: 'bar\nbaz', marks: ['strong']},
          ],
          markDefs: [],
        },
      ])
    })

    test('an h1 with a link across a hard break is written as a setext heading', () => {
      const keyGenerator = createTestKeyGenerator()
      const linkKey = keyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h1',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo ', marks: []},
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'bar\nbaz',
              marks: [linkKey],
            },
          ],
          markDefs: [
            {_type: 'link', _key: linkKey, href: 'https://example.com'},
          ],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo [bar  \nbaz](https://example.com)\n===')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h1',
          children: [
            {_type: 'span', _key: 'k1', text: 'foo ', marks: []},
            {_type: 'span', _key: 'k3', text: 'bar\nbaz', marks: ['k2']},
          ],
          markDefs: [{_type: 'link', _key: 'k2', href: 'https://example.com'}],
        },
      ])
    })

    test('an h2 whose second line is a dash underline escapes it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\n---', marks: []},
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \n\\---\n---')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h2',
          children: [{_type: 'span', _key: 'k1', text: 'foo\n---', marks: []}],
          markDefs: [],
        },
      ])
    })

    test('an h1 whose second line is an equals underline escapes it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h1',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\n===', marks: []},
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \n\\===\n===')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h1',
          children: [{_type: 'span', _key: 'k1', text: 'foo\n===', marks: []}],
          markDefs: [],
        },
      ])
    })

    test('an h2 whose second line is a lone dash escapes it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\n-', marks: []},
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \n\\-\n---')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h2',
          children: [{_type: 'span', _key: 'k1', text: 'foo\n-', marks: []}],
          markDefs: [],
        },
      ])
    })

    test('an h2 whose second line is a thematic break escapes it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\n***', marks: []},
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \n\\***\n---')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h2',
          children: [{_type: 'span', _key: 'k1', text: 'foo\n***', marks: []}],
          markDefs: [],
        },
      ])
    })

    test('an h2 whose second line starts with a blockquote marker escapes it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n> bar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \n\\> bar\n---')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h2',
          children: [
            {_type: 'span', _key: 'k1', text: 'foo\n> bar', marks: []},
          ],
          markDefs: [],
        },
      ])
    })

    test('an h2 whose second line starts with a list marker escapes it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n- bar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \n\\- bar\n---')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h2',
          children: [
            {_type: 'span', _key: 'k1', text: 'foo\n- bar', marks: []},
          ],
          markDefs: [],
        },
      ])
    })

    test('an h1 whose first line starts with a hash escapes it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h1',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: '# foo\nbar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('\\# foo  \nbar\n===')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h1',
          children: [
            {_type: 'span', _key: 'k1', text: '# foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ])
    })

    test('an h1 whose second line starts with a hash escapes it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h1',
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo\n# bar',
              marks: [],
            },
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo  \n\\# bar\n===')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'h1',
          children: [
            {_type: 'span', _key: 'k1', text: 'foo\n# bar', marks: []},
          ],
          markDefs: [],
        },
      ])
    })

    test('an h2 with a hard break between two paragraphs is written as a setext heading', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'bar\nbaz', marks: []},
          ],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'qux', marks: []},
          ],
          markDefs: [],
        },
      ]
      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('foo\n\nbar  \nbaz\n---\n\nqux')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          children: [{_type: 'span', _key: 'k1', text: 'foo', marks: []}],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: 'k2',
          style: 'h2',
          children: [{_type: 'span', _key: 'k3', text: 'bar\nbaz', marks: []}],
          markDefs: [],
        },
        {
          _type: 'block',
          _key: 'k4',
          style: 'normal',
          children: [{_type: 'span', _key: 'k5', text: 'qux', marks: []}],
          markDefs: [],
        },
      ])
    })

    test('an h2 without a hard break keeps the ATX heading', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('## foo')
    })

    test('an h3 with a hard break keeps the ATX heading', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h3',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('### foo<br>bar')
    })

    test('an h2 with a hard break keeps a custom h2 renderer', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(
        portableTextToMarkdown(portableText, {
          block: {h2: ({children}) => `## ${children}`},
        }),
      ).toBe('## foo<br>bar')
    })

    test('an h1 with a hard break keeps a custom block renderer function', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h1',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(
        portableTextToMarkdown(portableText, {
          block: ({children}) => `# ${children}`,
        }),
      ).toBe('# foo<br>bar')
    })

    test('an h2 with a hard break keeps the ATX heading with a custom hard break', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(
        portableTextToMarkdown(portableText, {hardBreak: () => '  \n'}),
      ).toBe('## foo  \nbar')
    })

    test('an h2 with a hard break keeps the ATX heading with a custom block spacing', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(
        portableTextToMarkdown(portableText, {blockSpacing: () => '\n\n'}),
      ).toBe('## foo<br>bar')
    })

    test('an h2 list item with a hard break keeps the ATX heading', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          listItem: 'bullet',
          level: 1,
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('- ## foo<br>bar')
    })

    test('an h2 with a hard break keeps the ATX heading when its first line is empty', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: '\nfoo', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('## <br>foo')
    })

    test('an h2 with a hard break keeps the ATX heading when its last line is empty', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\n', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe('## foo<br>')
    })

    test('an h2 with a hard break keeps the ATX heading inside an HTML block the previous block leaves open', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {_type: 'html', _key: keyGenerator(), html: '<pre>'},
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'h2',
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo\nbar', marks: []},
          ],
          markDefs: [],
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '<pre>\n\n## foo<br>bar',
      )
    })
  })

  describe('paragraphs', () => {
    const markdown = 'foo\n\nbar\n\nbaz'

    test('default definition', () => {
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('custom definition', () => {
      const schema = compileSchema(
        defineSchema({styles: [{name: 'paragraph'}]}),
      )
      const portableText = markdownToPortableText(markdown, {
        schema,
        block: {
          normal: () => 'paragraph',
        },
      })
      expect(
        portableTextToMarkdown(portableText, {
          block: {
            paragraph: ({children}) => `${children}`,
          },
        }),
      ).toBe(markdown)
    })

    test('no definition', () => {
      const schema = compileSchema(defineSchema({}))
      const portableText = markdownToPortableText(markdown, {schema})
      expect(portableTextToMarkdown(portableText)).toBe('foo\n\nbar\n\nbaz')
    })
  })

  describe('style', () => {
    describe('blockquote', () => {
      describe('single', () => {
        const markdown = '> foo'

        test('default renderer', () => {
          const portableText = markdownToPortableText(markdown)
          expect(portableTextToMarkdown(portableText)).toBe(markdown)
        })

        test('custom renderer', () => {
          const portableText = markdownToPortableText(markdown)
          expect(
            portableTextToMarkdown(portableText, {
              block: {blockquote: ({children}) => `q:${children}`},
            }),
          ).toBe('q:foo')
        })
      })

      describe('single with hard break', () => {
        const markdown = '> foo  \n> bar'

        test('default renderer', () => {
          const portableText = markdownToPortableText(markdown)
          expect(portableTextToMarkdown(portableText)).toBe(markdown)
        })

        test('custom renderer', () => {
          const portableText = markdownToPortableText(markdown)
          expect(
            portableTextToMarkdown(portableText, {
              block: {blockquote: ({children}) => `q:${children}`},
            }),
          ).toBe('q:foo  \nbar')
        })
      })

      describe('multiple lines', () => {
        const markdown = '> foo\n>\n> bar'
        const portableText = markdownToPortableText(markdown)

        test('default renderer', () => {
          expect(portableTextToMarkdown(portableText)).toBe(markdown)
        })

        test('custom renderer', () => {
          expect(
            portableTextToMarkdown(portableText, {
              block: {
                blockquote: ({children}) => `q:${children}`,
              },
              blockSpacing: ({current, next}) => {
                if (
                  isPortableTextBlock(current) &&
                  isPortableTextBlock(next) &&
                  current.style === 'blockquote' &&
                  next.style === 'blockquote'
                ) {
                  return '\nq:\n'
                }

                return undefined
              },
            }),
          ).toBe('q:foo\nq:\nq:bar')
        })
      })

      describe('nested', () => {
        const markdown = '> foo\n>> bar'
        const portableText = markdownToPortableText(markdown)

        test('default renderer', () => {
          expect(portableTextToMarkdown(portableText)).toBe('> foo\n>\n> bar')
        })

        test('custom renderer', () => {
          expect(
            portableTextToMarkdown(portableText, {
              block: {
                blockquote: ({children}) => `q:${children}`,
              },
              blockSpacing: ({current, next}) => {
                if (
                  isPortableTextBlock(current) &&
                  isPortableTextBlock(next) &&
                  current.style === 'blockquote' &&
                  next.style === 'blockquote'
                ) {
                  return '\nq:\n'
                }

                return undefined
              },
            }),
          ).toBe('q:foo\nq:\nq:bar')
        })
      })

      describe('callout marker', () => {
        test('a marker on a later line is not escaped', () => {
          const keyGenerator = createTestKeyGenerator()
          const markdown = '> foo  \n> [!NOTE]  \n> bar'

          expect(
            portableTextToMarkdown([
              {
                _type: 'block',
                _key: keyGenerator(),
                style: 'blockquote',
                markDefs: [],
                children: [
                  {
                    _type: 'span',
                    _key: keyGenerator(),
                    text: 'foo\n[!NOTE]\nbar',
                    marks: [],
                  },
                ],
              },
            ]),
          ).toBe(markdown)

          expect(
            markdownToPortableText(markdown, {
              keyGenerator: createTestKeyGenerator(),
            }),
          ).toEqual([
            {
              _type: 'block',
              _key: 'k0',
              style: 'blockquote',
              markDefs: [],
              children: [
                {
                  _type: 'span',
                  _key: 'k1',
                  text: 'foo\n[!NOTE]\nbar',
                  marks: [],
                },
              ],
            },
          ])
        })

        describe('first line', () => {
          test('a marker that starts a quote is escaped', () => {
            const keyGenerator = createTestKeyGenerator()
            const markdown = '> \\[!NOTE]\n>\n> foo'

            expect(
              portableTextToMarkdown([
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'blockquote',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: '[!NOTE]',
                      marks: [],
                    },
                  ],
                },
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'blockquote',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'foo',
                      marks: [],
                    },
                  ],
                },
              ]),
            ).toBe(markdown)

            expect(
              markdownToPortableText(markdown, {
                keyGenerator: createTestKeyGenerator(),
              }),
            ).toEqual([
              {
                _type: 'block',
                _key: 'k0',
                style: 'blockquote',
                markDefs: [],
                children: [
                  {_type: 'span', _key: 'k1', text: '[!NOTE]', marks: []},
                ],
              },
              {
                _type: 'block',
                _key: 'k2',
                style: 'blockquote',
                markDefs: [],
                children: [{_type: 'span', _key: 'k3', text: 'foo', marks: []}],
              },
            ])
          })

          test('a marker split over two spans is escaped', () => {
            const keyGenerator = createTestKeyGenerator()
            const markdown = '> \\[!NOTE]\n>\n> foo'

            expect(
              portableTextToMarkdown([
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'blockquote',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: '[!NO',
                      marks: ['unrenderedAnnotation'],
                    },
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'TE]',
                      marks: [],
                    },
                  ],
                },
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'blockquote',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'foo',
                      marks: [],
                    },
                  ],
                },
              ]),
            ).toBe(markdown)

            expect(
              markdownToPortableText(markdown, {
                keyGenerator: createTestKeyGenerator(),
              }),
            ).toEqual([
              {
                _type: 'block',
                _key: 'k0',
                style: 'blockquote',
                markDefs: [],
                children: [
                  {_type: 'span', _key: 'k1', text: '[!NOTE]', marks: []},
                ],
              },
              {
                _type: 'block',
                _key: 'k2',
                style: 'blockquote',
                markDefs: [],
                children: [{_type: 'span', _key: 'k3', text: 'foo', marks: []}],
              },
            ])
          })

          test('a bold marker is escaped inside the bold', () => {
            const keyGenerator = createTestKeyGenerator()
            const markdown = '> **\\[!NOTE]**\n>\n> foo'

            expect(
              portableTextToMarkdown([
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'blockquote',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: '[!NOTE]',
                      marks: ['strong'],
                    },
                  ],
                },
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'blockquote',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'foo',
                      marks: [],
                    },
                  ],
                },
              ]),
            ).toBe(markdown)

            expect(
              markdownToPortableText(markdown, {
                keyGenerator: createTestKeyGenerator(),
              }),
            ).toEqual([
              {
                _type: 'block',
                _key: 'k0',
                style: 'blockquote',
                markDefs: [],
                children: [
                  {
                    _type: 'span',
                    _key: 'k1',
                    text: '[!NOTE]',
                    marks: ['strong'],
                  },
                ],
              },
              {
                _type: 'block',
                _key: 'k2',
                style: 'blockquote',
                markDefs: [],
                children: [{_type: 'span', _key: 'k3', text: 'foo', marks: []}],
              },
            ])
          })
        })
      })
    })

    describe('h1', () => {
      const markdown = '# foo'
      const portableText = markdownToPortableText(markdown)

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('custom renderer', () => {
        expect(
          portableTextToMarkdown(portableText, {
            block: {h1: ({children}) => `h1:${children}`},
          }),
        ).toBe('h1:foo')
      })
    })

    describe('unknown style', () => {
      const markdown = '# foo'
      const portableText = markdownToPortableText(markdown, {
        schema: compileSchema(defineSchema({styles: [{name: 'heading 1'}]})),
        block: {h1: () => 'heading 1'},
      })

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe('foo')
      })

      test('custom renderer', () => {
        expect(
          portableTextToMarkdown(portableText, {
            block: {
              'heading 1': ({children}) => `# ${children}`,
            },
          }),
        ).toBe(markdown)
      })
    })
  })

  describe('list items', () => {
    describe('unordered', () => {
      const markdown = '- foo'

      test('default render', () => {
        const portableText = markdownToPortableText(markdown)
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      describe('unknown list item', () => {
        const schema = compileSchema(defineSchema({lists: [{name: 'dot'}]}))
        const portableText = markdownToPortableText(markdown, {
          schema,
          listItem: {bullet: () => 'dot'},
        })

        test('default renderer', () => {
          expect(portableTextToMarkdown(portableText)).toBe(markdown)
        })

        test('pluggable default renderer', () => {
          expect(
            portableTextToMarkdown(portableText, {
              listItem: {
                dot: DefaultListItemRenderer,
              },
            }),
          ).toBe(markdown)
        })
      })

      test('no definition', () => {
        const schema = compileSchema(defineSchema({}))
        const portableText = markdownToPortableText(markdown, {schema})
        expect(portableTextToMarkdown(portableText)).toBe('foo')
      })
    })

    describe('task', () => {
      test('unchecked task round-trip', () => {
        const markdown = '- [ ] foo'
        const portableText = markdownToPortableText(markdown)
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('checked task round-trip', () => {
        const markdown = '- [x] foo'
        const portableText = markdownToPortableText(markdown)
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('a bullet item whose text is only a checkbox-shaped run round-trips unescaped', () => {
        const portableText = [
          {
            _type: 'block',
            _key: 'b0',
            style: 'normal',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [{_type: 'span', _key: 's0', text: '[x]', marks: []}],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x]')
        expect(
          markdownToPortableText(markdown, {
            keyGenerator: createTestKeyGenerator(),
          }),
        ).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [{_type: 'span', _key: 'k1', text: '[x]', marks: []}],
          },
        ])
      })

      test('mixed task and bullet round-trip', () => {
        const markdown = ['- [ ] todo', '- done', '- [x] also done'].join('\n')
        const portableText = markdownToPortableText(markdown)
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('task nested under bullet round-trip', () => {
        const markdown = ['- foo', '   - [x] bar'].join('\n')
        const portableText = markdownToPortableText(markdown)
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('checked blockquote task round-trip', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: 'foo', marks: []}],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] > foo')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('unchecked blockquote task round-trip', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: 'foo', marks: []}],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 1,
            checked: false,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [ ] > foo')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('a blockquote task keeps its second line in the item', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [
              {_type: 'span', _key: 'k1', text: 'foo\nbar', marks: []},
            ],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] > foo  \n  bar')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('a blockquote task that starts with a hard break keeps its text in the item', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '\nfoo', marks: []}],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] >   \n  foo')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('a blockquote task keeps an empty middle line in the item', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [
              {_type: 'span', _key: 'k1', text: 'foo\n\nbar', marks: []},
            ],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] > foo  \n  \\\n  bar')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('checked h1 task round-trip', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: 'H', marks: []}],
            markDefs: [],
            style: 'h1',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] # H')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('unchecked h2 task round-trip', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: 'H', marks: []}],
            markDefs: [],
            style: 'h2',
            listItem: 'task',
            level: 1,
            checked: false,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [ ] ## H')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('a quoted task nested under a task round-trips at level 2', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: 'foo', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 1,
            checked: true,
          },
          {
            _type: 'block',
            _key: 'k2',
            children: [{_type: 'span', _key: 'k3', text: 'bar', marks: []}],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 2,
            checked: false,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe(['- [x] foo', '   - [ ] > bar'].join('\n'))
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('an empty blockquote task round-trips', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] > <!-- -->')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('a blockquote task whose only text is a hard break round-trips as an empty one', () => {
        const keyGenerator = createTestKeyGenerator()

        const markdown = portableTextToMarkdown([
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '\n', marks: []}],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ])
        expect(markdown).toBe('- [x] > <!-- -->')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ])
      })

      test('an empty unchecked blockquote task round-trips', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            markDefs: [],
            style: 'blockquote',
            listItem: 'task',
            level: 1,
            checked: false,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [ ] > <!-- -->')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('an empty h1 task round-trips', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            markDefs: [],
            style: 'h1',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] # <!-- -->')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('an empty h6 task round-trips', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            markDefs: [],
            style: 'h6',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] ###### <!-- -->')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test("a normal task whose text starts with a quote marker round-trips through the writer's escape", () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '> foo', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] \\> foo')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test("a normal task whose text starts with a hash marker round-trips through the writer's escape", () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '# H', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- [x] \\# H')
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual(
          portableText,
        )
      })

      test('a bullet item whose own content starts with a checkbox-shaped run after leading whitespace round-trips instead of losing it to a GFM task marker', () => {
        // The parser's own checkbox pre-pass reads a list item's inline
        // content *after* CommonMark's leading-whitespace trim, same as
        // every other line-start hazard - so a checkbox-shaped run has to
        // be found (and escaped) there too, not only at column 0.
        const keyGenerator = createTestKeyGenerator()
        const text = ' [x] y'
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'normal',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [{_type: 'span', _key: keyGenerator(), text, marks: []}],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('-  \\[x] y')

        const reparsed = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })
        const block = reparsed.at(0)
        if (!block || !isPortableTextBlock(block)) {
          throw new Error('Expected the first node to be a portable text block')
        }
        expect(isPortableTextListItemBlock(block)).toBe(true)
        expect(
          block.children
            .filter(isPortableTextSpan)
            .map((span) => span.text)
            .join(''),
        ).toBe('[x] y')
      })

      test('a checkbox-shaped run at the start of a styled (non-normal) list item survives instead of being eaten as a checkbox', () => {
        // A styled list item's first block is rendered through the same
        // block-style renderer (`DefaultH1Renderer` here) as a non-list
        // block, so it has to keep its list-item escaping context on that
        // path too, not just for a `normal`-style item.
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'h1',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: keyGenerator(),
                text: '[ ] todo',
                marks: [],
              },
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('- # \\[ ] todo')

        const reparsed = markdownToPortableText(markdown)
        const combinedText = reparsed
          .map((node) =>
            isPortableTextBlock(node)
              ? node.children
                  .filter(isPortableTextSpan)
                  .map((span) => span.text)
                  .join('')
              : '',
          )
          .join('')
        expect(combinedText).toBe('[ ] todo')
      })

      test('renders unchecked task from explicit portable text', () => {
        expect(
          portableTextToMarkdown([
            {
              _type: 'block',
              _key: 'k0',
              children: [{_type: 'span', _key: 'k1', text: 'foo', marks: []}],
              markDefs: [],
              style: 'normal',
              listItem: 'task',
              level: 1,
              checked: false,
            },
          ]),
        ).toBe('- [ ] foo')
      })

      test('missing checked field renders as unchecked', () => {
        expect(
          portableTextToMarkdown([
            {
              _type: 'block',
              _key: 'k0',
              children: [{_type: 'span', _key: 'k1', text: 'foo', marks: []}],
              markDefs: [],
              style: 'normal',
              listItem: 'task',
              level: 1,
            },
          ]),
        ).toBe('- [ ] foo')
      })

      test('an empty unchecked task keeps its checkbox with an empty comment', () => {
        expect(
          portableTextToMarkdown([
            {
              _type: 'block',
              _key: 'k0',
              children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
              markDefs: [],
              style: 'normal',
              listItem: 'task',
              level: 1,
              checked: false,
            },
          ]),
        ).toBe('- [ ] <!-- -->')
      })

      test('an empty checked task keeps its checkbox with an empty comment', () => {
        expect(
          portableTextToMarkdown([
            {
              _type: 'block',
              _key: 'k0',
              children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
              markDefs: [],
              style: 'normal',
              listItem: 'task',
              level: 1,
              checked: true,
            },
          ]),
        ).toBe('- [x] <!-- -->')
      })

      test('a task whose only text is spaces keeps its checkbox with an empty comment', () => {
        const markdown = portableTextToMarkdown([
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '   ', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ])
        expect(markdown).toBe('- [x] <!-- -->')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ])
      })

      test('a task whose only text is a hard break keeps its checkbox with an empty comment', () => {
        const markdown = portableTextToMarkdown([
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '\n', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ])
        expect(markdown).toBe('- [x] <!-- -->')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ])
      })

      test('a task whose text is a hard break followed by words keeps the break and the words', () => {
        const markdown = portableTextToMarkdown([
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '\nfoo', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ])
        expect(markdown).toBe('- [x] <!-- -->  \nfoo')

        const keyGenerator = createTestKeyGenerator()
        expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: 'k1', text: '\nfoo', marks: []}],
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ])
      })

      test('a task holding an inline object that renders to text is not empty', () => {
        expect(
          portableTextToMarkdown([
            {
              _type: 'block',
              _key: 'k0',
              children: [
                {_type: 'image', _key: 'k1', url: 'https://example.com/a.png'},
              ],
              markDefs: [],
              style: 'normal',
              listItem: 'task',
              level: 1,
              checked: false,
            },
          ]),
        ).toBe(
          '- [ ] json:object`{"_type":"image","_key":"k1","url":"https://example.com/a.png"}`',
        )
      })

      test('an empty unchecked task round-trips', () => {
        const markdown = '- [ ] <!-- -->'
        const keyGenerator = createTestKeyGenerator()
        const portableText = markdownToPortableText(markdown, {keyGenerator})

        expect(portableText).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 1,
            checked: false,
          },
        ])
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('an empty checked task round-trips', () => {
        const markdown = '- [x] <!-- -->'
        const keyGenerator = createTestKeyGenerator()
        const portableText = markdownToPortableText(markdown, {keyGenerator})

        expect(portableText).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 1,
            checked: true,
          },
        ])
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('an empty task nested under an empty task round-trips', () => {
        const markdown = ['- [x] <!-- -->', '   - [ ] <!-- -->'].join('\n')
        const keyGenerator = createTestKeyGenerator()
        const portableText = markdownToPortableText(markdown, {keyGenerator})

        expect(portableText).toEqual([
          {
            _type: 'block',
            _key: 'k0',
            children: [{_type: 'span', _key: 'k1', text: '', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 1,
            checked: true,
          },
          {
            _type: 'block',
            _key: 'k2',
            children: [{_type: 'span', _key: 'k3', text: '', marks: []}],
            markDefs: [],
            style: 'normal',
            listItem: 'task',
            level: 2,
            checked: false,
          },
        ])
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })
    })
  })

  describe('lists with skipped levels', () => {
    const listItem = (text: string, level: number, style = 'bullet') => ({
      _type: 'block',
      _key: text,
      style: 'normal',
      listItem: style,
      level,
      children: [{_type: 'span', _key: `s-${text}`, text, marks: []}],
      markDefs: [],
    })

    test('a list starting deeper than level 1 is not indented into a code block', () => {
      expect(portableTextToMarkdown([listItem('foo', 3)])).toBe('- foo')
    })

    test('a jump of more than one level indents a single step', () => {
      expect(
        portableTextToMarkdown([
          listItem('foo', 1),
          listItem('bar', 4),
          listItem('baz', 1),
        ]),
      ).toBe(['- foo', '   - bar', '- baz'].join('\n'))
    })

    test('numbered lists starting deep keep their marker', () => {
      expect(
        portableTextToMarkdown([
          listItem('foo', 3, 'number'),
          listItem('bar', 1, 'number'),
        ]),
      ).toBe(['1. foo', '2. bar'].join('\n'))
    })

    test('intermediate levels still nest one step at a time', () => {
      expect(
        portableTextToMarkdown([
          listItem('foo', 1),
          listItem('bar', 2),
          listItem('baz', 5),
          listItem('qux', 2),
        ]),
      ).toBe(['- foo', '   - bar', '      - baz', '   - qux'].join('\n'))
    })

    test('round-trips back to portable text with the same structure', () => {
      const markdown = portableTextToMarkdown([
        listItem('foo', 3),
        listItem('bar', 1),
        listItem('baz', 4),
      ])
      const portableText = markdownToPortableText(markdown)

      expect(
        portableText.map((block) => ({
          listItem: 'listItem' in block ? block.listItem : undefined,
          level: 'level' in block ? block.level : undefined,
          text:
            'children' in block && Array.isArray(block.children)
              ? block.children.map((child) => child.text).join('')
              : undefined,
        })),
      ).toEqual([
        {listItem: 'bullet', level: 1, text: 'foo'},
        {listItem: 'bullet', level: 1, text: 'bar'},
        {listItem: 'bullet', level: 2, text: 'baz'},
      ])
    })
  })

  describe('lists', () => {
    const markdown = ['- foo', '   - bar', '      - baz'].join('\n')

    test('default definition', () => {
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('custom definition', () => {
      const markdownOut = ['• foo', '  • bar', '    • baz'].join('\n')
      const schema = compileSchema(defineSchema({lists: [{name: 'dot'}]}))
      const portableText = markdownToPortableText(markdown, {
        schema,
        listItem: {bullet: () => 'dot'},
      })
      expect(
        portableTextToMarkdown(portableText, {
          listItem: {
            dot: ({children, value}) => {
              const level = value.level || 1
              const indent = '  '.repeat(level - 1)
              return `${indent}• ${children}`
            },
          },
        }),
      ).toBe(markdownOut)
    })

    test('no definition', () => {
      const schema = compileSchema(defineSchema({}))
      const portableText = markdownToPortableText(markdown, {schema})
      expect(portableTextToMarkdown(portableText)).toBe('foo\n\nbar\n\nbaz')
    })

    test('mixed, deeply nested lists', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = [
        '1. Ordered parent',
        '   - Unordered child',
        '   - Another unordered',
        '      1. Back to ordered',
        '      2. Still ordered',
        '2. Continue ordered parent',
      ].join('\n')
      const portableText = markdownToPortableText(markdown, {keyGenerator})
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('keyless blocks are numbered without being changed', () => {
      const portableText = [
        {
          _type: 'block',
          listItem: 'number',
          level: 1,
          markDefs: [],
          children: [{_type: 'span', text: 'foo', marks: []}],
        },
        {
          _type: 'block',
          listItem: 'number',
          level: 1,
          markDefs: [],
          children: [{_type: 'span', text: 'bar', marks: []}],
        },
      ]

      expect(portableTextToMarkdown(portableText)).toBe('1. foo\n2. bar')
      expect(portableText).toEqual([
        {
          _type: 'block',
          listItem: 'number',
          level: 1,
          markDefs: [],
          children: [{_type: 'span', text: 'foo', marks: []}],
        },
        {
          _type: 'block',
          listItem: 'number',
          level: 1,
          markDefs: [],
          children: [{_type: 'span', text: 'bar', marks: []}],
        },
      ])
    })
  })

  describe('list as container (`types.list`)', () => {
    const listItemDefinition = {
      name: 'list-item',
      fields: [
        {name: 'checked', type: 'boolean'},
        {name: 'content', type: 'array'},
      ],
    } as const satisfies BlockObjectDefinition

    const listObjectDefinition = {
      name: 'list',
      fields: [
        {name: 'kind', type: 'string'},
        {name: 'items', type: 'array'},
      ],
    } as const satisfies BlockObjectDefinition

    const schemaWithList = compileSchema(
      defineSchema({
        ...defaultSchema,
        blockObjects: [
          ...defaultSchema.blockObjects,
          listObjectDefinition,
          listItemDefinition,
        ],
      }),
    )

    const inOpts = (keyGenerator: () => string) => ({
      keyGenerator,
      schema: schemaWithList,
      types: {
        list: buildObjectMatcher(listObjectDefinition),
      },
    })

    const outOpts = {
      types: {
        list: DefaultListRenderer,
      },
    }

    test('simple bullet list', () => {
      const markdown = ['- one', '- two'].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })

    test('ordered list', () => {
      const markdown = ['1. first', '2. second', '3. third'].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })

    test('task list with checked state', () => {
      const markdown = ['- [x] done', '- [ ] todo'].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })

    test('nested bullet list', () => {
      const markdown = ['- one', '  - nested', '- two'].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })

    test('list item with code block', () => {
      // A list item with multi-block content (text + code block) is "loose"
      // and needs blank lines between items in the canonical output. The
      // input also has the blank line so the round-trip is byte-identical.
      const markdown = [
        '- hello',
        '',
        '  ```js',
        "  console.log('hi')",
        '  ```',
        '',
        '- world',
      ].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(
        portableTextToMarkdown(portableText, {
          types: {
            list: DefaultListRenderer,
          },
        }),
      ).toBe(markdown)
    })

    test('multi-paragraph item', () => {
      const markdown = ['- one', '', '  para two', '', '- three'].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })

    test('mixed nested types', () => {
      // The continuation indent under `1. ` is 3 columns, not 2. Without
      // matching the marker width the bullet child gets parsed as a
      // sibling list rather than a nested one.
      const markdown = ['1. ordered', '   - nested bullet', '2. second'].join(
        '\n',
      )
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })

    test('two-digit ordered marker uses 4-column continuation indent', () => {
      // Items 10 onwards have a 4-character marker (`10. `), so the
      // continuation indent grows accordingly. A second paragraph attached
      // to item 10 must indent 4 columns to bind to the same item.
      const markdown = [
        '1. item 1',
        '',
        '2. item 2',
        '',
        '3. item 3',
        '',
        '4. item 4',
        '',
        '5. item 5',
        '',
        '6. item 6',
        '',
        '7. item 7',
        '',
        '8. item 8',
        '',
        '9. item 9',
        '',
        '10. item 10',
        '',
        '    second paragraph under item 10',
        '',
        '11. item 11',
      ].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })
  })

  describe('blockquote as container (`types.blockquote`)', () => {
    const blockquoteObjectDefinition = {
      name: 'blockquote',
      fields: [{name: 'content', type: 'array'}],
    } as const satisfies BlockObjectDefinition

    const schemaWithBlockquote = compileSchema(
      defineSchema({
        ...defaultSchema,
        blockObjects: [
          ...defaultSchema.blockObjects,
          blockquoteObjectDefinition,
        ],
      }),
    )

    const inOpts = (keyGenerator: () => string) => ({
      keyGenerator,
      schema: schemaWithBlockquote,
      types: {
        blockquote: buildObjectMatcher(blockquoteObjectDefinition),
      },
    })

    const outOpts = {
      types: {
        blockquote: DefaultBlockquoteObjectRenderer,
      },
    }

    test('simple blockquote', () => {
      const markdown = '> one'
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })

    test('nested content that falls back to fenced JSON is not polluted with the injected `style`', () => {
      const keyGenerator = createTestKeyGenerator()
      const malformedCode = {_type: 'code', _key: keyGenerator(), code: 42}
      const value = {
        _type: 'blockquote',
        _key: keyGenerator(),
        content: [malformedCode],
      }

      const jsonLines = JSON.stringify(malformedCode, null, 2).split('\n')
      expect(portableTextToMarkdown([value], outOpts)).toBe(
        [
          '> ```json:object',
          ...jsonLines.map((line) => `> ${line}`),
          '> ```',
        ].join('\n'),
      )
    })

    test('multi-paragraph blockquote', () => {
      const markdown = ['> one', '>', '> two'].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })

    test('a marker that starts the first block is escaped', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = '> \\[!NOTE]\n>\n> foo\n>\n> baz'
      const value = [
        {
          _type: 'blockquote',
          _key: keyGenerator(),
          content: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'normal',
              markDefs: [],
              children: [
                {
                  _type: 'span',
                  _key: keyGenerator(),
                  text: '[!NOTE]',
                  marks: [],
                },
              ],
            },
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'normal',
              markDefs: [],
              children: [
                {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
              ],
            },
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'normal',
              markDefs: [],
              children: [
                {_type: 'span', _key: keyGenerator(), text: 'baz', marks: []},
              ],
            },
          ],
        },
      ]

      expect(portableTextToMarkdown(value, outOpts)).toBe(markdown)
      expect(
        markdownToPortableText(markdown, inOpts(createTestKeyGenerator())),
      ).toEqual([
        {
          _type: 'blockquote',
          _key: 'k6',
          content: [
            {
              _type: 'block',
              _key: 'k0',
              style: 'normal',
              markDefs: [],
              children: [
                {_type: 'span', _key: 'k1', text: '[!NOTE]', marks: []},
              ],
            },
            {
              _type: 'block',
              _key: 'k2',
              style: 'normal',
              markDefs: [],
              children: [{_type: 'span', _key: 'k3', text: 'foo', marks: []}],
            },
            {
              _type: 'block',
              _key: 'k4',
              style: 'normal',
              markDefs: [],
              children: [{_type: 'span', _key: 'k5', text: 'baz', marks: []}],
            },
          ],
        },
      ])
    })

    test('a marker that starts the first block of a nested blockquote is escaped', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = '> bar\n>\n> > \\[!NOTE]\n> >\n> > foo'
      const value = [
        {
          _type: 'blockquote',
          _key: keyGenerator(),
          content: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'normal',
              markDefs: [],
              children: [
                {_type: 'span', _key: keyGenerator(), text: 'bar', marks: []},
              ],
            },
            {
              _type: 'blockquote',
              _key: keyGenerator(),
              content: [
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: '[!NOTE]',
                      marks: [],
                    },
                  ],
                },
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'foo',
                      marks: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      expect(portableTextToMarkdown(value, outOpts)).toBe(markdown)
      expect(
        markdownToPortableText(markdown, inOpts(createTestKeyGenerator())),
      ).toEqual([
        {
          _type: 'blockquote',
          _key: 'k7',
          content: [
            {
              _type: 'block',
              _key: 'k0',
              style: 'normal',
              markDefs: [],
              children: [{_type: 'span', _key: 'k1', text: 'bar', marks: []}],
            },
            {
              _type: 'blockquote',
              _key: 'k6',
              content: [
                {
                  _type: 'block',
                  _key: 'k2',
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k3', text: '[!NOTE]', marks: []},
                  ],
                },
                {
                  _type: 'block',
                  _key: 'k4',
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k5', text: 'foo', marks: []},
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('nested blockquote', () => {
      const markdown = ['> outer', '>', '> > inner'].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(portableTextToMarkdown(portableText, outOpts)).toBe(markdown)
    })

    test('blockquote with code block', () => {
      const markdown = [
        '> intro',
        '>',
        '> ```js',
        "> console.log('hi')",
        '> ```',
      ].join('\n')
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(
        markdown,
        inOpts(keyGenerator),
      )
      expect(
        portableTextToMarkdown(portableText, {
          types: {
            blockquote: DefaultBlockquoteObjectRenderer,
          },
        }),
      ).toBe(markdown)
    })
  })

  describe('block image', () => {
    const markdownIn =
      'foo\n\n![alt text](https://example.com/image.png)\n\nbar'

    describe('supported by deserializer', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = markdownToPortableText(markdownIn, {keyGenerator})

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdownIn)
      })

      test('custom renderer', () => {
        expect(
          portableTextToMarkdown(portableText, {
            types: {
              image: ({value}) => `![${value.alt}](${value.src})`,
            },
          }),
        ).toBe(markdownIn)
      })
    })

    test('not supported by deserializer', () => {
      // Unsupported by the schema, the image syntax survives as literal
      // paragraph text instead of an image node, so it goes through the
      // same leaf escaping as any other text and gains the same
      // `]`-before-`(` protection a literal link pattern would.
      const portableText = markdownToPortableText(markdownIn, {
        schema: compileSchema(defineSchema({})),
      })
      expect(portableTextToMarkdown(portableText)).toBe(
        'foo\n\n![alt text\\](https://example.com/image.png)\n\nbar',
      )
    })

    test('image with brackets in alt text', () => {
      const portableText = [
        {
          _type: 'image',
          _key: 'img1',
          src: 'https://example.com/image.png',
          alt: 'photo [1]',
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '![photo \\[1\\]](https://example.com/image.png)',
      )
    })

    test('image with backslashes in alt text', () => {
      const portableText = [
        {
          _type: 'image',
          _key: 'img1',
          src: 'https://example.com/image.png',
          alt: 'path\\to\\file',
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '![path\\\\to\\\\file](https://example.com/image.png)',
      )
    })

    test('image with backslash before bracket in alt text', () => {
      const portableText = [
        {
          _type: 'image',
          _key: 'img1',
          src: 'https://example.com/image.png',
          alt: 'a\\]b',
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '![a\\\\\\]b](https://example.com/image.png)',
      )
    })

    test('image with backslash in title', () => {
      const portableText = [
        {
          _type: 'image',
          _key: 'img1',
          src: 'https://example.com/image.png',
          alt: 'example image',
          title: 'example\\image',
        },
      ]
      expect(portableTextToMarkdown(portableText)).toBe(
        '![example image](https://example.com/image.png "example\\\\image")',
      )
    })

    test('image with backslash in title roundtrip', () => {
      const markdown =
        '![example image](https://example.com/image.png "example\\\\image")'
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('image with escaped bracket in alt text roundtrip', () => {
      const markdown = '![photo \\[1\\]](https://example.com/image.png)'
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('image with escaped backslash in alt text roundtrip', () => {
      const markdown = '![path\\\\to\\\\file](https://example.com/image.png)'
      const portableText = markdownToPortableText(markdown)
      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('malformed image value (no `src` field) falls back to fenced JSON', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {_type: 'image', _key: keyGenerator(), alt: 'foo'}

      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })

    test.each([
      ['`src` is not a string', {src: 42}],
      ['`alt` is not a string', {src: 'foo.png', alt: 42}],
      ['`title` is not a string', {src: 'foo.png', title: 42}],
    ])('malformed image value (%s) falls back to fenced JSON', (_, image) => {
      const keyGenerator = createTestKeyGenerator()
      const value = {_type: 'image', _key: keyGenerator(), ...image}

      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })

    test('`null` in the optional `alt`/`title` fields is treated as absent', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {
        _type: 'image',
        _key: keyGenerator(),
        src: 'https://example.com/image.png',
        alt: null,
        title: null,
      }

      expect(portableTextToMarkdown([value])).toBe(
        '![](https://example.com/image.png)',
      )
    })

    test('a `src` the parser refuses (an SVG data URI) falls back to fenced JSON', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {
        _type: 'image',
        _key: keyGenerator(),
        src: 'data:image/svg+xml;base64,PHN2Zy8+',
        alt: 'logo',
      }

      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })

    test('a `src` the parser accepts (a PNG data URI) keeps its markdown form', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {
        _type: 'image',
        _key: keyGenerator(),
        src: 'data:image/png;base64,iVBORw0KGgo=',
        alt: 'logo',
      }

      expect(portableTextToMarkdown([value])).toBe(
        '![logo](data:image/png;base64,iVBORw0KGgo=)',
      )
    })

    test('a `javascript:` protocol `src` falls back to fenced JSON', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {
        _type: 'image',
        _key: keyGenerator(),
        src: 'javascript:alert(1)',
        alt: 'logo',
      }

      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })

    test('the fenced form round-trips back to the identical image value', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {
        _type: 'image',
        _key: keyGenerator(),
        src: 'data:image/svg+xml;base64,PHN2Zy8+',
        alt: 'logo',
      }
      const markdown = portableTextToMarkdown([value])

      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([value])
    })
  })

  describe('inline image', () => {
    const keyGenerator = createTestKeyGenerator()
    const markdown = 'foo ![alt text](https://example.com/image.png) bar'

    test('a `src` the parser refuses (an SVG data URI) falls back to the tagged code span', () => {
      const inlineImageValue = {
        _type: 'image',
        _key: 'img1',
        src: 'data:image/svg+xml;base64,PHN2Zy8+',
        alt: 'logo',
      }
      expect(
        portableTextToMarkdown([
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: 's1', text: 'before ', marks: []},
              inlineImageValue,
              {_type: 'span', _key: 's2', text: ' after', marks: []},
            ],
          },
        ]),
      ).toBe(`before json:object\`${JSON.stringify(inlineImageValue)}\` after`)
    })

    describe('supported by deserializer', () => {
      const portableText = markdownToPortableText(markdown, {keyGenerator})

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('custom renderer', () => {
        const markdownOut = 'foo ![alt text](https://example.com/image.png) bar'
        expect(
          portableTextToMarkdown(portableText, {
            types: {
              image: ({value}) => `![${value.alt}](${value.src})`,
            },
          }),
        ).toBe(markdownOut)
      })

      test('skip inline images by returning empty string', () => {
        const markdownOut = 'foo  bar'
        expect(
          portableTextToMarkdown(portableText, {
            types: {
              image: () => '',
            },
          }),
        ).toBe(markdownOut)
      })

      test('render block images but skip inline images', () => {
        const blockAndInlineImages = [
          {
            _type: 'image',
            _key: 'block-img',
            src: 'https://example.com/block.png',
            alt: 'block image',
          },
          {
            _type: 'block',
            _key: 'b1',
            style: 'normal',
            children: [
              {_type: 'span', _key: 's1', text: 'text with ', marks: []},
              {
                _type: 'image',
                _key: 'inline-img',
                src: 'https://example.com/inline.png',
                alt: 'inline image',
              },
              {_type: 'span', _key: 's2', text: ' inside', marks: []},
            ],
            markDefs: [],
          },
        ]
        const markdownOut =
          '![block image](https://example.com/block.png)\n\ntext with  inside'
        expect(
          portableTextToMarkdown(blockAndInlineImages, {
            types: {
              image: ({value, isInline}) =>
                isInline ? '' : `![${value.alt}](${value.src})`,
            },
          }),
        ).toBe(markdownOut)
      })
    })

    test('not supported by deserializer', () => {
      // Same fallback-to-literal-text path as the block-image case above.
      const portableText = markdownToPortableText(markdown, {
        schema: compileSchema(defineSchema({})),
      })
      const markdownOut = 'foo ![alt text\\](https://example.com/image.png) bar'
      expect(portableTextToMarkdown(portableText)).toBe(markdownOut)
    })
  })

  describe('code block', () => {
    describe('single line', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdownIn = ['```js', `const foo = 'bar'`, '```'].join('\n')
      const portableText = markdownToPortableText(markdownIn, {keyGenerator})

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdownIn)
      })

      test('custom renderer', () => {
        const markdownOut = ['```js', `const foo = 'bar'`, '```'].join('\n')
        expect(
          portableTextToMarkdown(portableText, {
            types: {
              code: ({value}) =>
                `\`\`\`${value.language}\n${value.code}\n\`\`\``,
            },
          }),
        ).toBe(markdownOut)
      })

      test('no language field', () => {
        const markdownOut = ['```', `const foo = 'bar'`, '```'].join('\n')
        const portableText = markdownToPortableText(markdownIn, {
          schema: compileSchema(
            defineSchema({
              blockObjects: [
                {name: 'code', fields: [{name: 'code', type: 'string'}]},
              ],
            }),
          ),
        })

        expect(
          portableTextToMarkdown(portableText, {
            types: {
              code: ({value}) => `\`\`\`\n${value.code}\n\`\`\``,
            },
          }),
        ).toBe(markdownOut)
      })

      test('no code field', () => {
        const markdownOut = "const foo = 'bar'"
        const portableText = markdownToPortableText(markdownIn, {
          schema: compileSchema(
            defineSchema({
              blockObjects: [
                {name: 'code', fields: [{name: 'language', type: 'string'}]},
              ],
            }),
          ),
        })

        expect(
          portableTextToMarkdown(portableText, {
            types: {
              code: ({value}) => `\`\`\`\n${value.code}\n\`\`\``,
            },
          }),
        ).toBe(markdownOut)
      })
    })

    describe('multiple lines', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdownIn = [
        '```js',
        `const foo = 'bar'`,
        `const bar = 'baz'`,
        '```',
      ].join('\n')
      const portableText = markdownToPortableText(markdownIn, {keyGenerator})

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdownIn)
      })
    })

    test('a code line of backticks widens the fence past it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {_type: 'code', _key: keyGenerator(), code: 'foo\n```\nbar'},
        {_type: 'code', _key: keyGenerator(), code: '````'},
        {_type: 'code', _key: keyGenerator(), code: 'foo ``` bar'},
      ]

      expect(portableTextToMarkdown(portableText)).toBe(
        [
          '````',
          'foo',
          '```',
          'bar',
          '````',
          '',
          '`````',
          '````',
          '`````',
          '',
          '```',
          'foo ``` bar',
          '```',
        ].join('\n'),
      )
    })

    test('a line separator around backticks keeps the three-backtick fence', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {_type: 'code', _key: keyGenerator(), code: 'foo\u2028```\u2028bar'},
        {_type: 'code', _key: keyGenerator(), code: 'foo\u2029````'},
      ]

      expect(portableTextToMarkdown(portableText)).toBe(
        [
          '```',
          'foo\u2028```\u2028bar',
          '```',
          '',
          '```',
          'foo\u2029````',
          '```',
        ].join('\n'),
      )
    })

    test('a backtick line after a carriage return widens the fence past it', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {_type: 'code', _key: keyGenerator(), code: 'foo\r```\rbar'},
        {_type: 'code', _key: keyGenerator(), code: 'foo\r\n```\r\nbar'},
      ]

      expect(portableTextToMarkdown(portableText)).toBe(
        [
          '````',
          'foo\r```\rbar',
          '````',
          '',
          '````',
          'foo\r\n```\r\nbar',
          '````',
        ].join('\n'),
      )
    })

    test('malformed code value (no `code` field) falls back to fenced JSON', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {_type: 'code', _key: keyGenerator(), language: 'js'}

      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })

    test('malformed code value (`code` is not a string) falls back to fenced JSON', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {_type: 'code', _key: keyGenerator(), code: 42}

      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })

    test('non-string `language` normalizes to a plain fence, code body intact', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {
        _type: 'code',
        _key: keyGenerator(),
        code: "const foo = 'bar'",
        language: {foo: 1},
      }

      expect(portableTextToMarkdown([value])).toBe(
        ['```', "const foo = 'bar'", '```'].join('\n'),
      )
    })

    test('`language` containing newlines does not inject a line into the code body', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {
        _type: 'code',
        _key: keyGenerator(),
        code: "const foo = 'bar'",
        language: 'js\nalert(1)',
      }

      expect(portableTextToMarkdown([value])).toBe(
        ['```', "const foo = 'bar'", '```'].join('\n'),
      )
    })
  })

  describe('horizontal rule', () => {
    test('renders as `---` by default', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [{_type: 'horizontal-rule', _key: keyGenerator()}]

      expect(portableTextToMarkdown(portableText)).toBe('---')
    })

    test('MD -> PT -> MD round-trip is stable', () => {
      const markdown = 'foo\n\n---\n\nbar'
      const portableText = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })

      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })
  })

  describe('html', () => {
    test('renders the raw HTML by default', () => {
      const markdown = '<div class="note">hello</div>'
      const portableText = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })

      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })

    test('malformed html value (no `html` field) falls back to fenced JSON', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {_type: 'html', _key: keyGenerator()}

      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })

    test('malformed html value (`html` is not a string) falls back to fenced JSON', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {_type: 'html', _key: keyGenerator(), html: 42}

      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })
  })

  describe('tables', () => {
    describe('cell blocks', () => {
      test('uses the default table renderer registered by hand with a custom schema', () => {
        const schema = compileSchema(
          defineSchema({
            blockObjects: [
              defaultTableObjectDefinition,
              defaultCodeObjectDefinition,
            ],
          }),
        )
        const value = [
          {
            _type: 'table',
            _key: 't',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'r',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'c',
                    value: [
                      {_type: 'code', _key: 'code', language: 'js', code: 'x'},
                      {
                        _type: 'block',
                        _key: 'b',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {_type: 'span', _key: 's', text: 'p', marks: []},
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(
          portableTextToMarkdown(value, {
            schema,
            types: {table: DefaultTableRenderer},
          }),
        ).toEqual(portableTextToMarkdown(value, {schema}))
      })

      test('uses a custom unknownType for an object alone in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 't',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'r',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'c',
                    value: [
                      {
                        _type: 'foo',
                        _key: 'f',
                        x: 1,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(
          portableTextToMarkdown(value, {
            unknownType: ({value}) =>
              `<foo x=${(value as {_type: string; x: number}).x}>`,
          }),
        ).toBe('| <foo x=1> |\n| --- |')
      })

      test('preserves a trailing backslash before code in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 't',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'r',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'c',
                    value: [
                      {
                        _type: 'block',
                        _key: 'a',
                        style: 'normal',
                        children: [
                          {
                            _type: 'span',
                            _key: 'as',
                            text: 'a\\',
                            marks: [],
                          },
                        ],
                        markDefs: [],
                      },
                      {
                        _type: 'code',
                        _key: 'cd',
                        language: 'js',
                        code: 'x',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        const markdown = portableTextToMarkdown(value)
        expect(markdown).toBe(
          '| a\\\\<br><br>json:object`{"_type":"code","_key":"cd","language":"js","code":"x"}` |\n| --- |',
        )
        expect(
          markdownToPortableText(markdown, {
            keyGenerator: createTestKeyGenerator(),
          }),
        ).toEqual([
          {
            _key: 'k5',
            _type: 'table',
            headerRows: 1,
            rows: [
              {
                _key: 'k4',
                _type: 'row',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k3',
                    value: [
                      {
                        _type: 'block',
                        style: 'normal',
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'a\\',
                            marks: [],
                          },
                        ],
                        _key: 'k0',
                        markDefs: [],
                      },
                      {
                        _type: 'code',
                        _key: 'cd',
                        language: 'js',
                        code: 'x',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ])
      })

      test('preserves a trailing backslash before a paragraph in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 't',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'r',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'c',
                    value: [
                      {
                        _type: 'block',
                        _key: 'a',
                        style: 'normal',
                        children: [
                          {
                            _type: 'span',
                            _key: 'as',
                            text: 'a\\',
                            marks: [],
                          },
                        ],
                        markDefs: [],
                      },
                      {
                        _type: 'block',
                        _key: 'b',
                        style: 'normal',
                        children: [
                          {
                            _type: 'span',
                            _key: 'bs',
                            text: 'c',
                            marks: [],
                          },
                        ],
                        markDefs: [],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        const markdown = portableTextToMarkdown(value)
        expect(markdown).toBe('| a\\\\<br><br>c |\n| --- |')
        expect(
          markdownToPortableText(markdown, {
            keyGenerator: createTestKeyGenerator(),
          }),
        ).toEqual([
          {
            _key: 'k6',
            _type: 'table',
            headerRows: 1,
            rows: [
              {
                _key: 'k5',
                _type: 'row',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k4',
                    value: [
                      {
                        _type: 'block',
                        style: 'normal',
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'a\\',
                            marks: [],
                          },
                        ],
                        _key: 'k0',
                        markDefs: [],
                      },
                      {
                        _type: 'block',
                        style: 'normal',
                        children: [
                          {
                            _type: 'span',
                            _key: 'k3',
                            text: 'c',
                            marks: [],
                          },
                        ],
                        _key: 'k2',
                        markDefs: [],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ])
      })

      test('exports code first in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k5',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k4',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k3',
                    value: [
                      {
                        _type: 'code',
                        _key: 'code',
                        language: 'ts',
                        code: 'const a = 1\nconst b = 2',
                      },
                      {
                        _type: 'block',
                        _key: 'k1',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k2',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| json:object`{"_type":"code","_key":"code","language":"ts","code":"const a = 1\\nconst b = 2"}`<br><br>after |\n| --- |',
        )
      })

      test('exports code in the middle in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k7',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k6',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k5',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'code',
                        _key: 'code',
                        language: 'ts',
                        code: 'const a = 1\nconst b = 2',
                      },
                      {
                        _type: 'block',
                        _key: 'k3',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k4',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>json:object`{"_type":"code","_key":"code","language":"ts","code":"const a = 1\\nconst b = 2"}`<br><br>after |\n| --- |',
        )
      })

      test('exports code last in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k5',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k4',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k3',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'code',
                        _key: 'code',
                        language: 'ts',
                        code: 'const a = 1\nconst b = 2',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>json:object`{"_type":"code","_key":"code","language":"ts","code":"const a = 1\\nconst b = 2"}` |\n| --- |',
        )
      })

      test('exports a callout in the middle in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k7',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k6',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k5',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'callout',
                        _key: 'callout',
                        tone: 'tip',
                        content: [
                          {
                            _type: 'block',
                            _key: 'inside',
                            style: 'normal',
                            markDefs: [],
                            children: [
                              {
                                _type: 'span',
                                _key: 'insides',
                                text: 'inside',
                                marks: [],
                              },
                            ],
                          },
                        ],
                      },
                      {
                        _type: 'block',
                        _key: 'k3',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k4',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>json:object`{"_type":"callout","_key":"callout","tone":"tip","content":[{"_type":"block","_key":"inside","style":"normal","markDefs":[],"children":[{"_type":"span","_key":"insides","text":"inside","marks":[]}]}]}`<br><br>after |\n| --- |',
        )
      })

      test('exports HTML in the middle in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k7',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k6',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k5',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'html',
                        _key: 'html',
                        html: '<div>inside</div>',
                      },
                      {
                        _type: 'block',
                        _key: 'k3',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k4',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>json:object`{"_type":"html","_key":"html","html":"<div>inside</div>"}`<br><br>after |\n| --- |',
        )
      })

      test('exports a horizontal rule in the middle in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k7',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k6',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k5',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'horizontal-rule',
                        _key: 'rule',
                      },
                      {
                        _type: 'block',
                        _key: 'k3',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k4',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>json:object`{"_type":"horizontal-rule","_key":"rule"}`<br><br>after |\n| --- |',
        )
      })

      test('exports a nested table in the middle in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k7',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k6',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k5',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'table',
                        _key: 'innerTable',
                        headerRows: 1,
                        rows: [
                          {
                            _type: 'row',
                            _key: 'innerTablerow',
                            cells: [
                              {
                                _type: 'cell',
                                _key: 'innerTablecell',
                                value: [
                                  {
                                    _type: 'block',
                                    _key: 'inner',
                                    style: 'normal',
                                    markDefs: [],
                                    children: [
                                      {
                                        _type: 'span',
                                        _key: 'inners',
                                        text: 'inner',
                                        marks: [],
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                      {
                        _type: 'block',
                        _key: 'k3',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k4',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>json:object`{"_type":"table","_key":"innerTable","headerRows":1,"rows":[{"_type":"row","_key":"innerTablerow","cells":[{"_type":"cell","_key":"innerTablecell","value":[{"_type":"block","_key":"inner","style":"normal","markDefs":[],"children":[{"_type":"span","_key":"inners","text":"inner","marks":[]}]}]}]}]}`<br><br>after |\n| --- |',
        )
      })

      test('exports a heading in the middle in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k7',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k6',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k5',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'block',
                        _key: 'heading',
                        style: 'h2',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'headings',
                            text: 'heading',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'block',
                        _key: 'k3',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k4',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>json:object`{"_type":"block","_key":"heading","style":"h2","markDefs":[],"children":[{"_type":"span","_key":"headings","text":"heading","marks":[]}]}`<br><br>after |\n| --- |',
        )
      })

      test('exports a blockquote in the middle in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k7',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k6',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k5',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'block',
                        _key: 'quote',
                        style: 'blockquote',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'quotes',
                            text: 'quote',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'block',
                        _key: 'k3',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k4',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>json:object`{"_type":"block","_key":"quote","style":"blockquote","markDefs":[],"children":[{"_type":"span","_key":"quotes","text":"quote","marks":[]}]}`<br><br>after |\n| --- |',
        )
      })

      test('exports a list item in the middle in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k7',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k6',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k5',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'block',
                        _key: 'item',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'items',
                            text: 'item',
                            marks: [],
                          },
                        ],
                        listItem: 'bullet',
                        level: 1,
                      },
                      {
                        _type: 'block',
                        _key: 'k3',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k4',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>json:object`{"_type":"block","_key":"item","style":"normal","markDefs":[],"children":[{"_type":"span","_key":"items","text":"item","marks":[]}],"listItem":"bullet","level":1}`<br><br>after |\n| --- |',
        )
      })

      test('exports a second paragraph in the middle in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k8',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k7',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k6',
                    value: [
                      {
                        _type: 'block',
                        _key: 'k0',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k1',
                            text: 'before',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'block',
                        _key: 'k2',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k3',
                            text: 'second',
                            marks: [],
                          },
                        ],
                      },
                      {
                        _type: 'block',
                        _key: 'k4',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'k5',
                            text: 'after',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| before<br><br>second<br><br>after |\n| --- |',
        )
      })

      test('exports a table inside a callout with code in a cell', () => {
        const value = [
          {
            _type: 'callout',
            _key: 'k8',
            tone: 'tip',
            content: [
              {
                _type: 'table',
                _key: 'k7',
                headerRows: 1,
                rows: [
                  {
                    _type: 'row',
                    _key: 'k6',
                    cells: [
                      {
                        _type: 'cell',
                        _key: 'k5',
                        value: [
                          {
                            _type: 'block',
                            _key: 'k0',
                            style: 'normal',
                            markDefs: [],
                            children: [
                              {
                                _type: 'span',
                                _key: 'k1',
                                text: 'before',
                                marks: [],
                              },
                            ],
                          },
                          {
                            _type: 'code',
                            _key: 'code',
                            language: 'ts',
                            code: 'const a = 1\nconst b = 2',
                          },
                          {
                            _type: 'block',
                            _key: 'k3',
                            style: 'normal',
                            markDefs: [],
                            children: [
                              {
                                _type: 'span',
                                _key: 'k4',
                                text: 'after',
                                marks: [],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '> [!TIP]\n> | before<br><br>json:object`{"_type":"code","_key":"code","language":"ts","code":"const a = 1\\nconst b = 2"}`<br><br>after |\n> | --- |',
        )
      })

      test('exports a callout holding code alone in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k3',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k2',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k1',
                    value: [
                      {
                        _type: 'callout',
                        _key: 'callout',
                        tone: 'tip',
                        content: [
                          {
                            _type: 'code',
                            _key: 'code',
                            language: 'ts',
                            code: 'const a = 1\nconst b = 2',
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| json:object`{"_type":"callout","_key":"callout","tone":"tip","content":[{"_type":"code","_key":"code","language":"ts","code":"const a = 1\\nconst b = 2"}]}` |\n| --- |',
        )
      })

      test('exports a table holding code alone in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'k3',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'k2',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'k1',
                    value: [
                      {
                        _type: 'table',
                        _key: 'nested',
                        headerRows: 1,
                        rows: [
                          {
                            _type: 'row',
                            _key: 'nestedrow',
                            cells: [
                              {
                                _type: 'cell',
                                _key: 'nestedcell',
                                value: [
                                  {
                                    _type: 'block',
                                    _key: 'intro',
                                    style: 'normal',
                                    markDefs: [],
                                    children: [
                                      {
                                        _type: 'span',
                                        _key: 'intros',
                                        text: 'before',
                                        marks: [],
                                      },
                                    ],
                                  },
                                  {
                                    _type: 'code',
                                    _key: 'code',
                                    language: 'ts',
                                    code: 'const a = 1\nconst b = 2',
                                  },
                                  {
                                    _type: 'block',
                                    _key: 'after',
                                    style: 'normal',
                                    markDefs: [],
                                    children: [
                                      {
                                        _type: 'span',
                                        _key: 'afters',
                                        text: 'after',
                                        marks: [],
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| json:object`{"_type":"table","_key":"nested","headerRows":1,"rows":[{"_type":"row","_key":"nestedrow","cells":[{"_type":"cell","_key":"nestedcell","value":[{"_type":"block","_key":"intro","style":"normal","markDefs":[],"children":[{"_type":"span","_key":"intros","text":"before","marks":[]}]},{"_type":"code","_key":"code","language":"ts","code":"const a = 1\\nconst b = 2"},{"_type":"block","_key":"after","style":"normal","markDefs":[],"children":[{"_type":"span","_key":"afters","text":"after","marks":[]}]}]}]}]}` |\n| --- |',
        )
      })
    })
    describe('cell boundary controls', () => {
      test('preserves a plain table', () => {
        const value = [
          {
            _type: 'table',
            _key: 'table',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'tablerow',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'tablecell',
                    value: [
                      {
                        _type: 'block',
                        _key: 'plain',
                        style: 'normal',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: 'plains',
                            text: 'plain',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe('| plain |\n| --- |')
      })

      test('preserves an image alone in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'table',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'tablerow',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'tablecell',
                    value: [
                      {
                        _type: 'image',
                        _key: 'image',
                        src: 'https://example.com/a.png',
                        alt: 'alt',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| ![alt](https://example.com/a.png) |\n| --- |',
        )
      })

      test('preserves an undeclared object alone in a table cell', () => {
        const value = [
          {
            _type: 'table',
            _key: 'table',
            headerRows: 1,
            rows: [
              {
                _type: 'row',
                _key: 'tablerow',
                cells: [
                  {
                    _type: 'cell',
                    _key: 'tablecell',
                    value: [
                      {
                        _type: 'widget',
                        _key: 'widget',
                        label: 'unknown',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ]
        expect(portableTextToMarkdown(value)).toBe(
          '| json:object`{"_type":"widget","_key":"widget","label":"unknown"}` |\n| --- |',
        )
      })
    })

    describe('simple table', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdownIn = [
        '| Header 1 | Header 2 |',
        '| -------- | -------- |',
        '| Cell 1   | Cell 2   |',
        '| Cell 3   | Cell 4   |',
      ].join('\n')
      const tableObjectDefinition = {
        name: 'table',
        fields: [
          {name: 'headerRows', type: 'number'},
          {name: 'rows', type: 'array'},
        ],
      } as const
      const schema = compileSchema(
        defineSchema({
          blockObjects: [tableObjectDefinition],
        }),
      )
      const portableText = markdownToPortableText(markdownIn, {
        keyGenerator,
        schema,
        types: {
          table: buildObjectMatcher(tableObjectDefinition),
        },
      })

      test('renders as GFM by default', () => {
        const markdownOut = [
          '| Header 1 | Header 2 |',
          '| --- | --- |',
          '| Cell 1 | Cell 2 |',
          '| Cell 3 | Cell 4 |',
        ].join('\n')

        expect(portableTextToMarkdown(portableText)).toBe(markdownOut)
      })

      test('`types: {table: undefined}` opts out and falls back to fenced JSON', () => {
        const markdownOut = [
          '```json:object',
          JSON.stringify(portableText.at(0), null, 2),
          '```',
        ].join('\n')

        expect(
          portableTextToMarkdown(portableText, {types: {table: undefined}}),
        ).toBe(markdownOut)
      })
    })

    describe('table without designated header row', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Cell 1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Cell 2',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Cell 3',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Cell 4',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('headerRows undefined renders headerless, same as headerRows 0', () => {
        const markdownOut = [
          '|  |  |',
          '| --- | --- |',
          '| Cell 1 | Cell 2 |',
          '| Cell 3 | Cell 4 |',
        ].join('\n')

        expect(
          portableTextToMarkdown(portableText, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe(markdownOut)
      })

      test('headerRows 0 emits an empty header row and keeps every row in the body', () => {
        const table = portableText.at(0)
        if (!table) {
          throw new Error('expected a table block')
        }
        const withZeroHeaderRows = [{...table, headerRows: 0}]
        const markdownOut = [
          '|  |  |',
          '| --- | --- |',
          '| Cell 1 | Cell 2 |',
          '| Cell 3 | Cell 4 |',
        ].join('\n')

        expect(
          portableTextToMarkdown(withZeroHeaderRows, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe(markdownOut)
      })
    })

    describe('table with multiple header rows', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 2,
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Header 1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Header 2',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Subheader 1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Subheader 2',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Cell 1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Cell 2',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('only the first row becomes the header, the rest are body rows', () => {
        const markdownOut = [
          '| Header 1 | Header 2 |',
          '| --- | --- |',
          '| Subheader 1 | Subheader 2 |',
          '| Cell 1 | Cell 2 |',
        ].join('\n')

        expect(
          portableTextToMarkdown(portableText, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe(markdownOut)
      })
    })

    describe('table with no rows', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          rows: [],
        },
      ]

      test('emits nothing', () => {
        expect(
          portableTextToMarkdown(portableText, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe('')
      })
    })

    describe('table with a single row', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Cell 1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Cell 2',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('emits header + delimiter, no body', () => {
        const markdownOut = ['| Cell 1 | Cell 2 |', '| --- | --- |'].join('\n')

        expect(
          portableTextToMarkdown(portableText, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe(markdownOut)
      })
    })

    describe('asymmetric table with a wider body row', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Header 1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Body 1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Body 2',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Body 3',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('the header row is padded so no body cells are dropped', () => {
        const markdownOut = [
          '| Header 1 |  |  |',
          '| --- | --- | --- |',
          '| Body 1 | Body 2 | Body 3 |',
        ].join('\n')

        expect(
          portableTextToMarkdown(portableText, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe(markdownOut)
      })
    })

    describe('asymmetric table with a wider header row', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Header 1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Header 2',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Header 3',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Body 1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('the body row is padded so it lines up under the header', () => {
        const markdownOut = [
          '| Header 1 | Header 2 | Header 3 |',
          '| --- | --- | --- |',
          '| Body 1 |  |  |',
        ].join('\n')

        expect(
          portableTextToMarkdown(portableText, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe(markdownOut)
      })
    })

    describe('table with a pipe in cell text', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'a | b',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'c',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('escapes the pipe so it stays inside the cell', () => {
        const markdownOut = ['| a \\| b | c |', '| --- | --- |'].join('\n')

        expect(
          portableTextToMarkdown(portableText, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe(markdownOut)
      })
    })

    describe('table with a multi-line block-object in a cell', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Header',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'code',
                      _key: keyGenerator(),
                      language: 'js',
                      code: 'const x = 1\nconst y = 2',
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('carries the whole code block on one line', () => {
        const result = portableTextToMarkdown(portableText)

        expect(result).toBe(
          [
            '| Header |',
            '| --- |',
            '| json:object`{"_type":"code","_key":"k7","language":"js","code":"const x = 1\\nconst y = 2"}` |',
          ].join('\n'),
        )
      })
    })

    describe('table with an image in a cell', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'Header',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'image',
                      _key: keyGenerator(),
                      src: 'https://example.com/image.png',
                      alt: 'alt text',
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('renders `![alt](src)` inline in the GFM cell', () => {
        const result = portableTextToMarkdown(portableText)

        expect(result).toBe(
          [
            '| Header |',
            '| --- |',
            '| ![alt text](https://example.com/image.png) |',
          ].join('\n'),
        )
      })
    })

    describe('table with column alignment', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 1,
          alignment: ['left', 'center', 'right', null],
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'L',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'C',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'R',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'D',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: '1',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: '2',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: '3',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: '4',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('encodes column alignment as colons on the delimiter row', () => {
        expect(
          portableTextToMarkdown(portableText, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe(
          [
            '| L | C | R | D |',
            '| :--- | :---: | ---: | --- |',
            '| 1 | 2 | 3 | 4 |',
          ].join('\n'),
        )
      })
    })

    describe('table with only one aligned column', () => {
      const keyGenerator = createTestKeyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 1,
          alignment: [null, null, 'right'],
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'A',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'B',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: keyGenerator(),
                          text: 'C',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      test('emits `---` for unaligned columns and `---:` for the right-aligned column', () => {
        expect(
          portableTextToMarkdown(portableText, {
            types: {
              table: DefaultTableRenderer,
            },
          }),
        ).toBe(['| A | B | C |', '| --- | --- | ---: |'].join('\n'))
      })
    })

    describe('zero-config default table', () => {
      test('renders a canonical table object as GFM', () => {
        const keyGenerator = createTestKeyGenerator()
        const cell = (text: string) => ({
          _type: 'cell',
          _key: keyGenerator(),
          value: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'normal',
              markDefs: [],
              children: [
                {_type: 'span', _key: keyGenerator(), text, marks: []},
              ],
            },
          ],
        })
        const portableText = [
          {
            _type: 'table',
            _key: keyGenerator(),
            headerRows: 1,
            rows: [
              {_type: 'row', _key: keyGenerator(), cells: [cell('foo')]},
              {_type: 'row', _key: keyGenerator(), cells: [cell('bar')]},
            ],
          },
        ]

        expect(portableTextToMarkdown(portableText)).toBe(
          ['| foo |', '| --- |', '| bar |'].join('\n'),
        )
      })

      test('MD -> PT -> MD round-trip is stable for a table with alignment', () => {
        const markdown = ['| L | R |', '| :--- | ---: |', '| foo | bar |'].join(
          '\n',
        )

        const portableText = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })

        expect(portableTextToMarkdown(portableText)).toBe(markdown)
      })

      test('malformed table value (no `rows` array) falls back to fenced JSON', () => {
        const keyGenerator = createTestKeyGenerator()
        const value = {_type: 'table', _key: keyGenerator(), headerRows: 1}

        expect(portableTextToMarkdown([value])).toBe(
          ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
        )
      })

      test.each([
        ['cell without `value`', {rows: [{cells: [{_key: 'foo'}]}]}],
        ['cell `value` is not an array', {rows: [{cells: [{value: 'foo'}]}]}],
        ['`cells` contains `null`', {rows: [{cells: [null]}]}],
        ['cell `value` contains `null`', {rows: [{cells: [{value: [null]}]}]}],
      ])('malformed table value (%s) falls back to fenced JSON', (_, table) => {
        const keyGenerator = createTestKeyGenerator()
        const value = {_type: 'table', _key: keyGenerator(), ...table}

        expect(portableTextToMarkdown([value])).toBe(
          ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
        )
      })

      test('non-array `alignment` is ignored, the table still renders', () => {
        const keyGenerator = createTestKeyGenerator()
        const value = {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 1,
          alignment: {},
          rows: [
            {
              _type: 'row',
              _key: keyGenerator(),
              cells: [
                {
                  _type: 'cell',
                  _key: keyGenerator(),
                  value: [
                    {
                      _type: 'block',
                      _key: keyGenerator(),
                      children: [
                        {_type: 'span', _key: keyGenerator(), text: 'foo'},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        }

        expect(portableTextToMarkdown([value])).toBe(
          ['| foo |', '| --- |'].join('\n'),
        )
      })
    })
  })

  describe('callouts', () => {
    describe('basic callout', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdownIn = '> [!NOTE]\n> This is a note'
      const portableText = markdownToPortableText(markdownIn, {keyGenerator})

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdownIn)
      })
    })

    describe('callout with formatting', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdownIn = '> [!TIP]\n> This is **bold** and *italic*'
      const portableText = markdownToPortableText(markdownIn, {keyGenerator})

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(
          '> [!TIP]\n> This is **bold** and *italic*',
        )
      })
    })

    describe('callout with multiple paragraphs', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdownIn =
        '> [!IMPORTANT]\n> First paragraph\n>\n> Second paragraph'
      const portableText = markdownToPortableText(markdownIn, {keyGenerator})

      test('default renderer', () => {
        expect(portableTextToMarkdown(portableText)).toBe(markdownIn)
      })
    })

    describe('all supported callout types', () => {
      const types = ['NOTE', 'TIP', 'WARNING', 'CAUTION', 'IMPORTANT']

      for (const type of types) {
        test(`\`${type}\` callout`, () => {
          const keyGenerator = createTestKeyGenerator()
          const markdownIn = `> [!${type}]\n> Content`
          const portableText = markdownToPortableText(markdownIn, {
            keyGenerator,
          })

          expect(portableTextToMarkdown(portableText)).toBe(markdownIn)
        })
      }
    })

    test('malformed callout value (no `tone`) falls back to fenced JSON', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {_type: 'callout', _key: keyGenerator(), content: []}

      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })

    test.each([
      ['`tone` is not a string', {tone: 42, content: []}],
      ['no `content` array', {tone: 'note'}],
      [
        '`content` contains a non-typed-object',
        {tone: 'note', content: [null]},
      ],
    ])(
      'malformed callout value (%s) falls back to fenced JSON',
      (_, callout) => {
        const keyGenerator = createTestKeyGenerator()
        const value = {_type: 'callout', _key: keyGenerator(), ...callout}

        expect(portableTextToMarkdown([value])).toBe(
          ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
        )
      },
    )

    test('nested content that falls back to fenced JSON is not polluted with the injected `style`', () => {
      const keyGenerator = createTestKeyGenerator()
      const malformedCode = {_type: 'code', _key: keyGenerator(), code: 42}
      const value = {
        _type: 'callout',
        _key: keyGenerator(),
        tone: 'note',
        content: [malformedCode],
      }

      const jsonLines = JSON.stringify(malformedCode, null, 2).split('\n')
      expect(portableTextToMarkdown([value])).toBe(
        [
          '> [!NOTE]',
          '> ```json:object',
          ...jsonLines.map((line) => `> ${line}`),
          '> ```',
        ].join('\n'),
      )
    })
  })

  describe('styles inside containers', () => {
    const blockquoteObjectDefinition = {
      name: 'blockquote',
      fields: [{name: 'content', type: 'array'}],
    } as const satisfies BlockObjectDefinition

    const schemaDefinition = {
      ...defaultSchema,
      blockObjects: [...defaultSchema.blockObjects, blockquoteObjectDefinition],
    }

    const schemas = [
      ['block', compileSchema(defineSchema(schemaDefinition))],
      [
        'myBlock',
        compileSchema(
          defineSchema({
            ...schemaDefinition,
            block: {...defaultSchema.block, name: 'myBlock'},
          }),
        ),
      ],
    ] as const

    const types = {blockquote: buildObjectMatcher(blockquoteObjectDefinition)}
    const renderers = {blockquote: DefaultBlockquoteObjectRenderer}

    for (const [blockName, schema] of schemas) {
      describe(`text block named \`${blockName}\``, () => {
        test('a heading in a callout round-trips', () => {
          const keyGenerator = createTestKeyGenerator()
          const markdown = portableTextToMarkdown(
            [
              {
                _type: 'callout',
                _key: keyGenerator(),
                tone: 'note',
                content: [
                  textBlock(keyGenerator, blockName, 'h1', 'foo'),
                  textBlock(keyGenerator, blockName, 'blockquote', 'bar'),
                ],
              },
            ],
            {schema},
          )

          expect(markdown).toBe('> [!NOTE]\n> # foo\n>\n> bar')
          expect(
            markdownToPortableText(markdown, {
              keyGenerator: createTestKeyGenerator(),
              schema,
            }),
          ).toEqual([
            {
              _type: 'callout',
              _key: 'k4',
              tone: 'note',
              content: [
                {
                  _type: blockName,
                  _key: 'k0',
                  style: 'h1',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k1', text: 'foo', marks: []},
                  ],
                },
                {
                  _type: blockName,
                  _key: 'k2',
                  style: 'blockquote',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k3', text: 'bar', marks: []},
                  ],
                },
              ],
            },
          ])
        })

        test('a heading in a blockquote round-trips', () => {
          const keyGenerator = createTestKeyGenerator()
          const markdown = portableTextToMarkdown(
            [
              {
                _type: 'blockquote',
                _key: keyGenerator(),
                content: [
                  textBlock(keyGenerator, blockName, 'h2', 'foo'),
                  textBlock(keyGenerator, blockName, 'normal', 'bar'),
                ],
              },
            ],
            {schema, types: renderers},
          )

          expect(markdown).toBe('> ## foo\n>\n> bar')
          expect(
            markdownToPortableText(markdown, {
              keyGenerator: createTestKeyGenerator(),
              schema,
              types,
            }),
          ).toEqual([
            {
              _type: 'blockquote',
              _key: 'k4',
              content: [
                {
                  _type: blockName,
                  _key: 'k0',
                  style: 'h2',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k1', text: 'foo', marks: []},
                  ],
                },
                {
                  _type: blockName,
                  _key: 'k2',
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k3', text: 'bar', marks: []},
                  ],
                },
              ],
            },
          ])
        })

        test('a heading in a blockquote in a blockquote in a blockquote round-trips', () => {
          const keyGenerator = createTestKeyGenerator()
          const markdown = portableTextToMarkdown(
            [
              {
                _type: 'blockquote',
                _key: keyGenerator(),
                content: [
                  {
                    _type: 'blockquote',
                    _key: keyGenerator(),
                    content: [
                      {
                        _type: 'blockquote',
                        _key: keyGenerator(),
                        content: [
                          textBlock(keyGenerator, blockName, 'h6', 'foo'),
                          textBlock(keyGenerator, blockName, 'normal', 'bar'),
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
            {schema, types: renderers},
          )

          expect(markdown).toBe('> > > ###### foo\n> > >\n> > > bar')
          expect(
            markdownToPortableText(markdown, {
              keyGenerator: createTestKeyGenerator(),
              schema,
              types,
            }),
          ).toEqual([
            {
              _type: 'blockquote',
              _key: 'k6',
              content: [
                {
                  _type: 'blockquote',
                  _key: 'k5',
                  content: [
                    {
                      _type: 'blockquote',
                      _key: 'k4',
                      content: [
                        {
                          _type: blockName,
                          _key: 'k0',
                          style: 'h6',
                          markDefs: [],
                          children: [
                            {_type: 'span', _key: 'k1', text: 'foo', marks: []},
                          ],
                        },
                        {
                          _type: blockName,
                          _key: 'k2',
                          style: 'normal',
                          markDefs: [],
                          children: [
                            {_type: 'span', _key: 'k3', text: 'bar', marks: []},
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ])
        })

        test('a callout in a blockquote in a blockquote round-trips', () => {
          const keyGenerator = createTestKeyGenerator()
          const markdown = portableTextToMarkdown(
            [
              {
                _type: 'blockquote',
                _key: keyGenerator(),
                content: [
                  {
                    _type: 'blockquote',
                    _key: keyGenerator(),
                    content: [
                      {
                        _type: 'callout',
                        _key: keyGenerator(),
                        tone: 'tip',
                        content: [
                          textBlock(keyGenerator, blockName, 'h3', 'foo'),
                          textBlock(
                            keyGenerator,
                            blockName,
                            'blockquote',
                            'bar',
                          ),
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
            {schema, types: renderers},
          )

          expect(markdown).toBe(
            [
              '> > ```json:object',
              '> > {',
              '> >   "_type": "callout",',
              '> >   "_key": "k2",',
              '> >   "tone": "tip",',
              '> >   "content": [',
              '> >     {',
              `> >       "_type": "${blockName}",`,
              '> >       "_key": "k3",',
              '> >       "style": "h3",',
              '> >       "markDefs": [],',
              '> >       "children": [',
              '> >         {',
              '> >           "_type": "span",',
              '> >           "_key": "k4",',
              '> >           "text": "foo",',
              '> >           "marks": []',
              '> >         }',
              '> >       ]',
              '> >     },',
              '> >     {',
              `> >       "_type": "${blockName}",`,
              '> >       "_key": "k5",',
              '> >       "style": "blockquote",',
              '> >       "markDefs": [],',
              '> >       "children": [',
              '> >         {',
              '> >           "_type": "span",',
              '> >           "_key": "k6",',
              '> >           "text": "bar",',
              '> >           "marks": []',
              '> >         }',
              '> >       ]',
              '> >     }',
              '> >   ]',
              '> > }',
              '> > ```',
            ].join('\n'),
          )
          expect(
            markdownToPortableText(markdown, {
              keyGenerator: createTestKeyGenerator(),
              schema,
              types,
            }),
          ).toEqual([
            {
              _type: 'blockquote',
              _key: 'k1',
              content: [
                {
                  _type: 'blockquote',
                  _key: 'k0',
                  content: [
                    {
                      _type: 'callout',
                      _key: 'k2',
                      tone: 'tip',
                      content: [
                        {
                          _type: blockName,
                          _key: 'k3',
                          style: 'h3',
                          markDefs: [],
                          children: [
                            {_type: 'span', _key: 'k4', text: 'foo', marks: []},
                          ],
                        },
                        {
                          _type: blockName,
                          _key: 'k5',
                          style: 'blockquote',
                          markDefs: [],
                          children: [
                            {_type: 'span', _key: 'k6', text: 'bar', marks: []},
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ])
        })
      })
    }

    test('a heading in a callout inside an object field keeps its style', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'aside',
              _key: keyGenerator(),
              body: [
                {
                  _type: 'callout',
                  _key: keyGenerator(),
                  tone: 'note',
                  content: [
                    textBlock(keyGenerator, 'block', 'h1', 'foo'),
                    textBlock(keyGenerator, 'block', 'blockquote', 'bar'),
                  ],
                },
              ],
            },
          ],
          {
            types: {
              aside: ({value, renderNode}) =>
                (value as {body: Array<TypedObject>}).body
                  .map((node, index) =>
                    renderNode({node, index, isInline: false, renderNode}),
                  )
                  .join('\n\n'),
            },
          },
        ),
      ).toBe('> [!NOTE]\n> # foo\n>\n> bar')
    })

    test('a custom style renderer runs inside a callout and a blockquote', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'callout',
              _key: keyGenerator(),
              tone: 'note',
              content: [textBlock(keyGenerator, 'block', 'fancy', 'foo')],
            },
            {
              _type: 'blockquote',
              _key: keyGenerator(),
              content: [textBlock(keyGenerator, 'block', 'fancy', 'bar')],
            },
          ],
          {
            block: {fancy: ({children}) => `~${children}~`},
            types: renderers,
          },
        ),
      ).toBe('> [!NOTE]\n> ~foo~\n\n> ~bar~')
    })

    test('a block renderer function gets the style of callout content', () => {
      const keyGenerator = createTestKeyGenerator()
      const styles: Array<string | undefined> = []

      portableTextToMarkdown(
        [
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'note',
            content: [
              textBlock(keyGenerator, 'block', 'fancy', 'foo'),
              textBlock(keyGenerator, 'block', 'h2', 'bar'),
              {
                _type: 'block',
                _key: keyGenerator(),
                markDefs: [],
                children: [
                  {_type: 'span', _key: keyGenerator(), text: 'baz', marks: []},
                ],
              },
            ],
          },
        ],
        {
          block: ({value, children}) => {
            styles.push(value.style)
            return children ?? ''
          },
        },
      )

      expect(styles).toEqual(['fancy', 'h2', 'normal'])
    })

    test('a heading list item in a callout keeps the plain list item', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown([
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'note',
            content: [
              {
                ...textBlock(keyGenerator, 'block', 'h1', 'foo'),
                listItem: 'task',
                level: 1,
                checked: true,
              },
            ],
          },
        ]),
      ).toBe('> [!NOTE]\n> - [x] foo')
    })

    test('a multi-line heading in a callout keeps its style and its text in one block', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([
        {
          _type: 'callout',
          _key: keyGenerator(),
          tone: 'note',
          content: [textBlock(keyGenerator, 'block', 'h1', 'foo\nbar')],
        },
      ])

      expect(markdown).toBe('> [!NOTE]\n> # foo<br>bar')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'callout',
          _key: 'k2',
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: 'k0',
              style: 'h1',
              markDefs: [],
              children: [
                {_type: 'span', _key: 'k1', text: 'foo\nbar', marks: []},
              ],
            },
          ],
        },
      ])
    })

    test('a heading with a carriage return in a blockquote stays inside it', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'callout',
              _key: keyGenerator(),
              tone: 'note',
              content: [textBlock(keyGenerator, 'block', 'h1', 'foo\rbar')],
            },
            {
              _type: 'blockquote',
              _key: keyGenerator(),
              content: [textBlock(keyGenerator, 'block', 'h1', 'baz\rqux')],
            },
          ],
          {types: renderers},
        ),
      ).toBe('> [!NOTE]\n> foo\rbar\n\n> baz\rqux')
    })

    test('a heading with a line break in a link title or image text in a blockquote keeps the plain paragraph', () => {
      const keyGenerator = createTestKeyGenerator()
      const linkKey = keyGenerator()

      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'callout',
              _key: keyGenerator(),
              tone: 'note',
              content: [
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'h1',
                  markDefs: [
                    {
                      _type: 'link',
                      _key: linkKey,
                      href: 'https://example.com',
                      title: 'foo\nbar',
                    },
                  ],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'baz',
                      marks: [linkKey],
                    },
                  ],
                },
              ],
            },
            {
              _type: 'blockquote',
              _key: keyGenerator(),
              content: [
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'h1',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'qux ',
                      marks: [],
                    },
                    {
                      _type: 'image',
                      _key: keyGenerator(),
                      src: 'https://example.com/foo.png',
                      alt: 'foo\nbar',
                    },
                  ],
                },
              ],
            },
          ],
          {types: renderers},
        ),
      ).toBe(
        [
          '> [!NOTE]',
          '> [baz](https://example.com "foo',
          '> bar")',
          '',
          '> qux ![foo',
          '> bar](https://example.com/foo.png)',
        ].join('\n'),
      )
    })

    test('a heading in a callout keeps its style when an unused link markDef holds a line break in its title', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([
        {
          _type: 'callout',
          _key: keyGenerator(),
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'h2',
              markDefs: [
                {
                  _type: 'link',
                  _key: keyGenerator(),
                  href: 'https://example.com',
                  title: 'a\nb',
                },
              ],
              children: [
                {_type: 'span', _key: keyGenerator(), text: 'Hello', marks: []},
              ],
            },
          ],
        },
      ])

      expect(markdown).toBe('> [!NOTE]\n> ## Hello')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'callout',
          _key: 'k2',
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: 'k0',
              style: 'h2',
              markDefs: [],
              children: [{_type: 'span', _key: 'k1', text: 'Hello', marks: []}],
            },
          ],
        },
      ])
    })

    test('a heading in a callout holding a multi-line inline `html` keeps its text in one block', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([
        {
          _type: 'callout',
          _key: keyGenerator(),
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'h2',
              markDefs: [],
              children: [
                {_type: 'span', _key: keyGenerator(), text: 'a ', marks: []},
                {
                  _type: 'html',
                  _key: keyGenerator(),
                  html: '<em>x\ny</em>',
                },
                {_type: 'span', _key: keyGenerator(), text: ' z', marks: []},
              ],
            },
          ],
        },
      ])

      expect(markdown).toBe('> [!NOTE]\n> a <em>x\n> y</em> z')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'callout',
          _key: 'k2',
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: 'k0',
              style: 'blockquote',
              markDefs: [],
              children: [
                {_type: 'span', _key: 'k1', text: 'a x y z', marks: []},
              ],
            },
          ],
        },
      ])
    })

    test('a heading in a callout whose only child is a non-image object keeps its style', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([
        {
          _type: 'callout',
          _key: keyGenerator(),
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'h2',
              markDefs: [],
              children: [{_type: 'widget', _key: keyGenerator(), src: 'a.png'}],
            },
          ],
        },
      ])

      expect(markdown).toBe(
        '> [!NOTE]\n> ## json:object`{"_type":"widget","_key":"k2","src":"a.png"}`',
      )
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'callout',
          _key: 'k1',
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: 'k0',
              style: 'h2',
              markDefs: [],
              children: [{_type: 'widget', _key: 'k2', src: 'a.png'}],
            },
          ],
        },
      ])
    })

    test('a whitespace-only heading in a callout leaves the callout intact', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown([
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'note',
            content: [
              textBlock(keyGenerator, 'block', 'h1', ' '),
              textBlock(keyGenerator, 'block', 'blockquote', 'foo'),
            ],
          },
        ]),
      ).toBe('> [!NOTE]\n> foo')
    })

    test('a block style renderer gets the `normal` style for content without a style', () => {
      const keyGenerator = createTestKeyGenerator()
      const styles: Array<string | undefined> = []

      portableTextToMarkdown(
        [
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'note',
            content: [
              {
                _type: 'block',
                _key: keyGenerator(),
                markDefs: [],
                children: [
                  {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
                ],
              },
            ],
          },
        ],
        {
          block: {
            normal: ({value, children}) => {
              styles.push(value.style)
              return children ?? ''
            },
          },
        },
      )

      expect(styles).toEqual(['normal'])
    })

    test('a style with no renderer in a callout is reported', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation = vi.fn()

      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'callout',
              _key: keyGenerator(),
              tone: 'note',
              content: [textBlock(keyGenerator, 'block', 'fancy', 'foo')],
            },
          ],
          {onDegradation},
        ),
      ).toBe('> [!NOTE]\n> foo')
      expect(onDegradation.mock.calls).toEqual([
        [
          {
            degradations: [
              {
                type: 'style-fallback',
                message:
                  'Dropped the `fancy` style, kept the text: no `fancy` block renderer',
                path: [{_key: 'k0'}, 'content', {_key: 'k1'}],
                snippet: 'foo',
              },
            ],
            message: [
              'Portable Text could not be serialized to Markdown without loss:',
              '- block 0: Dropped the `fancy` style, kept the text: no `fancy` block renderer ("foo")',
            ].join('\n'),
          },
        ],
      ])
    })

    test('a heading in a callout keeps its style when an unwritten field holds a line break', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown([
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'note',
            content: [
              {
                _type: 'block',
                _key: keyGenerator(),
                style: 'h2',
                metadata: 'a\nb',
                markDefs: [],
                children: [
                  {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
                ],
              },
            ],
          },
        ]),
      ).toBe('> [!NOTE]\n> ## foo')
    })

    test('a custom style renderer runs on a block whose unwritten field holds a line break', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'callout',
              _key: keyGenerator(),
              tone: 'note',
              content: [
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'fancy',
                  metadata: 'a\nb',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'foo',
                      marks: [],
                    },
                  ],
                },
              ],
            },
          ],
          {block: {fancy: ({children}) => `~${children}~`}},
        ),
      ).toBe('> [!NOTE]\n> ~foo~')
    })

    test('a heading in a callout whose only child is an inline image keeps the plain paragraph', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([
        {
          _type: 'callout',
          _key: keyGenerator(),
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'h2',
              markDefs: [],
              children: [
                {
                  _type: 'image',
                  _key: keyGenerator(),
                  src: 'https://example.com/a.png',
                  alt: 'a',
                },
              ],
            },
          ],
        },
      ])

      expect(markdown).toBe('> [!NOTE]\n> ![a](https://example.com/a.png)')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'callout',
          _key: 'k2',
          tone: 'note',
          content: [
            {
              _type: 'image',
              _key: 'k1',
              src: 'https://example.com/a.png',
              alt: 'a',
            },
          ],
        },
      ])
    })

    test('a heading in a callout holding an inline image beside text keeps its style', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([
        {
          _type: 'callout',
          _key: keyGenerator(),
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'h2',
              markDefs: [],
              children: [
                {_type: 'span', _key: keyGenerator(), text: 'foo ', marks: []},
                {
                  _type: 'image',
                  _key: keyGenerator(),
                  src: 'https://example.com/a.png',
                  alt: 'a',
                },
              ],
            },
          ],
        },
      ])

      expect(markdown).toBe(
        '> [!NOTE]\n> ## foo ![a](https://example.com/a.png)',
      )
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'callout',
          _key: 'k3',
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: 'k0',
              style: 'h2',
              markDefs: [],
              children: [
                {_type: 'span', _key: 'k1', text: 'foo ', marks: []},
                {
                  _type: 'image',
                  _key: 'k2',
                  src: 'https://example.com/a.png',
                  alt: 'a',
                },
              ],
            },
          ],
        },
      ])
    })

    test('a heading in a callout holding two inline images keeps its style', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([
        {
          _type: 'callout',
          _key: keyGenerator(),
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'h2',
              markDefs: [],
              children: [
                {
                  _type: 'image',
                  _key: keyGenerator(),
                  src: 'https://example.com/a.png',
                  alt: 'a',
                },
                {
                  _type: 'image',
                  _key: keyGenerator(),
                  src: 'https://example.com/b.png',
                  alt: 'b',
                },
              ],
            },
          ],
        },
      ])

      expect(markdown).toBe(
        '> [!NOTE]\n> ## ![a](https://example.com/a.png)![b](https://example.com/b.png)',
      )
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'callout',
          _key: 'k3',
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: 'k0',
              style: 'h2',
              markDefs: [],
              children: [
                {
                  _type: 'image',
                  _key: 'k1',
                  src: 'https://example.com/a.png',
                  alt: 'a',
                },
                {
                  _type: 'image',
                  _key: 'k2',
                  src: 'https://example.com/b.png',
                  alt: 'b',
                },
              ],
            },
          ],
        },
      ])
    })

    function textBlock(
      keyGenerator: () => string,
      _type: string,
      style: string,
      text: string,
    ) {
      return {
        _type,
        _key: keyGenerator(),
        style,
        markDefs: [],
        children: [{_type: 'span', _key: keyGenerator(), text, marks: []}],
      }
    }
  })

  describe('a callout below the top level', () => {
    const blockquoteObjectDefinition = {
      name: 'blockquote',
      fields: [{name: 'content', type: 'array'}],
    } as const satisfies BlockObjectDefinition

    const listObjectDefinition = {
      name: 'list',
      fields: [{name: 'items', type: 'array'}],
    } as const satisfies BlockObjectDefinition

    const schema = compileSchema(
      defineSchema({
        ...defaultSchema,
        blockObjects: [
          ...defaultSchema.blockObjects,
          blockquoteObjectDefinition,
          listObjectDefinition,
        ],
      }),
    )

    const types = {
      blockquote: buildObjectMatcher(blockquoteObjectDefinition),
      list: buildObjectMatcher(listObjectDefinition),
    }
    const renderers = {
      blockquote: DefaultBlockquoteObjectRenderer,
      list: DefaultListRenderer,
    }

    test('a callout in a callout round-trips', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([
        {
          _type: 'callout',
          _key: keyGenerator(),
          tone: 'note',
          content: [
            {
              _type: 'callout',
              _key: keyGenerator(),
              tone: 'tip',
              content: [
                {
                  _type: 'block',
                  _key: keyGenerator(),
                  style: 'h1',
                  markDefs: [],
                  children: [
                    {
                      _type: 'span',
                      _key: keyGenerator(),
                      text: 'foo',
                      marks: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])

      expect(markdown).toBe(
        [
          '> [!NOTE]',
          '> ```json:object',
          '> {',
          '>   "_type": "callout",',
          '>   "_key": "k1",',
          '>   "tone": "tip",',
          '>   "content": [',
          '>     {',
          '>       "_type": "block",',
          '>       "_key": "k2",',
          '>       "style": "h1",',
          '>       "markDefs": [],',
          '>       "children": [',
          '>         {',
          '>           "_type": "span",',
          '>           "_key": "k3",',
          '>           "text": "foo",',
          '>           "marks": []',
          '>         }',
          '>       ]',
          '>     }',
          '>   ]',
          '> }',
          '> ```',
        ].join('\n'),
      )
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        }),
      ).toEqual([
        {
          _type: 'callout',
          _key: 'k0',
          tone: 'note',
          content: [
            {
              _type: 'callout',
              _key: 'k1',
              tone: 'tip',
              content: [
                {
                  _type: 'block',
                  _key: 'k2',
                  style: 'h1',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k3', text: 'foo', marks: []},
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('a callout in a blockquote round-trips', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'blockquote',
            _key: keyGenerator(),
            content: [
              {
                _type: 'callout',
                _key: keyGenerator(),
                tone: 'tip',
                content: [
                  {
                    _type: 'block',
                    _key: keyGenerator(),
                    style: 'h1',
                    markDefs: [],
                    children: [
                      {
                        _type: 'span',
                        _key: keyGenerator(),
                        text: 'foo',
                        marks: [],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {schema, types: renderers},
      )

      expect(markdown).toBe(
        [
          '> ```json:object',
          '> {',
          '>   "_type": "callout",',
          '>   "_key": "k1",',
          '>   "tone": "tip",',
          '>   "content": [',
          '>     {',
          '>       "_type": "block",',
          '>       "_key": "k2",',
          '>       "style": "h1",',
          '>       "markDefs": [],',
          '>       "children": [',
          '>         {',
          '>           "_type": "span",',
          '>           "_key": "k3",',
          '>           "text": "foo",',
          '>           "marks": []',
          '>         }',
          '>       ]',
          '>     }',
          '>   ]',
          '> }',
          '> ```',
        ].join('\n'),
      )
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
          schema,
          types,
        }),
      ).toEqual([
        {
          _type: 'blockquote',
          _key: 'k0',
          content: [
            {
              _type: 'callout',
              _key: 'k1',
              tone: 'tip',
              content: [
                {
                  _type: 'block',
                  _key: 'k2',
                  style: 'h1',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k3', text: 'foo', marks: []},
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('a callout in a list item round-trips', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: keyGenerator(),
            kind: 'bullet',
            items: [
              {
                _type: 'list-item',
                _key: keyGenerator(),
                content: [
                  {
                    _type: 'callout',
                    _key: keyGenerator(),
                    tone: 'tip',
                    content: [
                      {
                        _type: 'block',
                        _key: keyGenerator(),
                        style: 'h1',
                        markDefs: [],
                        children: [
                          {
                            _type: 'span',
                            _key: keyGenerator(),
                            text: 'foo',
                            marks: [],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {schema, types: renderers},
      )

      expect(markdown).toBe(
        [
          '- ```json:object',
          '  {',
          '    "_type": "callout",',
          '    "_key": "k2",',
          '    "tone": "tip",',
          '    "content": [',
          '      {',
          '        "_type": "block",',
          '        "_key": "k3",',
          '        "style": "h1",',
          '        "markDefs": [],',
          '        "children": [',
          '          {',
          '            "_type": "span",',
          '            "_key": "k4",',
          '            "text": "foo",',
          '            "marks": []',
          '          }',
          '        ]',
          '      }',
          '    ]',
          '  }',
          '  ```',
        ].join('\n'),
      )
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
          schema,
          types,
        }),
      ).toEqual([
        {
          _type: 'list',
          _key: 'k1',
          items: [
            {
              _type: 'list-item',
              _key: 'k0',
              content: [
                {
                  _type: 'callout',
                  _key: 'k2',
                  tone: 'tip',
                  content: [
                    {
                      _type: 'block',
                      _key: 'k3',
                      style: 'h1',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 'k4', text: 'foo', marks: []},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('a blockquote in a callout keeps the quote prefix', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'note',
            content: [
              {
                _type: 'blockquote',
                _key: keyGenerator(),
                content: [
                  {
                    _type: 'block',
                    _key: keyGenerator(),
                    style: 'h1',
                    markDefs: [],
                    children: [
                      {
                        _type: 'span',
                        _key: keyGenerator(),
                        text: 'foo',
                        marks: [],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {schema, types: renderers},
      )

      expect(markdown).toBe('> [!NOTE]\n> > # foo')
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
          schema,
          types,
        }),
      ).toEqual([
        {
          _type: 'callout',
          _key: 'k3',
          tone: 'note',
          content: [
            {
              _type: 'blockquote',
              _key: 'k2',
              content: [
                {
                  _type: 'block',
                  _key: 'k0',
                  style: 'h1',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k1', text: 'foo', marks: []},
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('a callout in a blockquote renderer that wraps `renderNode` round-trips', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'blockquote',
            _key: keyGenerator(),
            content: [
              {
                _type: 'callout',
                _key: keyGenerator(),
                tone: 'tip',
                content: [
                  {
                    _type: 'block',
                    _key: keyGenerator(),
                    style: 'h1',
                    markDefs: [],
                    children: [
                      {
                        _type: 'span',
                        _key: keyGenerator(),
                        text: 'foo',
                        marks: [],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        {
          schema,
          types: {
            ...renderers,
            blockquote: (options) =>
              DefaultBlockquoteObjectRenderer({
                ...options,
                renderNode: (args) => options.renderNode(args),
              }),
          },
        },
      )

      expect(markdown).toBe(
        [
          '> ```json:object',
          '> {',
          '>   "_type": "callout",',
          '>   "_key": "k1",',
          '>   "tone": "tip",',
          '>   "content": [',
          '>     {',
          '>       "_type": "block",',
          '>       "_key": "k2",',
          '>       "style": "h1",',
          '>       "markDefs": [],',
          '>       "children": [',
          '>         {',
          '>           "_type": "span",',
          '>           "_key": "k3",',
          '>           "text": "foo",',
          '>           "marks": []',
          '>         }',
          '>       ]',
          '>     }',
          '>   ]',
          '> }',
          '> ```',
        ].join('\n'),
      )
      expect(
        markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
          schema,
          types,
        }),
      ).toEqual([
        {
          _type: 'blockquote',
          _key: 'k0',
          content: [
            {
              _type: 'callout',
              _key: 'k1',
              tone: 'tip',
              content: [
                {
                  _type: 'block',
                  _key: 'k2',
                  style: 'h1',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'k3', text: 'foo', marks: []},
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('a callout at the top level of a nested render keeps its marker', () => {
      const keyGenerator = createTestKeyGenerator()
      const calloutBlocks = [
        {
          _type: 'callout',
          _key: keyGenerator(),
          tone: 'note',
          content: [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'normal',
              markDefs: [],
              children: [
                {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
              ],
            },
          ],
        },
      ]
      const nestedMarkdown: Array<string> = []

      const markdown = portableTextToMarkdown(
        [
          {
            _type: 'list',
            _key: keyGenerator(),
            kind: 'bullet',
            items: [
              {
                _type: 'list-item',
                _key: keyGenerator(),
                content: [{_type: 'nested', _key: keyGenerator()}],
              },
            ],
          },
        ],
        {
          schema,
          types: {
            ...renderers,
            nested: () => {
              nestedMarkdown.push(portableTextToMarkdown(calloutBlocks))
              return 'bar'
            },
          },
        },
      )

      expect(nestedMarkdown).toEqual(['> [!NOTE]\n> foo'])
      expect(markdown).toBe('- bar')
    })

    test('a callout after a callout at the top level keeps its marker', () => {
      const keyGenerator = createTestKeyGenerator()

      expect(
        portableTextToMarkdown([
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'note',
            content: [
              {
                _type: 'block',
                _key: keyGenerator(),
                style: 'normal',
                markDefs: [],
                children: [
                  {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
                ],
              },
            ],
          },
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'tip',
            content: [
              {
                _type: 'block',
                _key: keyGenerator(),
                style: 'normal',
                markDefs: [],
                children: [
                  {_type: 'span', _key: keyGenerator(), text: 'bar', marks: []},
                ],
              },
            ],
          },
        ]),
      ).toBe('> [!NOTE]\n> foo\n\n> [!TIP]\n> bar')
    })
  })

  describe('plain text escaping', () => {
    // Each string round-trips as the sole text of a single span in a
    // `normal` block: PT -> MD -> PT should reproduce the same block, with
    // the span text byte-identical to what went in.
    const roundTripCorpus = [
      '*bar*',
      '_bar_',
      '`code`',
      '~~bar~~',
      '<tag>foo</tag>',
      '&amp;',
      '\\*bar\\*',
      '# heading',
      '> quote',
      '- item',
      '1. item',
      '1) item',
      '---',
      '```js',
      '~~~',
      '    indented',
      '> [!NOTE]',
      '-',
      '+',
      '*',
      '\tx',
      // Non-ASCII neighbors: markdown-it's emphasis-flanking rule classifies
      // punctuation using Unicode's `P`/`S` categories, not ASCII alone, so
      // a `_` run flanked by an emoji, an em dash, or a CJK character has to
      // stay escaped exactly like one flanked by ASCII punctuation does.
      '😀_a_😀',
      '—_a_—',
      '中_a_中',
    ]

    function normalBlock(blockKey: string, spanKey: string, text: string) {
      return {
        _type: 'block',
        _key: blockKey,
        style: 'normal',
        markDefs: [],
        children: [{_type: 'span', _key: spanKey, text, marks: []}],
      }
    }

    // An unrendered, schema-less mark on every span but the last stands in
    // for the annotation/decorator that splices the leaves together
    // without introducing markup of its own.
    function leavesBlock(
      texts: Array<string>,
      overrides: {style?: string; listItem?: string; level?: number} = {},
    ) {
      const keyGenerator = createTestKeyGenerator()
      return {
        _type: 'block',
        _key: keyGenerator(),
        style: overrides.style ?? 'normal',
        ...(overrides.listItem
          ? {listItem: overrides.listItem, level: overrides.level ?? 1}
          : {}),
        markDefs: [],
        children: texts.map((text, index) => ({
          _type: 'span',
          _key: keyGenerator(),
          text,
          marks: index < texts.length - 1 ? ['unrenderedAnnotation'] : [],
        })),
      }
    }

    function firstBlock(blocks: Array<PortableTextBlock | TypedObject>) {
      const block = blocks.at(0)
      if (block === undefined || !isPortableTextBlock(block)) {
        throw new Error('Expected the first block to be a portable text block')
      }
      return block
    }

    function blockText(block: PortableTextBlock): string {
      return block.children
        .filter(isPortableTextSpan)
        .map((span) => span.text)
        .join('')
    }

    test.each(roundTripCorpus)('%s round-trips byte-identical', (text) => {
      const inKeys = createTestKeyGenerator()
      const portableText = [normalBlock(inKeys(), inKeys(), text)]

      const markdown = portableTextToMarkdown(portableText)

      const reparsed = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })
      const outKeys = createTestKeyGenerator()

      expect(reparsed).toEqual([normalBlock(outKeys(), outKeys(), text)])
    })

    test('a link pattern in plain text round-trips, with the bare URL inside it gaining a link mark', () => {
      const text = '[bar](https://example.com)'
      const inKeys = createTestKeyGenerator()
      const portableText = [normalBlock(inKeys(), inKeys(), text)]

      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('[bar\\](https://example.com)')

      const reparsed = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })
      const outKeys = createTestKeyGenerator()
      const blockKey = outKeys()
      const firstSpanKey = outKeys()
      const linkKey = outKeys()
      expect(reparsed).toEqual([
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [
            {_key: linkKey, _type: 'link', href: 'https://example.com'},
          ],
          children: [
            {_type: 'span', _key: firstSpanKey, text: '[bar](', marks: []},
            {
              _type: 'span',
              _key: outKeys(),
              text: 'https://example.com',
              marks: [linkKey],
            },
            {_type: 'span', _key: outKeys(), text: ')', marks: []},
          ],
        },
      ])
      expect(blockText(firstBlock(reparsed))).toBe(text)
    })

    test('an autolink-shaped literal round-trips, with the bare URL inside it gaining a link mark', () => {
      const text = '<https://example.com>'
      const inKeys = createTestKeyGenerator()
      const portableText = [normalBlock(inKeys(), inKeys(), text)]

      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('\\<https://example.com>')

      const reparsed = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })
      expect(blockText(firstBlock(reparsed))).toBe(text)
    })

    test('a link reference definition round-trips, with its bare URL gaining a link mark', () => {
      const text = '[id]: https://example.com'
      const inKeys = createTestKeyGenerator()
      const portableText = [normalBlock(inKeys(), inKeys(), text)]

      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('\\[id]: https://example.com')

      const reparsed = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })
      const outKeys = createTestKeyGenerator()
      const blockKey = outKeys()
      const firstSpanKey = outKeys()
      const linkKey = outKeys()
      expect(reparsed).toEqual([
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [
            {_key: linkKey, _type: 'link', href: 'https://example.com'},
          ],
          children: [
            {_type: 'span', _key: firstSpanKey, text: '[id]: ', marks: []},
            {
              _type: 'span',
              _key: outKeys(),
              text: 'https://example.com',
              marks: [linkKey],
            },
          ],
        },
      ])
    })

    test('a setext-underline-shaped line after a hard break round-trips instead of becoming a heading underline', () => {
      const text = 'text\n==='
      const inKeys = createTestKeyGenerator()
      const portableText = [normalBlock(inKeys(), inKeys(), text)]

      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe('text  \n\\===')

      const reparsed = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })
      const outKeys = createTestKeyGenerator()
      expect(reparsed).toEqual([normalBlock(outKeys(), outKeys(), text)])
    })

    test('a bare URL round-trips byte-identical and gains a link mark (linkify carve-out)', () => {
      const text = 'https://example.com'
      const inKeys = createTestKeyGenerator()
      const portableText = [normalBlock(inKeys(), inKeys(), text)]

      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe(text)

      const reparsed = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })
      const outKeys = createTestKeyGenerator()
      const blockKey = outKeys()
      const linkKey = outKeys()
      const spanKey = outKeys()
      expect(reparsed).toEqual([
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [{_key: linkKey, _type: 'link', href: text}],
          children: [{_type: 'span', _key: spanKey, text, marks: [linkKey]}],
        },
      ])
    })

    test('a bare URL with a user:pass auth part round-trips byte-identical and gains a link mark', () => {
      const text = 'http://user:pass@example.com/x'
      const inKeys = createTestKeyGenerator()
      const portableText = [normalBlock(inKeys(), inKeys(), text)]

      const markdown = portableTextToMarkdown(portableText)
      expect(markdown).toBe(text)

      const reparsed = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })
      const outKeys = createTestKeyGenerator()
      const blockKey = outKeys()
      const linkKey = outKeys()
      const spanKey = outKeys()
      expect(reparsed).toEqual([
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [{_key: linkKey, _type: 'link', href: text}],
          children: [{_type: 'span', _key: spanKey, text, marks: [linkKey]}],
        },
      ])
    })

    describe('leading spaces before a block marker', () => {
      // CommonMark allows up to 3 leading spaces before a block marker
      // without affecting how the line is parsed.
      test.each([
        [' > q', ' \\> q', '> q'],
        [' # head', ' \\# head', '# head'],
        [' - item', ' \\- item', '- item'],
        [' [x]: y', ' \\[x]: y', '[x]: y'],
        [' ---', ' \\---', '---'],
        ['  ***', '  \\***', '***'],
        [' ===', ' \\===', '==='],
        [' 1. item', ' 1\\. item', '1. item'],
        ['  1) item', '  1\\) item', '1) item'],
      ])(
        '%s round-trips instead of losing its text to the block marker',
        (text, expectedMarkdown, expectedBlockText) => {
          const inKeys = createTestKeyGenerator()
          const portableText = [normalBlock(inKeys(), inKeys(), text)]

          const markdown = portableTextToMarkdown(portableText)
          expect(markdown).toBe(expectedMarkdown)

          const reparsed = markdownToPortableText(markdown, {
            keyGenerator: createTestKeyGenerator(),
          })
          // The leading space is block indentation, which CommonMark's own
          // paragraph parsing trims; it isn't part of the fixpoint claim.
          expect(blockText(firstBlock(reparsed))).toBe(expectedBlockText)
        },
      )
    })

    describe('a heading ending in a space and a hash run', () => {
      test("the trailing hash run round-trips instead of being read as the heading's closing sequence", () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'h1',
            markDefs: [],
            children: [
              {_type: 'span', _key: keyGenerator(), text: 'x #', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('# x \\#')

        const reparsed = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })
        const outKeys = createTestKeyGenerator()
        expect(reparsed).toEqual([
          {
            _type: 'block',
            _key: outKeys(),
            style: 'h1',
            markDefs: [],
            children: [
              {_type: 'span', _key: outKeys(), text: 'x #', marks: []},
            ],
          },
        ])
      })
    })

    describe('a dash-underline-shaped line', () => {
      test('after a hard break round-trips instead of becoming a setext h2 underline', () => {
        const text = 'a\n--'
        const inKeys = createTestKeyGenerator()
        const portableText = [normalBlock(inKeys(), inKeys(), text)]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a  \n\\--')

        const reparsed = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })
        const outKeys = createTestKeyGenerator()
        expect(reparsed).toEqual([normalBlock(outKeys(), outKeys(), text)])
      })

      test('a single trailing dash with a space round-trips as plain text, not a bullet or an underline', () => {
        const text = '- '
        const inKeys = createTestKeyGenerator()
        const portableText = [normalBlock(inKeys(), inKeys(), text)]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\- ')

        const reparsed = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })
        const block = firstBlock(reparsed)
        expect(isPortableTextListItemBlock(block)).toBe(false)
        // The trailing space is trimmed by CommonMark's own paragraph
        // parsing; it isn't part of the fixpoint claim.
        expect(blockText(block)).toBe('-')
      })
    })

    describe('linkify mask boundaries', () => {
      // markdown-it's linkify pass runs *after* inline tokenization and
      // entity decoding, over whatever text and marks those steps already
      // produced - not over this line's raw, undecoded source. A probe run
      // against the raw text can claim a range the real reparse won't.

      test('an entity reference immediately before an email-shaped run round-trips instead of leaking through the linkify claim', () => {
        const text = '&amp;x@y.co'
        const inKeys = createTestKeyGenerator()
        const portableText = [normalBlock(inKeys(), inKeys(), text)]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\&amp;x@y.co')

        const reparsed = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })
        expect(blockText(firstBlock(reparsed))).toBe(text)
      })

      test('a backtick immediately after a URL-shaped run round-trips instead of losing text to a code span', () => {
        const text = '//a.co`>x`'
        const inKeys = createTestKeyGenerator()
        const portableText = [normalBlock(inKeys(), inKeys(), text)]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('//a.co\\`>x\\`')

        const reparsed = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })
        expect(blockText(firstBlock(reparsed))).toBe(text)
      })

      test('a linkify claim spliced by a rendered mark boundary round-trips instead of masking the delimiters it would corrupt', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: keyGenerator(), text: 'www.exa', marks: []},
              {
                _type: 'span',
                _key: keyGenerator(),
                text: 'mple.co/a*b*c',
                marks: ['strong'],
              },
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('www.exa**mple.co/a\\*b\\*c**')

        const reparsed = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })
        expect(blockText(firstBlock(reparsed))).toBe('www.example.co/a*b*c')
      })
    })

    describe('custom renderers', () => {
      test("a synthetic text node from a custom type renderer does not steal a sibling leaf's escaped text", () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'normal',
            markDefs: [],
            children: [
              {_type: 'span', _key: keyGenerator(), text: 'a', marks: []},
              {_type: 'inlineMarker', _key: keyGenerator()},
              {_type: 'span', _key: keyGenerator(), text: '*bar*', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText, {
          types: {
            inlineMarker: ({renderNode}) =>
              renderNode({
                node: {_type: '@text', text: 'TICK'},
                isInline: true,
                index: 0,
                renderNode,
              }),
          },
        })

        expect(markdown).toBe('aTICK\\*bar\\*')
      })
    })

    describe('cross-leaf hazards', () => {
      test('an unrendered annotation cannot splice a digit and ". item" into an ordered-list marker', () => {
        const keyGenerator = createTestKeyGenerator()
        const blockKey = keyGenerator()
        const firstSpanKey = keyGenerator()
        const secondSpanKey = keyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: blockKey,
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: firstSpanKey,
                text: '1',
                marks: ['unrenderedAnnotation'],
              },
              {_type: 'span', _key: secondSpanKey, text: '. item', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('1\\. item')

        const reparsed = markdownToPortableText(markdown)
        const block = firstBlock(reparsed)
        expect(block.style).toBe('normal')
        expect(isPortableTextListItemBlock(block)).toBe(false)
        expect(blockText(block)).toBe('1. item')
      })

      test('an unrendered annotation cannot splice "[foo]" and "(bar)" into a link', () => {
        const keyGenerator = createTestKeyGenerator()
        const blockKey = keyGenerator()
        const firstSpanKey = keyGenerator()
        const secondSpanKey = keyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: blockKey,
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: firstSpanKey,
                text: '[foo]',
                marks: ['unrenderedAnnotation'],
              },
              {_type: 'span', _key: secondSpanKey, text: '(bar)', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('[foo\\](bar)')

        const reparsed = markdownToPortableText(markdown)
        const block = firstBlock(reparsed)
        expect(block.markDefs).toEqual([])
        expect(blockText(block)).toBe('[foo](bar)')
      })

      test('an unrendered annotation cannot splice "[x]" and ": y" into a link reference definition', () => {
        const keyGenerator = createTestKeyGenerator()
        const blockKey = keyGenerator()
        const firstSpanKey = keyGenerator()
        const secondSpanKey = keyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: blockKey,
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: firstSpanKey,
                text: '[x]',
                marks: ['unrenderedAnnotation'],
              },
              {_type: 'span', _key: secondSpanKey, text: ': y', marks: []},
            ],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\[x]: y')

        const reparsed = markdownToPortableText(markdown)
        const block = firstBlock(reparsed)
        expect(block.markDefs).toEqual([])
        expect(blockText(block)).toBe('[x]: y')
      })

      test('a ref-def label split anywhere before the colon round-trips (label and colon in one leaf)', () => {
        const portableText = [leavesBlock(['[', 'x]: y'])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\[x]: y')

        const reparsed = markdownToPortableText(markdown)
        const block = firstBlock(reparsed)
        expect(block.markDefs).toEqual([])
        expect(blockText(block)).toBe('[x]: y')
      })

      test('a ref-def label split anywhere before the colon round-trips (colon and destination split again)', () => {
        const portableText = [leavesBlock(['[', 'x]:', 'y'])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\[x]:y')

        const reparsed = markdownToPortableText(markdown)
        const block = firstBlock(reparsed)
        expect(block.markDefs).toEqual([])
        expect(blockText(block)).toBe('[x]:y')
      })

      test('a bullet marker split before its own space round-trips instead of becoming a list item', () => {
        const portableText = [leavesBlock(['-', ' x'])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\- x')

        const reparsed = markdownToPortableText(markdown)
        const block = firstBlock(reparsed)
        expect(isPortableTextListItemBlock(block)).toBe(false)
        expect(blockText(block)).toBe('- x')
      })

      test('an entity reference split across leaves round-trips instead of decoding to the bare character', () => {
        const portableText = [leavesBlock(['&', 'amp;'])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\&amp;')

        const reparsed = markdownToPortableText(markdown)
        expect(blockText(firstBlock(reparsed))).toBe('&amp;')
      })

      test('an HTML/autolink-shaped `<` split across leaves round-trips instead of opening a tag', () => {
        const portableText = [leavesBlock(['<', 'p'])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\<p')

        const reparsed = markdownToPortableText(markdown)
        expect(blockText(firstBlock(reparsed))).toBe('<p')
      })

      test('a literal backslash split from the punctuation it precedes round-trips instead of escaping that punctuation', () => {
        const portableText = [leavesBlock(['\\', '*'])]

        const markdown = portableTextToMarkdown(portableText)

        const reparsed = markdownToPortableText(markdown)
        expect(blockText(firstBlock(reparsed))).toBe('\\*')
      })

      test('an emphasis run split across leaves round-trips instead of turning into markup', () => {
        const portableText = [leavesBlock(['*', 'm', '*'])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\*m\\*')

        const reparsed = markdownToPortableText(markdown)
        const block = firstBlock(reparsed)
        expect(block.markDefs).toEqual([])
        expect(blockText(block)).toBe('*m*')
      })

      test('a strikethrough run split across leaves round-trips instead of turning into markup', () => {
        const portableText = [leavesBlock(['a~', '~b~', '~c'])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('a\\~\\~b\\~\\~c')

        const reparsed = markdownToPortableText(markdown)
        expect(blockText(firstBlock(reparsed))).toBe('a~~b~~c')
      })

      test('a pair of single tildes is escaped, since GitHub reads `~y~` as strikethrough', () => {
        const portableText = [leavesBlock(['x~y~z'])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('x\\~y\\~z')

        const reparsed = markdownToPortableText(markdown)
        expect(blockText(firstBlock(reparsed))).toBe('x~y~z')
      })

      test('a setext-underline run accumulated across a hard break and a second leaf round-trips instead of turning the preceding line into a heading', () => {
        const portableText = [leavesBlock(['x\n=', '='])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('x  \n\\==')

        const reparsed = markdownToPortableText(markdown)
        const block = firstBlock(reparsed)
        expect(block.style).toBe('normal')
        expect(blockText(block)).toBe('x\n==')
      })

      test('a thematic-break run accumulated across leaves round-trips instead of becoming a thematic break', () => {
        const portableText = [leavesBlock(['-', '--'])]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('\\---')

        const reparsed = markdownToPortableText(markdown)
        expect(blockText(firstBlock(reparsed))).toBe('---')
      })
    })

    test.each(roundTripCorpus)(
      '%s stays unescaped inside a widened code span',
      (text) => {
        const inKeys = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: inKeys(),
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: inKeys(), text, marks: ['code']}],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)

        const reparsed = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })
        const outKeys = createTestKeyGenerator()

        expect(reparsed).toEqual([
          {
            _type: 'block',
            _key: outKeys(),
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: outKeys(), text, marks: ['code']}],
          },
        ])
      },
    )

    describe('code span padding', () => {
      test('content padded with a space on both sides round-trips instead of losing one space per side', () => {
        const text = '  x  '
        const inKeys = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: inKeys(),
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: inKeys(), text, marks: ['code']}],
          },
        ]

        const markdown = portableTextToMarkdown(portableText)
        expect(markdown).toBe('`   x   `')

        const reparsed = markdownToPortableText(markdown, {
          keyGenerator: createTestKeyGenerator(),
        })
        const outKeys = createTestKeyGenerator()
        expect(reparsed).toEqual([
          {
            _type: 'block',
            _key: outKeys(),
            style: 'normal',
            markDefs: [],
            children: [{_type: 'span', _key: outKeys(), text, marks: ['code']}],
          },
        ])
      })
    })

    describe('canonical output bytes', () => {
      test.each([
        ['foo # bar', 'foo # bar'],
        ['foo - bar', 'foo - bar'],
        ['foo > bar', 'foo > bar'],
        ['a * b', 'a * b'],
      ])('%s stays bare', (text, expectedMarkdown) => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [normalBlock(keyGenerator(), keyGenerator(), text)]

        expect(portableTextToMarkdown(portableText)).toBe(expectedMarkdown)
      })
    })

    describe('single-span grammar fixes', () => {
      describe('thematic breaks with interior spaces or tabs', () => {
        test.each(['-- -', '_ _ _'])(
          '%s round-trips instead of becoming a thematic break',
          (text) => {
            const portableText = [leavesBlock([text])]

            const markdown = portableTextToMarkdown(portableText)
            expect(markdown).toBe(`\\${text}`)

            const reparsed = markdownToPortableText(markdown)
            expect(blockText(firstBlock(reparsed))).toBe(text)
          },
        )
      })

      describe('a heading whose text is only a hash run', () => {
        test.each(['#', '##'])(
          '%s round-trips instead of reparsing as an empty heading',
          (text) => {
            const portableText = [leavesBlock([text], {style: 'h1'})]

            const markdown = portableTextToMarkdown(portableText)
            expect(markdown).toBe(`# \\${text}`)

            const reparsed = markdownToPortableText(markdown)
            const block = firstBlock(reparsed)
            expect(block.style).toBe('h1')
            expect(blockText(block)).toBe(text)
          },
        )

        test('a hash immediately followed by other text is not over-escaped', () => {
          const portableText = [leavesBlock(['#', 'x'], {style: 'h1'})]

          const markdown = portableTextToMarkdown(portableText)
          expect(markdown).toBe('# #x')

          const reparsed = markdownToPortableText(markdown)
          const block = firstBlock(reparsed)
          expect(block.style).toBe('h1')
          expect(blockText(block)).toBe('#x')
        })

        test('a hash run after real heading text and a space still round-trips', () => {
          const portableText = [leavesBlock(['x  #'], {style: 'h1'})]

          const markdown = portableTextToMarkdown(portableText)
          expect(markdown).toBe('# x  \\#')

          const reparsed = markdownToPortableText(markdown)
          const block = firstBlock(reparsed)
          expect(block.style).toBe('h1')
          expect(blockText(block)).toBe('x  #')
        })
      })

      describe('a heading with a hard break in its text', () => {
        test('all lines stay inside the ATX heading', () => {
          const portableText = [leavesBlock(['a\n- b'], {style: 'h3'})]

          const markdown = portableTextToMarkdown(portableText)
          expect(markdown).toBe('### a<br>- b')

          const reparsed = markdownToPortableText(markdown)
          expect(reparsed).toHaveLength(1)
          const [heading] = reparsed
          if (!heading || !isPortableTextBlock(heading)) {
            throw new Error('Expected a heading')
          }
          expect(heading.style).toBe('h3')
          expect(blockText(heading)).toBe('a\n- b')
        })
      })

      describe('a GFM task-list checkbox at the start of list-item content', () => {
        test.each(['[x] done', '[X] done', '[ ] done'])(
          '%s round-trips instead of being consumed as a checkbox',
          (text) => {
            const portableText = [
              leavesBlock([text], {listItem: 'bullet', level: 1}),
            ]

            const markdown = portableTextToMarkdown(portableText)
            expect(markdown).toBe(`- \\${text}`)

            const reparsed = markdownToPortableText(markdown)
            const block = firstBlock(reparsed)
            expect(block.listItem).toBe('bullet')
            expect('checked' in block).toBe(false)
            expect(blockText(block)).toBe(text)
          },
        )

        test('a list item that already is a task keeps its own checkbox and its content bare', () => {
          const keyGenerator = createTestKeyGenerator()
          const portableText = [
            {
              _type: 'block',
              _key: keyGenerator(),
              style: 'normal',
              listItem: 'task',
              level: 1,
              checked: true,
              markDefs: [],
              children: [
                {_type: 'span', _key: keyGenerator(), text: 'done', marks: []},
              ],
            },
          ]

          expect(portableTextToMarkdown(portableText)).toBe('- [x] done')
        })
      })
    })

    describe('linkify awareness', () => {
      test('a single tilde inside an address stays bare when marked text comes directly before it', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: keyGenerator(),
                text: 'ab',
                marks: ['strong'],
              },
              {
                _type: 'span',
                _key: keyGenerator(),
                text: 'https://example.com/~user',
                marks: [],
              },
            ],
          },
        ]

        expect(portableTextToMarkdown(portableText)).toBe(
          '**ab**https://example.com/~user',
        )
      })

      test('a single tilde inside an address stays bare when marked text follows it directly', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'normal',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: keyGenerator(),
                text: 'www.example.com/~user',
                marks: [],
              },
              {
                _type: 'span',
                _key: keyGenerator(),
                text: 'x',
                marks: ['strong'],
              },
            ],
          },
        ]

        expect(portableTextToMarkdown(portableText)).toBe(
          'www.example.com/~user**x**',
        )
      })

      test.each([
        ['www.a.com/a*b*c', 'www.a.com/a\\*b\\*c'],
        ['www.a.com/_b_', 'www.a.com/\\_b\\_'],
        ['www.a.com/~~x~~', 'www.a.com/\\~\\~x\\~\\~'],
      ])(
        'fuzzy claim %s escapes normally: emphasis beats fuzzy linkify on reparse, so masking would lose the characters',
        (text, expectedMarkdown) => {
          const portableText = [leavesBlock([text])]

          const markdown = portableTextToMarkdown(portableText)
          expect(markdown).toBe(expectedMarkdown)

          const reparsed = markdownToPortableText(markdown)
          expect(blockText(firstBlock(reparsed))).toBe(text)
        },
      )

      test.each([
        ['www.example.com/~user', 'www.example.com/~user'],
        ['www.a.com/a~b~c', 'www.a.com/a~b~c'],
        ['x~y www.a.com/~z', 'x\\~y www.a.com/~z'],
        ['x(www.example.com/~a~b', 'x(www.example.com/~a~b'],
        ['https://example.com/~a~b', 'https://example.com/~a~b'],
        ['x-https://example.com/~a~b', 'x-https://example.com/~a~b'],
        ['example.com/~user', 'example.com/~user'],
        ['//example.com/~user', '//example.com/~user'],
      ])(
        'a single tilde inside the address in %s stays bare, as before: where GitHub links it, a backslash would land in the link',
        (text, expectedMarkdown) => {
          const portableText = [leavesBlock([text])]

          const markdown = portableTextToMarkdown(portableText)
          expect(markdown).toBe(expectedMarkdown)

          const reparsed = markdownToPortableText(markdown)
          expect(blockText(firstBlock(reparsed))).toBe(text)
        },
      )

      test.each([
        'https://e.co#~~',
        'https://e.co#_',
        'www.e.co/a_b',
        'foo@e.co',
      ])(
        '%s round-trips byte-identical, not escaped inside the linkified range',
        (text) => {
          const portableText = [leavesBlock([text])]

          const markdown = portableTextToMarkdown(portableText)
          expect(markdown).toBe(text)

          const reparsed = markdownToPortableText(markdown)
          const block = firstBlock(reparsed)
          expect(blockText(block)).toBe(text)
          const linkSpan = block.children.find(isPortableTextSpan)
          expect(linkSpan?.marks).toHaveLength(1)
          const linkKey = linkSpan?.marks?.at(0)
          const markDef = (block.markDefs ?? []).find(
            (def) => def._key === linkKey,
          )
          expect(markDef?._type).toBe('link')
        },
      )
    })

    describe('context', () => {
      test('heading', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'h1',
            markDefs: [],
            children: [
              {_type: 'span', _key: keyGenerator(), text: '*bar*', marks: []},
            ],
          },
        ]

        expect(portableTextToMarkdown(portableText)).toBe('# \\*bar\\*')
      })

      test('list item', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'normal',
            listItem: 'bullet',
            level: 1,
            markDefs: [],
            children: [
              {_type: 'span', _key: keyGenerator(), text: '*bar*', marks: []},
            ],
          },
        ]

        expect(portableTextToMarkdown(portableText)).toBe('- \\*bar\\*')
      })

      test('blockquote', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'block',
            _key: keyGenerator(),
            style: 'blockquote',
            markDefs: [],
            children: [
              {
                _type: 'span',
                _key: keyGenerator(),
                text: '# heading text',
                marks: [],
              },
            ],
          },
        ]

        expect(portableTextToMarkdown(portableText)).toBe('> \\# heading text')
      })

      test('table cell, including a literal backslash before a pipe', () => {
        const keyGenerator = createTestKeyGenerator()
        const cellBlock = (text: string) => ({
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: keyGenerator(), text, marks: []}],
        })
        const table = {
          _type: 'table',
          _key: keyGenerator(),
          headerRows: 0,
          rows: [
            {
              _key: keyGenerator(),
              _type: 'row',
              cells: [
                {
                  _key: keyGenerator(),
                  _type: 'cell',
                  value: [cellBlock('*bar*')],
                },
              ],
            },
            {
              _key: keyGenerator(),
              _type: 'row',
              cells: [
                {
                  _key: keyGenerator(),
                  _type: 'cell',
                  value: [cellBlock('a\\|b')],
                },
              ],
            },
          ],
        }

        expect(portableTextToMarkdown([table])).toBe(
          ['|  |', '| --- |', '| \\*bar\\* |', '| a\\\\\\|b |'].join('\n'),
        )
      })

      test('callout', () => {
        const keyGenerator = createTestKeyGenerator()
        const portableText = [
          {
            _type: 'callout',
            _key: keyGenerator(),
            tone: 'note',
            content: [
              {
                _type: 'block',
                _key: keyGenerator(),
                style: 'normal',
                markDefs: [],
                children: [
                  {
                    _type: 'span',
                    _key: keyGenerator(),
                    text: '*bar*',
                    marks: [],
                  },
                ],
              },
            ],
          },
        ]

        expect(portableTextToMarkdown(portableText)).toBe(
          '> [!NOTE]\n> \\*bar\\*',
        )
      })
    })
  })

  describe('zero-config round-trip', () => {
    test('MD -> PT -> MD round-trip is stable for a document exercising code, image, horizontal rule, HTML, and a callout', () => {
      const markdown = [
        'Some text with `inline code`.',
        '',
        '```js',
        "console.log('hi')",
        '```',
        '',
        '![alt text](https://example.com/image.png)',
        '',
        '---',
        '',
        '<div class="note">Raw HTML</div>',
        '',
        '> [!NOTE]',
        '> A callout',
      ].join('\n')

      const portableText = markdownToPortableText(markdown, {
        keyGenerator: createTestKeyGenerator(),
      })

      expect(portableTextToMarkdown(portableText)).toBe(markdown)
    })
  })
  describe('schema-gated default renderers', () => {
    const emptySchema = compileSchema(defineSchema({}))
    const schemaWithTable = compileSchema(
      defineSchema({
        blockObjects: [defaultTableObjectDefinition],
      }),
    )
    const schemaImageInlineOnly = compileSchema(
      defineSchema({
        inlineObjects: [defaultImageObjectDefinition],
      }),
    )
    const schemaImageBlockOnly = compileSchema(
      defineSchema({
        blockObjects: [defaultImageObjectDefinition],
      }),
    )
    const schemaWithAll = compileSchema(
      defineSchema({
        blockObjects: [
          defaultCalloutObjectDefinition,
          defaultCodeObjectDefinition,
          defaultHorizontalRuleObjectDefinition,
          defaultHtmlObjectDefinition,
          defaultImageObjectDefinition,
          defaultTableObjectDefinition,
        ],
      }),
    )

    const codeValue = {
      _type: 'code',
      _key: 'code1',
      code: "const foo = 'bar'",
      language: 'js',
    }
    const horizontalRuleValue = {_type: 'horizontal-rule', _key: 'hr1'}
    const htmlValue = {
      _type: 'html',
      _key: 'html1',
      html: '<div class="note">hello</div>',
    }
    const calloutValue = {
      _type: 'callout',
      _key: 'callout1',
      tone: 'note',
      content: [
        {
          _type: 'block',
          _key: 'cb1',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'cs1', text: 'Content', marks: []}],
        },
      ],
    }

    const imageValue = {
      _type: 'image',
      _key: 'img1',
      src: 'https://example.com/image.png',
      alt: 'alt text',
    }

    const tableValue = {
      _type: 'table',
      _key: 'table1',
      headerRows: 1,
      rows: [
        {
          _type: 'row',
          _key: 'row1',
          cells: [
            {
              _type: 'cell',
              _key: 'cell1',
              value: [
                {
                  _type: 'block',
                  _key: 'block1',
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'span1', text: 'Header 1', marks: []},
                  ],
                },
              ],
            },
            {
              _type: 'cell',
              _key: 'cell2',
              value: [
                {
                  _type: 'block',
                  _key: 'block2',
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'span2', text: 'Header 2', marks: []},
                  ],
                },
              ],
            },
          ],
        },
        {
          _type: 'row',
          _key: 'row2',
          cells: [
            {
              _type: 'cell',
              _key: 'cell3',
              value: [
                {
                  _type: 'block',
                  _key: 'block3',
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'span3', text: 'Cell 1', marks: []},
                  ],
                },
              ],
            },
            {
              _type: 'cell',
              _key: 'cell4',
              value: [
                {
                  _type: 'block',
                  _key: 'block4',
                  style: 'normal',
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'span4', text: 'Cell 2', marks: []},
                  ],
                },
              ],
            },
          ],
        },
      ],
    }

    const tableMarkdown = [
      '| Header 1 | Header 2 |',
      '| --- | --- |',
      '| Cell 1 | Cell 2 |',
    ].join('\n')

    describe('a type not declared in the schema falls back to the fence', () => {
      test('code', () => {
        expect(
          portableTextToMarkdown([codeValue], {schema: emptySchema}),
        ).toEqual(
          ['```json:object', JSON.stringify(codeValue, null, 2), '```'].join(
            '\n',
          ),
        )
      })

      test('horizontal-rule', () => {
        expect(
          portableTextToMarkdown([horizontalRuleValue], {schema: emptySchema}),
        ).toEqual(
          [
            '```json:object',
            JSON.stringify(horizontalRuleValue, null, 2),
            '```',
          ].join('\n'),
        )
      })

      test('html', () => {
        expect(
          portableTextToMarkdown([htmlValue], {schema: emptySchema}),
        ).toEqual(
          ['```json:object', JSON.stringify(htmlValue, null, 2), '```'].join(
            '\n',
          ),
        )
      })

      test('image', () => {
        expect(
          portableTextToMarkdown([imageValue], {schema: emptySchema}),
        ).toEqual(
          ['```json:object', JSON.stringify(imageValue, null, 2), '```'].join(
            '\n',
          ),
        )
      })

      test('callout', () => {
        expect(
          portableTextToMarkdown([calloutValue], {schema: emptySchema}),
        ).toEqual(
          ['```json:object', JSON.stringify(calloutValue, null, 2), '```'].join(
            '\n',
          ),
        )
      })

      test('table', () => {
        expect(
          portableTextToMarkdown([tableValue], {schema: emptySchema}),
        ).toEqual(
          ['```json:object', JSON.stringify(tableValue, null, 2), '```'].join(
            '\n',
          ),
        )
      })
    })

    describe('a type declared in the schema renders through its default renderer', () => {
      test('code', () => {
        expect(
          portableTextToMarkdown([codeValue], {schema: schemaWithAll}),
        ).toEqual(['```js', "const foo = 'bar'", '```'].join('\n'))
      })

      test('horizontal-rule', () => {
        expect(
          portableTextToMarkdown([horizontalRuleValue], {
            schema: schemaWithAll,
          }),
        ).toEqual('---')
      })

      test('html', () => {
        expect(
          portableTextToMarkdown([htmlValue], {schema: schemaWithAll}),
        ).toEqual('<div class="note">hello</div>')
      })

      test('image', () => {
        expect(
          portableTextToMarkdown([imageValue], {schema: schemaWithAll}),
        ).toEqual('![alt text](https://example.com/image.png)')
      })

      test('callout', () => {
        expect(
          portableTextToMarkdown([calloutValue], {schema: schemaWithAll}),
        ).toEqual('> [!NOTE]\n> Content')
      })

      test('table', () => {
        expect(
          portableTextToMarkdown([tableValue], {schema: schemaWithTable}),
        ).toEqual(tableMarkdown)
      })
    })

    test('a gated type inside a table cell uses the inline carrier and survives', () => {
      const keyGenerator = createTestKeyGenerator()
      const cellImageTable = [
        {
          _type: 'table',
          _key: 't1',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: 'r1',
              cells: [
                {
                  _type: 'cell',
                  _key: 'c1',
                  value: [
                    {
                      _type: 'image',
                      _key: 'i1',
                      src: 'https://example.com/a.png',
                      alt: 'pic',
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(cellImageTable, {
        schema: schemaWithTable,
      })
      expect(markdown).toEqual(
        [
          '| json:object`{"_type":"image","_key":"i1","src":"https://example.com/a.png","alt":"pic"}` |',
          '| --- |',
        ].join('\n'),
      )
      expect(
        markdownToPortableText(markdown, {
          schema: schemaWithTable,
          keyGenerator,
        }),
      ).toEqual([
        {
          _type: 'table',
          _key: 'k3',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: 'k2',
              cells: [
                {
                  _type: 'cell',
                  _key: 'k1',
                  value: [
                    {
                      _type: 'image',
                      _key: 'i1',
                      src: 'https://example.com/a.png',
                      alt: 'pic',
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('a declaration without fields keeps the default renderer', () => {
      const schemaTableNameOnly = compileSchema(
        defineSchema({blockObjects: [{name: 'table'}]}),
      )
      expect(
        portableTextToMarkdown([tableValue], {schema: schemaTableNameOnly}),
      ).toEqual(tableMarkdown)
    })

    test('an inline `image` declared only in `blockObjects` falls back to the tagged code span', () => {
      const inlineImageValue = {
        _type: 'image',
        _key: 'img2',
        src: 'https://example.com/icon.png',
        alt: 'icon',
      }
      expect(
        portableTextToMarkdown(
          [
            {
              _type: 'block',
              _key: 'b1',
              style: 'normal',
              markDefs: [],
              children: [
                {_type: 'span', _key: 's1', text: 'before ', marks: []},
                inlineImageValue,
                {_type: 'span', _key: 's2', text: ' after', marks: []},
              ],
            },
          ],
          {schema: schemaImageBlockOnly},
        ),
      ).toEqual(
        `before json:object\`${JSON.stringify(inlineImageValue)}\` after`,
      )
    })

    test('a block-position `image` declared only in `inlineObjects` falls back to the fence', () => {
      expect(
        portableTextToMarkdown([imageValue], {
          schema: schemaImageInlineOnly,
        }),
      ).toEqual(
        ['```json:object', JSON.stringify(imageValue, null, 2), '```'].join(
          '\n',
        ),
      )
    })

    test('an explicit `types` renderer overrides the gate', () => {
      expect(
        portableTextToMarkdown([tableValue], {
          schema: emptySchema,
          types: {table: DefaultTableRenderer},
        }),
      ).toEqual(tableMarkdown)
    })

    test('a custom `unknownType` renderer receives the gated node', () => {
      expect(
        portableTextToMarkdown([tableValue], {
          schema: emptySchema,
          unknownType: ({value}) => `custom:${value._type}`,
        }),
      ).toEqual('custom:table')
    })

    test('without a `schema`, the default renderer still applies', () => {
      expect(portableTextToMarkdown([tableValue])).toEqual(tableMarkdown)
    })

    test('the fence round-trips back to the original value under the same schema', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([tableValue], {
        schema: emptySchema,
      })
      expect(
        markdownToPortableText(markdown, {schema: emptySchema, keyGenerator}),
      ).toEqual([tableValue])
    })
  })

  describe('unknown block object (`json:object` fence)', () => {
    test('serializes as a `json:object` fence with the value as pretty JSON', () => {
      const value = {
        _type: 'product',
        _key: 'product-key',
        sku: 'abc-123',
      }
      expect(portableTextToMarkdown([value])).toBe(
        ['```json:object', JSON.stringify(value, null, 2), '```'].join('\n'),
      )
    })

    test('round-trips back to the same object, `_key` included', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = {
        _type: 'product',
        _key: 'product-key',
        sku: 'abc-123',
        nested: {_type: 'variant', _key: 'variant-key', size: 'L'},
      }
      expect(
        markdownToPortableText(portableTextToMarkdown([value]), {
          keyGenerator,
        }),
      ).toEqual([value])
    })

    test('the serialized fence is a markdown fixpoint', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown = portableTextToMarkdown([
        {_type: 'product', _key: 'product-key', sku: 'abc-123'},
      ])
      expect(
        portableTextToMarkdown(
          markdownToPortableText(markdown, {keyGenerator}),
        ),
      ).toBe(markdown)
    })

    test('an inline unknown object serializes as a tagged code span in the line', () => {
      const value = [
        {
          _type: 'block',
          _key: 'b1',
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: 's1', text: 'before ', marks: []},
            {_type: 'stockTicker', _key: 't1', symbol: 'AAPL'},
            {_type: 'span', _key: 's2', text: ' after', marks: []},
          ],
        },
      ]
      expect(portableTextToMarkdown(value)).toBe(
        'before json:object`{"_type":"stockTicker","_key":"t1","symbol":"AAPL"}` after',
      )
    })

    test('an inline payload containing backticks widens the code span', () => {
      const value = [
        {
          _type: 'block',
          _key: 'b1',
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: 's1', text: 'x ', marks: []},
            {_type: 'snippet', _key: 't1', code: 'a `b` c'},
          ],
        },
      ]
      expect(portableTextToMarkdown(value)).toBe(
        'x json:object``{"_type":"snippet","_key":"t1","code":"a `b` c"}``',
      )
    })

    test('an inline unknown object round-trips in place, `_key` included', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = [
        {
          _type: 'block',
          _key: 'b1',
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: 's1', text: 'AAPL is at ', marks: []},
            {_type: 'stockTicker', _key: 't1', symbol: 'AAPL'},
            {_type: 'span', _key: 's2', text: ' right now.', marks: []},
          ],
        },
      ]
      expect(
        markdownToPortableText(portableTextToMarkdown(value), {keyGenerator}),
      ).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: 'k1', text: 'AAPL is at ', marks: []},
            {_type: 'stockTicker', _key: 't1', symbol: 'AAPL'},
            {_type: 'span', _key: 'k2', text: ' right now.', marks: []},
          ],
        },
      ])
    })

    test('a code block whose `language` is `json:object` drops the language instead of becoming an object', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = [
        {
          _type: 'code',
          _key: 'c1',
          language: 'json:object',
          code: '{"_type": "x", "a": 1}',
        },
      ]
      expect(portableTextToMarkdown(value)).toBe(
        ['```', '{"_type": "x", "a": 1}', '```'].join('\n'),
      )
      expect(
        markdownToPortableText(portableTextToMarkdown(value), {keyGenerator}),
      ).toEqual([
        {
          _type: 'code',
          _key: 'k0',
          code: '{"_type": "x", "a": 1}',
        },
      ])
    })

    test('an unknown block object inside a table cell uses the inline carrier and survives', () => {
      const keyGenerator = createTestKeyGenerator()
      const cellProductTable = [
        {
          _type: 'table',
          _key: 't1',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: 'r1',
              cells: [
                {
                  _type: 'cell',
                  _key: 'c1',
                  value: [{_type: 'product', _key: 'p1', sku: 'abc'}],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(cellProductTable)
      expect(markdown).toEqual(
        [
          '| json:object`{"_type":"product","_key":"p1","sku":"abc"}` |',
          '| --- |',
        ].join('\n'),
      )
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'table',
          _key: 'k3',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: 'k2',
              cells: [
                {
                  _type: 'cell',
                  _key: 'k1',
                  value: [{_type: 'product', _key: 'p1', sku: 'abc'}],
                },
              ],
            },
          ],
        },
      ])
    })

    test('a declared inline-only object inside a table cell stays inline through the cell round trip', () => {
      const keyGenerator = createTestKeyGenerator()
      const schema = compileSchema(
        defineSchema({
          blockObjects: [defaultTableObjectDefinition],
          inlineObjects: [
            {name: 'stockTicker', fields: [{name: 'symbol', type: 'string'}]},
          ],
        }),
      )
      const cellStockTickerTable = [
        {
          _type: 'table',
          _key: 't1',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: 'r1',
              cells: [
                {
                  _type: 'cell',
                  _key: 'c1',
                  value: [
                    {
                      _type: 'block',
                      _key: 'b1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'stockTicker', _key: 'st1', symbol: 'AAPL'},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const markdown = portableTextToMarkdown(cellStockTickerTable, {schema})
      expect(markdown).toEqual(
        [
          '| json:object`{"_type":"stockTicker","_key":"st1","symbol":"AAPL"}` |',
          '| --- |',
        ].join('\n'),
      )
      expect(markdownToPortableText(markdown, {schema, keyGenerator})).toEqual([
        {
          _type: 'table',
          _key: 'k3',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: 'k2',
              cells: [
                {
                  _type: 'cell',
                  _key: 'k1',
                  value: [
                    {
                      _type: 'block',
                      style: 'normal',
                      children: [
                        {_type: 'stockTicker', _key: 'st1', symbol: 'AAPL'},
                      ],
                      _key: 'k0',
                      markDefs: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('an inline object inside a table cell round-trips, pipes in the payload included', () => {
      const keyGenerator = createTestKeyGenerator()
      const value = [
        {
          _type: 'table',
          _key: 'tbl1',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: 'r1',
              cells: [
                {
                  _type: 'cell',
                  _key: 'c1',
                  value: [
                    {
                      _type: 'block',
                      _key: 'b1',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 's1', text: 'sym ', marks: []},
                        {_type: 'stockTicker', _key: 't1', symbol: 'A|B'},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]
      const roundTripped = markdownToPortableText(
        portableTextToMarkdown(value),
        {keyGenerator},
      )
      expect(roundTripped).toEqual([
        {
          _type: 'table',
          _key: 'k4',
          headerRows: 1,
          rows: [
            {
              _type: 'row',
              _key: 'k3',
              cells: [
                {
                  _type: 'cell',
                  _key: 'k2',
                  value: [
                    {
                      _type: 'block',
                      _key: 'k0',
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', _key: 'k1', text: 'sym ', marks: []},
                        {_type: 'stockTicker', _key: 't1', symbol: 'A|B'},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ])
    })

    test('the serialized inline form is a markdown fixpoint', () => {
      const keyGenerator = createTestKeyGenerator()
      const markdown =
        'AAPL is at json:object`{"_type":"stockTicker","_key":"t1","symbol":"AAPL"}` right now.'
      expect(
        portableTextToMarkdown(
          markdownToPortableText(markdown, {keyGenerator}),
        ),
      ).toBe(markdown)
    })
  })

  describe('degradation report', () => {
    type SerializeDegradationReport = {
      degradations: Array<SerializeDegradation>
      message: string
    }

    test('unknown annotation: `customLink` markDef with no mark renderer', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const blockKey = keyGenerator()
      const markDefKey = keyGenerator()
      const spanKey = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [
            {
              _type: 'customLink',
              _key: markDefKey,
              href: 'https://example.com',
            },
          ],
          children: [
            {_type: 'span', _key: spanKey, text: 'foo', marks: [markDefKey]},
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('foo')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'annotation-dropped',
            message:
              'Removed the `customLink` annotation, kept its text: no `customLink` mark renderer',
            path: [{_key: blockKey}, 'children', {_key: spanKey}],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `customLink` annotation, kept its text: no `customLink` mark renderer ("foo")',
        ].join('\n'),
      })
    })

    test('unknown decorator: undeclared `highlight` mark', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const blockKey = keyGenerator()
      const spanKey = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: spanKey, text: 'foo', marks: ['highlight']},
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('foo')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: blockKey}, 'children', {_key: spanKey}],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `highlight` decorator, kept the text: no `highlight` mark renderer ("foo")',
        ].join('\n'),
      })
    })

    test('dangling mark: a span marked `l1` with no matching `markDefs` entry reports a decorator, not an annotation', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const blockKey = keyGenerator()
      const spanKey = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: spanKey, text: 'foo', marks: ['l1']},
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('foo')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `l1` decorator, kept the text: no `l1` mark renderer',
            path: [{_key: blockKey}, 'children', {_key: spanKey}],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `l1` decorator, kept the text: no `l1` mark renderer ("foo")',
        ].join('\n'),
      })
    })

    test('unknown block style: undeclared `fancy` style falls back to the default unknown-style renderer', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const blockKey = keyGenerator()
      const spanKey = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: blockKey,
          style: 'fancy',
          markDefs: [],
          children: [{_type: 'span', _key: spanKey, text: 'foo', marks: []}],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('foo')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'style-fallback',
            message:
              'Dropped the `fancy` style, kept the text: no `fancy` block renderer',
            path: [{_key: blockKey}],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Dropped the `fancy` style, kept the text: no `fancy` block renderer ("foo")',
        ].join('\n'),
      })
    })

    test('list item fallback: reachable only behind a consumer-supplied partial `listItem` map, since the default `listItem` handles every kind itself and never falls through to `unknownListItem`', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const blockKey = keyGenerator()
      const spanKey = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          listItem: 'number',
          level: 1,
          markDefs: [],
          children: [{_type: 'span', _key: spanKey, text: 'foo', marks: []}],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        listItem: {bullet: () => 'unused'},
        onDegradation,
      })

      expect(markdown).toBe('- foo\n')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'list-item-fallback',
            message:
              'Rendered the `number` list item as a plain bullet, kept the text: no `number` list-item renderer',
            path: [{_key: blockKey}],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Rendered the `number` list item as a plain bullet, kept the text: no `number` list-item renderer ("foo")',
        ].join('\n'),
      })
    })

    test('nested anchoring: an unknown annotation inside a table cell reports the full path down to the span', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const markDefKey = keyGenerator()
      const cellBlockKey = keyGenerator()
      const spanKey = keyGenerator()
      const tableKey = keyGenerator()
      const rowKey = keyGenerator()
      const cellKey = keyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: tableKey,
          rows: [
            {
              _type: 'row',
              _key: rowKey,
              cells: [
                {
                  _type: 'cell',
                  _key: cellKey,
                  value: [
                    {
                      _type: 'block',
                      _key: cellBlockKey,
                      style: 'normal',
                      markDefs: [
                        {
                          _type: 'customLink',
                          _key: markDefKey,
                          href: 'https://example.com',
                        },
                      ],
                      children: [
                        {
                          _type: 'span',
                          _key: spanKey,
                          text: 'foo',
                          marks: [markDefKey],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('|  |\n| --- |\n| foo |')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'annotation-dropped',
            message:
              'Removed the `customLink` annotation, kept its text: no `customLink` mark renderer',
            path: [
              {_key: tableKey},
              'rows',
              {_key: rowKey},
              'cells',
              {_key: cellKey},
              'value',
              {_key: cellBlockKey},
              'children',
              {_key: spanKey},
            ],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `customLink` annotation, kept its text: no `customLink` mark renderer ("foo")',
        ].join('\n'),
      })
    })

    test('an unknown style on a list item inside a table cell is carried without degradation', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const tableKey = keyGenerator()
      const rowKey = keyGenerator()
      const cellKey = keyGenerator()
      const itemKey = keyGenerator()
      const spanKey = keyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: tableKey,
          rows: [
            {
              _type: 'row',
              _key: rowKey,
              cells: [
                {
                  _type: 'cell',
                  _key: cellKey,
                  value: [
                    {
                      _type: 'block',
                      _key: itemKey,
                      listItem: 'bullet',
                      level: 1,
                      style: 'fancy',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: spanKey,
                          text: 'foo',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      portableTextToMarkdown(portableText, {onDegradation})

      expect(onDegradation).not.toHaveBeenCalled()
    })

    test('an unknown style on a structural list item reports its full path', () => {
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const value = [
        {
          _type: 'list',
          _key: 'list',
          kind: 'bullet',
          items: [
            {
              _type: 'list-item',
              _key: 'item',
              content: [
                {
                  _type: 'block',
                  _key: 'paragraph',
                  style: 'fancy',
                  listItem: 'bullet',
                  level: 1,
                  markDefs: [],
                  children: [
                    {_type: 'span', _key: 'span', text: 'foo', marks: []},
                  ],
                },
              ],
            },
          ],
        },
      ]
      portableTextToMarkdown(value, {
        onDegradation,
        types: {list: DefaultListRenderer},
      })
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'style-fallback',
            message:
              'Dropped the `fancy` style, kept the text: no `fancy` block renderer',
            path: [
              {_key: 'list'},
              'items',
              {_key: 'item'},
              'content',
              {_key: 'paragraph'},
            ],
            snippet: 'foo',
          },
        ],
        message:
          'Portable Text could not be serialized to Markdown without loss:\n- block 0: Dropped the `fancy` style, kept the text: no `fancy` block renderer ("foo")',
      })
    })

    test("a row sharing the degraded span's `_key` (spec-legal: `_key` uniqueness only holds among siblings) never hijacks the path", () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const tableKey = keyGenerator()
      const collidingKey = keyGenerator()
      const cellKey = keyGenerator()
      const cellBlockKey = keyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: tableKey,
          rows: [
            {
              _type: 'row',
              _key: collidingKey,
              cells: [
                {
                  _type: 'cell',
                  _key: cellKey,
                  value: [
                    {
                      _type: 'block',
                      _key: cellBlockKey,
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: collidingKey,
                          text: 'foo',
                          marks: ['highlight'],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('|  |\n| --- |\n| foo |')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [
              {_key: tableKey},
              'rows',
              {_key: collidingKey},
              'cells',
              {_key: cellKey},
              'value',
              {_key: cellBlockKey},
              'children',
              {_key: collidingKey},
            ],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `highlight` decorator, kept the text: no `highlight` mark renderer ("foo")',
        ].join('\n'),
      })
    })

    test("a sibling table cell holding a span with the degraded span's `_key` never hijacks the path", () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const tableKey = keyGenerator()
      const rowKey = keyGenerator()
      const firstCellKey = keyGenerator()
      const firstBlockKey = keyGenerator()
      const secondCellKey = keyGenerator()
      const secondBlockKey = keyGenerator()
      const sharedSpanKey = keyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: tableKey,
          rows: [
            {
              _type: 'row',
              _key: rowKey,
              cells: [
                {
                  _type: 'cell',
                  _key: firstCellKey,
                  value: [
                    {
                      _type: 'block',
                      _key: firstBlockKey,
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: sharedSpanKey,
                          text: 'foo',
                          marks: [],
                        },
                      ],
                    },
                  ],
                },
                {
                  _type: 'cell',
                  _key: secondCellKey,
                  value: [
                    {
                      _type: 'block',
                      _key: secondBlockKey,
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {
                          _type: 'span',
                          _key: sharedSpanKey,
                          text: 'bar',
                          marks: ['highlight'],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('|  |  |\n| --- | --- |\n| foo | bar |')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [
              {_key: tableKey},
              'rows',
              {_key: rowKey},
              'cells',
              {_key: secondCellKey},
              'value',
              {_key: secondBlockKey},
              'children',
              {_key: sharedSpanKey},
            ],
            snippet: 'bar',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `highlight` decorator, kept the text: no `highlight` mark renderer ("bar")',
        ].join('\n'),
      })
    })

    test('grouping: the same unknown annotation across three spans in two blocks collapses into one grouped message', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const block0Key = keyGenerator()
      const markDef1Key = keyGenerator()
      const span1Key = keyGenerator()
      const spacerSpanKey = keyGenerator()
      const markDef2Key = keyGenerator()
      const span2Key = keyGenerator()
      const block1Key = keyGenerator()
      const markDef3Key = keyGenerator()
      const span3Key = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: block0Key,
          style: 'normal',
          markDefs: [
            {
              _type: 'customLink',
              _key: markDef1Key,
              href: 'https://example.com/a',
            },
            {
              _type: 'customLink',
              _key: markDef2Key,
              href: 'https://example.com/b',
            },
          ],
          children: [
            {_type: 'span', _key: span1Key, text: 'foo', marks: [markDef1Key]},
            {_type: 'span', _key: spacerSpanKey, text: ' ', marks: []},
            {_type: 'span', _key: span2Key, text: 'bar', marks: [markDef2Key]},
          ],
        },
        {
          _type: 'block',
          _key: block1Key,
          style: 'normal',
          markDefs: [
            {
              _type: 'customLink',
              _key: markDef3Key,
              href: 'https://example.com/c',
            },
          ],
          children: [
            {_type: 'span', _key: span3Key, text: 'baz', marks: [markDef3Key]},
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('foo bar\n\nbaz')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'annotation-dropped',
            message:
              'Removed the `customLink` annotation, kept its text: no `customLink` mark renderer',
            path: [{_key: block0Key}, 'children', {_key: span1Key}],
            snippet: 'foo',
          },
          {
            type: 'annotation-dropped',
            message:
              'Removed the `customLink` annotation, kept its text: no `customLink` mark renderer',
            path: [{_key: block0Key}, 'children', {_key: span2Key}],
            snippet: 'bar',
          },
          {
            type: 'annotation-dropped',
            message:
              'Removed the `customLink` annotation, kept its text: no `customLink` mark renderer',
            path: [{_key: block1Key}, 'children', {_key: span3Key}],
            snippet: 'baz',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- Removed the `customLink` annotation, kept its text: no `customLink` mark renderer (3\u00d7: "foo", "bar", "baz")',
        ].join('\n'),
      })
    })

    test('no callback for clean input: nothing degrades, so the guard never fires', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
          ],
        },
      ]

      expect(
        portableTextToMarkdown(portableText, {
          onDegradation,
        }),
      ).toBe('foo')
      expect(onDegradation).not.toHaveBeenCalled()
    })

    test('a consumer-supplied `unknownMark` renderer suppresses annotation and decorator reports', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const markDefKey = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          markDefs: [
            {
              _type: 'customLink',
              _key: markDefKey,
              href: 'https://example.com',
            },
          ],
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo',
              marks: [markDefKey],
            },
            {
              _type: 'span',
              _key: keyGenerator(),
              text: ' bar',
              marks: ['highlight'],
            },
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        unknownMark: ({children}) => children,
        onDegradation,
      })

      expect(markdown).toBe('foo bar')
      expect(onDegradation).not.toHaveBeenCalled()
    })

    test('a consumer-supplied `unknownBlockStyle` renderer suppresses style-fallback reports', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'fancy',
          markDefs: [],
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        unknownBlockStyle: ({children}) => children ?? '',
        onDegradation,
      })

      expect(markdown).toBe('foo')
      expect(onDegradation).not.toHaveBeenCalled()
    })

    test('a consumer-supplied `unknownListItem` renderer suppresses list-item-fallback reports', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          listItem: 'number',
          level: 1,
          markDefs: [],
          children: [
            {_type: 'span', _key: keyGenerator(), text: 'foo', marks: []},
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        listItem: {bullet: () => 'unused'},
        unknownListItem: ({children}) => `- ${children}\n`,
        onDegradation,
      })

      expect(markdown).toBe('- foo\n')
      expect(onDegradation).not.toHaveBeenCalled()
    })

    test('cap: a group with six occurrences lists five snippets', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const blockKey = keyGenerator()
      const snippets = ['a', 'b', 'c', 'd', 'e', 'f']
      const children: PortableTextBlock['children'] = []
      snippets.forEach((snippet, index) => {
        if (index > 0) {
          children.push({
            _type: 'span',
            _key: keyGenerator(),
            text: ' ',
            marks: [],
          })
        }
        children.push({
          _type: 'span',
          _key: keyGenerator(),
          text: snippet,
          marks: ['highlight'],
        })
      })
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [],
          children,
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('a b c d e f')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: 'k0'}, 'children', {_key: 'k1'}],
            snippet: 'a',
          },
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: 'k0'}, 'children', {_key: 'k3'}],
            snippet: 'b',
          },
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: 'k0'}, 'children', {_key: 'k5'}],
            snippet: 'c',
          },
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: 'k0'}, 'children', {_key: 'k7'}],
            snippet: 'd',
          },
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: 'k0'}, 'children', {_key: 'k9'}],
            snippet: 'e',
          },
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: 'k0'}, 'children', {_key: 'k11'}],
            snippet: 'f',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- Removed the `highlight` decorator, kept the text: no `highlight` mark renderer (6\u00d7: "a", "b", "c", "d", "e", and 1 more)',
        ].join('\n'),
      })
    })

    test('snippet truncation: a span longer than 40 characters is truncated with an ellipsis', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const blockKey = keyGenerator()
      const spanKey = keyGenerator()
      const longText = 'a'.repeat(45)
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [],
          children: [
            {
              _type: 'span',
              _key: spanKey,
              text: longText,
              marks: ['highlight'],
            },
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe(longText)
      expect(onDegradation).toHaveBeenCalledTimes(1)
      const truncatedSnippet = `${'a'.repeat(40)}...`
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: blockKey}, 'children', {_key: spanKey}],
            snippet: truncatedSnippet,
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          `- block 0: Removed the \`highlight\` decorator, kept the text: no \`highlight\` mark renderer ("${truncatedSnippet}")`,
        ].join('\n'),
      })
    })

    test('a keyless top-level block reports a numeric first path segment, not a generated key', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const spanKey = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: spanKey, text: 'foo', marks: ['highlight']},
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('foo')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [0, 'children', {_key: spanKey}],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `highlight` decorator, kept the text: no `highlight` mark renderer ("foo")',
        ].join('\n'),
      })
    })

    test('a keyless nested span with an unknown decorator falls back to just the top-level segment', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const blockKey = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: blockKey,
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', text: 'foo', marks: ['highlight']}],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('foo')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: blockKey}],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `highlight` decorator, kept the text: no `highlight` mark renderer ("foo")',
        ].join('\n'),
      })
    })

    test('a keyless span in a table cell falls back to the block that held it, not the table', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const tableKey = keyGenerator()
      const rowKey = keyGenerator()
      const cellKey = keyGenerator()
      const blockKey = keyGenerator()
      const portableText = [
        {
          _type: 'table',
          _key: tableKey,
          rows: [
            {
              _type: 'row',
              _key: rowKey,
              cells: [
                {
                  _type: 'cell',
                  _key: cellKey,
                  value: [
                    {
                      _type: 'block',
                      _key: blockKey,
                      style: 'normal',
                      markDefs: [],
                      children: [
                        {_type: 'span', text: 'foo', marks: ['highlight']},
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        onDegradation,
      })

      expect(markdown).toBe('|  |\n| --- |\n| foo |')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [
              {_key: tableKey},
              'rows',
              {_key: rowKey},
              'cells',
              {_key: cellKey},
              'value',
              {_key: blockKey},
            ],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `highlight` decorator, kept the text: no `highlight` mark renderer ("foo")',
        ].join('\n'),
      })
    })

    test('a custom `types` renderer that clones a nested block under a different `_key` before rendering it falls back to just the top-level segment', () => {
      const keyGenerator = createTestKeyGenerator()
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const wrapperKey = keyGenerator()
      const originalBlockKey = keyGenerator()
      const spanKey = keyGenerator()
      const portableText: Array<ArbitraryTypedObject> = [
        {
          _type: 'wrapper',
          _key: wrapperKey,
          block: {
            _type: 'block',
            _key: originalBlockKey,
            style: 'fancy',
            markDefs: [],
            children: [{_type: 'span', _key: spanKey, text: 'foo', marks: []}],
          },
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {
        types: {
          wrapper: ({value, renderNode}) => {
            const original = (value as {block: PortableTextBlock}).block
            const cloned = {...original, _key: 'cloned-block-key'}
            return renderNode({
              node: cloned,
              index: 0,
              isInline: false,
              renderNode,
            })
          },
        },
        onDegradation,
      })

      expect(markdown).toBe('foo')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'style-fallback',
            message:
              'Dropped the `fancy` style, kept the text: no `fancy` block renderer',
            path: [{_key: wrapperKey}],
            snippet: 'foo',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Dropped the `fancy` style, kept the text: no `fancy` block renderer ("foo")',
        ].join('\n'),
      })
    })

    test('two touching code spans the marks cannot keep apart merge into one', () => {
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: 'b1',
          style: 'normal',
          markDefs: [{_type: 'link', _key: 'm1', href: 'javascript:alert(1)'}],
          children: [
            {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
            {_type: 'span', _key: 's2', text: 'b', marks: ['m1', 'code']},
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {onDegradation})

      expect(markdown).toBe('`ab`')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'code-spans-merged',
            message:
              'Wrote two touching `code` spans as one, kept the text: Markdown reads touching code spans as a single span',
            path: [{_key: 'b1'}, 'children', {_key: 's2'}],
            snippet: 'ab',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Wrote two touching `code` spans as one, kept the text: Markdown reads touching code spans as a single span ("ab")',
        ].join('\n'),
      })

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'ab', marks: ['code']}],
        },
      ])
    })

    test('an empty span carrying an unregistered decorator between two code spans reports only the decorator', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'b1',
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
            {
              _type: 'span',
              _key: 's2',
              text: '',
              marks: ['highlight', 'code'],
            },
            {_type: 'span', _key: 's3', text: 'b', marks: ['code']},
          ],
        },
      ]

      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const markdown = portableTextToMarkdown(portableText, {onDegradation})

      expect(markdown).toBe('`ab`')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: 'b1'}, 'children', {_key: 's2'}],
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
        ].join('\n'),
      })

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'ab', marks: ['code']}],
        },
      ])
    })

    test('an empty marked code span between two code spans the marks cannot keep apart reports one merge', () => {
      const portableText = [
        {
          _type: 'block',
          _key: 'b1',
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
            {_type: 'span', _key: 's2', text: '', marks: ['strong', 'code']},
            {
              _type: 'span',
              _key: 's3',
              text: 'b',
              marks: ['highlight', 'code'],
            },
          ],
        },
      ]

      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const markdown = portableTextToMarkdown(portableText, {onDegradation})

      expect(markdown).toBe('`ab`')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'code-spans-merged',
            message:
              'Wrote two touching `code` spans as one, kept the text: Markdown reads touching code spans as a single span',
            path: [{_key: 'b1'}, 'children', {_key: 's3'}],
            snippet: 'ab',
          },
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: 'b1'}, 'children', {_key: 's3'}],
            snippet: 'b',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Wrote two touching `code` spans as one, kept the text: Markdown reads touching code spans as a single span ("ab")',
          '- block 0: Removed the `highlight` decorator, kept the text: no `highlight` mark renderer ("b")',
        ].join('\n'),
      })

      const keyGenerator = createTestKeyGenerator()
      expect(markdownToPortableText(markdown, {keyGenerator})).toEqual([
        {
          _type: 'block',
          _key: 'k0',
          style: 'normal',
          markDefs: [],
          children: [{_type: 'span', _key: 'k1', text: 'ab', marks: ['code']}],
        },
      ])
    })

    test('an unrendered decorator between two code spans merges them and reports both losses', () => {
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: 'b1',
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: 's1', text: 'a', marks: ['code']},
            {
              _type: 'span',
              _key: 's2',
              text: 'b',
              marks: ['highlight', 'code'],
            },
          ],
        },
      ]

      const markdown = portableTextToMarkdown(portableText, {onDegradation})

      expect(markdown).toBe('`ab`')
      expect(onDegradation).toHaveBeenCalledTimes(1)
      expect(onDegradation.mock.calls[0]![0]).toEqual({
        degradations: [
          {
            type: 'code-spans-merged',
            message:
              'Wrote two touching `code` spans as one, kept the text: Markdown reads touching code spans as a single span',
            path: [{_key: 'b1'}, 'children', {_key: 's2'}],
            snippet: 'ab',
          },
          {
            type: 'decorator-dropped',
            message:
              'Removed the `highlight` decorator, kept the text: no `highlight` mark renderer',
            path: [{_key: 'b1'}, 'children', {_key: 's2'}],
            snippet: 'b',
          },
        ],
        message: [
          'Portable Text could not be serialized to Markdown without loss:',
          '- block 0: Wrote two touching `code` spans as one, kept the text: Markdown reads touching code spans as a single span ("ab")',
          '- block 0: Removed the `highlight` decorator, kept the text: no `highlight` mark renderer ("b")',
        ].join('\n'),
      })
    })

    test('a strong code span touching a plain code span reports nothing', () => {
      const onDegradation =
        vi.fn<(report: SerializeDegradationReport) => void>()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: 'b1',
          style: 'normal',
          markDefs: [],
          children: [
            {_type: 'span', _key: 's1', text: 'a', marks: ['strong', 'code']},
            {_type: 'span', _key: 's2', text: 'b', marks: ['code']},
          ],
        },
      ]

      expect(portableTextToMarkdown(portableText, {onDegradation})).toBe(
        '**`a`**`b`',
      )
      expect(onDegradation).not.toHaveBeenCalled()
    })

    test('output is byte-identical with and without `onDegradation`, on a lossy document', () => {
      const keyGenerator = createTestKeyGenerator()
      const markDefKey = keyGenerator()
      const portableText: Array<PortableTextBlock> = [
        {
          _type: 'block',
          _key: keyGenerator(),
          style: 'normal',
          markDefs: [
            {
              _type: 'customLink',
              _key: markDefKey,
              href: 'https://example.com',
            },
          ],
          children: [
            {
              _type: 'span',
              _key: keyGenerator(),
              text: 'foo',
              marks: [markDefKey],
            },
          ],
        },
      ]

      const withoutCallback = portableTextToMarkdown(portableText)
      const withCallback = portableTextToMarkdown(portableText, {
        onDegradation: vi.fn(),
      })

      expect(withCallback).toBe(withoutCallback)
    })
  })
})
