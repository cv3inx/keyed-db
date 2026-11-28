import KeyedDB from './KeyedDB'
import assert from 'assert'
import { Comparable } from './Types';
import binarySearch from './BinarySearch';

const DATA_LENGTH = 20_000

function hashCode(s: string) {
    for(var i = 0, h = 0; i < s.length; i++)
        h = Math.imul(31, h) + s.charCodeAt(i) | 0;
    return h;
}
type ActivePhoneCall = {
    callStart: number
    from: string
    info?: any
}
const phoneCallKey: Comparable<ActivePhoneCall, number> = {
    key: (p: ActivePhoneCall) => p.callStart*1000 + (hashCode(p.from) % 1000),
    compare: (a, b) => a-b
} 
const phoneCallKeyStr: Comparable<ActivePhoneCall, string> = {
    key: (p: ActivePhoneCall) => p.callStart.toString() + p.from,
    compare: (a, b) => a.localeCompare (b)
}
const doSorted = (list: ActivePhoneCall[], key: Comparable<ActivePhoneCall, any>) => list.sort ((a, b) => (
    key.compare(key.key(a), key.key(b))
))
describe ('Binary Search Tests', () => {
    it ('should work with one item', () => {
        const array = [100]
    
        const index = binarySearch (array, item => 111-item)
        assert.strictEqual (index, 1)

        const index2 = binarySearch (array, item => 90-item)
        assert.strictEqual (index2, -1)
    })
    it ('should work', () => {
        const array = [1,2,3,4,5,10,16,91,240]
        
        const sIndex = Math.floor(Math.random ()*array.length)
        let index = binarySearch (array, item => array[sIndex]-item)
        
        let value = 70
        index = binarySearch (array, item => value-item)
        assert.strictEqual (index, array.length-2)

        value = 700
        index = binarySearch (array, item => value-item)
        assert.strictEqual (index, array.length)

        value = -1
        index = binarySearch (array, item => value-item)
        assert.strictEqual (index, -1)
    })
}) 

