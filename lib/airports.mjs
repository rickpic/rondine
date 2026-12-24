// Rondine — gli aeroporti.
// Un catalogo scritto a mano: codice IATA, città, paese, regione, coordinate, gruppo cittadino (metro).
// Le coordinate sono arrotondate al decimo di grado: bastano per le distanze, non per atterrare.
'use strict';

export const REGIONS = {
  EU: 'Europa', ME: 'Medio Oriente e Nord Africa', AF: 'Africa', AS: 'Asia', NA: 'Nord America', LA: 'America Latina e Caraibi', OC: 'Oceania',
};
export const REGION_IDS = Object.keys(REGIONS);

// [iata, città, paese, regione, lat, lon, metro]
const RAW = [
  // Italia
  ['FCO', 'Roma Fiumicino', 'Italia', 'EU', 41.8, 12.25, 'ROM'], ['CIA', 'Roma Ciampino', 'Italia', 'EU', 41.8, 12.59, 'ROM'],
  ['NAP', 'Napoli', 'Italia', 'EU', 40.88, 14.29], ['PSA', 'Pisa', 'Italia', 'EU', 43.68, 10.39], ['FLR', 'Firenze', 'Italia', 'EU', 43.81, 11.2],
  ['BLQ', 'Bologna', 'Italia', 'EU', 44.53, 11.29], ['BGY', 'Milano Bergamo', 'Italia', 'EU', 45.67, 9.7, 'MIL'], ['MXP', 'Milano Malpensa', 'Italia', 'EU', 45.63, 8.72, 'MIL'],
  ['LIN', 'Milano Linate', 'Italia', 'EU', 45.45, 9.28, 'MIL'], ['VCE', 'Venezia', 'Italia', 'EU', 45.51, 12.35, 'VEN'], ['TSF', 'Treviso', 'Italia', 'EU', 45.65, 12.19, 'VEN'],
  ['BRI', 'Bari', 'Italia', 'EU', 41.14, 16.76], ['BDS', 'Brindisi', 'Italia', 'EU', 40.66, 17.95], ['PSR', 'Pescara', 'Italia', 'EU', 42.43, 14.18],
  ['PEG', 'Perugia', 'Italia', 'EU', 43.1, 12.51], ['CTA', 'Catania', 'Italia', 'EU', 37.47, 15.07], ['PMO', 'Palermo', 'Italia', 'EU', 38.18, 13.1],
  ['CAG', 'Cagliari', 'Italia', 'EU', 39.25, 9.06], ['OLB', 'Olbia', 'Italia', 'EU', 40.9, 9.52], ['TRN', 'Torino', 'Italia', 'EU', 45.2, 7.65],
  ['GOA', 'Genova', 'Italia', 'EU', 44.41, 8.84], ['VRN', 'Verona', 'Italia', 'EU', 45.4, 10.89],
  // Europa
  ['LHR', 'Londra Heathrow', 'Regno Unito', 'EU', 51.47, -0.45, 'LON'], ['LGW', 'Londra Gatwick', 'Regno Unito', 'EU', 51.15, -0.18, 'LON'],
  ['STN', 'Londra Stansted', 'Regno Unito', 'EU', 51.89, 0.24, 'LON'], ['LTN', 'Londra Luton', 'Regno Unito', 'EU', 51.87, -0.37, 'LON'],
  ['EDI', 'Edimburgo', 'Regno Unito', 'EU', 55.95, -3.37], ['MAN', 'Manchester', 'Regno Unito', 'EU', 53.35, -2.27], ['DUB', 'Dublino', 'Irlanda', 'EU', 53.42, -6.27],
  ['CDG', 'Parigi Charles de Gaulle', 'Francia', 'EU', 49.01, 2.55, 'PAR'], ['ORY', 'Parigi Orly', 'Francia', 'EU', 48.72, 2.38, 'PAR'], ['BVA', 'Parigi Beauvais', 'Francia', 'EU', 49.45, 2.11, 'PAR'],
  ['NCE', 'Nizza', 'Francia', 'EU', 43.66, 7.21], ['MRS', 'Marsiglia', 'Francia', 'EU', 43.44, 5.22], ['LYS', 'Lione', 'Francia', 'EU', 45.73, 5.08],
  ['AMS', 'Amsterdam', 'Paesi Bassi', 'EU', 52.31, 4.76], ['EIN', 'Eindhoven', 'Paesi Bassi', 'EU', 51.45, 5.37],
  ['BRU', 'Bruxelles', 'Belgio', 'EU', 50.9, 4.48, 'BRS'], ['CRL', 'Bruxelles Charleroi', 'Belgio', 'EU', 50.46, 4.45, 'BRS'],
  ['FRA', 'Francoforte', 'Germania', 'EU', 50.03, 8.57], ['MUC', 'Monaco di Baviera', 'Germania', 'EU', 48.35, 11.79], ['BER', 'Berlino', 'Germania', 'EU', 52.37, 13.52],
  ['HAM', 'Amburgo', 'Germania', 'EU', 53.63, 9.99], ['DUS', 'Düsseldorf', 'Germania', 'EU', 51.29, 6.77], ['CGN', 'Colonia', 'Germania', 'EU', 50.87, 7.14],
  ['VIE', 'Vienna', 'Austria', 'EU', 48.11, 16.57], ['ZRH', 'Zurigo', 'Svizzera', 'EU', 47.46, 8.55], ['GVA', 'Ginevra', 'Svizzera', 'EU', 46.24, 6.11],
  ['MAD', 'Madrid', 'Spagna', 'EU', 40.49, -3.57], ['BCN', 'Barcellona', 'Spagna', 'EU', 41.3, 2.08], ['PMI', 'Palma di Maiorca', 'Spagna', 'EU', 39.55, 2.74],
  ['IBZ', 'Ibiza', 'Spagna', 'EU', 38.87, 1.37], ['AGP', 'Malaga', 'Spagna', 'EU', 36.67, -4.5], ['SVQ', 'Siviglia', 'Spagna', 'EU', 37.42, -5.89],
  ['VLC', 'Valencia', 'Spagna', 'EU', 39.49, -0.48], ['ALC', 'Alicante', 'Spagna', 'EU', 38.28, -0.56], ['TFS', 'Tenerife', 'Spagna', 'EU', 28.04, -16.57],
  ['LPA', 'Gran Canaria', 'Spagna', 'EU', 27.93, -15.39], ['ACE', 'Lanzarote', 'Spagna', 'EU', 28.95, -13.61],
  ['LIS', 'Lisbona', 'Portogallo', 'EU', 38.77, -9.13], ['OPO', 'Porto', 'Portogallo', 'EU', 41.24, -8.68], ['FAO', 'Faro', 'Portogallo', 'EU', 37.01, -7.97],
  ['FNC', 'Madeira', 'Portogallo', 'EU', 32.69, -16.77], ['PDL', 'Azzorre', 'Portogallo', 'EU', 37.74, -25.7],
  ['ATH', 'Atene', 'Grecia', 'EU', 37.94, 23.94], ['JTR', 'Santorini', 'Grecia', 'EU', 36.4, 25.48], ['JMK', 'Mykonos', 'Grecia', 'EU', 37.44, 25.35],
  ['HER', 'Creta', 'Grecia', 'EU', 35.34, 25.18], ['CFU', 'Corfù', 'Grecia', 'EU', 39.6, 19.91], ['RHO', 'Rodi', 'Grecia', 'EU', 36.41, 28.09], ['SKG', 'Salonicco', 'Grecia', 'EU', 40.52, 22.97],
  ['IST', 'Istanbul', 'Turchia', 'EU', 41.26, 28.74, 'IST'], ['SAW', 'Istanbul Sabiha Gökçen', 'Turchia', 'EU', 40.9, 29.31, 'IST'], ['AYT', 'Antalya', 'Turchia', 'EU', 36.9, 30.8],
  ['CPH', 'Copenaghen', 'Danimarca', 'EU', 55.62, 12.65], ['ARN', 'Stoccolma', 'Svezia', 'EU', 59.65, 17.92], ['OSL', 'Oslo', 'Norvegia', 'EU', 60.19, 11.1],
  ['HEL', 'Helsinki', 'Finlandia', 'EU', 60.32, 24.96], ['KEF', 'Reykjavík', 'Islanda', 'EU', 63.99, -22.61], ['TOS', 'Tromsø', 'Norvegia', 'EU', 69.68, 18.92],
  ['RVN', 'Rovaniemi', 'Finlandia', 'EU', 66.56, 25.83], ['WAW', 'Varsavia', 'Polonia', 'EU', 52.17, 20.97], ['KRK', 'Cracovia', 'Polonia', 'EU', 50.08, 19.78],
  ['GDN', 'Danzica', 'Polonia', 'EU', 54.38, 18.47], ['PRG', 'Praga', 'Cechia', 'EU', 50.1, 14.26], ['BUD', 'Budapest', 'Ungheria', 'EU', 47.44, 19.26],
  ['OTP', 'Bucarest', 'Romania', 'EU', 44.57, 26.1], ['SOF', 'Sofia', 'Bulgaria', 'EU', 42.7, 23.41], ['BEG', 'Belgrado', 'Serbia', 'EU', 44.82, 20.31],
  ['ZAG', 'Zagabria', 'Croazia', 'EU', 45.74, 16.07], ['SPU', 'Spalato', 'Croazia', 'EU', 43.54, 16.3], ['DBV', 'Dubrovnik', 'Croazia', 'EU', 42.56, 18.27],
  ['TIA', 'Tirana', 'Albania', 'EU', 41.41, 19.72], ['MLA', 'Malta', 'Malta', 'EU', 35.86, 14.48], ['LCA', 'Cipro Larnaca', 'Cipro', 'EU', 34.88, 33.63],
  ['RIX', 'Riga', 'Lettonia', 'EU', 56.92, 23.97], ['VNO', 'Vilnius', 'Lituania', 'EU', 54.63, 25.29], ['TLL', 'Tallinn', 'Estonia', 'EU', 59.41, 24.83],
  ['TBS', 'Tbilisi', 'Georgia', 'EU', 41.67, 44.95], ['KUT', 'Kutaisi', 'Georgia', 'EU', 42.18, 42.48], ['EVN', 'Erevan', 'Armenia', 'EU', 40.15, 44.4],
  // le capitali che mancavano: Ovunque le mostra sempre, anche senza un prezzo
  ['LJU', 'Lubiana', 'Slovenia', 'EU', 46.22, 14.46], ['BTS', 'Bratislava', 'Slovacchia', 'EU', 48.17, 17.21], ['SKP', 'Skopje', 'Macedonia del Nord', 'EU', 41.96, 21.62],
  ['SJJ', 'Sarajevo', 'Bosnia ed Erzegovina', 'EU', 43.82, 18.33], ['TGD', 'Podgorica', 'Montenegro', 'EU', 42.36, 19.25], ['LUX', 'Lussemburgo', 'Lussemburgo', 'EU', 49.63, 6.21],
  ['RMO', 'Chișinău', 'Moldavia', 'EU', 46.93, 28.93], ['PRN', 'Pristina', 'Kosovo', 'EU', 42.57, 21.04], ['GYD', 'Baku', 'Azerbaigian', 'EU', 40.47, 50.05], ['ESB', 'Ankara', 'Turchia', 'EU', 40.13, 32.99],
  ['BSB', 'Brasilia', 'Brasile', 'LA', -15.87, -47.92], ['RBA', 'Rabat', 'Marocco', 'AF', 34.05, -6.75],
  // Medio Oriente e Nord Africa
  ['DXB', 'Dubai', 'Emirati Arabi', 'ME', 25.25, 55.36, 'DXB'], ['DWC', 'Dubai Al Maktoum', 'Emirati Arabi', 'ME', 24.9, 55.16, 'DXB'],
  ['AUH', 'Abu Dhabi', 'Emirati Arabi', 'ME', 24.43, 54.65], ['SHJ', 'Sharjah', 'Emirati Arabi', 'ME', 25.33, 55.52], ['DOH', 'Doha', 'Qatar', 'ME', 25.27, 51.61],
  ['BAH', 'Bahrein', 'Bahrein', 'ME', 26.27, 50.63], ['MCT', 'Mascate', 'Oman', 'ME', 23.59, 58.28], ['RUH', 'Riad', 'Arabia Saudita', 'ME', 24.96, 46.7],
  ['JED', 'Gedda', 'Arabia Saudita', 'ME', 21.68, 39.16], ['AMM', 'Amman', 'Giordania', 'ME', 31.72, 35.99], ['AQJ', 'Aqaba', 'Giordania', 'ME', 29.61, 35.02],
  ['TLV', 'Tel Aviv', 'Israele', 'ME', 32.01, 34.89], ['CAI', 'Il Cairo', 'Egitto', 'ME', 30.12, 31.41], ['HRG', 'Hurghada', 'Egitto', 'ME', 27.18, 33.8],
  ['SSH', 'Sharm el-Sheikh', 'Egitto', 'ME', 27.98, 34.39], ['RAK', 'Marrakech', 'Marocco', 'ME', 31.61, -8.04], ['CMN', 'Casablanca', 'Marocco', 'ME', 33.37, -7.59],
  ['FEZ', 'Fès', 'Marocco', 'ME', 33.93, -4.98], ['AGA', 'Agadir', 'Marocco', 'ME', 30.32, -9.41], ['TUN', 'Tunisi', 'Tunisia', 'ME', 36.85, 10.23],
  ['DJE', 'Djerba', 'Tunisia', 'ME', 33.87, 10.78], ['ALG', 'Algeri', 'Algeria', 'ME', 36.69, 3.22],
  // Africa
  ['ADD', 'Addis Abeba', 'Etiopia', 'AF', 8.98, 38.8], ['NBO', 'Nairobi', 'Kenya', 'AF', -1.32, 36.93], ['ZNZ', 'Zanzibar', 'Tanzania', 'AF', -6.22, 39.22],
  ['JRO', 'Kilimangiaro', 'Tanzania', 'AF', -3.43, 37.07], ['DAR', 'Dar es Salaam', 'Tanzania', 'AF', -6.88, 39.2], ['JNB', 'Johannesburg', 'Sudafrica', 'AF', -26.14, 28.24],
  ['CPT', 'Città del Capo', 'Sudafrica', 'AF', -33.97, 18.6], ['MRU', 'Mauritius', 'Mauritius', 'AF', -20.43, 57.68], ['SEZ', 'Seychelles', 'Seychelles', 'AF', -4.67, 55.52],
  ['RUN', 'Riunione', 'Francia (Riunione)', 'AF', -20.89, 55.51], ['TNR', 'Antananarivo', 'Madagascar', 'AF', -18.8, 47.48], ['NOS', 'Nosy Be', 'Madagascar', 'AF', -13.31, 48.31],
  ['DSS', 'Dakar', 'Senegal', 'AF', 14.67, -17.07], ['SID', 'Capo Verde Sal', 'Capo Verde', 'AF', 16.74, -22.95], ['ACC', 'Accra', 'Ghana', 'AF', 5.61, -0.17],
  ['LOS', 'Lagos', 'Nigeria', 'AF', 6.58, 3.32], ['KGL', 'Kigali', 'Ruanda', 'AF', -1.97, 30.14], ['WDH', 'Windhoek', 'Namibia', 'AF', -22.48, 17.47],
  // Asia
  ['DEL', 'Delhi', 'India', 'AS', 28.56, 77.1], ['BOM', 'Mumbai', 'India', 'AS', 19.09, 72.87], ['GOI', 'Goa', 'India', 'AS', 15.38, 73.83],
  ['BLR', 'Bangalore', 'India', 'AS', 13.2, 77.71], ['MAA', 'Chennai', 'India', 'AS', 12.99, 80.17], ['CMB', 'Colombo', 'Sri Lanka', 'AS', 7.18, 79.88],
  ['MLE', 'Maldive Malé', 'Maldive', 'AS', 4.19, 73.53], ['KTM', 'Kathmandu', 'Nepal', 'AS', 27.7, 85.36], ['DAC', 'Dacca', 'Bangladesh', 'AS', 23.84, 90.4],
  ['BKK', 'Bangkok Suvarnabhumi', 'Thailandia', 'AS', 13.69, 100.75, 'BKK'], ['DMK', 'Bangkok Don Mueang', 'Thailandia', 'AS', 13.91, 100.61, 'BKK'],
  ['HKT', 'Phuket', 'Thailandia', 'AS', 8.11, 98.32], ['CNX', 'Chiang Mai', 'Thailandia', 'AS', 18.77, 98.96], ['USM', 'Koh Samui', 'Thailandia', 'AS', 9.55, 100.06],
  ['KBV', 'Krabi', 'Thailandia', 'AS', 8.1, 98.99], ['SIN', 'Singapore', 'Singapore', 'AS', 1.36, 103.99], ['KUL', 'Kuala Lumpur', 'Malesia', 'AS', 2.75, 101.71],
  ['PEN', 'Penang', 'Malesia', 'AS', 5.3, 100.28], ['CGK', 'Giacarta', 'Indonesia', 'AS', -6.13, 106.66], ['DPS', 'Bali', 'Indonesia', 'AS', -8.75, 115.17],
  ['MNL', 'Manila', 'Filippine', 'AS', 14.51, 121.02], ['CEB', 'Cebu', 'Filippine', 'AS', 10.31, 123.98], ['SGN', 'Ho Chi Minh', 'Vietnam', 'AS', 10.82, 106.65],
  ['HAN', 'Hanoi', 'Vietnam', 'AS', 21.22, 105.81], ['DAD', 'Da Nang', 'Vietnam', 'AS', 16.04, 108.2], ['SAI', 'Siem Reap', 'Cambogia', 'AS', 13.37, 104.22],
  ['HKG', 'Hong Kong', 'Hong Kong', 'AS', 22.31, 113.91], ['TPE', 'Taipei', 'Taiwan', 'AS', 25.08, 121.23],
  ['PEK', 'Pechino Capital', 'Cina', 'AS', 40.08, 116.58, 'BJS'], ['PKX', 'Pechino Daxing', 'Cina', 'AS', 39.51, 116.41, 'BJS'],
  ['PVG', 'Shanghai', 'Cina', 'AS', 31.14, 121.81], ['CAN', 'Canton', 'Cina', 'AS', 23.39, 113.3], ['ICN', 'Seul', 'Corea del Sud', 'AS', 37.46, 126.44],
  ['NRT', 'Tokyo Narita', 'Giappone', 'AS', 35.77, 140.39, 'TYO'], ['HND', 'Tokyo Haneda', 'Giappone', 'AS', 35.55, 139.78, 'TYO'],
  ['KIX', 'Osaka Kansai', 'Giappone', 'AS', 34.43, 135.24], ['NGO', 'Nagoya', 'Giappone', 'AS', 34.86, 136.81], ['FUK', 'Fukuoka', 'Giappone', 'AS', 33.59, 130.45],
  ['CTS', 'Sapporo', 'Giappone', 'AS', 42.78, 141.69], ['OKA', 'Okinawa', 'Giappone', 'AS', 26.2, 127.65], ['ALA', 'Almaty', 'Kazakistan', 'AS', 43.35, 77.04],
  ['TAS', 'Tashkent', 'Uzbekistan', 'AS', 41.26, 69.28], ['SKD', 'Samarcanda', 'Uzbekistan', 'AS', 39.7, 66.98],
  // Nord America
  ['JFK', 'New York JFK', 'Stati Uniti', 'NA', 40.64, -73.78, 'NYC'], ['EWR', 'New York Newark', 'Stati Uniti', 'NA', 40.69, -74.17, 'NYC'],
  ['LGA', 'New York LaGuardia', 'Stati Uniti', 'NA', 40.78, -73.87, 'NYC'], ['BOS', 'Boston', 'Stati Uniti', 'NA', 42.36, -71.01],
  ['IAD', 'Washington', 'Stati Uniti', 'NA', 38.95, -77.46], ['ORD', 'Chicago', 'Stati Uniti', 'NA', 41.97, -87.91], ['ATL', 'Atlanta', 'Stati Uniti', 'NA', 33.64, -84.43],
  ['MIA', 'Miami', 'Stati Uniti', 'NA', 25.79, -80.29, 'MFL'], ['FLL', 'Fort Lauderdale', 'Stati Uniti', 'NA', 26.07, -80.15, 'MFL'], ['MCO', 'Orlando', 'Stati Uniti', 'NA', 28.43, -81.31],
  ['LAX', 'Los Angeles', 'Stati Uniti', 'NA', 33.94, -118.41], ['SFO', 'San Francisco', 'Stati Uniti', 'NA', 37.62, -122.38], ['LAS', 'Las Vegas', 'Stati Uniti', 'NA', 36.08, -115.15],
  ['SEA', 'Seattle', 'Stati Uniti', 'NA', 47.45, -122.31], ['DEN', 'Denver', 'Stati Uniti', 'NA', 39.86, -104.67], ['DFW', 'Dallas', 'Stati Uniti', 'NA', 32.9, -97.04],
  ['IAH', 'Houston', 'Stati Uniti', 'NA', 29.98, -95.34], ['PHL', 'Filadelfia', 'Stati Uniti', 'NA', 39.87, -75.24], ['HNL', 'Honolulu', 'Stati Uniti', 'NA', 21.32, -157.92],
  ['YYZ', 'Toronto', 'Canada', 'NA', 43.68, -79.63], ['YUL', 'Montréal', 'Canada', 'NA', 45.47, -73.74], ['YVR', 'Vancouver', 'Canada', 'NA', 49.19, -123.18],
  ['MEX', 'Città del Messico', 'Messico', 'NA', 19.44, -99.07], ['CUN', 'Cancún', 'Messico', 'NA', 21.04, -86.87],
  // America Latina e Caraibi
  ['HAV', "L'Avana", 'Cuba', 'LA', 22.99, -82.41], ['VRA', 'Varadero', 'Cuba', 'LA', 23.03, -81.44], ['PUJ', 'Punta Cana', 'Rep. Dominicana', 'LA', 18.57, -68.36],
  ['SDQ', 'Santo Domingo', 'Rep. Dominicana', 'LA', 18.43, -69.67], ['MBJ', 'Montego Bay', 'Giamaica', 'LA', 18.5, -77.91], ['PTP', 'Guadalupa', 'Francia (Guadalupa)', 'LA', 16.27, -61.53],
  ['FDF', 'Martinica', 'Francia (Martinica)', 'LA', 14.59, -61.0], ['SJU', 'San Juan', 'Porto Rico', 'LA', 18.44, -66.0], ['AUA', 'Aruba', 'Aruba', 'LA', 12.5, -70.02],
  ['CUR', 'Curaçao', 'Curaçao', 'LA', 12.19, -68.96], ['SJO', 'San José', 'Costa Rica', 'LA', 9.99, -84.21], ['PTY', 'Panamá', 'Panamá', 'LA', 9.07, -79.38],
  ['BOG', 'Bogotà', 'Colombia', 'LA', 4.7, -74.15], ['CTG', 'Cartagena', 'Colombia', 'LA', 10.44, -75.51], ['MDE', 'Medellín', 'Colombia', 'LA', 6.16, -75.42],
  ['UIO', 'Quito', 'Ecuador', 'LA', -0.13, -78.36], ['LIM', 'Lima', 'Perù', 'LA', -12.02, -77.11], ['CUZ', 'Cusco', 'Perù', 'LA', -13.54, -71.94],
  ['GRU', 'San Paolo', 'Brasile', 'LA', -23.43, -46.47], ['GIG', 'Rio de Janeiro', 'Brasile', 'LA', -22.81, -43.25], ['SSA', 'Salvador de Bahia', 'Brasile', 'LA', -12.91, -38.33],
  ['FOR', 'Fortaleza', 'Brasile', 'LA', -3.78, -38.53], ['EZE', 'Buenos Aires', 'Argentina', 'LA', -34.82, -58.54], ['SCL', 'Santiago del Cile', 'Cile', 'LA', -33.39, -70.79],
  ['MVD', 'Montevideo', 'Uruguay', 'LA', -34.84, -56.03],
  // Oceania
  ['SYD', 'Sydney', 'Australia', 'OC', -33.95, 151.18], ['MEL', 'Melbourne', 'Australia', 'OC', -37.67, 144.84], ['BNE', 'Brisbane', 'Australia', 'OC', -27.38, 153.12],
  ['PER', 'Perth', 'Australia', 'OC', -31.94, 115.97], ['AKL', 'Auckland', 'Nuova Zelanda', 'OC', -37.01, 174.79], ['PPT', 'Tahiti', 'Polinesia francese', 'OC', -17.55, -149.61],
  ['NAN', 'Figi', 'Figi', 'OC', -17.76, 177.44],
  // aeroporti che compaiono nei dati di Aviasales da Roma
  ['WMI', 'Varsavia Modlin', 'Polonia', 'EU', 52.45, 20.65, 'WAW'], ['NYO', 'Stoccolma Skavsta', 'Svezia', 'EU', 58.79, 16.91, 'ARN'], ['SXB', 'Strasburgo', 'Francia', 'EU', 48.54, 7.63],
  ['TFN', 'Tenerife Nord', 'Spagna', 'EU', 28.48, -16.34, 'TFS'], ['SPX', 'Il Cairo Sphinx', 'Egitto', 'ME', 30.11, 30.89, 'CAI'], ['RMF', 'Marsa Alam', 'Egitto', 'ME', 25.56, 34.58],
  ['NQZ', 'Astana', 'Kazakistan', 'AS', 51.02, 71.47], ['AKX', 'Aqtöbe', 'Kazakistan', 'AS', 50.25, 57.21], ['CIT', 'Shymkent', 'Kazakistan', 'AS', 42.36, 69.48],
  ['ISB', 'Islamabad', 'Pakistan', 'AS', 33.55, 72.83], ['HGH', 'Hangzhou', 'Cina', 'AS', 30.23, 120.43], ['TFU', 'Chengdu', 'Cina', 'AS', 30.31, 104.44],
  ['TAO', 'Qingdao', 'Cina', 'AS', 36.36, 120.09], ['SZX', 'Shenzhen', 'Cina', 'AS', 22.64, 113.81], ['ABJ', 'Abidjan', "Costa d'Avorio", 'AF', 5.26, -3.93],
  ['REC', 'Recife', 'Brasile', 'LA', -8.13, -34.92],
];

