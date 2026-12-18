// convert.js — unit and currency conversion data.

export class ConvertError extends Error {}

const f = (id, name, symbol, factor) => ({ id, name, symbol, factor });

/* All factor values convert to the category base unit. */
export const CATEGORIES = [
  {
    id: 'length',
    name: 'Length',
    units: [
      f('nm', 'Nanometer', 'nm', 1e-9),
      f('um', 'Micrometer', 'µm', 1e-6),
      f('mm', 'Millimeter', 'mm', 0.001),
      f('cm', 'Centimeter', 'cm', 0.01),
      f('m', 'Meter', 'm', 1),
      f('km', 'Kilometer', 'km', 1000),
      f('in', 'Inch', 'in', 0.0254),
      f('ft', 'Foot', 'ft', 0.3048),
      f('yd', 'Yard', 'yd', 0.9144),
      f('mi', 'Mile', 'mi', 1609.344),
      f('nmi', 'Nautical mile', 'NM', 1852),
    ],
  },
  {
    id: 'mass',
    name: 'Mass',
    units: [
      f('mg', 'Milligram', 'mg', 0.001),
      f('g', 'Gram', 'g', 1),
      f('kg', 'Kilogram', 'kg', 1000),
      f('t', 'Metric ton', 't', 1e6),
      f('oz', 'Ounce', 'oz', 28.349523125),
      f('lb', 'Pound', 'lb', 453.59237),
      f('stone', 'Stone', 'st', 6350.29318),
      f('uston', 'US ton', 'ton', 907184.74),
      f('ukton', 'UK ton', 'long ton', 1016046.9088),
    ],
  },
  {
    id: 'temperature',
    name: 'Temperature',
    units: [
      { id: 'c', name: 'Celsius', symbol: '°C' },
      { id: 'f', name: 'Fahrenheit', symbol: '°F' },
      { id: 'k', name: 'Kelvin', symbol: 'K' },
    ],
  },
  {
    id: 'volume',
    name: 'Volume',
    units: [
      f('ml', 'Milliliter', 'ml', 0.001),
      f('l', 'Liter', 'L', 1),
      f('m3', 'Cubic meter', 'm³', 1000),
      f('tsp', 'US teaspoon', 'tsp', 0.00492892159375),
      f('tbsp', 'US tablespoon', 'tbsp', 0.01478676478125),
      f('floz', 'US fluid ounce', 'fl oz', 0.0295735295625),
      f('cup', 'US cup', 'cup', 0.2365882365),
      f('pt', 'US pint', 'pt', 0.473176473),
      f('qt', 'US quart', 'qt', 0.946352946),
      f('gal', 'US gallon', 'gal', 3.785411784),
      f('impfloz', 'UK fluid ounce', 'fl oz', 0.0284130625),
      f('imppt', 'UK pint', 'pt', 0.56826125),
      f('impgal', 'UK gallon', 'gal', 4.54609),
    ],
  },
  {
    id: 'area',
    name: 'Area',
    units: [
      f('mm2', 'Square millimeter', 'mm²', 1e-6),
      f('cm2', 'Square centimeter', 'cm²', 1e-4),
      f('m2', 'Square meter', 'm²', 1),
      f('km2', 'Square kilometer', 'km²', 1e6),
      f('in2', 'Square inch', 'in²', 0.00064516),
      f('ft2', 'Square foot', 'ft²', 0.09290304),
      f('yd2', 'Square yard', 'yd²', 0.83612736),
      f('acre', 'Acre', 'ac', 4046.8564224),
      f('ha', 'Hectare', 'ha', 10000),
      f('mi2', 'Square mile', 'mi²', 2589988.110336),
    ],
  },
  {
    id: 'speed',
    name: 'Speed',
    units: [
      f('ms', 'Meters per second', 'm/s', 1),
      f('kmh', 'Kilometers per hour', 'km/h', 1 / 3.6),
      f('mph', 'Miles per hour', 'mph', 0.44704),
      f('knot', 'Knots', 'kn', 1852 / 3600),
      f('fts', 'Feet per second', 'ft/s', 0.3048),
    ],
  },
  {
    id: 'energy',
    name: 'Energy',
    units: [
      f('j', 'Joule', 'J', 1),
      f('kj', 'Kilojoule', 'kJ', 1000),
      f('cal', 'Calorie', 'cal', 4.184),
      f('kcal', 'Kilocalorie', 'kcal', 4184),
      f('wh', 'Watt-hour', 'Wh', 3600),
      f('kwh', 'Kilowatt-hour', 'kWh', 3.6e6),
      f('ev', 'Electronvolt', 'eV', 1.602176634e-19),
      f('btu', 'British thermal unit', 'BTU', 1055.05585262),
      f('ftlb', 'Foot-pound', 'ft·lb', 1.3558179483314),
    ],
  },
  {
    id: 'power',
    name: 'Power',
    units: [
      f('w', 'Watt', 'W', 1),
      f('kw', 'Kilowatt', 'kW', 1000),
      f('mw', 'Megawatt', 'MW', 1e6),
      f('hp', 'Horsepower (mechanical)', 'hp', 745.6998715822702),
      f('hpm', 'Horsepower (metric)', 'PS', 735.49875),
      f('btuh', 'BTU per hour', 'BTU/h', 0.2930710701722),
      f('ftlbs', 'Foot-pound per second', 'ft·lb/s', 1.3558179483314),
    ],
  },
  {
    id: 'time',
    name: 'Time',
    units: [
      f('ns', 'Nanosecond', 'ns', 1e-9),
      f('us', 'Microsecond', 'µs', 1e-6),
      f('ms2', 'Millisecond', 'ms', 1e-3),
      f('s', 'Second', 's', 1),
      f('min', 'Minute', 'min', 60),
      f('h', 'Hour', 'h', 3600),
      f('day', 'Day', 'd', 86400),
      f('week', 'Week', 'wk', 604800),
      f('month', 'Month (average)', 'mo', 2629800),
      f('year', 'Year (average)', 'yr', 31557600),
      f('decade', 'Decade', 'decade', 315576000),
      f('century', 'Century', 'century', 3155760000),
    ],
  },
  {
    id: 'data',
    name: 'Data',
    units: [
      f('bit', 'Bit', 'bit', 1),
      f('byte', 'Byte', 'B', 8),
      f('kb', 'Kilobyte (1000 B)', 'kB', 8000),
      f('kib', 'Kibibyte (1024 B)', 'KiB', 8192),
      f('mb', 'Megabyte (1000 kB)', 'MB', 8e6),
      f('mib', 'Mebibyte (1024 KiB)', 'MiB', 8 * 1024 ** 2),
      f('gb', 'Gigabyte (1000 MB)', 'GB', 8e9),
      f('gib', 'Gibibyte (1024 MiB)', 'GiB', 8 * 1024 ** 3),
      f('tb', 'Terabyte (1000 GB)', 'TB', 8e12),
      f('tib', 'Tebibyte (1024 GiB)', 'TiB', 8 * 1024 ** 4),
      f('pb', 'Petabyte (1000 TB)', 'PB', 8e15),
    ],
  },
  {
    id: 'pressure',
    name: 'Pressure',
    units: [
      f('pa', 'Pascal', 'Pa', 1),
      f('kpa', 'Kilopascal', 'kPa', 1000),
      f('bar', 'Bar', 'bar', 1e5),
      f('atm', 'Atmosphere', 'atm', 101325),
      f('mmhg', 'Millimeter of mercury', 'mmHg', 133.322387415),
      f('psi', 'Pound per square inch', 'psi', 6894.757293168),
    ],
  },
  {
    id: 'angle',
    name: 'Angle',
    units: [
      f('deg', 'Degree', '°', 1),
      f('rad', 'Radian', 'rad', 180 / Math.PI),
      f('grad', 'Gradian', 'grad', 0.9),
      f('arcmin', 'Arcminute', '′', 1 / 60),
      f('arcsec', 'Arcsecond', '″', 1 / 3600),
    ],
  },
];

