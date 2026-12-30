import IntervalTreeLib from 'node-interval-tree'
const IntervalTree = IntervalTreeLib.default || IntervalTreeLib
import ReactiveDao from "@live-change/dao"
import Table from './Table.js'
import queryGet from './queryGet.js'
import profileLog from './profileLog.js'
import nextTick from 'next-tick'
import { ChangeStream } from './ChangeStream.js'
import { unitRange,rangeIntersection } from './utils.js'
import { MissingSourceError, assertSourceExists } from './MissingSourceError.js'
import { createDebouncedActivity } from './debouncedActivity.js'


import Debug from 'debug'
const debug = Debug('db')

const opLogBatchSize = 128 /// TODO: increase after testing

const INDEX_CREATING = 0
const INDEX_UPDATING = 1
const INDEX_READY = 2
const INDEX_SLEEPING = 3

class ObjectReader extends ChangeStream {
  constructor(tableReader, id) {
    super()
    this.tableReader = tableReader
    this.id = id
    this.callbacks = []
  }
  onChange(cb) {
    this.callbacks.push(cb)
    return {
      dispose() {
        const callbackIndex = this.callbacks.indexOf(cb)
        if(callbackIndex === -1) throw new Error('Observer double dispose')
        this.callbacks.splice(callbackIndex, 1)
        /// TODO: dispose or ignore reader somehow if no callbacks
      }
    }
  }
  async change(obj, oldObj, id, timestamp) {
    for(const callback of this.callbacks) await callback(obj, oldObj, id, timestamp)
  }
  async get() {
    return await (await this.tableReader.table).objectGet(this.id)
  }
  async rangeGet(range) {
    return await (await this.tableReader.table).rangeGet(rangeIntersection(unitRange(this.id), range))
  }
  range(range) {
    return new RangeReader(this.tableReader, unitRange(this.id))
  }
  object(id) {  
    return new ObjectReader(this.tableReader, id)
  }
  async objectGet(id) {
    return await (await this.tableReader.table).objectGet(id)
  }
  async count(range = {}) {
    return await (await this.tableReader.table).countGet(rangeIntersection(unitRange(this.id), range))
  }
  dispose() {}
}

class RangeReader extends ChangeStream {
  constructor(tableReader, range) {
    super()
    this.tableReader = tableReader
    this.range = range
    this.rangeDescr =[ this.range.gt || this.range.gte || '', this.range.lt || this.range.lte || '\xFF\xFF\xFF\xFF' ]
    this.tableReader.rangeTree.insert(...this.rangeDescr, this )
    this.callbacks = []
  }
  async onChange(cb) {
    this.callbacks.push(cb)
    return {
      dispose() {
        const callbackIndex = this.callbacks.indexOf(cb)
        if(callbackIndex === -1) throw new Error('Observer double dispose')
        this.callbacks.splice(callbackIndex, 1)
        /// TODO: dispose or ignore reader somehow if no callbacks
      }
    }
  }
  async change(obj, oldObj, id, timestamp) {
    for(const callback of this.callbacks) await callback(obj, oldObj, id, timestamp)
  }
  async rangeGet(range) {
    return await (await this.tableReader.table).rangeGet(rangeIntersection(this.range, range))
  }
  range(range) {
    return new RangeReader(this.tableReader, rangeIntersection(this.range, range))
  }
  async get(range = {}) {
    return await (await this.tableReader.table).rangeGet(rangeIntersection(this.range, range))
  }
  async objectGet(id) {
    return await (await this.tableReader.table).objectGet(id)
  }
  object(id) {
    return new ObjectReader(this.tableReader, id)
  }
  async count(range = {}) {
    return await (await this.tableReader.table).countGet(rangeIntersection(this.range, range))
  }
  dispose() {}
}

class TableReader extends ChangeStream {

 /* set opLogPromise(promise) {
    console.trace("SET PROMISE", promise)
    this.oplP = promise
  }
  get opLogPromise() {
    return this.oplP
  }*/