export const AIRPORTS = RAW.map(([iata, city, country, region, lat, lon, metro]) => ({ iata, city, country, region, lat, lon, metro: metro || null }));
export const BY_IATA = new Map(AIRPORTS.map((a) => [a.iata, a]));
// le capitali (codice di città o d'aeroporto): in Ovunque ci sono sempre, con il prezzo se l'ho visto, se no «da vedere»
export const CAPITALS = ('LON PAR MAD LIS BER AMS BRU VIE PRG BUD WAW CPH ARN OSL HEL DUB ATH OTP SOF BEG ZAG LJU BTS TIA SKP SJJ TGD VNO RIX TLL KEF LUX MLA RMO PRN TBS EVN GYD ESB '
  + 'IAD MEX BOG LIM SCL EZE BSB HAV TYO ICN BJS BKK HAN KUL SIN CGK MNL DEL KTM CMB AUH DOH AMM CAI RBA TUN ALG NBO ADD DSS ACC').split(' ');
export const METROS = {
  ROM: 'Roma', MIL: 'Milano', VEN: 'Venezia', LON: 'Londra', PAR: 'Parigi', BRS: 'Bruxelles', IST: 'Istanbul', DXB: 'Dubai', BKK: 'Bangkok',
  BJS: 'Pechino', TYO: 'Tokyo', NYC: 'New York', MFL: 'Miami',
};