describe ('KeyedDB Test', () => {
    let data: ActivePhoneCall[]
    before (() => {
        data = [...Array(DATA_LENGTH)]
                .map ((_, i) => ({callStart: (Math.random()*10000 + 10000), from: `Jeff ${i}`}))
        
    })
    const correctlySortTest = (key: Comparable<ActivePhoneCall, any>) => {
        const db = new KeyedDB (key)
        
        data.forEach (v => db.insert(v))
        const sorted = doSorted([...data], key)
        for (let i = 0; i < sorted.length;i++) {
            assert.strictEqual (db.all()[i], sorted[i])
        }
    }
    it ('should be a correctly sorted DB', () => {
        correctlySortTest (phoneCallKey)
        correctlySortTest (phoneCallKeyStr)
    })
    it ('should reinsert correctly in the DB', () => {
        const db = new KeyedDB (phoneCallKey)
        data.forEach (v => db.insert(v))

        for(let i = 0; i < db.length*0.7;i++) {
            const itemIndex = Math.floor(Math.random()*data.length)
            // insert again as long as it's not the lowest one we've inserted
            data[itemIndex].callStart > 1000 && assert.strictEqual(
                db.updateKey (data[itemIndex], value => value.callStart = 1000 + i),
                2
            )
        }
        
        assert.strictEqual (db.first.callStart, 1000)
        assert.deepStrictEqual (db.all(), doSorted([...data], phoneCallKey))
    })
    const paginationTest = (predicate?: (call: ActivePhoneCall) => boolean) => {
        let content = data

        const db = new KeyedDB (phoneCallKey)
        content.forEach (v => db.insert(v))

        if (predicate) content = data.filter (predicate)

        let totalChats = []
        let prevChats = db.paginated (null, 25, predicate)
        
        while (prevChats.length > 0) {
            totalChats.push (...prevChats)
            if (prevChats.length < 2) break
            const cursor = (phoneCallKey.key(prevChats[prevChats.length-2])+phoneCallKey.key(prevChats[prevChats.length-1]))/2
            
            const newChats = db.paginated (cursor, 25, predicate)
            assert.deepStrictEqual (newChats[0], prevChats[prevChats.length-1])

            const newChats2 = db.paginatedByValue (newChats[0], 25, predicate)
            if (newChats2.length > 0) {
                assert.ok ( phoneCallKey.key(newChats2[0]) > phoneCallKey.key(prevChats[prevChats.length-1]))
            }
            prevChats = newChats2
        }
        assert.strictEqual (totalChats.length, content.length)
        let sorted = content.sort ((a, b) => phoneCallKey.key(a) - phoneCallKey.key(b))

        for (let i in totalChats) {
            assert.deepStrictEqual (totalChats[i], sorted[i], "failed at index " + i)
        }
    }
    const paginationTestBefore = (predicate?: (call: ActivePhoneCall) => boolean) => {
        let content = data

        const db = new KeyedDB (phoneCallKey)
        content.forEach (v => db.insert(v))

        if (predicate) content = data.filter (predicate)

        let totalChats = []
        let prevChats = db.paginatedByValue (null, 25, predicate, 'before')
        
        while (prevChats.length > 0) {
            totalChats.unshift (...prevChats)
            if (prevChats.length < 2) break
            const cursor = (phoneCallKey.key(prevChats[0])+phoneCallKey.key(prevChats[1]))/2
            
            const newChats = db.paginated (cursor, 25, predicate, 'before')
            assert.deepStrictEqual (newChats[newChats.length-1], prevChats[0])

            const newChats2 = db.paginatedByValue (newChats[newChats.length-1], 25, predicate, 'before')
            if (newChats2.length > 0) {
                assert.ok ( phoneCallKey.key(newChats2[0]) < phoneCallKey.key(prevChats[0]))
            }
            prevChats = newChats2
        }
        assert.strictEqual (totalChats.length, content.length)
        let sorted = content.sort ((a, b) => phoneCallKey.key(a) - phoneCallKey.key(b))

        for (let i in totalChats) {
            assert.deepStrictEqual (totalChats[i], sorted[i], "failed at index " + i)
        }
    }

    const paginationTestStr = (predicate?: (call: ActivePhoneCall) => boolean) => {
        let content = data

        const db = new KeyedDB (phoneCallKeyStr)
        db.insert(...content)

        if (predicate) content = data.filter (predicate)

        let totalChats = []
        let prevChats = db.paginated (null, 25, predicate)
        
        while (prevChats.length > 0) {
            totalChats.push (...prevChats)
            const newChats2 = db.paginatedByValue (prevChats[prevChats.length-1], 25, predicate)
            if (newChats2.length > 0) {
                assert.ok ( phoneCallKeyStr.compare(phoneCallKeyStr.key(newChats2[0]), phoneCallKeyStr.key(prevChats[prevChats.length-1])) )
            }
            prevChats = newChats2
        }
        assert.strictEqual (totalChats.length, content.length)
        let sorted = doSorted([...content], phoneCallKeyStr)

        for (let i in totalChats) {
            assert.deepStrictEqual (totalChats[i], sorted[i], "failed at index " + i)
        }
    }
    it ('should update values correctly', () => {
        let content = doSorted([...data], phoneCallKeyStr)
        const idx = content.length/2
        const db = new KeyedDB (phoneCallKeyStr)
        // insert half the values
        db.insert(...content.slice(idx))
        
        // test upsert
        content[idx] = { ...content[idx], info: 1234 }
        const [updated] = db.upsert(content[idx])
        assert.ok(db.first.info)
        assert.deepStrictEqual(updated, db.first)
        assert.deepStrictEqual(
            db.filter(item => phoneCallKeyStr.key(item) === phoneCallKeyStr.key(content[idx])).all(),
            [ content[idx] ]
        )
        assert.deepStrictEqual(
            db.upsert(content[0]),
            []
        )
        assert.deepStrictEqual(content[0], db.first)

        // test delete by id
        db.deleteById(phoneCallKeyStr.key(content[0]))
        assert.deepStrictEqual(content[idx], db.first)

        // test insert if absent
        content[idx] = { ...content[idx], info: 55 }
        db.insertIfAbsent(content[idx])
        assert.notDeepStrictEqual(content[idx], db.first)
        assert.strictEqual(1234, db.first.info)

        const [insertion0] = db.insertIfAbsent(content[idx-1])
        assert.ok(insertion0)
        assert.strictEqual(db.first, content[idx-1])
        assert.deepStrictEqual(insertion0, content[idx-1])

        const item = db.delete(content[idx+2])
        assert.ok(item)
        const [insertion] = db.insertIfAbsent(item)
        assert.deepStrictEqual(insertion, item)
    })
    it ('should paginate \'after\' correctly', () => {
        paginationTest ()
        paginationTest (call => call.callStart > 15000)
        paginationTest (call => call.callStart < 17000)
    })
    it ('should paginate \'after\' correctly with str', () => {
        paginationTestStr ()
        paginationTestStr (call => call.callStart > 15000)
        paginationTestStr (call => call.callStart < 17000)
    })
    it ('should paginate \'before\' correctly', () => {
        paginationTestBefore ()
        paginationTest (call => call.callStart > 15000)
        paginationTest (call => call.callStart < 17000)
    })
    
    it ('should serialize correctly', () => {
        const db = new KeyedDB (phoneCallKey)
        data.forEach (v => db.insert(v))

        assert.strictEqual (
            JSON.stringify(db),
            JSON.stringify(db.all())
        )
        assert.strictEqual (
            JSON.stringify(
                { db }
            ),
            JSON.stringify(
                { db: db.all() }
            )
        )
    })
    it('should iterate', () => {
        const db = new KeyedDB (phoneCallKey)
        data.forEach (v => db.insert(v))

        const result = []
        for (let item of db) {
            result.push(item)
        }
        assert.deepStrictEqual (result, data)
    })
})
describe ('Edge cases', () => {
    type Item = { id: string, k: number }
    const itemKey: Comparable<Item, number> = { key: v => v.k, compare: (a, b) => a-b }
    const make = () => new KeyedDB<Item, number>(itemKey, v => v.id)

    it ('should not crash paginating past the end or before the start', () => {
        const db = make()
        db.insert({id:'a',k:1},{id:'b',k:2})

        assert.deepStrictEqual(db.paginated(10, 5), [])
        assert.deepStrictEqual(db.paginated(10, 5, undefined, 'before'), [{id:'a',k:1},{id:'b',k:2}])
        assert.deepStrictEqual(db.paginated(0, 5), [{id:'a',k:1},{id:'b',k:2}])
        assert.deepStrictEqual(db.paginated(0, 5, undefined, 'before'), [])
        assert.deepStrictEqual(db.paginated(null, 0), [])
    })
    it ('should compare keys with the comparator', () => {
        type Dated = { id: string, at: Date }
        const db = new KeyedDB<Dated, Date>({ key: v => v.at, compare: (a,b) => a.getTime()-b.getTime() }, v => v.id)
        const t0 = new Date(1000), t1 = new Date(2000), t2 = new Date(3000)
        db.insert({id:'a',at:t0},{id:'b',at:t1},{id:'c',at:t2})

        assert.deepStrictEqual(db.insertIfAbsent({id:'d', at:new Date(1000)}), [])
        assert.deepStrictEqual(db.paginated(new Date(2000), 5).map(v => v.id), ['c'])
        assert.deepStrictEqual(db.paginated(new Date(2000), 5, undefined, 'before').map(v => v.id), ['a'])
        assert.deepStrictEqual(db.delete({id:'b', at:new Date(2000)}), {id:'b',at:t1})
        assert.deepStrictEqual(db.all().map(v => v.id), ['a','c'])
    })
    it ('should handle IDs that exist on Object.prototype', () => {
        const db = make()
        db.insert({id:'toString',k:1})
        assert.deepStrictEqual(db.get('toString'), {id:'toString',k:1})
        db.insert({id:'__proto__',k:2})
        assert.strictEqual(db.length, 2)
        assert.strictEqual(db.deleteById('constructor', false), undefined)
    })
    it ('should keep the old value when an upsert fails', () => {
        const db = make()
        db.insert({id:'a',k:1},{id:'b',k:2})

        assert.throws(() => db.upsert({id:'a',k:2}), /duplicate key/)
        assert.deepStrictEqual(db.get('a'), {id:'a',k:1})
        assert.deepStrictEqual(db.all().map(v => v.id), ['a','b'])
    })
    it ('should not leave a stale dict entry when deleting a key-equal clone', () => {
        const db = make()
        db.insert({id:'a',k:1})

        assert.deepStrictEqual(db.delete({id:'clone',k:1}), {id:'a',k:1})
        assert.strictEqual(db.get('a'), undefined)
        assert.strictEqual(db.length, 0)
    })
    it ('should paginate before with a predicate', () => {
        const db = make()
        for (let i = 0; i < 10; i++) db.insert({id:'i'+i,k:i})

        assert.deepStrictEqual(db.paginated(8, 2, v => v.k % 2 === 0, 'before').map(v => v.k), [4,6])
        assert.deepStrictEqual(db.paginated(9, 2, v => v.k % 2 === 0, 'before').map(v => v.k), [6,8])
    })
    it ('should reindex the ID when an update changes it', () => {
        const db = new KeyedDB<{k:string}, string>({ key: v => v.k, compare: (a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) })
        db.insert({k:'A'})

        assert.strictEqual(db.update('A', v => { v.k = 'a' }), 1)
        assert.deepStrictEqual(db.get('a'), {k:'a'})
        assert.strictEqual(db.get('A'), undefined)
    })
})
