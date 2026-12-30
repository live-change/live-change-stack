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

function byNameCode() {
  return `(${
    async function(input, output) {
      const mapper = (obj) => obj && ({ id: obj.name + '_' + obj.id, to: obj.id })
      await input.table('users').onChange((obj, oldObj) =>
        output.change(obj && mapper(obj), oldObj && mapper(oldObj)))
    }
  })`
}

function fromByNameCode() {
  return `(${
    async function(input, output) {
      await input.index('byName').onChange((obj, oldObj) => output.change(obj, oldObj))
    }
  })`
}

test('deleteIndex during table writes does not crash and recreate is complete', async t => {
  t.plan(3)
  const dbRoot = 'test-index-delete-while-writing.db'
  const dbName = 'index-delete-while-writing.test'
  const server = await createTestServer(dbRoot)
  const dao = server.createDao('index-delete-while-writing')

  await dao.request(['database', 'createDatabase'], dbName)
  await dao.request(['database', 'createTable'], dbName, 'users')
  await dao.request(['database', 'createIndex'], dbName, 'byName', byNameCode())

  const writes = []
  for(let i = 1; i <= 40; i++) {
    writes.push(dao.request(['database', 'put'], dbName, 'users', {
      id: String(i),
      name: 'user' + i
    }))
  }
  await Promise.all([
    Promise.all(writes),
    dao.request(['database', 'deleteIndex'], dbName, 'byName')
  ])
  t.pass('deleteIndex finished while table writes were in flight')

  await dao.request(['database', 'createIndex'], dbName, 'byName', byNameCode())
  await delay(500)
  const rows = await dao.get(['database', 'indexRange', dbName, 'byName', {}])
  t.equal(rows.length, 40, 'recreated index has every table row')
  const users = await dao.get(['database', 'tableRange', dbName, 'users', {}])
  t.equal(users.length, 40, 'table rows were kept')

  await server.close()
  await delay(50)
  rimrafSync(dbRoot)
})

test('dependent index sleeps when source is deleted and wakes after recreate', async t => {
  t.plan(4)
  const dbRoot = 'test-index-delete-dependent.db'
  const dbName = 'index-delete-dependent.test'
  const server = await createTestServer(dbRoot)
  const dao = server.createDao('index-delete-dependent')

  await dao.request(['database', 'createDatabase'], dbName)
  await dao.request(['database', 'createTable'], dbName, 'users')
  await dao.request(['database', 'put'], dbName, 'users', { id: '1', name: 'ada' })
  await dao.request(['database', 'createIndex'], dbName, 'byName', byNameCode())
  await dao.request(['database', 'createIndex'], dbName, 'fromByName', fromByNameCode())
  await delay(400)

  const before = await dao.get(['database', 'indexRange', dbName, 'fromByName', {}])
  t.ok(before.some(row => row.id === 'ada_1'), 'dependent has source row')

  await dao.request(['database', 'deleteIndex'], dbName, 'byName')
  await delay(300)
  const sleeping = await dao.get(['database', 'indexState', dbName, 'fromByName'])
  t.equal(sleeping?.status, 'sleeping', 'dependent sleeps after source delete')

  await dao.request(['database', 'createIndex'], dbName, 'byName', byNameCode())
  await delay(600)
  const ready = await dao.get(['database', 'indexState', dbName, 'fromByName'])
  t.equal(ready?.status, 'ready', 'dependent wakes after source recreate')
  const after = await dao.get(['database', 'indexRange', dbName, 'fromByName', {}])
  t.ok(after.some(row => row.id === 'ada_1'), 'dependent has source row after wake')

  await server.close()
  await delay(50)
  rimrafSync(dbRoot)
})
