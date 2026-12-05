export const AMERICAN_CURRENCIES = [
  { code: 'ARS', name: 'Peso argentino' },
  { code: 'BBD', name: 'Dólar barbadense' },
  { code: 'BSD', name: 'Dólar bahameño' },
  { code: 'BOB', name: 'Boliviano' },
  { code: 'BRL', name: 'Real brasileño' },
  { code: 'BZD', name: 'Dólar beliceño' },
  { code: 'CAD', name: 'Dólar canadiense' },
  { code: 'CLP', name: 'Peso chileno' },
  { code: 'COP', name: 'Peso colombiano' },
  { code: 'CRC', name: 'Colón costarricense' },
  { code: 'DOP', name: 'Peso dominicano' },
  { code: 'GYD', name: 'Dólar guyanés' },
  { code: 'GTQ', name: 'Quetzal guatemalteco' },
  { code: 'HTG', name: 'Gourde haitiano' },
  { code: 'JMD', name: 'Dólar jamaiquino' },
  { code: 'MXN', name: 'Peso mexicano' },
  { code: 'NIO', name: 'Córdoba nicaragüense' },
  { code: 'PAB', name: 'Balboa panameño' },
  { code: 'PEN', name: 'Sol peruano' },
  { code: 'PYG', name: 'Guaraní paraguayo' },
  { code: 'SRD', name: 'Dólar surinamés' },
  { code: 'TTD', name: 'Dólar de Trinidad y Tobago' },
  { code: 'USD', name: 'Dólar estadounidense' },
  { code: 'UYU', name: 'Peso uruguayo' },
  { code: 'XCD', name: 'Dólar del Caribe Oriental' },
] as const;

export const AMERICAN_CURRENCY_CODES = AMERICAN_CURRENCIES.map(({ code }) => code) as [
  typeof AMERICAN_CURRENCIES[number]['code'],
  ...typeof AMERICAN_CURRENCIES[number]['code'][],
];

export const AMERICAN_COUNTRIES = [
  { code: 'AG', name: 'Antigua y Barbuda', region: 'Caribe', defaultCurrency: 'XCD' },
  { code: 'AR', name: 'Argentina', region: 'Sudamérica', defaultCurrency: 'ARS' },
  { code: 'BS', name: 'Bahamas', region: 'Caribe', defaultCurrency: 'BSD' },
  { code: 'BB', name: 'Barbados', region: 'Caribe', defaultCurrency: 'BBD' },
  { code: 'BZ', name: 'Belice', region: 'Centroamérica', defaultCurrency: 'BZD' },
  { code: 'BO', name: 'Bolivia', region: 'Sudamérica', defaultCurrency: 'BOB' },
  { code: 'BR', name: 'Brasil', region: 'Sudamérica', defaultCurrency: 'BRL' },
  { code: 'CA', name: 'Canadá', region: 'Norteamérica', defaultCurrency: 'CAD' },
  { code: 'CL', name: 'Chile', region: 'Sudamérica', defaultCurrency: 'CLP' },
  { code: 'CO', name: 'Colombia', region: 'Sudamérica', defaultCurrency: 'COP' },
  { code: 'CR', name: 'Costa Rica', region: 'Centroamérica', defaultCurrency: 'CRC' },
  { code: 'DM', name: 'Dominica', region: 'Caribe', defaultCurrency: 'XCD' },
  { code: 'EC', name: 'Ecuador', region: 'Sudamérica', defaultCurrency: 'USD' },
  { code: 'SV', name: 'El Salvador', region: 'Centroamérica', defaultCurrency: 'USD' },
  { code: 'US', name: 'Estados Unidos', region: 'Norteamérica', defaultCurrency: 'USD' },
  { code: 'GD', name: 'Granada', region: 'Caribe', defaultCurrency: 'XCD' },
  { code: 'GT', name: 'Guatemala', region: 'Centroamérica', defaultCurrency: 'GTQ' },
  { code: 'GY', name: 'Guyana', region: 'Sudamérica', defaultCurrency: 'GYD' },
  { code: 'HT', name: 'Haití', region: 'Caribe', defaultCurrency: 'HTG' },
  { code: 'JM', name: 'Jamaica', region: 'Caribe', defaultCurrency: 'JMD' },
  { code: 'MX', name: 'México', region: 'Norteamérica', defaultCurrency: 'MXN' },
  { code: 'NI', name: 'Nicaragua', region: 'Centroamérica', defaultCurrency: 'NIO' },
  { code: 'PA', name: 'Panamá', region: 'Centroamérica', defaultCurrency: 'USD' },
  { code: 'PY', name: 'Paraguay', region: 'Sudamérica', defaultCurrency: 'PYG' },
  { code: 'PE', name: 'Perú', region: 'Sudamérica', defaultCurrency: 'PEN' },
  { code: 'DO', name: 'República Dominicana', region: 'Caribe', defaultCurrency: 'DOP' },
  { code: 'KN', name: 'San Cristóbal y Nieves', region: 'Caribe', defaultCurrency: 'XCD' },
  { code: 'VC', name: 'San Vicente y las Granadinas', region: 'Caribe', defaultCurrency: 'XCD' },
  { code: 'LC', name: 'Santa Lucía', region: 'Caribe', defaultCurrency: 'XCD' },
  { code: 'SR', name: 'Surinam', region: 'Sudamérica', defaultCurrency: 'SRD' },
  { code: 'TT', name: 'Trinidad y Tobago', region: 'Caribe', defaultCurrency: 'TTD' },
  { code: 'UY', name: 'Uruguay', region: 'Sudamérica', defaultCurrency: 'UYU' },
] as const satisfies readonly {
  code: string;
  name: string;
  region: string;
  defaultCurrency: typeof AMERICAN_CURRENCIES[number]['code'];
}[];

export const AMERICAN_COUNTRY_CODES = AMERICAN_COUNTRIES.map(({ code }) => code) as [
  typeof AMERICAN_COUNTRIES[number]['code'],
  ...typeof AMERICAN_COUNTRIES[number]['code'][],
];
