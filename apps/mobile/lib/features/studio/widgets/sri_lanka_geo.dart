import 'dart:ui' show Offset;

/// Geographically accurate Sri Lanka coastline polygon in [lng, lat] degrees
/// (Jaffna Peninsula -> Trincomalee -> Batticaloa -> Hambantota -> Galle ->
/// Colombo -> Puttalam -> Mannar), mirrored from the web dotted map.
const List<Offset> sriLankaCoastline = <Offset>[
  Offset(80.02, 9.83),
  Offset(80.24, 9.81),
  Offset(80.28, 9.65),
  Offset(80.42, 9.48),
  Offset(80.66, 9.28),
  Offset(80.84, 9.05),
  Offset(81.10, 8.85),
  Offset(81.24, 8.58),
  Offset(81.42, 8.30),
  Offset(81.57, 7.95),
  Offset(81.74, 7.72),
  Offset(81.86, 7.42),
  Offset(81.88, 7.12),
  Offset(81.83, 6.84),
  Offset(81.68, 6.55),
  Offset(81.46, 6.26),
  Offset(81.14, 6.10),
  Offset(80.78, 5.98),
  Offset(80.52, 5.93),
  Offset(80.22, 6.02),
  Offset(80.02, 6.20),
  Offset(79.96, 6.54),
  Offset(79.88, 6.84),
  Offset(79.84, 7.12),
  Offset(79.82, 7.45),
  Offset(79.79, 7.80),
  Offset(79.74, 8.18),
  Offset(79.83, 8.46),
  Offset(79.90, 8.74),
  Offset(79.89, 8.98),
  Offset(79.96, 9.22),
  Offset(80.04, 9.45),
  Offset(79.92, 9.66),
];

const double sriLankaMinLng = 79.52;
const double sriLankaMaxLng = 82.05;
const double sriLankaMinLat = 5.82;
const double sriLankaMaxLat = 9.95;

const double sriLankaMapWidth = 280;
const double sriLankaMapHeight = 380;
const double sriLankaMapPadX = 24;
const double sriLankaMapPadY = 18;
const double sriLankaDotStep = 0.115;

/// Projects lng/lat into the 280x380 dotted-map design space.
Offset projectSriLanka(double lng, double lat) {
  final x =
      sriLankaMapPadX +
      ((lng - sriLankaMinLng) / (sriLankaMaxLng - sriLankaMinLng)) *
          (sriLankaMapWidth - sriLankaMapPadX * 2);
  final y =
      sriLankaMapPadY +
      ((sriLankaMaxLat - lat) / (sriLankaMaxLat - sriLankaMinLat)) *
          (sriLankaMapHeight - sriLankaMapPadY * 2);
  return Offset(x, y);
}

