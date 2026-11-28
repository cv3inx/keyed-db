"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const size = (node) => node ? node.size : 0;
const update = (node) => {
    node.size = 1 + size(node.left) + size(node.right);
};
const rotateRight = (node) => {
    const left = node.left;
    node.left = left.right;
    left.right = node;
    update(node);
    update(left);
    return left;
};
const rotateLeft = (node) => {
    const right = node.right;
    node.right = right.left;
    right.left = node;
    update(node);
    update(right);
    return right;
};
const insertNode = (root, node, compare) => {
    if (!root)
        return node;
    if (compare(node.key, root.key) < 0) {
        root.left = insertNode(root.left, node, compare);
        if (root.left.prio < root.prio)
            root = rotateRight(root);
    }
    else {
        root.right = insertNode(root.right, node, compare);
        if (root.right.prio < root.prio)
            root = rotateLeft(root);
    }
    update(root);
    return root;
};
const mergeNodes = (a, b) => {
    if (!a)
        return b;
    if (!b)
        return a;
    if (a.prio < b.prio) {
        a.right = mergeNodes(a.right, b);
        update(a);
        return a;
    }
    b.left = mergeNodes(a, b.left);
    update(b);
    return b;
};
const removeNode = (root, key, compare) => {
    if (!root)
        return null;
    const cmp = compare(key, root.key);
    if (cmp < 0)
        root.left = removeNode(root.left, key, compare);
    else if (cmp > 0)
        root.right = removeNode(root.right, key, compare);
    else
        return mergeNodes(root.left, root.right);
    update(root);
    return root;
};
const findNode = (root, key, compare) => {
    while (root) {
        const cmp = compare(key, root.key);
        if (cmp === 0)
            return root;
        root = cmp < 0 ? root.left : root.right;
    }
    return null;
};
const lowerBound = (arr, key, keyOf, compare) => {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (compare(keyOf(arr[mid]), key) < 0)
            lo = mid + 1;
        else
            hi = mid;
    }
    return lo;
};
const locate = (root, key, compare) => {
    let rank = 0;
    while (root) {
        const cmp = compare(key, root.key);
        if (cmp === 0)
            return [rank + size(root.left), true];
        if (cmp < 0)
            root = root.left;
        else {
            rank += size(root.left) + 1;
            root = root.right;
        }
    }
    return [rank, false];
};
const firstNode = (root) => {
    while (root.left)
        root = root.left;
    return root;
};
const lastNode = (root) => {
    while (root.right)
        root = root.right;
    return root;
};
const toArray = (root) => {
    const out = [];
    const stack = [];
    let node = root;
    while (node || stack.length) {
        while (node) {
            stack.push(node);
            node = node.left;
        }
        node = stack.pop();
        out.push(node.value);
        node = node.right;
    }
    return out;
};
class KeyedDB {
    /**
     * @param key Return the unique key used to sort items
     * @param id The unique ID for the items
     */
    constructor(key, id) {
        this.key = key;
        this.idGetter = id || (v => String(this.key.key(v)));
        this.compare = (a, b) => this.key.compare(a, b);
        this.root = null;
        this.dict = Object.create(null);
        this.cached = null;
        this.reads = 0;
    }
    get length() {
        return size(this.root);
    }
    get first() {
        return this.root ? firstNode(this.root).value : undefined;
    }
    get last() {
        return this.root ? lastNode(this.root).value : undefined;
    }
    toJSON() {
        return this.all();
    }
    /**
     * Inserts items into the DB in klogN time.
     * Where k is the number of items being inserted.
     * @param values
     */
    insert(...values) {
        values.forEach(v => this._insertSingle(v));
    }
    /**
     * Upserts items into the DB in 2klogN time.
     * Where k is the number of items being inserted.
     *
     * If a duplicate is found, it is deleted first and then the new one is inserted
     * @param values
     * @returns list of updated values
     */
    upsert(...values) {
        const updates = [];
        values.forEach(v => {
            if (v === null || v === undefined)
                return;
            const id = this.idGetter(v);
            const existing = this.dict[id];
            if (existing) {
                const oldKey = existing.key;
                const oldValue = existing.value;
                this._removeNode(existing);
                try {
                    this._insertSingle(v);
                }
                catch (e) {
                    // restore the old value so a failed upsert never loses data
                    this._add(oldKey, oldValue, id);
                    throw e;
                }
                updates.push(v);
            }
            else {
                this._insertSingle(v);
            }
        });
        return updates;
    }
    /**
     * Inserts items only if they are not present in the DB
     * @param values
     * @returns list of all the inserted values
     */
    insertIfAbsent(...values) {
        const insertions = [];
        values.forEach(v => {
            if (v === null || v === undefined)
                return;
            // if ID is present
            const existing = this.dict[this.idGetter(v)];
            if (existing)
                return;
            // if key is present
            if (findNode(this.root, this.key.key(v), this.compare))
                return;
            this._insertSingle(v);
            insertions.push(v);
        });
        return insertions;
    }
    /**
     * Deletes an item indexed by the ID
     * @param id
     * @param assertPresent
     */
    deleteById(id, assertPresent = true) {
        const node = this.dict[id];
        if (!node) {
            if (assertPresent)
                throw new Error(`Value not found`);
            else
                return;
        }
        return this._removeNode(node);
    }
    delete(value) {
        const node = findNode(this.root, this.key.key(value), this.compare);
        if (!node)
            return null;
        return this._removeNode(node);
    }
    slice(start, end) {
        const length = this.length;
        const from = start === undefined ? 0 : start < 0 ? Math.max(length + start, 0) : Math.min(start, length);
        const to = end === undefined ? length : end < 0 ? Math.max(length + end, 0) : Math.min(end, length);
        const db = new KeyedDB(this.key, this.idGetter);
        if (from < to)
            this.walkRange(from, to, value => {
                db._insertSingle(value);
                return true;
            });
        return db;
    }
    /** Clears the DB */
    clear() {
        this.root = null;
        this.dict = Object.create(null);
        this.cached = null;
        this.reads = 0;
    }
    get(id) {
        const node = this.dict[id];
        return node ? node.value : undefined;
    }
    all() {
        if (!this.cached)
            this.cached = toArray(this.root);
        return this.cached;
    }
    /**
     * Updates a value specified by the ID
     * and adjusts its position in the DB after an update if required
     * @param id
     * @param update
     */
    update(id, update) {
        const node = this.dict[id];
        if (!node)
            return;
        const oldKey = node.key;
        update(node.value);
        const newKey = this.key.key(node.value);
        const newId = this.idGetter(node.value);
        if (newId !== id && this.dict[newId])
            throw new Error('duplicate ID being inserted: ' + newId);
        if (this.compare(newKey, oldKey) !== 0) {
            if (findNode(this.root, newKey, this.compare))
                throw new Error(`duplicate key: ${newKey}`);
            this.root = removeNode(this.root, oldKey, this.compare);
            delete this.dict[id];
            this._add(newKey, node.value, newId);
            return 2;
        }
        node.key = newKey;
        if (newId !== id) {
            delete this.dict[id];
            this.dict[newId] = node;
        }
        this.cached = null;
        this.reads = 0;
        return 1;
    }
    /**
     * @deprecated see `update`
     */
    updateKey(value, update) {
        return this.update(this.idGetter(value), update);
    }
    filter(predicate) {
        const db = new KeyedDB(this.key, this.idGetter);
        this.walkRange(0, this.length, (value, index) => {
            if (predicate(value, index))
                db._insertSingle(value);
            return true;
        });
        return db;
    }
    /**
     * Get the values of the data in a paginated manner
     * @param value the value itself beyond which the content is to be retreived
     * @param limit max number of items to retreive
     * @param predicate optional filter
     * @param mode whether to get the content `before` the cursor or `after` the cursor; default=`after`
     */
    paginatedByValue(value, limit, predicate, mode = 'after') {
        return this.paginated(value === null || value === undefined ? null : this.key.key(value), limit, predicate, mode);
    }
    /**
     * Get the values of the data in a paginated manner
     * @param cursor the cursor beyond which the content is to be retreived
     * @param limit max number of items to retreive
     * @param predicate optional filter
     * @param mode whether to get the content `before` the cursor or `after` the cursor; default=`after`
     */
    paginated(cursor, limit, predicate, mode = 'after') {
        // flat cache wins on read-heavy loads; build it lazily on the second read after a write
        if (!predicate) {
            if (!this.cached && this.reads > 0)
                this.cached = toArray(this.root);
            if (this.cached) {
                const arr = this.cached;
                let index = mode === 'after' ? 0 : arr.length;
                if (cursor !== null && typeof cursor !== 'undefined') {
                    index = lowerBound(arr, cursor, this.key.key, this.compare);
                    if (index < arr.length && this.compare(this.key.key(arr[index]), cursor) === 0) {
                        index += (mode === 'after' ? 1 : 0);
                    }
                }
                this.reads++;
                const count = Math.floor(limit);
                if (mode === 'after')
                    return arr.slice(index, index + count);
                return arr.slice(Math.max(index - count, 0), index);
            }
            this.reads++;
        }
        let index = mode === 'after' ? 0 : this.length;
        if (cursor !== null && typeof cursor !== 'undefined') {
            const located = locate(this.root, cursor, this.compare);
            index = located[0] + (located[1] && mode === 'after' ? 1 : 0);
        }
        return mode === 'after'
            ? this.collectAfter(index, limit, predicate)
            : this.collectBefore(index, limit, predicate);
    }
    collectAfter(start, limit, predicate) {
        limit = Math.floor(limit);
        const arr = [];
        if (limit <= 0 || start >= this.length)
            return arr;
        this.iterateFrom(start, true, (value, index) => {
            if (!predicate || predicate(value, index)) {
                arr.push(value);
                if (arr.length >= limit)
                    return false;
            }
            return true;
        });
        return arr;
    }
    collectBefore(start, limit, predicate) {
        limit = Math.floor(limit);
        const arr = [];
        const from = Math.min(start, this.length) - 1;
        if (limit <= 0 || from < 0)
            return arr;
        this.iterateFrom(from, false, (value, index) => {
            if (!predicate || predicate(value, index)) {
                arr.push(value);
                if (arr.length >= limit)
                    return false;
            }
            return true;
        });
        return arr.reverse();
    }
    /** In-order traversal from a rank, forwards or backwards, without recursion. */
    iterateFrom(rank, forward, visit) {
        const stack = [];
        let node = this.root;
        let k = rank;
        while (node) {
            const leftSize = size(node.left);
            if (k < leftSize) {
                if (forward)
                    stack.push(node);
                node = node.left;
            }
            else if (k === leftSize) {
                stack.push(node);
                break;
            }
            else {
                if (!forward)
                    stack.push(node);
                k -= leftSize + 1;
                node = node.right;
            }
        }
        let index = rank;
        while (stack.length) {
            const current = stack.pop();
            if (!visit(current.value, index))
                return;
            index += forward ? 1 : -1;
            let next = forward ? current.right : current.left;
            while (next) {
                stack.push(next);
                next = forward ? next.left : next.right;
            }
        }
    }
    /** Visits the values ranked in [start, end) in order, pruning subtrees outside the range. */
    walkRange(start, end, visit) {
        let count = 0;
        const walk = (node) => {
            if (!node || count >= end)
                return true;
            if (count + node.size <= start) {
                count += node.size;
                return true;
            }
            const leftSize = size(node.left);
            if (count + leftSize <= start)
                count += leftSize;
            else if (!walk(node.left))
                return false;
            if (count >= start && count < end && !visit(node.value, count))
                return false;
            count++;
            return walk(node.right);
        };
        walk(this.root);
    }
    _add(key, value, id) {
        const node = {
            key, value,
            prio: Math.random(),
            left: null,
            right: null,
            size: 1
        };
        this.root = insertNode(this.root, node, this.compare);
        this.dict[id] = node;
        this.cached = null;
        this.reads = 0;
    }
    _insertSingle(value) {
        if (value === null || value === undefined)
            throw new Error('falsey value');
        const valueID = this.idGetter(value);
        if (this.dict[valueID]) {
            throw new Error('duplicate ID being inserted: ' + valueID);
        }
        const valueKey = this.key.key(value);
        const existing = findNode(this.root, valueKey, this.compare);
        if (existing) {
            throw new Error(`duplicate key: ${valueKey}, of inserting: ${valueID}, present: ${this.idGetter(existing.value)}`);
        }
        this._add(valueKey, value, valueID);
    }
    _removeNode(node) {
        this.root = removeNode(this.root, node.key, this.compare);
        delete this.dict[this.idGetter(node.value)];
        this.cached = null;
        this.reads = 0;
        return node.value;
    }
    *[Symbol.iterator]() {
        const stack = [];
        let node = this.root;
        while (node || stack.length) {
            while (node) {
                stack.push(node);
                node = node.left;
            }
            node = stack.pop();
            yield node.value;
            node = node.right;
        }
    }
}
exports.default = KeyedDB;
