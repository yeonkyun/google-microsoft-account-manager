import { parse } from 'papaparse'
import { type Account, fields } from './model'

export type ImportRow = Pick<Account, typeof fields[number][0]> & { id: number }
export type Preview = ImportRow & { status: string }

export function parseTable(value: string) {
  const delimiter = value.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ','
  const { data, errors } = parse<string[]>(value, { delimiter })
  if (errors.length) throw new Error('따옴표와 열 구분을 확인하세요.')
  return data
}

export async function readFile(file: File) {
  if (file.size > 5 * 1024 * 1024) throw new Error('5 MB 이하 파일을 선택하세요.')
  if (/\.csv$/i.test(file.name)) return parseTable(await file.text())
  if (!/\.xlsx$/i.test(file.name)) throw new Error('XLSX 또는 CSV 파일을 선택하세요.')
  const { readSheet } = await import('read-excel-file/browser')
  const sheet = await readSheet(file)
  return sheet.map(row => row.map(value => String(value ?? '')))
}

export function mapAccounts(table: string[][], mapping: number[], header: boolean) {
  const indexes = mapping.filter(index => index >= 0)
  if (!(mapping[0] >= 0) || new Set(indexes).size !== indexes.length) throw new Error('계정 이메일을 지정하고 각 열을 한 번만 선택하세요.')
  const rows: ImportRow[] = []
  table.forEach((cells, index) => {
    if ((header && !index) || !cells.some(value => value.trim())) return
    const row: ImportRow = { id: index + 1, email: '' }
    fields.forEach(([key], i) => {
      const value = cells[mapping[i]]?.trim()
      if (value) row[key] = value
    })
    rows.push(row)
  })
  if (!rows.length) throw new Error('가져올 행이 없습니다.')
  return rows
}
