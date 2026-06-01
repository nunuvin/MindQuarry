import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'

import { TipTapEditor } from '@/components/TipTapEditor'

type MockEditorConfig = {
  onUpdate?: ({ editor }: { editor: MockEditor }) => void
}

type MockEditor = {
  chain: () => ReturnType<typeof createCommandChain>
  can: () => { chain: () => ReturnType<typeof createCommandChain> }
  commands: {
    setContent: (value: string) => void
  }
  getAttributes: () => { href?: string }
  getHTML: () => string
  isActive: () => boolean
}

let mockEditorConfig: MockEditorConfig | null = null
let mockHtml = ''

const createCommandChain = () => {
  const chain = {
    focus: jest.fn(() => chain),
    toggleBold: jest.fn(() => chain),
    toggleItalic: jest.fn(() => chain),
    toggleHeading: jest.fn(() => chain),
    toggleBulletList: jest.fn(() => chain),
    toggleOrderedList: jest.fn(() => chain),
    toggleBlockquote: jest.fn(() => chain),
    toggleCodeBlock: jest.fn(() => chain),
    extendMarkRange: jest.fn(() => chain),
    setLink: jest.fn(() => chain),
    unsetLink: jest.fn(() => chain),
    undo: jest.fn(() => chain),
    redo: jest.fn(() => chain),
    insertContentAt: jest.fn(() => chain),
    insertContent: jest.fn((emoji: string) => {
      mockHtml = `${mockHtml}${emoji}`
      mockEditorConfig?.onUpdate?.({ editor: mockEditor })
      return chain
    }),
    run: jest.fn(() => true),
  }

  return chain
}

const mockEditor: MockEditor = {
  chain: () => createCommandChain(),
  can: () => ({ chain: () => createCommandChain() }),
  commands: {
    setContent: (value: string) => {
      mockHtml = value
    },
  },
  getAttributes: () => ({}),
  getHTML: () => mockHtml,
  isActive: () => false,
}

jest.mock('@tiptap/react', () => ({
  EditorContent: ({ 'aria-label': ariaLabel }: { 'aria-label'?: string }) => <div aria-label={ariaLabel} data-testid="editor-content" />,
  useEditor: (config: MockEditorConfig) => {
    mockEditorConfig = config
    return mockEditor
  },
}))

jest.mock('@tiptap/starter-kit', () => ({
  __esModule: true,
  default: {
    configure: () => ({ name: 'starter-kit' }),
  },
}))

jest.mock('@tiptap/extension-link', () => ({
  __esModule: true,
  default: {
    configure: () => ({ name: 'link' }),
  },
}))

jest.mock('@tiptap/extension-placeholder', () => ({
  __esModule: true,
  default: {
    configure: () => ({ name: 'placeholder' }),
  },
}))

describe('TipTapEditor', () => {
  beforeEach(() => {
    mockHtml = ''
    mockEditorConfig = null
  })

  it('opens the emoji picker and inserts the selected emoji into the form value', async () => {
    const ControlledEditor = () => {
      const [value, setValue] = useState('')

      return <TipTapEditor name="body" value={value} onChange={setValue} placeholder="Write a message..." />
    }

    const { container } = render(<ControlledEditor />)

    fireEvent.click(screen.getByRole('button', { name: 'Insert Emoji' }))
    expect(screen.getByText('Scroll sideways for more')).toBeInTheDocument()
    expect(screen.getByTestId('emoji-toolbar-scroll')).toBeInTheDocument()
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Insert 😀' }))

    await waitFor(() => {
      expect(container.querySelector('input[name="body"]')).toHaveValue('😀')
    })

    expect(screen.getByRole('button', { name: 'Insert Emoji' })).toHaveAttribute('aria-expanded', 'true')
  })
})