export const CURRENCY_NAMES = {
  USD: 'US dollar',
  EUR: 'Euro',
  GBP: 'British pound',
  JPY: 'Japanese yen',
  CNY: 'Chinese yuan',
  INR: 'Indian rupee',
  AUD: 'Australian dollar',
  CAD: 'Canadian dollar',
  CHF: 'Swiss franc',
  HKD: 'Hong Kong dollar',
  SGD: 'Singapore dollar',
  NZD: 'New Zealand dollar',
  SEK: 'Swedish krona',
  NOK: 'Norwegian krone',
  DKK: 'Danish krone',
  PLN: 'Polish złoty',
  CZK: 'Czech koruna',
  HUF: 'Hungarian forint',
  RON: 'Romanian leu',
  TRY: 'Turkish lira',
  RUB: 'Russian ruble',
  UAH: 'Ukrainian hryvnia',
  BRL: 'Brazilian real',
  MXN: 'Mexican peso',
  ARS: 'Argentine peso',
  CLP: 'Chilean peso',
  COP: 'Colombian peso',
  PEN: 'Peruvian sol',
  ZAR: 'South African rand',
  EGP: 'Egyptian pound',
  NGN: 'Nigerian naira',
  KES: 'Kenyan shilling',
  MAD: 'Moroccan dirham',
  ILS: 'Israeli new shekel',
  SAR: 'Saudi riyal',
  AED: 'UAE dirham',
  QAR: 'Qatari riyal',
  KWD: 'Kuwaiti dinar',
  PKR: 'Pakistani rupee',
  BDT: 'Bangladeshi taka',
  IDR: 'Indonesian rupiah',
  MYR: 'Malaysian ringgit',
  THB: 'Thai baht',
  VND: 'Vietnamese dông',
  KRW: 'South Korean won',
  PHP: 'Philippine peso',
  TWD: 'New Taiwan dollar',
  ISK: 'Icelandic króna',
  HRK: 'Croatian kuna',
  CLF: 'Chilean Unit of Account (UF)',
  CNH: 'Offshore Chinese yuan',
  FOK: 'Faroese króna',
  GGP: 'Guernsey pound',
  IMP: 'Isle of Man pound',
  JEP: 'Jersey pound',
  KID: 'Kiribati dollar',
  SLE: 'Sierra Leonean leone',
  SLL: 'Sierra Leonean leone (old)',
  TVD: 'Tuvaluan dollar',
  XCG: 'Caribbean guilder',
  ZWG: 'Zimbabwe Gold',
  ZWL: 'Zimbabwean dollar (old)',
  AFN: 'Afghan afghani',
  ALL: 'Albanian lek',
  AMD: 'Armenian dram',
  ANG: 'Netherlands Antillean guilder',
  AOA: 'Angolan kwanza',
  AWG: 'Aruban florin',
  AZN: 'Azerbaijani manat',
  BAM: 'Bosnia-Herzegovina convertible mark',
  BBD: 'Barbadian dollar',
  BGN: 'Bulgarian lev',
  BHD: 'Bahraini dinar',
  BIF: 'Burundian franc',
  BMD: 'Bermudian dollar',
  BND: 'Brunei dollar',
  BOB: 'Bolivian boliviano',
  BSD: 'Bahamian dollar',
  BTN: 'Bhutanese ngultrum',
  BWP: 'Botswana pula',
  BYN: 'Belarusian ruble',
  BZD: 'Belize dollar',
  CDF: 'Congolese franc',
  CRC: 'Costa Rican colón',
  CUP: 'Cuban peso',
  CVE: 'Cape Verdean escudo',
  DJF: 'Djiboutian franc',
  DOP: 'Dominican peso',
  DZD: 'Algerian dinar',
  ERN: 'Eritrean nakfa',
  ETB: 'Ethiopian birr',
  FJD: 'Fijian dollar',
  FKP: 'Falkland Islands pound',
  GEL: 'Georgian lari',
  GHS: 'Ghanaian cedi',
  GIP: 'Gibraltar pound',
  GMD: 'Gambian dalasi',
  GNF: 'Guinean franc',
  GTQ: 'Guatemalan quetzal',
  GYD: 'Guyanese dollar',
  HNL: 'Honduran lempira',
  HTG: 'Haitian gourde',
  IQD: 'Iraqi dinar',
  IRR: 'Iranian rial',
  JMD: 'Jamaican dollar',
  JOD: 'Jordanian dinar',
  KGS: 'Kyrgyzstani som',
  KHR: 'Cambodian riel',
  KMF: 'Comorian franc',
  KYD: 'Cayman Islands dollar',
  KZT: 'Kazakhstani tenge',
  LAK: 'Lao kip',
  LBP: 'Lebanese pound',
  LKR: 'Sri Lankan rupee',
  LRD: 'Liberian dollar',
  LSL: 'Lesotho loti',
  LYD: 'Libyan dinar',
  MDL: 'Moldovan leu',
  MGA: 'Malagasy ariary',
  MKD: 'Macedonian denar',
  MMK: 'Myanmar kyat',
  MNT: 'Mongolian tugrik',
  MOP: 'Macanese pataca',
  MRU: 'Mauritanian ouguiya',
  MUR: 'Mauritian rupee',
  MVR: 'Maldivian rufiyaa',
  MWK: 'Malawian kwacha',
  MZN: 'Mozambican metical',
  NAD: 'Namibian dollar',
  NIO: 'Nicaraguan córdoba',
  NPR: 'Nepalese rupee',
  OMR: 'Omani rial',
  PAB: 'Panamanian balboa',
  PGK: 'Papua New Guinean kina',
  PYG: 'Paraguayan guaraní',
  RSD: 'Serbian dinar',
  RWF: 'Rwandan franc',
  SBD: 'Solomon Islands dollar',
  SCR: 'Seychellois rupee',
  SDG: 'Sudanese pound',
  SHP: 'Saint Helena pound',
  SOS: 'Somali shilling',
  SRD: 'Surinamese dollar',
  SSP: 'South Sudanese pound',
  STN: 'São Tomé and Príncipe dobra',
  SYP: 'Syrian pound',
  SZL: 'Eswatini lilangeni',
  TJS: 'Tajikistani somoni',
  TMT: 'Turkmenistan manat',
  TND: 'Tunisian dinar',
  TOP: 'Tongan paʻanga',
  TTD: 'Trinidad and Tobago dollar',
  TZS: 'Tanzanian shilling',
  UGX: 'Ugandan shilling',
  UYU: 'Uruguayan peso',
  UZS: 'Uzbekistani sum',
  VES: 'Venezuelan bolívar',
  VUV: 'Vanuatu vatu',
  WST: 'Samoan tala',
  XAF: 'Central African CFA franc',
  XCD: 'East Caribbean dollar',
  XDR: 'Special Drawing Rights',
  XOF: 'West African CFA franc',
  XPF: 'CFP franc',
  YER: 'Yemeni rial',
  ZMW: 'Zambian kwacha',
};

