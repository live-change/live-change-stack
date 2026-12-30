import OpLogger from './OpLogger.js'
import AtomicWriter from './AtomicWriter.js'
import ReactiveDao from '@live-change/dao'
import { combineStoreStats, readStoreStat } from './storeStats.js'
import { clearOpLogStore, createOpLogWritter } from './clearOpLog.js'
import { createDebouncedActivity } from './debouncedActivity.js'
import Debug from 'debug'

const debugPut = Debug('db:profilePut')

class Table {
  constructor(database, name, config) {
    this.database = database
    this.name = name
    this.configObservable = new ReactiveDao.ObservableValue(config)
    this.configObservable.observe(() => {}) // prevent dispose and clear

    this.data = database.store(config.uid + '.data', { ...config, ...config.data })
    this.opLog = database.store(config.uid + '.opLog', { ...config, ...config.opLog })

    this.opLogWritter = createOpLogWritter(this.opLog)
    this.opLogger = new OpLogger(this.data, this.opLogWritter)

    this.atomicWriter = new AtomicWriter(this.opLogger)

    this.locks = new Map()
    this.activity = createDebouncedActivity()
  }

  objectGet(key) {
    return this.data.objectGet(key)
  }

  objectObservable(key) {
    return this.data.objectObservable(key)
  }

  rangeGet(range) {
    return this.data.rangeGet(range)
  }

  rangeObservable(range) {
    return this.data.rangeObservable(range)
  }

  countGet(range) {
    return this.data.countGet(range)
  }

  countObservable(range) {
    return this.data.countObservable(range)
  }

  async put(object) {
    const id = object.id
    if(!id) throw new Error(`ID is empty ${JSON.stringify(object)}`)
    const profile = debugPut.enabled
    const t0 = profile ? performance.now() : 0
    const bytes = profile ? Buffer.byteLength(JSON.stringify(object)) : 0
    try {
      const result = await this.atomicWriter.put(object)
      if(profile) {
        debugPut(
          'table.put table=%s id=%s bytes=%d atomicPut=%sms',
          this.name,
          id,
          bytes,
          (performance.now() - t0).toFixed(1)
        )
      }
      this.activity.touch(id)
      return result
    } catch(e) {
      console.error("ERROR WHILE PUTTING OBJECT", object.id, "TO TABLE", this.name)
      console.error(e)
      throw e
    }
  }

  async delete(id) {
    const result = await this.atomicWriter.delete(id)
    this.activity.touch(id)
    return result
  }

  async update(id, operations, options) {
    if(typeof id != 'string')
      throw new Error(`ID is not string: ${JSON.stringify(id)} while updating table ` + this.name
        + ' with ops' + JSON.stringify(operations))
    const result = await this.atomicWriter.update(id, operations, options)
    this.activity.touch(id)
    return result
  }

  async clearOpLog(lastTimestamp, limit, options = {}) {
    return clearOpLogStore(this.opLog, lastTimestamp, limit, this.opLogWritter, options)
  }

  async deleteOpLog() {
    const config = this.configObservable.value
    this.atomicWriter?.cancel?.()
    await this.database.deleteStore(config.uid + '.opLog')
    this.database.stores.delete(config.uid + '.opLog')
    this.opLog = this.database.store(config.uid + '.opLog', { ...config, ...config.opLog })
    this.opLogWritter = createOpLogWritter(this.opLog)
    this.opLogger = new OpLogger(this.data, this.opLogWritter)
    this.atomicWriter = new AtomicWriter(this.opLogger)
  }

  async synchronized(key, code) {
    let promise = this.locks.get(key)
    while(promise) {
      await promise
      promise = this.locks.get(key)
    }
    promise = (async () => {
      let result = await code()
      this.locks.delete(key)
      return result
    })()
    this.locks.set(key, promise)
    return await promise
  }

  async deleteTable() {
    this.atomicWriter.cancel()
    if(this.atomicWriter.drain) await this.atomicWriter.drain()
    const config = this.configObservable.value
    await this.database.deleteStore(config.uid + '.data')
    await this.database.deleteStore(config.uid + '.opLog')
    this.database.stores.delete(config.uid + '.data')
    this.database.stores.delete(config.uid + '.opLog')
  }

  async storeStats() {
    const [data, opLog] = await Promise.all([
      readStoreStat(this.data),
      readStoreStat(this.opLog)
    ])
    return combineStoreStats(data, opLog)
  }
}

export default Table
