export const csvCell = (v) => {
  if (typeof v === 'number') return String(v)
  let s = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return '"' + s.replace(/"/g, '""') + '"'
}

export const toCsv = (rows) =>
  '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')