// The songs of each mood, picked by hand from the built-in catalogues, Hindi and English in
// turn. The harvested stations hold whatever a search for the mood's name found: for "Drive",
// thirty uploads called "Long Drive".

import type { Track } from './types'

const PICKED: Record<string, string[]> = {
  Workout: [
    '7wtfhZwyrcc', // Believer
    'l_MyUGq7pgs', // मल्हारी
    'Pi3_Zs-oRUo', // Till I Collapse
    'JRfuAukYTKg', // Titanium
    'cl0a3i2wFcc', // G.O.A.T.
    'gOsM-DYAEhY', // Whatever It Takes
    'Wj7lL6eDOqc', // Lose Yourself
    'abiL84EAWSY', // Sultan Title
    '-tJYN-eG1zk', // We Will Rock You
    'fKopy74weus', // Thunder
    'dCmp56tSSmA', // Born To Shine
    'ov4WobPqoSA', // HUMBLE.
    'vx2u5uUu3DE', // It's My Life
    'IOrbP1OqNsg', // Enemy
    'r3opt2IoDII', // Get Up Jawani
    'Yx4v8l3hLAU', // The Greatest
    'ktvTqknDobU', // Radioactive
    '8DyziWtkfBw', // Can't Stop
    'Ezsb5afVXQQ', // Ud-daa Punjab
    'TO-_3tck2tg', // Bones
    'CevxZvSJLk8', // Roar
    'CD-E-LDc384', // Enter Sandman
    'aFWDOFg7X2A', // On Top
    'bSwzZoLCoZ0', // Bleed It Out
    'wJnBTPUQS5A', // The Spectre
    'r_0JjYUe5jo', // Godzilla
    '_ovdm2yX4MA', // Levels
    'o1tj2zJ2Wvg', // Welcome To The Jungle
    'iMdH_G4N9nY', // Wakhra Swag
    'kOn-HdEg6AQ', // Beat It
    'UtF6Jej8yb4', // The Nights
    'NU61CbO9u6o', // Faint
  ],
  Chill: [
    'ApXoWvfEYVU', // Sunflower
    'mt9xg0mmt28', // तुम से ही
    'wXhTHyIgQ_U', // Circles
    'P3cffdsEXXw', // Golden
    'vX2cDW8LUWk', // Excuses
    'adLGHcj_fmA', // Leave the Door Open
    'SS3lIQdKP-A', // मसकली
    'BcqxLCWn-CE', // I Like Me Better
    '8j9zMok6two', // Malibu
    'IPfJnp1guPc', // Young Dumb & Broke
    'RLzC55ai0eo', // Heeriye
    'S2Cti12XBw4', // Sunday Morning
    'EgfsXTOn_pI', // Passionfruit
    'H5v3kku4y6Q', // As It Was
    'E4EDXMynHpI', // Kahin Kahin Se Har Chehra
    'tQ0yjYUFKAE', // Peaches
    'ox7RsX1Ee34', // LOVE.
    'fLexgOxsZu0', // The Lazy Song
    '2eliQ_KR8yA', // KHAAB
    'RBumgq5yVrA', // Let Her Go
    'V2G8ESoDXm8', // Saturn
    '6BYIKEH0RCQ', // Liggi
    'KQetemT1sWc', // Here Comes The Sun
    'QYO6AlxiRE4', // सुभानअल्लाह ये जवानी है दीवानी
    'x3bfa3DZ8JM', // Better
    'J3UXp9jIr-U', // Here With Me Feat. CHVRCHES
    '-m9IGI5EgyM', // Aahista Aahista - Bachna Ae Haseeno
    'psuRGfAaju4', // Fireflies
    'yuFI5KSPAt4', // Snow
    'Op4EMZXWjyE', // Dilawara
    '50VNCymT-Cs', // Let Me Down Slowly
  ],
  Party: [
    'k4yXQkG2s1E', // काला चश्मा
    'UqyT8IEBkvY', // 24K Magic
    '_KhQT-LGb-4', // Aankh Marey
    'DkeiKbqa02g', // One Kiss
    'HoCwa6gnmM0', // Nashe Si Chadh Gayi
    'ixkoVwKQaJg', // Taki Taki
    'II2EO3Nw4m0', // Badtameez Dil Full Song HD Yeh Jawaani Hai Deewani
    '90RLzVUuXe4', // I'm Good
    'jCEdTq3j-0U', // Gallan Goodiyaan
    'GxBSyx85Kp8', // Yeah!
    'NTHz9ephYTw', // Kar Gayi Chull - Kapoor & Sons
    'kOkQ4T5WO9E', // This Is What You Came For
    'OqlQ5eVxbX0', // Queen: London Thumakda
    'suRsxpoAc5w', // Moves Like Jagger
    '8LZgzAZ2lpQ', // Abhi Toh Party Shuru Hui Hai
    'KQ6zr6kCPj8', // Party Rock Anthem
    'TRa9IMvccjg', // DILBAR
    'yd8jh9QYfEs', // Don't Stop The Music
    '0WtRNGubWGA', // बलम पिचकारी
    'M11SvDtPBhA', // Party In The U.S.A.
    'wDIrpvH8MzE', // Desi Girl - Dostana
    'tg00YEETFzg', // We Found Love
    '69CEiHfS_mc', // Lungi Dance
    'SgM3r8xKfGE', // Club Can't Handle Me
    'IE8OD5FbU-c', // Garmi
    '_ovdm2yX4MA', // Levels
    'e_vl5aFXB4Q', // Akh Lad Jaave
    'p4kVWCSzfK4', // Where Them Girls At
    'Wd7H311MrWA', // Party All Night Feat. Honey Singh
    'uO59tfQ2TbA', // Hey Mama
    'e-fA-gBCkj0', // Locked Out Of Heaven
    'rW9_-dVCmrM', // Saturday Saturday
    'qrO4YZeyl0I', // Bad Romance
    '1EadhOBcfI0', // Morni Banke
    'yIIGQB6EMAM', // Bom Diggy Diggy
    'vBynw9Isr28', // Abracadabra
  ],
  Romance: [
    'VAdGW7QDJiU', // Chaleya
    '2Vv-BfVoq4g', // Perfect
    'MJyKN-8UncM', // Shayad - Love Aaj Kal
    'AJtDXIazrMo', // Love Me Like You Do
    '5gwy0gcjIkI', // तेरे संग यारा - रुस्तम
    'kPa7bsKwL-c', // Die With A Smile
    'B7SkAq_94J8', // Pehla Pyaar
    'bnVUHWCynig', // Halo
    'QYO6AlxiRE4', // सुभानअल्लाह ये जवानी है दीवानी
    'FJ55SHCzt88', // हमदर्द
    '9IzKueQ2ZxY', // Make You Feel My Love
    'GX9x62kFsVU', // Gehra Hua
    'mt9xg0mmt28', // तुम से ही
    'FT3D1Cu6g10', // Your Song
    'd0x2UbhbdmY', // Hasi
    'UelDrZ1aFeY', // Something
    '3qpxJEp4Ec4', // Kudmayi
    'BcqxLCWn-CE', // I Like Me Better
    'RLzC55ai0eo', // Heeriye
    'XjwZAa2EjKA', // Unconditionally
    'd8IT-16kA8M', // मनवा लागे
    '99Ij6mHmr68', // Daylight
    'y2O44HDZWws', // तुम जो आए
    'FM7MFYoylVs', // Something Just Like This
    '11OWuPcElJw', // Zihaal e Miskin
    'D5P1R6CRsoM', // Fallin' All In You
    'EQaaFuF6_6s', // Aaj Se Teri
    'nddTokI9hHY', // Thank You For Loving Me
    'BBAyRBTfsOU', // Vaaste Song: Dhvani Bhanushali, Tanishk Bagchi
    'KjgWWjkNbhU', // Can You Feel the Love Tonight
    'DS-raAyMxl4', // सनम रे
    'W1tzURKYFNs', // Adore You
    '_9geEbZIAJM', // O Humdum Suniyo Re
    'orYf6VDtj_k', // Raataan Lambiyan
  ],
  Sad: [
    'RemShT6JAHw', // Tum Hi Aana
    'hLQl3WQQoQ0', // Someone Like You
    'VOLKJJvfAbg', // Bekhayali
    'T-g39o0rDos', // ऐ खुदा
    'RBumgq5yVrA', // Let Her Go
    'PVxc5mIHVuQ', // Pachtaoge
    'ZmDBbnmKpqQ', // drivers license
    'YQHsXMglC9A', // Hello
    'VMEXKJbsUmE', // ज़रुरत
    'RB-RcX5DS5A', // The Scientist
    'II4CvWvgIsI', // भुला देना मुझे
    'J_ub7Etch2U', // Too Good At Goodbyes
    '0NFxcNheoLc', // बंजारा
    'iWZmdoY1aTE', // Happier
    'k4V3Mo61fJM', // Fix You
    'hoNb6HuNmU0', // KHAIRIYAT
    '8OiXinljqhw', // Apologize
    'KSGYVl4ZgRs', // LO MAAN LIYA
    'CRrf3h9vhp8', // traitor
    '8FMz_KT1mC4', // जो भेजी थी दुआ शंघाई
    'U3ASj1L6_sY', // Easy On Me
    '8hBQJH2pHQ0', // मैं वो चाँद
    'ePQe5E69INg', // The One That Got Away
    'd0x2UbhbdmY', // Hasi
    'zlJDTxahav0', // Lose You To Love Me
    'Fm23HC3Rcac', // पिया ओ रे पिया (एसएडी) - तेरे नाल लव हो गया
    '50VNCymT-Cs', // Let Me Down Slowly
    'ZkwaiIGoyT4', // तन्हाई
    'W-w3WfgpcGg', // It Will Rain
    'JG-53KJY4aY', // ओ खुदा
    'nCkpzqqog4k', // I'm Not The Only One
    'pB-5XG-DbAA', // Stay With Me
    'y1AhnOVOKSU', // अगर तू होता
  ],
  Happy: [
    'ZbZSe6N_BXs', // Happy
    '0WtRNGubWGA', // बलम पिचकारी
    'ru0K8uYEZWw', // CAN'T STOP THE FEELING!
    '05TA9jNnCdU', // Jagga Jasoos: Galti Se Mistake
    '09R8_2nJtjg', // Sugar
    'ctJI7pCbxAo', // कोई कहे कहता रहे
    'nfNc0XJdZWk', // Param Sundari
    'dvgZkm1xWPE', // Viva La Vida
    'KWA0_kI5PKk', // Aaj Kal Zindagi - Wake Up Sid
    'jZhQOvvV45w', // Good Life
    'SS3lIQdKP-A', // मसकली
    'nPvuNsRccVw', // Treasure
    'BzcKINXf-rs', // Chogada
    'd-diB65scQU', // Don't Worry Be Happy
    'nJZcbidTutE', // सूरज डूबा हैं
    'QGJuMBdaqIw', // Firework
    'WxtJqyIyThU', // Kashmir Main Tu Kanyakumari
    'QtXby3twMmI', // Adventure Of A Lifetime
    'jCEdTq3j-0U', // Gallan Goodiyaan
    'dT2owtxkU8k', // There's Nothing Holdin' Me Back
    'MP4F0ZcW_G0', // Aaja Nachle - Full Title
    'KQetemT1sWc', // Here Comes The Sun
    'sDne5fEsxec', // चोर बाज़ारी
    '_83KqwEEGw4', // Sunday Best
    '0AqZzax9_Og', // Lucky Boy
    'RMndME63PMo', // I'm Still Standing
    '-ipJQfTn0j4', // Yaariyan: Sunny Sunny
    'ozv4q2ov3Mk', // Feels
    'J4_XiSN3AM8', // I Feel Good
    'pkCyfBibIbI', // Better When I'm Dancin'
    'bC7RmYYMqTw', // Pairon Mein Bandhan Hai - Mohabbatein
    'HgzGwKwLmgM', // Don't Stop Me Now
    'co6WMzDOh1o', // Beautiful Day
    'W2mjfazc9eM', // दुपट्टा तेरा नौ रंग दा
    '2RicaUqd9Hg', // Twist And Shout
  ],
  Drive: [
    'plnfIj7dkJE', // Starboy
    'HqUeSjsYLNU', // Makhna - Drive
    'fHI8X4OXluQ', // Blinding Lights
    'nJZcbidTutE', // सूरज डूबा हैं
    'hT_nvWreIhg', // Counting Stars
    'vX2cDW8LUWk', // Excuses
    'ebXbLfLACGM', // Summer
    'vZ_NpLWuL00', // मनाली ट्रांस
    'IcrbM1l_BoI', // Wake Me Up
    '9udS0mpi1L4', // Udaarian (Badi lambi hai kahani mere pyaar di) - S
    'FM7MFYoylVs', // Something Just Like This
    'JTOXKc5mUGU', // Ik Raasta Hai Zindagi
    'VPRjCeoBqrI', // A Sky Full Of Stars
    '5X7WWVTrBvM', // Lamberghini
    'dGghkjpNCQ8', // Feel So Close
    'sDne5fEsxec', // चोर बाज़ारी
    'YlUKcNNmywk', // Californication
    'rCoPr8UwRMc', // Waalian : Harnoor
    'Io0fBr1XBUA', // Don't Let Me Down
    'UtF6Jej8yb4', // The Nights
    'G0Hx6uN2AJE', // Kya Baat Ay
    'EgqUJOudrcM', // How Deep Is Your Love
    'MfY9YO3u7GM', // Brown Rang
    'NmugSMBh_iI', // Maps
    'fKopy74weus', // Thunder
    'nDjloeIB3Pc', // Sitaare
    '1w7OgIMMRc4', // Sweet Child O' Mine
    '2sAzb3kraoQ', // Mexico Koka
    'cHHLHGNpCSA', // Waiting For Love
    'WfunypXsBO4', // Where The Streets Have No Name
    'G5Mv2iV0wkU', // Roses
    'Sb5aq5HcS1A', // Dani California
    '60ItHLz5WEA', // Faded
  ],
  Throwback: [
    '4dsFQFCvVGU', // Kajra Re
    'GxBSyx85Kp8', // Yeah!
    'SS3lIQdKP-A', // मसकली
    'psuRGfAaju4', // Fireflies
    'ctJI7pCbxAo', // कोई कहे कहता रहे
    'PWgvGjAhvIw', // Hey Ya!
    'qE3DfF66DNA', // दस
    'eVTXPUF4Oz4', // In The End
    'GFljvZMZI0U', // Soni De Nakhre
    'CvBfHwUxHIk', // Umbrella
    '_9geEbZIAJM', // O Humdum Suniyo Re
    'dvgZkm1xWPE', // Viva La Vida
    'wDIrpvH8MzE', // Desi Girl - Dostana
    '8WYHDfJDPDc', // Dilemma
    'mt9xg0mmt28', // तुम से ही
    '8OiXinljqhw', // Apologize
    'MP4F0ZcW_G0', // Aaja Nachle - Full Title
    'MrTz5xjmso4', // Beautiful Girls
    'zWPsjhBaRb0', // Humko Humise Chura Lo
    'vx2u5uUu3DE', // It's My Life
    'ztPa6vkM-yY', // गुजारिश
    'Soa3gO7tL-c', // Boulevard Of Broken Dreams
    'fIPUMKX3178', // Chhalka Chhalka Re
    'FrLequ6dUdM', // No Scrubs
    '0AqZzax9_Og', // Lucky Boy
    'qrO4YZeyl0I', // Bad Romance
    'mXkbWKr5ovU', // तुमसे मिलके दिलका जो हाल
    'JWA5hJl4Dv0', // Don't Matter
    '-bNwqXvMuB8', // Mehndi Laga Ke Rakhna
    'kTHNpusq654', // Hot N Cold
    'W2mjfazc9eM', // दुपट्टा तेरा नौ रंग दा
    'Wj7lL6eDOqc', // Lose Yourself
    'guHHhEUYAQ4', // Mere Yaar Ki Shaadi Hai - Full Title
    'iBHNgV6_znU', // 1, 2 Step
    'sDne5fEsxec', // चोर बाज़ारी
    'FC3y9llDXuM', // Teenage Dirtbag
  ],
}

/** The moods to choose from on the phone's Home: those picked above and two of the harvest. */
export const MOODS = [...Object.keys(PICKED), 'Meditation', 'Devotional']

const moods = new Map<string, string[]>()
for (const [mood, ids] of Object.entries(PICKED))
  for (const id of ids) moods.set(id, [...(moods.get(id) ?? []), mood])

/** The moods this song was picked for. */
export const moodsOf = (id: string): string[] => moods.get(id) ?? []

/** Finds the songs of a mood or another station: the picked ones, else what the harvest found. */
export function makeStations<T extends Track & { cats?: string[] }>(
  catalogue: Record<'bollywood' | 'hollywood' | 'stations', T[]>,
) {
  const { stations, hollywood, bollywood } = catalogue
  const byId = new Map([...stations, ...hollywood, ...bollywood].map((t) => [t.id, t]))
  return (name: string): T[] =>
    // One that a new harvest has dropped is left out.
    PICKED[name]?.flatMap((id) => byId.get(id) ?? []) ??
    stations.filter((t) => t.cats?.includes(name))
}
