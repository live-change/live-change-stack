import test from 'node:test'
import assert from 'node:assert/strict'
import ModelDefinition from '../lib/definition/ModelDefinition.ts'
import IndexDefinition from '../lib/definition/IndexDefinition.ts'
import ServiceDefinition from '../lib/definition/ServiceDefinition.ts'
import { orderDatabaseChanges } from '../lib/updaters/database.js'

function invoiceModel({ extraProperty = false, helper = 'v1', saleMonth = false } = {}) {
  const properties = {
    company: { type: String },
    issueDate: { type: String }
  }
  if(extraProperty) {
    properties.excludeFromVatRegister = { type: Boolean, default: false }
  }
  const monthFunction = saleMonth
    ? async (input, output, { tableName, jpkPeriodHelpers }) => {
      const table = await input.table(tableName)
      await table.map(obj => ({
        id: obj.company + ':' + (obj.saleDate || obj.issueDate) + '_' + obj.id,
        to: obj.id
      })).to(output)
    }
    : async (input, output, { tableName, jpkPeriodHelpers }) => {
      const table = await input.table(tableName)
      await table.map(obj => ({
        id: obj.company + ':' + obj.issueDate + '_' + obj.id,
        to: obj.id
      })).to(output)
    }
  return new ModelDefinition({
    name: 'IncomeInvoice',
    properties,
    indexes: {
      byCompanyAndJpkMonth: {
        function: monthFunction,
        parameters: {
          tableName: 'invoice_IncomeInvoice',
          jpkPeriodHelpers: helper
        }
      },
      byCompany: {
        property: ['company']
      }
    }
  }, 'invoice')
}

function indexOps(changes) {
  return changes.filter(change =>
    change.operation === 'deleteIndex' || change.operation === 'createIndex'
  )
}

test('model index parameter change emits deleteIndex + createIndex', () => {
  const oldJson = invoiceModel({ helper: 'v1' }).toJSON()
  const next = invoiceModel({ helper: 'v2' })
  const ops = indexOps(next.computeChanges(oldJson)).map(change => change.operation + ':' + change.name)
  assert.deepEqual(ops, [
    'deleteIndex:byCompanyAndJpkMonth',
    'createIndex:byCompanyAndJpkMonth'
  ])
})

test('model index function change emits deleteIndex + createIndex', () => {
  const oldJson = invoiceModel({ saleMonth: false }).toJSON()
  const next = invoiceModel({ saleMonth: true })
  const ops = indexOps(next.computeChanges(oldJson)).map(change => change.operation + ':' + change.name)
  assert.deepEqual(ops, [
    'deleteIndex:byCompanyAndJpkMonth',
    'createIndex:byCompanyAndJpkMonth'
  ])
})

test('adding a table field does not rebuild unchanged indexes', () => {
  const oldJson = invoiceModel({ extraProperty: false }).toJSON()
  const next = invoiceModel({ extraProperty: true })
  const changes = next.computeChanges(oldJson)
  assert.deepEqual(
    changes.filter(change => change.operation === 'createProperty').map(change => change.name),
    ['excludeFromVatRegister']
  )
  assert.deepEqual(indexOps(changes), [])
})

test('service index parameter change emits deleteIndex + createIndex', () => {
  const indexFn = async (input, output, { jpkPeriodHelpers }) => {
    return jpkPeriodHelpers
  }
  const oldIndex = new IndexDefinition({
    name: 'invoicesByCompanyAndJpkMonth',
    function: indexFn,
    parameters: { jpkPeriodHelpers: 'v1' }
  }, 'invoice')
  const next = new IndexDefinition({
    name: 'invoicesByCompanyAndJpkMonth',
    function: indexFn,
    parameters: { jpkPeriodHelpers: 'v2' }
  }, 'invoice')
  const ops = next.computeChanges(oldIndex.toJSON()).map(change => change.operation)
  assert.deepEqual(ops, ['deleteIndex', 'createIndex'])
})

test('service computeChanges sees parameter-only index change', () => {
  const indexFn = async (input, output, { jpkPeriodHelpers }) => {
    return jpkPeriodHelpers
  }
  const oldService = new ServiceDefinition({ name: 'invoice' })
  oldService.index({
    name: 'invoicesByCompanyAndJpkMonth',
    function: indexFn,
    parameters: { jpkPeriodHelpers: 'v1' }
  })
  const next = new ServiceDefinition({ name: 'invoice' })
  next.index({
    name: 'invoicesByCompanyAndJpkMonth',
    function: indexFn,
    parameters: { jpkPeriodHelpers: 'v2' }
  })
  const ops = next.computeChanges(oldService.toJSON())
    .filter(change => change.operation === 'deleteIndex' || change.operation === 'createIndex')
    .map(change => change.operation + ':' + change.name)
  assert.deepEqual(ops, [
    'deleteIndex:invoicesByCompanyAndJpkMonth',
    'createIndex:invoicesByCompanyAndJpkMonth'
  ])
})

test('orderDatabaseChanges deletes indexes before property writes and creates them last', () => {
  const ordered = orderDatabaseChanges([
    { operation: 'createProperty', name: 'excludeFromVatRegister' },
    { operation: 'deleteIndex', name: 'byCompanyAndJpkMonth' },
    { operation: 'createIndex', name: 'byCompanyAndJpkMonth' },
    { operation: 'createProperty', name: 'excludeFromVatRegisterReason' },
    { operation: 'deleteIndex', name: 'invoicesByCompanyAndJpkMonth' },
    { operation: 'createIndex', name: 'invoicesByCompanyAndJpkMonth' }
  ])
  assert.deepEqual(ordered.map(change => change.operation), [
    'deleteIndex',
    'deleteIndex',
    'createProperty',
    'createProperty',
    'createIndex',
    'createIndex'
  ])
})