/* Shorter labels for the select, where long names are cut off.
   The full name stays available as the option title and in currency notes. */
export const CURRENCY_SHORT_NAMES = {
  ANG: 'Antillean guilder',
  BAM: 'Bosnian mark',
  CLF: 'Chilean unit (UF)',
  FKP: 'Falkland pound',
  KYD: 'Cayman dollar',
  PGK: 'PNG kina',
  SBD: 'Solomon dollar',
  SLE: 'Sierra Leone leone',
  SLL: 'Leone (old)',
  STN: 'São Tomé dobra',
  TTD: 'T&T dollar',
  XAF: 'Central CFA franc',
  XOF: 'West CFA franc',
  XDR: 'IMF SDR',
  ZWL: 'Zimbabwe dollar (old)',
};

export const CRYPTO_LIST = [
  { id: 'BTC', name: 'Bitcoin', gecko: 'bitcoin' },
  { id: 'ETH', name: 'Ethereum', gecko: 'ethereum' },
  { id: 'USDT', name: 'Tether', gecko: 'tether' },
  { id: 'BNB', name: 'Binance Coin', gecko: 'binancecoin' },
  { id: 'SOL', name: 'Solana', gecko: 'solana' },
  { id: 'XRP', name: 'Ripple', gecko: 'ripple' },
  { id: 'USDC', name: 'USD Coin', gecko: 'usd-coin' },
  { id: 'ADA', name: 'Cardano', gecko: 'cardano' },
  { id: 'DOGE', name: 'Dogecoin', gecko: 'dogecoin' },
  { id: 'TRX', name: 'TRON', gecko: 'tron' },
  { id: 'AVAX', name: 'Avalanche', gecko: 'avalanche-2' },
  { id: 'LINK', name: 'Chainlink', gecko: 'chainlink' },
  { id: 'DOT', name: 'Polkadot', gecko: 'polkadot' },
  { id: 'MATIC', name: 'Polygon', gecko: 'matic-network' },
  { id: 'LTC', name: 'Litecoin', gecko: 'litecoin' },
  { id: 'BCH', name: 'Bitcoin Cash', gecko: 'bitcoin-cash' },
  { id: 'XLM', name: 'Stellar', gecko: 'stellar' },
  { id: 'ATOM', name: 'Cosmos', gecko: 'cosmos' },
  { id: 'ETC', name: 'Ethereum Classic', gecko: 'ethereum-classic' },
  { id: 'FIL', name: 'Filecoin', gecko: 'filecoin' },
  { id: 'APT', name: 'Aptos', gecko: 'aptos' },
  { id: 'ARB', name: 'Arbitrum', gecko: 'arbitrum' },
  { id: 'OP', name: 'Optimism', gecko: 'optimism' },
  { id: 'SUI', name: 'Sui', gecko: 'sui' },
];

