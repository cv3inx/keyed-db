import { IKeyedDB, Identifiable, Comparable, PaginationMode } from "./Types"

interface TreeNode<T, K> {
  key: K
  value: T
  prio: number
  left: TreeNode<T, K> | null
  right: TreeNode<T, K> | null
  size: number
}

const size = <T, K>(node: TreeNode<T, K> | null) => node ? node.size : 0

const update = <T, K>(node: TreeNode<T, K>) => {
  node.size = 1 + size(node.left) + size(node.right)
}

const rotateRight = <T, K>(node: TreeNode<T, K>) => {
  const left = node.left!
  node.left = left.right
  left.right = node
  update(node)
  update(left)
  return left
}

const rotateLeft = <T, K>(node: TreeNode<T, K>) => {
  const right = node.right!
  node.right = right.left
  right.left = node
  update(node)
  update(right)
  return right
}

const insertNode = <T, K>(root: TreeNode<T, K> | null, node: TreeNode<T, K>, compare: (a: K, b: K) => number): TreeNode<T, K> => {
  if (!root) return node
  if (compare(node.key, root.key) < 0) {
    root.left = insertNode(root.left, node, compare)
    if (root.left.prio < root.prio) root = rotateRight(root)
  } else {
    root.right = insertNode(root.right, node, compare)
    if (root.right.prio < root.prio) root = rotateLeft(root)
  }
  update(root)
  return root
}

const mergeNodes = <T, K>(a: TreeNode<T, K> | null, b: TreeNode<T, K> | null): TreeNode<T, K> | null => {
  if (!a) return b
  if (!b) return a
  if (a.prio < b.prio) {
    a.right = mergeNodes(a.right, b)
    update(a)
    return a
  }
  b.left = mergeNodes(a, b.left)
  update(b)
  return b
}

const removeNode = <T, K>(root: TreeNode<T, K> | null, key: K, compare: (a: K, b: K) => number): TreeNode<T, K> | null => {
  if (!root) return null
  const cmp = compare(key, root.key)
  if (cmp < 0) root.left = removeNode(root.left, key, compare)
  else if (cmp > 0) root.right = removeNode(root.right, key, compare)
  else return mergeNodes(root.left, root.right)
  update(root)
  return root
}

const findNode = <T, K>(root: TreeNode<T, K> | null, key: K, compare: (a: K, b: K) => number) => {
  while (root) {
    const cmp = compare(key, root.key)
    if (cmp === 0) return root
    root = cmp < 0 ? root.left : root.right
  }
  return null
}

const rankOf = <T, K>(root: TreeNode<T, K> | null, key: K, compare: (a: K, b: K) => number) => {
  let rank = 0
  while (root) {
    if (compare(key, root.key) <= 0) root = root.left
    else {
      rank += size(root.left) + 1
      root = root.right
    }
  }
  return rank
}

const selectNode = <T, K>(root: TreeNode<T, K> | null, index: number): TreeNode<T, K> | null => {
  while (root) {
    const leftSize = size(root.left)
    if (index < leftSize) root = root.left
    else if (index > leftSize) {
      index -= leftSize + 1
      root = root.right
    } else return root
  }
  return null
}

const firstNode = <T, K>(root: TreeNode<T, K>) => {
  while (root.left) root = root.left
  return root
}

const lastNode = <T, K>(root: TreeNode<T, K>) => {
  while (root.right) root = root.right
  return root
}

const toArray = <T, K>(root: TreeNode<T, K> | null) => {
  const out: T[] = []
  const stack: TreeNode<T, K>[] = []
  let node = root
  while (node || stack.length) {
    while (node) {
      stack.push(node)
      node = node.left
    }
    node = stack.pop()!
    out.push(node.value)
    node = node.right
  }
  return out
}

