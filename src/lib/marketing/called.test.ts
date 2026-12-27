import { describe, expect, it } from 'vitest'
import { buddyFromRow } from './buddy/data'
import { calledIn, calledName } from './called'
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
  // The review of #1385: a word began after every apostrophe, and two letters beside a hyphen were taken for initials.
  it('Malay and Arabic names: the word goes on after an apostrophe, and nothing beside a hyphen is initials', () => {
    const names = {
      "MAS'UD": "Mas'ud", "MU'AZ": "Mu'az", "SA'ADIAH BINTI ALI": "Sa'adiah Binti Ali", 'NUR’AIN': 'Nur’ain', 'AL-AMIN': 'Al-Amin', 'NUR AL-HUDA': 'Nur Al-Huda', 'ABD AS-SAMAD': 'Abd As-Samad',
      'AHMAD BIN OMAR': 'Ahmad Bin Omar', 'SIVA A/L KUMAR': 'Siva A/L Kumar', 'DEVI A/P RAJ': 'Devi A/P Raj', 'JOEY LY': 'Joey Ly', 'CHUA TZE UE': 'Chua Tze Ue', "T'NG WEI": "T'Ng Wei", 'WEI-EN': 'Wei-En',
    }
    expect(Object.keys(names).map(calledName)).toEqual(Object.values(names))
    expect(["mas'ud", 'al-amin'].map(personName)).toEqual(["Mas'ud", 'Al-Amin'])
  })
  it('one for another, and days between them; the PIC is no name', () => {
    expect(['SIA JOSIAH → KHO WEI JIE', '17 Dec → 21 DEC', 'MARY ONG (PIC)'].map(calledIn)).toEqual(['Sia Josiah → Kho Wei Jie', '17 Dec → 21 DEC', 'Mary Ong (PIC)'])
  })
  // Each of these wrote it for itself: "Ni ker" in the Park and the team chat, "Ck Tan" among the salespeople.
  it('is one writer for the homes, the buddies and the salespeople too', () => {
    expect(homesOf({ me: { first: 'NI KER' }, people: [{ staff: 's1', first: 'YEE RU' }] })).toMatchObject({ me: { first: 'Ni Ker' }, people: [{ first: 'Yee Ru' }] })
    expect(buddyFromRow({ first: 'WEI EN' }).first).toBe('Wei En')
    expect(['CK TAN', 'ck tan', 'mei lin', 'LI SEAN'].map(personName)).toEqual(['CK Tan', 'CK Tan', 'Mei Lin', 'Li Sean'])
  })
})
