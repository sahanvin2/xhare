export interface DistrictGeo {
  name: string;
  towns: string[];
}

export interface ProvinceGeo {
  province: string;
  districts: DistrictGeo[];
}

export const SRI_LANKA_GEO: ProvinceGeo[] = [
  {
    province: 'Western',
    districts: [
      {
        name: 'Colombo',
        towns: [
          'Colombo 1-15 (Fort, Kollupitiya, Bambalapitiya)',
          'Nugegoda',
          'Dehiwala',
          'Mount Lavinia',
          'Moratuwa',
          'Maharagama',
          'Kaduwela',
          'Battaramulla',
          'Malabe',
          'Homagama',
          'Kottawa',
          'Piliyandala',
          'Rajagiriya',
          'Kolonnawa',
          'Athurugiriya',
        ],
      },
      {
        name: 'Gampaha',
        towns: [
          'Negombo',
          'Gampaha Town',
          'Kelaniya',
          'Wattala',
          'Ja-Ela',
          'Kadawatha',
          'Kiribathgoda',
          'Minuwangoda',
          'Mirigama',
          'Divulapitiya',
          'Veyangoda',
          'Nittambuwa',
          'Ragama',
          'Kandana',
        ],
      },
      {
        name: 'Kalutara',
        towns: [
          'Panadura',
          'Kalutara Town',
          'Horana',
          'Beruwala',
          'Wadduwa',
          'Matugama',
          'Aluthgama',
          'Bandaragama',
          'Ingiriya',
          'Agalawatta',
        ],
      },
    ],
  },
  {
    province: 'Central',
    districts: [
      {
        name: 'Kandy',
        towns: [
          'Kandy City',
          'Peradeniya',
          'Katugastota',
          'Gampola',
          'Nawalapitiya',
          'Kundasale',
          'Akurana',
          'Digana',
          'Pilimathalawa',
          'Wattegama',
          'Teldeniya',
        ],
      },
      {
        name: 'Matale',
        towns: [
          'Matale Town',
          'Dambulla',
          'Sigiriya',
          'Galewela',
          'Ukuwela',
          'Rattota',
          'Naula',
          'Pallepola',
        ],
      },
      {
        name: 'Nuwara Eliya',
        towns: [
          'Nuwara Eliya Town',
          'Hatton',
          'Talawakelle',
          'Ginigathena',
          'Maskeliya',
          'Walapane',
          'Hanguranketha',
          'Nanu Oya',
        ],
      },
    ],
  },
  {
    province: 'Sabaragamuwa',
    districts: [
      {
        name: 'Kegalle',
        towns: [
          'Rambukkana',
          'Mawanella',
          'Kegalle Town',
          'Warakapola',
          'Yatiyantota',
          'Ruwanwella',
          'Dehiowita',
          'Deraniyagala',
          'Galigamuwa',
          'Aranayaka',
          'Kitulgala',
        ],
      },
      {
        name: 'Ratnapura',
        towns: [
          'Ratnapura Town',
          'Balangoda',
          'Embilipitiya',
          'Pelmadulla',
          'Kuruwita',
          'Eheliyagoda',
          'Rakwana',
          'Kahawatta',
          'Kalawana',
        ],
      },
    ],
  },
  {
    province: 'Southern',
    districts: [
      {
        name: 'Galle',
        towns: [
          'Galle Fort & City',
          'Hikkaduwa',
          'Karapitiya',
          'Ambalangoda',
          'Baddegama',
          'Elpitiya',
          'Bentota',
          'Ahangama',
          'Koggala',
        ],
      },
      {
        name: 'Matara',
        towns: [
          'Matara City',
          'Weligama',
          'Mirissa',
          'Dikwella',
          'Akuressa',
          'Hakmana',
          'Kamburupitiya',
          'Deniyaya',
        ],
      },
      {
        name: 'Hambantota',
        towns: [
          'Hambantota Town',
          'Tangalle',
          'Beliatta',
          'Tissamaharama',
          'Ambalantota',
          'Walasmulla',
          'Middeniya',
        ],
      },
    ],
  },
  {
    province: 'North Western',
    districts: [
      {
        name: 'Kurunegala',
        towns: [
          'Kurunegala Town',
          'Kuliyapitiya',
          'Narammala',
          'Wariyapola',
          'Pannala',
          'Polgahawela',
          'Ibbagamuwa',
          'Alawwa',
          'Giriulla',
          'Mawathagama',
        ],
      },
      {
        name: 'Puttalam',
        towns: [
          'Puttalam Town',
          'Chilaw',
          'Wennappuwa',
          'Marawila',
          'Dankotuwa',
          'Anamaduwa',
          'Kalpitiya',
          'Nattandiya',
        ],
      },
    ],
  },
  {
    province: 'North Central',
    districts: [
      {
        name: 'Anuradhapura',
        towns: [
          'Anuradhapura City',
          'Kekirawa',
          'Medawachchiya',
          'Tambuttegama',
          'Eppawala',
          'Mihintale',
          'Nochchiyagama',
        ],
      },
      {
        name: 'Polonnaruwa',
        towns: [
          'Polonnaruwa Town',
          'Kaduruwela',
          'Hingurakgoda',
          'Medirigiriya',
          'Bakamuna',
        ],
      },
    ],
  },
  {
    province: 'Northern',
    districts: [
      {
        name: 'Jaffna',
        towns: [
          'Jaffna City',
          'Nallur',
          'Chavakachcheri',
          'Point Pedro',
          'Chunnakam',
          'Kopay',
          'Karainagar',
          'Velanai',
        ],
      },
      {
        name: 'Kilinochchi',
        towns: ['Kilinochchi Town', 'Paranthan', 'Pallai', 'Pooneryn'],
      },
      {
        name: 'Mannar',
        towns: ['Mannar Town', 'Pesalai', 'Murunkan', 'Talaimannar'],
      },
      {
        name: 'Vavuniya',
        towns: ['Vavuniya Town', 'Nedunkeni', 'Cheddikulam'],
      },
      {
        name: 'Mullaitivu',
        towns: ['Mullaitivu Town', 'Puthukkudiyiruppu', 'Oddusuddan', 'Mallavi'],
      },
    ],
  },
  {
    province: 'Eastern',
    districts: [
      {
        name: 'Batticaloa',
        towns: ['Batticaloa Town', 'Kattankudy', 'Eravur', 'Valachchenai', 'Kaluwanchikudy'],
      },
      {
        name: 'Ampara',
        towns: ['Ampara Town', 'Kalmunai', 'Akkaraipattu', 'Sammanthurai', 'Pottuvil', 'Sainthamaruthu'],
      },
      {
        name: 'Trincomalee',
        towns: ['Trincomalee Town', 'Kinniya', 'Muttur', 'Kantale', 'Nilaveli'],
      },
    ],
  },
  {
    province: 'Uva',
    districts: [
      {
        name: 'Badulla',
        towns: [
          'Badulla Town',
          'Bandarawela',
          'Ella',
          'Haputale',
          'Welimada',
          'Mahiyanganaya',
          'Diyatalawa',
          'Hali Ela',
        ],
      },
      {
        name: 'Monaragala',
        towns: ['Monaragala Town', 'Wellawaya', 'Buttala', 'Bibile', 'Kataragama'],
      },
    ],
  },
];

export const ALL_SRI_LANKA_DISTRICTS: string[] = SRI_LANKA_GEO.flatMap((p) =>
  p.districts.map((d) => d.name),
);

export const ALL_SRI_LANKA_TOWNS: Array<{ town: string; district: string; province: string }> =
  SRI_LANKA_GEO.flatMap((p) =>
    p.districts.flatMap((d) =>
      d.towns.map((town) => ({
        town,
        district: d.name,
        province: p.province,
      })),
    ),
  );

export function searchSriLankaLocations(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return ALL_SRI_LANKA_TOWNS.filter(
    (item) =>
      item.town.toLowerCase().includes(q) ||
      item.district.toLowerCase().includes(q) ||
      item.province.toLowerCase().includes(q),
  ).slice(0, 15);
}