export const STOCK_LIST = [
  { id: 'AAPL', name: 'Apple' },
  { id: 'MSFT', name: 'Microsoft' },
  { id: 'GOOGL', name: 'Alphabet' },
  { id: 'AMZN', name: 'Amazon' },
  { id: 'NVDA', name: 'NVIDIA' },
  { id: 'META', name: 'Meta Platforms' },
  { id: 'TSLA', name: 'Tesla' },
  { id: 'BRK.B', name: 'Berkshire Hathaway' },
  { id: 'JPM', name: 'JPMorgan Chase' },
  { id: 'V', name: 'Visa' },
  { id: 'MA', name: 'Mastercard' },
  { id: 'UNH', name: 'UnitedHealth' },
  { id: 'XOM', name: 'Exxon Mobil' },
  { id: 'JNJ', name: 'Johnson & Johnson' },
  { id: 'WMT', name: 'Walmart' },
  { id: 'PG', name: 'Procter & Gamble' },
  { id: 'HD', name: 'Home Depot' },
  { id: 'CVX', name: 'Chevron' },
  { id: 'LLY', name: 'Eli Lilly' },
  { id: 'KO', name: 'Coca-Cola' },
];

const METALS = new Set(['XAU', 'XAG', 'XPT', 'XPD']);
const CRYPTO_IDS = new Set(CRYPTO_LIST.map((coin) => coin.id));
const FIAT_PRIORITY = { USD: 0, EUR: 1, GBP: 2, JPY: 3 };

