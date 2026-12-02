// Keep compatibility local to the garden; never patch shared JS globals.
export function recordFromPairs(pairs) {
 const record = {}
 for (const [key,value] of pairs) Object.defineProperty(record,key,{value,writable:true,enumerable:true,configurable:true})
 return record
}
