import {expect,test} from 'vitest'
import {parseTable,readFile} from '../features/accounts/import'
import {csv,workbook} from './spreadsheet'

test('쉼표와 따옴표·개행을 보존하고 수식으로 읽힐 수 있는 텍스트를 구분한다',() => {
  const input = ['메모, "표시"\n다음 줄','=1+1','   +2','\t-3','＠이름','@이름',-500]
  const {text,omitted} = csv([input])
  expect(omitted).toBe(0)
  expect(parseTable(text)[0]).toEqual([input[0],"'=1+1","'   +2","'\t-3","'＠이름","'@이름",'-500'])
})

test('제어 문자가 있는 셀은 빈칸으로 대체하고 누락 수를 반환한다',() => {
  const {text,omitted} = csv([['표시','가\u0000나']])
  expect(omitted).toBe(1)
  expect(parseTable(text)).toEqual([['표시','']])
})

test('엑셀에서 식처럼 보이는 문자열과 구매자 번호의 앞자리 0을 유지한다',async () => {
  const rows = [['번호','메모','금액'],['00127','=1+1',-500]]
  const file = new File([await workbook(rows)],'test.xlsx')
  expect(await readFile(file)).toEqual([rows[0],['00127','=1+1','-500']])
})