  constructor(opLogReader, prefix, table, isLog) {
    super()
    this.opLogReader = opLogReader
    this.prefix = prefix
    this.table = table
    Promise.resolve(this.table).then(t=> {if(!t) throw new Error("TABLE NOT FOUND!!!")})
    this.isLog = isLog
    this.objectReaders = new Map()
    this.rangeReaders = new Map()
    this.rangeTree = new IntervalTree()
    this.disposed = false
    this.callbacks = []

    this.readOpLog(this.opLogReader.currentKey)

    let firstFull = 0
    /*setInterval(() => {
      if(this.opLogObservable && this.opLogObservable.list && this.opLogObservable.list.length == opLogBatchSize) {
        if(firstFull > 0) {
          console.error("TABLE READER", prefix, "OPLOG FULL TOO LONG!")
          process.exit(1)
        } else {
          firstFull = Date.now()
        }
      } else {
        firstFull = 0
      }
    }, 1000)*/
/*    //if(this.prefix == 'table_triggers'){
      let triggersDataJson = ""
      setInterval(() => {
        if(JSON.stringify(this.opLogObservable && this.opLogObservable.list) != triggersDataJson) {
          console.log("TABLE READER RANGE", this.opLogObservableRange)
          console.log("TABLE READER STATE", this.opLogObservable.list)
          console.log("TABLE READER REQUEST ID", this.opLogObservable.requestId)
          triggersDataJson = JSON.stringify(this.opLogObservable && this.opLogObservable.list)
        }
      },500)
    }*/
  }
  async onChange(cb) {
    this.callbacks.push(cb)
    return {
      dispose() {
        const callbackIndex = this.callbacks.indexOf(cb)
        if(callbackIndex === -1) throw new Error('Observer double dispose')
        this.callbacks.splice(callbackIndex, 1)
      }
    }
  }
  async change(obj, oldObj, id, timestamp) {
    if(!(obj || oldObj)) return
    if(typeof id != 'string') throw new Error(`ID is not string: ${JSON.stringify(id)}`)
    const profileOp = profileLog.started
        ? await profileLog.begin({
          operation: 'processIndexChange', index: this.opLogReader.indexName, source: this.prefix + this.table
        })
        : null
    const objectReader = this.objectReaders.get(id)
    if(objectReader) objectReader.change(obj, oldObj, id, timestamp)
    const rangeReaders = this.rangeTree.search(id, id)
    for(const rangeReader of rangeReaders) {
      rangeReader.change(obj, oldObj, id, timestamp)
    }
    for(const callback of this.callbacks) await callback(obj, oldObj, id, timestamp)
    if(profileOp) await profileLog.end(profileOp)
  }
  async rangeGet(range) {
    return await (await this.table).rangeGet(range)
  }
  range(range) {
    const key = JSON.stringify(range)
    let reader = this.rangeReaders.get(key)
    if(!reader) {
      if(range.offset || range.limit) throw new Error("offset and limit in range indexes not supported")
      reader = new RangeReader(this, range)
      this.rangeReaders.set(key, reader)
    }
    return reader
  }
  async objectGet(id) {
    return await (await this.table).objectGet(id)
  }
  async count(range = {}) {
    return await (await this.table).count(rangeIntersection(this.range, range))
  }
  object(id) {
    let reader = this.objectReaders.get(id)
    if(!reader) {
      reader = new ObjectReader(this, id)
      this.objectReaders.set(id, reader)
    }
    return reader
    return new ObjectReader(this, id)
  }
  dispose() {
    this.disposed = true
    for(let objectReader of this.objectReaders.values()) {
      try {
        objectReader.dispose()
      } catch(e) {
        console.error("ERROR DISPOSING OBJECT READER", objectReader)
        throw e
      }
    }
    for(let rangeReader of this.rangeReaders.values()) {
      try {
        rangeReader.dispose()
      } catch(e) {
        console.error("ERROR DISPOSING RANGE READER", rangeReader)
        throw e
      }
    }
  }

