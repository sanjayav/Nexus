import { chapterRepeatsTitle } from './present'

describe('chapterRepeatsTitle', () => {
  it('sees through Latin numbering', () => {
    expect(chapterRepeatsTitle('1. About this report', ['About this report'])).toBe(true)
    expect(chapterRepeatsTitle('3．Our organisation', ['Our organisation'])).toBe(true)
  })

  it('sees through Chinese ordinals with their separator', () => {
    expect(chapterRepeatsTitle('一、关于本报告', ['关于本报告'])).toBe(true)
    expect(chapterRepeatsTitle('十二、商业行为', ['商业行为'])).toBe(true)
  })

  it('keeps a title that merely starts with a numeral character', () => {
    expect(chapterRepeatsTitle('一、一体化管理', ['一体化管理'])).toBe(true)
    expect(chapterRepeatsTitle('一体化管理', ['体化管理'])).toBe(false)
  })

  it('is false for a chapter with several sections or a different title', () => {
    expect(chapterRepeatsTitle('6. Climate', ['Governance', 'Strategy'])).toBe(false)
    expect(chapterRepeatsTitle('四、可持续发展治理', ['治理架构与董事会声明'])).toBe(false)
  })
})