let displayNames = null;
try {
  if (typeof Intl !== 'undefined' && Intl.DisplayNames) {
    displayNames = new Intl.DisplayNames(['en'], { type: 'currency' });
  }
} catch {
  displayNames = null;
}

export function currencyName(code) {
  if (CURRENCY_NAMES[code]) return CURRENCY_NAMES[code];
  if (!displayNames) return code;
  try {
    return displayNames.of(code) || code;
  } catch {
    return code;
  }
}

/* Notes for currencies that are pegged, controlled, or not freely
   exchangeable. Rates and rules checked in December 2026. */
export const CURRENCY_NOTES = {
  AED: { kind: 'peg', text: 'The UAE dirham is pegged to the US dollar at 3.6725.' },
  SAR: { kind: 'peg', text: 'The Saudi riyal is pegged to the US dollar at 3.75.' },
  QAR: { kind: 'peg', text: 'The Qatari riyal is pegged to the US dollar at 3.64.' },
  OMR: { kind: 'peg', text: 'The Omani rial is pegged to the US dollar at 0.3845.' },
  BHD: { kind: 'peg', text: 'The Bahraini dinar is pegged to the US dollar at 0.376.' },
  JOD: { kind: 'peg', text: 'The Jordanian dinar is pegged to the US dollar at 0.709.' },
  KWD: { kind: 'peg', text: 'The Kuwaiti dinar is pegged to an undisclosed basket of currencies, not one fixed rate.' },
  HKD: { kind: 'peg', text: 'The Hong Kong dollar is held in a 7.75 to 7.85 band per US dollar.' },
  DKK: { kind: 'peg', text: 'The Danish krone is held near 7.46038 per euro under ERM II, with a 2.25% band.' },
  BAM: { kind: 'peg', text: 'The Bosnia and Herzegovina mark is pegged at 1.95583 per euro.' },
  BGN: { kind: 'fixed', text: 'Bulgaria adopted the euro on 1 January 2026. The fixed conversion is 1.95583 BGN per euro.' },
  XOF: { kind: 'peg', text: 'The West African CFA franc is pegged to the euro at 655.957. Eight countries use it.' },
  XAF: { kind: 'peg', text: 'The Central African CFA franc is pegged to the euro at 655.957. Six countries use it.' },
  XPF: { kind: 'peg', text: 'The CFP franc is pegged to the euro at 119.331742. Three Pacific territories use it.' },
  KMF: { kind: 'peg', text: 'The Comorian franc is pegged to the euro at 491.96775.' },
  CVE: { kind: 'peg', text: 'Cape Verde pegs the escudo to the euro at 110.265.' },
  STN: { kind: 'peg', text: 'São Tomé and Príncipe pegs the dobra to the euro at 24.5.' },
  DJF: { kind: 'peg', text: 'Djibouti pegs the franc to the US dollar at 177.721.' },
  XCD: { kind: 'peg', text: 'The Eastern Caribbean dollar is pegged at 2.70 per US dollar. Eight countries use it.' },
  BSD: { kind: 'peg', text: 'The Bahamian dollar is pegged at 1 per US dollar.' },
  BBD: { kind: 'peg', text: 'Barbados pegs the dollar at 2 per US dollar.' },
  BZD: { kind: 'peg', text: 'Belize pegs the dollar at 2 per US dollar.' },
  BMD: { kind: 'peg', text: 'The Bermudian dollar is pegged at 1 per US dollar.' },
  KYD: { kind: 'peg', text: 'The Cayman Islands dollar is fixed at 1.20 US dollars, or 0.8333 per US dollar.' },
  AWG: { kind: 'peg', text: 'Aruba pegs the florin at 1.79 per US dollar.' },
  XCG: { kind: 'peg', text: 'Curaçao and Sint Maarten peg the Caribbean guilder at 1.79 per US dollar. It replaced the Antillean guilder in 2025.' },
  BTN: { kind: 'peg', text: 'Bhutan pegs the ngultrum at 1 per Indian rupee.' },
  NPR: { kind: 'peg', text: 'Nepal pegs the rupee at 1.60 per Indian rupee.' },
  BND: { kind: 'peg', text: 'Brunei pegs the dollar at 1 per Singapore dollar.' },
  LSL: { kind: 'peg', text: 'Lesotho pegs the loti at 1 per South African rand.' },
  NAD: { kind: 'peg', text: 'Namibia pegs the dollar at 1 per South African rand.' },
  SZL: { kind: 'peg', text: 'Eswatini pegs the lilangeni at 1 per South African rand.' },
  IRR: {
    kind: 'restricted',
    restricted: true,
    text: 'Iran: the rial cannot be freely exchanged. The listed rate is an official rate; the open-market rate can be much higher.',
  },
  CUP: {
    kind: 'restricted',
    restricted: true,
    text: 'Cuba: the peso cannot be freely exchanged. Several official rates exist, and they differ from the informal rate.',
  },
  SYP: {
    kind: 'restricted',
    restricted: true,
    text: 'Syria: the pound cannot be freely exchanged. The official rate is lower than the parallel rate.',
  },
  KPW: {
    kind: 'restricted',
    restricted: true,
    text: 'North Korea: the won cannot be freely exchanged. The official rate is not a usable market rate.',
  },
  TMT: {
    kind: 'restricted',
    restricted: true,
    text: 'Turkmenistan: the manat cannot be freely exchanged at the official rate. Most people must use a much higher street rate.',
  },
  VES: {
    kind: 'restricted',
    restricted: true,
    text: 'Venezuela: foreign exchange is rationed. The official rate can differ from the street rate.',
  },
  YER: {
    kind: 'restricted',
    restricted: true,
    text: 'Yemen: two currency areas use different rates. The rial cannot be freely exchanged.',
  },
  MMK: {
    kind: 'restricted',
    restricted: true,
    text: 'Myanmar: several official rates and exchange controls apply. The reference rate is far below the market rate.',
  },
  SDG: {
    kind: 'restricted',
    restricted: true,
    text: 'Sudan: no single rate is in use. Bank, bureau and street rates differ widely.',
  },
  IQD: {
    kind: 'restricted',
    restricted: true,
    text: 'Iraq: the dinar has an official peg, but dollar access is limited and the market rate is higher.',
  },
  ERN: {
    kind: 'restricted',
    restricted: true,
    text: 'Eritrea: the nakfa is pegged at 15 per US dollar, but exchange controls apply and the market rate is higher.',
  },
  LBP: {
    kind: 'restricted',
    restricted: true,
    text: 'Lebanon: the official rate is 89,500 pounds per US dollar. Banking restrictions still limit access.',
  },
};

