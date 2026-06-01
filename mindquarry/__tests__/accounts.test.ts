const executeTakeFirst = jest.fn()
const insertExecuteTakeFirst = jest.fn()
const updateExecute = jest.fn()
const deleteExecute = jest.fn()

const selectWhereChain = {
  where: jest.fn(() => selectWhereChain),
  executeTakeFirst,
}

const selectChain = {
  select: jest.fn(() => selectWhereChain),
}

const insertReturningChain = {
  executeTakeFirst: insertExecuteTakeFirst,
}

const insertOnConflictChain = {
  returning: jest.fn(() => insertReturningChain),
}

const insertValuesChain = {
  onConflict: jest.fn(() => insertOnConflictChain),
}

const updateWhereChain = {
  where: jest.fn(() => updateWhereChain),
  execute: updateExecute,
}

const updateSetChain = {
  set: jest.fn(() => updateWhereChain),
}

const deleteWhereChain = {
  where: jest.fn(() => deleteWhereChain),
  execute: deleteExecute,
}

const trx = {
  updateTable: jest.fn(() => updateSetChain),
  deleteFrom: jest.fn(() => deleteWhereChain),
}

const transactionExecute = jest.fn(async (callback: (transaction: typeof trx) => Promise<void>) => callback(trx))
const transaction = jest.fn(() => ({ execute: transactionExecute }))
const insertInto = jest.fn(() => ({ values: jest.fn(() => insertValuesChain) }))
const selectFrom = jest.fn(() => selectChain)

jest.mock('@/lib/db', () => ({
  db: {
    insertInto: (...args: unknown[]) => insertInto(...args),
    selectFrom: (...args: unknown[]) => selectFrom(...args),
    transaction: (...args: unknown[]) => transaction(...args),
  },
}))

import { DELETED_USER_ID, deleteUserAccount, ensureDeletedUserRecord } from '@/lib/accounts'

describe('accounts lifecycle helpers', () => {
  beforeEach(() => {
    executeTakeFirst.mockReset()
    insertExecuteTakeFirst.mockReset()
    updateExecute.mockReset()
    deleteExecute.mockReset()

    selectFrom.mockClear()
    insertInto.mockClear()
    transaction.mockClear()
    transactionExecute.mockClear()
    trx.updateTable.mockClear()
    trx.deleteFrom.mockClear()
    selectChain.select.mockClear()
    selectWhereChain.where.mockClear()
    insertOnConflictChain.returning.mockClear()
    updateSetChain.set.mockClear()
    updateWhereChain.where.mockClear()
    deleteWhereChain.where.mockClear()

    updateExecute.mockResolvedValue(undefined)
    deleteExecute.mockResolvedValue(undefined)
    insertExecuteTakeFirst.mockResolvedValue({ id: DELETED_USER_ID })
  })

  it('returns the existing deleted-user placeholder when already present', async () => {
    executeTakeFirst.mockResolvedValue({ id: DELETED_USER_ID })

    await expect(ensureDeletedUserRecord()).resolves.toBe(DELETED_USER_ID)
    expect(insertInto).not.toHaveBeenCalled()
  })

  it('creates the deleted-user placeholder when it is missing', async () => {
    executeTakeFirst.mockResolvedValue(undefined)

    await expect(ensureDeletedUserRecord()).resolves.toBe(DELETED_USER_ID)
    expect(insertInto).toHaveBeenCalledWith('user')
  })

  it('refuses to delete the placeholder account itself', async () => {
    await expect(
      deleteUserAccount({
        actorUserId: 'admin',
        targetUserId: DELETED_USER_ID,
        allowAdminDelete: true,
      })
    ).resolves.toEqual({ ok: false, error: 'The deleted-user placeholder cannot be removed.' })

    expect(selectFrom).not.toHaveBeenCalled()
  })

  it('reassigns authored records before deleting a user account', async () => {
    executeTakeFirst
      .mockResolvedValueOnce({ id: 'target-user', username: 'target' })
      .mockResolvedValueOnce({ id: DELETED_USER_ID })

    await expect(
      deleteUserAccount({
        actorUserId: 'admin',
        targetUserId: 'target-user',
        allowAdminDelete: true,
      })
    ).resolves.toEqual({ ok: true, username: 'target' })

    expect(transaction).toHaveBeenCalled()
    expect(trx.updateTable).toHaveBeenCalledTimes(9)
    expect(trx.deleteFrom).toHaveBeenCalledTimes(2)
    expect(trx.deleteFrom).toHaveBeenNthCalledWith(1, 'global_admins')
    expect(trx.deleteFrom).toHaveBeenNthCalledWith(2, 'user')
  })
})