export default class KeyedDB<T, K> implements IKeyedDB<T, K> {
  private root: TreeNode<T, K> | null
  private dict: Map<string, TreeNode<T, K>>
  /* Order values */
  private key: Comparable<T, K>
  /* Identify values */
  private idGetter: (v: T) => string
  private compare: (a: K, b: K) => number
  private cached: T[] | null
  /**
   * @param key Return the unique key used to sort items
   * @param id The unique ID for the items
   */
  constructor(key: Comparable<T, K>, id?: Identifiable<T>) {
    this.key = key
    this.idGetter = id || (v => String(this.key.key(v)))
    this.compare = (a, b) => this.key.compare(a, b)
    this.root = null
    this.dict = new Map()
    this.cached = null
  }
  get length() {
    return size(this.root)
  }
  get first(): T {
    return this.root ? firstNode(this.root).value : undefined as unknown as T
  }
  get last(): T {
    return this.root ? lastNode(this.root).value : undefined as unknown as T
  }
  toJSON() {
    return this.all()
  }
  /**
   * Inserts items into the DB in klogN time.
   * Where k is the number of items being inserted.
   * @param values
   */
  insert(...values: T[]) {
    values.forEach(v => this._insertSingle(v))
  }
  /**
   * Upserts items into the DB in 2klogN time.
   * Where k is the number of items being inserted.
   *
   * If a duplicate is found, it is deleted first and then the new one is inserted
   * @param values
   * @returns list of updated values
   */
  upsert(...values: T[]) {
    const updates: T[] = []
    values.forEach(v => {
      if (v === null || v === undefined) return

      const id = this.idGetter(v)
      const existing = this.dict.get(id)
      if (existing) {
        const oldKey = existing.key
        const oldValue = existing.value
        this._removeNode(existing)
        try {
          this._insertSingle(v)
        } catch (e) {
          // restore the old value so a failed upsert never loses data
          this._add(oldKey, oldValue, id)
          throw e
        }
        updates.push(v)
      } else {
        this._insertSingle(v)
      }
    })
    return updates
  }
  /**
   * Inserts items only if they are not present in the DB
   * @param values
   * @returns list of all the inserted values
   */
  insertIfAbsent(...values: T[]) {
    const insertions: T[] = []
    values.forEach(v => {
      if (v === null || v === undefined) return
      // if ID is present
      if (this.dict.has(this.idGetter(v))) return
      // if key is present
      if (findNode(this.root, this.key.key(v), this.compare)) return
      this._insertSingle(v)
      insertions.push(v)
    })
    return insertions
  }
  /**
   * Deletes an item indexed by the ID
   * @param id
   * @param assertPresent
   */
  deleteById(id: string, assertPresent: boolean = true) {
    const node = this.dict.get(id)
    if (!node) {
      if (assertPresent) throw new Error(`Value not found`)
      else return
    }
    return this._removeNode(node)
  }
  delete(value: T) {
    const node = findNode(this.root, this.key.key(value), this.compare)
    if (!node) return null
    return this._removeNode(node)
  }
  slice(start?: number, end?: number) {
    const length = this.length
    const from = start === undefined ? 0 : start < 0 ? Math.max(length + start, 0) : Math.min(start, length)
    const to = end === undefined ? length : end < 0 ? Math.max(length + end, 0) : Math.min(end, length)
    const db = new KeyedDB (this.key, this.idGetter)
    if (from < to) this.walkRange (from, to, value => {
      db._insertSingle(value)
      return true
    })
    return db
  }
  /** Clears the DB */
  clear() {
    this.root = null
    this.dict = new Map()
    this.cached = null
  }
  get(id: string) {
    return this.dict.get(id)?.value as T
  }
  all() {
    if (!this.cached) this.cached = toArray(this.root)
    return this.cached
  }
  /**
   * Updates a value specified by the ID
   * and adjusts its position in the DB after an update if required
   * @param id
   * @param update
   */
  update(id: string, update: (value: T) => void) {
    const node = this.dict.get(id)
    if (!node) return

    const oldKey = node.key
    update(node.value)
    const newKey = this.key.key(node.value)
    const newId = this.idGetter(node.value)
    if (newId !== id && this.dict.has(newId)) throw new Error('duplicate ID being inserted: ' + newId)

    if (this.compare(newKey, oldKey) !== 0) {
      if (findNode(this.root, newKey, this.compare)) throw new Error(`duplicate key: ${newKey}`)
      this.root = removeNode(this.root, oldKey, this.compare)
      this.dict.delete(id)
      this._add(newKey, node.value, newId)
      return 2
    }

    node.key = newKey
    if (newId !== id) {
      this.dict.delete(id)
      this.dict.set(newId, node)
    }
    this.cached = null
    return 1
  }
  /**
   * @deprecated see `update`
   */
  updateKey(value: T, update: (value: T) => void) {
    return this.update(this.idGetter(value), update)
  }
  filter(predicate: (value: T, index: number) => boolean) {
    const db = new KeyedDB (this.key, this.idGetter)
    this.walkRange (0, this.length, (value, index) => {
      if (predicate(value, index)) db._insertSingle(value)
      return true
    })
    return db
  }
  /**
   * Get the values of the data in a paginated manner
   * @param value the value itself beyond which the content is to be retreived
   * @param limit max number of items to retreive
   * @param predicate optional filter
   * @param mode whether to get the content `before` the cursor or `after` the cursor; default=`after`
   */
  paginatedByValue(value: T | null, limit: number, predicate?: (value: T, index: number) => boolean, mode: PaginationMode = 'after') {
    return this.paginated (value === null || value === undefined ? null : this.key.key(value), limit, predicate, mode)
  }
  /**
   * Get the values of the data in a paginated manner
   * @param cursor the cursor beyond which the content is to be retreived
   * @param limit max number of items to retreive
   * @param predicate optional filter
   * @param mode whether to get the content `before` the cursor or `after` the cursor; default=`after`
   */
  paginated(cursor: K | null, limit: number, predicate?: (value: T, index: number) => boolean, mode: PaginationMode = 'after') {
    let index = mode === 'after' ? 0 : this.length
    if (cursor !== null && typeof cursor !== 'undefined') {
      index = rankOf (this.root, cursor, this.compare)
      const node = index < this.length && selectNode (this.root, index)
      if (node && this.compare(node.key, cursor) === 0) index += (mode === 'after' ? 1 : 0)
    }
    return mode === 'after'
      ? this.collectAfter (index, limit, predicate)
      : this.collectBefore (index, limit, predicate)
  }
  private collectAfter (start: number, limit: number, predicate?: (value: T, index: number) => boolean) {
    limit = Math.floor(limit)
    const arr: T[] = []
    if (limit <= 0) return arr
    this.walkRange (start, Infinity, (value, index) => {
      if (!predicate || predicate(value, index)) {
        arr.push(value)
        if (arr.length >= limit) return false
      }
      return true
    })
    return arr
  }
  private collectBefore (start: number, limit: number, predicate?: (value: T, index: number) => boolean) {
    limit = Math.floor(limit)
    const arr: T[] = []
    if (limit <= 0) return arr
    if (!predicate) {
      for (let i = Math.min(start, this.length) - 1; i >= 0 && arr.length < limit; i--) {
        arr.push(selectNode (this.root, i)!.value)
      }
      return arr.reverse()
    }
    // keep only the last `limit` matches of the prefix
    this.walkRange (0, Math.min(start, this.length), (value, index) => {
      if (predicate(value, index)) {
        arr.push(value)
        if (arr.length > limit) arr.shift()
      }
      return true
    })
    return arr
  }
  /** Visits the values ranked in [start, end) in order, pruning subtrees outside the range. */
  private walkRange (start: number, end: number, visit: (value: T, index: number) => boolean) {
    let count = 0
    const walk = (node: TreeNode<T, K> | null): boolean => {
      if (!node || count >= end) return true
      if (count + node.size <= start) {
        count += node.size
        return true
      }
      const leftSize = size(node.left)
      if (count + leftSize <= start) count += leftSize
      else if (!walk(node.left)) return false
      if (count >= start && count < end && !visit(node.value, count)) return false
      count++
      return walk(node.right)
    }
    walk(this.root)
  }
  private _add (key: K, value: T, id: string) {
    const node: TreeNode<T, K> = {
      key, value,
      prio: Math.random(),
      left: null,
      right: null,
      size: 1
    }
    this.root = insertNode (this.root, node, this.compare)
    this.dict.set(id, node)
    this.cached = null
  }
  private _insertSingle(value: T) {
    if (value === null || value === undefined) throw new Error ('falsey value')

    const valueID = this.idGetter(value)
    if (this.dict.has(valueID)) {
        throw new Error('duplicate ID being inserted: ' + valueID)
    }

    const valueKey = this.key.key(value)
    const existing = findNode (this.root, valueKey, this.compare)
    if (existing) {
      throw new Error(`duplicate key: ${valueKey}, of inserting: ${valueID}, present: ${this.idGetter(existing.value)}`)
    }

    this._add (valueKey, value, valueID)
  }
  private _removeNode (node: TreeNode<T, K>) {
    this.root = removeNode (this.root, node.key, this.compare)
    this.dict.delete (this.idGetter(node.value))
    this.cached = null
    return node.value
  }
  *[Symbol.iterator](): Iterator<T> {
    const stack: TreeNode<T, K>[] = []
    let node = this.root
    while (node || stack.length) {
      while (node) {
        stack.push(node)
        node = node.left
      }
      node = stack.pop()!
      yield node.value
      node = node.right
    }
  }
}