/** Notes for a currency pair, in from/to order, with no duplicate codes. */
export function currencyNotesFor(fromId, toId) {
  const codes = [...new Set([fromId, toId].filter(Boolean))];
  const notes = codes
    .filter((code) => CURRENCY_NOTES[code])
    .map((code) => ({ code, ...CURRENCY_NOTES[code] }));
  const bothRestricted =
    codes.length === 2 && codes.every((code) => CURRENCY_NOTES[code] && CURRENCY_NOTES[code].restricted);
  if (bothRestricted) {
    notes.push({
      code: '',
      kind: 'restricted',
      text: 'Both currencies have exchange controls. A direct exchange may not be possible.',
    });
  }
  return notes;
}

export function currencyLabel(code) {
  return CURRENCY_SHORT_NAMES[code] || currencyName(code);
}

function isFiatCode(code) {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  if (METALS.has(code) || CRYPTO_IDS.has(code)) return false;
  const name = currencyName(code);
  return name !== code && !/unknown/i.test(name);
}

export const CURRENCY_CATEGORY = {
  id: 'currency',
  name: 'Currency',
  dynamic: true,
  units: Object.keys(CURRENCY_NAMES).map((code) => ({
    id: code,
    name: CURRENCY_NAMES[code],
    label: currencyLabel(code),
    symbol: code,
    group: 'Currencies',
  })),
};

export function getCategory(id) {
  if (id === 'currency') return CURRENCY_CATEGORY;
  return CATEGORIES.find((category) => category.id === id);
}

export function getUnit(category, id) {
  return category.units.find((unit) => unit.id === id);
}

const toCelsius = (value, unit) => {
  if (unit === 'f') return ((value - 32) * 5) / 9;
  if (unit === 'k') return value - 273.15;
  return value;
};

const fromCelsius = (value, unit) => {
  if (unit === 'f') return (value * 9) / 5 + 32;
  if (unit === 'k') return value + 273.15;
  return value;
};

/**
 * Convert `value` between two units.
 * `usd` is a map of unit id to USD value, needed for currency only.
 */
export function convertValue(value, category, fromId, toId, usd) {
  if (!Number.isFinite(value)) throw new ConvertError('Enter a number');
  const from = getUnit(category, fromId);
  const to = getUnit(category, toId);
  if (!from || !to) throw new ConvertError('Unknown unit');

  if (category.id === 'currency') {
    if (!usd || !usd[fromId] || !usd[toId]) {
      throw new ConvertError('Exchange rates are not loaded');
    }
    return (value * usd[fromId]) / usd[toId];
  }
  if (category.id === 'temperature') {
    return fromCelsius(toCelsius(value, from.id), to.id);
  }
  return (value * from.factor) / to.factor;
}

