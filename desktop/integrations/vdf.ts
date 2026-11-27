export interface Vdf {
  [key: string]: string | Vdf
}
export function parseVdf(source: string): Vdf {
  const tokens =
    source
      .match(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|[{}]|[^\s{}"]+/g)
      ?.filter((t) => !t.startsWith('//')) ?? []
  let i = 0
  const unquote = (t: string) =>
    t.startsWith('"') ? t.slice(1, -1).replace(/\\(["\\])/g, '$1') : t
  function object(depth: number): Vdf {
    if (depth > 32) throw new Error('invalid-vdf')
    const result: Vdf = Object.create(null)
    while (i < tokens.length) {
      const key = tokens[i++]
      if (key === '}' && depth) return result
      const value = tokens[i++]
      if (!value || key === '{' || key === '}' || value === '}')
        throw new Error('invalid-vdf')
      result[unquote(key).toLowerCase()] =
        value === '{' ? object(depth + 1) : unquote(value)
    }
    if (depth) throw new Error('invalid-vdf')
    return result
  }
  return object(0)
}
