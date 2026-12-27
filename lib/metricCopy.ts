// What each metric is called and which source it names, for the two homepages
// (components/HomePage.tsx and components/home3d/HomePage3D.tsx).
//
// `desc` is the Swiss-only wording (US_ENABLED off); `both` replaces it while
// US addresses are searchable, naming each country's source or saying which
// country a card is limited to.
export const METRIC_COPY = {
  airQuality: { label: 'Air Quality', desc: 'BAFU air pollution modeling at your address', both: 'BAFU modeling in Switzerland, EPA AirNow in the US' },
  sunlight: { label: 'Sunlight', desc: 'Yearly rooftop sun hours from Google’s Solar API', both: 'Rooftop sun hours (CH), NLR solar resource (US)' },
  noise: { label: 'Noise', desc: 'Modeled road noise in dB from sonBASE (BAFU)', both: 'Road noise from sonBASE (CH), the BTS noise map (US)' },
  crime: { label: 'Safety & Crime', desc: 'Canton-level FSO crime statistics', both: 'Canton-level (CH) / city-level (US) crime statistics' },
  walkability: { label: 'Walkability', desc: 'Amenities within your chosen radius', both: 'Nearby amenities (CH), EPA Walkability Index (US)' },
  transit: { label: 'Transit Access', desc: 'Live Swiss departures via transport.​opendata.ch', both: 'Live departures (CH) and transit stops (US)' }, // ​: wrap point for narrow cards
  groceries: { label: 'Grocery Access', desc: 'Supermarkets and food stores nearby', both: 'Supermarkets and food stores nearby' },
  schools: { label: 'Schools', desc: 'Schools, kindergartens and universities nearby', both: 'Schools nearby, from OpenStreetMap (CH) and NCES (US)' },
  healthcare: { label: 'Healthcare', desc: 'Hospitals, clinics, and pharmacies nearby', both: 'Hospitals, clinics, pharmacies (CH); CDC health estimates (US)' },
  community: { label: 'Community Snapshot', desc: 'Your commune, from swisstopo boundaries', both: 'Commune (CH) / census tract (US)' },
  risks: { label: 'Risks', desc: 'Natural hazard zones and contaminated sites', both: 'Hazard maps and polluted sites (CH), FEMA and EPA (US)' },
  budget: { label: 'Monthly Budget', desc: 'Tax, health insurance and rent for your household', both: 'Tax and rent for your household, in CHF or US$' },
  construction: { label: 'Construction Watch', desc: 'Building permits near your saved addresses', both: 'Building permits near saved addresses — Switzerland only' },
  dining: { label: 'Dining & Cafes', desc: 'Restaurants and cafes within reach', both: 'Restaurants and cafes within reach (Switzerland)' },
  greenSpace: { label: 'Green Space & Parks', desc: 'Parks, gardens, and recreation areas', both: 'Parks, gardens, and recreation areas (Switzerland)' },
  libraries: { label: 'Library Access', desc: 'Public libraries in the area', both: 'Public libraries in the area (Switzerland)' },
  banks: { label: 'Banks & ATMs', desc: 'Banking and ATMs in the area', both: 'Banking and ATMs in the area (Switzerland)' },
  worship: { label: 'Places of Worship', desc: 'Religious buildings near the address', both: 'Religious buildings nearby (Switzerland)' },
  parking: { label: 'Parking', desc: 'Parking availability in the immediate area', both: 'Parking in the immediate area (Switzerland)' },
} as const satisfies Record<string, { label: string; desc: string; both: string }>
