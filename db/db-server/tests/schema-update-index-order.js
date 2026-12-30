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

test('delete changed index, write table defaults, then recreate from final rows', async t => {
  t.plan(4)
  const dbRoot = 'test-schema-update-index-order.db'
  const dbName = 'schema-update-index-order.test'
  const server = await createTestServer(dbRoot)
  const dao = server.createDao('schema-update-index-order')

  await dao.request(['database', 'createDatabase'], dbName)
  await dao.request(['database', 'createTable'], dbName, 'invoices')
  await dao.request(['database', 'put'], dbName, 'invoices', {
    id: '1', company: 'c1', issueDate: '2026-12-15'
  })
  await dao.request(['database', 'put'], dbName, 'invoices', {
    id: '2', company: 'c1', issueDate: '2026-11-01'
  })
  await dao.request(['database', 'createIndex'], dbName, 'byCompanyAndIssueMonth', `(${
    async function(input, output) {
      const mapper = (obj) => obj && ({
        id: obj.company + ':' + obj.issueDate + '_' + obj.id,
        to: obj.id
      })
      await input.table('invoices').onChange((obj, oldObj) =>
        output.change(obj && mapper(obj), oldObj && mapper(oldObj)))
    }
  })`)
  await delay(300)

  await dao.request(['database', 'deleteIndex'], dbName, 'byCompanyAndIssueMonth')
  await dao.request(['database', 'update'], dbName, 'invoices', '1', [{
    op: 'reverseMerge',
    value: { excludeFromVatRegister: false }
  }])
  await dao.request(['database', 'update'], dbName, 'invoices', '2', [{
    op: 'reverseMerge',
    value: { excludeFromVatRegister: false }
  }])

  const invoices = await dao.get(['database', 'tableRange', dbName, 'invoices', {}])
  t.equal(invoices.length, 2, 'table writes kept both invoices')
  t.equal(invoices.every(row => row.excludeFromVatRegister === false), true, 'default field written')

  await dao.request(['database', 'createIndex'], dbName, 'byCompanyAndIssueMonth', `(${
    async function(input, output) {
      const mapper = (obj) => obj && ({
        id: obj.company + ':' + obj.issueDate + '_' + obj.id,
        to: obj.id
      })
      await input.table('invoices').onChange((obj, oldObj) =>
        output.change(obj && mapper(obj), oldObj && mapper(oldObj)))
    }
  })`)
  await delay(400)

  const rows = await dao.get(['database', 'indexRange', dbName, 'byCompanyAndIssueMonth', {}])
  t.equal(rows.length, 2, 'recreated index matches table')
  t.deepEqual(rows.map(row => row.to).sort(), ['1', '2'], 'index points at both invoices')

  await server.close()
  await delay(50)
  rimrafSync(dbRoot)
})