export const FIAT_SOURCES = [
  {
    name: 'open.er-api.com',
    url: 'https://open.er-api.com/v6/latest/USD',
    pick: (data) => data && data.rates,
    updated: (data) => data.time_last_update_unix,
    filter: (code) => /^[A-Z]{3}$/.test(code) && !METALS.has(code) && !CRYPTO_IDS.has(code),
  },
  {
    name: 'currency-api',
    url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json',
    pick: (data) => data && data.usd,
    updated: (data) => data.date,
    filter: isFiatCode,
  },
  {
    name: 'frankfurter.app',
    url: 'https://api.frankfurter.app/latest?from=USD',
    pick: (data) => data && data.rates,
    updated: (data) => data.date,
    filter: (code) => /^[A-Z]{3}$/.test(code) && !METALS.has(code) && !CRYPTO_IDS.has(code),
  },
];

function normalizeRates(raw, filter) {
  const rates = {};
  for (const [code, value] of Object.entries(raw || {})) {
    const upper = code.toUpperCase();
    const number = Number(value);
    if (!filter(upper)) continue;
    if (Number.isFinite(number) && number > 0) rates[upper] = number;
  }
  rates.USD = 1;
  return rates;
}

/** Fetch USD-based fiat rates. Returns { rates, updated, source }. */
export async function fetchFiatRates(fetchImpl = fetch) {
  let lastError = null;
  for (const source of FIAT_SOURCES) {
    try {
      const response = await fetchImpl(source.url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const rates = normalizeRates(source.pick(data), source.filter);
      if (Object.keys(rates).length < 10) throw new Error('Too few rates in response');
      const updated = source.updated(data);
      let stamp = '';
      if (typeof updated === 'number') stamp = new Date(updated * 1000).toISOString().slice(0, 10);
      else if (typeof updated === 'string') stamp = updated;
      return { rates, updated: stamp, source: source.name };
    } catch (error) {
      lastError = error;
    }
  }
  throw new ConvertError(`Could not load exchange rates. ${lastError ? lastError.message : ''}`.trim());
}

const CRYPTO_SOURCES = [
  {
    name: 'CoinGecko',
    url: `https://api.coingecko.com/api/v3/simple/price?ids=${CRYPTO_LIST.map((coin) => coin.gecko).join(',')}&vs_currencies=usd`,
    pick: (data) => {
      const prices = {};
      for (const coin of CRYPTO_LIST) {
        const price = Number(data && data[coin.gecko] && data[coin.gecko].usd);
        if (Number.isFinite(price) && price > 0) prices[coin.id] = price;
      }
      return prices;
    },
  },
  {
    name: 'Coinbase',
    url: 'https://api.coinbase.com/v2/exchange-rates?currency=USD',
    pick: (data) => {
      const rates = (data && data.data && data.data.rates) || {};
      const prices = {};
      for (const coin of CRYPTO_LIST) {
        const rate = Number(rates[coin.id]);
        if (Number.isFinite(rate) && rate > 0) prices[coin.id] = 1 / rate;
      }
      return prices;
    },
  },
];

/** Fetch USD prices for the major cryptocurrencies. */
export async function fetchCryptoPrices(fetchImpl = fetch) {
  let lastError = null;
  for (const source of CRYPTO_SOURCES) {
    try {
      const response = await fetchImpl(source.url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const prices = source.pick(data);
      if (!Object.keys(prices).length) throw new Error('No prices in response');
      return { prices, source: source.name };
    } catch (error) {
      lastError = error;
    }
  }
  throw new ConvertError(`Could not load crypto prices. ${lastError ? lastError.message : ''}`.trim());
}

export const STOCK_SOURCE = 'Yahoo Finance';

function stockSymbol(id) {
  return id === 'BRK.B' ? 'BRK-B' : id;
}

function stockId(symbol) {
  return symbol === 'BRK-B' ? 'BRK.B' : symbol;
}

function stockTarget() {
  const symbols = STOCK_LIST.map((stock) => stockSymbol(stock.id)).join(',');
  return `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${encodeURIComponent(symbols)}&range=1d&interval=1d`;
}

/**
 * Fetch USD prices for the major stocks without an API key. Yahoo's spark
 * response is CORS-blocked, so public CORS relays are used. The last saved
 * prices are the offline fallback in app.js.
 */
export async function fetchStockPrices(fetchImpl = fetch) {
  const target = stockTarget();
  const sources = [
    { name: STOCK_SOURCE, url: `https://proxy.cors.dev/${target}` },
    { name: 'Yahoo Finance backup', url: `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}` },
  ];
  let lastError = null;

  for (const source of sources) {
    try {
      const response = await fetchImpl(source.url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const results = data && data.spark && Array.isArray(data.spark.result) ? data.spark.result : [];
      if (!results.length) throw new Error(data?.spark?.error?.description || 'No quotes in response');

      const known = new Set(STOCK_LIST.map((stock) => stock.id));
      const prices = {};
      for (const item of results) {
        const id = stockId(item && item.symbol);
        if (!known.has(id)) continue;
        const meta = item && item.response && item.response[0] && item.response[0].meta;
        const closes = item?.response?.[0]?.indicators?.quote?.[0]?.close;
        const lastClose = Array.isArray(closes) ? closes[closes.length - 1] : undefined;
        const price = Number(meta?.regularMarketPrice ?? lastClose);
        if (Number.isFinite(price) && price > 0) prices[id] = price;
      }
      if (!Object.keys(prices).length) throw new Error('No usable prices');
      return { prices, source: source.name === STOCK_SOURCE ? STOCK_SOURCE : source.name };
    } catch (error) {
      lastError = error;
    }
  }

  throw new ConvertError(`Could not load stock prices. ${lastError ? lastError.message : ''}`.trim());
}

const COMPARE_FORMAT = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

function number(value) {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 1000) return COMPARE_FORMAT.format(Math.round(value));
  return COMPARE_FORMAT.format(value);
}

function thing(count, singular, plural = `${singular}s`) {
  const shown = number(count);
  return `${shown} ${Math.abs(count) === 1 ? singular : plural}`;
}

/** A short, friendly real-world comparison for a value in the category base unit. */
export function comparisonText(categoryId, baseValue) {
  if (!Number.isFinite(baseValue)) return '';
  const abs = Math.abs(baseValue);

  switch (categoryId) {
    case 'length':
      return abs >= 1
        ? `About ${thing(abs / 70, 'jumbo jet')} long (70 m each).`
        : `About ${thing(abs * 100, 'centimeter')} long.`;
    case 'mass': {
      const kg = abs / 1000;
      return kg >= 500
        ? `About ${thing(kg / 5000, 'adult elephant')} (5 t each).`
        : `About ${thing(kg / 0.1, 'apple')} (100 g each).`;
    }
    case 'volume':
      return `About ${thing(abs / 0.2365882365, 'cup')} of coffee (240 mL each).`;
    case 'area':
      return `About ${thing(abs / 7140, 'football pitch', 'football pitches')} (7,140 m² each).`;
    case 'speed':
      return `About ${number((abs * 3.6) / 120)}× a cheetah's top speed (120 km/h).`;
    case 'temperature':
      return `${number(baseValue)} °C. Water freezes at 0 °C and boils at 100 °C.`;
    case 'energy':
      return `About ${thing(abs / 4184, 'food calorie')} (1 kcal each).`;
    case 'power':
      return `About ${thing(abs / 745.6998715822702, 'horsepower', 'horsepower')} (745.7 W each).`;
    case 'time':
      return `About ${thing(abs, 'heartbeat')} at rest (one per second).`;
    case 'data':
      return `About ${thing(abs / 8 / 3e6, 'phone photo')} (3 MB each).`;
    case 'pressure':
      return `About ${thing(abs / 101325, 'atmosphere')} (101,325 Pa each).`;
    case 'angle':
      return `About ${thing(abs / 360, 'full turn')} (360° each).`;
    case 'currency':
      return `About ${thing(abs / 4, 'cup')} of coffee at $4 each.`;
    default:
      return '';
  }
}

/** Build the money category units from fiat rates, crypto prices and stock prices. */
export function buildMoneyUnits({ fiatRates, cryptoPrices, stockPrices } = {}) {
  const units = [];
  const usd = {};
  const fiatCodes = Object.keys(fiatRates || {})
    .filter((code) => Number.isFinite(Number(fiatRates[code])) && Number(fiatRates[code]) > 0)
    .sort((a, b) => (FIAT_PRIORITY[a] ?? 99) - (FIAT_PRIORITY[b] ?? 99) || a.localeCompare(b));

  for (const code of fiatCodes) {
    const rate = Number(fiatRates[code]);
    units.push({
      id: code,
      name: currencyName(code),
      label: currencyLabel(code),
      symbol: code,
      group: 'Currencies',
      usd: 1 / rate,
    });
    usd[code] = 1 / rate;
  }
  for (const coin of CRYPTO_LIST) {
    const price = Number(cryptoPrices && cryptoPrices[coin.id]);
    if (!Number.isFinite(price) || price <= 0) continue;
    units.push({ id: coin.id, name: coin.name, symbol: coin.id, group: 'Cryptocurrencies', usd: price });
    usd[coin.id] = price;
  }
  for (const stock of STOCK_LIST) {
    const price = Number(stockPrices && stockPrices[stock.id]);
    if (!Number.isFinite(price) || price <= 0) continue;
    units.push({ id: stock.id, name: stock.name, symbol: stock.id, group: 'Stocks', usd: price });
    usd[stock.id] = price;
  }
  return { units, usd };
}
