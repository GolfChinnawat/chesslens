export function pgnHeader(value?: string | null) {
  const text = value?.trim()
  return text && !/^[?.]+$/.test(text) ? text : undefined
}