  async readOpLog(key) {
    //console.log("READ OP LOG")
    if(this.opLogPromise) return this.opLogPromise
    if(this.opLogObservable && this.opLogObservable.list && this.opLogObservable.list.length < opLogBatchSize) {
      console.error("SHOULD NOT READ NOT FINISHED OPLOG", this.opLogObservable.list)
      console.trace("READ OP LOG TOO EARLY!!!")
      process.exit(10)
    }
    //console.log("DO READ OPLOG", key)
    if(this.opLogObservable) {
      this.opLogObservable.unobserve(this)
      this.opLogObservable = null
    }
    this.opLogPromise = new Promise(async (resolve,reject) => {
      this.opLogResolve = resolve
      if(!this.opLog) this.opLog = this.isLog ? (await this.table).data : (await this.table).opLog
      //console.log("READ OP LOG", this.prefix, key, opLogBatchSize)
      this.opLogObservableRange = { gt: key, limit: opLogBatchSize }
      //console.log("READ OP LOG", this.prefix, "RANGE", JSON.stringify(this.opLogObservableRange))
      this.opLogObservable = this.opLog.rangeObservable(this.opLogObservableRange)
      /// NEXT TICK BECAUSE IT CAN FINISH BEFORE EVENT START xD
      nextTick(() => this.opLogObservable.observe(this))
    })
    return this.opLogPromise
  }
  set(value) {
    if(!value) return
    this.opLogBuffer = value.slice()
    //console.log("PROMISE", this.opLogPromise)
    if(this.opLogResolve) {
      const resolve = this.opLogResolve
      this.opLogResolve = null
      this.opLogPromise = null
      //console.log("RESOLVE OPLOG PROMISE", resolve)
      resolve(value)
    }
    this.opLogReader.handleSignal()
  }
  putByField(field, id, object) {
    //if(this.prefix == 'table_triggers') console.log("TABLE", this.prefix, " READER PUT", object, this.disposed)
    if(this.disposed) return
    if(field !== 'id') throw new Error("incompatible range protocol")
    this.opLogBuffer.push(object)
    this.opLogReader.handleSignal()
  }
  push(object) {
    if(this.disposed) return
    this.opLogBuffer.push(object)
    this.opLogReader.handleSignal()
  }
  async objectGet(id) {
    return await (await this.table).objectGet(id)
  }
  async get(range = {}) {
    return await (await this.table).rangeGet(range)
  }
  async count(range = {}) {
    return await (await this.table).countGet(range)
  }
  async nextKey() {
    while(true) {
      //console.log("LOOKING FOR NEXT KEY IN", this.prefix)
      await this.opLogPromise
      if(this.opLogPromise != null) {
        console.trace("IMPOSIBBLE!")
        process.exit(11)
      }
      //console.log("FB", this.opLogBuffer && this.opLogBuffer.length)
      if (this.opLogBuffer && this.opLogBuffer.length) {
        if(this.opLogBuffer.length > 1) {
          this.opLogBuffer.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
        }
        return this.opLogBuffer[0].id
      }
      //console.log("NK", this.opLogObservable && this.opLogObservable.list, " < ", opLogBatchSize)
      if (this.opLogObservable && this.opLogObservable.list && this.opLogObservable.list.length < opLogBatchSize)
        return null // waiting for more
      //console.log("READING NEXT KEY IN", this.prefix)
      const lastKey = this.opLogObservable.list[this.opLogObservable.list.length - 1].id
      await this.readOpLog(lastKey)
      //console.log("READED OPLOG", this.prefix)
    }
  }
  async readTo(endKey) {
    let lastKey = null
    while(this.opLogBuffer[0] && this.opLogBuffer[0].id <= endKey) {
      const next = this.opLogBuffer.shift()
      lastKey = next.id
      if(this.isLog) {
        await this.change(next, null, next.id, next.id)
      } else {
        const op = next.operation
        if(op) {
          if(op.type === 'put') {
            await this.change(op.object, op.oldObject, op.object.id, next.id)
          }
          if(op.type === 'delete') {
            //console.log("DELETE CHANGE", next)
            await this.change(null, op.object, op.object.id, next.id)
          }
          if(op.type === 'clearOpLog') {
            /// The opLog cleaner deleted entries in [op.from, op.to).
            /// If our reader position is behind op.to, we missed entries
            /// that were cleared before we could process them.
            /// This only happens on async-write stores (rocksdb) where the
            /// opLog write is fire-and-forget and the cleaner can race ahead.
            const reader = this.opLogReader
            if(reader.currentKey < op.to) {
              console.warn(
                `[db:index] ${reader.indexName} fell behind clearOpLog marker` +
                ` (currentKey=${reader.currentKey} < to=${op.to})` +
                ` — entries in [${op.from}, ${op.to}) were cleared before the index processed them` +
                ` — triggering full rebuild`
              )
              const index = reader.database.indexes.get(reader.indexName)
              if(index) index.needsFullRebuild = true
              throw new Error(
                `index ${reader.indexName} fell behind clearOpLog marker` +
                ` (currentKey=${reader.currentKey} < to=${op.to})` +
                ` — full rebuild required`
              )
            }
          }
        } else {
          console.error("NULL OPERATION", next)
        }
      }
      if(this.opLogBuffer.length === 0 && this.opLogObservable.list.length >= opLogBatchSize) {
        //console.log("ENTER OPLOG READ!")
        await this.readOpLog(this.opLogObservable.list[this.opLogObservable.list.length - 1].id)
        //console.log("READ TO RESULT, OP LOG PROMISE:", this.opLogPromise)
      }
    }
    return lastKey
  }
}

