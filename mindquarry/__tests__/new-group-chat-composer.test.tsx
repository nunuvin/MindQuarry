import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'

import NewGroupChatComposer from '@/app/messages/new/NewGroupChatComposer'

const push = jest.fn()
const refresh = jest.fn()

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push,
    refresh,
  }),
}))

jest.mock('@/components/username-token-input', () => {
  const React = require('react')

  return {
    UsernameTokenInput: React.forwardRef(({ name }: { name: string }, ref: React.ForwardedRef<{ commitPendingInput: () => Promise<boolean>; clearTokens: () => void }>) => {
      React.useImperativeHandle(ref, () => ({
        commitPendingInput: async () => true,
        clearTokens: () => undefined,
      }))

      return <input aria-label="Participants" name={name} defaultValue="alice" />
    }),
  }
})

describe('NewGroupChatComposer', () => {
  beforeEach(() => {
    push.mockReset()
    refresh.mockReset()
  })

  it('submits emoji group names without stripping them', async () => {
    const createGroupAction = jest.fn().mockResolvedValue({ ok: true, conversationId: 'conv-emoji' })

    render(
      <NewGroupChatComposer
        createGroupAction={createGroupAction}
        validateParticipantUsernameAction={jest.fn().mockResolvedValue({ ok: true, user: { id: 'user-2', username: 'alice', displayUsername: 'alice', name: 'Alice' } })}
      />,
    )

    fireEvent.change(screen.getByLabelText('Group Name'), { target: { value: 'Launch 😀 Squad' } })
    fireEvent.click(screen.getByRole('button', { name: 'Init Group' }))

    await waitFor(() => expect(createGroupAction).toHaveBeenCalledTimes(1))

    const submittedData = createGroupAction.mock.calls[0][0] as FormData
    expect(submittedData.get('name')).toBe('Launch 😀 Squad')
    expect(submittedData.get('participants')).toBe('alice')
    expect(push).toHaveBeenCalledWith('/messages/conv-emoji')
    expect(refresh).toHaveBeenCalled()
  })
})