/// Ray-casting point-in-polygon against the coastline in lng/lat space.
bool pointInSriLankaPolygon(double lng, double lat) {
  var inside = false;
  for (
    var i = 0, j = sriLankaCoastline.length - 1;
    i < sriLankaCoastline.length;
    j = i++
  ) {
    final xi = sriLankaCoastline[i].dx;
    final yi = sriLankaCoastline[i].dy;
    final xj = sriLankaCoastline[j].dx;
    final yj = sriLankaCoastline[j].dy;
    final intersect =
        (yi > lat) != (yj > lat) &&
        lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

class SriLankaMapDot {
  final double x;
  final double y;
  final double lng;
  final double lat;
  const SriLankaMapDot(this.x, this.y, this.lng, this.lat);
}

List<SriLankaMapDot> _generateSriLankaDots() {
  final dots = <SriLankaMapDot>[];
  for (
    var lat = sriLankaMinLat;
    lat <= sriLankaMaxLat;
    lat += sriLankaDotStep
  ) {
    for (
      var lng = sriLankaMinLng;
      lng <= sriLankaMaxLng;
      lng += sriLankaDotStep
    ) {
      if (!pointInSriLankaPolygon(lng, lat)) continue;
      final point = projectSriLanka(lng, lat);
      dots.add(SriLankaMapDot(point.dx, point.dy, lng, lat));
    }
  }
  return dots;
}

/// Precomputed dot matrix forming the island silhouette.
final List<SriLankaMapDot> sriLankaMapDots = _generateSriLankaDots();

class SriLankaDistrict {
  final String key;
  final String name;
  final String province;
  final double lat;
  final double lng;
  final List<String> aliases;
  final List<String> towns;
  const SriLankaDistrict({
    required this.key,
    required this.name,
    required this.province,
    required this.lat,
    required this.lng,
    this.aliases = const <String>[],
    required this.towns,
  });
}

/// All 25 Sri Lankan districts with province, geographic center and the full
/// town list used for town -> district resolution.
const List<SriLankaDistrict> sriLankaDistricts = <SriLankaDistrict>[
  SriLankaDistrict(
    key: 'colombo',
    name: 'Colombo',
    province: 'Western',
    lat: 6.9271,
    lng: 79.8612,
    aliases: <String>[
      'local',
      'kotte',
      'colombo 1-15',
      'dehiwala',
      'maharagama',
      'moratuwa',
      'nugegoda',
      'homagama',
    ],
    towns: <String>[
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
  ),
  SriLankaDistrict(
    key: 'gampaha',
    name: 'Gampaha',
    province: 'Western',
    lat: 7.0873,
    lng: 80.0144,
    aliases: <String>[
      'negombo',
      'katunayake',
      'seeduwa',
      'gampaha',
      'kelaniya',
      'kadawatha',
      'ja-ela',
      'wattala',
      'minuwangoda',
      'veyangoda',
    ],
    towns: <String>[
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
  ),
  SriLankaDistrict(
    key: 'kalutara',
    name: 'Kalutara',
    province: 'Western',
    lat: 6.5854,
    lng: 79.9607,
    aliases: <String>[
      'kalutara',
      'panadura',
      'beruwala',
      'horana',
      'aluthgama',
      'wadduwa',
      'matugama',
    ],
    towns: <String>[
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
  ),
  SriLankaDistrict(
    key: 'kandy',
    name: 'Kandy',
    province: 'Central',
    lat: 7.2906,
    lng: 80.6337,
    aliases: <String>[
      'kandy',
      'peradeniya',
      'katugastota',
      'gampola',
      'nawalapitiya',
      'kundasale',
    ],
    towns: <String>[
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
  ),
  SriLankaDistrict(
    key: 'matale',
    name: 'Matale',
    province: 'Central',
    lat: 7.4675,
    lng: 80.6234,
    aliases: <String>['matale', 'dambulla', 'sigiriya', 'galewela', 'ukuwela'],
    towns: <String>[
      'Matale Town',
      'Dambulla',
      'Sigiriya',
      'Galewela',
      'Ukuwela',
      'Rattota',
      'Naula',
      'Pallepola',
    ],
  ),
  SriLankaDistrict(
    key: 'nuwara-eliya',
    name: 'Nuwara Eliya',
    province: 'Central',
    lat: 6.9497,
    lng: 80.7891,
    aliases: <String>[
      'nuwara eliya',
      'hatton',
      'talawakelle',
      'talawakele',
      'maskeliya',
      'nanu oya',
    ],
    towns: <String>[
      'Nuwara Eliya Town',
      'Hatton',
      'Talawakelle',
      'Ginigathena',
      'Maskeliya',
      'Walapane',
      'Hanguranketha',
      'Nanu Oya',
    ],
  ),
  SriLankaDistrict(
    key: 'kegalle',
    name: 'Kegalle',
    province: 'Sabaragamuwa',
    lat: 7.2523,
    lng: 80.3436,
    aliases: <String>[
      'kegalle',
      'mawanella',
      'warakapola',
      'rambukkana',
      'ruwanwella',
      'deraniyagala',
      'kitulgala',
    ],
    towns: <String>[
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
  ),
  SriLankaDistrict(
    key: 'ratnapura',
    name: 'Ratnapura',
    province: 'Sabaragamuwa',
    lat: 6.7056,
    lng: 80.3847,
    aliases: <String>[
      'ratnapura',
      'embilipitiya',
      'balangoda',
      'pelmadulla',
      'eheliyagoda',
      'ehaliyagoda',
      'kuruwita',
    ],
    towns: <String>[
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
  ),
  SriLankaDistrict(
    key: 'galle',
    name: 'Galle',
    province: 'Southern',
    lat: 6.0535,
    lng: 80.221,
    aliases: <String>[
      'galle',
      'hikkaduwa',
      'karapitiya',
      'ambalangoda',
      'elpitiya',
      'baddegama',
      'bentota',
    ],
    towns: <String>[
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
  ),
  SriLankaDistrict(
    key: 'matara',
    name: 'Matara',
    province: 'Southern',
    lat: 5.9549,
    lng: 80.555,
    aliases: <String>[
      'matara',
      'weligama',
      'mirissa',
      'dikwella',
      'akuressa',
      'hakmana',
    ],
    towns: <String>[
      'Matara City',
      'Weligama',
      'Mirissa',
      'Dikwella',
      'Akuressa',
      'Hakmana',
      'Kamburupitiya',
      'Deniyaya',
    ],
  ),
  SriLankaDistrict(
    key: 'hambantota',
    name: 'Hambantota',
    province: 'Southern',
    lat: 6.1429,
    lng: 81.1212,
    aliases: <String>[
      'hambantota',
      'tangalle',
      'tissamaharama',
      'ambalantota',
      'beliatta',
    ],
    towns: <String>[
      'Hambantota Town',
      'Tangalle',
      'Beliatta',
      'Tissamaharama',
      'Ambalantota',
      'Walasmulla',
      'Middeniya',
    ],
  ),
  SriLankaDistrict(
    key: 'kurunegala',
    name: 'Kurunegala',
    province: 'North Western',
    lat: 7.4863,
    lng: 80.3647,
    aliases: <String>[
      'kurunegala',
      'kuliyapitiya',
      'narammala',
      'pannala',
      'polgahawela',
    ],
    towns: <String>[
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
  ),
  SriLankaDistrict(
    key: 'puttalam',
    name: 'Puttalam',
    province: 'North Western',
    lat: 8.0362,
    lng: 79.8283,
    aliases: <String>[
      'puttalam',
      'chilaw',
      'wennappuwa',
      'marawila',
      'dankotuwa',
      'kalpitiya',
    ],
    towns: <String>[
      'Puttalam Town',
      'Chilaw',
      'Wennappuwa',
      'Marawila',
      'Dankotuwa',
      'Anamaduwa',
      'Kalpitiya',
      'Nattandiya',
    ],
  ),
  SriLankaDistrict(
    key: 'anuradhapura',
    name: 'Anuradhapura',
    province: 'North Central',
    lat: 8.3114,
    lng: 80.4037,
    aliases: <String>[
      'anuradhapura',
      'kekirawa',
      'tambuttegama',
      'mihintale',
      'eppawala',
    ],
    towns: <String>[
      'Anuradhapura City',
      'Kekirawa',
      'Medawachchiya',
      'Tambuttegama',
      'Eppawala',
      'Mihintale',
      'Nochchiyagama',
    ],
  ),
  SriLankaDistrict(
    key: 'polonnaruwa',
    name: 'Polonnaruwa',
    province: 'North Central',
    lat: 7.9403,
    lng: 81.0188,
    aliases: <String>[
      'polonnaruwa',
      'hingurakgoda',
      'medirigiriya',
      'kaduruwela',
    ],
    towns: <String>[
      'Polonnaruwa Town',
      'Kaduruwela',
      'Hingurakgoda',
      'Medirigiriya',
      'Bakamuna',
    ],
  ),
  SriLankaDistrict(
    key: 'jaffna',
    name: 'Jaffna',
    province: 'Northern',
    lat: 9.6615,
    lng: 80.0255,
    aliases: <String>[
      'jaffna',
      'point pedro',
      'chavakachcheri',
      'nallur',
      'chunnakam',
    ],
    towns: <String>[
      'Jaffna City',
      'Nallur',
      'Chavakachcheri',
      'Point Pedro',
      'Chunnakam',
      'Kopay',
      'Karainagar',
      'Velanai',
    ],
  ),
  SriLankaDistrict(
    key: 'kilinochchi',
    name: 'Kilinochchi',
    province: 'Northern',
    lat: 9.3803,
    lng: 80.377,
    aliases: <String>['kilinochchi', 'paranthan', 'pallai', 'pooneryn'],
    towns: <String>['Kilinochchi Town', 'Paranthan', 'Pallai', 'Pooneryn'],
  ),
  SriLankaDistrict(
    key: 'mannar',
    name: 'Mannar',
    province: 'Northern',
    lat: 8.981,
    lng: 79.9044,
    aliases: <String>['mannar', 'pesalai', 'murunkan', 'talaimannar'],
    towns: <String>['Mannar Town', 'Pesalai', 'Murunkan', 'Talaimannar'],
  ),
  SriLankaDistrict(
    key: 'vavuniya',
    name: 'Vavuniya',
    province: 'Northern',
    lat: 8.7542,
    lng: 80.4982,
    aliases: <String>['vavuniya', 'nedunkeni', 'cheddikulam'],
    towns: <String>['Vavuniya Town', 'Nedunkeni', 'Cheddikulam'],
  ),
  SriLankaDistrict(
    key: 'mullaitivu',
    name: 'Mullaitivu',
    province: 'Northern',
    lat: 9.2671,
    lng: 80.8142,
    aliases: <String>[
      'mullaitivu',
      'puthukkudiyiruppu',
      'oddusuddan',
      'mallavi',
    ],
    towns: <String>[
      'Mullaitivu Town',
      'Puthukkudiyiruppu',
      'Oddusuddan',
      'Mallavi',
    ],
  ),
  SriLankaDistrict(
    key: 'batticaloa',
    name: 'Batticaloa',
    province: 'Eastern',
    lat: 7.731,
    lng: 81.6747,
    aliases: <String>[
      'batticaloa',
      'kattankudy',
      'eravur',
      'valachchenai',
      'kaluwanchikudy',
    ],
    towns: <String>[
      'Batticaloa Town',
      'Kattankudy',
      'Eravur',
      'Valachchenai',
      'Kaluwanchikudy',
    ],
  ),
  SriLankaDistrict(
    key: 'ampara',
    name: 'Ampara',
    province: 'Eastern',
    lat: 7.2975,
    lng: 81.682,
    aliases: <String>[
      'ampara',
      'kalmunai',
      'akkaraipattu',
      'sammanthurai',
      'pottuvil',
    ],
    towns: <String>[
      'Ampara Town',
      'Kalmunai',
      'Akkaraipattu',
      'Sammanthurai',
      'Pottuvil',
      'Sainthamaruthu',
    ],
  ),
  SriLankaDistrict(
    key: 'trincomalee',
    name: 'Trincomalee',
    province: 'Eastern',
    lat: 8.5874,
    lng: 81.2152,
    aliases: <String>[
      'trincomalee',
      'trinco',
      'kinniya',
      'muttur',
      'kantale',
      'nilaveli',
    ],
    towns: <String>[
      'Trincomalee Town',
      'Kinniya',
      'Muttur',
      'Kantale',
      'Nilaveli',
    ],
  ),
  SriLankaDistrict(
    key: 'badulla',
    name: 'Badulla',
    province: 'Uva',
    lat: 6.9934,
    lng: 81.055,
    aliases: <String>[
      'badulla',
      'bandarawela',
      'ella',
      'haputale',
      'welimada',
      'mahiyanganaya',
    ],
    towns: <String>[
      'Badulla Town',
      'Bandarawela',
      'Ella',
      'Haputale',
      'Welimada',
      'Mahiyanganaya',
      'Diyatalawa',
      'Hali Ela',
    ],
  ),
  SriLankaDistrict(
    key: 'monaragala',
    name: 'Monaragala',
    province: 'Uva',
    lat: 6.8728,
    lng: 81.3507,
    aliases: <String>[
      'monaragala',
      'wellawaya',
      'buttala',
      'bibile',
      'kataragama',
    ],
    towns: <String>[
      'Monaragala Town',
      'Wellawaya',
      'Buttala',
      'Bibile',
      'Kataragama',
    ],
  ),
];

final Map<String, SriLankaDistrict> sriLankaDistrictByKey =
    <String, SriLankaDistrict>{
      for (final district in sriLankaDistricts) district.key: district,
    };

/// Lowercases, strips punctuation, collapses whitespace and keeps words such
/// as "local" so "(Local)" viewer cities still resolve.
String normalizeSriLankaLocation(String raw) {
  final lower = raw.toLowerCase();
  final cleaned = lower.replaceAll(RegExp(r'[^a-z0-9]+'), ' ').trim();
  return cleaned.replaceAll(RegExp(r'\s+'), ' ');
}

final List<MapEntry<String, String>> _sriLankaLocationIndex =
    _buildLocationIndex();

List<MapEntry<String, String>> _buildLocationIndex() {
  final entries = <MapEntry<String, String>>[];
  void add(String value, String key) {
    final normalized = normalizeSriLankaLocation(value);
    if (normalized.isEmpty) return;
    entries.add(MapEntry<String, String>(normalized, key));
  }

  for (final district in sriLankaDistricts) {
    add(district.name, district.key);
    for (final alias in district.aliases) {
      add(alias, district.key);
    }
    for (final town in district.towns) {
      add(town, district.key);
    }
  }
  entries.sort((a, b) => b.key.length.compareTo(a.key.length));
  return entries;
}

/// Longest-alias substring resolution, matching the web implementation but
/// across every district name, alias and town.
String? matchSriLankaDistrictKey(String raw) {
  final normalized = normalizeSriLankaLocation(raw);
  if (normalized.isEmpty) return null;
  for (final entry in _sriLankaLocationIndex) {
    if (normalized.contains(entry.key)) return entry.value;
  }
  return null;
}

SriLankaDistrict? matchSriLankaDistrict(String raw) {
  final key = matchSriLankaDistrictKey(raw);
  if (key == null) return null;
  return sriLankaDistrictByKey[key];
}