class OpLogReader {
  constructor(database, startingKey, onNewSource, indexName) {
    this.database = database
    this.currentKey = startingKey
    this.onNewSource = onNewSource || (() => {})
    this.indexName = indexName
    this.tableReaders = []
    this.readingMore = false
    this.gotSignals = false
    this.disposed = false
  }
  table(name) {
    this.onNewSource('table', name)
    assertSourceExists(this.database, 'table', name)
    const prefix = 'table_'+name
    let reader = this.tableReaders.find(tr => tr.prefix === prefix)
    if(!reader) {
      reader = new TableReader(this, prefix, this.database.table(name))
      this.tableReaders.push(reader)
    }
    return reader
  }
  index(name) {
    this.onNewSource('index', name)
    assertSourceExists(this.database, 'index', name)
    const prefix = 'index_'+name
    let reader = this.tableReaders.find(tr => tr.prefix === prefix)
    if(!reader) {
      reader = new TableReader(this, prefix, this.database.index(name))
      this.tableReaders.push(reader)
    }
    return reader
  }
  log(name) {
    this.onNewSource('log', name)
    assertSourceExists(this.database, 'log', name)
    const prefix = 'log_'+name
    let reader = this.tableReaders.find(tr => tr.prefix === prefix)
    if(!reader) {
      reader = new TableReader(this, prefix, this.database.log(name), true)
      this.tableReaders.push(reader)
    }
    return reader
  }

  handleSignal() {
    if(this.readingMore) {
      //if(this.indexName == 'triggers_new') console.log("STORE SIGNAL")
      this.gotSignals = true
    } else {
      //if(this.indexName == 'triggers_new') console.log("READ MORE ON SIGNAL")
      this.readMore()
    }
  }
  async readMore() {
    this.readingMore = true
    const index = this.database.indexes.get(this.indexName)
    try {
      do {
        while(true) {
          this.gotSignals = false
          if(this.disposed) return
          const now = Date.now()
          //console.log("LOOKING FOR NEXT KEYS")
          let possibleNextKeys = await Promise.all(
              this.tableReaders.map(async tr => ({ reader: tr, key: await tr.nextKey() }))
          )
          //console.log("GOT NEXT KEYS")
          if(this.disposed) return
          //console.log("POSSIBLE NEXT KEYS", possibleNextKeys.map(({key, reader}) => [reader.prefix, key]))
          if(possibleNextKeys.length === 0) { /// It could happen when oplog is cleared
            return
          }
          let next = null
          for (const possibleKey of possibleNextKeys) {
            if (possibleKey.key && (!next || possibleKey.key < next.key)) {
              next = possibleKey
            }
          }
          //console.log("NEXT", next)
          //console.log("NEXT KEY", next && next.reader && next.reader.prefix, next && next.key)
          const lastKey = '\xFF\xFF\xFF\xFF'
          //console.log("NEXT", !!next, "KEY", next && next.key, lastKey)
          if(!next || next.key === lastKey) break // nothing to read
          let otherReaderNext = null
          for(const possibleKey of possibleNextKeys) {
            if(possibleKey.reader !== next.reader && possibleKey.key
                && (!otherReaderNext || possibleKey.key < otherReaderNext.key))
              otherReaderNext = possibleKey
          }
          /*console.log("OTHER READ NEXT", otherReaderNext && otherReaderNext.reader && otherReaderNext.reader.prefix,
              otherReaderNext && otherReaderNext.key)*/
          let readEnd = (otherReaderNext && otherReaderNext.key) // Read to next other reader key
              || (((''+(now - 1))).padStart(16, '0'))+':' // or to current timestamp
          if(readEnd < next) {
            readEnd = next.key+'\xff'
          }

          if((next.key||'') < this.currentKey) {
            //debugger
            console.error("time travel", next.key, this.currentKey)
            //process.exit(1) /// TODO: do something about it!
          }
          //console.log("CKN", this.currentKey, '=>', next.key)
          this.currentKey = next.key
          if(index && index.activity) index.activity.touch(this.currentKey)
          //console.log("READ TO", readEnd)
          try {
            const readKey = await next.reader.readTo(readEnd)
            //console.log("READED")
            if(readKey) {
              if((readKey||'') < this.currentKey) {
                //debugger
                console.error("time travel", readKey, this.currentKey)
                //process.exit(1) /// TODO: do something about it!
              }
              //console.log("CKR", this.currentKey, '=>', readKey)
              this.currentKey = readKey
              if(index && index.activity) index.activity.touch(this.currentKey)
            }
          } catch(error) {
            this.database.handleUnhandledRejectionInIndex(this.indexName, error)
          }
        }
      } while(this.gotSignals)
    } finally {
      this.readingMore = false
      if(index && index.activity) index.activity.idle()
    }
  }
  dispose() {
    this.disposed = true
    for(const reader of this.tableReaders) {
      reader.dispose()
    }
  }
}

