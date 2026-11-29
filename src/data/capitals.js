// THE ANSWER KEY. One file. Parents: edit here if the teacher's list differs.
//
// id        short unique key (also links to data/mnemonics.js)
// es / en   country names shown to the player (Spanish first)
// flag      emoji flag
// map       country name in the Natural Earth map data (vendor/data/world.js)
// capital   the first entry of `accept` is the form displayed (with accents)
// accept    every form that counts as correct (case, accents, spaces, hyphens, periods ignored)
// display   optional text to show instead of accept[0] (Bolivia shows both capitals)
// hard      true = a tricky spelling; the practice scheduler asks these more often
// lat, lon  where to plant the pin on the map
export const COUNTRIES = [
  { id: 'argentina', es: 'Argentina', en: 'Argentina', flag: '🇦🇷', map: 'Argentina', accept: ['Buenos Aires'], hard: true, lat: -34.6, lon: -58.38 },
  { id: 'bolivia', es: 'Bolivia', en: 'Bolivia', flag: '🇧🇴', map: 'Bolivia', accept: ['Sucre', 'La Paz'], display: 'Sucre (and La Paz)', hard: true, lat: -19.03, lon: -65.26 },
  { id: 'chile', es: 'Chile', en: 'Chile', flag: '🇨🇱', map: 'Chile', accept: ['Santiago', 'Santiago de Chile'], lat: -33.45, lon: -70.67 },
  { id: 'colombia', es: 'Colombia', en: 'Colombia', flag: '🇨🇴', map: 'Colombia', accept: ['Bogotá'], lat: 4.71, lon: -74.07 },
  { id: 'costarica', es: 'Costa Rica', en: 'Costa Rica', flag: '🇨🇷', map: 'Costa Rica', accept: ['San José'], lat: 9.93, lon: -84.08 },
  { id: 'cuba', es: 'Cuba', en: 'Cuba', flag: '🇨🇺', map: 'Cuba', accept: ['La Habana', 'Havana'], lat: 23.11, lon: -82.37 },
  { id: 'dominicana', es: 'República Dominicana', en: 'Dominican Republic', flag: '🇩🇴', map: 'Dominican Republic', accept: ['Santo Domingo'], hard: true, lat: 18.49, lon: -69.93 },
  { id: 'ecuador', es: 'Ecuador', en: 'Ecuador', flag: '🇪🇨', map: 'Ecuador', accept: ['Quito'], lat: -0.18, lon: -78.47 },
  { id: 'elsalvador', es: 'El Salvador', en: 'El Salvador', flag: '🇸🇻', map: 'El Salvador', accept: ['San Salvador'], hard: true, lat: 13.69, lon: -89.19 },
  { id: 'guineaeq', es: 'Guinea Ecuatorial', en: 'Equatorial Guinea', flag: '🇬🇶', map: 'Equatorial Guinea', accept: ['Malabo'], lat: 3.75, lon: 8.78 },
  { id: 'guatemala', es: 'Guatemala', en: 'Guatemala', flag: '🇬🇹', map: 'Guatemala', accept: ['Ciudad de Guatemala', 'Guatemala City', 'Guatemala'], hard: true, lat: 14.63, lon: -90.51 },
  { id: 'honduras', es: 'Honduras', en: 'Honduras', flag: '🇭🇳', map: 'Honduras', accept: ['Tegucigalpa'], hard: true, lat: 14.07, lon: -87.19 },
  { id: 'mexico', es: 'México', en: 'Mexico', flag: '🇲🇽', map: 'Mexico', accept: ['Ciudad de México', 'Mexico City', 'CDMX'], hard: true, lat: 19.43, lon: -99.13 },
  { id: 'nicaragua', es: 'Nicaragua', en: 'Nicaragua', flag: '🇳🇮', map: 'Nicaragua', accept: ['Managua'], lat: 12.13, lon: -86.25 },
  { id: 'panama', es: 'Panamá', en: 'Panama', flag: '🇵🇦', map: 'Panama', accept: ['Ciudad de Panamá', 'Panama City', 'Panama'], hard: true, lat: 8.98, lon: -79.52 },
  { id: 'paraguay', es: 'Paraguay', en: 'Paraguay', flag: '🇵🇾', map: 'Paraguay', accept: ['Asunción'], hard: true, lat: -25.26, lon: -57.58 },
  { id: 'peru', es: 'Perú', en: 'Peru', flag: '🇵🇪', map: 'Peru', accept: ['Lima'], lat: -12.05, lon: -77.04 },
  { id: 'puertorico', es: 'Puerto Rico', en: 'Puerto Rico', flag: '🇵🇷', map: 'Puerto Rico', accept: ['San Juan'], lat: 18.47, lon: -66.11 },
  { id: 'espana', es: 'España', en: 'Spain', flag: '🇪🇸', map: 'Spain', accept: ['Madrid'], lat: 40.42, lon: -3.7 },
  { id: 'uruguay', es: 'Uruguay', en: 'Uruguay', flag: '🇺🇾', map: 'Uruguay', accept: ['Montevideo'], hard: true, lat: -34.9, lon: -56.19 },
  { id: 'venezuela', es: 'Venezuela', en: 'Venezuela', flag: '🇻🇪', map: 'Venezuela', accept: ['Caracas'], hard: true, lat: 10.49, lon: -66.9 },
];

export const shownCapital = (c) => c.display || c.accept[0];
