// What changed in the app, newest first. Add an entry with every release: everyone sees the newest
// one once, the next time they open the app, and the platform owner can send it as a phone alert.

export interface Release {
  /** Unique, never reused (the date works; add -2 for a second release the same day). */
  id: string
  title: string
  title_hi: string
  items: string[]
  items_hi: string[]
}

export const RELEASES: Release[] = [
  {
    id: '2026-12-15-2',
    title: 'Market news, tenders and auctions',
    title_hi: 'बाज़ार की ख़बरें, टेंडर और नीलामी',
    items: [
      'New Market news in the menu: scrap prices and trends, tenders and auctions, and rules and policy.',
      'The newest market headlines also show on Home.',
      'Tenders has quick links to MSTC, Railways (IREPS), GeM and the CPP Portal.',
    ],
    items_hi: [
      'मेन्यू में नया "बाज़ार की ख़बरें": स्क्रैप के भाव, टेंडर और नीलामी, और नियम।',
      'बाज़ार की ताज़ा ख़बरें होम पर भी दिखती हैं।',
      'टेंडर में MSTC, रेलवे (IREPS), GeM और CPP पोर्टल के सीधे लिंक हैं।',
    ],
  },
  {
    id: '2026-12-15',
    title: 'New menu, laptop view and Add stock',
    title_hi: 'नया मेन्यू, लैपटॉप व्यू और स्टॉक जोड़ें',
    items: [
      'The menu now opens from the left: tap ☰ at the top of any screen.',
      'On a laptop or PC the menu stays open on the left and screens use the full width.',
      'Add stock: record material already in the godown, with the price you paid.',
      'Stock shows only materials you actually have.',
      'Tap "see who" on any material to see which vendors it came from.',
    ],
    items_hi: [
      'मेन्यू अब बाईं ओर से खुलता है: किसी भी स्क्रीन पर ऊपर ☰ दबाएँ।',
      'लैपटॉप या कंप्यूटर पर मेन्यू बाईं ओर खुला रहता है और स्क्रीन पूरी चौड़ाई में दिखती है।',
      'स्टॉक जोड़ें: गोदाम में पहले से रखा माल ख़रीद दाम के साथ दर्ज करें।',
      'स्टॉक में अब सिर्फ़ वही माल दिखता है जो सच में है।',
      'किसी भी माल पर "किससे आया" दबाकर देखें कि वह किन वेंडरों से आया।',
    ],
  },
]

export const latestRelease = RELEASES[0]!
const SEEN = 'kanta:seen-release'
export const releaseSeen = () => localStorage.getItem(SEEN) === latestRelease.id
export const markReleaseSeen = () => localStorage.setItem(SEEN, latestRelease.id)
