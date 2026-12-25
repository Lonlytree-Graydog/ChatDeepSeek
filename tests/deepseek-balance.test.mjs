import assert from 'node:assert/strict'
import test from 'node:test'
import { parseDeepSeekBalance } from '../src/services/api/balanceCore.ts'

test('parses every DeepSeek balance currency without converting decimal strings to numbers', () => {
  assert.deepEqual(
    parseDeepSeekBalance({
      is_available: true,
      balance_infos: [
        {
          currency: 'cny',
          total_balance: '110.00',
          granted_balance: '10.00',
          topped_up_balance: '100.00',
        },
        {
          currency: 'USD',
          total_balance: '12.34',
        },
      ],
    }),
    {
      isAvailable: true,
      balances: [
        {
          currency: 'CNY',
          totalBalance: '110.00',
          grantedBalance: '10.00',
          toppedUpBalance: '100.00',
        },
        {
          currency: 'USD',
          totalBalance: '12.34',
        },
      ],
    }
  )
})

test('rejects incomplete DeepSeek balance responses instead of displaying guessed values', () => {
  assert.throws(() => parseDeepSeekBalance({ balance_infos: [] }), /missing is_available/)
  assert.throws(
    () =>
      parseDeepSeekBalance({
        is_available: true,
        balance_infos: [{ currency: 'CNY' }],
      }),
    /missing total_balance/
  )
})
