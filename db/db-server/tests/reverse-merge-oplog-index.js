import test from 'tape'
import { rimrafSync } from 'rimraf'
import fs from 'fs'
import Server from '../lib/Server.js'

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function createTestServer(dbRoot) {
  rimrafSync(dbRoot)
  await fs.promises.mkdir(dbRoot)
  const server = new Server({
    backend: process.env.DB_BACKEND || 'lmdb',
    dbRoot,
    opLogClearDisabled: true
  })
  await server.initialize({ skipOpLogCleaner: true })
  return server
}

test('reverseMerge query keeps distinct oplog ids and immediate createIndex', async t => {
  t.plan(5)
  const dbRoot = 'test-reverse-merge-oplog-index.db'
  const dbName = 'reverse-merge-oplog-index.test'
  const server = await createTestServer(dbRoot)
  const dao = server.createDao('reverse-merge-oplog-index')

  await dao.request(['database', 'createDatabase'], dbName)
  await dao.request(['database', 'createTable'], dbName, 'invoices')
  for(let i = 1; i <= 20; i++) {
    await dao.request(['database', 'put'], dbName, 'invoices', {
      id: String(i).padStart(2, '0'),
      company: 'c1',
      issueDate: '2026-12-15'
    })
  }

  const sharedUpdate = { excludeFromVatRegister: false }
  await dao.request(['database', 'query'], dbName, `(${
    async (input, output, { table, update }) =>
      await input.table(table).onChange((obj, oldObj) => {
        if(obj) output.table(table).update(obj.id, [{ op: 'reverseMerge', value: update }])
      })
  })`, { table: 'invoices', update: sharedUpdate })

  t.deepEqual(sharedUpdate, { excludeFromVatRegister: false }, 'shared default object is not mutated')

  const db = server.databases.get(dbName)
  const ops = await db.table('invoices').opLog.rangeGet({ limit: 100 })
  const updates = ops
    .map(op => op.operation)
    .filter(op => op?.type === 'put' && op.object?.excludeFromVatRegister === false)
  t.equal(updates.length, 20, 'each reverseMerge wrote an oplog entry')
  t.equal(
    updates.every(op => op.object.id === op.oldObject.id),
    true,
    'oplog object id matches the updated row'
  )

  await dao.request(['database', 'createIndex'], dbName, 'byCompany', `(${
    async function(input, output) {
      const mapper = (obj) => obj && ({
        id: obj.company + ':' + obj.issueDate + '_' + obj.id,
        to: obj.id
      })
      await input.table('invoices').onChange((obj, oldObj) =>
        output.change(obj && mapper(obj), oldObj && mapper(oldObj)))
    }
  })`)
  await delay(200)

  const rows = await dao.get(['database', 'indexRange', dbName, 'byCompany', { limit: 100 }])
  t.equal(rows.length, 20, 'index created within oplog overlap still has every row')
  t.equal(
    new Set(rows.map(row => row.to)).size,
    20,
    'index points at 20 distinct invoices'
  )

  await server.close()
  await delay(50)
  rimrafSync(dbRoot)
})