class IndexWriter {
  constructor(index) {
    this.index = index
  }
  isSleeping() {
    return this.index.state === INDEX_SLEEPING || this.index.closing
  }
  put(object) {
    if(this.isSleeping()) return
    const id = object.id
    if(!id) throw new Error(`ID is empty ${JSON.stringify(object)}`)
    this.index.put(object)
  }
  delete(object) {
    if(this.isSleeping()) return
    const id = typeof object === 'string' ? object :  object.id
    if(!id) throw new Error(`ID is empty ${JSON.stringify(object)}`)
    this.index.delete(id)
  }
  update(id, ops) {
    if(this.isSleeping()) return
    if(typeof id != 'string') {
      console.error("Index update id is corrupted", JSON.stringify(id))
      console.error("INDEX", this.index.name)
      console.error("INDEX CODE", this.index.codeObservable.value)
      console.error("INDEX PARAMS", this.index.params)
    }
    this.index.update(id, ops)
  }
  change(obj, oldObj) {
    if(this.isSleeping()) return
    try {
      if (obj) {
        if (oldObj && oldObj.id !== obj.id) {
          this.index.delete(oldObj.id)
          this.index.put(obj)
        } else {
          this.index.put(obj)
        }
      } else {
        if (oldObj) this.index.delete(oldObj.id)
      }
    } catch(error) {
      console.error("ERROR", error, "ON CHANGE", oldObj, "=>", obj)
      throw error
    }
  }
  objectGet(id) {
    return this.index.objectGet(id)
  }
  rangeGet(range) {
    return this.index.rangeGet(range)
  }
  synchronized(key, code) {
    return this.index.synchronized(key, code)
  }
  timeout(date, callback) {
    throw new Error('index timeouts not implemented yet!')
  }
  debug(...args) {
    console.log('INDEX', this.index.name, 'DEBUG', ...args)
  }
}

class Index extends Table {
  constructor(database, name, code, params, config) {
    super(database, name, config)
    this.database = database
    this.codeObservable = new ReactiveDao.ObservableValue(code)
    this.codeObservable.observe(() => {}) // prevent dispose and clear
    this.params = params
    this.code = code
    this.startPromise = null
    this.needsFullRebuild = false
    this.forceRecreate = false
    this.sleepError = null
    this.lastSleepLogKey = null
    this.lastPhase = null
    this.waking = false
    this.readyNotified = false
    this.closing = false
    // Catch-up activity driven by OpLogReader, not table put/delete materialization
    this.activity = createDebouncedActivity()
  }

  async put(object) {
    if(this.closing) return
    const id = object.id
    if(!id) throw new Error(`ID is empty ${JSON.stringify(object)}`)
    return this.atomicWriter.put(object)
  }

  async delete(id) {
    if(this.closing) return
    return this.atomicWriter.delete(id)
  }