// Altri nomi con cui la gente cerca una meta: paese o regione → aeroporto principale
const ALIASES = {
  londra: 'LON', london: 'LON', parigi: 'PAR', paris: 'PAR', tokyo: 'TYO', tokio: 'TYO', giappone: 'TYO', japan: 'TYO', 'new york': 'NYC', nyc: 'NYC',
  'stati uniti': 'NYC', usa: 'NYC', america: 'NYC', thailandia: 'BKK', thailand: 'BKK', bangkok: 'BKK', islanda: 'KEF', iceland: 'KEF',
  brasile: 'GRU', argentina: 'EZE', messico: 'MEX', 'india': 'DEL', cina: 'PVG', corea: 'ICN', vietnam: 'SGN', indonesia: 'DPS', bali: 'DPS',
  maldive: 'MLE', 'sri lanka': 'CMB', kenya: 'NBO', tanzania: 'ZNZ', sudafrica: 'CPT', australia: 'SYD', 'nuova zelanda': 'AKL', egitto: 'CAI',
  marocco: 'RAK', giordania: 'AMM', 'emirati': 'DXB', dubai: 'DXB', cuba: 'HAV', caraibi: 'PUJ', 'costa rica': 'SJO', perù: 'LIM', peru: 'LIM',
  colombia: 'BOG', cile: 'SCL', canada: 'YYZ', portogallo: 'LIS', spagna: 'MAD', grecia: 'ATH', turchia: 'IST', irlanda: 'DUB', scozia: 'EDI',
  norvegia: 'OSL', lapponia: 'RVN', finlandia: 'HEL', polonia: 'KRK', ungheria: 'BUD', 'repubblica ceca': 'PRG', georgia: 'TBS', uzbekistan: 'TAS',
  filippine: 'MNL', malesia: 'KUL', nepal: 'KTM', cambogia: 'SAI', 'hong kong': 'HKG', taiwan: 'TPE', seychelles: 'SEZ', mauritius: 'MRU',
  madagascar: 'NOS', zanzibar: 'ZNZ', canarie: 'TFS', 'capo verde': 'SID', hawaii: 'HNL', 'polinesia': 'PPT', tahiti: 'PPT', figi: 'NAN',
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

// Gli aeroporti di una meta: un IATA, un gruppo cittadino (TYO) o un nome libero
export function resolvePlace(q) {
  if (!q) return null;
  const raw = String(q).trim(), up = raw.toUpperCase();
  if (METROS[up]) return { code: up, name: METROS[up], airports: AIRPORTS.filter((a) => a.metro === up) };
  if (BY_IATA.has(up)) { const a = BY_IATA.get(up); return a.metro ? { code: a.metro, name: METROS[a.metro], airports: AIRPORTS.filter((x) => x.metro === a.metro), exact: a } : { code: a.iata, name: a.city, airports: [a] }; }
  const n = norm(raw);
  if (ALIASES[n]) return resolvePlace(ALIASES[n]);
  const hit = AIRPORTS.filter((a) => norm(a.city).includes(n) || norm(a.country) === n);
  if (!hit.length) return null;
  const m = hit[0].metro;
  if (m) return { code: m, name: METROS[m], airports: AIRPORTS.filter((a) => a.metro === m) };
  return { code: hit[0].iata, name: hit[0].city, airports: [hit[0]] };
}

export function searchAirports(q, limit = 8) {
  const n = norm(q); if (!n) return [];
  const out = [];
  for (const [code, name] of Object.entries(METROS)) if (norm(name).startsWith(n) || code.toLowerCase() === n) out.push({ code, label: `${name} (tutti gli aeroporti)`, kind: 'metro' });
  for (const a of AIRPORTS) {
    const score = a.iata.toLowerCase() === n ? 0 : norm(a.city).startsWith(n) ? 1 : norm(a.city).includes(n) ? 2 : norm(a.country).startsWith(n) ? 3 : 9;
    if (score < 9) out.push({ code: a.iata, label: `${a.city} · ${a.iata}`, country: a.country, kind: 'airport', score });
  }
  for (const [k, v] of Object.entries(ALIASES)) if (k.startsWith(n) && !out.some((o) => o.code === v)) out.push({ code: v, label: `${k[0].toUpperCase() + k.slice(1)} → ${v}`, kind: 'alias', score: 4 });
  return out.sort((a, b) => (a.score ?? -1) - (b.score ?? -1)).slice(0, limit);
}

export function km(a, b) {
  const A = typeof a === 'string' ? BY_IATA.get(a) : a, B = typeof b === 'string' ? BY_IATA.get(b) : b;
  if (!A || !B) return NaN;
  const r = Math.PI / 180, dLat = (B.lat - A.lat) * r, dLon = (B.lon - A.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(A.lat * r) * Math.cos(B.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// ------------------------------------------------------------------ partire da Roma senza partire da Roma
// Il primo trucco: un aeroporto vicino che costa meno. Tempo e costo da Roma Termini, stime di listino
// per un biglietto preso con qualche settimana di anticipo. Sono stime: il sito le mostra come tali.
export const HOME = ['FCO', 'CIA'];
export const GROUND_FROM_ROME = {
  FCO: { min: 32, eur: 14, how: 'Leonardo Express da Termini' },
  CIA: { min: 40, eur: 6, how: 'bus da Termini' },
  NAP: { min: 105, eur: 32, how: 'Frecciarossa per Napoli Centrale + Alibus' },
  PSR: { min: 150, eur: 16, how: 'bus diretto da Tiburtina' },
  PEG: { min: 165, eur: 18, how: 'bus da Tiburtina' },
  FLR: { min: 120, eur: 38, how: 'Frecciarossa per Firenze SMN + tramvia T2' },
  PSA: { min: 190, eur: 42, how: 'treno per Pisa Centrale + Pisa Mover' },
  BLQ: { min: 150, eur: 48, how: 'Frecciarossa per Bologna + Marconi Express' },
  BRI: { min: 270, eur: 35, how: 'treno o bus per Bari + navetta' },
  BGY: { min: 250, eur: 58, how: 'Frecciarossa per Milano Centrale + bus' },
  MXP: { min: 235, eur: 62, how: 'Frecciarossa per Milano Centrale + Malpensa Express' },
  LIN: { min: 215, eur: 55, how: 'Frecciarossa per Milano + M4' },
  VCE: { min: 250, eur: 55, how: 'Frecciarossa per Venezia Mestre + bus' },
  TSF: { min: 270, eur: 58, how: 'Frecciarossa per Venezia Mestre + bus per Treviso' },
};
export const ALT_ORIGINS = Object.keys(GROUND_FROM_ROME).filter((c) => !HOME.includes(c));

// Cambio aeroporto dentro la stessa città, per gli auto-trasferimenti: minuti e euro di stima
export function transferBetween(a, b) {
  if (a === b) return { min: 0, eur: 0 };
  const A = BY_IATA.get(a), B = BY_IATA.get(b);
  if (A?.metro && A.metro === B?.metro) return { min: Math.round(70 + km(A, B) * 1.2), eur: Math.round(12 + km(A, B) * 0.35) };
  return null;
}

export function regionOf(code) { const a = BY_IATA.get(code) || AIRPORTS.find((x) => x.metro === code); return a?.region || null; }
export function cityOf(code) { if (METROS[code]) return METROS[code]; return BY_IATA.get(code)?.city || code; }

// La partenza: Roma (con gli aeroporti raggiungibili in treno) o qualsiasi città o aeroporto.
// Ritorna { code, name, airports, main, alts, isRome, lon, lat }
export function originOf(text) {
  const p = resolvePlace(text || 'ROM'); if (!p || !p.airports?.length) return null;
  const iatas = p.airports.map((a) => a.iata), main = p.airports[0], isRome = p.code === 'ROM' || iatas.some((c) => HOME.includes(c));
  if (isRome) { const fco = BY_IATA.get('FCO'); return { code: 'ROM', name: 'Roma', airports: HOME, main: fco, alts: ALT_ORIGINS, isRome: true, lon: fco.lon, lat: fco.lat }; }
  const alts = AIRPORTS.filter((a) => !iatas.includes(a.iata) && !(p.code && a.metro === p.code) && km(main, a) >= 60 && km(main, a) <= 320).sort((x, y) => km(main, x) - km(main, y)).map((a) => a.iata).slice(0, 5);
  return { code: p.code, name: METROS[p.code] || main.city.replace(/ (Fiumicino|Ciampino|Malpensa|Linate|Bergamo|Heathrow|Gatwick|Stansted|Luton|Orly|Charles de Gaulle)$/, ''), airports: iatas, main, alts, isRome: false, lon: main.lon, lat: main.lat };
}
