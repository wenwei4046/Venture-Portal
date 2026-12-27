import { describe, expect, it } from 'vitest'
import { buddyFromRow } from './buddy/data'
import { calledName } from './called'
import { homesOf } from './home/room'
import { personName } from './outlets-of'

// The user, 27 Dec 2026, of his live test: "人名 NI Ker、Yee RU、Wei EN 大小写错". People keeps a name in capitals, and two letters of it
// stood big whatever they were.
describe('a person’s name, as Marketing writes it', () => {
  it('two letters said as a word are written as one', () => {
    expect(['NI KER', 'YEE RU', 'WEI EN', 'LI SEAN', 'NG WEI SIANG', 'WU AH LEK', 'TAN YI', 'AU YONG', 'OOI ER WEI', 'KHO WEI JIE'].map(calledName))
      .toEqual(['Ni Ker', 'Yee Ru', 'Wei En', 'Li Sean', 'Ng Wei Siang', 'Wu Ah Lek', 'Tan Yi', 'Au Yong', 'Ooi Er Wei', 'Kho Wei Jie'])
  })
  it('initials stay as they are typed', () => {
    expect(['KL', 'CK TAN', 'JJ LIN', 'AJ', 'LIM KC', 'TJ NG', 'LEE K', 'HR'].map(calledName)).toEqual(['KL', 'CK Tan', 'JJ Lin', 'AJ', 'Lim KC', 'TJ Ng', 'Lee K', 'HR'])
  })
  it('one written its own way stays as it is; a word begins after a hyphen, an apostrophe, a bracket', () => {
    expect(['Mei Ling', 'Ni KER', 'McKenzie', 'mei', 'NUR-AISYAH', 'O’NEIL', "D'CRUZ", 'KUMAR A/L SIVA', 'TAN AH KOW @ JACK', 'LIM (NIC)', '陈伟 TAN'].map(calledName))
      .toEqual(['Mei Ling', 'Ni Ker', 'McKenzie', 'mei', 'Nur-Aisyah', 'O’Neil', "D'Cruz", 'Kumar A/L Siva', 'Tan Ah Kow @ Jack', 'Lim (Nic)', '陈伟 Tan'])
    expect([calledName('  NI   KER '), calledName(''), calledName('–')]).toEqual(['Ni Ker', '', '–'])
  })
  // Each of these wrote it for itself: "Ni ker" in the Park and the team chat, "Ck Tan" among the salespeople.
  it('is one writer for the homes, the buddies and the salespeople too', () => {
    expect(homesOf({ me: { first: 'NI KER' }, people: [{ staff: 's1', first: 'YEE RU' }] })).toMatchObject({ me: { first: 'Ni Ker' }, people: [{ first: 'Yee Ru' }] })
    expect(buddyFromRow({ first: 'WEI EN' }).first).toBe('Wei En')
    expect(['CK TAN', 'ck tan', 'mei lin', 'LI SEAN'].map(personName)).toEqual(['CK Tan', 'CK Tan', 'Mei Lin', 'Li Sean'])
  })
})
