
export interface IndexDefinitionSpecification {
  name: string
  property: string | string[]
  function: (...args: any[]) => any
  parameters: Record<string, any>
  storage: any
  multi: boolean,
  sourceName?: string,
}

class IndexDefinition<T extends IndexDefinitionSpecification> {
  serviceName: string
  [key: string]: any

  constructor(definition: T, serviceName: string) {
    this.serviceName = serviceName
    this.properties = {}
    // @ts-ignore
    for(let key in definition) this[key] = definition[key]
  }

  toJSON() {
    return {
      ... this,
      function: `${this.function}`
    }
  }

  computeChanges( oldIndexParam ) {
    let oldIndex = JSON.parse(JSON.stringify(oldIndexParam))
    oldIndex.indexes = oldIndex.indexes || {}
    let changes: Record<string, any>[] = []
    const functionChanged = oldIndex.function !== `${this.function}`
    const parametersChanged =
      JSON.stringify(oldIndex.parameters || {}) !== JSON.stringify(this.parameters || {})
    const oldStorage = oldIndex.storage || {}
    const newStorage = this.storage || {}
    const storageChanged = JSON.stringify(oldStorage) !== JSON.stringify(newStorage)
    if(functionChanged || parametersChanged || storageChanged) {
      changes.push({ operation: "deleteIndex", name: this.name })
      changes.push({ operation: "createIndex", name: this.name, index: this.toJSON() })
    }
    if(oldIndex.search && !this.search) changes.push({ operation: "indexSearchDisabled", index: this.name })
    if(!oldIndex.search && this.search) changes.push({ operation: "indexSearchEnabled", index: this.name })
    if(oldIndex.search && this.search && JSON.stringify(oldIndex.search) !== JSON.stringify(this.search))
      changes.push({ operation: "indexSearchUpdated", index: this.name })

    return changes
  }


  $_toQueryDescription() {
    return `[Index ${this.serviceName}.${this.name}]`
  }
}

export default IndexDefinition