  async update(id, operations, options) {
    if(this.closing) return
    if(typeof id != 'string')
      throw new Error(`ID is not string: ${JSON.stringify(id)} while updating table ` + this.name
        + ' with ops' + JSON.stringify(operations))
    return this.atomicWriter.update(id, operations, options)
  }
  isSleeping() {
    return this.state === INDEX_SLEEPING
  }
  sleepErrorKey(error) {
    if(error instanceof MissingSourceError) {
      return `missing:${error.sourceType}:${error.sourceName}`
    }
    return `error:${error && error.message}`
  }
  logSleepOnce(error) {
    const key = this.sleepErrorKey(error)
    if(this.lastSleepLogKey === key) return
    this.lastSleepLogKey = key
    if(error instanceof MissingSourceError) {
      console.error("INDEX", this.name, "SLEEPING: missing", error.sourceType, error.sourceName)
    } else {
      console.error("INDEX", this.name, "SLEEPING:", error && error.message)
    }
  }
  notifyIndexState(status, extra = {}) {
    if(!this.database.onIndexState) return
    const uid = this.configObservable.value.uid
    const failedOn = this.sleepError instanceof MissingSourceError
      ? { type: this.sleepError.sourceType, name: this.sleepError.sourceName }
      : null
    this.database.onIndexState(uid, this.name, {
      status,
      error: this.sleepError ? String(this.sleepError.message) : null,
      failedOn,
      phase: this.lastPhase,
      needsFullRebuild: !!this.needsFullRebuild,
      updatedAt: Date.now(),
      ...extra
    })
  }
  enterSleep(error) {
    const phase = this.state === INDEX_CREATING ? 'creating'
      : this.state === INDEX_UPDATING ? 'updating'
      : this.lastPhase
    if(this.state === INDEX_CREATING) this.needsFullRebuild = true
    this.lastPhase = phase
    this.sleepError = error
    const catchUpKey = this.reader?.currentKey
    if(this.reader) {
      try {
        this.reader.dispose()
      } catch(disposeError) {
        // ignore dispose errors while entering sleep
      }
      this.reader = null
    }
    this.state = INDEX_SLEEPING
    this.logSleepOnce(error)
    this.notifyIndexState('sleeping', { phase })
    if(this.activity) {
      this.activity.setError(error && error.message, catchUpKey)
    }
    this.readyNotified = false
    // MissingSourceError waits for the source to appear (create*) or
    // become INDEX_READY (onIndexReady → tryWakeIndexes). Other errors
    // get a short auto-wake retry.
    if(!(error instanceof MissingSourceError)) {
      const indexName = this.name
      const database = this.database
      setTimeout(() => {
        database.wakeIndex(indexName).catch(err => {
          console.error(`[db:index] auto-wake retry failed for ${indexName}`, err)
        })
      }, 1000)
    }
  }
  async resetStoresForRebuild() {
    if(this.reader) {
      try {
        this.reader.dispose()
      } catch(disposeError) {
        // ignore
      }
      this.reader = null
    }
    // Clear materialized data without dropping LMDB dbi (recreate can break handles).
    // Keep the opLog store too — drop+reopen of a named DBI on LMDB throws
    // "Invalid argument". INDEX_CREATING (forceRecreate) rescans sources;
    // OpLogReader then only consumes ops from lastUpdateTimestamp.
    while(true) {
      const batch = await this.data.rangeGet({ limit: 256 })
      if(!batch.length) break
      for(const object of batch) {
        await this.atomicWriter.delete(object.id)
      }
    }
    this.needsFullRebuild = false
    this.forceRecreate = true
  }
  async prepareForWake() {
    if(!this.needsFullRebuild) return
    const lastOps = await this.opLog.rangeGet({ reverse: true, limit: 1 })
    if(lastOps.length === 0) {
      this.needsFullRebuild = false
      return
    }
    await this.resetStoresForRebuild()
  }
  async startIndex() {
    if(!this.startPromise) this.startPromise = this.startIndexInternal()
    await this.startPromise
    // After startPromise resolves so waiters of this index are not blocked
    // while dependents wake (they may await this index's startPromise).
    if(this.state === INDEX_READY && this.database.onIndexReady && !this.readyNotified) {
      this.readyNotified = true
      try {
        await this.database.onIndexReady(this.name)
      } catch(err) {
        console.error(`[db:index] wake dependents after ${this.name} ready failed`, err)
      }
    }
  }
  async startIndexInternal() {
    debug("STARTING INDEX", this.name, "IN DATABASE", this.database.name)
    this.sleepError = null
    this.notifyIndexState('starting', { error: null, failedOn: null })
    debug("EXECUTING INDEX CODE", this.name)
    this.scriptContext = this.database.createScriptContext({
      /// TODO: script available routines
    })
    debug("COMPILE INDEX CODE", this.code)
    const config = this.configObservable.getValue()
    const queryFunction = this.scriptContext.getOrCreateFunction(this.code, config?.sourceName ??
      `userCode:${this.database.name}/indexes/${this.name}`)
    if(typeof queryFunction != 'function') {
      console.error("INDEX CODE", this.code)
      console.error("QUERY FUNCTION", typeof queryFunction, queryFunction)
      process.exit(15)
      throw new Error("Index code is not a function")
    }
    this.codeFunction = (input, output) => queryFunction(input, output, this.params)
    this.writer = new IndexWriter(this)
    this.reader = null
    debug("STARTING INDEX", this.name)
    const lastIndexOperations = await this.opLog.rangeGet({ reverse: true, limit: 1 })
    const lastIndexOperation = lastIndexOperations[0]
    let lastUpdateTimestamp = 0
    const recreateFromSources = this.forceRecreate || !lastIndexOperation
    this.forceRecreate = false
    if(recreateFromSources) { // Create Index from scratch
      //console.log("RECREATING INDEX", this.name)
      let indexCreateTimestamp = Date.now()
      this.state = INDEX_CREATING
      this.lastPhase = 'creating'
      let timeCounter = 0
      const startReader = new queryGet.QueryReader(this.database, () => (''+(++timeCounter)).padStart(16, '0'),
          (sourceType, sourceName) => this.addSource(sourceType, sourceName))
      await this.codeFunction(startReader, this.writer)
      lastUpdateTimestamp = indexCreateTimestamp - 1000 // one second overlay
      await this.opLogWritter({
        type: 'indexed'
      })
    } else {
      lastUpdateTimestamp = lastIndexOperation.timestamp - 1000 // one second overlap
      //console.log("UPDATING INDEX", this.name, "FROM", lastUpdateTimestamp)
      this.state = INDEX_UPDATING
      this.lastPhase = 'updating'
    }
    const lastUpdateKey = ((''+lastUpdateTimestamp).padStart(16, '0'))+':'
    //console.log("INDEX SYNC FROM", lastUpdateKey)
    this.reader = new OpLogReader(this.database, lastUpdateKey,
        (sourceType, sourceName) => this.addSource(sourceType, sourceName),
        this.name)
    let codePromise
    codePromise = this.codeFunction(this.reader, this.writer)
    //console.log("READING!")
    await this.reader.readMore()
    debug("WAITING FOR CODE!", this.name)
    await codePromise
    this.state = INDEX_READY
    this.lastPhase = null
    this.needsFullRebuild = false
    this.sleepError = null
    this.lastSleepLogKey = null
    const startTime = Date.now()
    debug("INDEX STARTED!", this.name)
    await this.opLog.put({
      id: ((''+startTime).padStart(16, '0'))+':000000',
      timestamp: startTime,
      operation: {
        type: 'indexed'
      }
    })
    this.notifyIndexState('ready', { error: null, failedOn: null, phase: null, needsFullRebuild: false })
    if(this.activity) this.activity.clearError()
    debug("STARTED INDEX", this.name, "IN DATABASE", this.database.name)
  }
  async waitUntilIdle() {
    const reader = this.reader
    if(reader) {
      while(reader.readingMore) {
        await new Promise(resolve => setTimeout(resolve, 5))
      }
    }
    if(this.atomicWriter?.drain) await this.atomicWriter.drain()
  }
  async deleteIndex() {
    this.closing = true
    if(this.startPromise) {
      try {
        await this.startPromise
      } catch(startError) {
        // Index may have failed to start; still drop its stores.
      }
    }
    const reader = this.reader
    if(reader) {
      try {
        reader.dispose()
      } catch(disposeError) {
        // ignore
      }
    }
    await this.waitUntilIdle()
    this.reader = null
    await this.deleteTable()
  }
  addSource(sourceType, sourceName) {
    const config = JSON.parse(JSON.stringify(this.configObservable.value))
    if(!config.sources) config.sources = []
    const existingSourceInfo = config.sources.find(({type, name}) => type === sourceType && name === sourceName )
    if(!existingSourceInfo) {
      const newSourceInfo = { type: sourceType, name: sourceName }
      config.sources.push(newSourceInfo)
      debug("NEW INDEX", this.name, "SOURCE DETECTED", sourceType, sourceName)
      this.configObservable.set(config)
      this.database.config.indexes[this.name] = config
      this.database.handleConfigUpdated()
    }
    if(this.database.onIndexDependency) {
      this.database.onIndexDependency(config.uid, this.name, sourceType, sourceName)
    }
  }
}

export { INDEX_CREATING, INDEX_UPDATING, INDEX_READY, INDEX_SLEEPING }
export default Index
